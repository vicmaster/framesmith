// Phase 34 slice B — which provider a call uses, and when the user is asked
// (FR-B6 to B8). Every combination of the call, the environment, the saved
// choice, the keys and the installed programs is compared with the rules written
// out a second time below; then what the messages say, the saved file, and a
// choice that changes during a revise loop.
//
// Usage: npx tsx test/unit/test-providers.ts

import '../env.js';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runReviseLoop } from '../../src/critique.js';
import { judgeCanvas, type LLMJudgeResult } from '../../src/llm-judge.js';
import { complete, decidedByEnv, ignoredSetting, LLMJudgeUnavailableError, makeImage, PROVIDER_NAMES, providers, providersFor, providerStatus, refusal, resolveProvider, saveChoices, type Job, type Provider } from '../../src/providers.js';
import { createCanvas, getCanvas } from '../../src/scene-graph.js';
import { fakeRuns, installFake, nodeOnlyPath } from '../fake-cli.js';
import { onePicture } from '../one-picture.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra && !cond ? ` — ${extra}` : ''}`);
}

const box = mkdtempSync(join(tmpdir(), 'framesmith-providers-'));
process.on('exit', () => rmSync(box, { recursive: true, force: true }));
const home = join(box, 'home');
process.env.FRAMESMITH_HOME = home;
const file = join(home, 'providers.json');
const log = join(box, 'runs.jsonl');
process.env.FAKE_CLI_LOG = log;
const node = nodeOnlyPath(join(box, 'node'));
const paths = { neither: node, codex: join(box, 'only-codex'), both: join(box, 'both') };
installFake(paths.codex, 'codex');
for (const name of ['codex', 'claude']) installFake(paths.both, name);
const critic = installFake(join(box, 'tools'), 'critic');

interface State {
  job?: Job;
  call?: Provider;
  named?: string;
  command?: string;
  saved?: string;
  anthropic?: string;
  openai?: string;
  installed: keyof typeof paths;
  /** Set the other job up, with a command of its own. */
  other?: boolean;
}
let savedNow: string | undefined;
function enter(state: State) {
  const mine = state.job === 'images' ? 'IMAGE' : 'LLM';
  const other = state.job === 'images' ? 'LLM' : 'IMAGE';
  // The other job is set up differently each time it matters, so a leak shows.
  const env = {
    [`FRAMESMITH_${mine}_PROVIDER`]: state.named, [`FRAMESMITH_${mine}_COMMAND`]: state.command,
    [`FRAMESMITH_${other}_PROVIDER`]: state.other ? 'command' : undefined, [`FRAMESMITH_${other}_COMMAND`]: state.other ? critic : undefined,
    ANTHROPIC_API_KEY: state.anthropic, OPENAI_API_KEY: state.openai,
  };
  for (const [name, value] of Object.entries(env)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  process.env.PATH = paths[state.installed] === node ? node : `${paths[state.installed]}:${node}`;
  if (state.saved === savedNow && savedNow !== undefined) return;
  rmSync(home, { recursive: true, force: true });
  if (state.saved !== undefined) { mkdirSync(home); writeFileSync(file, state.saved); }
  savedNow = state.saved;
}
const outcome = (job: Job, call?: Provider) => {
  try { return resolveProvider(job, call); } catch (err) { return err instanceof LLMJudgeUnavailableError ? null : `threw ${err}`; }
};

// ---- Every combination against the rules (FR-B8, C0) ----
const choice = (critique: unknown) => JSON.stringify({ critique });
const BROKEN = ['{"critique":', '[]', 'null', ''];
const VALUES = [null, 'none', ...PROVIDER_NAMES, 'gemini', { name: 'codex' }, ''] as const;

/** The rules again, as a list of steps: the first that applies decides. */
function expected(job: Job, { call, named, command, anthropic, openai, installed }: State, saved: unknown, broken: boolean): Provider | null {
  const isProgram = (p: Provider) => p === 'codex' || p === 'claude-code' || p === 'command';
  const able: Provider[] = job === 'images' ? ['openai', 'codex', 'command'] : [...PROVIDER_NAMES];
  const runs: Record<Provider, boolean> = {
    anthropic: !!anthropic, openai: !!openai,
    codex: installed !== 'neither', 'claude-code': installed === 'both', command: command === critic,
  };
  const picked = able.find((p) => p === saved);
  const unusable = broken || (saved !== undefined && saved !== null && saved !== 'none' && !picked);
  const byName = able.find((p) => p === named);
  const asksFirst = (p: Provider) => job === 'images' || isProgram(p);

  if (call && !asksFirst(call)) return call;
  if (call) return able.includes(call) && (byName === call || picked === call || (call === 'command' && !!command?.trim())) && runs[call] ? call : null;
  if (job === 'images' && named?.trim() && !byName) return null;
  if (byName) return !asksFirst(byName) || runs[byName] ? byName : null;
  if (command?.trim()) return runs.command ? 'command' : null;
  if (unusable || saved === 'none') return null;
  if (picked) return runs[picked] ? picked : null;
  if (job === 'images') return null;
  return anthropic ? 'anthropic' : openai ? 'openai' : null;
}
for (const job of ['critique', 'images'] as const) {
  const wrong: string[] = [];
  const seen: Record<string, number> = {};
  let total = 0;
  const otherJob = job === 'images' ? 'critique' : 'images';
  // The other job's saved choice sits in the same file and must not matter.
  const files = [
    { text: undefined, saved: undefined, broken: false }, { text: '{}', saved: undefined, broken: false },
    ...VALUES.map((saved) => ({ text: JSON.stringify({ [otherJob]: 'command', [job]: saved }), saved, broken: false })),
    { text: JSON.stringify({ [otherJob]: 'codex' }), saved: undefined, broken: false },
    ...BROKEN.map((text) => ({ text, saved: undefined, broken: true })),
  ];
  for (const { text, saved, broken } of files)
    for (const call of [undefined, ...PROVIDER_NAMES])
      for (const named of [undefined, '', 'claude', 'Codex', 'toString', ...PROVIDER_NAMES])
        for (const command of [undefined, '', ' ', critic, './broken'])
          for (const [anthropic, openai] of [[undefined, undefined], ['', 'k'], ['k', undefined], ['k', 'k']])
            for (const installed of ['neither', 'codex', 'both'] as const)
              for (const other of [false, true]) {
                const state = { job, call, named, command, saved: text, anthropic, openai, installed, other };
                enter(state);
                const want = expected(job, state, saved, broken);
                const got = outcome(job, call);
                total++;
                seen[String(got)] = (seen[String(got)] ?? 0) + 1;
                if (got !== want) wrong.push(`${JSON.stringify(state)}: ${got}, not ${want}`);
                if (!call) {
                  const status = providerStatus(job);
                  if ((status.problem ? null : status.active) !== want) wrong.push(`status ${JSON.stringify(state)}: ${JSON.stringify(status)}`);
                }
              }
  check(`${job}: ${total} combinations follow the rules`, wrong.length === 0, `${wrong.length} wrong, first: ${wrong[0]}`);
  check(`${job}: every outcome was reached, and no other`, Object.keys(seen).sort().join() === [...providersFor(job), 'null'].sort().join() && Object.values(seen).every((n) => n > 100), JSON.stringify(seen));
  check(`${job}: deciding never runs a program or writes a file`, fakeRuns(log).length === 0);
}

// ---- What the agent is told (FR-B6, B8) ----
const said = (call?: Provider, job: Job = 'critique') => {
  try { return `resolved ${resolveProvider(job, call)}`; } catch (err) { return (err as Error).message; }
};
{
  enter({ installed: 'both' });
  const ask = said();
  check('both installed: both are named', ask.includes('"codex" (Codex)') && ask.includes('"claude-code" (Claude Code)'), ask);
  check('it says what it costs and what is sent', /own plan/.test(ask) && /quota/.test(ask) && /screenshot/.test(ask));
  check('it suggests another AI than the designer', /other than the AI that made the design/.test(ask));
  check('it says to ask, then save, with "none" for a no', /ASK THE USER/.test(ask) && /ai_provider\(\{ critique: "codex" \}\)/.test(ask) && /"none"/.test(ask));
  check('nothing ran and nothing was saved', fakeRuns(log).length === 0 && !existsSync(file));

  enter({ installed: 'codex' });
  check('one installed: only that one is named', said().includes('"codex"') && !said().includes('claude-code'), said());
  enter({ installed: 'neither' });
  check('none installed: it says what can be set up', ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'Codex', 'Claude Code', 'FRAMESMITH_LLM_COMMAND'].every((part) => said().includes(part)) && !said().includes('ASK'), said());

  enter({ installed: 'both', saved: choice('none') });
  check('after a no, naming one in a call does not reopen the question', /turned the vision critique off/.test(said('codex')) && !said('codex').includes('ASK THE USER'), said('codex'));
  check('after a no, nothing is offered', /turned the vision critique off/.test(said()) && !said().includes('codex'), said());
  enter({ installed: 'both', anthropic: 'k' });
  check('with a key, nobody is asked', said() === 'resolved anthropic');
  // A call that names a program the user did not choose, while another works:
  // the way on is to leave the argument out, not to start choosing again.
  for (const [what, state, uses] of [
    ['a key', { anthropic: 'k' }, 'anthropic (ANTHROPIC_API_KEY is set)'],
    ['a saved key provider', { anthropic: 'k', openai: 'k', saved: choice('openai') }, 'openai (saved with ai_provider)'],
    ['another saved program', { saved: choice('claude-code') }, 'claude-code (saved with ai_provider)'],
    ['a setting', { named: 'openai' }, 'openai (FRAMESMITH_LLM_PROVIDER is "openai")'],
  ] as const) {
    enter({ installed: 'both', ...state });
    const told = said('codex');
    check(`codex named, not chosen, ${what} in use: says what is used`, told.startsWith('"codex" is not a provider the user has chosen.') && told.includes(`The critique uses ${uses}`) && told.includes('leave the provider argument out'), told);
    check(`codex named, not chosen, ${what} in use: says how to switch, asking first`, told.includes('ask them first') && told.includes('ai_provider({ critique: "codex" })') && !told.includes('has not chosen a provider'), told);
  }
  enter({ installed: 'neither', anthropic: 'k' });
  check('named but not installed: says so, offers no switch', said('codex').includes('codex was not found') && said('codex').includes('The critique uses anthropic') && !said('codex').includes('ai_provider({'), said('codex'));
  enter({ installed: 'both' });
  check('named with nothing set up: the whole question', said('codex').includes('is not a provider the user has chosen') && said('codex').includes('ASK THE USER'), said('codex'));

  enter({ installed: 'neither', saved: choice('codex'), anthropic: 'k' });
  check('a chosen program that is gone is reported, not replaced', said().includes('set to codex (saved with ai_provider)') && said().includes('not found on the PATH'), said());
  enter({ installed: 'both', saved: choice('gemini'), anthropic: 'k' });
  check('a name from a newer version says so', said().includes('"gemini"') && said().includes('Update framesmith') && said().includes(file), said());
  enter({ installed: 'both', saved: '{"critique":', anthropic: 'k' });
  check('an unreadable file is named', said().includes(file) && said().includes('cannot be read'), said());
  enter({ installed: 'both', command: './broken', anthropic: 'k' });
  check('a broken command is reported, not replaced', said().includes('absolute path'), said());

  enter({ installed: 'neither', named: 'Codex' });
  check('an ignored setting is part of the message', said().includes('FRAMESMITH_LLM_PROVIDER is "Codex"') && said().includes('ignored'), said());
  for (const [named, silent] of [['Codex', false], ['claude', false], ['', true], ['  ', true], ['codex', true], [undefined, true]] as const) {
    enter({ installed: 'both', named, anthropic: 'k' });
    check(`FRAMESMITH_LLM_PROVIDER ${JSON.stringify(named)}: ${silent ? 'nothing to say' : 'reported as ignored'}`, (ignoredSetting() === undefined) === silent && ('ignored' in providerStatus('critique')) !== silent);
  }
}

// ---- The same for images (FR-C0) ----
{
  const images = (value: unknown) => JSON.stringify({ images: value });
  enter({ job: 'images', installed: 'both', openai: 'k', anthropic: 'k' });
  const ask = said(undefined, 'images');
  check('images, a key set: it is offered, not used', ask.includes('"codex" (Codex) and "openai" (their OpenAI API key)') && ask.includes('ASK THE USER') && ask.includes('ai_provider({ images: "codex" })'), ask);
  check('images: those that cannot make any are not offered', !ask.includes('anthropic') && !ask.includes('claude'), ask);
  check('images: it says what they cost and what is sent', ask.includes('plan quota or API credit') && ask.includes('the prompt, not the design') && !ask.includes('screenshot'), ask);
  enter({ job: 'images', installed: 'neither', anthropic: 'k' });
  check('images, nothing can make them: what to set up', ['Codex', 'OPENAI_API_KEY', 'FRAMESMITH_IMAGE_COMMAND'].every((part) => said(undefined, 'images').includes(part)) && !said(undefined, 'images').includes('ANTHROPIC'), said(undefined, 'images'));
  enter({ job: 'images', installed: 'both', saved: choice('codex') });
  check('images: a choice for the critique is not one for images', said('codex', 'images').includes('"codex" is not a provider the user has chosen for images') && said('codex', 'images').includes('ASK THE USER'), said('codex', 'images'));
  enter({ job: 'images', installed: 'both', openai: 'k', saved: images('codex') });
  check('images: naming a key they did not choose', said('openai', 'images').includes('Images are made by codex (saved with ai_provider)') && said('openai', 'images').includes('ai_provider({ images: "openai" })'), said('openai', 'images'));
  enter({ job: 'images', installed: 'both', named: 'claude-code', saved: images('codex') });
  check('images: a setting that cannot make them stops, and says so', said(undefined, 'images').includes('FRAMESMITH_IMAGE_PROVIDER is "claude-code", which is not a provider that makes images (openai, codex, command)'), said(undefined, 'images'));
  enter({ job: 'images', installed: 'both', saved: images('claude-code') });
  check('images: a saved one that cannot make them', said(undefined, 'images').includes('"claude-code", which cannot make images. Ask the user') && !said(undefined, 'images').includes('Update'), said(undefined, 'images'));
  enter({ job: 'images', installed: 'both', saved: images('gemini') });
  check('images: a saved one from a newer version', said(undefined, 'images').includes('Update framesmith, or choose again'), said(undefined, 'images'));
  enter({ job: 'images', installed: 'both', saved: images('none') });
  check('images: after a no, nothing is offered', said(undefined, 'images').includes('turned image generation off') && said('codex', 'images').includes('turned image generation off'), said(undefined, 'images'));
  enter({ job: 'images', installed: 'neither', saved: images('codex'), openai: 'k' });
  check('images: a chosen one that is gone is reported, not replaced', said(undefined, 'images').startsWith('Images are set to codex (saved with ai_provider), but codex was not found'), said(undefined, 'images'));

  enter({ installed: 'both', saved: JSON.stringify({ critique: 'claude-code', images: 'codex' }) });
  check('critique on claude-code with images on codex', said() === 'resolved claude-code' && said(undefined, 'images') === 'resolved codex');
  check('who can make images', providersFor('images').join() === 'openai,codex,command' && refusal('images', 'claude-code') === 'it cannot make images' && refusal('images', 'anthropic') === 'it cannot make images' && refusal('images', 'codex') === undefined && refusal('images', 'openai') === 'OPENAI_API_KEY is not set');

  const original = providers.codex.draw;
  let drawn = 0;
  providers.codex.draw = async () => { drawn++; return { data: Buffer.from('x'), model: 'm' }; };
  const made = await makeImage({ prompt: 'p', width: 1, height: 1 });
  check('makeImage goes to the choice', drawn === 1 && made.provider === 'codex' && made.model === 'm');
  const gone = await makeImage({ prompt: 'p', width: 1, height: 1, signal: AbortSignal.abort(new Error('gone')) }).catch((err: Error) => err.message);
  check('makeImage: a cancelled call reaches nobody', gone === 'gone' && drawn === 1);
  const abort = new AbortController();
  providers.codex.draw = async () => { abort.abort(new Error('late')); return { data: Buffer.from('x'), model: 'm' }; };
  check('makeImage: a picture that arrives after the cancel is dropped', (await makeImage({ prompt: 'p', width: 1, height: 1, signal: abort.signal }).catch((err: Error) => err.message)) === 'late');
  providers.codex.draw = original;
}

// ---- What ai_provider reports (FR-B7) ----
{
  enter({ installed: 'both', openai: 'k', saved: choice('codex') });
  check('status: active, why, and the others', JSON.stringify(providerStatus('critique')) === JSON.stringify({ active: 'codex', why: 'saved with ai_provider', alsoAvailable: ['openai', 'claude-code'] }), JSON.stringify(providerStatus('critique')));
  enter({ installed: 'codex', openai: 'k' });
  check('status: a key', JSON.stringify(providerStatus('critique')) === JSON.stringify({ active: 'openai', why: 'OPENAI_API_KEY is set', alsoAvailable: ['codex'] }), JSON.stringify(providerStatus('critique')));
  enter({ installed: 'neither', saved: choice('codex') });
  const gone = providerStatus('critique');
  check('status: a chosen program that is gone', gone.active === 'codex' && !!gone.problem && gone.alsoAvailable.length === 0, JSON.stringify(gone));
  enter({ installed: 'codex', command: critic, saved: choice('codex') });
  check('status: the command is the choice while it is set', providerStatus('critique').active === 'command' && decidedByEnv('critique') === 'FRAMESMITH_LLM_COMMAND is set', JSON.stringify(providerStatus('critique')));
  enter({ installed: 'codex', named: 'codex', command: critic });
  check('status: the named one outranks the command', decidedByEnv('critique') === 'FRAMESMITH_LLM_PROVIDER is "codex"');
  enter({ installed: 'codex', saved: choice('codex') });
  check('a saved choice is not the environment\'s', decidedByEnv('critique') === undefined);
}

// ---- The saved file (FR-B7) ----
{
  const now = () => { savedNow = 'changed'; return readFileSync(file, 'utf-8'); };
  enter({ installed: 'both' });
  saveChoices({ critique: 'codex' });
  check('save: makes the folder and the file', now() === '{\n  "critique": "codex"\n}\n' && said() === 'resolved codex', now());
  saveChoices({ critique: 'claude-code' });
  check('save: another answer replaces it', said() === 'resolved claude-code');
  check('save: no temp file is left', readdirSync(home).join() === 'providers.json', readdirSync(home).join());
  writeFileSync(file, '{"critique":"claude-code","images":"codex"}');
  check('read: a change made by another server counts at once', said() === 'resolved claude-code');
  saveChoices({ critique: 'none' });
  check('save: keys it does not know are kept', JSON.stringify(JSON.parse(now())) === '{"critique":"none","images":"codex"}', now());
  saveChoices({ critique: 'codex', images: null });
  check('save: both at once', JSON.stringify(JSON.parse(now())) === '{"critique":"codex"}', now());
  saveChoices({ images: 'codex' });
  check('save: one leaves the other', JSON.stringify(JSON.parse(now())) === '{"critique":"codex","images":"codex"}', now());
  saveChoices({ critique: null });
  check('clear: only the choice goes', JSON.stringify(JSON.parse(now())) === '{"images":"codex"}' && said().includes('ASK THE USER'), now());
  rmSync(file);
  mkdirSync(join(file, 'in-the-way'), { recursive: true });
  let failure = '';
  try { saveChoices({ critique: 'codex' }); } catch (err) { failure = (err as Error).message; }
  check('save: one that fails says so and leaves no temp file', !!failure && readdirSync(home).join() === 'providers.json', `${failure} ${readdirSync(home).join()}`);
  rmSync(file, { recursive: true });
  for (const broken of ['{"critique":', '[]', 'null']) {
    writeFileSync(file, broken);
    saveChoices({ critique: 'codex' });
    check(`save: replaces ${broken}`, JSON.stringify(JSON.parse(now())) === '{"critique":"codex"}' && said() === 'resolved codex');
  }
}

// ---- A choice that changes during a loop, with a key set (FR-B8) ----
for (const [what, change] of [['cleared', () => saveChoices({ critique: null })], ['changed', () => saveChoices({ critique: 'claude-code' })], ['turned off', () => saveChoices({ critique: 'none' })], ['kept', () => {}]] as const) {
  enter({ installed: 'both', anthropic: 'k' });
  saveChoices({ critique: 'codex' });
  savedNow = 'changed';
  const asked: string[] = [];
  const originals = PROVIDER_NAMES.map((name) => [name, providers[name].complete] as const);
  for (const name of PROVIDER_NAMES) {
    providers[name].complete = async ({ json }) => {
      asked.push(name);
      if (asked.length === 1) change();
      return { model: 'm', text: json ? JSON.stringify({ rubric: { variety: { score: asked.length === 1 ? 1 : 2, rationale: '' } } }) : '' };
    };
  }
  const canvas = createCanvas('loop');
  const judge = resolveProvider('critique');
  const result = await runReviseLoop({ maxIter: 2 }, {
    read: () => getCanvas(canvas.id),
    render: async () => onePicture('YWJj'),
    judge: (page) => judgeCanvas(page, { provider: judge }) as Promise<LLMJudgeResult>,
    revise: async () => (await complete({ system: '', user: '', images: [], maxTokens: 1, json: false }, judge)).text,
  });
  for (const [name, original] of originals) providers[name].complete = original;
  const error = String(result.iterations[0]?.error ?? '');
  if (what === 'kept') check('a choice that is kept: the loop goes on with it', asked.join() === 'codex,codex' && result.stoppedReason === 'no-ops', asked.join());
  else check(`a choice ${what} mid-loop: it stops, and nothing else is asked`, asked.join() === 'codex' && result.stoppedReason === 'reviser-error' && error.includes('not a provider the user has chosen'), `${asked.join()} ${error}`);
  check(`a choice ${what} mid-loop: the verdict names its judge`, getCanvas(canvas.id)?.metadata?.critique?.provider === 'codex');
}

process.exit(allPass ? 0 : 1);
