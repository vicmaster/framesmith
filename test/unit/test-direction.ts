// Phase 35 slice A — the direction record: candidate validation, the seeded
// pick, directions.json storage (global, repo, unreadable), the canvas_bind
// re-key, the purpose every page structure carries, and the provenance stamp.
//
// Usage: npx tsx test/unit/test-direction.ts

import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const globalHome = mkdtempSync(join(tmpdir(), 'framesmith-direction-global-'));
const repoRoot = mkdtempSync(join(tmpdir(), 'framesmith-direction-repo-'));
process.env.FRAMESMITH_HOME = globalHome;

const d = await import('../../src/direction.js');
const { createCanvas, loadPersistedCanvases, setCanvasPurpose, getCanvas } = await import('../../src/scene-graph.js');
const { loadPersistedWorkspaces, ensureDefaultWorkspaceAndProject, createWorkspace, createProject } = await import('../../src/workspaces.js');
const { applyStructure, listStructures, getStructure, structurePurpose } = await import('../../src/structures.js');
const { bindRepo } = await import('../../src/bind.js');
const { readRepoCanvasEntries, readWorkspaceFile } = await import('../../src/repo-store.js');
type Candidate = import('../../src/direction.js').Candidate;

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const candidate = (i: number, over: Partial<Candidate> = {}): Candidate => ({
  name: `Direction ${i}`,
  world: `world object ${i}`,
  thesis: `idea ${i}`,
  refuses: 'cream paper, a serif display and a terracotta accent',
  palette: { strategy: 'one-colour', ground: '#D2AE82', ink: '#14204A', accent: '#1E3A9E' },
  type: { display: `Display ${i}`, body: 'Archivo' },
  signature: `signature ${i}`,
  firstScreen: `first screen ${i}`,
  ...over,
});
const five = () => [0, 1, 2, 3, 4].map((i) => candidate(i));
const problemsFor = (list: unknown) => d.validateCandidates(list);
const mentions = (list: unknown, text: string) => problemsFor(list).some((p) => p.includes(text));

// ---- Validation (FR-A1, FR-A2, FR-A4) ---------------------------------------
check('five distinct, complete candidates are valid', problemsFor(five()).length === 0, problemsFor(five()).join(' | '));
check('seven are valid', problemsFor([...five(), candidate(5), candidate(6)]).length === 0);
check('four are refused', mentions(five().slice(0, 4), '5 to 7'));
check('eight are refused', mentions([...five(), candidate(5), candidate(6), candidate(7)], '5 to 7'));
for (const f of ['name', 'world', 'thesis', 'refuses', 'signature', 'firstScreen'] as const) {
  const list = five();
  (list[2] as unknown as Record<string, unknown>)[f] = '  ';
  check(`an empty ${f} is refused, naming the field`, mentions(list, `candidates[2].${f}`));
}
{
  const list = five();
  delete (list[1] as unknown as Record<string, unknown>).world;
  check('a missing field is refused, naming it', mentions(list, 'candidates[1].world'));
}
{
  const list = five();
  list[0].palette = { ...list[0].palette, strategy: 'loud' as never };
  check('an unknown palette strategy is refused', mentions(list, 'candidates[0].palette.strategy'));
  const hex = five();
  hex[3].palette = { ...hex[3].palette, accent: 'blue' };
  check('a palette colour that is not #RRGGBB is refused', mentions(hex, 'candidates[3].palette.accent'));
  const faint = five();
  faint[4].palette = { strategy: 'one-colour', ground: '#B9653C', ink: '#1B0F09', accent: '#F6E9D8' };
  check('ink that does not read on its ground is refused at the roll, with its contrast', mentions(faint, 'candidates[4].palette: the ink reads at 4.46:1'), problemsFor(faint).join(' | '));
  faint[4].palette.ground = '#C57146';
  check('twin: a lighter ground passes', problemsFor(faint).length === 0);
  faint[4].palette = { ...faint[4].palette, ground: '#FFFFFF', ink: '#77795A' };
  check('and one that reads 4.50, which the design system takes', problemsFor(faint).length === 0, problemsFor(faint).join(' | '));
  const face = five();
  face[4].type = { display: '', body: 'Archivo' };
  check('an empty face is refused', mentions(face, 'candidates[4].type.display'));
}
{
  const list = five();
  list[3].name = ' direction 0 ';
  check('two candidates with the same name are refused', mentions(list, 'share the name'));
  const world = five();
  world[4].world = 'World  Object 0';
  check('two candidates with the same world (case and spaces ignored) are refused', mentions(world, 'share the world'));
  const faces = five();
  faces[1].type = { display: 'display 0', body: 'ARCHIVO' };
  check('two candidates sharing both faces are refused', mentions(faces, 'share both faces'));
  const oneFace = five();
  oneFace[1].type = { display: 'Display 0', body: 'Inter' };
  check('sharing one face is allowed', problemsFor(oneFace).length === 0);
}
{
  const pinned = five();
  pinned[0].pinned = { look: 'warm-paper', reason: '"I want it to feel like my bookshop\'s paper bags"' };
  check('a pinned warm-paper candidate rolls', problemsFor(pinned).length === 0);
  const badLook = five();
  badLook[0].pinned = { look: 'cosy', reason: 'they said so' };
  check('a pin naming no default look is refused', mentions(badLook, 'pinned.look'));
  const noReason = five();
  noReason[0].pinned = { look: 'warm-paper', reason: ' ' };
  check('a pin with no reason is refused', mentions(noReason, 'pinned.reason'));
}

// ---- Seed (FR-A3) -----------------------------------------------------------
{
  const s = d.newSeed();
  check('a new seed is 16 hex characters', d.isSeed(s), s);
  check('the same seed and count always give the same pick', d.pick(s, 7) === d.pick(s, 7));
  check('the pick is seed mod count', d.pick('000000000000000b', 5) === 1 && d.pick('ffffffffffffffff', 7) === Number(0xffffffffffffffffn % 7n));
  check('a seed that is not 16 hex characters is not a seed', !d.isSeed('xyz') && !d.isSeed('0123456789abcdef0'));
}

// ---- Storage (FR-A5) ---------------------------------------------------------
loadPersistedWorkspaces();
ensureDefaultWorkspaceAndProject();
loadPersistedCanvases();

const record = (seed = '0000000000000003') => ({ candidates: five(), seed, chosen: d.pick(seed, 5), chosenBy: 'seed' as const, at: new Date().toISOString() });
{
  check('global: directions live in the data dir', d.directionsPath() === join(globalHome, d.DIRECTIONS_FILE));
  d.writeDirection('proj-a', record());
  check('global: a written direction reads back', d.getDirection('proj-a').direction?.seed === '0000000000000003');
  check('global: an unknown project has no direction', d.getDirection('proj-zzz').direction === undefined && !d.getDirection('proj-zzz').problem);
  d.writeDirection('proj-a', null);
  check('global: null removes it', d.getDirection('proj-a').direction === undefined);

  writeFileSync(d.directionsPath(), '{ "proj-a": <<<<<<< HEAD');
  const bad = d.getDirection('proj-a');
  check('an unreadable file is reported on read', !!bad.problem && bad.problem.includes('cannot be read'), bad.problem);
  let threw = '';
  try { d.writeDirection('proj-b', record()); } catch (e) { threw = (e as Error).message; }
  check('...and a write refuses instead of overwriting it', threw.includes('cannot be read') && readFileSync(d.directionsPath(), 'utf-8').startsWith('{ "proj-a": <<<<<<<'));
  writeFileSync(d.directionsPath(), '{}');
}

// ---- Purpose (FR-A6) ---------------------------------------------------------
{
  const pages = listStructures().filter((s) => s.kind === 'page');
  check('every page structure lists a purpose', pages.length > 0 && pages.every((s) => s.purpose === 'marketing' || s.purpose === 'product'), pages.filter((s) => !s.purpose).map((s) => s.name).join(', '));
  const marketing = pages.filter((s) => s.purpose === 'marketing').map((s) => s.name).sort();
  check('exactly the five marketing structures are marketing', JSON.stringify(marketing) === JSON.stringify(['bento-grid', 'editorial-longform', 'marquee-hero', 'pricing', 'stat-led']), marketing.join(', '));
  check('a component structure has no purpose', structurePurpose(getStructure('data-table')!) === undefined && !listStructures().find((s) => s.name === 'data-table')?.purpose);
}

// ---- Provenance (FR-A6 stamp, FR-A7) ----------------------------------------
const ws = createWorkspace('Kiln');
const proj = createProject(ws.id, 'Site')!;
{
  const landing = createCanvas('Landing', proj.id);
  applyStructure(landing, 'marquee-hero');
  check('a page stamp records the structure\'s purpose', landing.metadata?.provenance?.purpose === 'marketing');
  check('no direction in force: no direction seed is stamped', !('direction' in (landing.metadata?.provenance ?? {})));

  d.writeDirection(proj.id, record('00000000000000aa'));
  const pricing = createCanvas('Pricing', proj.id);
  applyStructure(pricing, 'pricing');
  check('a page stamped while the project has a direction records its seed', pricing.metadata?.provenance?.direction === '00000000000000aa');
  const settings = createCanvas('Settings', proj.id);
  applyStructure(settings, 'settings');
  check('a product structure stamps product', settings.metadata?.provenance?.purpose === 'product');

  const hand = createCanvas('Hand-built', proj.id);
  check('a canvas with no stamp has no purpose (reads as product)', hand.metadata?.provenance?.purpose === undefined);
  check('setCanvasPurpose sets it and returns the previous value', setCanvasPurpose(hand.id, 'marketing')?.previous === null && getCanvas(hand.id)?.metadata?.provenance?.purpose === 'marketing');
  check('...null clears it', setCanvasPurpose(hand.id, null)?.previous === 'marketing' && getCanvas(hand.id)?.metadata?.provenance?.purpose === undefined);
  check('...an unknown canvas returns undefined', setCanvasPurpose('nope', 'product') === undefined);
}

// ---- Bind re-keys directions (FR-A5) ----------------------------------------
{
  const result = bindRepo({ workspaceId: ws.id, dir: repoRoot });
  check('bind succeeds', result.ok, JSON.stringify(result));
  if (result.ok) {
    const newId = result.idMap.projects[proj.id];
    const repoFile = join(repoRoot, '.framesmith', d.DIRECTIONS_FILE);
    check('bind reports the moved direction', result.directions?.moved === 1, JSON.stringify(result.directions));
    check('the repo file holds it under the new project id', existsSync(repoFile) && JSON.parse(readFileSync(repoFile, 'utf-8'))[newId]?.seed === '00000000000000aa');
    check('the global file no longer holds the old id', !(proj.id in JSON.parse(readFileSync(join(globalHome, d.DIRECTIONS_FILE), 'utf-8'))));
    check('after bind, directions resolve from the repo', d.directionsPath() === repoFile && d.getDirection(newId).direction?.seed === '00000000000000aa');

    const entries = readRepoCanvasEntries(join(repoRoot, '.framesmith'));
    check('the viewer\'s aggregation reads canvases only, not directions.json', entries.length === 4 && entries.every((e) => !e.absFile.endsWith(d.DIRECTIONS_FILE)), entries.map((e) => e.absFile).join(', '));
    check('workspace.json is untouched by the direction', !JSON.stringify(readWorkspaceFile(join(repoRoot, '.framesmith'))).includes('00000000000000aa'));
  }
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
