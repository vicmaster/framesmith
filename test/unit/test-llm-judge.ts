import '../env.js';
// Smoke for the Phase 13 rubric judge. Exercises parseRubric + withVerdict +
// provider-selection + the one `providers` table that the canvas judge, the flow
// judge and the reviser all go through, without hitting any real API. The MCP tool wiring in src/index.ts uses the same `judgeCanvas`
// entry, so this covers the orchestration there too.
//
// Usage: npx tsx test/unit/test-llm-judge.ts

import { judgeCanvas, judgeFlow, parseRubric, withVerdict, RUBRIC_AXES, type Rubric } from '../../src/llm-judge.js';
import { complete, resolveProvider, providers, PROVIDER_NAMES, type CompletionRequest } from '../../src/providers.js';
import { reviseCanvas } from '../../src/reviser.js';
import { onePicture } from '../one-picture.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const fullRubric = (scores: Partial<Record<string, number>>): Rubric => {
  const r = {} as Rubric;
  for (const a of RUBRIC_AXES) r[a] = { score: scores[a] ?? 4, rationale: `${a} note` };
  return r;
};

// ---- 1. parseRubric: well-formed rubric JSON --------------------------------
{
  const parsed = parseRubric(JSON.stringify({
    rubric: {
      hierarchy: { score: 4, rationale: 'clear focal order' },
      execution: { score: 4, rationale: 'tidy alignment' },
      specificity: { score: 4, rationale: 'feels purposeful' },
      restraint: { score: 4, rationale: 'flat, no glow' },
      variety: { score: 4, rationale: 'not a default hero' },
    },
    summary: 'Solid, considered layout.',
    suggestions: ['tighten the footer'],
  }));
  check('parse: all 5 axes present', RUBRIC_AXES.every((a) => parsed.rubric[a]?.score === 4));
  check('parse: derived score = round(mean/5*100)', parsed.score === 80, `got ${parsed.score}`);
  check('parse: summary', parsed.summary.startsWith('Solid'));
  check('parse: suggestions array', parsed.suggestions.length === 1);
}

// ---- 2. parseRubric: code-fenced output ------------------------------------
{
  const wrapped = '```json\n' + JSON.stringify({ rubric: { hierarchy: { score: 3, rationale: 'm' } }, summary: 'mid', suggestions: [] }) + '\n```';
  const parsed = parseRubric(wrapped);
  check('parse: strips ```json fences', parsed.summary === 'mid' && parsed.rubric.hierarchy.score === 3);
}

// ---- 3. parseRubric: clamping + missing-axis default -----------------------
{
  const parsed = parseRubric(JSON.stringify({ rubric: { hierarchy: { score: 99 }, execution: { score: 0 } }, summary: '', suggestions: [] }));
  check('parse: clamps axis >5 to 5', parsed.rubric.hierarchy.score === 5);
  check('parse: clamps axis <1 to 1', parsed.rubric.execution.score === 1);
  check('parse: missing axis defaults to 3', parsed.rubric.variety.score === 3 && parsed.rubric.variety.rationale === '');
}

// ---- 4. parseRubric: bad input throws -------------------------------------
{
  let threw = false;
  try { parseRubric('not json at all'); } catch { threw = true; }
  check('parse: malformed input throws', threw);
}

// ---- 5. withVerdict: floor → needsRevision + failingAxes -------------------
{
  const saw = { width: 1440, height: 900, pictures: 1 };
  const base = { rubric: fullRubric({ variety: 2, specificity: 2 }), score: 64, summary: '', suggestions: [], saw };
  const v3 = withVerdict({ provider: 'anthropic', model: 'm', ...base }, 3);
  check('verdict: needsRevision when an axis < floor', v3.needsRevision === true);
  check('verdict: failingAxes names the low axes', v3.failingAxes.map((f) => f.axis).sort().join(',') === 'specificity,variety');
  const v2 = withVerdict({ provider: 'anthropic', model: 'm', ...base }, 2);
  check('verdict: lower floor clears it', v2.needsRevision === false && v2.failingAxes.length === 0);
  const vDefault = withVerdict({ provider: 'anthropic', model: 'm', rubric: fullRubric({}), score: 80, summary: '', suggestions: [], saw });
  check('verdict: all-4 rubric passes default floor 3', vDefault.needsRevision === false);
}

// ---- 6. which API key is used: unchanged since before Phase 34 -------------
// The whole order, with programs and saved choices, is in test-providers.ts.
const pick = () => { try { return resolveProvider('critique'); } catch { return null; } };
{
  const saved = { f: process.env.FRAMESMITH_LLM_PROVIDER, a: process.env.ANTHROPIC_API_KEY, o: process.env.OPENAI_API_KEY };
  delete process.env.FRAMESMITH_LLM_PROVIDER; delete process.env.ANTHROPIC_API_KEY; delete process.env.OPENAI_API_KEY;
  check('keys: no keys → null', pick() === null);
  process.env.OPENAI_API_KEY = 'sk-test';
  check('keys: openai key only → openai', pick() === 'openai');
  process.env.ANTHROPIC_API_KEY = 'sk-test';
  check('keys: both keys → anthropic (priority)', pick() === 'anthropic');
  process.env.FRAMESMITH_LLM_PROVIDER = 'openai';
  check('keys: forced openai overrides priority', pick() === 'openai');
  for (const unknown of ['', 'gemini', 'toString', 'OpenAI']) {
    process.env.FRAMESMITH_LLM_PROVIDER = unknown;
    check(`keys: "${unknown}" is not a provider → the keys decide`, pick() === 'anthropic');
  }
  delete process.env.FRAMESMITH_LLM_PROVIDER;
  process.env.ANTHROPIC_API_KEY = '';
  check('keys: an empty key does not count', pick() === 'openai');
  process.env.OPENAI_API_KEY = '';
  check('keys: two empty keys → null', pick() === null);
  process.env.FRAMESMITH_LLM_PROVIDER = 'openai';
  check('keys: forced works without a key', pick() === 'openai');
  if (saved.f === undefined) delete process.env.FRAMESMITH_LLM_PROVIDER; else process.env.FRAMESMITH_LLM_PROVIDER = saved.f;
  if (saved.a === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = saved.a;
  if (saved.o === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = saved.o;
}

// ---- 7. one stub in the table drives all three features (FR-A1) ------------
for (const name of PROVIDER_NAMES) {
  const original = { ...providers[name] };
  const forced = process.env.FRAMESMITH_LLM_PROVIDER;
  process.env.FRAMESMITH_LLM_PROVIDER = name; // a program runs only when chosen
  providers[name].problem = () => undefined;
  const requests: CompletionRequest[] = [];
  let answer = '';
  providers[name].complete = async (req) => { requests.push(req); return { text: answer, model: 'stub-1' }; };
  const { signal } = new AbortController();
  try {
    answer = JSON.stringify({ rubric: fullRubric({ variety: 2 }), summary: 'stubbed', suggestions: [] });
    const result = await judgeCanvas(onePicture('PNGBASE64DATA'), { provider: name, floor: 3, signal });
    check(`${name}: judge result names the provider and model`, result.provider === name && result.model === 'stub-1' && result.score === 72);
    answer = JSON.stringify({ rubric: fullRubric({ variety: 3 }) });
    const floors = [2, 4].map(async (floor) => (await judgeCanvas(onePicture('PNG'), { provider: name, floor })).needsRevision);
    check(`${name}: the floor decides the verdict`, (await Promise.all(floors)).join() === 'false,true');
    requests.splice(1);
    check(`${name}: verdict derived from rubric`, result.needsRevision === true && result.failingAxes[0].axis === 'variety');

    answer = JSON.stringify({ rubric: {}, summary: 'flow', screenNotes: [{ screen: 'B', note: 'n' }] });
    const flow = await judgeFlow([{ name: 'A', png: 'a' }, { name: 'B', png: 'b' }], { provider: name, signal });
    check(`${name}: flow result names the provider and model`, flow.provider === name && flow.model === 'stub-1' && flow.screenNotes.length === 1);

    answer = '```\nU("x", { gap: 8 })\n```';
    const ops = await reviseCanvas({ page: onePicture('shot'), sceneGraph: '{}', failingAxes: [], suggestions: [] }, { provider: name, signal });
    check(`${name}: revise returns bare ops`, ops === 'U("x", { gap: 8 })', ops);

    check(`${name}: each feature made one call`, requests.length === 3);
    check(`${name}: images are forwarded`, JSON.stringify(requests.map((r) => r.images)) === '[[{"png":"PNGBASE64DATA"}],[{"name":"A","png":"a"},{"name":"B","png":"b"}],[{"png":"shot"}]]', JSON.stringify(requests.map((r) => r.images)));
    check(`${name}: judging asks for JSON, revising does not`, requests.map((r) => r.json).join() === 'true,true,false');
    check(`${name}: the signal is forwarded`, requests.every((r) => r.signal === signal));
  } finally {
    Object.assign(providers[name], original);
    if (forced === undefined) delete process.env.FRAMESMITH_LLM_PROVIDER; else process.env.FRAMESMITH_LLM_PROVIDER = forced;
  }
}

// ---- 7b. cancellation (FR-A3) ----------------------------------------------
{
  const original = providers.openai.complete;
  const base = { system: 's', user: 'u', images: [], maxTokens: 1, json: false };
  const run = async (signal: AbortSignal) => {
    try { await complete({ ...base, signal }, 'openai'); return 'resolved'; } catch (err) { return (err as Error).message; }
  };
  let called = 0;
  const abort = new AbortController();
  try {
    providers.openai.complete = async () => { called++; return { text: 't', model: 'm' }; };
    check('cancel: a live signal resolves', (await run(new AbortController().signal)) === 'resolved' && called === 1);
    check('cancel: an aborted signal never reaches the provider', (await run(AbortSignal.abort(new Error('gone')))) === 'gone' && called === 1);
    providers.openai.complete = async () => { abort.abort(new Error('mid-call')); return { text: 't', model: 'm' }; };
    check('cancel: an answer that arrives after the cancel is rejected', (await run(abort.signal)) === 'mid-call');
  } finally {
    providers.openai.complete = original;
  }
}

// ---- 8. judgeCanvas: no provider + no keys → typed error ------------------
{
  const saved = { f: process.env.FRAMESMITH_LLM_PROVIDER, a: process.env.ANTHROPIC_API_KEY, o: process.env.OPENAI_API_KEY };
  delete process.env.FRAMESMITH_LLM_PROVIDER; delete process.env.ANTHROPIC_API_KEY; delete process.env.OPENAI_API_KEY;
  let caught: unknown = null;
  try { await judgeCanvas(onePicture('PNG')); } catch (e) { caught = e; }
  check('unavailable: throws LLMJudgeUnavailableError', (caught as Error)?.name === 'LLMJudgeUnavailableError');
  if (saved.f) process.env.FRAMESMITH_LLM_PROVIDER = saved.f;
  if (saved.a) process.env.ANTHROPIC_API_KEY = saved.a;
  if (saved.o) process.env.OPENAI_API_KEY = saved.o;
}

process.exit(allPass ? 0 : 1);
