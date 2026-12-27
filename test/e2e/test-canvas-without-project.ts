// canvas_create without a projectId in a repo-bound session. The canvas goes in
// the repo's own Untitled project, made on first use, so it inherits the
// workspace tokens and is still there after a restart, in a clone, and for the
// CLI. Outside a repo it stays in the built-in Untitled project.
//
// Usage: npx tsx test/e2e/test-canvas-without-project.ts

import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const TSX = resolve('node_modules/.bin/tsx');
const SERVER = resolve('src/index.ts');
const temp = (name: string) => mkdtempSync(join(tmpdir(), `framesmith-noproject-${name}-`));
const envFor = (home: string, cwd: string) => ({ ...process.env, FRAMESMITH_HOME: home, CANVAS_MCP_PROJECT_DIR: cwd, FRAMESMITH_VIEWER_URL: 'http://127.0.0.1:9' }) as Record<string, string>;
const cli = (home: string, cwd: string, ...args: string[]) => spawnSync(TSX, [SERVER, ...args], { cwd, env: envFor(home, cwd), encoding: 'utf-8' });

type Content = Array<{ type: string; text?: string }>;
async function startServer(home: string, cwd: string) {
  const client = new Client({ name: 'test-canvas-without-project', version: '0' });
  await client.connect(new StdioClientTransport({ command: TSX, args: [SERVER], cwd, env: envFor(home, cwd), stderr: 'ignore' }));
  const text = async (name: string, args: Record<string, unknown> = {}) =>
    ((await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000 })) as { content: Content }).content.find((c) => c.type === 'text')?.text ?? '';
  return { client, text, json: async (name: string, args: Record<string, unknown> = {}) => JSON.parse(await text(name, args)) };
}
type Row = { id: string; projectId: string };
type ProjectRow = { id: string; name: string; workspaceId: string };

const home = temp('home');
const repo = temp('repo');
const bound = JSON.parse(cli(home, repo, 'bind', repo, '--name', 'Acme', '--json').stdout);
const workspaceFile = join(repo, '.framesmith', 'workspace.json');

let server = await startServer(home, repo);
await server.text('workspace_set_design_system', { workspaceId: bound.workspace.id, variables: { colors: { brand: '#e94560' } } });
const beforeCreate = JSON.parse(readFileSync(workspaceFile, 'utf-8')).projects.map((p: { name: string }) => p.name).join(',');
check('no Untitled project until one is needed', beforeCreate === 'Foundations,UI', beforeCreate);

const first = await server.json('canvas_create', { name: 'Cart' });
await server.text('batch_design', { canvasId: first.canvasId, operations: ['brand', 'nope'].map((t) => `I("document", { type: "rectangle", width: 80, height: 40, fill: "$${t}" })`).join('\n') });
const { issues } = await server.json('canvas_evaluate', { canvasId: first.canvasId, mode: 'fast' }) as { issues: Array<{ rule?: string }> };
const unknown = JSON.stringify(issues.filter((i) => i.rule === 'unknown-token'));
check('it inherits the workspace tokens ($brand resolves, a made-up token is reported)', unknown.includes('$nope') && !unknown.includes('$brand'), unknown.slice(0, 300));
const second = await server.json('canvas_create', { name: 'Receipt' });
const projects = await server.json('project_list') as ProjectRow[];
const home1 = projects.find((p) => p.id === first.projectId);
check('the canvas goes in a project of the repo named Untitled', home1?.name === 'Untitled' && home1.workspaceId === bound.workspace.id, first.projectId);
check('the next one goes in the same project', second.projectId === first.projectId);
const imported = await server.json('canvas_import_html', { html: '<div style="padding:8px">Imported</div>', name: 'Imported' });
const hash = (await server.json('canvas_version', { canvasId: first.canvasId })).versionHash as string;
const named = await server.json('canvas_create', { name: 'Filed', projectId: bound.projects[1].id });
check('a canvas given a project still goes there', named.projectId === bound.projects[1].id);
await server.client.close();

server = await startServer(home, repo);
const rows = await server.json('canvas_list') as Row[];
check('all four canvases are listed after a restart', [first, second, imported, named].every((c) => rows.some((r) => r.id === c.canvasId)), `${rows.length} rows`);
check('an import without a project is filed with them', rows.find((r) => r.id === imported.canvasId)?.projectId === first.projectId);
check('its version is unchanged by the restart', JSON.parse(await server.text('canvas_version', { canvasId: first.canvasId }).then((t) => (t.startsWith('{') ? t : '{}'))).versionHash === hash);
await server.client.close();

const clone = temp('clone');
cpSync(join(repo, '.framesmith'), join(clone, '.framesmith'), { recursive: true });
const verify = cli(temp('clone-home'), clone, 'verify', 'Cart', '--hash', hash);
check('framesmith verify finds it by name in a clone', verify.status === 0, `exit ${verify.status}: ${(verify.stdout || verify.stderr).trim().slice(0, 160)}`);

// The project can be renamed or, once empty, deleted.
server = await startServer(temp('clone-home-2'), clone);
await server.text('project_rename', { projectId: first.projectId, name: 'Drafts' });
const later = await server.json('canvas_create', { name: 'Later' });
check('renamed, it still takes canvases without a project', later.projectId === first.projectId);
for (const c of [first, second, imported, later]) await server.text('canvas_delete', { canvasId: c.canvasId });
await server.text('project_delete', { projectId: first.projectId });
const names = async () => (await server.json('project_list') as ProjectRow[]).map((p) => p.name).join(',');
check('emptied, it can be deleted', await names() === 'Foundations,UI', await names());
const again = await server.json('canvas_create', { name: 'Again' });
check('and it is made again when needed', await names() === 'Foundations,UI,Untitled' && (await server.json('canvas_list') as Row[]).some((c) => c.id === again.canvasId), await names());
await server.client.close();

// Outside a repo nothing changes.
const plainHome = temp('plain-home');
const plain = temp('plain');
server = await startServer(plainHome, plain);
const loose = await server.json('canvas_create', { name: 'Loose' });
check('outside a repo it goes in the built-in Untitled project', loose.projectId === 'default-project' && readdirSync(join(plainHome, 'canvases')).includes(`${loose.canvasId}.json`) && !existsSync(join(plain, '.framesmith')));
await server.client.close();

console.log(allPass ? '\nAll canvas-without-project checks passed' : '\nSome checks FAILED');
process.exit(allPass ? 0 : 1);
