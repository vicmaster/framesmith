// Phase 36 slice B — the regions the review's world evidence is counted
// against. A scrolling page keeps its sections; an app shell's sidebar and main
// pane become the sidebar plus the main pane's panels; a thin rail or toolbar
// never counts; and evidence on a wrapper covers the regions inside it only
// when the wrapper paints a surface of its own. The fixtures are four canvases
// from the 2026-12-12 product-screen experiment (frames only, with the boxes
// they rendered).
//
// Usage: npx tsx test/unit/test-regions.ts

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findRegions, regionIndex, checkEvidence, REGION_MIN_SIZE, type RegionNode, type ReviewAnswer } from '../../src/direction.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

type Box = { width: number; height: number };
const rectsOf = (o: Record<string, Box>) => new Map(Object.entries(o));
const names = (rs: { id: string; name?: string }[]) => rs.map((r) => r.name ?? r.id).join(', ');

// ---- The rule on hand-built trees ---------------------------------------------
{
  // A landing page: six full-width sections and a 64px nav.
  const root: RegionNode = { id: 'doc', children: [{ id: 'nav' }, ...['hero', 'how', 'catches', 'files', 'proof', 'faq'].map((id) => ({ id, children: [{ id: `${id}-inner` }] }))] };
  const rects: Record<string, Box> = { nav: { width: 1440, height: 64 } };
  for (const id of ['hero', 'how', 'catches', 'files', 'proof', 'faq']) { rects[id] = { width: 1440, height: 400 }; rects[`${id}-inner`] = { width: 1200, height: 380 }; }
  const regions = findRegions(root, rectsOf(rects));
  check('a scrolling page with three or more sections is its sections, unchanged', names(regions) === 'hero, how, catches, files, proof, faq', names(regions));

  // An app shell: one Shell child, holding a sidebar and a main pane of panels.
  const app: RegionNode = { id: 'doc', fill: '$bg', children: [{ id: 'shell', fill: '$bg', children: [
    { id: 'sidebar', name: 'Sidebar' },
    { id: 'main', children: [{ id: 'toolbar' }, { id: 'p1', name: 'Timeline' }, { id: 'p2', name: 'Transcript' }] },
  ] }] };
  const appRects = rectsOf({
    shell: { width: 1440, height: 900 }, sidebar: { width: 240, height: 900 }, main: { width: 1200, height: 900 },
    toolbar: { width: 1200, height: 48 }, p1: { width: 1200, height: 400 }, p2: { width: 1200, height: 452 },
  });
  const appRegions = findRegions(app, appRects);
  check('an app shell steps down to the sidebar plus the main pane\'s panels', names(appRegions) === 'Sidebar, Timeline, Transcript', names(appRegions));
  check('...in document order, and a 48px toolbar is not a region', !appRegions.some((r) => r.id === 'toolbar'));

  // A thin icon rail is tall but too narrow.
  const rail = findRegions({ id: 'doc', children: [{ id: 'rail' }, { id: 'a' }, { id: 'b' }, { id: 'c' }] },
    rectsOf({ rail: { width: 56, height: 900 }, a: { width: 400, height: 900 }, b: { width: 400, height: 900 }, c: { width: 400, height: 900 } }));
  check(`a ${56}px rail is not a region (both sides must clear ${REGION_MIN_SIZE}px)`, names(rail) === 'a, b, c', names(rail));

  // Two panes: the review steps into the larger one, here a split of two panels.
  const split = findRegions({ id: 'doc', children: [{ id: 'list', children: [{ id: 'l1' }] }, { id: 'detail', children: [{ id: 'd1' }, { id: 'd2' }] }] },
    rectsOf({ list: { width: 400, height: 900 }, detail: { width: 1040, height: 900 }, l1: { width: 400, height: 900 }, d1: { width: 1040, height: 500 }, d2: { width: 1040, height: 400 } }));
  check('two panes: it steps into the larger, keeping the other', names(split) === 'list, d1, d2', names(split));
  const balanced = findRegions({ id: 'doc', children: [{ id: 'a', children: [{ id: 'a1' }, { id: 'a2' }] }, { id: 'b' }, { id: 'small' }] },
    rectsOf({ a: { width: 500, height: 900 }, b: { width: 500, height: 900 }, small: { width: 130, height: 130 }, a1: { width: 500, height: 450 }, a2: { width: 500, height: 450 } }));
  check('three regions already: no stepping, whatever their sizes', names(balanced) === 'a, b, small', names(balanced));
  const emptyLarger = findRegions({ id: 'doc', children: [{ id: 'a', children: [{ id: 'a1' }, { id: 'a2' }] }, { id: 'b' }] },
    rectsOf({ a: { width: 700, height: 900 }, b: { width: 740, height: 900 }, a1: { width: 700, height: 450 }, a2: { width: 700, height: 450 } }));
  check('when the larger has nothing inside that qualifies, it stops there', names(emptyLarger) === 'a, b', names(emptyLarger));

  // Wrappers inside wrappers: at most three steps, never into nothing.
  const deep: RegionNode = { id: 'doc', children: [{ id: 'w1', children: [{ id: 'w2', children: [{ id: 'w3', children: [{ id: 'w4', children: [{ id: 'x' }, { id: 'y' }, { id: 'z' }] }] }] }] }] };
  const deepRects = rectsOf(Object.fromEntries(['w1', 'w2', 'w3', 'w4', 'x', 'y', 'z'].map((id) => [id, { width: 1000, height: 800 }])));
  check('it steps down at most three levels', names(findRegions(deep, deepRects)) === 'w4', names(findRegions(deep, deepRects)));
  const leaf = findRegions({ id: 'doc', children: [{ id: 'only' }] }, rectsOf({ only: { width: 1440, height: 900 } }));
  check('a single region with nothing inside stays that region', names(leaf) === 'only', names(leaf));

  // Evidence on a wrapper.
  const wrapped: RegionNode = { id: 'doc', fill: '$bg-primary', children: [
    { id: 'shell', fill: '$bg-primary', children: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] },
    { id: 'paper', fill: '$bg-surface', children: [{ id: 'd' }, { id: 'e' }] },
    { id: 'framed', stroke: '$border', strokeWidth: 1, children: [{ id: 'f' }] },
  ] };
  const idx = regionIndex([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }, { id: 'f' }], wrapped);
  check('a layout wrapper that repeats the page fill covers no region', idx.get('shell') === undefined);
  check('a wrapper that paints its own surface covers every region inside it', JSON.stringify(idx.get('paper')) === '["d","e"]');
  check('...and so does one with a stroke', JSON.stringify(idx.get('framed')) === '["f"]');
  check('the canvas root covers nothing', idx.get('doc') === undefined);
}

// ---- The experiment's canvases --------------------------------------------------
type Fixture = { source: string; size: Box; root: RegionNode; rects: Record<string, Box>; worldEvidence?: string[] };
const load = (file: string): Fixture => JSON.parse(readFileSync(join('test/fixtures/regions', file), 'utf-8'));
const regionsOf = (f: Fixture) => findRegions(f.root, rectsOf(f.rects));

{
  const desktop = load('desktop-fsd-2.json');
  const r = regionsOf(desktop);
  check('desktop editor: one root block becomes its three panes', names(r) === 'Timeline, Bottom, Inspector', names(r));
  const world = (evidence: string[]) => checkEvidence([{ id: 'world', pass: true, evidence } as ReviewAnswer], rectsOf(desktop.rects) as never, r, (id) => regionIndex(r, desktop.root).get(id), desktop.size.height);
  check('...its recorded world evidence still passes', world(desktop.worldEvidence ?? []).length === 0, world(desktop.worldEvidence ?? []).join(' | '));
  const inspectorOnly = world([r.find((x) => x.name === 'Inspector')!.id]);
  check('...but evidence in the Inspector alone now fails (under sections it passed: 1 of 1)', inspectorOnly.some((p) => p.includes('1 of 3 regions (Inspector)')), inspectorOnly.join(' | '));
}
{
  const dash = load('dashboard-fs.json');
  const r = regionsOf(dash);
  check('dashboard: one Shell becomes the sidebar plus six cards', r.length === 7 && r[0].name === 'Sidebar', names(r));
  const shellId = dash.root.children?.[0]?.id ?? '';
  const viaShell = checkEvidence([{ id: 'world', pass: true, evidence: [shellId] } as ReviewAnswer], rectsOf(dash.rects) as never, r, (id) => regionIndex(r, dash.root).get(id), dash.size.height);
  check('...and citing the Shell (a layout wrapper) covers none of them', viaShell.some((p) => p.includes('0 of 7 regions')), viaShell.join(' | '));
}
{
  const phone = load('mobile-fsd-1.json');
  const r = regionsOf(phone);
  check('phone list: the aisles (and the tally) are the regions', r.length === 7 && r.filter((x) => x.name?.startsWith('Aisle')).length === 6, names(r));
  const world = checkEvidence([{ id: 'world', pass: true, evidence: phone.worldEvidence ?? [] } as ReviewAnswer], rectsOf(phone.rects) as never, r, (id) => regionIndex(r, phone.root).get(id), phone.size.height);
  check('...and the recorded evidence, the receipt paper every aisle is printed on, covers them all', world.length === 0, world.join(' | '));
}
{
  const store = load('ecommerce-fsd-1.json');
  const r = regionsOf(store);
  check('store product page: its five sections, as under the section rule', names(r) === 'Hero, Origin, Tasting, Brewing, Footer', names(r));
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
