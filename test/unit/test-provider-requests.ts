// Phase 34 slice A (FR-A2): the requests the Anthropic and OpenAI providers send
// are pinned byte for byte against test/fixtures/provider-requests.json, which
// was captured from the six separate adapters before they became one layer.
// Both SDKs talk to a local server, so no key and no network are needed.
//
// Usage: npx tsx test/unit/test-provider-requests.ts
// After changing a prompt, model or limit on purpose: add --write, and read the
// fixture's diff before committing it.

import '../env.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { judgeCanvas, judgeFlow } from '../../src/llm-judge.js';
import { complete } from '../../src/providers.js';
import { reviseCanvas } from '../../src/reviser.js';
import { onePicture } from '../one-picture.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

interface Captured { method: string; path: string; auth: string; body: string; result: unknown }

const FIXTURE = resolve('test/fixtures/provider-requests.json');
const ANSWER = '{"rubric":{},"summary":"ok","suggestions":[],"screenNotes":[]}';

let last: Omit<Captured, 'result'> | null = null;
// When set, replaces the normal reply: a JSON value to send, or 'hang'.
let override: unknown;
let onHang: (closed: Promise<void>) => void = () => {};
const server = createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    last = { method: req.method!, path: req.url!, auth: String(req.headers['x-api-key'] ?? req.headers.authorization), body };
    if (override === 'hang') { onHang(new Promise((done) => res.on('close', done))); return; }
    const anthropic = req.url!.includes('/messages');
    // Two text blocks around another kind: only the text is joined.
    const half = ANSWER.length / 2;
    const reply = anthropic
      ? { content: [{ type: 'text', text: ANSWER.slice(0, half) }, { type: 'thinking', thinking: 'x' }, { type: 'text', text: ANSWER.slice(half) }] }
      : { choices: [{ message: { content: ANSWER } }] };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(override ?? reply));
  });
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
for (const k of ['ANTHROPIC_AUTH_TOKEN', 'FRAMESMITH_LLM_PROVIDER', 'FRAMESMITH_LLM_ANTHROPIC_MODEL', 'FRAMESMITH_LLM_OPENAI_MODEL', 'FRAMESMITH_CRITIQUE_FLOOR']) delete process.env[k];
Object.assign(process.env, { ANTHROPIC_API_KEY: 'key-a', OPENAI_API_KEY: 'key-o', ANTHROPIC_BASE_URL: base, OPENAI_BASE_URL: `${base}/v1` });

const axis = { axis: 'variety' as const, score: 2, rationale: 'the default centred hero' };
const calls: Record<string, (p: 'anthropic' | 'openai') => Promise<unknown>> = {
  judge: (provider) => judgeCanvas(onePicture('UE5H'), { provider }),
  flow: (provider) => judgeFlow([{ name: 'Overview', png: 'QQ==' }, { name: '', png: 'Qg==' }, { name: 'Settings', png: 'Qw==' }], { provider }),
  'revise with suggestions': (provider) => reviseCanvas({ page: onePicture('UE5H'), sceneGraph: '{"id":"document"}', failingAxes: [axis, { ...axis, axis: 'hierarchy' }], suggestions: ['one', 'two'] }, { provider }),
  'revise without suggestions': (provider) => reviseCanvas({ page: onePicture('UE5H'), sceneGraph: '{"id":"document"}', failingAxes: [axis], suggestions: [] }, { provider }),
};

const got: Record<string, Captured> = {};
for (const [models, a, o] of [['default model'], ['overridden model', 'model-a', 'model-o'], ['empty model', '', '']]) {
  if (a !== undefined) Object.assign(process.env, { FRAMESMITH_LLM_ANTHROPIC_MODEL: a, FRAMESMITH_LLM_OPENAI_MODEL: o });
  for (const provider of ['anthropic', 'openai'] as const) {
    for (const [name, call] of Object.entries(calls)) {
      last = null;
      const result = await call(provider);
      got[`${provider} / ${name} / ${models}`] = { ...last!, result };
    }
  }
}

// An answer with no text is an empty string, not "undefined" or a crash.
const ask = (provider: 'anthropic' | 'openai', signal?: AbortSignal) => complete({ system: 's', user: 'u', images: [], maxTokens: 1, json: false, signal }, provider);
for (const [provider, reply] of [['openai', { choices: [] }], ['openai', { choices: [{ message: { content: null } }] }], ['anthropic', { content: [] }]] as const) {
  override = reply;
  check(`${provider}: ${JSON.stringify(reply)} reads as no text`, (await ask(provider)).text === '');
}

// FR-A3: a cancel closes the connection, for each SDK.
override = 'hang';
for (const provider of ['anthropic', 'openai'] as const) {
  const abort = new AbortController();
  const hung = new Promise<{ closed: Promise<void> }>((done) => { onHang = (closed) => done({ closed }); });
  const call = ask(provider, abort.signal).then(() => 'resolved', () => 'rejected');
  const { closed } = await hung;
  abort.abort();
  const gone = await Promise.race([closed.then(() => true), new Promise((done) => setTimeout(done, 5000, false))]);
  if (!gone) server.closeAllConnections();
  check(`${provider}: cancelling closes the connection and rejects`, gone === true && (await call) === 'rejected');
}
server.close();

if (process.argv.includes('--write')) {
  writeFileSync(FIXTURE, `${JSON.stringify(got, null, 2)}\n`);
  console.log(`Wrote ${Object.keys(got).length} requests to ${FIXTURE}`);
  process.exit(0);
}

const want = JSON.parse(readFileSync(FIXTURE, 'utf-8')) as Record<string, Captured>;
check('the fixture holds every case', Object.keys(want).length === 24 && Object.keys(want).join() === Object.keys(got).join(), `${Object.keys(want).length}`);
for (const [name, w] of Object.entries(want)) {
  const g = got[name];
  for (const field of ['method', 'path', 'auth', 'body'] as const) {
    check(`${name}: same ${field}`, w[field].length > 0 && g?.[field] === w[field], g?.[field] === w[field] ? undefined : `got ${g?.[field]?.slice(0, 200)}`);
  }
  check(`${name}: same result`, JSON.stringify(g?.result) === JSON.stringify(w.result));
}

console.log(allPass ? '\nAll provider-request checks passed.' : '\nSOME TESTS FAILED');
process.exit(allPass ? 0 : 1);
