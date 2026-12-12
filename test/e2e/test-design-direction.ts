// Phase 35 slice A — design_direction and canvas_set_type's purpose, driven
// through the real MCP handlers over stdio: roll, read, choose, clear, the
// refusals the handler adds on top of candidate validation, the conventional
// record (Phase 36), and the purpose stamp a page structure leaves.
//
// Usage: npx tsx test/e2e/test-design-direction.ts

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const home = mkdtempSync(join(tmpdir(), 'framesmith-design-direction-'));
const cwd = mkdtempSync(join(tmpdir(), 'framesmith-design-direction-cwd-'));
const transport = new StdioClientTransport({
  command: resolve('node_modules/.bin/tsx'),
  args: [resolve('src/index.ts')],
  cwd,
  env: { ...process.env, FRAMESMITH_HOME: home, CANVAS_MCP_PROJECT_DIR: cwd, FRAMESMITH_VIEWER_URL: 'http://localhost:1' } as Record<string, string>,
  stderr: 'ignore',
});
const client = new Client({ name: 'test-design-direction', version: '0' });
await client.connect(transport);

type Content = { type: string; text?: string };
type Reply = { content: Content[]; isError?: boolean };
const call = async (name: string, args: Record<string, unknown>) =>
  (await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000 })) as Reply;
const json = (r: Reply) => JSON.parse(r.content[0]?.text ?? '{}');
const text = (r: Reply) => r.content[0]?.text ?? '';

const candidates = [0, 1, 2, 3, 4, 5, 6].map((i) => ({
  name: `Direction ${i}`, world: `object ${i}`, thesis: `idea ${i}`, refuses: 'cream, serif, terracotta',
  palette: { strategy: 'drenched', ground: '#1E3A9E', ink: '#F3F2EE', accent: '#F2B705' },
  type: { display: `Face ${i}`, body: 'Archivo' }, signature: `sig ${i}`, firstScreen: `first ${i}`,
}));

try {
  const ws = json(await call('workspace_create', { name: 'Kiln' }));
  const project = json(await call('project_create', { workspaceId: ws.id ?? ws.workspace?.id, name: 'Site' }));
  const projectId = project.id ?? project.project?.id;
  check('fixture: a project exists', typeof projectId === 'string', JSON.stringify(project).slice(0, 200));

  const empty = json(await call('design_direction', { projectId }));
  check('read with no direction returns null', empty.direction === null && empty.chosen === null);

  const rolled = await call('design_direction', { projectId, candidates, seed: '0000000000000009' });
  const r = json(rolled);
  check('a roll stores the record and returns the seeded pick', !rolled.isError && r.direction?.chosen === 2 && r.direction.chosenBy === 'seed' && r.chosen?.name === 'Direction 2', text(rolled).slice(0, 200));
  check('...with guidance for attended and unattended runs', /If the user is present/.test(r.next ?? '') && /Otherwise build this one/.test(r.next ?? ''));
  check('reading it back returns the same record', json(await call('design_direction', { projectId })).direction?.seed === '0000000000000009');

  const chosen = json(await call('design_direction', { projectId, choose: 5 }));
  check('choose records the user\'s pick', chosen.direction?.chosen === 5 && chosen.direction.chosenBy === 'user' && chosen.chosen?.name === 'Direction 5');

  const refused = await call('design_direction', { projectId, candidates: candidates.slice(0, 4) });
  check('an invalid roll is refused and nothing is stored', refused.isError === true && /5 to 7/.test(text(refused)) && json(await call('design_direction', { projectId })).direction?.chosen === 5);
  const both = await call('design_direction', { projectId, candidates, clear: true });
  check('two actions at once are refused', both.isError === true && /only one of/.test(text(both)));
  const seedAlone = await call('design_direction', { projectId, seed: '0000000000000009' });
  check('a seed without candidates is refused', seedAlone.isError === true);
  const badSeed = await call('design_direction', { projectId, candidates, seed: 'not-hex' });
  check('a malformed seed is refused', badSeed.isError === true && /16 hex/.test(text(badSeed)));
  const outOfRange = await call('design_direction', { projectId, choose: 9 });
  check('choose out of range is refused', outOfRange.isError === true && /0 to 6/.test(text(outOfRange)));
  const noProject = await call('design_direction', { projectId: 'proj-nope' });
  check('an unknown project is refused', noProject.isError === true && /not found/.test(text(noProject)));

  // A page stamped while the direction is in force records purpose and seed.
  const c = json(await call('canvas_create', { name: 'Landing', projectId }));
  await call('apply_structure', { canvasId: c.canvasId ?? c.id, structure: 'marquee-hero' });
  const canvasId = c.canvasId ?? c.id;
  const typed = json(await call('canvas_set_type', { canvasId, purpose: 'product' }));
  check('canvas_set_type purpose alone works and reports the previous purpose', typed.purpose === 'product' && typed.previousPurpose === 'marketing', JSON.stringify(typed).slice(0, 300));
  const neither = await call('canvas_set_type', { canvasId });
  check('canvas_set_type with neither type nor purpose is refused', neither.isError === true);

  // Slice D — recording a review against the direction.
  await call('batch_design', { canvasId, operations: ['How it works', 'What it catches', 'Open files', 'FAQ'].map((name) => `I("document", { type: "frame", name: "${name}", width: "100%", height: 320, children: [ { type: "text", content: "${name}" } ] })`).join('\n') });
  const rootRead = json(await call('read_nodes', { canvasId, maxDepth: 1 }));
  const sectionIds = ((Array.isArray(rootRead) ? rootRead[0] : rootRead).children ?? []).map((c: { id: string }) => c.id) as string[];
  check('fixture: the page has sections to cite', sectionIds.length >= 5, String(sectionIds.length));
  const evidenceFor = (id: string) => id === 'world' ? sectionIds : id === 'refused' ? undefined : [sectionIds[0]];
  const all = ['first-screen', 'signature', 'world', 'refused'].map((id) => ({ id, pass: true, ...(evidenceFor(id) ? { evidence: evidenceFor(id) } : {}) }));
  const ev0 = json(await call('canvas_evaluate', { canvasId, mode: 'fast' }));
  check('canvas_evaluate returns the direction review checklist', ev0.directionReview?.checklist?.length === 4 && ev0.directionReview.status === 'missing', JSON.stringify(ev0.directionReview ?? null).slice(0, 200));
  const hashBefore = json(await call('canvas_version', { canvasId })).versionHash;
  const recorded = json(await call('design_direction', { canvasId, review: all }));
  check('a complete review is recorded as passed', recorded.status === 'passed' && recorded.versionHashUnchanged === true);
  check('...and the versionHash did not move', json(await call('canvas_version', { canvasId })).versionHash === hashBefore);
  check('canvas_evaluate then reports it passed', json(await call('canvas_evaluate', { canvasId, mode: 'fast' })).directionReview?.status === 'passed');
  const incomplete = await call('design_direction', { canvasId, review: all.slice(1) });
  check('an incomplete review is refused', incomplete.isError === true && /first-screen/.test(text(incomplete)));
  const noNote = await call('design_direction', { canvasId, review: all.map((a) => a.id === 'world' ? { id: a.id, pass: false } : a) });
  check('a failing answer without a note is refused', noNote.isError === true && /needs a note/.test(text(noNote)));
  const noEvidence = await call('design_direction', { canvasId, review: all.map((a) => a.id === 'world' ? { id: a.id, pass: true } : a) });
  check('a passing world answer without evidence is refused', noEvidence.isError === true && /must cite evidence/.test(text(noEvidence)));
  const ghost = await call('design_direction', { canvasId, review: all.map((a) => a.id === 'signature' ? { ...a, evidence: ['no-such-node'] } : a) });
  check('evidence naming a node that does not exist is refused', ghost.isError === true && /no-such-node/.test(text(ghost)));
  const heroOnly = json(await call('design_direction', { canvasId, review: all.map((a) => a.id === 'world' ? { ...a, evidence: [sectionIds[0]] } : a) }));
  check('world evidence in one section is recorded as failed, saying why', heroOnly.status === 'failed' && heroOnly.evidenceProblems?.some((p: string) => p.startsWith('world:')), JSON.stringify(heroOnly).slice(0, 300));
  const evAfter = json(await call('canvas_evaluate', { canvasId, mode: 'fast' }));
  check('...and canvas_evaluate reports the evidence problem', evAfter.directionReview?.status === 'failed' && evAfter.directionReview.evidenceProblems?.length === 1);
  const loneReview = await call('design_direction', { projectId, review: all });
  check('review without canvasId is refused', loneReview.isError === true && /go together/.test(text(loneReview)));
  const mixed = await call('design_direction', { canvasId, review: all, projectId });
  check('a review mixed with project arguments is refused', mixed.isError === true);
  const failedReview = json(await call('design_direction', { canvasId, review: all.map((a) => a.id === 'signature' ? { id: a.id, pass: false, note: 'the board is too small' } : a) }));
  check('a failing review is recorded as failed, naming it', failedReview.status === 'failed' && failedReview.failed?.[0]?.id === 'signature');

  // Phase 36 slice C — a state variant inherits its base's review, so recording one on it is refused.
  const variant = json(await call('canvas_add_variant', { canvasId, state: 'empty' }));
  const variantId = variant.canvasId ?? variant.canvas?.id ?? variant.id;
  const onVariant = await call('design_direction', { canvasId: variantId, review: all });
  check('a review recorded on a state variant is refused, pointing at the base', onVariant.isError === true && text(onVariant).includes(canvasId) && /inherits its base screen's review/.test(text(onVariant)), text(onVariant).slice(0, 200));
  const variantEv = json(await call('canvas_evaluate', { canvasId: variantId, mode: 'fast' }));
  check('...and canvas_evaluate on the variant names the base it inherits from', variantEv.directionReview?.inheritedFrom?.canvasId === canvasId, JSON.stringify(variantEv.directionReview ?? null).slice(0, 200));

  const cleared = json(await call('design_direction', { projectId, clear: true }));
  check('clear removes the record', cleared.direction === null && json(await call('design_direction', { projectId })).direction === null);

  // Phase 36 — a project the user wants conventional, on their word.
  const blank = await call('design_direction', { projectId, conventional: { reason: '  ' } });
  check('conventional with a blank reason is refused', blank.isError === true && /own words/.test(text(blank)));
  const twoActions = await call('design_direction', { projectId, conventional: { reason: 'x' }, clear: true });
  check('conventional with another action is refused', twoActions.isError === true && /only one of/.test(text(twoActions)));
  const conv = json(await call('design_direction', { projectId, conventional: { reason: '"just make it look like a normal admin panel"' } }));
  check('conventional is recorded with the user\'s words', conv.direction === null && conv.conventional?.reason === '"just make it look like a normal admin panel"' && typeof conv.conventional?.at === 'string', JSON.stringify(conv).slice(0, 300));
  check('...and reads back', json(await call('design_direction', { projectId })).conventional?.reason?.includes('normal admin panel') === true);
  const convEv = json(await call('canvas_evaluate', { canvasId, mode: 'fast' }));
  check('canvas_evaluate reports it as the review status, gating nothing', convEv.directionReview?.status === 'conventional' && convEv.directionReview.gates === false && /normal admin panel/.test(convEv.directionReview.reason ?? ''), JSON.stringify(convEv.directionReview));
  check('...with neither direction tell', !(convEv.issues ?? []).some((i: { tell?: string }) => i.tell === 'no-direction' || i.tell === 'default-look'));
  const convReview = await call('design_direction', { canvasId, review: all });
  check('a review in a conventional project is refused: nothing to review', convReview.isError === true && /conventional/.test(text(convReview)));
  const convChoose = await call('design_direction', { projectId, choose: 1 });
  check('choose in a conventional project is refused', convChoose.isError === true && /conventional/.test(text(convChoose)));
  const reRolled = json(await call('design_direction', { projectId, candidates, seed: '0000000000000009' }));
  check('rolling replaces the conventional record', reRolled.direction?.seed === '0000000000000009' && reRolled.conventional === undefined);
  await call('design_direction', { projectId, conventional: { reason: 'standard look' } });
  check('clear removes a conventional record too', json(await call('design_direction', { projectId, clear: true })).conventional === undefined && json(await call('design_direction', { projectId })).conventional === undefined);

  // canvas_bind's reply carries the directions it moved into the repo.
  await call('design_direction', { projectId, candidates, seed: '0000000000000009' });
  const repo = mkdtempSync(join(tmpdir(), 'framesmith-design-direction-repo-'));
  const bound = json(await call('canvas_bind', { workspaceId: ws.id ?? ws.workspace?.id, dir: repo }));
  check('canvas_bind reports the directions it moved', bound.directions?.moved === 1, JSON.stringify(bound).slice(0, 300));
  const newId = bound.idMap?.projects?.[projectId];
  check('...and the direction reads back under the new project id', json(await call('design_direction', { projectId: newId })).direction?.seed === '0000000000000009');
} finally {
  await client.close();
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
