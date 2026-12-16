// Alternative text: an image node's alt reaches the rendered <img>, and
// canvas_evaluate warns about a picture that has none. alt: "" says the picture
// is decoration.
//
// Usage: npx tsx test/unit/test-picture-alt.ts

import '../env.js';
import { createCanvas } from '../../src/scene-graph.js';
import { evaluateCanvas } from '../../src/evaluate.js';
import { placePicture } from '../../src/image-gen.js';
import { parseAndExecute } from '../../src/operations.js';
import { renderToHtml } from '../../src/renderer.js';
import type { Canvas, SceneNode } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const SRC = 'https://example.com/a.png';
const canvasOf = (ops: string): Canvas => {
  const canvas = createCanvas('Alt');
  const results = parseAndExecute(canvas.root, ops, canvas);
  if (results.some((r) => !r.ok)) throw new Error(JSON.stringify(results));
  return canvas;
};
const html = (canvas: Canvas) => renderToHtml(canvas.root, 400, 300, canvas);
const image = (props: string) => `I("document", { type: "image", name: "Photo", src: "${SRC}", width: 100, height: 100${props ? `, ${props}` : ''} })`;

// ── rendering ───────────────────────────────────────────────────────────────
check('alt reaches the <img>', html(canvasOf(image('alt: "A mug on a table"'))).includes('alt="A mug on a table"'));
check('it is escaped', html(canvasOf(image(`alt: "A \\"large\\" mug & <saucer>"`))).includes('alt="A &quot;large&quot; mug &amp; &lt;saucer&gt;"'), html(canvasOf(image(`alt: "A \\"large\\" mug & <saucer>"`))).match(/<img[^>]*>/)?.[0]);
check('an empty alt is written: the picture is decoration', html(canvasOf(image('alt: ""'))).includes('alt=""'));
check('no alt, no attribute', !/<img[^>]* alt=/.test(html(canvasOf(image('')))));
check('alt is copy: a price in it is not a token', html(canvasOf(image('alt: "$49 mug"'))).includes('alt="$49 mug"'));
check('a list row\'s avatar is decoration beside its title', /<img[^>]* alt=""/.test(html(canvasOf(`I("document", { type: "list-row", title: "Ana", leading: { image: "${SRC}" } })`))));

// ── the check ───────────────────────────────────────────────────────────────
const evaluate = async (canvas: Canvas) => {
  const result = await evaluateCanvas(canvas, { mode: 'fast', categories: ['usability'] });
  return { found: result.issues.filter((i) => /alternative text/.test(i.message)), score: result.categories.find((c) => c.name === 'usability')!.score };
};
{
  const { found, score } = await evaluate(canvasOf(image('')));
  check('a picture without alt warns, on its node', found.length === 1 && found[0].severity === 'warning' && found[0].nodeName === 'Photo' && /alt: ""/.test(found[0].suggestion ?? ''), JSON.stringify(found));
  const many = await evaluate(canvasOf([1, 2, 3, 4].map(() => image('')).join('\n')));
  check('each one is named, and the score drops once', many.found.length === 4 && many.score === score && score === 90, `${score} ${many.score}`);
  const blank = await evaluate(canvasOf(image('alt: "   "')));
  check('spaces are not alternative text', blank.found.length === 1);
}
for (const [what, ops] of [
  ['a described picture', image('alt: "A mug"')],
  ['decoration', image('alt: ""')],
  ['an empty slot, which shows nothing', 'I("document", { type: "image", width: 100, height: 100 })'],
] as const) check(`twin: ${what} does not`, (await evaluate(canvasOf(ops))).found.length === 0);

// ── components ──────────────────────────────────────────────────────────────
{
  const canvas = createCanvas('Cards');
  canvas.components.card = { id: 'card', type: 'component', name: 'card', children: [{ id: 'p', type: 'image', name: 'photo', src: SRC, width: 100, height: 100 }] };
  const instance = (id: string, alt?: string): SceneNode => ({ id, type: 'instance', componentId: 'card', ...(alt === undefined ? {} : { overrides: { photo: { alt } } }) });
  canvas.root.children = [instance('one', 'A red mug'), instance('two')];
  const { found } = await evaluate(canvas);
  check('an instance describes its own picture with an override', found.length === 1 && found[0].nodeId === 'two' && html(canvas).includes('alt="A red mug"'), JSON.stringify(found));
}

// ── a new picture in the same place ─────────────────────────────────────────
{
  const canvas = canvasOf(`${image('alt: "A red mug"')}\n${image('alt: ""')}`);
  const [described, decoration] = canvas.root.children!;
  for (const node of [described, decoration]) placePicture(canvas.root, { image: node }, 'data:image/png;base64,BBBB');
  check('a generated picture does not keep the old one\'s description', described.alt === undefined && described.src!.endsWith('BBBB'));
  check('decoration stays decoration', decoration.alt === '');
}

console.log(allPass ? '\nALL CHECKS PASSED' : '\nSOME CHECKS FAILED');
process.exit(allPass ? 0 : 1);
