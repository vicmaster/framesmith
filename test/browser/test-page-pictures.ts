import '../env.js';
// The pictures a critique is sent must add up to the page: nothing missing,
// nothing twice, also on a page taller than Chrome draws in one piece. Each
// 100px band of the test page has its own colour, read back from the pictures.
//
// Usage: npx tsx test/browser/test-page-pictures.ts

import { cutPage, shutdown, takePagePictures, withPage, type PagePictures } from '../../src/screenshot.js';
import { renderToHtml } from '../../src/renderer.js';
import type { SceneNode } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const BAND = 100;
const color = (i: number) => `#${[(i * 37) % 256, (i * 91) % 256, 40 + (i % 200)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const bands = (count: number): SceneNode[] => Array.from({ length: count }, (_, i) => ({ id: `b${i}`, type: 'frame', width: '100%', height: BAND, fill: color(i) }));
const doc = (children: SceneNode[], width: number, height: number): SceneNode => ({ id: 'document', type: 'document', width, height, children });
const shoot = (root: SceneNode, width: number, height: number, artboardOnly?: boolean) => takePagePictures(renderToHtml(root, width, height), { width, height, artboardOnly });

/** The colour in the middle of every band, read down the pictures in order. */
const read = ({ pictures }: PagePictures) => withPage((page) => page.evaluate(async (pngs: string[], band: number) => {
  const colors: string[] = [];
  let top = 0;
  for (const png of pngs) {
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [1, img.height];
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    for (; colors.length * band + band / 2 < top + img.height;) {
      const [r, g, b] = ctx.getImageData(0, colors.length * band + band / 2 - top, 1, 1).data;
      colors.push(`#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
    }
    top += img.height;
  }
  return colors;
}, pictures, BAND));

try {
  for (const [name, count, width, screen] of [['a long page', 71, 1440, 900], ['a page of 30,000px', 300, 1440, 900], ['a long phone page', 40, 390, 844], ['an artboard as tall as its page', 71, 1440, 7100]] as const) {
    const shot = await shoot(doc(bands(count), width, screen), width, screen);
    const seen = await read(shot);
    const wrong = Array.from({ length: count }, (_, i) => i).filter((i) => seen[i] !== color(i));
    check(`${name}: the pictures add up to the page`, shot.height === count * BAND && seen.length === count && wrong.length === 0, `${shot.pictures.length} pictures, ${shot.height}px, ${wrong.length} bands wrong`);
  }

  // A child sized in percent of a fixed artboard keeps its size.
  const half = await shoot(doc([{ id: 'half', type: 'frame', width: '100%', height: '50%', fill: color(1) }], 1440, 900), 1440, 900);
  const colors = await read(half);
  check('a page that fits is drawn as it was', half.pictures.length === 1 && half.height === 900 && colors[0] === color(1) && colors[8] !== color(1), colors.join(' '));

  const first = await shoot(doc(bands(30), 1440, 900), 1440, 900, true);
  check('the artboard alone still reports the whole height', first.pictures.length === 1 && first.height === 3000 && (await read(first)).length === 9, `${first.height}px`);

  const cuts = (w: number, h: number) => cutPage(w, h).map((c) => c.height);
  check('a page a little over one picture stays whole', cuts(1440, 1200).length === 1, cuts(1440, 1200).join());
  check('no page takes more than eight', cuts(1440, 60_000).length === 8 && cuts(1440, 60_000).reduce((a, b) => a + b) === 60_000, cuts(1440, 60_000).join());
} finally {
  await shutdown();
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
