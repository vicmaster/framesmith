// A review there and back: share_review makes the file, a reviewer opens it from
// disk in Chrome, clicks, writes and sends, and import_feedback puts the comment
// on the node they clicked. The CLI and the viewer's button make the same file.
//
// Usage: npx tsx test/e2e/test-review-round-trip.ts

import '../env.js';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { loadPersistedCanvases } from '../../src/scene-graph.js';
import { shutdown, withPage } from '../../src/screenshot.js';
import { startViewer } from '../../src/viewer.js';
import { loadPersistedWorkspaces } from '../../src/workspaces.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const freePort = () => new Promise<number>((done) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address() as { port: number };
    probe.close(() => done(port));
  });
});

const cwd = mkdtempSync(join(tmpdir(), 'framesmith-round-trip-'));
const downloads = join(cwd, 'downloads');
mkdirSync(downloads);
const env = { ...process.env, CANVAS_MCP_PROJECT_DIR: cwd, FRAMESMITH_VIEWER_URL: 'http://localhost:1' } as Record<string, string>;
const client = new Client({ name: 'test-review-round-trip', version: '0' });
await client.connect(new StdioClientTransport({ command: resolve('node_modules/.bin/tsx'), args: [resolve('src/index.ts')], cwd: resolve('.'), env, stderr: 'ignore' }));
async function tool(name: string, args: Record<string, unknown>) {
  const r = await client.callTool({ name, arguments: args }) as { content: { text: string }[]; isError?: boolean };
  let json: Record<string, any> = {};
  try { json = JSON.parse(r.content[0].text); } catch { /* a message */ }
  return { json, text: r.content.map((c) => c.text).join('\n'), isError: !!r.isError };
}

const created = (await tool('canvas_create', { name: 'Ferry home' })).json;
const { canvasId } = created;
const { nodeIds } = (await tool('batch_design', { canvasId, operations: `
hero=I("document", { type: "frame", name: "hero", layout: "vertical", gap: 16, padding: 24, fill: "#FFFFFF" })
headline=I(hero, { type: "text", name: "headline", content: "Cross the bay before the rush", fontSize: 48, color: "#111111" })
texture=I(hero, { type: "image", name: "texture", src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E", alt: "", position: "absolute", x: 0, y: 0, width: "100%", height: 200 })
cta=I(hero, { type: "button", label: "Book a crossing" })` })).json;

// ── there ───────────────────────────────────────────────────────────────────
const shared = await tool('share_review', { projectId: created.projectId, outputPath: 'out', title: 'Ferry app' });
check('share_review saves one file', !shared.isError && shared.json.path === join(cwd, 'out', 'ferry-app-review.html') && existsSync(shared.json.path), shared.text);
check('and says what is wrong when it cannot', (await tool('share_review', { outputPath: 'x' })).isError && (await tool('share_review', { canvasIds: ['nope'], outputPath: 'x' })).isError);

const errors: string[] = [];
const seen = await withPage(async (page) => {
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { if (/^https?:/.test(r.url())) errors.push(`asked for ${r.url()}`); });
  const cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(pathToFileURL(shared.json.path).href);
  const wait = (expression: string) => page.waitForFunction(expression, { timeout: 15000 });
  await wait(`document.querySelector('#design').contentDocument?.querySelector('[data-node-id="${nodeIds.headline}"]')`);

  const hidden = await page.evaluate(`getComputedStyle(document.querySelector('#untarget')).display`);
  await page.evaluate(`document.querySelectorAll('#sizes [role=tab]')[2].click()`);
  await wait(`document.querySelector('#design').style.width === '390px' && document.querySelector('#design').contentDocument?.querySelector('[data-node-id="${nodeIds.headline}"]')`);
  await new Promise((r) => setTimeout(r, 300));
  const spot = await page.evaluate(`(function () {
    var sheet = document.querySelector('#sheet').getBoundingClientRect();
    var node = document.querySelector('#design').contentDocument.querySelector('[data-node-id="${nodeIds.headline}"]').getBoundingClientRect();
    return [sheet.left + node.left + 20, sheet.top + node.top + 10];
  })()`) as [number, number];
  await page.mouse.click(...spot);
  const target = await page.evaluate(`document.querySelector('#target').textContent`);
  await page.keyboard.type('Too long for a <b>phone</b>');
  await page.click('#add');
  await page.type('#name', 'Ana');
  await page.reload();
  await wait(`document.querySelector('#send').textContent.includes('1')`);
  await page.click('#send');
  for (let i = 0; i < 50 && !readdirSync(downloads).some((f) => f.endsWith('.json')); i++) await new Promise((r) => setTimeout(r, 100));
  return { hidden, target, status: await page.evaluate(`document.querySelector('#status').textContent`) };
});
check('the page runs from disk, asking the network for nothing', errors.length === 0, errors.join(' '));
check('a click through a decorative picture is about the words under it', /the text/.test(String(seen.target)) && /Cross the bay/.test(String(seen.target)), String(seen.target));
check('with no node chosen there is nothing to clear', seen.hidden === 'none');
const sent = readdirSync(downloads).find((f) => f.endsWith('.json'));
check('a comment outlives a reload, and Send saves a named file', sent === 'ferry-app-comments-ana.json' && String(seen.status).includes(sent), `${sent} ${seen.status}`);

// ── and back ────────────────────────────────────────────────────────────────
const brought = await tool('import_feedback', { path: join('downloads', sent ?? 'nothing.json') });
check('import_feedback adds it', brought.json.added === 1 && brought.json.reviewer === 'Ana' && brought.json.canvases?.[0]?.changedSince === false, brought.text);
const [entry] = (await tool('get_feedback', { canvasId })).json.entries ?? [];
check('on the node they clicked, at the width they saw', entry?.nodeId === nodeIds.headline && entry.by === 'Ana' && entry.size === 'mobile' && entry.comment === 'Too long for a <b>phone</b>', JSON.stringify(entry));
check('a wrong file is refused', (await tool('import_feedback', { path: shared.json.path })).isError);
await client.close();

// ── the other ways in ───────────────────────────────────────────────────────
const cli = (...args: string[]) => spawnSync(resolve('node_modules/.bin/tsx'), [resolve('src/index.ts'), ...args], { cwd, env, encoding: 'utf-8' });
const made = cli('share', 'Ferry home', '--out', 'cli');
check('framesmith share makes one too', made.status === 0 && existsSync(join(cwd, 'cli', 'ferry-home-review.html')), made.stdout + made.stderr);
const back = cli('import-feedback', join('downloads', sent ?? 'nothing.json'));
check('framesmith import-feedback knows what is already there', back.status === 0 && /1 already there/.test(back.stdout), back.stdout + back.stderr);
check('an unknown name lists the projects', cli('share', 'nope').status === 2);

loadPersistedWorkspaces();
loadPersistedCanvases();
const viewer = await startViewer(await freePort());
const base = `http://127.0.0.1:${viewer}`;
const page = await (await fetch(`${base}/project/${created.projectId}`)).text();
const file = await fetch(`${base}/project/${created.projectId}/review`);
check('the viewer has a button for it', page.includes(`href="/project/${created.projectId}/review"`) && file.status === 200 && /attachment;.*filename\*=UTF-8''.*-review\.html/.test(file.headers.get('content-disposition') ?? '') && (await file.text()).includes('Send comments'));
check('and nothing for a project that is not there', (await fetch(`${base}/project/nope/review`)).status === 404);

await shutdown();
console.log(allPass ? '\nALL CHECKS PASSED' : '\nSOME CHECKS FAILED');
process.exit(allPass ? 0 : 1);
