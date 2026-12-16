// The review file (src/review-file.ts): what goes into the page a reviewer
// opens, and what is accepted from the comments file that comes back.
//
// Usage: npx tsx test/unit/test-review-file.ts

import '../env.js';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { listFeedback } from '../../src/feedback.js';
import { parseAndExecute } from '../../src/operations.js';
import { buildReviewFile, importComments, readComments, readReviewFile, reviewCanvases, reviewFileName, saveReview, type ReviewData } from '../../src/review-file.js';
import { addVariant, archiveCanvas, createCanvas, getCanvas } from '../../src/scene-graph.js';
import { canvasVersionHash } from '../../src/version.js';
import { createProject, createWorkspace, ensureDefaultWorkspaceAndProject } from '../../src/workspaces.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}
const errorOf = (fn: () => unknown): string => { try { fn(); } catch (err) { return (err as Error).message; } return ''; };

ensureDefaultWorkspaceAndProject();
const ws = createWorkspace('Acme');
const project = createProject(ws.id, 'Ferry app')!;
const PNG = `data:image/png;base64,${'iVBORw0KGgo'.repeat(40)}`;

const home = createCanvas('Home', project.id);
parseAndExecute(home.root, `
I("document", { type: "text", name: "headline", content: "Cross the bay </script><b>now</b>", fontFamily: "sans", fontSize: 40, at: { mobile: { content: "Cross now" } } })
I("document", { type: "image", name: "photo", src: "${PNG}", alt: "A ferry", width: 100, height: 100 })`, home);
home.metadata = { ...home.metadata, feedback: [{ id: 'fb-private1', comment: 'internal remark', at: '2026-01-01T00:00:00.000Z' }] };
const empty = addVariant(home.id, 'copy-failed').canvas;
createCanvas('Blank', project.id);
const old = createCanvas('Old', project.id);
parseAndExecute(old.root, 'I("document", { type: "text", content: "old" })', old);
archiveCanvas(old.id);
const phone = createCanvas('Tickets', project.id);
phone.metadata = { surface: { type: 'mobile', device: 'iphone-390' } };
phone.root.width = 390; phone.root.height = 844;
parseAndExecute(phone.root, 'I("document", { type: "button", name: "buy", label: "Buy" })', phone);

// ── the page ────────────────────────────────────────────────────────────────
const canvases = reviewCanvases(project.id);
check('a project\'s review has its screens, each with its states after it', canvases.length === 3 && canvases.findIndex((c) => c.id === empty.id) === canvases.findIndex((c) => c.id === home.id) + 1 && canvases.some((c) => c.id === phone.id), canvases.map((c) => c.name).join(', '));

const { html } = await buildReviewFile(canvases, 'Ferry & co');
const json = html.match(/<script type="application\/json" id="review">(.*?)<\/script>/s)![1];
const data = JSON.parse(json) as ReviewData;
const screen = (id: string) => data.screens.find((s) => s.canvasId === id)!;
check('copy cannot close the script it sits in', html.split('</script>').length === 3 && !json.includes('<'));
check('a web page comes at three widths, a phone screen at its own', screen(home.id).sizes.map((s) => s.w).join() === '1440,768,390' && screen(phone.id).sizes.length === 1);
check('each width is drawn for itself', screen(home.id).sizes[0].html.includes('Cross the bay') && screen(home.id).sizes[2].html.includes('Cross now'));
check('a picture is in the file once', html.split(PNG).length === 2 && data.assets.filter((a) => a === PNG).length === 1);
check('it loads nothing: no request, no link out', !/(src|href)="https?:/.test(html) && !/url\(['"]?https?:/.test(html));
check('what the team wrote stays with the team', !html.includes('internal remark') && !html.includes(project.id));
check('the title is escaped', html.includes('<h1>Ferry &amp; co</h1>'));
check('a title makes the file name', reviewFileName('Ferry & Café') === 'ferry-cafe-review.html' && reviewFileName('日本') === '日本-review.html' && reviewFileName('🙂') === 'design-review.html', reviewFileName('Ferry & Café'));

const dir = mkdtempSync(join(tmpdir(), 'framesmith-review-'));
check('saved in a folder, or under the name given', saveReview('x', 'out', 'Ferry app', dir) === join(dir, 'out', 'ferry-app-review.html') && saveReview('y', join(dir, 'mine.html'), 'Ferry app', '/') === join(dir, 'mine.html') && readFileSync(join(dir, 'mine.html'), 'utf-8') === 'y');

check('a folder called x.html is still a folder, and a plain file is not one', (() => {
  mkdirSync(join(dir, 'x.html'));
  return saveReview('z', 'x.html', 'Ferry app', dir) === join(dir, 'x.html', 'ferry-app-review.html') && /is a file/.test(errorOf(() => saveReview('z', 'mine.html/../notes', 'T', (writeFileSync(join(dir, 'notes'), ''), dir))));
})());

// ── the comments file ───────────────────────────────────────────────────────
const headline = home.root.children![0];
const comment = (over: object = {}) => ({ id: 'fb-abc123def456', comment: 'Shorter, please', at: '2026-12-16T10:00:00.000Z', nodeId: headline.id, size: 'mobile', node: { type: 'text', name: 'headline', text: 'Cross now' }, ...over });
const file = (comments: unknown[], over: object = {}) => JSON.stringify({ framesmithReview: 1, reviewer: ' Ana\nRuiz ', screens: [{ canvasId: home.id, name: 'Home', versionHash: canvasVersionHash(home), comments }], ...over });
const saved: string[] = [];
const bring = (text: string) => importComments(readComments(text), getCanvas, (id) => saved.push(id));
{
  const result = bring(file([comment(), comment({ id: 'fb-whole0000000', nodeId: undefined, node: undefined, size: 'artboard', comment: 'Love it' })]));
  const entry = getCanvas(home.id)!.metadata!.feedback!.find((f) => f.id === 'fb-abc123def456')!;
  check('comments land on their canvas, with who and where', result.added === 2 && entry.by === 'Ana Ruiz' && entry.nodeId === headline.id && entry.size === 'mobile' && entry.node?.name === 'headline' && saved.join() === home.id, JSON.stringify(entry));
  check('the design has not changed since', result.canvases[0].changedSince === false);
  const again = bring(file([comment()]));
  check('the same file twice adds nothing', again.added === 0 && again.alreadyThere === 1 && saved.length === 1);

  headline.content = 'Edited';
  const later = bring(file([comment({ id: 'fb-gone00000000', nodeId: 'no-such-node' })]).replace(/"versionHash":"[^"]*"/, '"versionHash":"sha256r:old"'));
  check('a comment on a node that is gone stays, marked', later.canvases[0].changedSince === true && listFeedback(getCanvas(home.id)!).find((f) => f.id === 'fb-gone00000000')?.orphaned === true);
  const other = bring(JSON.stringify({ framesmithReview: 1, screens: [{ canvasId: 'elsewhere', name: 'Another app', comments: [comment()] }] }));
  check('a screen this store does not have is named', other.added === 0 && other.notHere?.[0] === 'Another app');
}
{
  const odd = bring(file([
    comment({ id: '../../x', comment: 'bad id' }), comment({ id: 'fb-date0000000', at: 'never' }), comment({ id: 'fb-long0000000', comment: 'x'.repeat(9000), node: { type: 5, name: ['a'], text: 'y'.repeat(500) } }),
    comment({ comment: '   ' }), comment({ comment: 7 }), null, 'text',
  ]));
  const entries = getCanvas(home.id)!.metadata!.feedback!.slice(-3);
  check('bad fields are dropped or cut, empty comments skipped', odd.added === 3 && entries.every((e) => /^fb-[\w-]+$/.test(e.id) && !Number.isNaN(Date.parse(e.at)) && e.comment.length <= 4000 && (e.node?.text?.length ?? 0) <= 80 && typeof e.node?.type === 'string'), JSON.stringify(entries).slice(0, 300));
  check('anything else is refused in plain words', ['nonsense', '{}', '[]', '{"framesmithReview":2,"screens":[]}'].every((t) => /comments file/.test(errorOf(() => readComments(t)))));
  bring(file(['constructor', '__proto__', 'w1024', 'huge'].map((size, i) => comment({ id: `fb-size0000${i}`, size }))));
  check('only a width the page offers is kept', getCanvas(home.id)!.metadata!.feedback!.slice(-4).map((e) => e.size ?? '-').join() === '-,-,w1024,-');
  check('a file saved with a byte-order mark reads', readComments(`\uFEFF${file([])}`).reviewer === 'Ana Ruiz');
  check('more words than an agent can take in are refused', /100,000/.test(errorOf(() => readComments(file(Array.from({ length: 30 }, () => comment({ comment: 'x'.repeat(4000) })))))));
  check('so is a flood', /500/.test(errorOf(() => readComments(file(Array.from({ length: 501 }, () => comment()))))));
  writeFileSync(join(dir, 'ana.json'), file([]));
  check('read from disk, or said to be missing', readReviewFile('ana.json', dir).reviewer === 'Ana Ruiz' && /not found/.test(errorOf(() => readReviewFile('nope.json', dir))));
}

console.log(allPass ? '\nALL CHECKS PASSED' : '\nSOME CHECKS FAILED');
process.exit(allPass ? 0 : 1);
