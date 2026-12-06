// Phase 34 slice A — the one place that knows how to reach a model. The canvas
// judge, the flow judge and the reviser build a prompt, call `complete`, and
// parse the text; everything that differs between providers (SDK, message
// shape, default model, key variable) lives in this table. A new provider is
// one entry.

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
  /** The environment variable whose presence makes this provider available. */
  keyEnv: string;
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

/** In the order their keys are tried. Mutable so tests can stub an entry. */
export const providers = {
  anthropic: { keyEnv: 'ANTHROPIC_API_KEY', complete: completeWithAnthropic } as ProviderEntry,
  openai: { keyEnv: 'OPENAI_API_KEY', complete: completeWithOpenAI } as ProviderEntry,
};

export type Provider = keyof typeof providers;
export const PROVIDER_NAMES = Object.keys(providers) as [Provider, ...Provider[]];

export class LLMJudgeUnavailableError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'LLMJudgeUnavailableError';
  }
}

export function pickProvider(): Provider | null {
  const forced = PROVIDER_NAMES.find((name) => name === process.env.FRAMESMITH_LLM_PROVIDER);
  return forced ?? PROVIDER_NAMES.find((name) => process.env[providers[name].keyEnv]) ?? null;
}

/** Ask the requested provider, or the configured one. Rejects when the signal
 * aborts, even if the answer arrived first, so a caller never acts on it. */
export async function complete(req: CompletionRequest, requested?: Provider): Promise<Completion & { provider: Provider }> {
  const provider = requested ?? pickProvider();
  if (!provider) {
    const keys = PROVIDER_NAMES.map((name) => providers[name].keyEnv).join(' or ');
    throw new LLMJudgeUnavailableError(
      `No LLM provider configured. Set ${keys} (or FRAMESMITH_LLM_PROVIDER=${PROVIDER_NAMES.join('|')} to pick one explicitly).`,
    );
  }

  req.signal?.throwIfAborted();
  const { text, model } = await providers[provider].complete(req);
  req.signal?.throwIfAborted();

  return { provider, model, text };
}
