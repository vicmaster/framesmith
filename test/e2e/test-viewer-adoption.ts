// Which running viewer an MCP server links to. Only a standalone viewer over
// the same ~/.framesmith shows every canvas, so it is the only one adopted. A
// viewer embedded in another session's server shows that session's canvases,
// and one from an older framesmith cannot say which kind it is: for those the
// server starts its own on the next free port.
//
// Usage: npx tsx test/e2e/test-viewer-adoption.ts

import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const tsx = resolve('node_modules/.bin/tsx');
const temp = (name: string) => mkdtempSync(join(tmpdir(), `framesmith-adopt-${name}-`));
const freePort = () => new Promise<number>((done) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => done(port)); });
});

const clients: Client[] = [];
/** A server whose viewer port is pinned, with one canvas of its own. */
async function startSession(home: string, port: number, name: string) {
  const cwd = temp('cwd');
  const env = { ...process.env, FRAMESMITH_HOME: home, CANVAS_MCP_PROJECT_DIR: cwd, FRAMESMITH_VIEWER_PORT: String(port) } as Record<string, string>;
  delete env.FRAMESMITH_VIEWER_URL;
  delete env.CANVAS_VIEWER_URL;
  const client = new Client({ name: 'test-viewer-adoption', version: '0' });
  await client.connect(new StdioClientTransport({ command: tsx, args: [resolve('src/index.ts')], cwd, env, stderr: 'ignore' }));
  clients.push(client);

  const tool = async (tool: string, args: Record<string, unknown>) =>
    ((await client.callTool({ name: tool, arguments: args })) as { content: Array<{ text?: string }> }).content[0]?.text ?? '';
  const canvasId = JSON.parse(await tool('canvas_create', { name })).canvasId as string;
  const answer = await tool('viewer_url', {});
  const url = answer.startsWith('{') ? JSON.parse(answer).url as string : answer;
  return { canvasId, url };
}

const opens = async (url: string, canvasId: string) => {
  try { return (await fetch(`${url}/canvas/${canvasId}`)).status; } catch (err) { return (err as Error).message; }
};

let standalone: ChildProcess | undefined;
async function startStandalone(home: string, port: number) {
  const env = { ...process.env, FRAMESMITH_HOME: home };
  standalone = spawn(tsx, [resolve('src/viewer-standalone.ts'), String(port)], { env, stdio: 'ignore' });
  for (let i = 0; i < 150; i++) {
    if (await fetch(`http://127.0.0.1:${port}/api/canvases`).then((r) => r.ok, () => false)) return;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`the standalone viewer never answered on ${port}`);
}
async function stopStandalone() {
  const child = standalone;
  standalone = undefined;
  if (!child || child.exitCode !== null) return;
  const closed = new Promise((done) => child.once('close', done));
  child.kill('SIGTERM');
  await closed;
}

try {
  // Two sessions over different stores, the second finding the first's viewer.
  {
    const port = await freePort();
    const first = await startSession(temp('home'), port, 'first');
    const second = await startSession(temp('home'), port, 'second');
    check('the first session runs its own viewer on its port', first.url === `http://localhost:${port}`, first.url);
    check('a second session does not link to the first one\'s embedded viewer', second.url !== first.url && second.url.startsWith('http'), second.url);
    const status = await opens(second.url, second.canvasId);
    check('…and its canvas link opens its own canvas', status === 200, String(status));
  }

  // A standalone viewer over the same store shows every canvas.
  {
    const home = temp('home');
    const port = await freePort();
    await startStandalone(home, port);
    const session = await startSession(home, port, 'shared');
    check('a standalone viewer over the same store is adopted', session.url === `http://localhost:${port}`, session.url);

    const other = await startSession(temp('home'), port, 'elsewhere');
    check('one over another store is not', other.url !== session.url && other.url.startsWith('http'), other.url);
    const status = await opens(other.url, other.canvasId);
    check('…and that session\'s canvas link opens', status === 200, String(status));
    await stopStandalone();
  }

  // framesmith 2.9.0 and older: /api/canvases answers, nothing says which kind.
  {
    const port = await freePort();
    const old = createHttpServer((req, res) => {
      if (req.url === '/api/canvases') { res.setHeader('Content-Type', 'application/json'); res.end('[]'); return; }
      res.writeHead(404);
      res.end('Not found');
    });
    await new Promise<void>((done) => { old.listen(port, '127.0.0.1', done); });
    const session = await startSession(temp('home'), port, 'beside-old');
    check('a viewer from an older framesmith is not adopted', session.url !== `http://localhost:${port}` && session.url.startsWith('http'), session.url);
    old.closeAllConnections();
    old.close();
  }
} finally {
  await stopStandalone();
  await Promise.all(clients.map((c) => c.close()));
}

process.exit(allPass ? 0 : 1);
