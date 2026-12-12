import '../env.js';
// Phase 35 slice D — the review against the direction: the checklist comes
// from the chosen candidate; the status follows the recorded answers, the
// canvas version and the direction; recording leaves the versionHash alone;
// framesmith checks the faces itself; and since Phase 36 every canvas whose
// project has a direction is ready only once the review passed, while a
// conventional project has nothing to review.
//
// Usage: npx tsx test/unit/test-direction-review.ts

import { createCanvas, addVariant, deleteCanvas, setCanvasDirectionReview } from '../../src/scene-graph.js';
import { parseAndExecute } from '../../src/operations.js';
import { loadPersistedWorkspaces, ensureDefaultWorkspaceAndProject, createWorkspace, createProject } from '../../src/workspaces.js';
import { writeDirection, validateReview, reviewChecklist, checkEvidence, REVIEW_IDS, type Candidate, type DirectionReviewRecord, type EvidenceRect } from '../../src/direction.js';
import { evaluateCanvas } from '../../src/evaluate.js';
import { buildEvaluateDirective } from '../../src/directive.js';
import { canvasVersionHash } from '../../src/version.js';
import { generateDesignSystem } from '../../src/design-language.js';
import type { Canvas } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

loadPersistedWorkspaces();
ensureDefaultWorkspaceAndProject();
const ws = createWorkspace('Kiln');
const project = createProject(ws.id, 'Site')!;

const candidates: Candidate[] = [0, 1, 2, 3, 4].map((i) => ({
  name: `Clay box ${i}`, world: `the side of a 50 lb box of clay ${i}`, thesis: 't', refuses: 'cream paper, a serif display and a terracotta accent',
  palette: { strategy: 'one-colour', ground: '#D2AE82', ink: '#14204A', accent: '#1E3A9E' },
  type: { display: i === 0 ? 'Big Shoulders Display' : `Face ${i}`, body: 'Archivo' },
  signature: 'the firing board in the hero', firstScreen: 'the headline and the firing board',
}));
const direction = (seed = '0000000000000000') => ({ candidates, seed, chosen: 0, chosenBy: 'seed' as const, at: new Date().toISOString() });
writeDirection(project.id, direction());

function page(purpose: 'marketing' | 'product', display = 'Big Shoulders Display'): Canvas {
  const canvas = createCanvas(`Page ${purpose}`, project.id);
  canvas.variables = generateDesignSystem('#1E3A9E', 'technical', { fonts: { display, body: 'Archivo' } }).variables;
  canvas.variables.colors = { ...canvas.variables.colors, 'bg-primary': '#D2AE82' };
  canvas.root.fill = '$bg-primary';
  parseAndExecute(canvas.root, `I("document", { type: "text", content: "No more “Is my bowl out yet?”", fontSize: "$display", color: "$text-primary" })`);
  canvas.metadata = { provenance: { at: new Date().toISOString(), purpose } };
  return canvas;
}
const answers = (failing?: string) => REVIEW_IDS.map((id) => ({ id, pass: id !== failing, ...(id === failing ? { note: 'the board sits below the fold' } : id !== 'refused' ? { evidence: ['hero'] } : {}) }));
const record = (canvas: Canvas, seed = '0000000000000000', failing?: string): DirectionReviewRecord =>
  ({ hash: canvasVersionHash(canvas), seed, chosen: 0, at: new Date().toISOString(), answers: answers(failing) });

// ---- Checklist and validation (FR-D1, FR-D3) --------------------------------
{
  const list = reviewChecklist(candidates[0]);
  check('four questions, in order', JSON.stringify(list.map((q) => q.id)) === JSON.stringify(REVIEW_IDS));
  check('each question quotes the candidate', list[0].question.includes('the headline and the firing board') && list[1].question.includes('the firing board in the hero') && list[2].question.includes('50 lb box of clay') && list[3].question.includes('a terracotta accent'));
  check('complete answers are valid', validateReview(answers()).length === 0);
  check('a missing question is refused, naming it', validateReview(answers().slice(1)).some((p) => p.includes('first-screen')));
  check('an unknown id is refused', validateReview([...answers(), { id: 'vibes', pass: true }]).some((p) => p.includes('must be one of')));
  check('a duplicate answer is refused', validateReview([...answers(), { id: 'world', pass: true }]).some((p) => p.includes('twice')));
  check('a failing answer without a note is refused', validateReview(answers().map((a) => a.id === 'world' ? { id: a.id, pass: false } : a)).some((p) => p.includes('needs a note')));
  check('a passing first-screen, signature or world answer without evidence is refused', ['first-screen', 'signature', 'world'].every((id) => validateReview(answers().map((a) => a.id === id ? { id: a.id, pass: true } : a)).some((p) => p.includes('must cite evidence'))));
  check('a passing refused answer needs no evidence', validateReview(answers().map((a) => a.id === 'refused' ? { id: a.id, pass: true } : a)).length === 0);
  check('evidence must be node ids', validateReview(answers().map((a) => a.id === 'world' ? { ...a, evidence: [''] } : a)).some((p) => p.includes('array of node ids')));
}

// ---- Checking the evidence against the page ----------------------------------
{
  // A 900px viewport over a page of six 400px sections plus a 64px nav (as
  // findRegions returns them for a scrolling page: its sections).
  const rects = new Map<string, EvidenceRect>([
    ['nav', { y: 0, width: 1440, height: 64 }],
    ...['hero', 'how', 'catches', 'files', 'proof', 'faq'].map((id, i) => [id, { y: 64 + i * 400, width: 1440, height: 400 }] as [string, EvidenceRect]),
    ['hero-board', { y: 300, width: 600, height: 300 }], ['swatches', { y: 120, width: 800, height: 200 }],
    ['how-chip', { y: 520, width: 200, height: 40 }], ['files-chip', { y: 1320, width: 200, height: 40 }], ['proof-chip', { y: 1720, width: 200, height: 40 }],
    ['hidden', { y: 900, width: 0, height: 0 }], ['below', { y: 1400, width: 300, height: 100 }],
  ]);
  const sections = ['hero', 'how', 'catches', 'files', 'proof', 'faq'].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) }));
  const parent: Record<string, string> = { 'hero-board': 'hero', swatches: 'hero', 'how-chip': 'how', 'files-chip': 'files', 'proof-chip': 'proof', below: 'files', hidden: 'catches' };
  const sectionOf = (id: string) => [parent[id] ?? id];
  const run = (a: { id: string; pass: boolean; evidence?: string[] }[]) => checkEvidence(a as never, rects, sections, sectionOf, 900);

  check('first-screen evidence inside the first viewport holds', run([{ id: 'first-screen', pass: true, evidence: ['hero-board'] }]).length === 0);
  check('first-screen evidence only below the fold fails', run([{ id: 'first-screen', pass: true, evidence: ['below'] }]).some((p) => p.startsWith('first-screen')));
  check('signature evidence that renders holds', run([{ id: 'signature', pass: true, evidence: ['hero-board'] }]).length === 0);
  check('signature evidence with no size fails, naming it', run([{ id: 'signature', pass: true, evidence: ['hidden'] }]).some((p) => p.includes('hidden')));
  const heroOnly = run([{ id: 'world', pass: true, evidence: ['hero-board', 'swatches'] }]);
  check('world evidence in the hero alone fails (the fs-3 case), naming the region', heroOnly.some((p) => p.includes('1 of 6 regions (Hero)') && p.includes('at least 3')), heroOnly.join(' | '));
  check('...and names the regions it is missing from', heroOnly.some((p) => p.includes('Not in: How, Catches, Files, Proof, Faq')), heroOnly.join(' | '));
  check('world evidence in half the sections holds', run([{ id: 'world', pass: true, evidence: ['hero-board', 'how-chip', 'files-chip'] }]).length === 0);
  check('the nav is not a section (under 120px)', !sections.some((s) => s.id === 'nav') && run([{ id: 'world', pass: true, evidence: ['nav', 'hero-board', 'how-chip'] }]).some((p) => p.includes('2 of 6')));
  check('a page with no regions cannot pass world', checkEvidence([{ id: 'world', pass: true, evidence: ['hero-board'] }] as never, rects, [], sectionOf, 900).some((p) => p.includes('no regions')));
  check('a failing answer is not checked', run([{ id: 'world', pass: false, evidence: ['hero-board'] }]).length === 0);
}
{
  // A review that failed on its evidence reads failed, and evaluate says why.
  const canvas = page('marketing');
  setCanvasDirectionReview(canvas.id, { ...record(canvas), evidenceProblems: ['world: the cited evidence is in 1 of 6 sections (Hero); the idea must show in at least 3.'] });
  const r = await evaluateCanvas(canvas, { mode: 'fast' });
  check('evidence problems fail the review', r.directionReview?.status === 'failed' && r.directionReview.evidenceProblems?.length === 1 && !r.directionReview.failed);
  const d = buildEvaluateDirective(r);
  check('...and the directive names them', d.ready === false && /on its evidence: world: the cited evidence is in 1 of 6/.test(d.directive));
}

// ---- Status (FR-D1) ----------------------------------------------------------
{
  const canvas = page('marketing');
  let r = await evaluateCanvas(canvas, { mode: 'fast' });
  const dr = r.directionReview;
  check('directionReview is present when the project has a direction', dr?.gates === true && dr.checklist.length === 4 && dr.direction.name === 'Clay box 0');
  check('...missing before any review', r.directionReview?.status === 'missing' && r.directionReview.gates === true);

  const before = canvasVersionHash(canvas);
  setCanvasDirectionReview(canvas.id, record(canvas));
  check('recording a review does not move the versionHash', canvasVersionHash(canvas) === before);
  r = await evaluateCanvas(canvas, { mode: 'fast' });
  check('...passed once every answer passes for this version', r.directionReview?.status === 'passed' && !!r.directionReview.recordedAt);

  parseAndExecute(canvas.root, `I("document", { type: "text", content: "A new section" })`);
  r = await evaluateCanvas(canvas, { mode: 'fast' });
  check('stale once the design changes', r.directionReview?.status === 'stale');

  setCanvasDirectionReview(canvas.id, record(canvas, '0000000000000000', 'first-screen'));
  r = await evaluateCanvas(canvas, { mode: 'fast' });
  check('failed when an answer fails, with its note', r.directionReview?.status === 'failed' && r.directionReview.failed?.[0]?.id === 'first-screen' && /below the fold/.test(r.directionReview.failed[0].note ?? ''));

  setCanvasDirectionReview(canvas.id, record(canvas));
  writeDirection(project.id, { ...direction(), chosen: 1, chosenBy: 'user' });
  r = await evaluateCanvas(canvas, { mode: 'fast' });
  check('stale once the user chooses another candidate (same seed)', r.directionReview?.status === 'stale');
  writeDirection(project.id, direction());

  setCanvasDirectionReview(canvas.id, record(canvas));
  writeDirection(project.id, direction('0000000000000005'));
  r = await evaluateCanvas(canvas, { mode: 'fast' });
  check('stale once the project rolls another direction', r.directionReview?.status === 'stale');
  writeDirection(project.id, direction());
}

// ---- Facts framesmith checks itself (FR-D2) ---------------------------------
{
  const own = await evaluateCanvas(page('marketing'), { mode: 'fast' });
  check('the direction\'s own faces raise nothing', !own.issues.some((i) => i.category === 'consistency' && /not one of its direction's faces/.test(i.message)));

  const stray = await evaluateCanvas(page('marketing', 'Fraunces'), { mode: 'fast' });
  const face = stray.issues.filter((i) => i.category === 'consistency' && /"Fraunces"/.test(i.message));
  check('a stray face on a marketing canvas is a consistency warning naming it', face.length === 1 && face[0].severity === 'warning');
  const product = await evaluateCanvas(page('product', 'Fraunces'), { mode: 'fast' });
  check('...and a warning on a product canvas too (Phase 36)', product.issues.some((i) => i.category === 'consistency' && i.severity === 'warning' && /"Fraunces"/.test(i.message)));

  const mono = page('marketing');
  parseAndExecute(mono.root, `I("document", { type: "text", content: "1,204 pieces", fontFamily: "JetBrains Mono" })
I("document", { type: "text", content: "system", fontFamily: "system-ui" })`);
  const m = await evaluateCanvas(mono, { mode: 'fast' });
  check('a mono face and a system face are fine', !m.issues.some((i) => /not one of its direction's faces/.test(i.message)));

  const warm = page('product', 'Fraunces');
  warm.variables.colors = { ...warm.variables.colors, 'bg-primary': '#FDF5F2', accent: '#BA5830' };
  const w = await evaluateCanvas(warm, { mode: 'fast' });
  check('a product canvas in warm-paper with a direction gets the default-look tell, once', w.issues.filter((i) => /warm-paper/.test(i.message)).length === 1 && w.issues.some((i) => i.tell === 'default-look'));
  const wm = page('marketing', 'Fraunces');
  wm.variables.colors = { ...wm.variables.colors, 'bg-primary': '#FDF5F2', accent: '#BA5830' };
  const wmr = await evaluateCanvas(wm, { mode: 'fast' });
  check('...and so does a marketing canvas', wmr.issues.filter((i) => /warm-paper/.test(i.message)).length === 1 && wmr.issues.some((i) => i.tell === 'default-look'));
}

// ---- The gate (FR-D4) ---------------------------------------------------------
{
  const canvas = page('marketing');
  const missing = buildEvaluateDirective(await evaluateCanvas(canvas, { mode: 'fast' }));
  check('a marketing page with no review is not ready, though nothing else blocks', missing.ready === false && missing.blocking === 0);
  check('...and is told to answer from a screenshot at the canvas width', /screenshot at the canvas width/.test(missing.directive) && /design_direction\(\{ canvasId, review/.test(missing.directive));
  check('...handing a subagent only the screenshot and the checklist', /subagent, hand it ONLY that screenshot and the checklist/.test(missing.directive));

  setCanvasDirectionReview(canvas.id, record(canvas));
  const passed = await evaluateCanvas(canvas, { mode: 'fast' });
  check('the fixture has nothing else blocking', buildEvaluateDirective(passed).blocking === 0, passed.issues.filter((i) => i.severity !== 'info').map((i) => i.message).join(' | '));
  check('once passed, a marketing page is READY', buildEvaluateDirective(passed).ready === true, buildEvaluateDirective(passed).directive.slice(0, 200));
  check('...and the directive no longer mentions the review', !/direction review|Review the build against/.test(buildEvaluateDirective(passed).directive));

  setCanvasDirectionReview(canvas.id, record(canvas, '0000000000000000', 'signature'));
  const failed = buildEvaluateDirective(await evaluateCanvas(canvas, { mode: 'fast' }));
  check('a failed review is not ready and names what failed', failed.ready === false && /failed on signature/.test(failed.directive));

  const product = page('product');
  const pr = await evaluateCanvas(product, { mode: 'fast' });
  const pd = buildEvaluateDirective(pr);
  check('a product canvas with no review is not ready either (Phase 36)', pd.ready === false && pd.blocking === 0, pd.directive.slice(0, 200));
  check('...its review gates', pr.directionReview?.gates === true);
  check('...and the directive says "this canvas", not "marketing page"', /this canvas has not passed its direction review/.test(pd.directive) && !/Optional on a product screen/.test(pd.directive));
  setCanvasDirectionReview(product.id, record(product));
  check('once passed, a product canvas is READY', buildEvaluateDirective(await evaluateCanvas(product, { mode: 'fast' })).ready === true);
}

// ---- State variants inherit their base's review (Phase 36 slice C) -----------
{
  const base = page('product');
  const variant = addVariant(base.id, 'empty').canvas;
  const vr = await evaluateCanvas(variant, { mode: 'fast' });
  const vrr = vr.directionReview;
  check('a state variant reports its base screen\'s review, naming the base', vrr?.gates === true && vrr.status === 'missing' && vrr.inheritedFrom?.canvasId === base.id, JSON.stringify(vrr?.gates ? vrr.inheritedFrom : vrr));
  const vd = buildEvaluateDirective(vr);
  check('...not ready while the base has no passed review, told to review the base', vd.ready === false && vd.directive.includes(`(${base.id}): review and record it on that canvas`), vd.directive.slice(0, 300));

  setCanvasDirectionReview(base.id, record(base));
  const after = await evaluateCanvas(variant, { mode: 'fast' });
  check('once the base passes, the variant passes too, with no review of its own', after.directionReview?.status === 'passed' && variant.metadata?.directionReview === undefined && buildEvaluateDirective(after).ready === true, buildEvaluateDirective(after).directive.slice(0, 200));

  parseAndExecute(variant.root, `I("document", { type: "text", content: "Add your first recording", fontSize: 16, color: "$text-primary" })`);
  check('editing the variant does not stale it: the base\'s version is what was reviewed', (await evaluateCanvas(variant, { mode: 'fast' })).directionReview?.status === 'passed');

  parseAndExecute(base.root, `I("document", { type: "text", content: "Changed", fontSize: 16, color: "$text-primary" })`);
  check('editing the base stales the variant with it', (await evaluateCanvas(variant, { mode: 'fast' })).directionReview?.status === 'stale');

  const drifted = addVariant(base.id, 'loading').canvas;
  drifted.variables.typography = { ...drifted.variables.typography, display: { ...drifted.variables.typography!['display'], fontFamily: 'Fraunces' } };
  const stray = await evaluateCanvas(drifted, { mode: 'fast' });
  check('the face check still runs on the variant itself: a stray face there is a warning', stray.issues.some((i) => i.category === 'consistency' && i.severity === 'warning' && /"Fraunces"/.test(i.message)));

  deleteCanvas(base.id);
  const orphan = await evaluateCanvas(variant, { mode: 'fast' });
  check('a variant whose base is gone stands alone: its own (missing) review', orphan.directionReview?.gates === true && orphan.directionReview.inheritedFrom === undefined && orphan.directionReview.status === 'missing');
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
