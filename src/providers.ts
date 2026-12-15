// Phase 34 — the one place that knows how to reach a model. The canvas judge, the
// flow judge and the reviser build a prompt, call `complete`, and parse the text;
// generate_image calls `makeImage`. Everything that differs between providers (SDK
// or program, message shape, default model, what makes it available) lives in this
// table. A new provider is one entry, and it can do a job when it has that job's
// function. This file also settles which provider a call uses: the user chooses
// one for each job, and neither choice affects the other.

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { commandProblem, completeWithClaudeCode, completeWithCodex, completeWithCommand, drawWithCodex, drawWithCommand, programProblem } from './cli-provider.js';

export type Job = 'critique' | 'images';

export interface CompletionRequest {
  system: string;
  user: string;
  /** PNGs as base64. A named image is one screen of a flow: its name goes right
   * before it, so the model can refer to it. */
  images: { name?: string; png: string }[];
  maxTokens: number;
  /** The answer must be a JSON object, for providers that can enforce it. */
  json: boolean;
  signal?: AbortSignal;
}

export interface Completion {
  text: string;
  model: string;
}

export interface ImageRequest {
  prompt: string;
  /** The size the picture will be saved at. A provider may return another. */
  width: number;
  height: number;
  signal?: AbortSignal;
}

export interface MadeImage {
  /** A picture in any format Chrome reads. */
  data: Buffer;
  model: string;
}

interface ProviderEntry {
  /** What people know it by. */
  label: string;
  /** The environment variable holding its API key. */
  key?: string;
  /** Runs a program on the user's own account or machine. */
  program?: true;
  /** The environment variable that sets it up for a job. Setting it is choosing it. */
  chosenBy?: Record<Job, string>;
  /** Why it cannot run here, or undefined when it can. */
  problem: (job: Job) => string | undefined;
  complete: (req: CompletionRequest) => Promise<Completion>;
  /** Absent when it cannot make images. */
  draw?: (req: ImageRequest) => Promise<MadeImage>;
}

// Each SDK is imported on first use, so a server that never asks for a critique
// never loads one.

async function completeWithAnthropic({ system, user, images, maxTokens, signal }: CompletionRequest): Promise<Completion> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const model = process.env.FRAMESMITH_LLM_ANTHROPIC_MODEL ?? 'claude-sonnet-4-6';
  const text = (value: string) => ({ type: 'text' as const, text: value });
  const image = (png: string) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/png' as const, data: png } });

  const response = await new Anthropic().messages.create({
    model,
    max_tokens: maxTokens,
    system,
    messages: [{
      role: 'user',
      content: [
        ...images.flatMap(({ name, png }) => (name === undefined ? [image(png)] : [text(`Screen: ${name}`), image(png)])),
        text(user),
      ],
    }],
  }, { signal });

  return { text: response.content.map((block) => (block.type === 'text' ? block.text : '')).join(''), model };
}

async function completeWithOpenAI({ system, user, images, json, signal }: CompletionRequest): Promise<Completion> {
  const { default: OpenAI } = await import('openai');
  const model = process.env.FRAMESMITH_LLM_OPENAI_MODEL ?? 'gpt-4.1';
  const text = (value: string) => ({ type: 'text' as const, text: value });
  const image = (png: string) => ({ type: 'image_url' as const, image_url: { url: `data:image/png;base64,${png}` } });
  const screens = images.flatMap(({ name, png }) => (name === undefined ? [] : [text(`Screen: ${name}`), image(png)]));
  const unnamed = images.filter(({ name }) => name === undefined).map(({ png }) => image(png));

  const response = await new OpenAI().chat.completions.create({
    model,
    ...(json ? { response_format: { type: 'json_object' as const } } : {}),
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: [...screens, text(user), ...unnamed] },
    ],
  }, { signal });

  return { text: response.choices[0]?.message?.content ?? '', model };
}

/** The standard size nearest the slot's shape; every GPT image model takes these. */
function openAISize({ width, height }: ImageRequest): '1536x1024' | '1024x1536' | '1024x1024' {
  const halfway = Math.sqrt(1.5);
  if (width / height > halfway) return '1536x1024';
  return height / width > halfway ? '1024x1536' : '1024x1024';
}

async function drawWithOpenAI(req: ImageRequest): Promise<MadeImage> {
  const { default: OpenAI } = await import('openai');
  const model = process.env.FRAMESMITH_IMAGE_OPENAI_MODEL || 'gpt-image-2';

  const response = await new OpenAI().images.generate({ model, prompt: req.prompt, size: openAISize(req), n: 1 }, { signal: req.signal })
    .catch((err: Error) => {
      req.signal?.throwIfAborted();
      throw new Error(`OpenAI failed: ${err.message.replace(/\s+/g, ' ').slice(0, 300)}`);
    });
  const base64 = response.data?.[0]?.b64_json;
  if (!base64) throw new Error('OpenAI made no picture.');

  return { data: Buffer.from(base64, 'base64'), model };
}

const missing = (key: string) => () => (process.env[key] ? undefined : `${key} is not set`);
const COMMANDS: Record<Job, string> = { critique: 'FRAMESMITH_LLM_COMMAND', images: 'FRAMESMITH_IMAGE_COMMAND' };

/** In the order their keys are tried. Mutable so tests can stub an entry. */
export const providers = {
  anthropic: { label: 'their Anthropic API key', key: 'ANTHROPIC_API_KEY', problem: missing('ANTHROPIC_API_KEY'), complete: completeWithAnthropic } as ProviderEntry,
  openai: { label: 'their OpenAI API key', key: 'OPENAI_API_KEY', problem: missing('OPENAI_API_KEY'), complete: completeWithOpenAI, draw: drawWithOpenAI } as ProviderEntry,
  codex: {
    label: 'Codex', program: true, problem: () => programProblem('codex'),
    complete: (req) => completeWithCodex(req, KEY_VARIABLES), draw: (req) => drawWithCodex(req, KEY_VARIABLES),
  } as ProviderEntry,
  'claude-code': { label: 'Claude Code', program: true, problem: () => programProblem('claude'), complete: (req) => completeWithClaudeCode(req, KEY_VARIABLES) } as ProviderEntry,
  command: {
    label: 'their own command', program: true, chosenBy: COMMANDS, problem: (job) => commandProblem(COMMANDS[job]),
    complete: (req) => completeWithCommand(req, COMMANDS.critique), draw: (req) => drawWithCommand(req, COMMANDS.images),
  } as ProviderEntry,
};

export type Provider = keyof typeof providers;
export const PROVIDER_NAMES = Object.keys(providers) as [Provider, ...Provider[]];
const KEY_VARIABLES = PROVIDER_NAMES.flatMap((name) => providers[name].key ?? []);

/** The providers that can do a job, whether or not they can run here. */
export const providersFor = (job: Job): Provider[] => (job === 'images' ? PROVIDER_NAMES.filter((name) => providers[name].draw) : PROVIDER_NAMES);
const canDo = (job: Job, name: unknown): name is Provider => providersFor(job).includes(name as Provider);
export const IMAGE_PROVIDER_NAMES = providersFor('images') as [Provider, ...Provider[]];

/** No provider could be settled on, so none was called. The message says why and
 * what to do; a heuristic result still stands on its own. */
export class LLMJudgeUnavailableError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'LLMJudgeUnavailableError';
  }
}

// ---- The saved choice ----
// Per user, never per repo: a cloned repo must not decide which account is used.
// Read on every use, because other framesmith servers share the file.

/** Saved when the user wants no critique. */
export const NO_PROVIDER = 'none';

const dataDir = () => process.env.FRAMESMITH_HOME ?? process.env.CANVAS_MCP_HOME ?? join(homedir(), '.framesmith');
const choiceFile = () => join(dataDir(), 'providers.json');

/** The file's contents; {} when there is none. Throws when it cannot be used. */
function readChoices(): Record<string, unknown> {
  let text: string;
  try {
    text = readFileSync(choiceFile(), 'utf-8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw err;
  }
  const choices: unknown = JSON.parse(text);
  if (!choices || typeof choices !== 'object' || Array.isArray(choices)) throw new Error('it does not hold a JSON object');
  return choices as Record<string, unknown>;
}

function savedChoice(job: Job): { name?: Provider | typeof NO_PROVIDER; problem?: string } {
  const fix = 'Ask the user which provider to use and save it with ai_provider.';
  let saved: unknown;
  try {
    saved = readChoices()[job] ?? undefined;
  } catch (err) {
    return { problem: `The saved choice in ${choiceFile()} cannot be read (${(err as Error).message}). ${fix}` };
  }
  if (saved === undefined || saved === NO_PROVIDER || canDo(job, saved)) return { name: saved };
  const why = PROVIDER_NAMES.includes(saved as Provider)
    ? 'which cannot make images.'
    : 'which this version of framesmith does not know. Update framesmith, or choose again.';
  return { problem: `The saved ${job} choice in ${choiceFile()} is ${JSON.stringify(saved)}, ${why} ${fix}` };
}

export type Choices = Partial<Record<Job, Provider | typeof NO_PROVIDER | null>>;

/** Save the user's choices, clearing one given as null. Jobs left out and keys this
 * version does not know are kept; a file that cannot be read is replaced. */
export function saveChoices(changes: Choices): void {
  let choices: Record<string, unknown> = {};
  try { choices = readChoices(); } catch { /* nothing in it could be used */ }
  for (const [job, choice] of Object.entries(changes)) {
    if (choice === null) delete choices[job];
    else if (choice !== undefined) choices[job] = choice;
  }

  mkdirSync(dataDir(), { recursive: true });
  const temp = `${choiceFile()}.${process.pid}.tmp`;
  try {
    writeFileSync(temp, `${JSON.stringify(choices, null, 2)}\n`);
    renameSync(temp, choiceFile());
  } finally {
    rmSync(temp, { force: true });
  }
}

// ---- Which provider a call uses ----

/** What differs between the jobs. The critique came first, so two things it does
 * must stay: an API key is used without being chosen, and a setting that names no
 * provider is ignored. Images ask first whatever the provider, because a key set
 * for other work must not start paying for pictures. */
const JOBS = {
  critique: {
    setting: 'FRAMESMITH_LLM_PROVIDER', keysNeedNoChoice: true,
    subject: 'The critique is', uses: 'The critique uses',
    off: 'The user turned the vision critique off. ai_provider turns it on again, if they ask for it.',
    unchosen: 'The user has not chosen a provider for the vision critique.',
    cost: 'Each runs on the user\'s own plan: a critique uses some of its quota, more for a long page, and sends it screenshots of the whole page. One other than the AI that made the design gives a more independent opinion.',
    costOfOne: 'it runs on their own plan and gets screenshots of the whole page',
    nothing: () => `No LLM provider configured. Set ${KEY_VARIABLES.join(' or ')}, install and log in to Codex or Claude Code (macOS and Linux), or point ${COMMANDS.critique} at a program of your own.`,
  },
  images: {
    setting: 'FRAMESMITH_IMAGE_PROVIDER', keysNeedNoChoice: false,
    subject: 'Images are', uses: 'Images are made by',
    off: 'The user turned image generation off. ai_provider turns it on again, if they ask for it.',
    unchosen: 'The user has not chosen who makes images.',
    cost: 'Each picture spends their plan quota or API credit, and sends that service the prompt, not the design.',
    costOfOne: 'each picture spends their plan quota or API credit',
    nothing: () => `Nothing here can make images yet. Install and log in to Codex (macOS and Linux), set OPENAI_API_KEY, or point ${COMMANDS.images} at a program of your own.`,
  },
} as const;

/** A provider the user must have chosen before it does this job. */
const needsChoice = (job: Job, name: Provider) => !!providers[name].program || !JOBS[job].keysNeedNoChoice;

interface Selection {
  provider: Provider | null;
  why: string;
  /** Why the job cannot be done, when it cannot. */
  problem?: string;
}

/** The choice the environment makes. It outranks the saved one. */
function envChoice(job: Job): { provider: Provider; why: string } | undefined {
  const { setting } = JOBS[job];
  const named = process.env[setting];
  if (canDo(job, named)) return { provider: named, why: `${setting} is "${named}"` };
  const provider = PROVIDER_NAMES.find((name) => isSetAsChoice(job, name));
  return provider && { provider, why: `${providers[provider].chosenBy![job]} is set` };
}

function isSetAsChoice(job: Job, name: Provider): boolean {
  const variable = providers[name].chosenBy?.[job];
  return !!variable && !!process.env[variable]?.trim();
}

/** A setting that names no provider for its job. */
function unknownSetting(job: Job): string | undefined {
  const { setting } = JOBS[job];
  const named = process.env[setting];
  if (!named?.trim() || canDo(job, named)) return undefined;
  return `${setting} is "${named}", which is not a provider${job === 'images' ? ' that makes images' : ''} (${providersFor(job).join(', ')})`;
}

/** The critique ignores such a setting, as it always has, but says so. */
export function ignoredSetting(): string | undefined {
  const unknown = unknownSetting('critique');
  return unknown && `${unknown}, so it was ignored.`;
}

const cannotRun = (job: Job, name: Provider, why: string, problem: string) =>
  `${JOBS[job].subject} set to ${name} (${why}), but ${problem}. Fix that, or ask the user which provider to use instead.`;

/** What a call that names no provider gets. The first step that applies decides,
 * even when its provider cannot run: the next one could spend an account the user
 * did not choose. */
function select(job: Job): Selection {
  const unknown = unknownSetting(job);
  if (unknown && job === 'images') return { provider: null, why: `${JOBS[job].setting} names no provider`, problem: `${unknown}. Nothing is made until that is fixed or removed.` };

  const forced = envChoice(job);
  if (forced) {
    // The critique's SDKs report a missing key themselves, and may have another way to log in.
    const problem = needsChoice(job, forced.provider) ? providers[forced.provider].problem(job) : undefined;
    return { ...forced, ...(problem ? { problem: cannotRun(job, forced.provider, forced.why, problem) } : {}) };
  }

  const saved = savedChoice(job);
  if (saved.problem) return { provider: null, why: 'the saved choice cannot be used', problem: saved.problem };
  if (saved.name === NO_PROVIDER) return { provider: null, why: 'turned off with ai_provider', problem: JOBS[job].off };
  if (saved.name) {
    const why = 'saved with ai_provider';
    const problem = providers[saved.name].problem(job);
    return { provider: saved.name, why, ...(problem ? { problem: cannotRun(job, saved.name, why, problem) } : {}) };
  }

  const keyed = JOBS[job].keysNeedNoChoice ? PROVIDER_NAMES.find((name) => providers[name].key && process.env[providers[name].key]) : undefined;
  if (keyed) return { provider: keyed, why: `${providers[keyed].key} is set` };
  return { provider: null, why: 'nothing is set up', problem: askFirst(job) };
}

/** What the agent is told when only the user can decide. */
function askFirst(job: Job): string {
  const { unchosen, cost, nothing } = JOBS[job];
  // A plan the user already pays for comes before API credit.
  const available = availableProviders(job).filter((name) => needsChoice(job, name))
    .sort((a, b) => Number(!!providers[b].program) - Number(!!providers[a].program));
  if (!available.length) return nothing();

  const names = available.map((name) => `"${name}" (${providers[name].label})`).join(' and ');
  return `${unchosen} Available here: ${names}. ${cost} `
    + `ASK THE USER which one to use, then save their answer with ai_provider({ ${job}: "${available[0]}" }), or "${NO_PROVIDER}" if they would rather not. Do not decide for them.`;
}

/** What to do after naming a provider the user did not choose for this job. */
function insteadOf(job: Job, requested: Provider, problem?: string): string {
  const inUse = select(job);
  if (inUse.problem) return inUse.problem;

  const change = problem
    ? `${requested} cannot run here anyway: ${problem}.`
    : `If the user wants ${requested}, ask them first: ${JOBS[job].costOfOne}. Then save it with ai_provider({ ${job}: "${requested}" }).`;
  return `${JOBS[job].uses} ${inUse.provider} (${inUse.why}): leave the provider argument out to use it. ${change}`;
}

/** Settle which provider a tool call uses for a job. A call cannot name one the
 * user has not chosen, where that job needs a choice. */
export function resolveProvider(job: Job, requested?: Provider): Provider {
  if (requested) {
    if (!needsChoice(job, requested)) return requested;

    const problem = providers[requested].problem(job);
    const chosen = canDo(job, requested) && (process.env[JOBS[job].setting] === requested || isSetAsChoice(job, requested) || savedChoice(job).name === requested);
    if (!chosen) throw new LLMJudgeUnavailableError(`"${requested}" is not a provider the user has chosen${job === 'images' ? ' for images' : ''}. ${insteadOf(job, requested, problem)}`);
    if (problem) throw new LLMJudgeUnavailableError(cannotRun(job, requested, 'asked for in this call', problem));
    return requested;
  }

  const { provider, problem } = select(job);
  if (provider && !problem) return provider;
  throw new LLMJudgeUnavailableError([problem, job === 'critique' && ignoredSetting()].filter(Boolean).join(' '));
}

/** What ai_provider reports for a job. */
export function providerStatus(job: Job): { active: Provider | null; why: string; problem?: string; alsoAvailable: Provider[]; ignored?: string } {
  const { provider, why, problem } = select(job);
  const ignored = job === 'critique' ? ignoredSetting() : undefined;
  return {
    active: provider,
    why,
    ...(problem ? { problem } : {}),
    alsoAvailable: availableProviders(job).filter((name) => name !== provider),
    ...(ignored ? { ignored } : {}),
  };
}

/** The providers that can do a job here, now. */
export const availableProviders = (job: Job): Provider[] => providersFor(job).filter((name) => !providers[name].problem(job));

/** Why a provider cannot be chosen for a job, or undefined when it can. */
export const refusal = (job: Job, name: Provider): string | undefined =>
  (canDo(job, name) ? providers[name].problem(job) : `it cannot make images`);

/** The environment's choice, when it outranks whatever is saved. */
export const decidedByEnv = (job: Job): string | undefined => envChoice(job)?.why;

/** Ask the requested provider, or the configured one. Rejects when the signal
 * aborts, even if the answer arrived first, so a caller never acts on it. */
export async function complete(req: CompletionRequest, requested?: Provider): Promise<Completion & { provider: Provider }> {
  const provider = resolveProvider('critique', requested);

  req.signal?.throwIfAborted();
  const { text, model } = await providers[provider].complete(req);
  req.signal?.throwIfAborted();

  return { provider, model, text };
}

/** Make one picture, under the same rules as `complete`. */
export async function makeImage(req: ImageRequest, requested?: Provider): Promise<MadeImage & { provider: Provider }> {
  const provider = resolveProvider('images', requested);

  req.signal?.throwIfAborted();
  const { data, model } = await providers[provider].draw!(req);
  req.signal?.throwIfAborted();

  return { provider, data, model };
}
