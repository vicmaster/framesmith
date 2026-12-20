// `framesmith bind`: the init tool's binding, from a terminal, so a setup
// script can bind a repo before any agent session. Spawns the real bin entry
// (src/index.ts via tsx), so the argv dispatch is under test too.
//
// Covers: a fresh bind lands at the git root with the convention projects,
// a second run keeps it (and its name, whatever --name says), --project adds
// to a bound repo, --project-dir in place of dir, --name / --project / --json
// on a folder with no git, a repo bound elsewhere (a fresh clone) is
// registered for the viewer, and a missing folder is an error.
//
// Usage: npx tsx test/e2e/test-bind-cli.ts

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const home = mkdtempSync(join(tmpdir(), 'framesmith-bind-home-'));
const otherHome = mkdtempSync(join(tmpdir(), 'framesmith-bind-home2-'));
const repo = mkdtempSync(join(tmpdir(), 'framesmith-bind-repo-'));
const plain = mkdtempSync(join(tmpdir(), 'framesmith-bind-plain-'));
const clone = mkdtempSync(join(tmpdir(), 'framesmith-bind-clone-'));
mkdirSync(join(repo, '.git'));
mkdirSync(join(repo, 'src', 'pages'), { recursive: true });

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const ENTRY = resolve('src/index.ts');
const TSX = resolve('node_modules/.bin/tsx');

function run(args: string[], framesmithHome = home): { code: number | null; stdout: string; stderr: string } {
  const r = spawnSync(TSX, [ENTRY, ...args], {
    cwd: plain,
    encoding: 'utf-8',
    env: { ...process.env, FRAMESMITH_HOME: framesmithHome, FRAMESMITH_VIEWER_URL: 'http://localhost:1' },
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

interface WorkspaceFile { workspaceId: string; workspaceName: string; projects: Array<{ name: string; dir: string }> }
const workspaceFile = (root: string): WorkspaceFile => JSON.parse(readFileSync(join(root, '.framesmith', 'workspace.json'), 'utf-8'));
const registry = (h: string): string[] => JSON.parse(readFileSync(join(h, 'registry.json'), 'utf-8')).repos;

// ── a fresh bind, asked for from a subfolder ────────────────────────────
const first = run(['bind', join(repo, 'src', 'pages')]);
check('fresh → exit 0', first.code === 0, `code=${first.code} ${first.stderr}`);
check('fresh → says Bound and where', first.stdout.startsWith(`Bound: ${join(repo, '.framesmith')}`), first.stdout);
check('fresh → the folder is at the git root, not the subfolder', existsSync(join(repo, '.framesmith', 'workspace.json')) && !existsSync(join(repo, 'src', 'pages', '.framesmith')));
const bound = workspaceFile(repo);
check('fresh → Foundations and UI', bound.projects.map((p) => p.name).join() === 'Foundations,UI', bound.projects.map((p) => p.name).join());
check('fresh → registered for the viewer', registry(home).includes(join(repo, '.framesmith')), registry(home).join());

// ── again: kept ─────────────────────────────────────────────────────────
const second = run(['bind', repo]);
check('again → exit 0', second.code === 0, `code=${second.code} ${second.stderr}`);
check('again → says Already bound', second.stdout.startsWith('Already bound: '), second.stdout);
check('again → same workspace, same projects', workspaceFile(repo).workspaceId === bound.workspaceId && workspaceFile(repo).projects.length === 2);
check('again → registered once', registry(home).filter((r) => r === join(repo, '.framesmith')).length === 1);
run(['bind', repo, '--name', 'Other']);
check('again → --name does not rename a bound repo', workspaceFile(repo).workspaceName === bound.workspaceName, workspaceFile(repo).workspaceName);
const viaFlag = JSON.parse(run(['bind', '--project-dir', repo, '--json']).stdout || '{}');
check('--project-dir → stands in for dir', viaFlag.bound === join(repo, '.framesmith') && viaFlag.alreadyBound === true, JSON.stringify(viaFlag.bound));

// ── --project on a bound repo adds what is missing ──────────────────────
const added = run(['bind', repo, '--project', 'Emails', '--project', 'UI']);
check('--project → exit 0', added.code === 0, `code=${added.code} ${added.stderr}`);
check('--project → Added line names only the new one', added.stdout.includes('Added: Emails\n'), added.stdout);
check('--project → three projects on disk', workspaceFile(repo).projects.map((p) => p.name).join() === 'Foundations,UI,Emails', workspaceFile(repo).projects.map((p) => p.name).join());

// ── a folder with no git: bound where it is, with its own names ─────────
const custom = run(['bind', plain, '--name', 'Shop', '--project', 'Site', '--json']);
check('custom → exit 0', custom.code === 0, `code=${custom.code} ${custom.stderr}`);
const json = JSON.parse(custom.stdout || '{}');
check('custom → json says where and that it is new', json.bound === join(plain, '.framesmith') && json.alreadyBound === false, custom.stdout);
check('custom → the workspace and project named', json.workspace?.name === 'Shop' && json.projects?.length === 1 && json.projects[0].name === 'Site', custom.stdout);
check('custom → on disk too', workspaceFile(plain).workspaceName === 'Shop');

// ── a repo bound on another machine (a clone): kept, and registered here ─
cpSync(join(repo, '.framesmith'), join(clone, '.framesmith'), { recursive: true });
const cloned = run(['bind', clone], otherHome);
check('clone → exit 0, Already bound', cloned.code === 0 && cloned.stdout.startsWith('Already bound: '), `code=${cloned.code} ${cloned.stdout} ${cloned.stderr}`);
check('clone → workspace kept', workspaceFile(clone).workspaceId === bound.workspaceId);
check('clone → registered in this home', registry(otherHome).includes(join(clone, '.framesmith')), registry(otherHome).join());

// ── errors ──────────────────────────────────────────────────────────────
const missing = run(['bind', join(plain, 'nope')]);
check('missing folder → exit 2, nothing bound', missing.code === 2 && missing.stderr.includes('No folder at'), `code=${missing.code} ${missing.stderr}`);
const badFlag = run(['bind', plain, '--name']);
check('flag without a value → exit 2', badFlag.code === 2, `code=${badFlag.code} ${badFlag.stderr}`);

// ── help lists it ───────────────────────────────────────────────────────
check('help lists framesmith bind', run(['help']).stdout.includes('framesmith bind [dir]'));

for (const dir of [home, otherHome, repo, plain, clone]) rmSync(dir, { recursive: true, force: true });
console.log(allPass ? '\nAll bind CLI tests passed.' : '\nSOME TESTS FAILED');
process.exit(allPass ? 0 : 1);
