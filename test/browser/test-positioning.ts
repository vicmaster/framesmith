import '../env.js';
// Phase 30 slice D — pinned positioning, the root render, and the primitives'
// rendered sizes, measured in Chrome (FR-D1, FR-D2, FR-D4, FR-D5 acceptance).
//
// Usage: npx tsx test/browser/test-positioning.ts

import { renderToHtml } from '../../src/renderer.js';
import { resolveVariables } from '../../src/variables.js';
import { computeLayout, takeScreenshot, withPage, type LayoutRect } from '../../src/screenshot.js';
import { createCanvas } from '../../src/scene-graph.js';
import type { DesignVariables, SceneNode } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const LIGHT: DesignVariables = { colors: { accent: '#0B6E4F', border: '#E4E4E7', 'bg-surface': '#FFFFFF', 'text-primary': '#18181B', 'text-secondary': '#52525B' } };
const DARK: DesignVariables = { colors: { accent: '#4ADE80', border: '#3F3F46', 'bg-surface': '#18181B', 'text-primary': '#FAFAFA', 'text-secondary': '#A1A1AA' } };

function doc(children: SceneNode[], extra: Partial<SceneNode> = {}, w = 390, h = 844): SceneNode {
  return { id: 'doc', type: 'document', width: w, height: h, fill: '#FFFFFF', children, ...extra };
}
async function layout(root: SceneNode, vars: DesignVariables = LIGHT): Promise<Map<string, LayoutRect>> {
  const w = root.width as number;
  const h = root.height as number;
  const rects = await computeLayout(renderToHtml(resolveVariables(root, vars), w, h), undefined, 25, { width: w, height: h });
  const out = new Map<string, LayoutRect>();
  (function flat(list: LayoutRect[]) { for (const r of list) { out.set(r.nodeId, r); if (r.children) flat(r.children); } })(rects);
  return out;
}
const rows = (n: number, h = 56, prefix = 'row'): SceneNode[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, type: 'frame', height: h, fill: '#EEE', children: [{ id: `${prefix}${i}t`, type: 'text', content: `Row ${i}` }] }));
const SAFE = { safeArea: { top: 47, bottom: 34 } };

// ── FR-D1: the root render ────────────────────────────────────────────────
{
  console.log('── root render ──');
  const sixty = await layout(doc([{ id: 'list', type: 'frame', layout: 'vertical', children: rows(60) }], SAFE));
  const root = sixty.get('doc')!;
  const last = sixty.get('row59')!;
  check('sixty rows on a safeArea root end 34px above the document bottom', root.y + root.height - (last.y + last.height) === 34, `doc ${root.height}, last bottom ${last.y + last.height}`);
  const sixteen = await layout(doc(rows(16), SAFE));
  check('sixteen 56px rows under the root render 56 tall', [...Array(16).keys()].every((i) => sixteen.get(`row${i}`)!.height === 56), String(sixteen.get('row0')!.height));
  const spacer = await layout(doc([...rows(20), { id: 'sp', type: 'frame', height: 34 }]));
  check('a spacer directly under the root keeps its height on a long screen', spacer.get('sp')!.height === 34, String(spacer.get('sp')!.height));
  const full = await layout(doc([{ id: 'f', type: 'frame', height: '100%', justifyContent: 'space-between', children: [{ id: 'top', type: 'text', content: 'Top' }, { id: 'cta', type: 'text', content: 'CTA' }] }], SAFE));
  check('a height:100% child still resolves against the artboard when content fits', full.get('f')!.height === 844 - 81, String(full.get('f')!.height));
  const first = await layout(doc([{ id: 't', type: 'text', content: 'First' }], SAFE));
  check('a root with safeArea renders its first child 47px down', first.get('t')!.y === 47, String(first.get('t')!.y));
}

// ── FR-D1: fixed / sticky + chrome reservations ───────────────────────────
{
  console.log('\n── pinned ──');
  const bar = await layout(doc([{ id: 'tall', type: 'frame', height: 1600 }, { id: 'bar', type: 'frame', position: 'fixed', bottom: 0, height: 60, fill: '#000' }]));
  check('a fixed bottom:0 frame renders at the bottom of the viewport over 1600px of content', bar.get('bar')!.y === 844 - 60 && bar.get('bar')!.x === 0 && bar.get('bar')!.width === 390, JSON.stringify(bar.get('bar')));
  const status = await layout(doc([{ id: 'sb', type: 'status-bar' }, { id: 't', type: 'text', content: 'Hello' }]));
  check('no safeArea, no padding, fixed status-bar: the text renders at y 47', status.get('t')!.y === 47, String(status.get('t')!.y));
  check('the status-bar is 47 tall at y 0', status.get('sb')!.y === 0 && status.get('sb')!.height === 47 && status.get('sb')!.width === 390);
  const tabbed = await layout(doc([{ id: 'list', type: 'frame', layout: 'vertical', children: rows(30) }, { id: 'tb', type: 'tab-bar', items: [{ icon: 'house', label: 'Home' }, { icon: 'user', label: 'Me' }] }], SAFE));
  const docRect = tabbed.get('doc')!;
  const end = tabbed.get('row29')!;
  check('safeArea + fixed tab-bar: the bottom reservation is 83, not 117', docRect.y + docRect.height - (end.y + end.height) === 83, String(docRect.y + docRect.height - (end.y + end.height)));
  check('the tab-bar pins to the viewport bottom, 83 tall', tabbed.get('tb')!.y === 844 - 83 && tabbed.get('tb')!.height === 83, JSON.stringify(tabbed.get('tb')));
  const hi = await layout(doc([{ id: 'hi', type: 'home-indicator' }], SAFE));
  check('the home-indicator pins to the bottom, 34 tall', hi.get('hi')!.y === 810 && hi.get('hi')!.height === 34);
  const sticky = await layout(doc([...rows(3, 56, 'a'), { id: 'st', type: 'frame', position: 'sticky', y: 47, height: 40, fill: '#ccc' }, ...rows(20, 56, 'b')], SAFE));
  check('a sticky frame renders in flow at scroll position 0', sticky.get('st')!.y === 47 + 3 * 56, String(sticky.get('st')!.y));
}

// ── a phone drawn on a page holds its own chrome ──────────────────────────
{
  console.log('\n── chrome in a drawn phone ──');
  const tabs: SceneNode = { id: 'tb', type: 'tab-bar', items: [{ icon: 'house', label: 'Home' }, { icon: 'user', label: 'Me' }] };
  const bar: SceneNode = { id: 'sb', type: 'status-bar' };
  const body: SceneNode = { id: 'body', type: 'text', content: 'Hello' };
  const hero: SceneNode = { id: 'hero', type: 'frame', height: 120, fill: '#EEE' };
  const phone = (children: SceneNode[], extra: Partial<SceneNode> = {}): SceneNode =>
    ({ id: 'phone', type: 'frame', width: 312, height: 660, fill: '#FFF', children, ...extra });
  const page = (p: SceneNode, w = 1440) => layout(doc([hero, p], {}, w, 900));
  const say = (m: Map<string, LayoutRect>, ...ids: string[]) => ids.map((i) => `${i} ${JSON.stringify({ ...m.get(i), children: undefined })}`).join(' ');
  /** Pinned inside `holder`: bars on its edges, at its width. */
  const held = (m: Map<string, LayoutRect>, holder: string) => {
    const h = m.get(holder)!, s = m.get('sb')!, t = m.get('tb')!;
    return s.y === h.y && s.x === h.x && s.width === h.width && t.y + t.height === h.y + h.height && t.x === h.x && t.width === h.width;
  };

  for (const [what, extra] of Object.entries({ plain: {}, 'position relative, clipped': { position: 'relative', overflow: 'hidden' }, 'px strings': { width: '312px', height: '660px' } } as Record<string, Partial<SceneNode>>)) {
    const m = await page(phone([bar, body, tabs], extra));
    check(`a drawn phone (${what}) holds its status bar and tab bar`, held(m, 'phone'), say(m, 'phone', 'sb', 'tb'));
    check(`the page is not pushed down (${what})`, m.get('hero')!.y === 0, say(m, 'hero'));
    check(`the phone's content starts under its status bar (${what})`, m.get('body')!.y === m.get('phone')!.y + 47, say(m, 'phone', 'body'));
  }
  const wrapped = await page(phone([{ id: 'screen', type: 'frame', width: '100%', height: '100%', children: [bar, body, tabs] }], { padding: 8 }));
  check('a screen inside a bezel holds them, not the bezel', held(wrapped, 'screen') && wrapped.get('sb')!.y === wrapped.get('phone')!.y + 8, say(wrapped, 'phone', 'screen', 'sb', 'tb'));
  const two = await layout(doc([{ id: 'row', type: 'frame', layout: 'horizontal', gap: 40, children: [
    phone([{ ...bar, id: 'sb1' }], { id: 'p1' }), phone([{ ...bar, id: 'sb2' }], { id: 'p2' }),
  ] }], {}, 1440, 900));
  check('two phones side by side each hold their own', two.get('sb1')!.x === two.get('p1')!.x && two.get('sb2')!.x === two.get('p2')!.x && two.get('p2')!.x > 300, say(two, 'sb1', 'sb2'));
  const full = await page(phone([tabs, { id: 'hi', type: 'home-indicator' }, { id: 'long', type: 'frame', height: '100%' }]));
  check('content stops above the tab bar, and the home pill sits inside its inset',
    full.get('long')!.y + full.get('long')!.height === full.get('tb')!.y && full.get('hi')!.y + full.get('hi')!.height === full.get('tb')!.y + full.get('tb')!.height, say(full, 'long', 'tb', 'hi'));

  const barWrap = (extra: Partial<SceneNode> = {}): SceneNode => ({ id: 'wrap', type: 'frame', children: [tabs], ...extra });
  const thin = await page(phone([bar, body, barWrap()]));
  check('a tab bar in a frame of its own still sits at the phone\'s bottom', held(thin, 'phone'), say(thin, 'phone', 'wrap', 'tb'));
  const fill = await page(phone([bar, barWrap(), { id: 'long', type: 'frame', height: '100%' }]));
  check('and the phone\'s content stops above it', fill.get('long')!.y + fill.get('long')!.height === fill.get('tb')!.y, say(fill, 'long', 'tb'));
  const under = await page(phone([bar, { id: 'photo', type: 'frame', position: 'absolute', x: 0, y: 0, width: 312, height: 300, fill: '#333' }]));
  check('a photo placed at the phone\'s top runs under the status bar', under.get('photo')!.y === under.get('sb')!.y, say(under, 'photo', 'sb'));

  // What stays pinned to the screen.
  const screen = (f: Partial<SceneNode>) => layout(doc([{ id: 'phone', type: 'frame', children: [bar, body, tabs], ...f }]));
  for (const [what, f] of Object.entries({ 'as wide as the screen': { width: 390, height: 1200 }, 'sized in percent': { width: '100%', height: '100%' }, 'with a width but no height': { width: 360 } } as Record<string, Partial<SceneNode>>)) {
    const m = await screen(f);
    check(`twin: in a frame ${what}, the bars pin to the screen`, m.get('sb')!.y === 0 && m.get('sb')!.width === 390 && m.get('tb')!.y === 844 - 83 && m.get('body')!.y === 47, say(m, 'sb', 'tb', 'body'));
  }
  const authored = await page(phone([{ ...bar, position: 'fixed' }, body]));
  check('twin: an authored position "fixed" still pins to the page', authored.get('sb')!.y === 0 && authored.get('hero')!.y === 47, say(authored, 'sb', 'hero'));
}

// ── FR-D2 / FR-D4: primitive sizes at 390 and 1440, both themes ──────────
{
  console.log('\n── primitive sizes ──');
  for (const [theme, vars] of [['light', LIGHT], ['dark', DARK]] as const) {
    for (const w of [390, 1440]) {
      const r = await layout(doc([
        { id: 'col', type: 'frame', layout: 'vertical', height: 120, children: [
          { id: 'bsm', type: 'button', label: 'Small', size: 'sm' },
          { id: 'bmd', type: 'button', label: 'Medium' },
          { id: 'blg', type: 'button', label: 'Large', size: 'lg' },
        ] },
        { id: 'r1', type: 'list-row', title: 'One line' },
        { id: 'r2', type: 'list-row', title: 'Two lines', subtitle: 'Subtitle' },
      ], {}, w, 900), vars);
      const hs = ['bsm', 'bmd', 'blg', 'r1', 'r2'].map((id) => r.get(id)!.height);
      check(`${theme} @${w}: buttons 32/44/52 (even in a 120px column), list rows 44/56`, hs.join() === '32,44,52,44,56', hs.join());
    }
  }
}

// ── render invariance: metadata.surface, viewport meta ────────────────────
{
  console.log('\n── invariance ──');
  const web = createCanvas('inv', undefined, { width: 390, height: 844 });
  web.root.children = [{ id: 't', type: 'text', content: 'Same pixels', fontSize: 20 }, { id: 'b', type: 'button', label: 'Go' }];
  const mobile = structuredClone(web);
  mobile.metadata = { ...mobile.metadata, surface: { type: 'mobile', device: 'iphone-390' } };
  const shot = async (c: typeof web) => takeScreenshot(renderToHtml(c.root, 390, 844, c), { width: 390, height: 844, scale: 1 });
  check('changing only metadata.surface leaves the screenshot byte-identical', (await shot(web)) === (await shot(mobile)));
  const html = renderToHtml(web.root, 390, 844, web);
  const noMeta = html.replace('<meta name="viewport" content="width=device-width, initial-scale=1">\n', '');
  check('the viewport meta changes no capture', html !== noMeta
    && (await takeScreenshot(html, { width: 390, height: 844, scale: 1 })) === (await takeScreenshot(noMeta, { width: 390, height: 844, scale: 1 })));
  const fits = doc([{ id: 't', type: 'text', content: 'Fits' }]);
  const asMin = renderToHtml(fits, 390, 844);
  const asHeight = asMin.replace('; min-height: max-content', '');
  check('a canvas whose content fits renders byte-identically to the old fixed height', asMin !== asHeight
    && (await takeScreenshot(asMin, { width: 390, height: 844, scale: 1 })) === (await takeScreenshot(asHeight, { width: 390, height: 844, scale: 1 })));
}

// ── fullPage: pinned elements at the image ends ───────────────────────────
{
  console.log('\n── fullPage ──');
  const root = doc([{ id: 'tall', type: 'frame', height: 1600, fill: '#FFFFFF' }, { id: 'bar', type: 'frame', position: 'fixed', bottom: 0, height: 60, fill: '#FF0000' }]);
  const png = Buffer.from(await takeScreenshot(renderToHtml(root, 390, 844), { width: 390, height: 844, scale: 1, fullPage: true }), 'base64');
  const height = png.readUInt32BE(20);
  check('fullPage grows the capture to the content (1600)', height === 1600, String(height));
}

// ── verify-round regressions ──────────────────────────────────────────────
{
  console.log('\n── verify-round regressions ──');
  // A web page's main column filling the artboard keeps filling it.
  const web = await layout(doc([{ id: 'nav', type: 'frame', height: 64 }, { id: 'main', type: 'frame', height: '100%', justifyContent: 'center', children: [{ id: 'mt', type: 'text', content: 'Centred' }] }], {}, 1440, 900));
  check('web: nav 64 + main height:100% → root stays 900, main fills 836', web.get('doc')!.height === 900 && web.get('main')!.height === 836 && web.get('nav')!.height === 64, `${web.get('doc')!.height} / ${web.get('main')!.height}`);
  const webTall = await layout(doc([{ id: 'nav', type: 'frame', height: 64 }, { id: 'main', type: 'frame', height: '100%', children: [{ id: 'big', type: 'frame', height: 1500 }] }], {}, 1440, 900));
  check('…and grows with taller content', webTall.get('main')!.height === 1500 && webTall.get('doc')!.height === 1564, `${webTall.get('main')!.height} / ${webTall.get('doc')!.height}`);
  const floor = await layout(doc([{ id: 't', type: 'text', content: 'x' }], { minHeight: 1000 }));
  check('an authored root minHeight is honoured', floor.get('doc')!.height === 1000, String(floor.get('doc')!.height));

  // A 390 root captured wider: pinned chrome stays in the root's column.
  const tb: SceneNode = { id: 'tb', type: 'tab-bar', items: [{ icon: 'house', label: 'A' }, { icon: 'user', label: 'B' }] };
  const wideRoot = doc([tb], SAFE);
  const wide = await computeLayout(renderToHtml(resolveVariables(wideRoot, LIGHT), 1440, 844), undefined, 5, { width: 1440, height: 844 });
  const wideTab = (function find(list: LayoutRect[]): LayoutRect | undefined { for (const r of list) { if (r.nodeId === 'tb') return r; const f = r.children && find(r.children); if (f) return f; } return undefined; })(wide)!;
  check('a 390 root captured at 1440: the tab bar is 390 wide at the root\'s left edge', wideTab.width === 390 && wideTab.x === 0, JSON.stringify(wideTab));

  // fullPage on a short design matches the plain capture.
  const short = doc([{ id: 'c', type: 'frame', height: '100%', justifyContent: 'center', children: [{ id: 'ct', type: 'text', content: 'Centred' }] }]);
  const html = renderToHtml(short, 390, 844);
  check('fullPage of a design that fits equals the plain capture', (await takeScreenshot(html, { width: 390, height: 844, scale: 1, fullPage: true })) === (await takeScreenshot(html, { width: 390, height: 844, scale: 1 })));

  // A sheet's rows keep their height and scroll.
  const sheetRows = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, type: 'frame' as const, height: 56, children: [{ id: `s${i}t`, type: 'text' as const, content: `Row ${i}` }] }));
  const sheet = await layout(doc([{ id: 'sh', type: 'sheet', detent: 'medium', children: sheetRows }], SAFE));
  check('rows in a medium sheet keep 56px (the panel scrolls)', [...Array(12).keys()].every((i) => sheet.get(`s${i}`)!.height === 56), String(sheet.get('s0')!.height));

  // Labels: short trailing text survives a long title; a long button label truncates.
  const measured = await withPage(async (page) => {
    await page.setViewport({ width: 390, height: 844 });
    await page.setContent(renderToHtml(resolveVariables(doc([
      { id: 'lr', type: 'list-row', title: 'A very long title that goes on and on past the edge of the row', trailing: { text: 'ok' } },
      { id: 'pad', type: 'frame', padding: [0, 16], children: [{ id: 'btn', type: 'button', label: 'A very long button label that would run far past the edge of a phone screen' }] },
    ]), LIGHT), 390, 844));
    return page.evaluate(() => {
      const labels = [...document.querySelectorAll('[data-node-id="lr"] [data-fs-label]')] as HTMLElement[];
      const btn = document.querySelector('[data-node-id="btn"]') as HTMLElement;
      const btnLabel = btn.querySelector('[data-fs-label]') as HTMLElement;
      return { okWidth: labels[1].getBoundingClientRect().width, okScroll: labels[1].scrollWidth, btnWidth: btn.getBoundingClientRect().width, btnTruncates: btnLabel.scrollWidth > btnLabel.clientWidth };
    });
  });
  check('a short trailing text keeps its width beside a long title', measured.okWidth >= measured.okScroll - 1, JSON.stringify(measured));
  check('a long button label truncates inside the column', measured.btnWidth <= 358 && measured.btnTruncates, JSON.stringify(measured));

  // The FAB rises exactly 16px above the band.
  const fab = await withPage(async (page) => {
    await page.setViewport({ width: 390, height: 844 });
    await page.setContent(renderToHtml(doc([{ ...tb, variant: 'fab' }], SAFE), 390, 844));
    return page.evaluate(() => {
      const bar = document.querySelector('[data-node-id="tb"]') as HTMLElement;
      const band = bar.firstElementChild as HTMLElement;
      const circle = [...bar.querySelectorAll('div')].find((d) => d.style.width === '56px') as HTMLElement;
      return band.getBoundingClientRect().top - circle.getBoundingClientRect().top;
    });
  });
  check('the FAB rises 16px above the band', fab === 16, String(fab));
}

// ── post-3b regressions ───────────────────────────────────────────────────
{
  console.log('\n── post-3b regressions ──');
  const nav = await withPage(async (page) => {
    await page.setViewport({ width: 390, height: 844 });
    await page.setContent(renderToHtml(resolveVariables(doc([{ id: 'nb', type: 'nav-bar', title: 'Conversation with Alexander Hamilton', leading: { label: 'Back' }, trailing: [{ icon: 'search' }, { icon: 'plus' }] }]), LIGHT), 390, 844));
    return page.evaluate(() => {
      const bar = document.querySelector('[data-node-id="nb"]') as HTMLElement;
      const row = bar.firstElementChild as HTMLElement;
      const [left, title, right] = [...row.children].map((c) => c.getBoundingClientRect());
      return { leftEnd: left.right, titleStart: title.left, titleEnd: title.right, rightStart: right.left + (right.width - [...row.children[2].children].reduce((w, c) => w + c.getBoundingClientRect().width, 0)) };
    });
  });
  check('a long nav-bar title truncates between its actions, overlapping neither', nav.titleStart >= nav.leftEnd - 1 && nav.titleEnd <= nav.rightStart + 1, JSON.stringify(nav));
  const right = await computeLayout(renderToHtml(doc([{ id: 'r', type: 'frame', position: 'fixed', right: 0, width: 60, height: 40, y: 100 }]), 1440, 844), undefined, 5, { width: 1440, height: 844 });
  const rr = (function find(list: LayoutRect[]): LayoutRect | undefined { for (const r of list) { if (r.nodeId === 'r') return r; const f = r.children && find(r.children); if (f) return f; } return undefined; })(right)!;
  check('a right-pinned node on a 390 root captured at 1440 sits at the root\'s right edge', rr.x === 330, JSON.stringify(rr));
}

console.log(allPass ? '\nAll positioning checks passed.' : '\nSome positioning checks FAILED.');
process.exit(allPass ? 0 : 1);
