// Phase 34 — the one place that knows how to reach a model. The canvas judge, the
// flow judge and the reviser build a prompt, call `complete`, and parse the text;
// everything that differs between providers (SDK or program, message shape,
// default model, what makes it available) lives in this table. A new provider is
// one entry. Slice B adds programs on the user's machine, which run only once the
// user has chosen them, so this file also settles which provider a call uses.

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { COMMAND_ENV, commandProblem, completeWithClaudeCode, completeWithCodex, completeWithCommand, programProblem } from './cli-provider.js';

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

interface ProviderEntry {
  /** The environment variable that makes this provider available. */
  env?: string;
  /** What `env` holds. An API key is used when nothing was chosen; setting a
   * command is choosing it. */
  envIs?: 'key' | 'choice';
  /** A program that runs on the user's own account or machine: never started
   * until the user has chosen it. The name is the one people know it by. */
  program?: string;
  /** Why it cannot run here, or undefined when it can. */
  problem: () => string | undefined;
  complete: (req: CompletionRequest) => Promise<Completion>;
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

const missing = (env: string) => () => (process.env[env] ? undefined : `${env} is not set`);

/** In the order their keys are tried. Mutable so tests can stub an entry. */
export const providers = {
  anthropic: { env: 'ANTHROPIC_API_KEY', envIs: 'key', problem: missing('ANTHROPIC_API_KEY'), complete: completeWithAnthropic } as ProviderEntry,
  openai: { env: 'OPENAI_API_KEY', envIs: 'key', problem: missing('OPENAI_API_KEY'), complete: completeWithOpenAI } as ProviderEntry,
  codex: { program: 'Codex', problem: () => programProblem('codex'), complete: (req) => completeWithCodex(req, KEY_VARIABLES) } as ProviderEntry,
  'claude-code': { program: 'Claude Code', problem: () => programProblem('claude'), complete: (req) => completeWithClaudeCode(req, KEY_VARIABLES) } as ProviderEntry,
  command: { env: COMMAND_ENV, envIs: 'choice', program: 'your own command', problem: commandProblem, complete: completeWithCommand } as ProviderEntry,
};

export type Provider = keyof typeof providers;
export const PROVIDER_NAMES = Object.keys(providers) as [Provider, ...Provider[]];
const KEY_VARIABLES = PROVIDER_NAMES.flatMap((name) => (providers[name].envIs === 'key' ? [providers[name].env!] : []));
const isProvider = (name: unknown): name is Provider => PROVIDER_NAMES.includes(name as Provider);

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

function savedChoice(): { name?: Provider | typeof NO_PROVIDER; problem?: string } {
  const fix = 'Ask the user which provider to use and save it with ai_provider.';
  let saved: unknown;
  try {
    saved = readChoices().critique ?? undefined;
  } catch (err) {
    return { problem: `The saved choice in ${choiceFile()} cannot be read (${(err as Error).message}). ${fix}` };
  }
  if (saved === undefined || saved === NO_PROVIDER || isProvider(saved)) return { name: saved };
  return { problem: `The saved choice in ${choiceFile()} is ${JSON.stringify(saved)}, which this version of framesmith does not know. Update framesmith, or choose again. ${fix}` };
}

/** Save the user's choice, or clear it with null. Keys this version does not know
 * are kept; a file that cannot be read is replaced. */
export function saveChoice(critique: Provider | typeof NO_PROVIDER | null): void {
  let choices: Record<string, unknown> = {};
  try { choices = readChoices(); } catch { /* nothing in it could be used */ }
  if (critique === null) delete choices.critique;
  else choices.critique = critique;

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

interface Selection {
  provider: Provider | null;
  why: string;
  /** Why the critique cannot run, when it cannot. */
  problem?: string;
}

/** The choice the environment makes. It outranks the saved one. */
function envChoice(): { provider: Provider; why: string } | undefined {
  const named = process.env.FRAMESMITH_LLM_PROVIDER;
  if (isProvider(named)) return { provider: named, why: `FRAMESMITH_LLM_PROVIDER is "${named}"` };
  const provider = PROVIDER_NAMES.find(isSetAsChoice);
  return provider && { provider, why: `${providers[provider].env} is set` };
}

function isSetAsChoice(name: Provider): boolean {
  const { env, envIs } = providers[name];
  return envIs === 'choice' && !!process.env[env!]?.trim();
}

/** A FRAMESMITH_LLM_PROVIDER that names no provider is ignored, but not silently. */
export function ignoredSetting(): string | undefined {
  const named = process.env.FRAMESMITH_LLM_PROVIDER;
  if (!named?.trim() || isProvider(named)) return undefined;
  return `FRAMESMITH_LLM_PROVIDER is "${named}", which is not a provider (${PROVIDER_NAMES.join(', ')}), so it was ignored.`;
}

const cannotRun = (name: Provider, why: string, problem: string) =>
  `The critique is set to ${name} (${why}), but ${problem}. Fix that, or ask the user which provider to use instead.`;

/** What a call that names no provider gets. The first step that applies decides,
 * even when its provider cannot run: the next one could spend an account the user
 * did not choose. */
function select(): Selection {
  const forced = envChoice();
  if (forced) {
    // An SDK reports a missing key itself, and may have another way to log in.
    const problem = providers[forced.provider].program && providers[forced.provider].problem();
    return { ...forced, ...(problem ? { problem: cannotRun(forced.provider, forced.why, problem) } : {}) };
  }

  const saved = savedChoice();
  if (saved.problem) return { provider: null, why: 'the saved choice cannot be used', problem: saved.problem };
  if (saved.name === NO_PROVIDER) {
    return { provider: null, why: 'turned off with ai_provider', problem: 'The user turned the vision critique off. ai_provider turns it on again, if they ask for it.' };
  }
  if (saved.name) {
    const why = 'saved with ai_provider';
    const problem = providers[saved.name].problem();
    return { provider: saved.name, why, ...(problem ? { problem: cannotRun(saved.name, why, problem) } : {}) };
  }

  const keyed = PROVIDER_NAMES.find((name) => providers[name].envIs === 'key' && process.env[providers[name].env!]);
  if (keyed) return { provider: keyed, why: `${providers[keyed].env} is set` };
  return { provider: null, why: 'nothing is set up', problem: askFirst() };
}

/** What the agent is told when only the user can decide. */
function askFirst(): string {
  const installed = PROVIDER_NAMES.filter((name) => providers[name].program && !providers[name].problem());
  if (!installed.length) {
    return `No LLM provider configured. Set ${KEY_VARIABLES.join(' or ')}, install and log in to Codex or Claude Code (macOS and Linux), or point ${COMMAND_ENV} at a program of your own.`;
  }
  const names = installed.map((name) => `"${name}" (${providers[name].program})`).join(' and ');
  return `The user has not chosen a provider for the vision critique. Available here: ${names}. `
    + 'Each runs on the user\'s own plan: a critique uses some of its quota and sends it the screenshot. '
    + 'One other than the AI that made the design gives a more independent opinion. '
    + `ASK THE USER which one to use, then save their answer with ai_provider({ critique: "${installed[0]}" }), or "${NO_PROVIDER}" if they would rather not. Do not decide for them.`;
}

/** What to do after naming a program the user did not choose. */
function insteadOf(requested: Provider, problem?: string): string {
  const inUse = select();
  if (inUse.problem) return inUse.problem;

  const change = problem
    ? `${requested} cannot run here anyway: ${problem}.`
    : `If the user wants ${requested}, ask them first: it runs on their own plan and gets the screenshot. Then save it with ai_provider({ critique: "${requested}" }).`;
  return `The critique uses ${inUse.provider} (${inUse.why}): leave the provider argument out to use it. ${change}`;
}

/** Settle which provider a tool call uses. A program must have been chosen by the
 * user, so a call cannot name one they did not. */
export function resolveProvider(requested?: Provider): Provider {
  if (requested) {
    if (!providers[requested].program) return requested;

    const problem = providers[requested].problem();
    const chosen = process.env.FRAMESMITH_LLM_PROVIDER === requested || isSetAsChoice(requested) || savedChoice().name === requested;
    if (!chosen) throw new LLMJudgeUnavailableError(`"${requested}" is not a provider the user has chosen. ${insteadOf(requested, problem)}`);
    if (problem) throw new LLMJudgeUnavailableError(cannotRun(requested, 'asked for in this call', problem));
    return requested;
  }

  const { provider, problem } = select();
  if (provider && !problem) return provider;
  throw new LLMJudgeUnavailableError([problem, ignoredSetting()].filter(Boolean).join(' '));
}

/** What ai_provider reports. */
export function providerStatus(): { active: Provider | null; why: string; problem?: string; alsoAvailable: Provider[]; ignored?: string } {
  const { provider, why, problem } = select();
  const ignored = ignoredSetting();
  return {
    active: provider,
    why,
    ...(problem ? { problem } : {}),
    alsoAvailable: availableProviders().filter((name) => name !== provider),
    ...(ignored ? { ignored } : {}),
  };
}

export const availableProviders = (): Provider[] => PROVIDER_NAMES.filter((name) => !providers[name].problem());

/** The environment's choice, when it outranks whatever is saved. */
export const decidedByEnv = (): string | undefined => envChoice()?.why;

/** Ask the requested provider, or the configured one. Rejects when the signal
 * aborts, even if the answer arrived first, so a caller never acts on it. */
export async function complete(req: CompletionRequest, requested?: Provider): Promise<Completion & { provider: Provider }> {
  const provider = resolveProvider(requested);

  req.signal?.throwIfAborted();
  const { text, model } = await providers[provider].complete(req);
  req.signal?.throwIfAborted();

  return { provider, model, text };
}
