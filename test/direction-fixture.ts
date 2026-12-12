// Phase 36 — every canvas is held back until its project has a direction (or
// the user declared the project conventional) and its build has passed the
// review against it. A test of something else (a scaffold's tells, a score, a
// viewer chip) sets that up here, in one line, so it is judged on its own
// subject. A test of the direction gate itself never uses these.
import { writeDirection, type Candidate, type DirectionReviewRecord } from '../src/direction.js';
import { getCanvas, setCanvasDirectionReview } from '../src/scene-graph.js';
import { canvasVersionHash } from '../src/version.js';

export const FIXTURE_SEED = '0000000000000000';

/** A rolled direction whose chosen candidate (0) uses `faces`. */
export function giveDirection(projectId: string, faces: { display: string; body: string } = { display: 'Fixture Face', body: 'Inter' }): void {
  const candidates: Candidate[] = [0, 1, 2, 3, 4].map((i) => ({
    name: `Fixture ${i}`, world: `fixture world ${i}`, thesis: 'fixture', refuses: 'the generic look', signature: 'fixture', firstScreen: 'fixture',
    palette: { strategy: 'quiet', ground: '#F7F7F5', ink: '#1A1A1A', accent: '#0E7490' },
    type: i === 0 ? faces : { display: `Fixture Face ${i}`, body: 'Inter' },
  }));
  writeDirection(projectId, { candidates, seed: FIXTURE_SEED, chosen: 0, chosenBy: 'seed', at: new Date().toISOString() });
}

/** The project declared conventional, as the user would in their own words. */
export function makeConventional(projectId: string, reason = 'test fixture: the user asked for a standard look'): void {
  writeDirection(projectId, { conventional: { reason }, at: new Date().toISOString() });
}

/** A passed review recorded for the canvas's current version. Call it after
 * the last edit: any later change makes it stale. */
export function passReview(canvasId: string): void {
  const canvas = getCanvas(canvasId);
  if (!canvas) throw new Error(`passReview: no canvas ${canvasId}`);
  const record: DirectionReviewRecord = {
    hash: canvasVersionHash(canvas), seed: FIXTURE_SEED, chosen: 0, at: new Date().toISOString(),
    answers: (['first-screen', 'signature', 'world', 'refused'] as const).map((id) => ({ id, pass: true })),
  };
  setCanvasDirectionReview(canvasId, record);
}
