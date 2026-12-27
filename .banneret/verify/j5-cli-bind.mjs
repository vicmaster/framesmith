// Journey 5: a repo keeps its designs. `framesmith bind` binds a throwaway git repo from one of its
// subfolders, an MCP client started in the repo designs a canvas, the repo is committed and cloned,
// and in the clone, with an empty FRAMESMITH_HOME, `framesmith verify` finds the same design.
// Exit 0 = every check passed, 1 = a check failed, 2 = crashed.
// Broken twin: J5_COMMIT=workspace-only commits workspace.json without the canvas file, so the
// clone has no such canvas (exit 1).

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { startJourney, startMcp, guarded, textOf, jsonOf, run, SERVER } from './lib.mjs';

const j = startJourney('j5-cli-bind');
const NAME = 'Verify J5 Cart';
const repo = join(j.runDir, 'repo');
const clone = join(j.runDir, 'clone');
const cloneHome = join(j.runDir, 'clone-home');

const filesUnder = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name))) : []);
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };

async function git(...args) {
  const r = await run('git', args, { cwd: j.runDir, env: j.env() });
  if (r.code !== 0) throw new Error(`git ${args.join(' ')} exited ${r.code}: ${r.stderr}`);
}

await guarded(j, async () => {
  mkdirSync(join(repo, 'packages', 'web'), { recursive: true });
  mkdirSync(cloneHome);
  await git('init', '-q', repo);

  const argv = ['bind', join(repo, 'packages', 'web'), '--name', 'Verify Shop', '--project', 'Checkout', '--json'];
  const bind = () => run(process.execPath, [SERVER, ...argv], { cwd: j.runDir, env: j.env() });
  const first = await bind();
  const bound = parse(first.stdout);
  const store = join(repo, '.framesmith');
  j.check('framesmith bind exits 0 and binds the git root above the folder', first.code === 0 && bound?.bound === store && bound?.alreadyBound === false && existsSync(join(store, 'workspace.json')), `exit ${first.code}: ${(first.stdout || first.stderr).trim().slice(0, 300)}`);
  const project = bound?.projects?.find((p) => p.name === 'Checkout');
  j.check('the workspace and project carry the names given', bound?.workspace?.name === 'Verify Shop' && !!project, JSON.stringify(bound?.projects));

  const mcp = await startMcp(j, { cwd: repo });
  const created = await mcp.call('canvas_create', { name: NAME, projectId: project?.id, width: 480, height: 320 });
  const id = jsonOf(created)?.canvasId;
  j.check('canvas_create returns a canvasId', typeof id === 'string', textOf(created).slice(0, 200));
  const drawn = await mcp.call('batch_design', { canvasId: id, operations: 'I("document", { type: "text", content: "Bound journey", fontSize: 20 })' });
  j.check('batch_design ok', jsonOf(drawn)?.ok === true, textOf(drawn).slice(0, 200));
  const hash = jsonOf(await mcp.call('canvas_version', { canvasId: id }))?.versionHash;
  j.check('server exited after the client closed', await mcp.stop());
  j.write('server-stderr.log', mcp.stderr());

  const inRepo = filesUnder(store).filter((f) => f.endsWith('.json') && f !== 'workspace.json' && readFileSync(join(store, f), 'utf8').includes('Bound journey'));
  j.check('the canvas is one JSON file in the project folder of .framesmith/', inRepo.length === 1 && inRepo[0].startsWith(`${project?.dir}/`), inRepo.join(', ') || 'none');
  const inHome = filesUnder(join(j.home, 'canvases')).filter((f) => f.includes(id));
  j.check('the global store keeps no copy of it', inHome.length === 0, inHome.join(', '));

  const second = await bind();
  const again = parse(second.stdout);
  j.check('binding again keeps the workspace and adds nothing', second.code === 0 && again?.alreadyBound === true && again?.workspace?.id === bound?.workspace?.id && again?.projectsCreated?.length === 0, (second.stdout || second.stderr).trim().slice(0, 300));
  j.write('cli-bind.json', { argv, first, second });

  await git('-C', repo, 'add', process.env.J5_COMMIT === 'workspace-only' ? '.framesmith/workspace.json' : '.framesmith');
  await git('-C', repo, '-c', 'user.name=verify', '-c', 'user.email=verify@example.invalid', 'commit', '-q', '-m', 'Add designs');
  await git('clone', '-q', repo, clone);
  cpSync(join(clone, '.framesmith'), join(j.evidence, 'clone-framesmith'), { recursive: true });
  const cli = await run(process.execPath, [SERVER, 'verify', NAME, '--hash', String(hash), '--json'], { cwd: clone, env: j.env({ FRAMESMITH_HOME: cloneHome }) });
  j.write('cli-verify-in-clone.json', { hash, ...cli });
  j.check('framesmith verify in a fresh clone exits 0 for the recorded hash', cli.code === 0 && parse(cli.stdout)?.matches === true && parse(cli.stdout)?.canvasId === id, `exit ${cli.code}: ${(cli.stdout || cli.stderr).trim().slice(0, 200)}`);
});
