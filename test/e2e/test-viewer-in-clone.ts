// Someone clones a repo with designs in it and runs the viewer there: they must
// see them, on the page the viewer opens. It used to show only repos an MCP
// server had started in, and to open on the empty default project.
//
// Usage: npx tsx test/e2e/test-viewer-in-clone.ts

import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const temp = (name: string) => realpathSync(mkdtempSync(join(tmpdir(), `framesmith-clone-${name}-`)));
process.env.FRAMESMITH_HOME = temp('author');
const { createWorkspace, createProject, loadPersistedWorkspaces, ensureDefaultWorkspaceAndProject } = await import('../../src/workspaces.js');
const { createCanvas } = await import('../../src/scene-graph.js');
const { bindRepo } = await import('../../src/bind.js');

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

// The author's repo: an empty project first, then the one with designs.
loadPersistedWorkspaces();
ensureDefaultWorkspaceAndProject();
const ws = createWorkspace('Acme');
createProject(ws.id, 'Ideas');
createCanvas('Landing', createProject(ws.id, 'Site')!.id);
const authored = temp('repo');
const bound = bindRepo({ workspaceId: ws.id, dir: authored });
if (!bound.ok) throw new Error(bound.error);

function clone(): string {
  const dir = temp('clone');
  cpSync(join(authored, '.framesmith'), join(dir, '.framesmith'), { recursive: true });
  return dir;
}
const freePort = () => new Promise<number>((done) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => done(port)); });
});

const running: ChildProcess[] = [];
/** Run the viewer in a folder and report what it shows. */
async function viewerIn(cwd: string, home: string) {
  const port = await freePort();
  const env: NodeJS.ProcessEnv = { ...process.env, FRAMESMITH_HOME: home };
  for (const k of ['FRAMESMITH_PROJECT_DIR', 'CANVAS_MCP_PROJECT_DIR']) delete env[k];
  const child = spawn(resolve('node_modules/.bin/tsx'), [resolve('src/viewer-standalone.ts'), String(port)], { cwd, env });
  running.push(child);
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => { output += d; });

  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 150 && !output.includes('Ctrl+C'); i++) await new Promise((done) => setTimeout(done, 100));
  const names = (await (await fetch(`${base}/api/canvases`)).json() as { name: string }[]).map((c) => c.name);
  const start = await fetch(`${base}/`);
  const registry = join(home, 'registry.json');
  child.kill();
  return { names, url: start.url, page: await start.text(), status: start.status, output, repos: existsSync(registry) ? JSON.parse(readFileSync(registry, 'utf-8')).repos as string[] : [] };
}

try {
  const repo = clone();
  const home = temp('home');
  const first = await viewerIn(repo, home);
  check('the clone\'s canvases are shown', first.names.includes('Landing'), first.names.join());
  check('the viewer opens on the project that has them', first.status === 200 && first.page.includes('Landing'), first.url);
  check('it says which repo it shows', first.output.includes(join(repo, '.framesmith')), first.output.trim().split('\n').join(' | '));

  const below = join(repo, 'src', 'app');
  mkdirSync(below, { recursive: true });
  const again = await viewerIn(below, home);
  check('a folder inside the repo works too', again.page.includes('Landing'), again.url);
  check('a repo is remembered once', again.repos.length === 1 && again.repos[0] === join(repo, '.framesmith'), again.repos.join());

  const outside = await viewerIn(temp('elsewhere'), home);
  check('started elsewhere, the repo is still shown', outside.names.includes('Landing'));
  check('...and the viewer opens on the default project', outside.url.endsWith('/project/default-project'), outside.url);

  const plain = await viewerIn(temp('plain'), temp('plain-home'));
  check('a folder with no designs is not remembered', plain.status === 200 && plain.repos.length === 0, plain.repos.join());

  const broken = clone();
  writeFileSync(join(broken, '.framesmith', 'workspace.json'), '<<<<<<< HEAD');
  const unreadable = await viewerIn(broken, temp('broken-home'));
  check('an unreadable repo does not stop the viewer, and is named', unreadable.status === 200 && unreadable.repos.length === 0 && /cannot be read/.test(unreadable.output) && unreadable.output.includes(broken), unreadable.output.trim().split('\n').join(' | '));
} finally {
  for (const child of running) child.kill();
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
