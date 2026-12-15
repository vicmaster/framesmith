import '../env.js';
/**
 * Phase 13 — structured critique closed loop. Drives runReviseLoop with STUBBED
 * judge + reviser (no network, no Chrome) on a real persisted canvas, asserting
 * the stop reasons, the no-improvement revert, verdict stamping + build log, and
 * the apply-error guard. Run with: npx tsx test/unit/test-critique.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas, touchCanvas } from '../../src/scene-graph.js';
import { parseAndExecute } from '../../src/operations.js';
import { runReviseLoop, type ReviseLoopDeps } from '../../src/critique.js';
import { withVerdict, RUBRIC_AXES, type LLMJudgeResult, type Rubric } from '../../src/llm-judge.js';
import type { Canvas } from '../../src/types.js';
import { readBuildLog } from '../../src/repo-store.js';
import { onePicture } from '../one-picture.js';

let passed = 0, failed = 0;
function assert(cond: boolean, label: string) {
  if (cond) { console.log(`  ✓ ${label}`); passed++; }
  else { console.log(`  ✗ ${label}`); failed++; }
}

// Build a verdict from per-axis scores (missing → 4); floor 3.
function verdict(scores: Partial<Record<string, number>>, model = 'stub'): LLMJudgeResult {
  const rubric = {} as Rubric;
  for (const a of RUBRIC_AXES) rubric[a] = { score: scores[a] ?? 4, rationale: '' };
  const mean = RUBRIC_AXES.reduce((s, a) => s + rubric[a].score, 0) / RUBRIC_AXES.length;
  return withVerdict({ provider: 'anthropic', model, rubric, score: Math.round((mean / 5) * 100), summary: '', suggestions: [], saw: { width: 1440, height: 900, pictures: 1 } }, 3);
}

function freshCanvas() {
  const canvas = createCanvas('Revise me');
  parseAndExecute(canvas.root, `page=I("document",{type:"frame",width:600,layout:"vertical"})\nt=I(page,{type:"text",content:"Hi",fontSize:16})`);
  const textId = canvas.root.children![0].children![0].id;
  return { canvas, textId };
}

// A judge that returns queued verdicts in order; a reviser returning fixed ops.
function deps(canvas: Canvas, queue: LLMJudgeResult[], ops: string, spy?: { revised: number }): ReviseLoopDeps {
  let i = 0;
  return {
    read: () => canvas,
    render: async () => onePicture('PNGSTUB'),
    judge: async () => queue[Math.min(i++, queue.length - 1)],
    revise: async () => { if (spy) spy.revised++; return ops; },
  };
}

async function main() {
  // 1. improves → passes
  {
    console.log('\n── improves → passes ──');
    const { canvas, textId } = freshCanvas();
    const r = await runReviseLoop({ maxIter: 2 },
      deps(canvas, [verdict({ variety: 2 }), verdict({})], `U("${textId}", { fontSize: 40 })`));
    assert(r.stoppedReason === 'passed', 'stops with reason "passed"');
    assert(r.iterations.length === 1, 'one revise pass recorded');
    assert(canvas.root.children![0].children![0].fontSize === 40, 'op was applied (fontSize 40)');
    assert(canvas.metadata?.critique?.overall === 80 && canvas.metadata.critique.needsRevision === false, 'verdict stamped (overall 80, not needs-revision)');
    const log = readBuildLog(canvas.projectId);
    assert(log.some((e) => e.canvasId === canvas.id && e.critiqueOverall === 80 && e.needsRevision === false), 'compact verdict in build log');
  }

  // 2. no improvement → revert
  {
    console.log('\n── no improvement → revert ──');
    const { canvas, textId } = freshCanvas();
    const r = await runReviseLoop({ maxIter: 2 },
      deps(canvas, [verdict({ variety: 2 }), verdict({ variety: 2 })], `U("${textId}", { fontSize: 99 })`));
    assert(r.stoppedReason === 'no-improvement', 'stops with reason "no-improvement"');
    assert((r.iterations[0] as any).reverted === true, 'pass marked reverted');
    assert(canvas.root.children![0].children![0].fontSize === 16, 'regressing edit reverted (fontSize back to 16)');
  }

  // 3. cap (max-iterations)
  {
    console.log('\n── cap (max-iterations) ──');
    const { canvas, textId } = freshCanvas();
    const r = await runReviseLoop({ maxIter: 2 },
      deps(canvas, [verdict({ variety: 2 }), verdict({ variety: 2, hierarchy: 5, execution: 5 }), verdict({ variety: 2, hierarchy: 5, execution: 5, specificity: 5 })],
        `U("${textId}", { fontSize: 30 })`));
    assert(r.stoppedReason === 'max-iterations', 'stops at the iteration cap');
    assert(r.iterations.length === 2, 'exactly maxIter passes recorded');
    assert(r.finalVerdict.needsRevision === true, 'final still needs revision (variety stuck)');
  }

  // 4. already passes initially → no revise call
  {
    console.log('\n── already passing ──');
    const { canvas } = freshCanvas();
    const spy = { revised: 0 };
    const r = await runReviseLoop({ maxIter: 2 }, deps(canvas, [verdict({})], 'noop', spy));
    assert(r.stoppedReason === 'passed', 'passing canvas stops immediately');
    assert(r.iterations.length === 0 && spy.revised === 0, 'reviser never called');
    assert(canvas.metadata?.critique?.overall === 80, 'verdict still stamped on a passing canvas');
  }

  // 5. reviser returns no ops
  {
    console.log('\n── no-ops ──');
    const { canvas } = freshCanvas();
    const r = await runReviseLoop({ maxIter: 2 }, deps(canvas, [verdict({ variety: 2 })], '   '));
    assert(r.stoppedReason === 'no-ops', 'stops when reviser returns no ops');
  }

  // 6. malformed ops → apply-error + revert
  {
    console.log('\n── apply-error ──');
    const { canvas } = freshCanvas();
    const before = JSON.stringify(canvas.root);
    let renders = 0;
    const r = await runReviseLoop({ maxIter: 2 },
      { ...deps(canvas, [verdict({ variety: 2 }), verdict({})], `U("does-not-exist", { fontSize: 40 })`), render: async () => { renders++; return onePicture('PNGSTUB'); } });
    assert(r.stoppedReason === 'apply-error', 'a failing op stops with "apply-error"');
    assert(renders === 1, 'a failing op is never rendered or judged');
    assert(JSON.stringify(canvas.root) === before, 'canvas reverted unchanged after a bad op');
  }

  // 7. Phase 34 FR-A3 — a pass is tried on a copy. Whatever ends a step, and
  // whatever another tool did to the canvas meanwhile, the canvas holds the last
  // accepted state plus that edit. A cancel reaches the loop as a rejected step.
  const STEPS = ['first render', 'first judge', 'revise', 'second render', 'second judge'] as const;
  const onDisk = (id: string) => readFileSync(join(process.env.FRAMESMITH_HOME!, 'canvases', `${id}.json`), 'utf-8');
  for (const at of STEPS) {
    for (const edited of [false, true]) {
      console.log(`\n── the ${at} fails${edited ? ', canvas edited during it' : ''} ──`);
      const { canvas, textId } = freshCanvas();
      const page = canvas.root.children![0];
      const before = structuredClone(canvas.root);
      const steps: string[] = [];
      const rendered: unknown[] = [];
      const step = <T>(name: (typeof STEPS)[number], value: T): T => {
        steps.push(name);
        assert(canvas.root.children![0].children![0].fontSize === 16, `no unjudged op on the canvas during the ${name}`);
        if (name !== at) return value;
        if (edited) { canvas.root.children![0].name = 'edited meanwhile'; touchCanvas(canvas.id); }
        throw new Error(`${name} broke`);
      };
      let outcome = '';
      try {
        const r = await runReviseLoop({ maxIter: 2 }, {
          read: () => canvas,
          render: async ({ root }) => { rendered.push(root.children![0].children![0].fontSize); return step(rendered.length === 1 ? 'first render' : 'second render', onePicture('PNGSTUB')); },
          judge: async () => (steps.includes('first judge') ? step('second judge', verdict({})) : step('first judge', verdict({ variety: 2 }))),
          revise: async () => step('revise', `U("${textId}", { fontSize: 40 })`),
        });
        outcome = `${r.stoppedReason}: ${(r.iterations[0] as { error?: string }).error}`;
      } catch (err) { outcome = (err as Error).message; }
      assert(outcome === (at === 'revise' ? 'reviser-error: reviser failed: revise broke' : `${at} broke`), `reported (${outcome})`);
      assert(steps.at(-1) === at && steps.length === STEPS.indexOf(at) + 1, `nothing starts after it (${steps.join(', ')})`);
      assert(rendered.join() === (STEPS.indexOf(at) >= 3 ? '16,40' : '16'), `the second render gets the revised tree (${rendered.join()})`);
      if (edited) before.children![0].name = 'edited meanwhile';
      assert(JSON.stringify(canvas.root) === JSON.stringify(before) && page === canvas.root.children![0], 'the canvas is its old self, plus the edit if there was one');
      assert(!edited || (onDisk(canvas.id).includes('edited meanwhile') && !/"fontSize": ?40/.test(onDisk(canvas.id))), 'the file has the edit and no unjudged op');
      const judged = STEPS.indexOf(at) > 1;
      assert(canvas.metadata?.critique?.overall === (judged ? verdict({ variety: 2 }).score : undefined), judged ? 'only the first verdict is stamped' : 'no verdict is stamped');
    }
  }

  // 8. The same edit, when the pass is rejected or accepted on its score.
  for (const [during, result] of [['revise', 'no-improvement'], ['second judge', 'no-improvement'], ['revise', 'passed'], ['second judge', 'passed']] as const) {
    console.log(`\n── edited during the ${during}, then ${result} ──`);
    const { canvas, textId } = freshCanvas();
    const edit = (step: string) => { if (step === during) canvas.root.children![0].name = 'edited meanwhile'; };
    let judged = 0;
    const r = await runReviseLoop({ maxIter: 1 }, {
      read: () => canvas,
      render: async () => onePicture('PNGSTUB'),
      judge: async () => { if (++judged === 1) return verdict({ variety: 2 }); edit('second judge'); return verdict(result === 'passed' ? {} : { variety: 2 }); },
      revise: async () => { edit('revise'); return `U("${textId}", { fontSize: 40 })`; },
    });
    assert(r.stoppedReason === result, `stops with "${result}"`);
    assert(canvas.root.children![0].children![0].fontSize === (result === 'passed' ? 40 : 16), result === 'passed' ? 'the pass is on the canvas' : 'the pass is dropped');
    assert(canvas.root.children![0].name === 'edited meanwhile', 'the other edit is kept');
  }

  // 9. The node a pass edits is deleted while the pass is judged.
  {
    console.log('\n── target deleted during the second judge ──');
    const { canvas, textId } = freshCanvas();
    let judged = 0;
    const r = await runReviseLoop({ maxIter: 2 }, {
      read: () => canvas,
      render: async () => onePicture('PNGSTUB'),
      judge: async () => { if (++judged === 1) return verdict({ variety: 2 }); canvas.root.children![0].children = []; return verdict({}); },
      revise: async () => `U("document", { gap: 7 })\nU("${textId}", { fontSize: 40 })`,
    });
    assert(r.stoppedReason === 'apply-error' && String((r.iterations[0] as { error?: string }).error).startsWith('ops did not apply: '), 'stops with "apply-error" and says why');
    assert(canvas.root.gap !== 7 && canvas.root.children![0].children!.length === 0, 'none of the script is applied, the delete stands');
    assert(r.finalVerdict.needsRevision && canvas.metadata?.critique?.needsRevision === true, 'the verdict is still the one for the old design');
  }

  // 10. Two loops on one canvas: one fails, the other's accepted pass stays.
  for (const failsFirst of [true, false]) {
    console.log(`\n── two loops, the failing one ends ${failsFirst ? 'first' : 'last'} ──`);
    const { canvas, textId } = freshCanvas();
    const loop = (ops: string) => {
      let finish!: (v: LLMJudgeResult) => void;
      let fail!: (e: Error) => void;
      let ready!: () => void;
      const waiting = new Promise<void>((done) => { ready = done; });
      let judged = 0;
      const run = runReviseLoop({ maxIter: 1 }, {
        read: () => canvas,
        render: async () => onePicture('PNGSTUB'),
        judge: () => (++judged === 1 ? Promise.resolve(verdict({ variety: 2 })) : new Promise((res, rej) => { finish = res; fail = rej; ready(); })),
        revise: async () => ops,
      }).then((r) => r.stoppedReason, (e) => (e as Error).message);
      return { run, waiting, finish: () => finish(verdict({})), fail: () => fail(new Error('cancelled')) };
    };
    const a = loop(`U("${textId}", { fontSize: 40 })`);
    const b = loop(`U("${textId}", { fontWeight: 700 })`);
    await Promise.all([a.waiting, b.waiting]);
    if (failsFirst) { a.fail(); await a.run; b.finish(); } else { b.finish(); await b.run; a.fail(); }
    const text = () => canvas.root.children![0].children![0];
    assert((await a.run) === 'cancelled' && (await b.run) === 'passed', 'one cancelled, one passed');
    assert(text().fontWeight === 700 && text().fontSize === 16, 'the canvas has exactly the accepted pass');
  }

  // 11. Each accepted pass builds on the one before; a later failure keeps it.
  {
    console.log('\n── second pass fails after an accepted one ──');
    const { canvas, textId } = freshCanvas();
    const queue = [verdict({ variety: 2 }), verdict({ variety: 2, hierarchy: 5 })];
    let revised = 0;
    let error = '';
    await runReviseLoop({ maxIter: 3 }, {
      read: () => canvas,
      render: async () => onePicture('PNGSTUB'),
      judge: async () => { const v = queue.shift(); if (!v) throw new Error('cancelled'); return v; },
      revise: async () => `U("${textId}", { fontSize: ${[40, 50][revised++]} })`,
    }).catch((err: Error) => { error = err.message; });
    assert(error === 'cancelled' && revised === 2, 'the second pass was cancelled');
    assert(canvas.root.children![0].children![0].fontSize === 40 && /"fontSize": ?40/.test(onDisk(canvas.id)), 'the accepted pass stays, in memory and on disk');
  }

  // 12. The canvas is read again after every step: a reload hands the loop a new
  // object each time (a pull, a viewer comment), and only the last one counts.
  {
    console.log('\n── reloaded during every step ──');
    const { canvas: first, textId } = freshCanvas();
    let now = first;
    const seen: Canvas[] = [first];
    const reload = (step: string) => {
      now = structuredClone(now);
      now.root.children![0].name = `${now.root.children![0].name ?? ''}|${step}`;
      now.variables = { colors: { step } };
      seen.push(now);
    };
    const rendered: string[] = [];
    let judged = 0;
    const r = await runReviseLoop({ maxIter: 1 }, {
      read: () => now,
      render: async (c) => { rendered.push(`${c.root.children![0].children![0].fontSize} ${c.root.children![0].name} ${JSON.stringify(c.variables)}`); reload(`render${rendered.length}`); return onePicture('PNGSTUB'); },
      judge: async () => { reload(`judge${++judged}`); return judged === 1 ? verdict({ variety: 2 }) : verdict({}); },
      revise: async ({ sceneGraph }) => { assert(sceneGraph.includes('|render1|judge1'), 'the reviser gets the tree as it is now'); reload('revise'); return `U("${textId}", { fontSize: 40 })`; },
    });
    const frame = now.root.children![0];
    assert(r.stoppedReason === 'passed', 'the pass is accepted');
    assert(/^40 \S*\|render1\|judge1\|revise \{"colors":\{"step":"revise"\}\}$/.test(rendered[1]), `the trial is rendered on the canvas as it is then (${rendered[1]})`);
    assert(frame.name!.endsWith('|render1|judge1|revise|render2|judge2') && frame.children![0].fontSize === 40, 'the pass lands on the newest copy');
    assert(now.metadata?.critique?.overall === 80, 'and so does the verdict');
    assert(seen.slice(0, -1).every((c) => c.root.children![0].children![0].fontSize === 16), 'no older copy is changed by it');
  }

  // 13. The canvas is gone when a step returns.
  for (const at of ['start', 'judge1', 'revise', 'judge2']) {
    console.log(`\n── gone after ${at} ──`);
    const { canvas, textId } = freshCanvas();
    let gone = at === 'start';
    let judged = 0;
    let error = '';
    const logged = () => readBuildLog(canvas.projectId).filter((e) => e.canvasId === canvas.id && e.critiqueOverall !== undefined).length;
    await runReviseLoop({ maxIter: 1 }, {
      read: () => (gone ? undefined : canvas),
      render: async () => onePicture('PNGSTUB'),
      judge: async () => { if (at === `judge${++judged}`) gone = true; return judged === 1 ? verdict({ variety: 2 }) : verdict({}); },
      revise: async () => { if (at === 'revise') gone = true; return `U("${textId}", { fontSize: 40 })`; },
    }).catch((err: Error) => { error = err.message; });
    assert(error.includes('no longer available'), `rejects (${error})`);
    assert(canvas.root.children![0].children![0].fontSize === 16, 'nothing is applied');
    assert(logged() === (at === 'revise' || at === 'judge2' ? 1 : 0), 'no verdict is logged after it went');
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}
main();
