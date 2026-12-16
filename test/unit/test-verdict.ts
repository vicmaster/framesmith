// The score never stands without the verdict: 100 can still be a design that
// failed its direction review. verdictOf says in a few words why a design is not
// ready, and every place that shows a score shows it.
//
// Usage: npx tsx test/unit/test-verdict.ts

import '../env.js';
import { buildEvaluateDirective, verdictOf } from '../../src/directive.js';
import { writeDirection, type Direction, type DirectionReviewRecord } from '../../src/direction.js';
import { evaluateCanvas, type EvaluationResult } from '../../src/evaluate.js';
import { parseAndExecute } from '../../src/operations.js';
import { evaluateProject } from '../../src/project-evaluate.js';
import { addVariant, createCanvas, getCanvas, listCanvases } from '../../src/scene-graph.js';
import { canvasVersionHash } from '../../src/version.js';
import { evalCacheKey } from '../../src/viewer/scores.js';
import { renderQualityPanel } from '../../src/viewer/pages/detail.js';
import { galleryKey, renderProjectPage } from '../../src/viewer/pages/project.js';
import { createProject, createWorkspace, ensureDefaultWorkspaceAndProject } from '../../src/workspaces.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

ensureDefaultWorkspaceAndProject();
const ws = createWorkspace('Acme');
const project = createProject(ws.id, 'Site')!;
const direction: Direction = {
  seed: '0123456789abcdef', chosen: 0, chosenBy: 'seed', at: '2026-12-15T00:00:00.000Z',
  candidates: [{ name: 'Chalk', world: 'w', thesis: 't', refuses: 'r', signature: 's', firstScreen: 'f', palette: { strategy: 'quiet', ground: '#22292C', ink: '#EFF2EC', accent: '#FF5B22' }, type: { display: 'sans', body: 'sans' } }],
};
writeDirection(project.id, direction);
const home = createCanvas('Home', project.id);
home.root.fill = '#22292C';
parseAndExecute(home.root, 'I("document", { type: "text", name: "headline", content: "See the design before your agent writes the code", fontSize: 40, color: "#EFF2EC" })', home);
const record = (failed: string[] = [], over: Partial<DirectionReviewRecord> = {}): DirectionReviewRecord => ({
  hash: canvasVersionHash(home), seed: direction.seed, chosen: 0, at: '2026-12-16T00:00:00.000Z',
  answers: ['first-screen', 'signature', 'world', 'refused'].map((id) => ({ id, pass: !failed.includes(id), ...(failed.includes(id) ? { note: 'weak' } : {}) })),
  ...over,
} as DirectionReviewRecord);
const review = (r?: DirectionReviewRecord) => { home.metadata = { ...home.metadata, directionReview: r }; };
const evaluate = () => evaluateCanvas(home, { mode: 'fast' });

// ── in words ────────────────────────────────────────────────────────────────
review();
let ev = await evaluate();
check('fixture: nothing but the review is open', ev.overallScore > 95 && buildEvaluateDirective(ev).blocking === 0, `${ev.overallScore} ${JSON.stringify(ev.issues.map((i) => i.message))}`);
check('not reviewed yet', verdictOf(ev).ready === false && verdictOf(ev).notReadyBecause === 'its direction review is still to do', JSON.stringify(verdictOf(ev)));
review(record(['signature', 'refused']));
ev = await evaluate();
check('failed, on which questions', verdictOf(ev).notReadyBecause === 'its direction review failed on the signature and the refused look', verdictOf(ev).notReadyBecause);
check('the summary gives no grade', !/Excellent|Overall quality/.test(ev.summary) && ev.summary.includes(`${ev.overallScore}/100`), ev.summary);
review(record([], { hash: 'sha256r:older' }));
check('given for an earlier version', /earlier version/.test(verdictOf(await evaluate()).notReadyBecause ?? ''));
review(record());
ev = await evaluate();
check('twin: passed is ready, with no reason', JSON.stringify(verdictOf(ev)) === '{"ready":true}');
check('open comments hold it, and the directive agrees', verdictOf(ev, 2).notReadyBecause === '2 open comments' && buildEvaluateDirective(ev, 2).directive.startsWith('NOT READY') && /get_feedback/.test(buildEvaluateDirective(ev, 2).directive), buildEvaluateDirective(ev, 2).directive);
check('so does a stress run', verdictOf(ev, 0, { warnings: 1, current: true }).notReadyBecause === '1 layout break in the stress test');
const plain = createCanvas('Old');
parseAndExecute(plain.root, 'I("document", { type: "text", content: "x", color: "#EEEEEE" })', plain);
const reasons = verdictOf(await evaluateCanvas(plain, { mode: 'fast' }), 1).notReadyBecause ?? '';
check('several reasons come together', /issues? to resolve/.test(reasons) && /no design direction/.test(reasons) && /1 open comment$/.test(reasons), reasons);

// ── where a score is shown ──────────────────────────────────────────────────
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
review(record(['signature']));
ev = await evaluate();
const panel = renderQualityPanel(ev, home);
check('the Quality tab says it beside the score', panel.includes('>Not ready</span>') && text(panel).includes('Its direction review failed on the signature.') && !panel.includes('At the bar'), text(panel).slice(0, 160));
let page = (await renderProjectPage(project.id, 3001))!;
check('the card and the header too', /class="score-chip score-chip--below"[^>]*>\d+ · review failed</.test(page) && page.includes('1 review open'), page.match(/<span class="score-chip[^/]*/)?.[0]);
const roll = await evaluateProject([home], new Map());
check('and the project roll-up, whose verdict agrees with its rows', roll.canvases[0].ready === false && /signature/.test(roll.canvases[0].notReadyBecause ?? '') && roll.verdict.startsWith('REVIEW') && roll.verdict.includes('1 screen(s) not yet presentable'), roll.verdict);

const before = evalCacheKey(home);
review(record());
check('a recorded review shows at once, though the design did not change', evalCacheKey(home) !== before);
const open = galleryKey(listCanvases(), project.id);
review({ ...record(), at: '2026-12-17T00:00:00.000Z' });
check('on an open project page too', galleryKey(listCanvases(), project.id) !== open);
review(record());
const empty = addVariant(home.id, 'empty').canvas;
const variantKey = evalCacheKey(empty);
review(record(['world']));
check('on its states as well', evalCacheKey(getCanvas(empty.id)!) !== variantKey);
check('a state names its base screen', /base screen's direction review failed on the world/.test(verdictOf(await evaluateCanvas(empty, { mode: 'fast' }) as EvaluationResult).notReadyBecause ?? ''));

review(record());
page = (await renderProjectPage(project.id, 3001))!;
check('twin: once it passes the card is quiet', !page.includes('review failed') && !page.includes('reviews open') && renderQualityPanel(await evaluate(), home).includes('>At the bar</span>'));
const other = (await renderProjectPage(plain.projectId, 3001))!;
check('a project without a direction is not marked card by card', !/score-chip[^>]*>\d+ · /.test(other));

console.log(allPass ? '\nALL CHECKS PASSED' : '\nSOME CHECKS FAILED');
process.exit(allPass ? 0 : 1);
