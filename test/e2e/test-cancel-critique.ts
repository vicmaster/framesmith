// Phase 34 slice A (FR-A3), end to end: cancelling canvas_evaluate,
// project_evaluate or canvas_revise over MCP closes the open connection to the
// provider, starts no other render or call, and leaves the canvas files as they
// were; an edit made while a pass is judged is kept. Also the handler wiring no
// unit test sees: the `provider` and `floor` arguments.
// Both providers are one local server that answers or hangs on demand. Each
// canvas shows an image from it, so a render is a request for that image.
//
// Usage: npx tsx test/e2e/test-cancel-critique.ts

import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}
const within = <T>(ms: number, p: Promise<T>) => Promise.race([p.then(() => true), new Promise<boolean>((done) => setTimeout(done, ms, false).unref())]);

// Queued answers are sent in order; with none left, the request hangs.
const answers: string[] = [];
const requests: string[] = [];
const pictures: string[] = [];
let renders = 0;
let onRender = () => {};
let onHang: (closed: Promise<void>) => void = () => {};
const server = createServer((req, res: ServerResponse) => {
  if (req.url!.startsWith('/render')) {
    renders++;
    onRender();
    res.setHeader('cache-control', 'no-store');
    res.end();
    return;
  }
  let body = '';
  req.on('data', (d) => { body += d; }).on('end', () => {
    const name = req.url!.includes('/chat/completions') ? 'openai' : 'anthropic';
    requests.push(name);
    pictures.push(/iVBOR[\w+/=]+/.exec(body)![0]);
    const text = answers.shift();
    if (text === undefined) {
      onHang(new Promise((done) => res.on('close', done)));
      return;
    }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(name === 'openai' ? { choices: [{ message: { content: text } }] } : { content: [{ type: 'text', text }] }));
  });
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const home = mkdtempSync(join(tmpdir(), 'framesmith-cancel-'));
const cwd = mkdtempSync(join(tmpdir(), 'framesmith-cancel-cwd-'));
const env: Record<string, string> = {
  ...process.env as Record<string, string>,
  FRAMESMITH_HOME: home, CANVAS_MCP_PROJECT_DIR: cwd, FRAMESMITH_VIEWER_URL: 'http://127.0.0.1:9',
  ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: base, OPENAI_API_KEY: 'test', OPENAI_BASE_URL: `${base}/v1`,
};
for (const k of ['ANTHROPIC_AUTH_TOKEN', 'FRAMESMITH_LLM_PROVIDER', 'FRAMESMITH_CRITIQUE_FLOOR']) delete env[k];
const client = new Client({ name: 'test-cancel-critique', version: '0' });
await client.connect(new StdioClientTransport({ command: resolve('node_modules/.bin/tsx'), args: [resolve('src/index.ts')], cwd, env, stderr: 'ignore' }));
const tool = async (name: string, args: Record<string, unknown>, signal?: AbortSignal) => {
  const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000, signal }) as { content: Array<{ text?: string }> };
  const text = r.content[0]?.text ?? '';
  try { return JSON.parse(text); } catch { return text; }
};

const ids: string[] = [];
for (const name of ['1', '2', '3', '4', '5', '6', '7', '8']) {
  const { canvasId } = await tool('canvas_create', { name, width: 400, height: 300 });
  await tool('batch_design', { canvasId, operations: 'I("document", { id: "title", type: "text", content: "Hello", fontSize: 16, color: "#111111" })\n' + `I("document", { type: "image", src: "${base}/render?${name}", width: 20, height: 20 })` });
  ids.push(canvasId);
}
const { projectId } = (await tool('canvas_list', {}) as { id: string; projectId: string }[]).find((c) => c.id === ids[0])!;
const textId = (await tool('read_nodes', { canvasId: ids[0] })).children[0].id as string;
const dir = join(home, 'canvases');
const files = () => readdirSync(dir).sort().map((f) => readFileSync(join(dir, f), 'utf-8')).join('\n');

const rubric = (variety: number) => JSON.stringify({ rubric: { variety: { score: variety, rationale: '' } }, summary: 's', suggestions: [] });
const ops = `U("${textId}", { fontSize: 40 })`;

// Run the tool until the provider hangs, cancel, and report what happened.
async function cancelled(name: string, args: Record<string, unknown>, queue: string[], meanwhile?: () => Promise<unknown>) {
  answers.splice(0, answers.length, ...queue);
  requests.length = 0;
  const abort = new AbortController();
  const hung = new Promise<{ closed: Promise<void>; before: string }>((done) => { onHang = async (closed) => { await meanwhile?.(); done({ closed, before: files() }); }; });
  const call = tool(name, args, abort.signal).then(() => 'resolved', () => 'rejected');
  // A call that ends on its own never got that far (no Chrome, say): fail now, not after a wait.
  const reached = await within(60_000, Promise.race([hung, call.then(() => new Promise<never>((_, no) => no()))])).catch(() => false);
  if (!reached) return { reached, closed: false, unchanged: false, rendered: 0, outcome: 'never reached the provider' };
  const { closed, before } = await hung;
  const rendersBefore = renders;
  abort.abort();
  const connectionClosed = await within(10_000, closed);
  const outcome = await call;
  await tool('canvas_list', {}); // a full round trip after the cancel
  await new Promise((done) => setTimeout(done, 700)); // past the SDK's first retry, at most 500 ms
  return { reached, closed: connectionClosed, unchanged: files() === before, rendered: renders - rendersBefore, outcome };
}

const revise = { canvasId: ids[0] };
const size = async () => (await tool('read_nodes', { canvasId: ids[0], nodeIds: [textId] }))[0].fontSize;
for (const [label, name, args, queue, used] of [
  ['canvas_evaluate', 'canvas_evaluate', { ...revise, mode: 'llm' }, [], 'anthropic'],
  ['project_evaluate', 'project_evaluate', { projectId, canvasIds: ids, mode: 'llm' }, [], 'anthropic'],
  ['canvas_revise, first judge', 'canvas_revise', revise, [], 'anthropic'],
  ['canvas_revise, reviser', 'canvas_revise', revise, [rubric(2)], 'anthropic'],
  ['canvas_revise, second judge', 'canvas_revise', revise, [rubric(2), ops], 'anthropic'],
  ['canvas_revise on openai, reviser', 'canvas_revise', { ...revise, provider: 'openai' }, [rubric(2)], 'openai'],
  ['canvas_revise on openai, second judge', 'canvas_revise', { ...revise, provider: 'openai' }, [rubric(2), ops], 'openai'],
] as const) {
  const r = await cancelled(name, args, [...queue]);
  check(`${label}: the provider connection closes`, r.reached && r.closed, r.outcome);
  check(`${label}: no call after the cancel, all to ${used}`, requests.length === queue.length + 1 && requests.every((p) => p === used), requests.join());
  check(`${label}: no render after the cancel`, r.rendered === 0, String(r.rendered));
  check(`${label}: the canvas files are unchanged`, r.unchanged);
  check(`${label}: no unjudged op in memory`, (await size()) === 16);
}

// An edit made while the second judge runs, then a cancel.
{
  const r = await cancelled('canvas_revise', revise, [rubric(2), ops], () => tool('batch_design', { canvasId: ids[0], operations: `U("${textId}", { content: "Edited meanwhile" })` }));
  const [node] = await tool('read_nodes', { canvasId: ids[0], nodeIds: [textId] });
  check('edited meanwhile: cancelled', r.closed && requests.length === 3);
  check('edited meanwhile: the edit is kept, the unjudged op is not', node.content === 'Edited meanwhile' && node.fontSize === 16, JSON.stringify(node));
  check('edited meanwhile: the files agree', files().includes('Edited meanwhile') && !/"fontSize": ?40/.test(files()));
}

// Cancelled while rendering the first of eight screens.
{
  requests.length = 0;
  renders = 0;
  const abort = new AbortController();
  onRender = () => abort.abort();
  await tool('project_evaluate', { projectId, canvasIds: ids, mode: 'llm' }, abort.signal).catch(() => {});
  await new Promise((done) => setTimeout(done, 3000)); // eight renders take well under this
  onRender = () => {};
  check('project_evaluate stops rendering', renders >= 1 && renders <= 3, `${renders} of 8`);
  check('project_evaluate never calls the provider', requests.length === 0);
}

// The twins: the same calls, not cancelled.
{
  renders = 0;
  answers.splice(0, answers.length, '{"rubric":{}}');
  const r = await tool('project_evaluate', { projectId, canvasIds: ids, mode: 'llm' });
  check('not cancelled: eight screens are rendered and judged', renders === 8 && r.flowCritique?.provider === 'anthropic', `${renders} ${r.flowNote ?? ''}`);
}
for (const [name, args] of [['canvas_evaluate', { ...revise, mode: 'llm' }], ['canvas_revise', revise]] as const) {
  const asked: boolean[] = [];
  for (const floor of [3, 4]) {
    answers.splice(0, answers.length, rubric(3), '');
    const r = await tool(name, { ...args, floor });
    asked.push((r.llmCritique ?? r.finalVerdict).needsRevision);
  }
  check(`${name}: the floor reaches the verdict`, asked.join() === 'false,true', asked.join());
}
{
  requests.length = 0;
  pictures.length = 0;
  answers.splice(0, answers.length, rubric(2), ops, rubric(5));
  const r = await tool('canvas_revise', { ...revise, provider: 'openai' });
  check('not cancelled: the pass is accepted', r.stoppedReason === 'passed', JSON.stringify(r).slice(0, 200));
  check('not cancelled: every call goes to the requested provider', requests.join() === 'openai,openai,openai', requests.join());
  check('not cancelled: the reviser sees the judged picture, the second judge a new one', pictures.length === 3 && pictures[0] === pictures[1] && pictures[2] !== pictures[1]);
  check('not cancelled: the op is in memory and on disk', (await size()) === 40 && /"fontSize": ?40/.test(files()));
}

await client.close();
server.closeAllConnections();
server.close();
console.log(allPass ? '\nAll cancel checks passed.' : '\nSOME TESTS FAILED');
process.exit(allPass ? 0 : 1);
