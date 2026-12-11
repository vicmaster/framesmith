// Rebuilds docs/framesmith-directions.jpg — the README gallery's "one brief, three
// directions" image: the first screen of three landing pages for framesmith, each
// built by an agent in framesmith from the same brief, around a different design
// direction picked by seed (design_direction). The canvases and their directions are
// checked in under .framesmith/showcase-*/ and .framesmith/directions.json.
//
// Before writing it, the script holds every page to the bar the gallery claims: no
// warning, error or cliche tell from canvas_evaluate in detailed mode (and no error or
// cliche tell in fast mode, whose layout-dependent warnings, prose measure and the
// hit-target spacing exception, are estimates that detailed mode measures), a
// CLEAN stress run, its own fonts (a fallback changes the page), a marketing purpose,
// and a direction review that passed for the current version with evidence cited for
// every passing first-screen, signature and world answer. Exits non-zero, writing
// nothing, if any page falls short.
//
// Usage: npx tsx scripts/build-directions-gallery.ts   (needs Chrome, and the network
// on first run, to fetch the pages' fonts)

import '../test/env.js';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { EVIDENCE_IDS } from '../src/direction.js';
import { evaluateCanvas } from '../src/evaluate.js';
import { expandTree } from '../src/expand.js';
import { bodyFontFamilyFromTokens, ensureFontsForRender } from '../src/fonts.js';
import { renderToHtml } from '../src/renderer.js';
import { readWorkspaceFile, setRepoBackend } from '../src/repo-store.js';
import { listCanvases, getCanvas, loadPersistedCanvases } from '../src/scene-graph.js';
import { computeLayout, shutdown, takeScreenshot, withPage } from '../src/screenshot.js';
import { applyPerturbation, compareLayouts, PERTURBATION_NAMES } from '../src/stress.js';
import type { Canvas } from '../src/types.js';
import { resolveVariables } from '../src/variables.js';
import { getCanvasTokens, loadRepoWorkspace } from '../src/workspaces.js';

const ROOT = resolve(import.meta.dirname, '..');
const OUTPUT = join(ROOT, 'docs', 'framesmith-directions.jpg');
const PAGES = [
  'framesmith landing · drafting sheet',
  'framesmith landing · press proof',
  'framesmith landing · paint chip',
];
/** Each hero is drawn at this share of its 1440px artboard. */
const SCALE = 0.6;
const GAP = 24;
const FILL = '#0E0F11';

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
for (const name of PAGES) {
  const canvas = byName(name);
  const { tokens, opts, size, warnings } = await prepare(canvas);
  problems.push(...warnings.map((w) => `${name} font: ${w}`));
  if (canvas.metadata?.provenance?.purpose !== 'marketing') problems.push(`${name}: not marked as a marketing page`);
  const answers = canvas.metadata?.directionReview?.answers ?? [];
  const unbacked = answers.filter((a) => a.pass && EVIDENCE_IDS.includes(a.id) && !a.evidence?.length).map((a) => a.id);
  if (unbacked.length) problems.push(`${name}: the review's passing ${unbacked.join(', ')} cite no evidence`);
  for (const mode of ['fast', 'detailed'] as const) {
    const result = await evaluateCanvas(canvas, { mode, renderOpts: opts });
    for (const i of result.issues) {
      const blocks = i.category === 'cliche' || i.severity === 'error' || (mode === 'detailed' && i.severity === 'warning');
      if (blocks) problems.push(`${name} ${mode}: ${i.severity} ${i.rule ?? i.tell ?? i.category} @${i.nodeId}: ${i.message}`);
    }
    if (result.directionReview?.status !== 'passed') {
      problems.push(`${name} ${mode}: direction review is ${result.directionReview?.status ?? 'absent'}${result.directionReview?.evidenceProblems ? ` (${result.directionReview.evidenceProblems.join(' ')})` : ''}`);
    }
    console.log(`${name} ${mode}: ${result.overallScore}/100, review ${result.directionReview?.status}`);
  }

  const base = expandTree(canvas.root, canvas).root;
  const layoutOf = (root: typeof base) => computeLayout(renderToHtml(resolveVariables(structuredClone(root), tokens), size.width, size.height, canvas, opts), undefined, 25, size);
  const baseline = await layoutOf(base);
  for (const perturbation of PERTURBATION_NAMES) {
    const { root, touched } = applyPerturbation(perturbation, base, { type: 'web' });
    for (const f of compareLayouts(baseline, await layoutOf(root), touched, size.width)) {
      if (f.severity === 'warning') problems.push(`${name} stress ${perturbation}: ${f.kind} @${f.nodeId}: ${f.detail}`);
    }
  }
  console.log(`${name} stress: done`);
}
if (problems.length) {
  console.error(`Not written: a page falls short of the gallery bar.\n${problems.join('\n')}`);
  await shutdown();
  process.exit(1);
}

// The first screen of each page, at its own artboard size (fonts are cached by now).
const heroes: string[] = [];
let width = 0;
let height = 0;
for (const name of PAGES) {
  const { html, size } = await prepare(byName(name));
  heroes.push(`data:image/png;base64,${await takeScreenshot(html, { ...size, scale: 1 })}`);
  width = size.width;
  height = size.height;
}
// A string function: see the __name note in screenshot.ts.
const jpeg = await withPage((p) => p.evaluate(`(async function (srcs, w, h, scale, gap, fill) {
  var imgs = await Promise.all(srcs.map(function (s) { var i = new Image(); i.src = s; return i.decode().then(function () { return i; }); }));
  var cw = Math.round(w * scale), ch = Math.round(h * scale);
  var c = document.createElement('canvas');
  c.width = cw * imgs.length + gap * (imgs.length + 1);
  c.height = ch + gap * 2;
  var x = c.getContext('2d');
  x.fillStyle = fill; x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = 'high';
  imgs.forEach(function (img, k) { x.drawImage(img, 0, 0, w, h, gap + k * (cw + gap), gap, cw, ch); });
  return c.toDataURL('image/jpeg', 0.9);
})(${JSON.stringify(heroes)}, ${width}, ${height}, ${SCALE}, ${GAP}, ${JSON.stringify(FILL)})`)) as string;
writeFileSync(OUTPUT, Buffer.from(jpeg.slice(jpeg.indexOf(',') + 1), 'base64'));
console.log(`Wrote ${OUTPUT}`);
await shutdown();
