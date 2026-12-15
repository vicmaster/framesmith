// The standalone viewer shows the score the agent sees, so it must read each
// project's design direction from where that project lives: a bound repo's own
// directions.json, or the global one. It used to read only the global file and
// told reviewers that repo projects had no direction. The score must also
// follow a direction (or the supplied facts) that changes while it runs.
//
// Usage: npx tsx test/unit/test-viewer-direction.ts

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Canvas } from '../../src/types.js';
import type { Candidate, Direction } from '../../src/direction.js';

const home = mkdtempSync(join(tmpdir(), 'framesmith-global-'));
process.env.FRAMESMITH_HOME = home;

const { createCanvas, loadPersistedCanvases, getCanvas, touchCanvas } = await import('../../src/scene-graph.js');
const { loadPersistedWorkspaces, ensureDefaultWorkspaceAndProject, createWorkspace, createProject } = await import('../../src/workspaces.js');
const { parseAndExecute } = await import('../../src/operations.js');
const { evaluateCanvas } = await import('../../src/evaluate.js');
const { bindRepo } = await import('../../src/bind.js');
const { resetRepoState } = await import('../../src/repo-store.js');
const { loadGlobalAndRegisteredRepos } = await import('../../src/aggregate.js');
const { getDirection, readDirections, writeDirection, DIRECTIONS_FILE } = await import('../../src/direction.js');
const { evalCacheKey, evalFor } = await import('../../src/viewer.js');

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const direction = (seed: string): Direction => ({
  seed, chosen: 0, chosenBy: 'seed', at: '2026-12-15T00:00:00.000Z',
  candidates: [{
    name: `Direction ${seed}`, world: 'w', thesis: 't', refuses: 'r', signature: 's', firstScreen: 'f',
    palette: { strategy: 'quiet', ground: '#22292C', ink: '#EFF2EC', accent: '#FF5B22' },
    type: { display: 'Impact', body: 'Verdana' },
  } satisfies Candidate],
});
const seedOf = (canvasId: string) => getDirection(getCanvas(canvasId)!.projectId).direction?.seed;
const tells = async (canvasId: string) => (await evalFor(getCanvas(canvasId)!))?.issues.filter((i) => i.tell === 'no-direction').length;

function draw(name: string, projectId: string): Canvas {
  const canvas = createCanvas(name, projectId);
  parseAndExecute(canvas.root, 'I("document", { type: "text", content: "Draw it full size first", fontSize: 32 })', canvas);
  touchCanvas(canvas.id);
  return canvas;
}

function bootGlobal() {
  resetRepoState();
  loadPersistedWorkspaces();
  ensureDefaultWorkspaceAndProject();
  loadPersistedCanvases();
}

/** Bind a workspace holding one project with its own direction into a new repo,
 * and score its canvas as the agent working there does. */
async function boundRepo(name: string) {
  bootGlobal();
  const project = createProject(createWorkspace(name).id, 'Site')!;
  const workspaceId = project.workspaceId;
  const canvas = draw(name, project.id);
  writeDirection(project.id, direction(name));
  const root = mkdtempSync(join(tmpdir(), 'framesmith-repo-'));
  const bound = bindRepo({ workspaceId, dir: root });
  if (!bound.ok) throw new Error(bound.error);
  const agent = await evaluateCanvas(getCanvas(canvas.id)!, { mode: 'fast', designedStates: [] });
  return { root, file: join(root, '.framesmith', DIRECTIONS_FILE), id: canvas.id, projectId: getCanvas(canvas.id)!.projectId, agent };
}

const steel = await boundRepo('steel');
const paper = await boundRepo('paper');

bootGlobal();
const globalProject = createProject(createWorkspace('Home').id, 'App')!;
const own = draw('own', globalProject.id);
const none = draw('none', createProject(globalProject.workspaceId, 'Undirected')!.id);
writeDirection(globalProject.id, direction('global'));

loadGlobalAndRegisteredRepos();

for (const repo of [steel, paper]) {
  const viewer = await evalFor(getCanvas(repo.id)!, []);
  check('a repo canvas scores as it does for the agent', viewer?.overallScore === repo.agent.overallScore, `viewer ${viewer?.overallScore}, agent ${repo.agent.overallScore}`);
  check('...and is not told its project has no direction', await tells(repo.id) === 0);
}
check('each project reads its own direction', seedOf(steel.id) === 'steel' && seedOf(paper.id) === 'paper' && seedOf(own.id) === 'global', [steel.id, paper.id, own.id].map(seedOf).join(', '));
check('a project without one is still told so', await tells(none.id) === 1);

// A direction rolled in the repo while the viewer runs.
const before = evalCacheKey(getCanvas(steel.id)!);
writeDirection(steel.projectId, null, steel.file);
check('a direction cleared in the repo moves the score', evalCacheKey(getCanvas(steel.id)!) !== before && await tells(steel.id) === 1);
writeDirection(steel.projectId, direction('steel'), steel.file);
check('...and one rolled there does too', await tells(steel.id) === 0);

// The viewer only reads a repo's file.
check('the global file holds only the global project', Object.keys(readDirections(join(home, DIRECTIONS_FILE)).entries).join() === globalProject.id);

// A file that cannot be read is named, and touches only its own repo.
writeFileSync(paper.file, '<<<<<<< HEAD');
const broken = await evalFor(getCanvas(paper.id)!);
check('an unreadable file is reported by name', broken?.issues.some((i) => i.tell === 'no-direction' && i.message.includes(paper.file)) === true);
check('...and leaves the other projects alone', await tells(steel.id) === 0 && await tells(own.id) === 0);

// A repo no longer registered stops supplying directions.
writeFileSync(join(home, 'registry.json'), JSON.stringify({ repos: [] }));
loadGlobalAndRegisteredRepos();
check('an unregistered repo is forgotten', getDirection(steel.projectId).direction === undefined);

// Supplied facts clear invented-figure findings, so they are part of the score.
const facts = draw('facts', globalProject.id);
parseAndExecute(facts.root, 'I("document", { type: "text", content: "12,400 teams shipped", fontSize: 16 })', facts);
const invented = await evalFor(facts);
facts.metadata = { ...facts.metadata, facts: ['12,400 teams'] };
const supplied = await evalFor(facts);
const agentFacts = await evaluateCanvas(facts, { mode: 'fast', designedStates: [] });
check('supplied facts reach a score already shown', supplied?.overallScore === agentFacts.overallScore && supplied?.issues.length === agentFacts.issues.length && agentFacts.issues.length < invented!.issues.length, `${invented?.issues.length} findings, then ${supplied?.issues.length}; agent ${agentFacts.issues.length}`);

for (const dir of [home, steel.root, paper.root]) rmSync(dir, { recursive: true, force: true });
console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
