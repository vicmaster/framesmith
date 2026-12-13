// Phase 34 — critique (slice B) and images (slice C) through a program on the
// user's machine: Codex, Claude Code, or a command of their own. This file finds
// the program, runs it alone in a temp folder, stops it, and reads its answer. Which provider is used,
// and whether the user agreed to it, is decided in `providers.ts`.

import { spawn } from 'node:child_process';
import { accessSync, constants, realpathSync, rmSync, statSync } from 'node:fs';
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, rmdir, unlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, delimiter, isAbsolute, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import type { Completion, CompletionRequest, ImageRequest, MadeImage } from './providers.js';

const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_TIMEOUT_MS = 2 ** 31 - 1; // a longer setTimeout fires at once
const MAX_OUTPUT_BYTES = 10_000_000;
const MAX_PICTURE_BYTES = 50_000_000;
const MAX_REASON = 300;
const WINDOWS = process.platform === 'win32';

// ---- Finding a program ----

/** The PATH folders a program may come from. `npx` puts the node_modules/.bin of
 * the current repo first, and a cloned repo must not decide which `codex` runs. */
function trustedPath(): string[] {
  return (process.env.PATH ?? '').split(delimiter).filter((dir) => isAbsolute(dir) && !isRepoBin(dir));
}

function isRepoBin(dir: string): boolean {
  let real: string;
  try { real = realpathSync(dir); } catch { return true; /* no such folder: nothing to find in it */ }
  return /[\\/]node_modules[\\/]\.bin$/i.test(real); // macOS ignores case
}

function isExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

export const findProgram = (name: string): string | undefined => trustedPath().map((dir) => join(dir, name)).find(isExecutable);

/** Why a built-in CLI cannot run here, or undefined when it can. */
export function programProblem(name: string): string | undefined {
  if (WINDOWS) return `framesmith cannot start ${name} on Windows`;
  return findProgram(name) ? undefined : `${name} was not found on the PATH of the framesmith server`;
}

type Command = { program: string; args: string[] };

/** The command in `variable`: one executable, or a JSON array of it and its arguments. */
function parseCommand(variable: string): Command | { problem: string } {
  const value = process.env[variable]?.trim();
  if (!value) return { problem: `${variable} is not set` };

  let parts: unknown = [value];
  if (value.startsWith('[')) {
    try { parts = JSON.parse(value); } catch { parts = undefined; }
  }
  if (!Array.isArray(parts) || !parts.length || !parts.every((part) => typeof part === 'string')) {
    return { problem: `${variable} starts with "[" but is not a JSON array of strings` };
  }

  const [name, ...args] = parts as string[];
  if (!isAbsolute(name) && /[\\/]/.test(name)) {
    return { problem: `${variable} needs an absolute path or a name on PATH, not "${name}"` };
  }
  const program = isAbsolute(name) ? name : name && findProgram(name);
  if (!program || !isExecutable(program)) return { problem: `${variable}: "${name}" is not an executable file` };

  return { program, args };
}

export function commandProblem(variable: string): string | undefined {
  const command = parseCommand(variable);
  return 'problem' in command ? command.problem : undefined;
}

// ---- Running it ----

function timeoutMs(): number {
  const ms = Number(process.env.FRAMESMITH_CLI_TIMEOUT_MS);
  return ms > 0 ? Math.min(ms, MAX_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
}

// Each program leads its own process group, so stopping it stops what it
// started. Both it and its folder outlive framesmith unless cleared on the way out.
const running = new Set<number>();
const folders = new Set<string>();
function stopGroup(pid: number): void {
  try { process.kill(WINDOWS ? pid : -pid, 'SIGKILL'); } catch { /* already gone */ }
}
process.on('exit', () => {
  running.forEach(stopGroup);
  for (const folder of folders) try { rmSync(folder, { recursive: true, force: true }); } catch { /* the OS temp cleaner gets it */ }
});

interface Run {
  label: string;
  program: string;
  args: string[];
  input: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  signal?: AbortSignal;
}

interface Output {
  stdout: string;
  stderr: string;
  /** How it ended, when that was not a clean exit. */
  failure?: string;
}

function run({ label, program, args, input, cwd, env, signal }: Run): Promise<Output> {
  signal?.throwIfAborted();

  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { cwd, env, detached: !WINDOWS, windowsHide: true });
    const { pid } = child;
    if (pid) running.add(pid);

    let stopped: unknown;
    const stop = (reason: unknown) => {
      stopped ??= reason;
      if (pid) stopGroup(pid);
    };
    const limit = timeoutMs();
    const timer = setTimeout(() => stop(new Error(`${label} did not answer within ${limit / 1000} s and was stopped.`)), limit);
    const cancel = () => stop(signal!.reason);
    signal?.addEventListener('abort', cancel, { once: true });

    const settle = (finish: () => void) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      if (pid) running.delete(pid);
      finish();
    };

    const output = { stdout: [] as Buffer[], stderr: [] as Buffer[] };
    let bytes = 0;
    for (const stream of ['stdout', 'stderr'] as const) {
      child[stream].on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > MAX_OUTPUT_BYTES) stop(new Error(`${label} printed more than ${MAX_OUTPUT_BYTES / 1e6} MB and was stopped.`));
        else output[stream].push(chunk);
      });
    }
    child.stdin.on('error', () => { /* it exited without reading everything; its exit says why */ });
    child.stdin.end(input);

    child.on('error', (err) => settle(() => reject(new Error(`${label} could not be started: ${err.message}`))));
    child.on('exit', () => {
      // Anything it left behind would keep the pipes open, and 'close' waiting.
      if (pid && !WINDOWS) stopGroup(pid);
      setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); }, 1000).unref();
    });
    child.on('close', (code, killedBy) => settle(() => {
      if (stopped !== undefined) return reject(stopped);
      const failure = code === 0 ? undefined : killedBy ? `stopped by ${killedBy}` : `exit code ${code}`;
      resolve({ stdout: Buffer.concat(output.stdout).toString('utf-8'), stderr: Buffer.concat(output.stderr).toString('utf-8'), failure });
    }));
  });
}

/** Run `work` with a new folder whose `screens` subfolder holds the images and
 * nothing else. The program runs in there; the folder goes when it is done. */
async function inTempFolder<T>(images: CompletionRequest['images'], work: (folder: string, screens: string, files: string[]) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), 'framesmith-cli-'));
  folders.add(folder);
  try {
    const screens = join(folder, 'screens');
    await mkdir(screens);
    const files = images.map((_, i) => join(screens, `${i + 1}.png`));
    await Promise.all(files.map((file, i) => writeFile(file, images[i].png, 'base64')));
    return await work(folder, screens, files);
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 3 }).catch(() => { /* the OS temp cleaner gets it */ });
    folders.delete(folder);
  }
}

/** `reason` is what it said in its answer; without one, its last error line. */
function failed(label: string, output: Output, reason?: string): Error {
  const lines = stripVTControlCharacters(reason || output.stderr).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const said = reason ? lines.join(' ') : lines.at(-1);
  return new Error(`${label} failed: ${(said || output.failure || 'no reason given').slice(0, MAX_REASON)}`);
}

/** A picture a program wrote, or undefined when there is none. */
async function readPicture(label: string, path: string): Promise<Buffer | undefined> {
  const file = await lstat(path).catch(() => undefined);
  if (!file?.isFile() || !file.size) return undefined;
  if (file.size > MAX_PICTURE_BYTES) throw new Error(`${label} made a picture over ${MAX_PICTURE_BYTES / 1e6} MB.`);
  return readFile(path).catch((err: NodeJS.ErrnoException) => { throw new Error(`${label} made a picture that cannot be read (${err.code}).`); });
}

function answered(label: string, text: string): string {
  if (!text.trim()) throw new Error(`${label} returned no answer.`);
  return text;
}

/** A program that takes images as files sees no name next to each one, so the
 * prompt lists them. Bare names: an answer must repeat them exactly. */
function withScreenList({ user, images }: CompletionRequest): string {
  if (images.every(({ name }) => name === undefined)) return user;

  const list = images.map(({ name }, i) => `${i + 1}. ${name ?? ''}`).join('\n');
  return `The attached images are these screens, in order:\n${list}\n\n${user}`;
}

/** The events a program prints, one JSON object per line. */
function jsonLines<T extends object>(stdout: string): T[] {
  return stdout.split('\n').flatMap((line) => {
    try {
      const event = JSON.parse(line) as T | null;
      return event && typeof event === 'object' ? [event] : [];
    } catch {
      return [];
    }
  });
}

const asText = (value: unknown): string => (typeof value === 'string' ? value : '');

// ---- The built-in CLIs ----

/** A built-in CLI runs on the user's own login: it never sees the API keys. */
function ownAccountEnv(keyVariables: string[]): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: trustedPath().join(delimiter) };
  for (const name of keyVariables) delete env[name];
  return env;
}

function builtIn(name: string): string {
  const program = findProgram(name);
  if (!program) throw new Error(`${name} was not found on the PATH of the framesmith server.`);
  return program;
}

const CODEX_OFF = ['shell_tool', 'unified_exec', 'apps', 'plugins', 'browser_use', 'computer_use', 'multi_agent'];

/** What every Codex run starts with: nothing saved, none of the user's setup, and
 * every tool off that the job does not need. */
const codexArgs = (off: string[]) => [
  'exec', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check', '-s', 'read-only',
  ...off.flatMap((feature) => ['--disable', feature]),
  '-c', 'web_search="disabled"',
];

export function completeWithCodex(req: CompletionRequest, keyVariables: string[]): Promise<Completion> {
  const label = 'Codex';
  const model = process.env.FRAMESMITH_LLM_CODEX_MODEL;

  return inTempFolder(req.images, async (folder, cwd, files) => {
    const answer = join(folder, 'answer.txt');
    const output = await run({
      label, program: builtIn('codex'), cwd, env: ownAccountEnv(keyVariables), signal: req.signal,
      args: [
        ...codexArgs([...CODEX_OFF, 'image_generation']),
        ...(model ? ['-m', model] : []),
        ...files.flatMap((file) => ['-i', file]),
        '-o', answer,
        '-',
      ],
      input: `${req.system}\n\n${withScreenList(req)}`,
    });
    if (output.failure) throw failed(label, output);

    const text = answered(label, await readFile(answer, 'utf-8').catch(() => ''));
    const header = output.stderr.split(/^user$/m)[0]; // then it echoes the prompt
    return { text, model: /^model: (.+)$/m.exec(header)?.[1].trim() || model || 'default' };
  });
}

interface CodexEvent { type?: unknown; thread_id?: unknown; message?: unknown; error?: { message?: unknown } | null; item?: { type?: unknown; text?: unknown } | null }

const THREAD_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Take the picture of one Codex run out of the folder Codex keeps them in. Only
 * plain files written since the run began are read or removed: the folder is the
 * user's. */
async function takeCodexPicture(label: string, thread: string, since: number): Promise<Buffer | undefined> {
  if (!THREAD_ID.test(thread)) return undefined;
  const folder = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'generated_images', thread);
  if (!(await lstat(folder).catch(() => undefined))?.isDirectory()) return undefined;

  const made: { path: string; at: number; empty: boolean }[] = [];
  for (const name of await readdir(folder).catch(() => [])) {
    const path = join(folder, name);
    const file = await lstat(path).catch(() => undefined);
    if (file?.isFile() && file.mtimeMs >= since) made.push({ path, at: file.mtimeMs, empty: !file.size });
  }
  const newest = made.filter(({ empty }) => !empty).sort((a, b) => b.at - a.at)[0];

  try {
    return newest && await readPicture(label, newest.path);
  } finally {
    for (const { path } of made) await unlink(path).catch(() => { /* left for the user */ });
    await rmdir(folder).catch(() => { /* not empty: something else is in it */ });
  }
}

export function drawWithCodex(req: ImageRequest, keyVariables: string[]): Promise<MadeImage> {
  const label = 'Codex';
  const model = process.env.FRAMESMITH_LLM_CODEX_MODEL;

  return inTempFolder([], async (_folder, cwd) => {
    const since = Date.now() - 1000; // a file's time may be rounded down
    const output = await run({
      label, program: builtIn('codex'), cwd, env: ownAccountEnv(keyVariables), signal: req.signal,
      args: [...codexArgs(CODEX_OFF), ...(model ? ['-m', model] : []), '--json', '-'],
      input: `Use your image generation tool once to make exactly one picture, then reply DONE. Do nothing else.\n\nThe picture: ${req.prompt}`,
    });
    const events = jsonLines<CodexEvent>(output.stdout);
    const started = events.find((event) => event.type === 'thread.started');
    const data = await takeCodexPicture(label, asText(started?.thread_id), since);

    // In this mode the reason for a failure is an event, not a line on stderr.
    const failure = events.filter((event) => event.type === 'turn.failed').at(-1);
    const lastError = events.filter((event) => event.type === 'error').at(-1);
    if (output.failure || failure) throw failed(label, output, asText(failure?.error?.message) || asText(lastError?.message));
    if (!data) {
      const reply = events.filter((event) => event.item?.type === 'agent_message').at(-1);
      throw noPicture(label, asText(reply?.item?.text));
    }
    return { data, model: model || 'default' };
  });
}

function noPicture(label: string, said: string): Error {
  const reason = said.replace(/\s+/g, ' ').trim().slice(0, MAX_REASON);
  return new Error(`${label} made no picture${reason ? `: ${reason}` : '.'}`);
}

interface ClaudeEvent { type?: unknown; subtype?: unknown; model?: unknown; is_error?: unknown; result?: unknown; errors?: unknown }


export function completeWithClaudeCode(req: CompletionRequest, keyVariables: string[]): Promise<Completion> {
  const label = 'Claude Code';
  const model = process.env.FRAMESMITH_LLM_CLAUDE_CODE_MODEL;
  const text = (value: string) => ({ type: 'text', text: value });
  const image = (png: string) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png } });
  const content = [
    ...req.images.flatMap(({ name, png }) => (name === undefined ? [image(png)] : [text(`Screen: ${name}`), image(png)])),
    text(req.user),
  ];

  return inTempFolder([], async (_folder, cwd) => {
    const output = await run({
      label, program: builtIn('claude'), cwd, env: ownAccountEnv(keyVariables), signal: req.signal,
      // Not --bare: it ignores the user's login.
      args: [
        '-p', '--safe-mode', '--strict-mcp-config', '--tools', '', '--no-session-persistence',
        '--system-prompt', req.system,
        ...(model ? ['--model', model] : []),
        '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
      ],
      input: `${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`,
    });
    const events = jsonLines<ClaudeEvent>(output.stdout);
    const result = events.filter((event) => event.type === 'result').at(-1);
    // It reports its failures in the result, with nothing on stderr.
    if (result?.is_error) {
      const errors = Array.isArray(result.errors) ? result.errors.map(asText).join('\n') : '';
      throw failed(label, output, asText(result.result) || errors || asText(result.subtype));
    }
    if (output.failure) throw failed(label, output);

    const started = events.find((event) => event.type === 'system' && event.subtype === 'init');
    return { text: answered(label, asText(result?.result)), model: asText(started?.model) || model || 'default' };
  });
}

// ---- The user's own command ----

export function completeWithCommand(req: CompletionRequest, variable: string): Promise<Completion> {
  const command = parseCommand(variable);
  if ('problem' in command) return Promise.reject(new Error(`${command.problem}.`));

  const label = basename(command.program);
  return inTempFolder(req.images, async (_folder, cwd, files) => {
    const images = req.images.map(({ name }, i) => ({ name: name ?? null, path: files[i] }));
    const output = await run({
      ...command, label, cwd, env: process.env, signal: req.signal,
      input: JSON.stringify({ system: req.system, user: withScreenList(req), images }),
    });
    if (output.failure) throw failed(label, output);

    return { text: answered(label, output.stdout), model: label };
  });
}

export function drawWithCommand(req: ImageRequest, variable: string): Promise<MadeImage> {
  const command = parseCommand(variable);
  if ('problem' in command) return Promise.reject(new Error(`${command.problem}.`));

  const label = basename(command.program);
  return inTempFolder([], async (_folder, cwd) => {
    const out = join(cwd, 'picture.png');
    const output = await run({
      ...command, label, cwd, env: process.env, signal: req.signal,
      input: JSON.stringify({ prompt: req.prompt, width: req.width, height: req.height, out }),
    });
    if (output.failure) throw failed(label, output);

    const data = await readPicture(label, out);
    if (!data) throw noPicture(label, `nothing was written to the "out" path it was given`);
    return { data, model: label };
  });
}
