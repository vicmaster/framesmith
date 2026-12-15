// The MCP server ends when its client does. A client that quits, crashes or is
// force-killed closes the server's stdin and sends no signal; the viewer's open
// port used to keep the server running, with its Chrome, until a reboot.
//
// Usage: npx tsx test/e2e/test-client-gone.ts

import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const EXIT_WITHIN_MS = 8_000;
const TSX = pathToFileURL(resolve('node_modules/tsx/dist/loader.mjs')).href;
const freePort = () => new Promise<number>((done) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => done(port)); });
});

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const kill = (pid: number) => { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } };
/** The Chromes this server started (their helpers are children of those). */
const chromesOf = (parent: number): number[] => execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf-8' }).split('\n')
  .map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line))
  .filter((m) => m && Number(m[2]) === parent && m[3].includes('--remote-debugging'))
  .map((m) => Number(m![1]));
async function until(done: () => boolean, ms: number): Promise<boolean> {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (done()) return true;
    await new Promise((next) => setTimeout(next, 50));
  }
  return done();
}

interface Answer { id?: number; result?: { content?: Array<{ type: string; text?: string }> } }

/** The server as a client starts it: node itself, so its pid is the server's. */
async function startServer() {
  const port = await freePort();
  const cwd = mkdtempSync(join(tmpdir(), 'framesmith-gone-'));
  const env: NodeJS.ProcessEnv = { ...process.env, FRAMESMITH_HOME: cwd, CANVAS_MCP_PROJECT_DIR: cwd, FRAMESMITH_VIEWER_PORT: String(port) };
  delete env.FRAMESMITH_VIEWER_URL;
  delete env.CANVAS_VIEWER_URL;
  const child = spawn(process.execPath, ['--import', TSX, resolve('src/index.ts')], { cwd, env, stdio: ['pipe', 'pipe', 'ignore'] });
  child.stdin.on('error', () => { /* the server went first */ });

  const waiting = new Map<number, (answer: Answer) => void>();
  createInterface({ input: child.stdout }).on('line', (line) => {
    const answer = JSON.parse(line) as Answer;
    waiting.get(answer.id ?? -1)?.(answer);
  }).on('error', () => { /* closed on purpose below */ });
  let id = 0;
  const send = (method: string, params: object) => new Promise<Answer>((done) => {
    waiting.set(++id, done);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
  const call = async (name: string, args: object) => (await send('tools/call', { name, arguments: args })).result?.content ?? [];

  await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test-client-gone', version: '0' } });
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  return { child, pid: child.pid!, port, call };
}
type Server = Awaited<ReturnType<typeof startServer>>;

const serves = (port: number) => fetch(`http://127.0.0.1:${port}/api/canvases`).then(() => true, () => false);

/** Close the pipes as `how` says, then check the server and its Chrome are gone. */
async function expectGone(what: string, { child, pid, port }: Server, how: () => void) {
  const chrome = chromesOf(pid);
  const started = Date.now();
  how();
  const ended = await until(() => child.exitCode !== null || child.signalCode !== null, EXIT_WITHIN_MS);
  check(`${what}: the server exits by itself`, ended && child.exitCode === 0, ended ? `exit ${child.exitCode ?? child.signalCode} after ${Date.now() - started}ms` : `still running after ${EXIT_WITHIN_MS}ms`);
  check(`${what}: its viewer stops answering`, !(await serves(port)));
  const left = (await until(() => !chrome.some(alive), 2_000)) ? [] : chrome.filter(alive);
  check(`${what}: its Chrome is gone`, left.length === 0, left.join(', '));
  [pid, ...left].forEach(kill);
  return chrome;
}

// A client that quits right after connecting.
{
  const server = await startServer();
  check('the viewer answers while the client is there', await serves(server.port));
  await expectGone('client quits', server, () => server.child.stdin.end());
}

// One that quits after a render, so a Chrome is running.
{
  const server = await startServer();
  const canvasId = JSON.parse((await server.call('canvas_create', { name: 'gone' }))[0].text!).canvasId as string;
  const shot = await server.call('screenshot', { canvasId });
  check('a render works', shot.some((c) => c.type === 'image'));
  const chrome = await expectGone('client quits after a render', server, () => server.child.stdin.end());
  check('…and there was a Chrome to end', chrome.length > 0);
}

// One that dies mid-render: both pipes break while Chrome is starting.
{
  const server = await startServer();
  const canvasId = JSON.parse((await server.call('canvas_create', { name: 'gone' }))[0].text!).canvasId as string;
  void server.call('screenshot', { canvasId });
  check('Chrome is starting', await until(() => chromesOf(server.pid).length > 0, 20_000));
  await expectGone('client dies mid-render', server, () => { server.child.stdin.destroy(); server.child.stdout.destroy(); });
}

process.exit(allPass ? 0 : 1);
