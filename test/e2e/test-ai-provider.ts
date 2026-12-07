// Phase 34 slice B over MCP: the critique tools ask before using a program the
// user is logged in to, ai_provider saves the answer, and from then on every
// critique goes through it (FR-B6 to B8); cancelling the tool call or stopping the
// server stops the program (FR-B5). Fake CLIs on a PATH of their own.
//
// Usage: npx tsx test/e2e/test-ai-provider.ts

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { alive, clearRuns, fakeRuns, installFake, nodeOnlyPath, until } from '../fake-cli.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra && !cond ? ` — ${extra}` : ''}`);
}

const box = realpathSync(mkdtempSync(join(tmpdir(), 'framesmith-ai-provider-')));
process.on('exit', () => rmSync(box, { recursive: true, force: true }));
const home = join(box, 'home');
const log = join(box, 'runs.jsonl');
const file = join(home, 'providers.json');
const bin = join(box, 'bin');
const temp = join(box, 'tmp');
mkdirSync(temp);
for (const name of ['codex', 'claude']) installFake(bin, name);
const PATH = `${bin}:${nodeOnlyPath(join(box, 'node'))}`;

// Each canvas shows an image from here, so a render is a request for it.
let renders = 0;
let onRender = () => {};
const pictures = createServer((_req, res) => { renders++; onRender(); res.setHeader('cache-control', 'no-store'); res.end(); });
await new Promise<void>((done) => pictures.listen(0, '127.0.0.1', done));
const picture = `http://127.0.0.1:${(pictures.address() as AddressInfo).port}/render`;

const rubric = (variety: number) => JSON.stringify({ rubric: { variety: { score: variety, rationale: '' } }, summary: 's', suggestions: [], screenNotes: [{ screen: 'One', note: 'n' }, { screen: 'Two', note: 'n' }] });

interface Verdict { provider: string; model: string; screenNotes?: unknown[] }
interface Reply {
  canvasId?: string; directive?: string; verdict?: string;
  llmNote?: string; flowNote?: string; note?: string;
  llmCritique?: Verdict; flowCritique?: Verdict; finalVerdict?: Verdict;
  critique?: { active: string | null; why: string; problem?: string; alsoAvailable: string[] };
}

async function connect(extra: Record<string, string>) {
  const env: Record<string, string> = { ...process.env as Record<string, string> };
  for (const name of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'FRAMESMITH_LLM_PROVIDER', 'FRAMESMITH_LLM_COMMAND', 'FRAMESMITH_CRITIQUE_FLOOR', 'FRAMESMITH_CLI_TIMEOUT_MS']) delete env[name];
  Object.assign(env, { PATH, TMPDIR: temp, FRAMESMITH_HOME: home, CANVAS_MCP_PROJECT_DIR: box, FRAMESMITH_VIEWER_URL: 'http://127.0.0.1:9', FAKE_CLI_LOG: log, FAKE_CLI_ANSWER: rubric(4), ...extra });
  const client = new Client({ name: 'test-ai-provider', version: '0' });
  const transport = new StdioClientTransport({ command: process.execPath, args: ['--import', import.meta.resolve('tsx'), resolve('src/index.ts')], cwd: box, env, stderr: 'ignore' });
  await client.connect(transport);
  const tool = async (name: string, args: Record<string, unknown>, signal?: AbortSignal) => {
    const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000, signal }) as { content: Array<{ text?: string }>; isError?: boolean };
    const text = r.content[0]?.text ?? '';
    let json: Reply = {};
    try { json = JSON.parse(text); } catch { /* a plain message */ }
    return { text, json, isError: !!r.isError };
  };
  return { client, transport, tool };
}

const { client, tool } = await connect({});
const ids: string[] = [];
for (const name of ['One', 'Two']) {
  const { json: { canvasId } } = await tool('canvas_create', { name, width: 400, height: 300 });
  await tool('batch_design', { canvasId, operations: `I("document", { type: "text", content: "Hello", fontSize: 16, color: "#111111" })\nI("document", { type: "image", src: "${picture}?${name}", width: 20, height: 20 })` });
  ids.push(canvasId!);
}
const canvasId = ids[0];
const { projectId } = (JSON.parse((await tool('canvas_list', {})).text) as { id: string; projectId: string }[]).find((c) => c.id === canvasId)!;
const critiques = [
  ['canvas_evaluate', { canvasId, mode: 'llm' }, 'llmNote', 'llmCritique'],
  ['project_evaluate', { projectId, mode: 'llm' }, 'flowNote', 'flowCritique'],
  ['canvas_revise', { canvasId }, 'text', 'finalVerdict'],
] as const;

// ---- Nothing chosen: every tool asks, nothing is rendered or run ----
for (const [name, args, note] of critiques) {
  const r = await tool(name, args);
  const said = note === 'text' ? r.text : r.json[note] ?? '';
  check(`${name}: asks, naming both`, said.includes('"codex"') && said.includes('"claude-code"') && said.includes('ASK THE USER'), said || r.text.slice(0, 200));
  check(`${name}: ${note === 'text' ? 'is an error' : 'the heuristic result still returns'}`, note === 'text' ? r.isError : !r.isError && !!(r.json.directive ?? r.json.verdict));
  const named = await tool(name, { ...args, provider: 'codex' });
  check(`${name}: naming one in the call does not get around it`, named.text.includes('is not a provider the user has chosen'), named.text.slice(0, 200));
}
check('asking renders nothing, runs nothing, saves nothing', renders === 0 && fakeRuns(log).length === 0 && !existsSync(file), `${renders} ${fakeRuns(log).length}`);

// ---- ai_provider ----
{
  const read = await tool('ai_provider', {});
  check('ai_provider reads without saving', read.json.critique?.active === null && read.json.critique.alsoAvailable.join() === 'codex,claude-code' && !existsSync(file), read.text);
  for (const [critique, reason] of [['openai', 'OPENAI_API_KEY is not set'], ['command', 'FRAMESMITH_LLM_COMMAND is not set']]) {
    const r = await tool('ai_provider', { critique });
    check(`ai_provider refuses ${critique}, naming those that work`, r.isError && r.text.includes(reason) && r.text.includes('codex, claude-code') && !existsSync(file), r.text);
  }
  const unknown = await tool('ai_provider', { critique: 'gemini' }).catch((err: Error) => ({ text: err.message, isError: true }));
  check('ai_provider refuses a name that is not a provider', unknown.isError && !existsSync(file), unknown.text);
  const command = await tool('ai_provider', { critique: 'command', command: '/bin/sh' }).catch((err: Error) => ({ text: err.message, isError: true }));
  check('ai_provider cannot set a command', command.isError && !existsSync(file), command.text);

  const saved = await tool('ai_provider', { critique: 'claude-code' });
  check('ai_provider saves the answer', saved.json.critique?.active === 'claude-code' && !saved.json.note && JSON.parse(readFileSync(file, 'utf-8')).critique === 'claude-code', saved.text);
}

// ---- Chosen: every tool uses it without asking again ----
for (const [name, args, note, critique] of critiques) {
  clearRuns(log);
  const r = await tool(name, args);
  check(`${name}: judged by the choice`, r.json[critique]?.provider === 'claude-code' && r.json[critique]?.model === 'fake-claude-model' && (note === 'text' || !r.json[note]), r.text.slice(0, 300));
  check(`${name}: one run`, fakeRuns(log).map((run) => run.name).join() === 'claude', fakeRuns(log).map((run) => run.name).join());
  if (name === 'project_evaluate') check('project_evaluate: the notes keep their screens', r.json.flowCritique?.screenNotes?.length === 2, r.text.slice(-400));
}
{
  const canvas = JSON.parse(readFileSync(join(home, 'canvases', `${canvasId}.json`), 'utf-8'));
  check('the stamped verdict records the provider next to the model', canvas.metadata.critique.provider === 'claude-code' && canvas.metadata.critique.model === 'fake-claude-model', JSON.stringify(canvas.metadata.critique));

  writeFileSync(file, '{"critique":"codex"}');
  clearRuns(log);
  const r = await tool('canvas_evaluate', { canvasId, mode: 'llm' });
  check('a choice another server saved counts at once', r.json.llmCritique?.provider === 'codex' && fakeRuns(log)[0]?.name === 'codex', r.text.slice(0, 200));
  clearRuns(log);
  const fast = await tool('canvas_evaluate', { canvasId });
  check('fast mode runs nothing', !fast.json.llmNote && fakeRuns(log).length === 0);

  // The judge is settled before rendering: a choice changed meanwhile stops the
  // call, and the new one is not used for it.
  for (const [name, args, note] of critiques) {
    writeFileSync(file, '{"critique":"codex"}');
    clearRuns(log);
    onRender = () => writeFileSync(file, '{"critique":"claude-code"}');
    const changed = await tool(name, args);
    onRender = () => {};
    const told = note === 'text' ? changed.text : changed.json[note] ?? '';
    check(`${name}: a choice changed while rendering runs neither`, fakeRuns(log).length === 0 && told.includes('"codex" is not a provider the user has chosen'), `${fakeRuns(log).map((run) => run.name).join()} ${told}`);
  }

  await tool('ai_provider', { critique: 'none' });
  const off = await tool('canvas_evaluate', { canvasId, mode: 'llm' });
  check('after "none" the critique is off and nobody is asked', !!off.json.llmNote?.includes('turned the vision critique off') && !off.json.llmNote.includes('codex') && fakeRuns(log).length === 0, off.json.llmNote);
  const cleared = await tool('ai_provider', { critique: null });
  check('null forgets the choice', cleared.json.critique?.active === null && !!cleared.json.critique.problem?.includes('ASK THE USER'), cleared.text);
}
await client.close();

// ---- The environment decides, a setting is ignored, a failure is reported ----
{
  const { client: c, tool: t } = await connect({ FRAMESMITH_LLM_PROVIDER: 'codex', FAKE_CLI_MODE: 'error', FAKE_CLI_ANSWER: 'You hit your usage limit', OPENAI_API_KEY: 'never-used' });
  const saved = await t('ai_provider', { critique: 'claude-code' });
  check('ai_provider says when the environment still decides', saved.json.critique?.active === 'codex' && !!saved.json.note?.includes('FRAMESMITH_LLM_PROVIDER is "codex"'), saved.text);
  const readOnly = await t('ai_provider', {});
  check('ai_provider only adds that note after a save', readOnly.json.critique?.active === 'codex' && !readOnly.json.note, readOnly.text);
  clearRuns(log);
  for (const [name, args] of critiques) {
    const r = await t(name, args);
    check(`${name}: a failure names the program and its reason`, r.text.includes('Codex failed: ERROR: You hit your usage limit') && r.isError === (name !== 'project_evaluate'), r.text.slice(-300));
  }
  check('a failure never moves on to another provider', fakeRuns(log).map((run) => run.name).join() === 'codex,codex,codex');
  await t('ai_provider', { critique: null });
  await c.close();
}
{
  const { client: c, tool: t } = await connect({ FRAMESMITH_LLM_PROVIDER: 'Codex', FRAMESMITH_LLM_COMMAND: JSON.stringify([installFake(join(box, 'tools'), 'critic'), '--x']) });
  for (const [name, args, , critique] of critiques) {
    const r = await t(name, args);
    const note = r.json.llmNote ?? r.json.flowNote ?? r.json.note;
    check(`${name}: an ignored setting is reported beside the critique`, r.json[critique]?.provider === 'command' && !!note?.includes('FRAMESMITH_LLM_PROVIDER is "Codex"'), r.text.slice(-300));
    const named = await t(name, { ...args, provider: 'command' });
    check(`${name}: not when the call named its provider`, named.json[critique]?.provider === 'command' && !(named.json.llmNote ?? named.json.flowNote ?? named.json.note), named.text.slice(-300));
  }
  await c.close();
}

// ---- Nothing is left running (FR-B5) ----
for (const how of ['cancelling the call', 'stopping the server'] as const) {
  const { client: c, transport, tool: t } = await connect({ FRAMESMITH_LLM_PROVIDER: 'codex', FAKE_CLI_MODE: 'hang' });
  clearRuns(log);
  const abort = new AbortController();
  const call = t('canvas_evaluate', { canvasId, mode: 'llm' }, abort.signal).catch(() => {});
  await until(() => fakeRuns(log).length > 0, 60_000);
  const [run] = fakeRuns(log);
  const pids = [run.pid, ...run.children];
  const before = pids.length === 2 && pids.every(alive);
  if (how === 'cancelling the call') abort.abort(); else process.kill(transport.pid!, 'SIGTERM');
  check(`${how} stops the program and its child`, before && await until(() => !pids.some(alive), 10_000));
  await call;
  await c.close().catch(() => {});
}
const left = () => readdirSync(temp).filter((f) => f.startsWith('framesmith-cli-'));
check('no screenshots are left behind, however it ended', left().length === 0, left().join());

pictures.closeAllConnections();
pictures.close();
console.log(allPass ? '\nAll ai_provider checks passed.' : '\nSOME TESTS FAILED');
process.exit(allPass ? 0 : 1);
