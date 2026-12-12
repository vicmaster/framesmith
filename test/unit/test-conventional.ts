import '../env.js';
// Phase 36 slice A — a project the user declared conventional stands in for a
// direction: it is stored beside rolled directions, read back as its own kind,
// satisfies no-direction and default-look on every canvas, asks for no review,
// leaves every other check in force, and moves with canvas_bind like a
// direction does.
//
// Usage: npx tsx test/unit/test-conventional.ts

import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas } from '../../src/scene-graph.js';
import { createWorkspace, createProject } from '../../src/workspaces.js';
import { evaluateCanvas } from '../../src/evaluate.js';
import { buildEvaluateDirective } from '../../src/directive.js';
import { getDirection, writeDirection, readDirections, moveDirectionsToRepo, isConventional } from '../../src/direction.js';
import { giveDirection, makeConventional } from '../direction-fixture.js';
import type { Canvas, DesignVariables } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const ws = createWorkspace('Conventional');

/** A plain product canvas in the warm-paper look: cream ground, serif display. */
function warmCanvas(projectId: string, extra = ''): Canvas {
  const canvas = createCanvas(`warm ${extra}`, projectId, { width: 1200, height: 800 });
  const vars: DesignVariables = {
    colors: { 'bg-primary': '#FDF5F2', 'text-primary': '#2A211C', accent: '#BA5830' },
    typography: { display: { fontFamily: 'Fraunces', fontSize: 48 }, body: { fontFamily: 'Inter', fontSize: 16 } },
  };
  canvas.variables = vars;
  canvas.root.fill = '$bg-primary';
  canvas.root.children = [{ id: 'title', type: 'text', content: 'Orders', fontFamily: 'Fraunces', fontSize: 48, letterSpacing: -1, fill: '$text-primary' }];
  return canvas;
}
const tells = (issues: { tell?: string }[]) => issues.flatMap((i) => (i.tell === 'no-direction' || i.tell === 'default-look' ? [i.tell] : []));

// ---- Storage -----------------------------------------------------------------
{
  const p = createProject(ws.id, 'Stored')!;
  makeConventional(p.id, '"a normal settings page"');
  const got = getDirection(p.id);
  check('a conventional record reads back as conventional, not as a direction', got.conventional?.conventional.reason === '"a normal settings page"' && got.direction === undefined);
  const entry = readDirections().entries[p.id];
  check('...stored in directions.json under the project id', !!entry && isConventional(entry));
  giveDirection(p.id);
  check('rolling a direction replaces it', getDirection(p.id).direction !== undefined && getDirection(p.id).conventional === undefined);
  makeConventional(p.id);
  writeDirection(p.id, null);
  check('clear removes it', getDirection(p.id).conventional === undefined && getDirection(p.id).direction === undefined);
}

// ---- The gate ----------------------------------------------------------------
{
  const bare = createProject(ws.id, 'Bare')!;
  const before = await evaluateCanvas(warmCanvas(bare.id, 'bare'), { mode: 'fast' });
  check('fixture: with no direction, a warm-paper product canvas gets both tells', tells(before.issues).sort().join() === 'default-look,no-direction', tells(before.issues).join());

  const conv = createProject(ws.id, 'Conventional')!;
  makeConventional(conv.id, '"keep it standard"');
  const canvas = warmCanvas(conv.id, 'conv');
  const r = await evaluateCanvas(canvas, { mode: 'fast' });
  check('in a conventional project neither tell fires', tells(r.issues).length === 0, tells(r.issues).join());
  check('...directionReview says conventional, with the reason, gating nothing', r.directionReview?.status === 'conventional' && r.directionReview.gates === false && r.directionReview.reason === '"keep it standard"');
  check('...no face warning (there are no direction faces to compare)', !r.issues.some((i) => /not one of its direction's faces/.test(i.message)));
  const d = buildEvaluateDirective(r);
  check('fixture: nothing else blocks', d.blocking === 0, r.issues.filter((i) => i.severity !== 'info').map((i) => i.message).join(' | '));
  check('...so it is READY without a review', d.ready === true, d.directive.slice(0, 200));
  check('...and the directive never asks for a review', !/direction review|Review the build against/.test(d.directive));

  // Every other check still applies: a type scale that jumps 48px → 12px still flags.
  canvas.root.children!.push({ id: 'tiny', type: 'text', content: 'fine print', fill: '$text-primary', fontSize: 12 });
  const other = await evaluateCanvas(canvas, { mode: 'fast' });
  check('every other check still applies (a broken type scale still blocks)', other.issues.some((i) => i.category === 'typography' && i.severity === 'warning') && buildEvaluateDirective(other).ready === false);
}

// ---- canvas_bind moves it ------------------------------------------------------
{
  const p = createProject(ws.id, 'Moving')!;
  makeConventional(p.id, '"standard"');
  const repo = mkdtempSync(join(tmpdir(), 'framesmith-conventional-repo-'));
  const moved = moveDirectionsToRepo(repo, new Map([[p.id, 'repo-moved']]));
  const file = JSON.parse(readFileSync(join(repo, 'directions.json'), 'utf-8'));
  check('canvas_bind moves a conventional record like a direction', moved.moved === 1 && file['repo-moved']?.conventional?.reason === '"standard"');
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
