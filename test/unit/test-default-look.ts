import '../env.js';
// Phase 35 slice C — the default look is a tell. The face table classes
// every face the generator ships and never guesses; the warm-paper look
// matches the two experiment pages that landed in it and neither that didn't;
// default-look and no-direction fire on every canvas, whatever its purpose
// (Phase 36, blocking); a pin from the user silences default-look, and a
// project the user declared conventional gets neither; and a roll may hold at
// most one unpinned candidate in a default look (the FR-A2 check that needed
// this table).
//
// Usage: npx tsx test/unit/test-default-look.ts

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { classifyFamily, firstFamily } from '../../src/font-class.js';
import { matchDefaultLook, validateCandidates, writeDirection, type Candidate } from '../../src/direction.js';
import { getPersonality, PERSONALITY_NAMES, generateDesignSystem } from '../../src/design-language.js';
import { createCanvas } from '../../src/scene-graph.js';
import { loadPersistedWorkspaces, ensureDefaultWorkspaceAndProject, createWorkspace, createProject } from '../../src/workspaces.js';
import { evaluateCanvas, type EvaluationIssue } from '../../src/evaluate.js';
import { buildEvaluateDirective } from '../../src/directive.js';
import type { Canvas } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

// ---- Face classes (FR-C4) ---------------------------------------------------
{
  const shipped = PERSONALITY_NAMES.flatMap((n) => Object.values(getPersonality(n).fonts));
  const unclassed = shipped.filter((f) => classifyFamily(f) === 'unknown');
  check('every face the generator ships has a class', unclassed.length === 0, unclassed.join(', '));
  check('Fraunces is a serif, Inter a sans, JetBrains Mono a mono', classifyFamily('Fraunces') === 'serif' && classifyFamily('Inter') === 'sans' && classifyFamily('JetBrains Mono') === 'mono');
  check('the first family of a stack decides', classifyFamily("'Fraunces', Georgia, serif") === 'serif' && firstFamily('"Big Shoulders Display", sans-serif') === 'big shoulders display');
  check('a family the table does not know is unknown, even with a serif fallback', classifyFamily('Kiln Display, serif') === 'unknown');
  check('a name is never guessed from ("Some Serif" is unknown)', classifyFamily('Some Serif') === 'unknown');
}

// ---- The warm-paper look (FR-C1) ---------------------------------------------
const fixtures = JSON.parse(readFileSync(resolve('test/fixtures/default-look.json'), 'utf-8')) as {
  inLook: { run: string; ground: string; display: string; accent?: string }[];
  outOfLook: { run: string; ground: string; display: string; accent?: string }[];
};
for (const f of fixtures.inLook) {
  const m = matchDefaultLook(f);
  check(`the ${f.run} page is in warm-paper`, m?.look.name === 'warm-paper' && m.features.length === 2, JSON.stringify(m?.features));
}
for (const f of fixtures.outOfLook) {
  check(`the ${f.run} page is not`, matchDefaultLook(f) === null);
}
{
  const base = fixtures.inLook[0];
  check('a pure white ground is not warm paper', matchDefaultLook({ ...base, ground: '#FFFFFF' }) === null);
  check('a sans display is not', matchDefaultLook({ ...base, display: 'Inter' }) === null);
  check('the accent does not matter: cream + serif with a blue accent, or none, is still warm-paper', matchDefaultLook({ ...base, accent: '#1E3A9E' })?.look.name === 'warm-paper' && matchDefaultLook({ ground: base.ground, display: base.display })?.look.name === 'warm-paper');
  check('a cool light grey is not cream', matchDefaultLook({ ...base, ground: '#F2F3F5' }) === null);
  check('a dark ground is not', matchDefaultLook({ ...base, ground: '#161512' }) === null);
  check('an unknown display face never matches', matchDefaultLook({ ...base, display: 'Kiln Display' }) === null);
  check('a token reference (not a hex) never matches', matchDefaultLook({ ...base, ground: '$bg-primary' }) === null);
}

// ---- The roll may hold at most one unpinned default (FR-A2) ------------------
{
  const warm = fixtures.inLook[0];
  const c = (i: number, over: Partial<Candidate> = {}): Candidate => ({
    name: `D${i}`, world: `w${i}`, thesis: 't', refuses: 'r', signature: 's', firstScreen: 'f',
    palette: { strategy: 'quiet', ground: '#D2AE82', ink: '#14204A', accent: '#1E3A9E' },
    type: { display: `Face ${i}`, body: 'Archivo' }, ...over,
  });
  const warmPalette = { strategy: 'quiet' as const, ground: warm.ground, ink: '#2A201A', accent: warm.accent ?? '#A9471F' };
  const one = [c(0, { palette: warmPalette, type: { display: 'Fraunces', body: 'Inter' } }), c(1), c(2), c(3), c(4)];
  check('one candidate in warm-paper is allowed', validateCandidates(one).length === 0, validateCandidates(one).join(' | '));
  const two = [...one.slice(0, 4), c(4, { palette: warmPalette, type: { display: 'Lora', body: 'Inter' } })];
  const problems = validateCandidates(two);
  check('two unpinned candidates in warm-paper are refused, naming them', problems.some((p) => p.includes('candidates[0], candidates[4]') && p.includes('warm-paper')), problems.join(' | '));
  const pinned = [...one.slice(0, 4), c(4, { palette: warmPalette, type: { display: 'Lora', body: 'Inter' }, pinned: { look: 'warm-paper', reason: '"like our paper bags"' } })];
  check('a pinned one does not count', validateCandidates(pinned).length === 0, validateCandidates(pinned).join(' | '));
}

// ---- The tells on canvases (FR-C2, FR-C3) -------------------------------------
loadPersistedWorkspaces();
ensureDefaultWorkspaceAndProject();
const ws = createWorkspace('Kiln');
const warmSystem = () => {
  const v = generateDesignSystem('#BA5830', 'editorial').variables;
  v.colors = { ...v.colors, 'bg-primary': '#FDF5F2', accent: '#BA5830' };
  return v;
};
function page(projectId: string, purpose?: 'marketing' | 'product', variables = warmSystem()): Canvas {
  const canvas = createCanvas('Landing', projectId);
  canvas.variables = variables;
  canvas.root.fill = '$bg-primary';
  canvas.root.children = [{ id: `h-${canvas.id}`, type: 'text', content: 'Kiln', fontSize: '$display' as unknown as number }];
  canvas.metadata = { provenance: { at: new Date().toISOString(), ...(purpose ? { purpose } : {}) } };
  return canvas;
}
const tells = (issues: EvaluationIssue[], t: string) => issues.filter((i) => i.tell === t);
const evaluate = (canvas: Canvas) => evaluateCanvas(canvas, { mode: 'fast' });

{
  const bare = createProject(ws.id, 'No direction')!;
  const r = await evaluate(page(bare.id, 'marketing'));
  const look = tells(r.issues, 'default-look');
  check('a warm-paper marketing page gets default-look', look.length === 1 && look[0].severity === 'warning' && /warm-paper/.test(look[0].message) && /Fraunces/.test(look[0].message), look.map((i) => i.message).join(' | '));
  check('...and no-direction, since its project has none', tells(r.issues, 'no-direction').length === 1);
  check('...and both block presenting', buildEvaluateDirective(r).ready === false);
  check('...each suggestion points to design_direction', look[0]?.suggestion?.includes('design_direction') === true && tells(r.issues, 'no-direction')[0]?.suggestion?.includes('design_direction') === true);

  const product = await evaluate(page(bare.id, 'product'));
  check('a product canvas in the same look gets both tells (Phase 36)', tells(product.issues, 'default-look').length === 1 && tells(product.issues, 'no-direction').length === 1);
  check('...and is not ready', buildEvaluateDirective(product).ready === false);
  check('...with no score-neutral advisory left over', !product.issues.some((i) => i.category === 'structure' && /no design direction/.test(i.message)));
  check('...and no-direction offers the conventional record for the user\'s word', /conventional: \{ reason/.test(tells(product.issues, 'no-direction')[0]?.suggestion ?? ''));
  const unstamped = await evaluate(page(bare.id));
  check('a canvas with no purpose is gated too', tells(unstamped.issues, 'default-look').length === 1 && tells(unstamped.issues, 'no-direction').length === 1);

  const unknownFace = warmSystem();
  unknownFace.typography = { ...unknownFace.typography, display: { ...unknownFace.typography!['display'], fontFamily: 'Kiln Display' } };
  check('an unknown display face never fires default-look', tells((await evaluate(page(bare.id, 'marketing', unknownFace))).issues, 'default-look').length === 0);
}
{
  const directed = createProject(ws.id, 'Directed')!;
  const candidates: Candidate[] = [0, 1, 2, 3, 4].map((i) => ({
    name: `D${i}`, world: `w${i}`, thesis: 't', refuses: 'r', signature: 's', firstScreen: 'f',
    palette: { strategy: 'quiet', ground: '#D2AE82', ink: '#14204A', accent: '#1E3A9E' }, type: { display: `Face ${i}`, body: 'Archivo' },
  }));
  writeDirection(directed.id, { candidates, seed: '0000000000000000', chosen: 0, chosenBy: 'seed', at: new Date().toISOString() });
  const r = await evaluate(page(directed.id, 'marketing'));
  check('with a direction there is no no-direction', tells(r.issues, 'no-direction').length === 0);
  check('...but a page still built in warm-paper gets default-look, naming the direction', tells(r.issues, 'default-look').length === 1 && /"D0"/.test(tells(r.issues, 'default-look')[0].suggestion ?? ''));
  const product = await evaluate(page(directed.id, 'product'));
  check('a product canvas with a direction has no no-direction', tells(product.issues, 'no-direction').length === 0);
  check('...and a warm-paper one gets default-look like a marketing page', tells(product.issues, 'default-look').length === 1);

  candidates[0] = { ...candidates[0], pinned: { look: 'warm-paper', reason: '"I want it to feel like our paper bags"' } };
  writeDirection(directed.id, { candidates, seed: '0000000000000000', chosen: 0, chosenBy: 'seed', at: new Date().toISOString() });
  check('a chosen candidate that pins warm-paper silences default-look', tells((await evaluate(page(directed.id, 'marketing'))).issues, 'default-look').length === 0);

  const distinct = generateDesignSystem('#1E3A9E', 'technical', { fonts: { display: 'Big Shoulders Display', body: 'Archivo' } }).variables;
  distinct.colors = { ...distinct.colors, 'bg-primary': '#D2AE82' };
  candidates[0] = { ...candidates[0], pinned: undefined };
  writeDirection(directed.id, { candidates, seed: '0000000000000000', chosen: 0, chosenBy: 'seed', at: new Date().toISOString() });
  const clean = await evaluate(page(directed.id, 'marketing', distinct));
  check('a marketing page with a direction, built outside the look, gets neither tell', tells(clean.issues, 'default-look').length === 0 && tells(clean.issues, 'no-direction').length === 0);
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
