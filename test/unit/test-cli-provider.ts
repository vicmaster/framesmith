// Phase 34 slice B — critique through a program (FR-B1 to B5, B9, B10): what each
// one is started with and given, how its answer and its failures are read, and
// that nothing it started outlives it. Fakes only; the real CLIs are covered by
// test/manual/test-cli-live.ts.
//
// Usage: npx tsx test/unit/test-cli-provider.ts

import '../env.js';
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { judgeCanvas, judgeFlow } from '../../src/llm-judge.js';
import { complete, providers, type CompletionRequest, type Provider } from '../../src/providers.js';
import { reviseCanvas } from '../../src/reviser.js';
import { alive, clearRuns, fakeRuns, installFake, nodeOnlyPath, until } from '../fake-cli.js';
import { onePicture } from '../one-picture.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra && !cond ? ` — ${extra}` : ''}`);
}

const box = realpathSync(mkdtempSync(join(tmpdir(), 'framesmith-cli-test-')));
process.on('exit', () => rmSync(box, { recursive: true, force: true }));
const bin = nodeOnlyPath(join(box, 'bin'));
const repoBin = join(box, 'repo', 'node_modules', '.bin');
const temp = join(box, 'tmp');
const log = join(box, 'runs.jsonl');
for (const name of ['codex', 'claude']) { installFake(bin, name); installFake(repoBin, name); }
const custom = installFake(join(box, 'my tools'), 'critic');
mkdirSync(temp);

const CLEAN = { PATH: [repoBin, '.', 'relative/bin', '', `${repoBin}/`, bin].join(':'), TMPDIR: temp, FAKE_CLI_LOG: log, FRAMESMITH_LLM_COMMAND: custom };
const VARIABLES = ['PATH', 'TMPDIR', 'FAKE_CLI_LOG', 'FAKE_CLI_MODE', 'FAKE_CLI_ANSWER', 'FRAMESMITH_LLM_COMMAND', 'FRAMESMITH_LLM_PROVIDER',
  'FRAMESMITH_CLI_TIMEOUT_MS', 'FRAMESMITH_LLM_CODEX_MODEL', 'FRAMESMITH_LLM_CLAUDE_CODE_MODEL', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY'];
function setup(env: Record<string, string> = {}) {
  for (const name of VARIABLES) delete process.env[name];
  Object.assign(process.env, CLEAN, env);
  clearRuns(log);
}
const base: CompletionRequest = { system: 'SYSTEM', user: 'USER', images: [{ png: 'YWJj' }], maxTokens: 10, json: true };
const ask = (provider: Provider, req: Partial<CompletionRequest> = {}) => {
  process.env.FRAMESMITH_LLM_PROVIDER = provider;
  return complete({ ...base, ...req }, provider);
};
const failure = (call: Promise<unknown>) => call.then(() => 'it answered', (err: Error) => err.message);
const CLIS = ['codex', 'claude-code', 'command'] as const;
const label = { codex: 'Codex', 'claude-code': 'Claude Code', command: 'critic' };

// ---- What each one is started with and given (FR-B1, B2, B3) ----
{
  setup({ FAKE_CLI_ANSWER: 'the answer' });
  const answer = await ask('codex');
  const [run] = fakeRuns(log);
  const screens = run.cwd;
  check('codex: the answer comes from its file, the model from its header', answer.text === 'the answer' && answer.model === 'fake-codex-model' && answer.provider === 'codex', JSON.stringify(answer));
  check('codex: exact arguments', JSON.stringify(run.args) === JSON.stringify([
    'exec', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check', '-s', 'read-only',
    '--disable', 'shell_tool', '--disable', 'unified_exec', '--disable', 'apps', '--disable', 'plugins', '--disable', 'browser_use',
    '--disable', 'computer_use', '--disable', 'multi_agent', '--disable', 'image_generation', '-c', 'web_search="disabled"',
    '-i', join(screens, '1.png'), '-o', join(dirname(screens), 'answer.txt'), '-',
  ]), JSON.stringify(run.args));
  check('codex: the prompt is on stdin', run.input === 'SYSTEM\n\nUSER', run.input);

  setup({ FAKE_CLI_ANSWER: 'the answer', FRAMESMITH_LLM_CODEX_MODEL: 'picked' });
  await ask('codex');
  const { args } = fakeRuns(log)[0];
  check('codex: a model is passed only when set', args[args.indexOf('-m') + 1] === 'picked' && !run.args.includes('-m'));
}
{
  setup({ FAKE_CLI_ANSWER: 'the answer' });
  const answer = await ask('claude-code');
  const [run] = fakeRuns(log);
  check('claude-code: the answer comes from the result event, the model from init', answer.text === 'the answer' && answer.model === 'fake-claude-model', JSON.stringify(answer));
  check('claude-code: exact arguments', JSON.stringify(run.args) === JSON.stringify([
    '-p', '--safe-mode', '--strict-mcp-config', '--tools', '', '--no-session-persistence', '--system-prompt', 'SYSTEM',
    '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
  ]), JSON.stringify(run.args));
  const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'YWJj' } };
  check('claude-code: one message on stdin, the image before the prompt',
    run.input === `${JSON.stringify({ type: 'user', message: { role: 'user', content: [image, { type: 'text', text: 'USER' }] } })}\n`, run.input);

  setup({ FAKE_CLI_ANSWER: 'the answer', FRAMESMITH_LLM_CLAUDE_CODE_MODEL: 'picked' });
  await ask('claude-code');
  const { args } = fakeRuns(log)[0];
  check('claude-code: a model is passed only when set', args[args.indexOf('--model') + 1] === 'picked' && !run.args.includes('--model'));
}
{
  setup({ FAKE_CLI_ANSWER: 'the answer' });
  const answer = await ask('command');
  const [run] = fakeRuns(log);
  check('command: the answer is what it prints, the model its file name', answer.text === 'the answer' && answer.model === 'critic', JSON.stringify(answer));
  const { system, user, images, ...rest } = JSON.parse(run.input);
  check('command: the request is JSON on stdin', system === 'SYSTEM' && user === 'USER' && !Object.keys(rest).length, run.input);
  check('command: a lone image has a path and no name', images.length === 1 && images[0].name === null && images[0].path.endsWith('/screens/1.png') && images[0].path.startsWith('/'), JSON.stringify(images));
  check('command: no arguments of ours', run.args.length === 0);

  setup({ FAKE_CLI_ANSWER: 'x', FRAMESMITH_LLM_COMMAND: JSON.stringify([custom, '--flag', 'two words; $HOME']) });
  await ask('command');
  check('command: array arguments arrive as they are', JSON.stringify(fakeRuns(log)[0].args) === JSON.stringify(['--flag', 'two words; $HOME']));

  setup({ FAKE_CLI_ANSWER: 'x', FRAMESMITH_LLM_COMMAND: ' codex ' });
  process.env.FAKE_CLI_MODE = 'error';
  await failure(ask('command'));
  check('command: a bare name is found on PATH, outside node_modules/.bin', realpathSync(fakeRuns(log)[0].self) === join(bin, 'codex'));
}
for (const provider of CLIS) {
  setup({ FAKE_CLI_ANSWER: 'x', ANTHROPIC_API_KEY: 'secret', OPENAI_API_KEY: 'secret' });
  await ask(provider, { images: [{ png: 'YWJj' }, { png: 'ZGVm' }] });
  const [run] = fakeRuns(log);
  const expected = provider === 'claude-code' ? [] : [{ file: '1.png', base64: 'YWJj' }, { file: '2.png', base64: 'ZGVm' }];
  check(`${provider}: its folder is new and holds only the screenshots`, run.cwd.startsWith(join(temp, 'framesmith-cli-')) && JSON.stringify(run.files) === JSON.stringify(expected), JSON.stringify(run));
  check(`${provider}: the folder is gone afterwards`, readdirSync(temp).length === 0, readdirSync(temp).join());
  // FR-B4: a built-in CLI must not bill the keys; the user's own script may need them.
  check(`${provider}: ${provider === 'command' ? 'keeps' : 'never sees'} the API keys`, run.keys.length === (provider === 'command' ? 2 : 0), run.keys.join());
  check(`${provider}: our own environment keeps the keys`, process.env.ANTHROPIC_API_KEY === 'secret' && process.env.OPENAI_API_KEY === 'secret');
  if (provider !== 'command') check(`${provider}: neither it nor what it starts comes from the repo's own programs`, run.path === bin && dirname(realpathSync(run.self)) === bin, `${run.self} ${run.path}`);
}

// ---- What counts as the command (FR-B2) ----
const plain = join(box, 'not-executable');
writeFileSync(plain, '');
for (const [value, problem] of [
  ['', 'is not set'], ['  ', 'is not set'],
  ['["a",', 'not a JSON array of strings'], ['[]', 'not a JSON array of strings'], ['["a", 1]', 'not a JSON array of strings'],
  ['./critic', 'absolute path'], ['~/critic', 'absolute path'], ['tools/critic', 'absolute path'], ['["../critic"]', 'absolute path'],
  ['[""]', 'not an executable'], ['nowhere', 'not an executable'], [plain, 'not an executable'], [box, 'not an executable'], [`${custom} --flag`, 'not an executable'],
] as const) {
  setup({ FRAMESMITH_LLM_COMMAND: value });
  const said = providers.command.problem('critique') ?? 'no problem';
  check(`command ${JSON.stringify(value.replace(box, ''))}: ${problem}`, said.includes(problem), said);
}
setup();
check('command: a path with spaces is one executable', providers.command.problem('critique') === undefined, providers.command.problem('critique'));

// ---- Finding the built-in ones (FR-B3) ----
const linked = join(box, 'linked');
symlinkSync(repoBin, linked);
installFake(join(box, 'shouting', 'NODE_MODULES', '.BIN'), 'codex');
// A folder that is only near the name is an ordinary one.
const near = ['node_modules/bin', 'my_node_modules/.bin', 'node_modules/.bin/tools', '.bin'].map((name) => join(box, 'near', name));
for (const dir of near) installFake(dir, 'codex');
const linkedFile = join(box, 'linked-file');
mkdirSync(linkedFile);
symlinkSync(join(repoBin, 'codex'), join(linkedFile, 'codex')); // how npm installs a global one
for (const [what, PATH, found] of [
  ['on PATH', bin, true], ['only in node_modules/.bin', repoBin, false], ['only in node_modules/.bin/', `${repoBin}/`, false],
  ['only in node_modules/./.bin', join(box, 'repo', 'node_modules') + '/./.bin', false], ['in a link to node_modules/.bin', linked, false], ['in NODE_MODULES/.BIN', join(box, 'shouting', 'NODE_MODULES', '.BIN'), false],
  ...near.map((dir) => [`in ${dir.slice(box.length + 6)}`, dir, true] as const), ['as a linked file in an ordinary folder', linkedFile, true],
  ['nowhere', join(box, 'empty'), false], ['with an empty PATH', '', false],
] as const) {
  setup({ PATH });
  check(`codex ${what}: ${found ? 'found' : 'not found'}`, (providers.codex.problem('critique') === undefined) === found, providers.codex.problem('critique'));
}
{
  const dir = join(box, 'odd');
  mkdirSync(join(dir, 'codex'), { recursive: true });
  writeFileSync(join(dir, 'claude'), '');
  setup({ PATH: dir });
  check('a folder named codex is not codex', !!providers.codex.problem('critique'));
  check('a file that cannot run is not claude', !!providers['claude-code'].problem('critique'));
  const home = process.cwd();
  process.chdir(bin);
  setup({ PATH: '.::' });
  check('a relative PATH folder is not searched', !!providers.codex.problem('critique'));
  process.chdir(home);
}

// ---- The three features, and flow names (FR-B1, B2, B9) ----
const NAMES = ['Gallery', 'Café "detail"', 'Settings'];
const screens = NAMES.map((name, i) => ({ name, png: Buffer.from(String(i)).toString('base64') }));
for (const provider of CLIS) {
  setup({ FAKE_CLI_ANSWER: JSON.stringify({ rubric: { variety: { score: 2, rationale: 'same' } }, summary: 's', suggestions: [] }) });
  process.env.FRAMESMITH_LLM_PROVIDER = provider;
  const judged = await judgeCanvas(onePicture('YWJj'), { floor: 3 });
  check(`${provider}: judges a canvas`, judged.provider === provider && judged.failingAxes[0]?.axis === 'variety', JSON.stringify(judged));

  setup({ FAKE_CLI_ANSWER: JSON.stringify({ rubric: {}, summary: 's', screenNotes: NAMES.map((screen) => ({ screen, note: 'n' })) }) });
  process.env.FRAMESMITH_LLM_PROVIDER = provider;
  const flow = await judgeFlow(screens);
  check(`${provider}: judges a flow, every note kept`, flow.screenNotes.map((n) => n.screen).join() === NAMES.join(), JSON.stringify(flow));
  const [run] = fakeRuns(log);
  const list = `The attached images are these screens, in order:\n${NAMES.map((name, i) => `${i + 1}. ${name}`).join('\n')}\n\nEvaluate this flow`;
  if (provider === 'claude-code') {
    const { content } = JSON.parse(run.input).message as { content: { type: string; text?: string; source?: { data: string } }[] };
    const shown = content.slice(0, -1).map((part) => part.text ?? part.source?.data);
    check('claude-code: each name is right before its image', JSON.stringify(shown) === JSON.stringify(screens.flatMap((s) => [`Screen: ${s.name}`, s.png])), JSON.stringify(shown));
  } else {
    const prompt = provider === 'codex' ? run.input : JSON.parse(run.input).user as string;
    check(`${provider}: the prompt lists the bare names`, prompt.includes(list) && !prompt.includes('Screen: '), prompt);
    check(`${provider}: the files are in the same order`, JSON.stringify(run.files.map((f) => f.base64)) === JSON.stringify(screens.map((s) => s.png)));
  }
  if (provider === 'command') check('command: each image carries its name', JSON.parse(run.input).images.map((i: { name: string }) => i.name).join() === NAMES.join());

  setup({ FAKE_CLI_ANSWER: '```\nU("x", { gap: 8 })\n```' });
  process.env.FRAMESMITH_LLM_PROVIDER = provider;
  const ops = await reviseCanvas({ page: onePicture('YWJj'), sceneGraph: '{"id":"é"}', failingAxes: [], suggestions: [] });
  check(`${provider}: revises`, ops === 'U("x", { gap: 8 })' && fakeRuns(log)[0].input.includes('é'), ops);
}

// ---- Failures name the program and its reason (FR-B10) ----
for (const provider of CLIS) {
  const said = async (mode: string, answer = '', env = {}) => {
    setup({ FAKE_CLI_MODE: mode, FAKE_CLI_ANSWER: answer, ...env });
    return failure(ask(provider));
  };
  const loggedOut = await said('error', 'Not logged in · Please run /login');
  check(`${provider}: logged out`, loggedOut === `${label[provider]} failed: ${provider === 'codex' ? 'ERROR: ' : ''}Not logged in · Please run /login`, loggedOut);
  const long = await said('error', 'q'.repeat(1000));
  check(`${provider}: a long reason is cut at 300`, long.length === `${label[provider]} failed: `.length + 300, String(long.length));
  const empty = await said('answer', ' \n');
  check(`${provider}: an empty answer`, empty === `${label[provider]} returned no answer.`, empty);
  const crashed = await said('crash');
  check(`${provider}: killed from outside`, crashed === `${label[provider]} failed: stopped by SIGTERM`, crashed);
  const deaf = await said('deaf', '', {});
  check(`${provider}: exits without reading`, deaf === `${label[provider]} failed: exit code 3`, deaf);
  check(`${provider}: no folder is left by any of them`, readdirSync(temp).length === 0);

  setup({ FAKE_CLI_ANSWER: 'I like it!' });
  process.env.FRAMESMITH_LLM_PROVIDER = provider;
  const prose = [await failure(judgeCanvas(onePicture('YWJj'))), await failure(judgeFlow(screens))];
  check(`${provider}: prose instead of JSON names the provider`, prose.every((m) => m.startsWith(`${provider}: LLM did not return valid JSON`)), prose.join(' | '));
}
{
  setup({ FAKE_CLI_MODE: 'deaf', FAKE_CLI_ANSWER: '' });
  const big = await failure(ask('command', { images: Array.from({ length: 4 }, () => ({ png: 'YWJj' })), user: 'x'.repeat(5_000_000) }));
  check('a program that exits before reading a big prompt is a plain failure', big === 'critic failed: exit code 3', big);

  const broken = join(box, 'broken');
  writeFileSync(broken, '#!/nowhere/at-all\n');
  chmodSync(broken, 0o755);
  setup({ FRAMESMITH_LLM_COMMAND: broken });
  const said = await failure(ask('command'));
  check('a program that cannot start says so', said.startsWith('broken could not be started: ') && readdirSync(temp).length === 0, said);
}

{
  const raw = async (provider: Provider, answer: { stdout?: string; stderr?: string; file?: string; code?: number }) => {
    setup({ FAKE_CLI_MODE: 'raw', FAKE_CLI_ANSWER: JSON.stringify(answer) });
    return ask(provider).then(({ text, model }) => `${text} by ${model}`, (err: Error) => err.message);
  };
  const result = (event: object, code = 0) => raw('claude-code', { stdout: `${JSON.stringify({ type: 'result', ...event })}\n`, code });
  for (const [what, got, want] of [
    ['a reason on two lines is kept whole', await result({ is_error: true, result: 'Usage limit reached.\n\nResets at 3pm' }, 1), 'Claude Code failed: Usage limit reached. Resets at 3pm'],
    ['its list of errors', await result({ is_error: true, subtype: 'error_during_execution', errors: ['one', 'two'] }, 1), 'Claude Code failed: one two'],
    ['only a subtype', await result({ is_error: true, subtype: 'error_max_turns' }), 'Claude Code failed: error_max_turns'],
    ['a reason that is not text', await result({ is_error: true, result: 42, errors: 'oops' }, 1), 'Claude Code failed: exit code 1'],
    ['an answer that is not text', await result({ result: { a: 1 } }), 'Claude Code returned no answer.'],
    ['a good result but a bad exit', await result({ result: 'fine' }, 2), 'Claude Code failed: exit code 2'],
    ['the last of two results counts', await raw('claude-code', { stdout: '{"type":"result","result":"first"}\nnull\n7\nnot json\n{"type":"result","result":"second"}\n' }), 'second by default'],
    ['the model is the one init names, not another event', await raw('claude-code', { stdout: '{"type":"system","subtype":"hook","model":"no"}\n{"type":"system","subtype":"init","model":"yes"}\n{"type":"result","result":"ok"}\n' }), 'ok by yes'],
    ['no result at all', await raw('claude-code', { stdout: '{"type":"assistant"}\n' }), 'Claude Code returned no answer.'],
  ]) check(`claude-code: ${what}`, got === want, got);
  for (const [what, got, want] of [
    ['a model named only in the echoed prompt is not its model', await raw('codex', { file: 'ok', stderr: 'OpenAI Codex\n--------\nuser\nmodel: from-the-prompt\n' }), 'ok by default'],
    ['no file', await raw('codex', { stderr: 'tokens used\n12\n' }), 'Codex returned no answer.'],
    ['a file but a bad exit', await raw('codex', { file: 'half', stderr: 'one\ntwo\n', code: 1 }), 'Codex failed: two'],
    ['a last line of spaces is skipped', await raw('codex', { stderr: 'one\r\n  two  \r\n   \n\t\n', code: 1 }), 'Codex failed: two'],
  ]) check(`codex: ${what}`, got === want, got);
}

// ---- Nothing outlives the call (FR-B5) ----
for (const provider of CLIS) {
  const stopped = async (mode: string, trigger: (abort: AbortController) => void, env: Record<string, string> = {}) => {
    setup({ FAKE_CLI_MODE: mode, FAKE_CLI_ANSWER: 'late', ...env });
    const abort = new AbortController();
    const started = Date.now();
    const call = failure(ask(provider, { signal: abort.signal }));
    await until(() => fakeRuns(log).length > 0);
    const [run] = fakeRuns(log);
    const ran = alive(run.pid) || mode !== 'hang';
    trigger(abort);
    const message = await call;
    const pids = [run.pid, ...run.children];
    const gone = await until(() => !pids.some(alive), 3000);
    return { message, gone: gone && ran, children: run.children.length, ms: Date.now() - started, clean: readdirSync(temp).length === 0 };
  };

  const timedOut = await stopped('hang', () => {}, { FRAMESMITH_CLI_TIMEOUT_MS: '1500' });
  check(`${provider}: a timeout stops it and its child`, timedOut.gone && timedOut.children === 1 && timedOut.clean && timedOut.message === `${label[provider]} did not answer within 1.5 s and was stopped.`, JSON.stringify(timedOut));
  const cancelled = await stopped('hang', (abort) => abort.abort(new Error('cancelled by the user')));
  check(`${provider}: a cancel stops it and its child`, cancelled.gone && cancelled.children === 1 && cancelled.clean && cancelled.message === 'cancelled by the user' && cancelled.ms < 10_000, JSON.stringify(cancelled));
  const flooded = await stopped('flood', () => {});
  check(`${provider}: too much output stops it`, flooded.gone && flooded.clean && flooded.message === `${label[provider]} printed more than 10 MB and was stopped.`, JSON.stringify(flooded));
  const left = await stopped('leftover', () => {});
  check(`${provider}: a child left after answering is stopped, the answer kept`, left.gone && left.children === 1 && left.message === 'it answered' && left.ms < 10_000, JSON.stringify(left));
}
{
  setup({ FAKE_CLI_MODE: 'escaped', FAKE_CLI_ANSWER: 'x' });
  const started = Date.now();
  const message = await failure(ask('command'));
  check('a child that left the group cannot hold the answer back', message === 'it answered' && Date.now() - started < 10_000, message);
  for (const pid of fakeRuns(log)[0].children) process.kill(pid, 'SIGKILL');

  setup();
  const abort = new AbortController();
  abort.abort(new Error('already cancelled'));
  check('a call cancelled before it starts runs nothing', (await failure(providers.command.complete({ ...base, signal: abort.signal }))) === 'already cancelled' && fakeRuns(log).length === 0);

  for (const ignored of ['', '0', '-5', 'soon', 'NaN', 'Infinity', '9999999999']) {
    setup({ FAKE_CLI_ANSWER: 'x', FRAMESMITH_CLI_TIMEOUT_MS: ignored });
    check(`timeout "${ignored}" does not cut a run short`, (await failure(ask('command'))) === 'it answered');
  }
}
{
  // A model set by the user is recorded when the program does not name its own.
  for (const [provider, variable, answer] of [['claude-code', 'FRAMESMITH_LLM_CLAUDE_CODE_MODEL', { stdout: '{"type":"result","result":"ok"}\n' }], ['codex', 'FRAMESMITH_LLM_CODEX_MODEL', { file: 'ok' }]] as const) {
    setup({ FAKE_CLI_MODE: 'raw', FAKE_CLI_ANSWER: JSON.stringify(answer), [variable]: 'picked' });
    const { model } = await ask(provider);
    check(`${provider}: an unnamed model is the one that was set`, model === 'picked', model);
  }

  const real = globalThis.setTimeout;
  const delays: unknown[] = [];
  globalThis.setTimeout = ((fn: () => void, ms?: number) => { delays.push(ms); return real(fn, ms); }) as typeof setTimeout;
  setup({ FAKE_CLI_ANSWER: 'x' });
  await ask('command').finally(() => { globalThis.setTimeout = real; });
  check('the limit is 120 s unless set', delays.includes(120_000), delays.join());
}
{
  setup({ FAKE_CLI_ANSWER: 'x' });
  const file = join(box, 'one-call.mts');
  writeFileSync(file, `
    import { completeWithCommand } from ${JSON.stringify(resolve('src/cli-provider.ts'))};
    await completeWithCommand({ system: '', user: '', images: [], maxTokens: 1, json: false }, 'FRAMESMITH_LLM_COMMAND');
    process.stdout.write('answered');`);
  const host = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), file], { stdio: ['ignore', 'pipe', 'inherit'] });
  const ended = new Promise<number>((done) => host.on('close', () => done(Date.now())));
  const answeredAt = new Promise<number>((done) => host.stdout.once('data', () => done(Date.now())));
  const kept = Promise.race([Promise.all([answeredAt, ended]).then(([a, e]) => e - a), new Promise<number>((done) => setTimeout(done, 20_000, 20_000))]);
  const ms = await kept;
  check('a finished call leaves nothing that keeps framesmith running', ms < 10_000, `${ms} ms`);
  host.kill('SIGKILL');
}
for (const how of ['exit', 'SIGTERM'] as const) {
  setup({ FAKE_CLI_MODE: 'hang' });
  const script = `
    import { completeWithCommand } from ${JSON.stringify(resolve('src/cli-provider.ts'))};
    process.on('SIGTERM', () => process.exit(0));
    process.stdin.on('data', () => process.exit(0));
    completeWithCommand({ system: '', user: '', images: [], maxTokens: 1, json: false }, 'FRAMESMITH_LLM_COMMAND');`;
  const file = join(box, 'host.mts');
  writeFileSync(file, script);
  const host = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), file], { stdio: ['pipe', 'ignore', 'inherit'] });
  await until(() => fakeRuns(log).length > 0);
  const [run] = fakeRuns(log);
  const pids = [run.pid, ...run.children];
  const before = pids.every(alive);
  if (how === 'exit') host.stdin.write('x'); else host.kill('SIGTERM');
  check(`framesmith ending by ${how} stops the program and its child`, before && pids.length === 2 && await until(() => !pids.some(alive), 5000), JSON.stringify(run));
}

process.exit(allPass ? 0 : 1);
