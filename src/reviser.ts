// Phase 13: the "reviser" half of the closed critique loop. Given a rendered
// screenshot, a pruned scene graph, and the failing rubric axes, it asks an LLM
// for a targeted `batch_design` op script that raises those axes. Returns RAW
// ops text; the caller validates and executes it through the existing
// `parseAndExecute` (no new op engine).

import { partsNote, type FailingAxis } from './llm-judge.js';
import { complete, type Provider } from './providers.js';
import type { PagePictures } from './screenshot.js';

export interface ReviseArgs {
  page: PagePictures;
  /** Pruned scene-graph JSON: node ids / types / names / key props only (no
   * inline assets) — enough for the model to reference real ids cheaply. */
  sceneGraph: string;
  failingAxes: FailingAxis[];
  suggestions: string[];
}

const SYSTEM_PROMPT = `You revise a web design by emitting a batch_design op script. You are given: a screenshot of the current render, the scene-graph JSON (node ids, types, names, key props), the failing rubric axes (each with a rationale), and suggestions.

Return ONLY a batch_design op script — newline-separated ops, no prose, no markdown fences. Ops:
  U("id", { prop: value, ... })       update node properties
  I("parentId", { type, ... })        insert a child
  D("id")                             delete a node
  M("id", "newParentId", index)       move a node

Rules:
- Reference ONLY real node ids present in the scene-graph JSON.
- Make MINIMAL, targeted edits that raise the failing axes — do not rewrite the whole design.
- hierarchy: adjust fontSize / fontWeight / spacing / order to create a clear focal path.
- execution: align siblings, snap spacing to a scale, fix contrast.
- specificity / variety: vary layout, avoid the default centered-hero shape.
- restraint: remove gratuitous gradients / colored glows / default-purple accents / fake window chrome.
Output the ops only.`;

function buildUserPrompt(args: ReviseArgs): string {
  const axes = args.failingAxes.map((a) => `- ${a.axis} (${a.score}/5): ${a.rationale}`).join('\n');
  const suggestions = args.suggestions.length ? `\nSuggestions:\n${args.suggestions.map((s) => `- ${s}`).join('\n')}` : '';
  return `Failing axes:\n${axes}${suggestions}\n\nScene graph:\n${args.sceneGraph}\n\nReturn the batch_design ops only.`;
}

// Strip markdown fences in case the model wrapped the ops despite the prompt.
export function stripOpsFences(text: string): string {
  return text.replace(/^\s*```(?:[a-z]*)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
}

export async function reviseCanvas(
  args: ReviseArgs,
  opts: { provider?: Provider; signal?: AbortSignal } = {},
): Promise<string> {
  const { text } = await complete({
    system: SYSTEM_PROMPT,
    user: partsNote(args.page) + buildUserPrompt(args),
    images: args.page.pictures.map((png) => ({ png })),
    maxTokens: 1500,
    json: false,
    signal: opts.signal,
  }, opts.provider);

  return stripOpsFences(text);
}
