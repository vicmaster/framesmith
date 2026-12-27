// Canvases in a bound repo's `.framesmith/unsorted/`, written by versions that
// filed a canvas without a project there and never read the folder back. They
// must load again, as the repo's own project: in the server and the CLI
// (loadPersistedCanvases), after an outside edit, and in the viewer's mirror.
// Reading changes nothing on disk.
//
// Usage: npx tsx test/unit/test-unsorted-canvases.ts

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const home = mkdtempSync(join(tmpdir(), 'framesmith-unsorted-home-'));
process.env.FRAMESMITH_HOME = home;

const sg = await import('../../src/scene-graph.js');
const ws = await import('../../src/workspaces.js');
const repo = await import('../../src/repo-store.js');
const { bindRepo } = await import('../../src/bind.js');
const { loadGlobalAndRegisteredRepos } = await import('../../src/aggregate.js');
const { canvasVersionHash } = await import('../../src/version.js');
const { DEFAULT_PROJECT_ID } = await import('../../src/types.js');

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

/** What a server or CLI start does in a bound repo. */
function open(root: string) {
  repo.resetRepoState();
  const dir = join(root, '.framesmith');
  repo.setRepoBackend(root, dir);
  ws.loadRepoWorkspace(repo.readWorkspaceFile(dir)!);
  sg.loadPersistedCanvases();
}

/** A bound repo with a UI project, and a canvas of it moved to `unsorted/` with
 * the project id the old versions wrote. */
function repoWithLostCanvas(projects: string[]) {
  repo.resetRepoState();
  ws.loadPersistedWorkspaces();
  ws.ensureDefaultWorkspaceAndProject();
  sg.loadPersistedCanvases();
  const root = mkdtempSync(join(tmpdir(), 'framesmith-unsorted-repo-'));
  const w = ws.createWorkspace('Acme');
  ws.setWorkspaceDesignSystem(w.id, { colors: { brand: '#e94560' } });
  const made = projects.map((name) => ws.createProject(w.id, name)!);
  const lost = sg.createCanvas('Lost', made[0].id);
  sg.createCanvas('Kept', made[0].id);
  const bound = bindRepo({ workspaceId: w.id, dir: root });
  if (!bound.ok) throw new Error(bound.error);
  const dir = join(root, '.framesmith');
  mkdirSync(join(dir, 'unsorted'));
  const file = join(dir, 'unsorted', 'lost.json');
  renameSync(join(dir, 'ui', 'lost.json'), file);
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf-8')), projectId: DEFAULT_PROJECT_ID }, null, 2));
  return { root, dir, file, id: lost.id };
}

const { root, dir, file, id } = repoWithLostCanvas(['UI']);
const before = { workspace: readFileSync(join(dir, 'workspace.json'), 'utf-8'), canvas: readFileSync(file, 'utf-8') };

// ── the server and the CLI ───────────────────────────────────────────────────
open(root);
const loaded = sg.getCanvas(id);
check('a canvas in unsorted/ loads', loaded?.name === 'Lost');
check('the other canvas still loads', sg.listCanvases().some((c) => c.name === 'Kept'));
const project = loaded && ws.getProject(loaded.projectId);
check('its project is one of the repo, named Untitled', project?.name === 'Untitled' && ws.listProjects(ws.listWorkspaces()[0].id).some((p) => p.id === project.id), loaded?.projectId);
check('it inherits the workspace tokens', !!loaded && ws.getCanvasTokens(loaded).colors?.brand === '#e94560');
check('reading writes neither workspace.json nor the canvas', readFileSync(join(dir, 'workspace.json'), 'utf-8') === before.workspace && readFileSync(file, 'utf-8') === before.canvas);
const hash = loaded && canvasVersionHash(loaded);

// An outside edit reloads it, still in its project.
writeFileSync(file, before.canvas.replace('"Lost"', '"Lost, edited"'));
utimesSync(file, new Date(), new Date(statSync(file).mtimeMs + 5000));
sg.ensureFresh(id);
check('after an outside edit it is reloaded in the same project', sg.getCanvas(id)?.name === 'Lost, edited' && sg.getCanvas(id)?.projectId === loaded?.projectId, sg.getCanvas(id)?.projectId);

// A file added while the server runs.
writeFileSync(join(dir, 'unsorted', 'second.json'), JSON.stringify({ ...JSON.parse(before.canvas), id: 'secondLost', name: 'Second' }));
sg.ensureAllFresh();
check('a file added to unsorted/ while running is found, in the same project', !!project && sg.getCanvas('secondLost')?.projectId === project.id, sg.getCanvas('secondLost')?.projectId);
rmSync(join(dir, 'unsorted', 'second.json'));
writeFileSync(file, before.canvas);

// A write keeps the file where it is and records the project.
open(root);
if (sg.getCanvas(id)) sg.touchCanvas(id);
check('an edit saves to the same file', existsSync(file) && !existsSync(join(dir, 'untitled')) && JSON.parse(readFileSync(file, 'utf-8')).projectId === project?.id);
ws.createProject(ws.listWorkspaces()[0].id, 'Later');
const onDisk = JSON.parse(readFileSync(join(dir, 'workspace.json'), 'utf-8')).projects as Array<{ id: string; dir: string }>;
check('the next workspace write records the project once, in its folder', onDisk.filter((p) => p.dir === 'unsorted').length === 1 && onDisk.find((p) => p.dir === 'unsorted')?.id === project?.id, onDisk.map((p) => p.dir).join(','));
open(root);
check('and it loads the same after that', sg.getCanvas(id)?.projectId === project?.id && ws.listProjects().filter((p) => p.name === 'Untitled').length === 1);

// ── the viewer's mirror ──────────────────────────────────────────────────────
writeFileSync(join(dir, 'workspace.json'), before.workspace);
writeFileSync(file, before.canvas);
repo.resetRepoState();
loadGlobalAndRegisteredRepos();
const mirrored = sg.getCanvas(id);
check('the viewer shows it in the repo, not in the global Untitled', !!mirrored && mirrored.projectId === project?.id && mirrored.projectId !== DEFAULT_PROJECT_ID, mirrored?.projectId);
check('the viewer computes the same version as the server', !!mirrored && canvasVersionHash(mirrored) === hash);

// ── a repo that already has an Untitled project (bound from Personal) ─────────
{
  const other = repoWithLostCanvas(['UI', 'Untitled']);
  open(other.root);
  const names = ws.listProjects().map((p) => p.name).sort();
  check('with an Untitled project already there, the folder shows as Unsorted', JSON.stringify(names) === JSON.stringify(['UI', 'Unsorted', 'Untitled']), names.join(','));
  check('and its canvas is in it', ws.getProject(sg.getCanvas(other.id)?.projectId ?? '')?.name === 'Unsorted');
}

// ── nothing appears where nothing was lost ───────────────────────────────────
{
  const clean = mkdtempSync(join(tmpdir(), 'framesmith-unsorted-clean-'));
  cpSync(dir, join(clean, '.framesmith'), { recursive: true });
  rmSync(join(clean, '.framesmith', 'unsorted', 'lost.json'));
  writeFileSync(join(clean, '.framesmith', 'unsorted', 'build-log.json'), '[]');
  open(clean);
  check('an unsorted/ folder with no canvas adds no project', ws.listProjects().map((p) => p.name).join(',') === 'UI', ws.listProjects().map((p) => p.name).join(','));
}

console.log(allPass ? '\nAll unsorted-canvas checks passed' : '\nSome checks FAILED');
process.exit(allPass ? 0 : 1);
