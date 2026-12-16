// Phase 29 slice D (#194) — the presentation gate, as a pure function.
//
// This was inline in the canvas_evaluate handler, which made the single most
// consequential sentence framesmith says to an agent ("is this safe to show the
// user?") the one thing no test could reach. It is small, it has no I/O, and it
// encodes a policy decision worth pinning, so it lives here — the same shape as
// feedback.ts's appendFeedbackDirective, which it composes with.

import type { EvaluationResult } from './evaluate.js';
import { appendFeedbackDirective } from './feedback.js';

/** The bar a design is expected to clear. Not the readiness condition — see
 * below — but still reported in every directive so it can't be forgotten. */
export const SCORE_BAR = 95;

/** The last canvas_stress verdict as the directive sees it. `current` = it ran
 * on the canvas's present versionHash AND under its present type. */
export interface StressState {
  warnings: number;
  current: boolean;
  /** Set when the canvas type changed since the run (Phase 30), so the note
   * says so instead of blaming an edit. */
  ranAsType?: string;
}

export interface DirectiveParts {
  directive: string;
  ready: boolean;
  blocking: number;
  optional: number;
}

/** Blocking = anything the agent is expected to resolve before presenting: an
 * error, a warning, or ANY cliché tell (slop the user notices even at info
 * severity). Everything else is an advisory refinement. */
export function countBlocking(result: EvaluationResult): number {
  return result.issues.filter(
    (i) => i.category === 'cliche' || i.severity === 'error' || i.severity === 'warning',
  ).length;
}

/**
 * Readiness turns on BLOCKING findings, not on the score.
 *
 * The old rule was `blocking === 0 && score > 95`, which could strand a design
 * with no honest move left: the checkout attempt reached zero issues to resolve
 * and fifty-two advisory refinements at 93/100 — every real problem fixed, and
 * the only way to raise the number was to make the design worse. A gate an agent
 * cannot satisfy by improving the design is not a gate.
 *
 * The score is not softened to compensate. It appears in every directive, and
 * when it is at or below the bar with nothing blocking left, the directive says
 * so explicitly and names what is left, so "ready at 93" can never be mistaken
 * for "ready at 100".
 */
export function buildEvaluateDirective(result: EvaluationResult, openFeedback = 0, stress?: StressState): DirectiveParts {
  const blocking = countBlocking(result);
  const optional = result.issues.length - blocking;
  // A FRAGILE stress run blocks until a CLEAN run replaces it — an edit since
  // the run only changes what the agent is told to do, never the verdict.
  const fragile = stress && stress.warnings > 0 ? stress : undefined;
  // Phase 35 slice D, every canvas since Phase 36 — a canvas whose project has
  // a direction is ready only once its build has been reviewed against that
  // direction, for this version. A conventional project has nothing to review.
  const review = result.directionReview?.gates ? result.directionReview : undefined;
  const reviewOpen = review !== undefined && review.status !== 'passed';
  const ready = blocking === 0 && !fragile && !reviewOpen && openFeedback === 0;
  const how = 'take a screenshot at the canvas width and answer the four questions in directionReview.checklist from it — where your client can start a subagent, hand it ONLY that screenshot and the checklist, so the answers are not your own build talking — citing for each passing first-screen, signature and world answer the node ids that show it (framesmith checks them against the rendered page: first-screen evidence in the first viewport, signature evidence rendered, world evidence in at least half of the regions: a page\'s sections, or an app screen\'s sidebar and panels), then record them with design_direction({ canvasId, review: [{ id, pass, note, evidence }] }) and re-run canvas_evaluate';
  const inherited = review?.inheritedFrom
    ? ` This state variant inherits the review of its base screen "${review.inheritedFrom.name}" (${review.inheritedFrom.canvasId}): review and record it on that canvas, not this one.`
    : '';
  const reviewNote = !review || review.status === 'passed'
    ? ''
    : inherited
      ? review.status === 'failed'
        ? ` Its base screen's direction review failed.${inherited}`
        : ` Its base screen has not passed its direction review for its current version.${inherited}`
    : review.status === 'missing'
      ? ` Review the build against its direction ("${review.direction.name}"): ${how}.`
      : review.status === 'stale'
        ? ` The direction review was given for an earlier version (or before a new roll or another chosen candidate) — review again: ${how}.`
        : ` The direction review failed${review.failed?.length ? ` on ${review.failed.map((f) => `${f.id}${f.note ? ` (${f.note})` : ''}`).join('; ')}` : ''}${review.evidenceProblems?.length ? `${review.failed?.length ? ', and' : ''} on its evidence: ${review.evidenceProblems.join(' ')}` : ''}. Fix those, then review again: ${how}.`;

  const optTail = optional ? ` ${optional} optional refinement(s) noted (info) — address if easy, not required.` : '';
  const belowBar = result.overallScore <= SCORE_BAR
    ? ` Score is ${result.overallScore}, at or below the > ${SCORE_BAR} bar — nothing blocking is left, so the remaining lift is in the ${optional} advisory finding(s) and in craft the heuristics don't measure. Judge the render before presenting.`
    : '';
  const stressNote = !fragile
    ? ''
    : fragile.current
      ? ` The last canvas_stress run on this exact version was FRAGILE (${fragile.warnings} layout break(s)) — fix them with fluid widths / minWidth or minHeight floors / wrapping / textOverflow: "ellipsis", then re-run canvas_stress until CLEAN.`
      : fragile.ranAsType
        ? ` The last canvas_stress run was FRAGILE (${fragile.warnings} layout break(s)) under the canvas's earlier type ("${fragile.ranAsType}") — re-run canvas_stress under the current type; only a CLEAN run clears this.`
        : ` The last canvas_stress run was FRAGILE (${fragile.warnings} layout break(s)) on an earlier version — re-run canvas_stress to confirm your changes fixed them; only a CLEAN run clears this.`;

  const gateNote = reviewOpen ? reviewNote : '';

  let base: string;
  if (ready) {
    base = `READY TO PRESENT — ${result.overallScore}/100, no blocking issues.${optTail}${belowBar}`;
  } else if (blocking > 0) {
    base = `NOT READY — ${result.overallScore}/100 with ${blocking} issue(s) to resolve${optional ? ` (+${optional} optional)` : ''}. Fix them now: canvas_autofix for the mechanical subset, batch_design for the rest (cliché tells included), then re-run canvas_evaluate. Repeat until there are zero warnings and zero cliché tells.${stressNote}${gateNote} Do NOT show this design to the user yet.`;
  } else if (fragile) {
    base = `NOT READY — ${result.overallScore}/100 with no evaluate issues left, but stress is not cleared.${stressNote}${gateNote} Then re-run canvas_evaluate. Do NOT show this design to the user yet.`;
  } else if (!reviewOpen) {
    base = `NOT READY — ${result.overallScore}/100 with no evaluate issues left, but comments are waiting.${optTail}`;
  } else {
    base = `NOT READY — ${result.overallScore}/100 with no evaluate issues left, but this canvas has not passed its direction review for this version.${gateNote} Do NOT show this design to the user yet.`;
  }

  return { directive: appendFeedbackDirective(base, openFeedback), ready, blocking, optional };
}

/** Whether a design can be shown, and in a few words why not. The score says how
 * the mechanical checks went; a 100 can still have failed its direction review,
 * so wherever the score is shown, this goes with it. */
export interface Verdict { ready: boolean; notReadyBecause?: string }

export function verdictOf(result: EvaluationResult, openFeedback = 0, stress?: StressState): Verdict {
  const { ready, blocking } = buildEvaluateDirective(result, openFeedback, stress);
  if (ready) return { ready };

  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const noDirection = result.issues.find((i) => i.tell === 'no-direction');
  const others = blocking - (noDirection ? 1 : 0);
  const reasons = [
    others > 0 && `${count(others, 'issue')} to resolve`,
    noDirection && (/cannot be read/.test(noDirection.message) ? "its project's direction cannot be read" : 'its project has no design direction'),
    stress && stress.warnings > 0 && `${count(stress.warnings, 'layout break')} in the stress test`,
    reviewReason(result.directionReview),
    openFeedback > 0 && `${count(openFeedback, 'open comment')}`,
  ].filter((reason): reason is string => typeof reason === 'string');
  return { ready, notReadyBecause: reasons.join(', ') };
}

const QUESTION: Record<string, string> = { 'first-screen': 'the first screen', signature: 'the signature', world: 'the world', refused: 'the refused look' };

function reviewReason(review: EvaluationResult['directionReview']): string | undefined {
  if (!review?.gates || review.status === 'passed') return undefined;
  const whose = review.inheritedFrom ? "its base screen's direction review" : 'its direction review';
  if (review.status === 'missing') return `${whose} is still to do`;
  if (review.status === 'stale') return `${whose} is from an earlier version`;
  const failed = review.failed?.map((f) => QUESTION[f.id] ?? f.id).join(', ').replace(/, ([^,]+)$/, ' and $1');
  return `${whose} failed${failed ? ` on ${failed}` : ' on its evidence'}`;
}
