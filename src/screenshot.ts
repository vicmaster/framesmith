import { writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { FIXES, findBrowser, type Place } from './browser.js';

/** The one Chrome every render shares, from the moment it starts launching: a
 * render that arrives meanwhile waits for it instead of starting its own. */
let browser: Promise<Browser> | null = null;

async function getBrowser(): Promise<Browser> {
  const current = browser;
  if (current && (await current).connected) return current;

  // None yet, or it crashed. The first to notice starts the next one.
  if (browser === current || !browser) {
    const next = launchBrowser();
    browser = next;
    next.catch(() => { if (browser === next) browser = null; });
  }
  return browser;
}

async function launchBrowser(): Promise<Browser> {
  // Its own message already names every place it looked.
  const place: Place = await findBrowser();
  try {
    return await puppeteer.launch({
      headless: true,
      executablePath: place.path,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Failed to launch Chrome for rendering.\n` +
      `Tried: ${place.path} (${place.label})\n` +
      `If that browser is old, update it, or point FRAMESMITH_CHROME_PATH at a newer one.\n` +
      `macOS: if the binary was quarantined, run: xattr -dr com.apple.quarantine <the .app folder>\n` +
      `${FIXES}\n` +
      `Underlying error: ${detail}`,
    );
  }
}

/** Longest a render waits for its web fonts before capturing anyway. A face
 * that never arrives must not hang a tool call; it renders in the fallback. */
export const FONT_WAIT_MS = 10_000;

/** Load rendered HTML into a page and wait for its fonts. setContent resolves
 * at domcontentloaded, before a web font from a URL has downloaded, so a
 * capture taken then shows the fallback face (fonts resolved by name are
 * inlined as data: URIs and were never affected). */
export async function loadContent(page: Page, html: string): Promise<void> {
  await page.setContent(html, { waitUntil: 'domcontentloaded' });
  // Reading offsetHeight forces layout, which starts the font loads the page
  // needs; fonts.ready only covers loads already started.
  await page.evaluate(
    `void (document.body && document.body.offsetHeight), Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, ${FONT_WAIT_MS}); })]).then(function () {})`,
  );
}

/** Run a callback against a fresh page on the shared browser (Phase 17 —
 * the import engine reuses the singleton + its launch hardening instead of
 * spawning a second Chrome). The page is always closed afterwards. */
export async function withPage<T>(fn: (page: Page) => Promise<T>): Promise<T> {
  const b = await getBrowser();
  const page = await b.newPage();
  try {
    return await fn(page);
  } finally {
    await page.close();
  }
}

/** Like withPage, but in a throwaway browser context — canvas_import_url runs
 * here so auth headers/cookies never touch the shared default context and are
 * gone when the context closes (spec FR-C2). */
export async function withIsolatedPage<T>(fn: (page: Page) => Promise<T>): Promise<T> {
  const b = await getBrowser();
  const context = await b.createBrowserContext();
  try {
    const page = await context.newPage();
    return await fn(page);
  } finally {
    await context.close();
  }
}

export interface ScreenshotOptions {
  width?: number;
  height?: number;
  scale?: number;
  nodeId?: string;
  /** Phase 29 slice E — capture the whole scrollable document instead of just
   * the viewport. Off by default so every existing caller (diffs, exports,
   * responsive sets, the pattern gate) keeps producing byte-identical output;
   * a design taller than its artboard previously could only be seen by editing
   * `document.height` by hand. */
  fullPage?: boolean;
}

/**
 * Grow the page to its real content height so a capture can exceed the artboard.
 *
 * A full-document capture has to relax the ARTBOARD, not just ask Puppeteer for
 * fullPage. The root frame carries the canvas height as a fixed `height`, so
 * taller content overflows it without extending the scrollable area and Chrome
 * captures the artboard box either way. Turning that height into a floor on the
 * root — and only the root, which is body's single child — lets the document
 * grow to its real content height. Inner fixed heights are untouched.
 *
 * Puppeteer's own `fullPage` is NOT reliable here: it returns the full document
 * on a fresh browser, then silently returns viewport-sized output for every
 * later call once any non-fullPage capture has run in the same browser.
 * framesmith keeps ONE browser for the whole session and takes many screenshots
 * through it, so that is the normal case, not the edge — the flag would have
 * appeared to work in a unit test and failed in use. Measuring the document and
 * sizing the viewport to it is deterministic and owes nothing to that behaviour.
 *
 * Shared by takeScreenshot and exportToFile: `export` shipped without full-page
 * support while `screenshot` had it, so saving a long design meant passing the
 * height by hand. One helper means the two capture paths can't drift again.
 */
async function expandViewportToContent(
  page: Page,
  { width, height, scale }: { width: number; height: number; scale: number },
): Promise<number> {
  // The floor is !important too: the root's own inline `min-height:
  // max-content` (Phase 30 slice D) would otherwise collapse a short design.
  await page.addStyleTag({
    content: `body > *:first-child { height: auto !important; min-height: ${height}px !important; }`,
  });
  const contentHeight = await page.evaluate(() => Math.max(
    document.body.scrollHeight,
    document.documentElement.scrollHeight,
  ));
  if (contentHeight > height) {
    await page.setViewport({ width, height: contentHeight, deviceScaleFactor: scale });
  }
  return Math.max(contentHeight, height);
}

export async function takeScreenshot(html: string, options: ScreenshotOptions = {}): Promise<string> {
  const { width = 1440, height = 900, scale = 2, nodeId, fullPage = false } = options;
  const b = await getBrowser();
  const page = await b.newPage();

  try {
    await page.setViewport({
      width,
      height,
      deviceScaleFactor: scale,
    });

    await loadContent(page, html);

    if (fullPage && !nodeId) await expandViewportToContent(page, { width, height, scale });

    let screenshotBuffer: Uint8Array;

    if (nodeId) {
      const element = await page.$(`[data-node-id="${nodeId}"]`);
      if (!element) throw new Error(notDrawn(nodeId));
      screenshotBuffer = await element.screenshot({ type: 'png' });
    } else {
      screenshotBuffer = await page.screenshot({ type: 'png', fullPage: false });
    }

    return Buffer.from(screenshotBuffer).toString('base64');
  } finally {
    await page.close();
  }
}

/** A page as pictures a vision model can read, top to bottom. */
export interface PagePictures {
  width: number;
  /** The whole page's height, whether or not the pictures show all of it. */
  height: number;
  /** The artboard's height: what shows before scrolling. */
  screenHeight: number;
  /** PNGs as base64. */
  pictures: string[];
}

// Vision models shrink a picture over about 1.5 megapixels or 1568px on its long
// edge: a long page sent as one arrives a few hundred pixels wide. A page of more
// than MAX_PICTURES parts gets longer ones, so that none of it is left out.
const READABLE_PIXELS = 1_600_000;
const READABLE_EDGE = 1568;
const MAX_PICTURES = 8;

/** Equal parts covering a page, each small enough to be read. A page a little
 * over one part's size stays whole. */
export function cutPage(width: number, height: number): { y: number; height: number }[] {
  const readable = Math.min(READABLE_EDGE, READABLE_PIXELS / width);
  const count = Math.min(MAX_PICTURES, Math.max(1, Math.ceil(height / readable - 0.25)));
  const part = Math.ceil(height / count);
  return Array.from({ length: count }, (_, i) => ({ y: i * part, height: Math.min(part, height - i * part) }));
}

/** Picture a page for a model at 1x: all of it, or its artboard alone. */
export async function takePagePictures(
  html: string,
  { width, height: screenHeight, artboardOnly = false }: { width: number; height: number; artboardOnly?: boolean },
): Promise<PagePictures> {
  return withPage(async (page) => {
    await page.setViewport({ width, height: screenHeight, deviceScaleFactor: 1 });
    await loadContent(page, html);

    const picture = async (clip?: { y: number; height: number }) => Buffer.from(await page.screenshot({
      type: 'png', captureBeyondViewport: false, ...(clip ? { clip: { x: 0, width, ...clip } } : {}),
    })).toString('base64');

    const contentHeight = await page.evaluate(() => Math.max(
      document.body.scrollHeight, document.documentElement.scrollHeight, document.body.firstElementChild?.scrollHeight ?? 0,
    ));
    if (artboardOnly) return { width, height: Math.max(contentHeight, screenHeight), screenHeight, pictures: [await picture()] };

    // Only a page that outgrows its artboard is relaxed: the fixed height can be
    // what its children's percentages resolve against.
    const height = contentHeight > screenHeight ? await expandViewportToContent(page, { width, height: screenHeight, scale: 1 }) : screenHeight;
    const pictures: string[] = [];
    for (const part of cutPage(width, height)) pictures.push(await picture(part));
    return { width, height, screenHeight, pictures };
  });
}

const notDrawn = (nodeId: string) => `Node "${nodeId}" not found in rendered HTML: no such node, or it is hidden at this width.`;

export interface LayoutRect {
  nodeId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Phase 24 slice D — overflow capture for stress testing. scroll* >
   * client* means content is being cut off; `ellipsis` marks a designed
   * truncation (text-overflow: ellipsis), reported softer. */
  scrollWidth?: number;
  clientWidth?: number;
  scrollHeight?: number;
  clientHeight?: number;
  ellipsis?: boolean;
  /** The height overflow is only glyphs reaching past their line, as they do at
   * a tight line-height: every line fits and nothing is cut off. */
  overhang?: boolean;
  /** Phase 30 slice D — a primitive whose label (a `data-fs-label` element)
   * is cut off by its designed one-line ellipsis. */
  truncated?: boolean;
  /** Phase 31 slice C — a primitive's own labels, in order: each label's
   * character count and its scroll/client widths. Recorded on every tablist
   * (so a crowded tablist is judged per tab) and on any other primitive with
   * a truncated label (so a short truncation can be measured). */
  labels?: Array<{ chars: number; scrollWidth: number; clientWidth: number }>;
  /** Phase 30 slice D — a `data-fs-scroll` element (a sheet panel): its
   * vertical overflow scrolls, it is not a clip. */
  scrolls?: boolean;
  /** Phase 31 slice E — a modal's (or a drawer's) scrim, as rendered. */
  scrim?: { x: number; y: number; width: number; height: number };
  children?: LayoutRect[];
}

/** Browser-side layout walker (string function — see the __name note at the
 * call site). Captures rects plus overflow data (scroll* vs client*, ellipsis)
 * only when content actually exceeds its box, so snapshots stay lean. */
const LAYOUT_WALKER_SOURCE = `(function (rootId, depth) {
  // Where the content under el ends, by its boxes and its lines (bottom), and
  // how far the glyphs reach past those lines (overhang). What a box hides
  // never reaches past it.
  function contentEnd(el) {
    var end = { bottom: -Infinity, overhang: 0 };
    (function walk(node) {
      for (var i = 0; i < node.childNodes.length; i++) {
        var child = node.childNodes[i];
        if (child.nodeType === 3 && child.textContent.trim()) {
          var lineHeight = parseFloat(getComputedStyle(node).lineHeight);
          var range = document.createRange();
          range.selectNodeContents(child);
          var lines = range.getClientRects();
          for (var j = 0; j < lines.length; j++) {
            var bottom = isNaN(lineHeight) ? lines[j].bottom : (lines[j].top + lines[j].bottom + lineHeight) / 2;
            end.bottom = Math.max(end.bottom, bottom);
            end.overhang = Math.max(end.overhang, lines[j].bottom - bottom);
          }
        } else if (child.nodeType === 1) {
          var style = getComputedStyle(child);
          var box = child.getBoundingClientRect();
          // An inline box (a link in a sentence) is as tall as its glyphs, not its line.
          var inline = style.display === 'inline' && /^(a|span)$/i.test(child.nodeName);
          if (box.height > 0 && !inline) end.bottom = Math.max(end.bottom, box.bottom);
          if (style.overflowY === 'visible') walk(child);
        }
      }
    })(el);
    return end;
  }
  function onlyOverhang(el) {
    if (getComputedStyle(el).overflowY !== 'visible') return false;
    var end = contentEnd(el);
    var inner = el.getBoundingClientRect().top + el.clientTop + el.clientHeight;
    return end.overhang > 0 && end.bottom <= inner + 1 && el.scrollHeight - el.clientHeight <= end.overhang + 1;
  }
  function getRect(el, currentDepth) {
    var nodeId = el.getAttribute('data-node-id');
    if (!nodeId) return null;
    var rect = el.getBoundingClientRect();
    var result = {
      nodeId: nodeId,
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
    if (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight) {
      result.scrollWidth = el.scrollWidth;
      result.clientWidth = el.clientWidth;
      result.scrollHeight = el.scrollHeight;
      result.clientHeight = el.clientHeight;
      if (getComputedStyle(el).textOverflow === 'ellipsis') result.ellipsis = true;
      if (el.scrollHeight > el.clientHeight && onlyOverhang(el)) result.overhang = true;
    }
    if (el.hasAttribute('data-fs-primitive')) {
      var labels = el.querySelectorAll('[data-fs-label]');
      var own = [];
      for (var j = 0; j < labels.length; j++) {
        if (labels[j].closest('[data-node-id]') !== el) continue;
        own.push({ chars: (labels[j].textContent || '').length, scrollWidth: labels[j].scrollWidth, clientWidth: labels[j].clientWidth });
        if (labels[j].scrollWidth > labels[j].clientWidth + 1) result.truncated = true;
      }
      if (own.length > 0 && (result.truncated || el.getAttribute('role') === 'tablist')) result.labels = own;
    }
    if (el.hasAttribute('data-fs-scroll')) result.scrolls = true;
    if (el.hasAttribute('data-fs-overlay')) {
      var scrim = document.querySelector('[data-fs-scrim="' + nodeId + '"]');
      if (scrim) {
        var sr = scrim.getBoundingClientRect();
        result.scrim = { x: Math.round(sr.x), y: Math.round(sr.y), width: Math.round(sr.width), height: Math.round(sr.height) };
      }
    }
    if (currentDepth < depth) {
      var childRects = [];
      collect(el, currentDepth + 1, childRects);
      if (childRects.length > 0) result.children = childRects;
    }
    return result;
  }
  // A primitive's child slot (data-fs-slot, e.g. a property-row's value) has
  // no node id of its own: walk through it so the nodes inside are placed.
  function collect(el, childDepth, out) {
    for (var i = 0; i < el.children.length; i++) {
      var child = el.children[i];
      if (!child.hasAttribute('data-node-id') && child.hasAttribute('data-fs-slot')) { collect(child, childDepth, out); continue; }
      var childRect = getRect(child, childDepth);
      if (childRect) out.push(childRect);
    }
  }
  var rootSelector = rootId ? '[data-node-id="' + rootId + '"]' : '[data-node-id]';
  var root = document.querySelector(rootSelector);
  if (!root) return [];
  var result = getRect(root, 0);
  if (!result) return [];
  // Phase 31 slice E — overlays render in a layer after the root; from the
  // document root they are placed as the root's children (root coordinates).
  var layer = document.querySelector('[data-fs-overlay-layer]');
  if (layer && depth > 0 && root === document.body.firstElementChild) {
    var overlays = [];
    collect(layer, 1, overlays);
    if (overlays.length > 0) result.children = (result.children || []).concat(overlays);
  }
  return [result];
})`;

export async function computeLayout(html: string, rootNodeId?: string, maxDepth = 10, viewport?: { width: number; height: number }): Promise<LayoutRect[]> {
  const b = await getBrowser();
  const page = await b.newPage();

  try {
    await page.setViewport({ width: viewport?.width ?? 1440, height: viewport?.height ?? 900 });
    await loadContent(page, html);

    // String-function walker — the tsx/esbuild `__name` workaround, same as
    // DOM_WALKER_SOURCE in import.ts: a nested named function inside a normal
    // page.evaluate callback gets an injected __name helper that doesn't
    // exist in the browser context.
    const layouts = await page.evaluate(
      `(${LAYOUT_WALKER_SOURCE})(${JSON.stringify(rootNodeId ?? null)}, ${JSON.stringify(maxDepth)})`,
    );

    return layouts as LayoutRect[];
  } finally {
    await page.close();
  }
}

export interface ExportOptions {
  width?: number;
  height?: number;
  scale?: number;
  format: 'png' | 'jpeg' | 'webp' | 'pdf';
  outputPath: string;
  nodeId?: string;
  fileName?: string;
  /** Capture the whole design rather than one viewport (see takeScreenshot). */
  fullPage?: boolean;
}

export async function exportToFile(html: string, options: ExportOptions): Promise<string> {
  const { width = 1440, height = 900, scale = 2, format, outputPath, nodeId, fileName, fullPage = false } = options;
  const b = await getBrowser();
  const page = await b.newPage();

  try {
    await page.setViewport({ width, height, deviceScaleFactor: scale });
    await loadContent(page, html);

    // PDF paginates on its own; growing the viewport would fight that.
    if (fullPage && !nodeId && format !== 'pdf') {
      await expandViewportToContent(page, { width, height, scale });
    }

    const dir = resolve(outputPath);
    await mkdir(dir, { recursive: true });

    const baseName = fileName ?? (nodeId ?? 'canvas');
    const filePath = join(dir, `${baseName}.${format}`);

    if (format === 'pdf') {
      const pdfBuffer = await page.pdf({
        width: `${width}px`,
        height: `${height}px`,
        printBackground: true,
      });
      await writeFile(filePath, pdfBuffer);
    } else {
      let screenshotBuffer: Uint8Array;

      if (nodeId) {
        const element = await page.$(`[data-node-id="${nodeId}"]`);
        if (!element) throw new Error(notDrawn(nodeId));
        screenshotBuffer = await element.screenshot({ type: format });
      } else {
        screenshotBuffer = await page.screenshot({ type: format, fullPage: false });
      }

      await writeFile(filePath, screenshotBuffer);
    }

    return filePath;
  } finally {
    await page.close();
  }
}

export interface Breakpoint {
  label: string;
  width: number;
  height: number;
}

export interface ResponsiveResult {
  label: string;
  width: number;
  height: number;
  data: string;
}

export async function takeResponsiveScreenshots(
  renderForBreakpoint: (bp: Breakpoint) => string,
  breakpoints: Breakpoint[],
  scale = 2,
): Promise<ResponsiveResult[]> {
  const results: ResponsiveResult[] = [];
  const b = await getBrowser();

  // Render HTML separately per breakpoint so the body's max-width / min-height
  // scaffold matches the viewport, not the largest breakpoint. The viewport
  // change alone would already let @media rules fire, but matching the scaffold
  // gives true reflow — no inflated min-height leaking design-width padding
  // into smaller shots.
  for (const bp of breakpoints) {
    const page = await b.newPage();
    try {
      await page.setViewport({ width: bp.width, height: bp.height, deviceScaleFactor: scale });
      await loadContent(page, renderForBreakpoint(bp));
      const buffer = await page.screenshot({ type: 'png', fullPage: false });
      results.push({
        label: bp.label,
        width: bp.width,
        height: bp.height,
        data: Buffer.from(buffer).toString('base64'),
      });
    } finally {
      await page.close();
    }
  }

  return results;
}

export interface DiffResult {
  diffImage: string;
  changedPixels: number;
  totalPixels: number;
  changePercent: number;
}

export async function computeDiff(
  html1: string,
  html2: string,
  width = 1440,
  height = 900,
  scale = 1,
): Promise<DiffResult> {
  const b = await getBrowser();

  // Take raw screenshots of both canvases
  async function renderToBuffer(html: string): Promise<Uint8Array> {
    const page = await b.newPage();
    try {
      await page.setViewport({ width, height, deviceScaleFactor: scale });
      await loadContent(page, html);
      return await page.screenshot({ type: 'png', fullPage: false });
    } finally {
      await page.close();
    }
  }

  const buf1 = await renderToBuffer(html1);
  const buf2 = await renderToBuffer(html2);

  // Decode PNGs to raw RGBA using a canvas in the browser
  const page = await b.newPage();
  try {
    await page.setViewport({ width, height, deviceScaleFactor: scale });

    // Use page.evaluate with a string function to avoid tsx/esbuild __name transform issues
    const b64_1 = Buffer.from(buf1).toString('base64');
    const b64_2 = Buffer.from(buf2).toString('base64');

    await page.setContent(`<html><body>
      <img id="img1" /><img id="img2" />
      <canvas id="diff"></canvas>
      <script>
        window._runDiff = async function(src1, src2) {
          function loadImg(src) {
            return new Promise(function(resolve, reject) {
              var img = new Image();
              img.onload = function() {
                var c = document.createElement('canvas');
                c.width = img.width;
                c.height = img.height;
                var ctx = c.getContext('2d');
                ctx.drawImage(img, 0, 0);
                resolve(ctx.getImageData(0, 0, c.width, c.height));
              };
              img.onerror = reject;
              img.src = src;
            });
          }

          var data1 = await loadImg(src1);
          var data2 = await loadImg(src2);
          var w = Math.min(data1.width, data2.width);
          var h = Math.min(data1.height, data2.height);
          var totalPixels = w * h;
          var changedPixels = 0;
          var diffCanvas = document.getElementById('diff');
          diffCanvas.width = w;
          diffCanvas.height = h;
          var diffCtx = diffCanvas.getContext('2d');
          var diffData = diffCtx.createImageData(w, h);

          for (var y = 0; y < h; y++) {
            for (var x = 0; x < w; x++) {
              var i1 = (y * data1.width + x) * 4;
              var i2 = (y * data2.width + x) * 4;
              var iD = (y * w + x) * 4;
              var d = Math.abs(data1.data[i1] - data2.data[i2])
                    + Math.abs(data1.data[i1+1] - data2.data[i2+1])
                    + Math.abs(data1.data[i1+2] - data2.data[i2+2])
                    + Math.abs(data1.data[i1+3] - data2.data[i2+3]);
              if (d > 10) {
                diffData.data[iD] = 255;
                diffData.data[iD+1] = 0;
                diffData.data[iD+2] = 0;
                diffData.data[iD+3] = 200;
                changedPixels++;
              } else {
                diffData.data[iD] = data1.data[i1];
                diffData.data[iD+1] = data1.data[i1+1];
                diffData.data[iD+2] = data1.data[i1+2];
                diffData.data[iD+3] = Math.round(data1.data[i1+3] * 0.3);
              }
            }
          }
          diffCtx.putImageData(diffData, 0, 0);
          var diffBase64 = diffCanvas.toDataURL('image/png').replace('data:image/png;base64,', '');
          return { diffImage: diffBase64, changedPixels: changedPixels, totalPixels: totalPixels };
        };
      </script>
    </body></html>`, { waitUntil: 'domcontentloaded' });

    const diffResult = await page.evaluate(
      (s1, s2) => (window as unknown as { _runDiff: (a: string, b: string) => Promise<{ diffImage: string; changedPixels: number; totalPixels: number }> })._runDiff(s1, s2),
      'data:image/png;base64,' + b64_1,
      'data:image/png;base64,' + b64_2,
    );

    return {
      ...diffResult,
      changePercent: diffResult.totalPixels > 0
        ? Math.round((diffResult.changedPixels / diffResult.totalPixels) * 10000) / 100
        : 0,
    };
  } finally {
    await page.close();
  }
}

export async function shutdown(): Promise<void> {
  const current = browser;
  browser = null;
  await current?.then((b) => b.close(), () => { /* it never started */ });
}
