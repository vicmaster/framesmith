// Phase 13 — the critique-loop core, extracted from the MCP handler so it's
// testable without booting the server (mirrors Phase 15's initWorkspace in
// bind.ts). Holds: verdict stamping, the scene-graph projection the reviser
// reads, and the bounded judge→revise→re-judge loop. The network/Chrome pieces
// (render / judge / revise) are injected so tests can stub them.

import type { Canvas, SceneNode, CritiqueVerdict } from './types.js';
import type { LLMJudgeResult } from './llm-judge.js';
import type { ReviseArgs } from './reviser.js';
import type { PagePictures } from './screenshot.js';
import { parseAndExecute } from './operations.js';
import { touchCanvas } from './scene-graph.js';
import { artboardWidth, treeAt } from './sizes.js';
import { recordCritiqueInBuildLog } from './repo-store.js';

/** Stamp a rubric verdict onto the canvas metadata + the per-project build log
 * so quality is auditable across sessions. The full rubric lives on the canvas;
 * the build log keeps only a compact { overall, needsRevision }. */
export function stampCritique(canvas: Canvas, critique: LLMJudgeResult): CritiqueVerdict {
  const verdict: CritiqueVerdict = {
    rubric: critique.rubric,
    overall: critique.score,
    needsRevision: critique.needsRevision,
    provider: critique.provider,
    model: critique.model,
    at: new Date().toISOString(),
  };
  canvas.metadata = { ...canvas.metadata, critique: verdict };
  recordCritiqueInBuildLog(canvas.projectId, canvas.id, canvas.name, {
    overall: verdict.overall,
    needsRevision: verdict.needsRevision,
  });
  return verdict;
}

/** Project the scene graph to ids / types / names + key visual props (no inline
 * assets) so the reviser can reference real node ids without a huge payload. */
export function pruneTree(node: SceneNode): Record<string, unknown> {
  const keep: (keyof SceneNode)[] = ['width', 'height', 'layout', 'gap', 'padding', 'alignItems', 'justifyContent', 'fill', 'stroke', 'cornerRadius', 'fontSize', 'fontWeight', 'color', 'textAlign'];
  const out: Record<string, unknown> = { id: node.id, type: node.type };
  if (node.name) out.name = node.name;
  for (const k of keep) if (node[k] !== undefined) out[k] = node[k];
  if (node.gradient) out.gradient = true;
  if (node.shadows || node.shadow) out.shadow = true;
  if (typeof node.content === 'string') out.content = node.content.slice(0, 60);
  if (node.children?.length) out.children = node.children.map(pruneTree);
  return out;
}

export interface ReviseLoopDeps {
  /** The canvas as it is now, its file included; undefined when it is gone. */
  read: () => Canvas | undefined;
  /** Render a canvas → its whole page as pictures. */
  render: (canvas: Canvas) => Promise<PagePictures>;
  /** Judge a page → rubric verdict (carries needsRevision/failingAxes). */
  judge: (page: PagePictures) => Promise<LLMJudgeResult>;
  /** Ask for targeted batch_design ops that raise the failing axes. */
  revise: (args: ReviseArgs) => Promise<string>;
}

export interface ReviseLoopResult {
  iterations: Record<string, unknown>[];
  finalVerdict: LLMJudgeResult;
  stoppedReason: string;
}

/** Run ops on a copy of the tree: a failed or rejected edit never touches the
 * original. parseAndExecute doesn't throw on a bad op, it reports it and stops
 * there, so any failed op fails the whole script. */
function tryOps(root: SceneNode, ops: string): { root: SceneNode; error?: string } {
  const copy = structuredClone(root);
  try {
    return { root: copy, error: parseAndExecute(copy, ops).find((r) => !r.ok)?.error };
  } catch (err) {
    return { root: copy, error: (err as Error).message };
  }
}

/** Bounded closed loop: judge → if needsRevision, revise the failing axes,
 * apply, re-render, re-judge — up to maxIter passes. Stops early on pass,
 * no-improvement (the regressing edit is dropped), no-ops, or apply-error.
 * A pass is tried on a copy; the canvas changes only when the pass is accepted,
 * so a step that fails or is cancelled (its dep rejects) has nothing to undo.
 * Every accepted pass re-stamps the verdict + persists via touchCanvas.
 * Each step can take many seconds, and another tool, the viewer or a git pull
 * can change the canvas meanwhile, so it is read again after every one. */
export async function runReviseLoop(opts: { maxIter: number }, deps: ReviseLoopDeps): Promise<ReviseLoopResult> {
  const maxIter = Math.max(1, Math.min(3, opts.maxIter));
  const read = (): Canvas => {
    const now = deps.read();
    if (!now) throw new Error('the canvas is no longer available (deleted, or its file cannot be read).');
    return now;
  };

  let canvas = read();
  let page = await deps.render(canvas);
  let current = await deps.judge(page);
  canvas = read();
  stampCritique(canvas, current);
  touchCanvas(canvas.id);

  const iterations: Record<string, unknown>[] = [];
  let stoppedReason = current.needsRevision ? 'max-iterations' : 'passed';

  for (let pass = 1; current.needsRevision && pass <= maxIter; pass++) {
    const overallBefore = current.score;
    const failingAxes = current.failingAxes.map((a) => a.axis);

    let ops = '';
    try {
      ops = await deps.revise({
        page,
        sceneGraph: JSON.stringify(pruneTree(treeAt(canvas.root, artboardWidth(canvas.root)))),
        failingAxes: current.failingAxes,
        suggestions: current.suggestions,
      });
    } catch (err) {
      iterations.push({ pass, overallBefore, failingAxes, error: `reviser failed: ${(err as Error).message}` });
      stoppedReason = 'reviser-error';
      break;
    }
    if (!ops.trim()) {
      iterations.push({ pass, overallBefore, failingAxes, note: 'reviser returned no ops' });
      stoppedReason = 'no-ops';
      break;
    }

    canvas = read();
    const trial = tryOps(canvas.root, ops);
    if (trial.error) {
      iterations.push({ pass, overallBefore, failingAxes, opsApplied: ops, error: `ops did not apply: ${trial.error}` });
      stoppedReason = 'apply-error';
      break;
    }

    page = await deps.render({ ...canvas, root: trial.root });
    const after = await deps.judge(page);
    const entry: Record<string, unknown> = { pass, overallBefore, failingAxes, opsApplied: ops, overallAfter: after.score };

    if (after.score <= overallBefore) {
      entry.reverted = true;
      iterations.push(entry);
      stoppedReason = 'no-improvement';
      break;
    }

    // The canvas may have changed while this pass was judged, so the ops run
    // again on what it holds now instead of putting the copy in place.
    canvas = read();
    const accepted = tryOps(canvas.root, ops);
    if (accepted.error) {
      iterations.push({ ...entry, error: `ops did not apply: ${accepted.error}` });
      stoppedReason = 'apply-error';
      break;
    }

    canvas.root = accepted.root;
    iterations.push(entry);
    current = after;
    stampCritique(canvas, current);
    touchCanvas(canvas.id);
    if (!current.needsRevision) { stoppedReason = 'passed'; break; }
    if (pass === maxIter) { stoppedReason = 'max-iterations'; }
  }

  return { iterations, finalVerdict: current, stoppedReason };
}
