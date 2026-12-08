// Rebuilds docs/framesmith-landing.jpg — the README gallery's landing page: the
// "Pausa landing page" canvas checked in under .framesmith/showcase/, with its
// generated pictures. The page is long, so the image shows it in two columns.
// Before writing it, the script holds the page and its designed error state to the
// bar the gallery claims: no warning, error or cliche tell from canvas_evaluate in
// fast and detailed mode, a CLEAN stress run, and its own font (a fallback changes
// the page). Exits non-zero, writing nothing, if either falls short.
//
// Usage: npx tsx scripts/build-landing-gallery.ts   (needs Chrome, and the network
// on first run, to fetch the design system's font)

import '../test/env.js';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { evaluateCanvas } from '../src/evaluate.js';
import { expandTree } from '../src/expand.js';
import { bodyFontFamilyFromTokens, ensureFontsForRender } from '../src/fonts.js';
import { renderToHtml } from '../src/renderer.js';
import { readWorkspaceFile, setRepoBackend } from '../src/repo-store.js';
import { listCanvases, getCanvas, loadPersistedCanvases } from '../src/scene-graph.js';
import { computeLayout, shutdown, takeScreenshot, withPage, type LayoutRect } from '../src/screenshot.js';
import { applyPerturbation, compareLayouts, PERTURBATION_NAMES } from '../src/stress.js';
import type { Canvas } from '../src/types.js';
import { resolveVariables } from '../src/variables.js';
import { getCanvasTokens, loadRepoWorkspace } from '../src/workspaces.js';

const ROOT = resolve(import.meta.dirname, '..');
const OUTPUT = join(ROOT, 'docs', 'framesmith-landing.jpg');
const PAGE = 'Pausa landing page';
/** The row that starts the second column. */
const SECOND_COLUMN = 'Details';
const GAP = 24;

setRepoBackend(ROOT, join(ROOT, '.framesmith'));
loadRepoWorkspace(readWorkspaceFile(join(ROOT, '.framesmith'))!);
loadPersistedCanvases();
const byName = (name: string): Canvas => {
  const row = listCanvases().find((c) => c.name === name);
  if (!row) throw new Error(`No canvas named "${name}" in .framesmith/`);
  return getCanvas(row.id)!;
};

async function prepare(canvas: Canvas) {
  const tokens = getCanvasTokens(canvas);
  const expanded = expandTree(canvas.root, canvas, tokens, {}).root;
  const { extraFonts, warnings } = await ensureFontsForRender(expanded, canvas, tokens);
  const opts = { extraFonts, bodyFontFamily: bodyFontFamilyFromTokens(tokens) };
  const size = { width: canvas.root.width as number, height: canvas.root.height as number };
  return { tokens, opts, size, warnings, html: renderToHtml(expanded, size.width, size.height, canvas, opts) };
}

const problems: string[] = [];
for (const [state, name] of [['page', PAGE], ['error', `${PAGE} · error`]]) {
  const canvas = byName(name);
  const { tokens, opts, size, warnings } = await prepare(canvas);
  problems.push(...warnings.map((w) => `${state} font: ${w}`)); // a fallback face is not the page
  for (const mode of ['fast', 'detailed'] as const) {
    const result = await evaluateCanvas(canvas, { mode, designedStates: ['error'], renderOpts: opts });
    for (const i of result.issues) {
      if (i.severity !== 'info' || i.category === 'cliche') problems.push(`${state} ${mode}: ${i.severity} ${i.rule ?? i.tell ?? i.category} @${i.nodeId}: ${i.message}`);
    }
    console.log(`${state} ${mode}: ${result.overallScore}/100`);
  }

  const base = expandTree(canvas.root, canvas).root;
  const layoutOf = (root: typeof base) => computeLayout(renderToHtml(resolveVariables(structuredClone(root), tokens), size.width, size.height, canvas, opts), undefined, 25, size);
  const baseline = await layoutOf(base);
  for (const perturbation of PERTURBATION_NAMES) {
    const { root, touched } = applyPerturbation(perturbation, base, { type: 'web' });
    for (const f of compareLayouts(baseline, await layoutOf(root), touched, size.width)) {
      if (f.severity === 'warning') problems.push(`${state} stress ${perturbation}: ${f.kind} @${f.nodeId}: ${f.detail}`);
    }
  }
  console.log(`${state} stress: done`);
}
if (problems.length) {
  console.error(`Not written: the page falls short of the gallery bar.\n${problems.join('\n')}`);
  await shutdown();
  process.exit(1);
}

const page = byName(PAGE);
const { html, size } = await prepare(page); // its font is cached by now
const [layout] = await computeLayout(html, undefined, 1, size);
const split = layout.children!.find((r: LayoutRect) => page.root.children!.find((n) => n.id === r.nodeId)?.name === SECOND_COLUMN)!.y;
const png = await takeScreenshot(html, { ...size, scale: 1, fullPage: true });
// A string function: see the __name note in screenshot.ts.
const jpeg = await withPage((p) => p.evaluate(`(async function (src, split, gap, fill) {
  var img = new Image(); img.src = src; await img.decode();
  var c = document.createElement('canvas');
  c.width = img.naturalWidth * 2 + gap;
  c.height = Math.max(split, img.naturalHeight - split);
  var x = c.getContext('2d');
  x.fillStyle = fill; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, 0, 0, img.naturalWidth, split, 0, 0, img.naturalWidth, split);
  x.drawImage(img, 0, split, img.naturalWidth, img.naturalHeight - split, img.naturalWidth + gap, 6, img.naturalWidth, img.naturalHeight - split);
  return c.toDataURL('image/jpeg', 0.88);
})(${JSON.stringify(`data:image/png;base64,${png}`)}, ${split}, ${GAP}, ${JSON.stringify(getCanvasTokens(page).colors!.night)})`)) as string;
writeFileSync(OUTPUT, Buffer.from(jpeg.slice(jpeg.indexOf(',') + 1), 'base64'));
console.log(`Wrote ${OUTPUT}`);
await shutdown();
