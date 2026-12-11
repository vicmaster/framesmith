import '../env.js';
// Phase 35 slice D — the review against the direction: the checklist comes
// from the chosen candidate; the status follows the recorded answers, the
// canvas version and the direction; recording leaves the versionHash alone;
// framesmith checks the faces (and, on a product canvas, the default look)
// itself; and a marketing page is ready only once the review passed, while a
// product screen is only advised.
//
// Usage: npx tsx test/unit/test-direction-review.ts

import { createCanvas, setCanvasDirectionReview } from '../../src/scene-graph.js';
import { parseAndExecute } from '../../src/operations.js';
import { loadPersistedWorkspaces, ensureDefaultWorkspaceAndProject, createWorkspace, createProject } from '../../src/workspaces.js';
import { writeDirection, validateReview, reviewChecklist, REVIEW_IDS, type Candidate, type DirectionReviewRecord } from '../../src/direction.js';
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
const answers = (failing?: string) => REVIEW_IDS.map((id) => ({ id, pass: id !== failing, ...(id === failing ? { note: 'the board sits below the fold' } : {}) }));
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
}

// ---- Status (FR-D1) ----------------------------------------------------------
{
  const canvas = page('marketing');
  let r = await evaluateCanvas(canvas, { mode: 'fast' });
  check('directionReview is present when the project has a direction', r.directionReview?.checklist.length === 4 && r.directionReview.direction.name === 'Clay box 0');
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
  check('...and an info on a product canvas', product.issues.some((i) => i.category === 'consistency' && i.severity === 'info' && /"Fraunces"/.test(i.message)));

  const mono = page('marketing');
  parseAndExecute(mono.root, `I("document", { type: "text", content: "1,204 pieces", fontFamily: "JetBrains Mono" })
I("document", { type: "text", content: "system", fontFamily: "system-ui" })`);
  const m = await evaluateCanvas(mono, { mode: 'fast' });
  check('a mono face and a system face are fine', !m.issues.some((i) => /not one of its direction's faces/.test(i.message)));

  const warm = page('product', 'Fraunces');
  warm.variables.colors = { ...warm.variables.colors, 'bg-primary': '#FDF5F2', accent: '#BA5830' };
  const w = await evaluateCanvas(warm, { mode: 'fast' });
  check('a product canvas in warm-paper with a direction gets a consistency info', w.issues.some((i) => i.category === 'consistency' && i.severity === 'info' && /warm-paper/.test(i.message)));
  const wm = page('marketing', 'Fraunces');
  wm.variables.colors = { ...wm.variables.colors, 'bg-primary': '#FDF5F2', accent: '#BA5830' };
  const wmr = await evaluateCanvas(wm, { mode: 'fast' });
  check('...on a marketing canvas only the default-look tell reports it (no duplicate)', wmr.issues.filter((i) => /warm-paper/.test(i.message)).length === 1 && wmr.issues.some((i) => i.tell === 'default-look'));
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
  const pd = buildEvaluateDirective(await evaluateCanvas(product, { mode: 'fast' }));
  check('a product canvas with no review is READY', pd.ready === true, pd.directive.slice(0, 200));
  check('...and only advised to review', /Optional on a product screen/.test(pd.directive));
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
