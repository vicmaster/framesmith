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
import { complete, decidedByEnv, ignoredSetting, LLMJudgeUnavailableError, PROVIDER_NAMES, providers, providerStatus, resolveProvider, saveChoice, type Provider } from '../../src/providers.js';
import { createCanvas, getCanvas } from '../../src/scene-graph.js';
import { fakeRuns, installFake, nodeOnlyPath } from '../fake-cli.js';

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
  call?: Provider;
  named?: string;
  command?: string;
  saved?: string;
  anthropic?: string;
  openai?: string;
  installed: keyof typeof paths;
}
let savedNow: string | undefined;
function enter(state: State) {
  const env = { FRAMESMITH_LLM_PROVIDER: state.named, FRAMESMITH_LLM_COMMAND: state.command, ANTHROPIC_API_KEY: state.anthropic, OPENAI_API_KEY: state.openai };
  for (const [name, value] of Object.entries(env)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  process.env.PATH = paths[state.installed] === node ? node : `${paths[state.installed]}:${node}`;
  if (state.saved === savedNow && savedNow !== undefined) return;
  rmSync(home, { recursive: true, force: true });
  if (state.saved !== undefined) { mkdirSync(home); writeFileSync(file, state.saved); }
  savedNow = state.saved;
}
const outcome = (call?: Provider) => {
  try { return resolveProvider(call); } catch (err) { return err instanceof LLMJudgeUnavailableError ? null : `threw ${err}`; }
};

// ---- Every combination against the rules (FR-B8) ----
const choice = (critique: unknown) => JSON.stringify({ critique });
const SAVED = [undefined, '{}', choice(null), choice('none'), ...PROVIDER_NAMES.map(choice), choice('gemini'), choice({ name: 'codex' }), choice(''), '{"critique":', '[]', 'null', ''];
const UNUSABLE = [choice('gemini'), choice({ name: 'codex' }), choice(''), '{"critique":', '[]', 'null', ''];

/** The rules again, as a list of steps: the first that applies decides. */
function expected({ call, named, command, saved, anthropic, openai, installed }: State): Provider | null {
  const isProgram = (p: Provider) => p === 'codex' || p === 'claude-code' || p === 'command';
  const runs: Record<Provider, boolean> = {
    anthropic: !!anthropic, openai: !!openai,
    codex: installed !== 'neither', 'claude-code': installed === 'both', command: command === critic,
  };
  const savedName = saved !== undefined && !UNUSABLE.includes(saved) ? (JSON.parse(saved).critique as Provider | 'none' | null | undefined) : undefined;
  if (call && !isProgram(call)) return call;
  if (call) return (named === call || savedName === call || (call === 'command' && !!command?.trim())) && runs[call] ? call : null;
  const byName = PROVIDER_NAMES.find((p) => p === named);
  if (byName) return !isProgram(byName) || runs[byName] ? byName : null;
  if (command?.trim()) return runs.command ? 'command' : null;
  if (saved !== undefined && UNUSABLE.includes(saved)) return null;
  if (savedName === 'none') return null;
  if (savedName) return runs[savedName] ? savedName : null;
  return anthropic ? 'anthropic' : openai ? 'openai' : null;
}
{
  const wrong: string[] = [];
  const seen: Record<string, number> = {};
  let total = 0;
  for (const saved of SAVED)
    for (const call of [undefined, ...PROVIDER_NAMES])
      for (const named of [undefined, '', 'claude', 'Codex', 'toString', ...PROVIDER_NAMES])
        for (const command of [undefined, '', ' ', critic, './broken'])
          for (const anthropic of [undefined, '', 'k'])
            for (const openai of [undefined, 'k'])
              for (const installed of ['neither', 'codex', 'both'] as const) {
                const state = { call, named, command, saved, anthropic, openai, installed };
                enter(state);
                const want = expected(state);
                const got = outcome(call);
                total++;
                seen[String(got)] = (seen[String(got)] ?? 0) + 1;
                if (got !== want) wrong.push(`${JSON.stringify(state)}: ${got}, not ${want}`);
                if (!call) {
                  const status = providerStatus();
                  if ((status.problem ? null : status.active) !== want) wrong.push(`status ${JSON.stringify(state)}: ${JSON.stringify(status)}`);
                }
              }
  check(`${total} combinations follow the rules`, wrong.length === 0, `${wrong.length} wrong, first: ${wrong[0]}`);
  check('every outcome was reached', [...PROVIDER_NAMES, 'null'].every((name) => seen[name] > 100), JSON.stringify(seen));
  check('deciding never runs a program or writes a file', fakeRuns(log).length === 0);
}

// ---- What the agent is told (FR-B6, B8) ----
const said = (call?: Provider) => {
  try { return `resolved ${resolveProvider(call)}`; } catch (err) { return (err as Error).message; }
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
    check(`FRAMESMITH_LLM_PROVIDER ${JSON.stringify(named)}: ${silent ? 'nothing to say' : 'reported as ignored'}`, (ignoredSetting() === undefined) === silent && ('ignored' in providerStatus()) !== silent);
  }
}

// ---- What ai_provider reports (FR-B7) ----
{
  enter({ installed: 'both', openai: 'k', saved: choice('codex') });
  check('status: active, why, and the others', JSON.stringify(providerStatus()) === JSON.stringify({ active: 'codex', why: 'saved with ai_provider', alsoAvailable: ['openai', 'claude-code'] }), JSON.stringify(providerStatus()));
  enter({ installed: 'codex', openai: 'k' });
  check('status: a key', JSON.stringify(providerStatus()) === JSON.stringify({ active: 'openai', why: 'OPENAI_API_KEY is set', alsoAvailable: ['codex'] }), JSON.stringify(providerStatus()));
  enter({ installed: 'neither', saved: choice('codex') });
  const gone = providerStatus();
  check('status: a chosen program that is gone', gone.active === 'codex' && !!gone.problem && gone.alsoAvailable.length === 0, JSON.stringify(gone));
  enter({ installed: 'codex', command: critic, saved: choice('codex') });
  check('status: the command is the choice while it is set', providerStatus().active === 'command' && decidedByEnv() === 'FRAMESMITH_LLM_COMMAND is set', JSON.stringify(providerStatus()));
  enter({ installed: 'codex', named: 'codex', command: critic });
  check('status: the named one outranks the command', decidedByEnv() === 'FRAMESMITH_LLM_PROVIDER is "codex"');
  enter({ installed: 'codex', saved: choice('codex') });
  check('a saved choice is not the environment\'s', decidedByEnv() === undefined);
}

// ---- The saved file (FR-B7) ----
{
  const now = () => { savedNow = 'changed'; return readFileSync(file, 'utf-8'); };
  enter({ installed: 'both' });
  saveChoice('codex');
  check('save: makes the folder and the file', now() === '{\n  "critique": "codex"\n}\n' && said() === 'resolved codex', now());
  saveChoice('claude-code');
  check('save: another answer replaces it', said() === 'resolved claude-code');
  check('save: no temp file is left', readdirSync(home).join() === 'providers.json', readdirSync(home).join());
  writeFileSync(file, '{"critique":"claude-code","images":"codex"}');
  check('read: a change made by another server counts at once', said() === 'resolved claude-code');
  saveChoice('none');
  check('save: keys it does not know are kept', JSON.stringify(JSON.parse(now())) === '{"critique":"none","images":"codex"}', now());
  saveChoice(null);
  check('clear: only the choice goes', JSON.stringify(JSON.parse(now())) === '{"images":"codex"}' && said().includes('ASK THE USER'), now());
  rmSync(file);
  mkdirSync(join(file, 'in-the-way'), { recursive: true });
  let failure = '';
  try { saveChoice('codex'); } catch (err) { failure = (err as Error).message; }
  check('save: one that fails says so and leaves no temp file', !!failure && readdirSync(home).join() === 'providers.json', `${failure} ${readdirSync(home).join()}`);
  rmSync(file, { recursive: true });
  for (const broken of ['{"critique":', '[]', 'null']) {
    writeFileSync(file, broken);
    saveChoice('codex');
    check(`save: replaces ${broken}`, JSON.stringify(JSON.parse(now())) === '{"critique":"codex"}' && said() === 'resolved codex');
  }
}

// ---- A choice that changes during a loop, with a key set (FR-B8) ----
for (const [what, change] of [['cleared', () => saveChoice(null)], ['changed', () => saveChoice('claude-code')], ['turned off', () => saveChoice('none')], ['kept', () => {}]] as const) {
  enter({ installed: 'both', anthropic: 'k' });
  saveChoice('codex');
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
  const judge = resolveProvider();
  const result = await runReviseLoop({ maxIter: 2 }, {
    read: () => getCanvas(canvas.id),
    render: async () => 'YWJj',
    judge: (png) => judgeCanvas(png, { provider: judge }) as Promise<LLMJudgeResult>,
    revise: async () => (await complete({ system: '', user: '', images: [], maxTokens: 1, json: false }, judge)).text,
  });
  for (const [name, original] of originals) providers[name].complete = original;
  const error = String(result.iterations[0]?.error ?? '');
  if (what === 'kept') check('a choice that is kept: the loop goes on with it', asked.join() === 'codex,codex' && result.stoppedReason === 'no-ops', asked.join());
  else check(`a choice ${what} mid-loop: it stops, and nothing else is asked`, asked.join() === 'codex' && result.stoppedReason === 'reviser-error' && error.includes('not a provider the user has chosen'), `${asked.join()} ${error}`);
  check(`a choice ${what} mid-loop: the verdict names its judge`, getCanvas(canvas.id)?.metadata?.critique?.provider === 'codex');
}

process.exit(allPass ? 0 : 1);
