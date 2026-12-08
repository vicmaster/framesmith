// Phase 34 slice C in Chrome: a generated picture is compressed for its slot
// (FR-C6), and an image's corner radius clips the picture (FR-C2).
//
// Usage: npx tsx test/browser/test-image-encode.ts

import '../env.js';
import { expandTree } from '../../src/expand.js';
import { encodePicture, type Size } from '../../src/image-gen.js';
import { renderToHtml } from '../../src/renderer.js';
import { createCanvas, insertNode } from '../../src/scene-graph.js';
import { shutdown, takeScreenshot, withPage } from '../../src/screenshot.js';
import type { SceneNode } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra && !cond ? ` — ${extra}` : ''}`);
}

/** A picture drawn in Chrome: red on the left half, the right half clear or blue. */
async function draw({ width, height }: Size, type: string, right = '#0000ff'): Promise<Buffer> {
  const url = await withPage((page) => page.evaluate(`(function () {
    var c = document.createElement('canvas'); c.width = ${width}; c.height = ${height};
    var x = c.getContext('2d');
    x.fillStyle = '#ff0000'; x.fillRect(0, 0, ${width / 2}, ${height});
    if (${JSON.stringify(right)}) { x.fillStyle = ${JSON.stringify(right)}; x.fillRect(${width / 2}, 0, ${width / 2}, ${height}); }
    return c.toDataURL(${JSON.stringify(type)});
  })()`)) as string;
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
}
/** Pixels of a picture at fractions of its width and height. */
const pixels = (src: string, points: [number, number][]) => withPage((page) => page.evaluate(`(async function () {
  var i = new Image(); i.src = ${JSON.stringify(src)}; await i.decode();
  var c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
  var x = c.getContext('2d'); x.drawImage(i, 0, 0);
  return { width: c.width, height: c.height, colors: ${JSON.stringify(points)}.map(function (p) { return Array.from(x.getImageData(Math.floor(p[0] * (c.width - 1)), Math.floor(p[1] * (c.height - 1)), 1, 1).data).slice(0, 3); }) };
})()`)) as Promise<{ width: number; height: number; colors: number[][] }>;
const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 12);

for (const [what, from, slot, want] of [
  ['a card', { width: 1536, height: 1024 }, { width: 368, height: 200 }, { width: 736, height: 491 }],
  ['a tall slot', { width: 1024, height: 1536 }, { width: 200, height: 400 }, { width: 533, height: 800 }],
  ['a wide picture in a tall slot', { width: 1536, height: 1024 }, { width: 200, height: 400 }, { width: 1200, height: 800 }],
  ['a slot larger than the picture', { width: 300, height: 200 }, { width: 900, height: 600 }, { width: 300, height: 200 }],
  ['a full-width slot', { width: 3000, height: 2000 }, { width: 1440, height: 600 }, { width: 1600, height: 1067 }],
  ['a tiny slot', { width: 1024, height: 1024 }, { width: 16, height: 16 }, { width: 32, height: 32 }],
] as const) {
  const made = await encodePicture(await draw(from, 'image/png'), slot);
  const seen = await pixels(made.src, [[0.1, 0.5], [0.9, 0.5]]);
  check(`${what}: ${want.width} by ${want.height}`, made.width === want.width && made.height === want.height && seen.width === want.width && seen.height === want.height, JSON.stringify({ ...made, src: '', seen }));
  check(`${what}: a JPEG, whole, with its real size in bytes`, made.src.startsWith('data:image/jpeg;base64,/9j/') && made.bytes === Buffer.from(made.src.split(',')[1], 'base64').length && near(seen.colors[0], [255, 0, 0]) && near(seen.colors[1], [0, 0, 255]), JSON.stringify(seen));
}
{
  // Quality 80: what Chrome itself makes of the same picture at 0.8, not at 0.7 or 0.9.
  const noise = await withPage((page) => page.evaluate(`(function () {
    var c = document.createElement('canvas'); c.width = c.height = 200; var x = c.getContext('2d');
    for (var i = 0; i < 200; i += 4) for (var j = 0; j < 200; j += 4) { x.fillStyle = 'rgb(' + (i * 7 % 256) + ',' + (j * 13 % 256) + ',' + ((i + j) * 5 % 256) + ')'; x.fillRect(i, j, 4, 4); }
    return [c.toDataURL('image/png'), 0.7, 0.8, 0.9].map(function (q, n) { return n ? c.toDataURL('image/jpeg', q).length : q; });
  })()`)) as [string, number, number, number];
  const made = await encodePicture(Buffer.from(noise[0].split(',')[1], 'base64'), { width: 100, height: 100 });
  check('JPEG quality is 80', made.src.length === noise[2] && noise[1] < noise[2] && noise[2] < noise[3], `${made.src.length} of ${noise.slice(1).join()}`);
}
for (const type of ['image/jpeg', 'image/webp']) {
  const made = await encodePicture(await draw({ width: 400, height: 200 }, type), { width: 100, height: 50 });
  check(`${type} is read too`, made.width === 200 && made.height === 100);
}
{
  const made = await encodePicture(await draw({ width: 400, height: 200 }, 'image/png', ''), { width: 200, height: 100 });
  const { colors } = await pixels(made.src, [[0.9, 0.5]]);
  check('what is clear becomes white, not black', near(colors[0], [255, 255, 255]), JSON.stringify(colors));
  for (const [what, bytes] of [['text', 'not a picture'], ['HTML', '<html><script>1</script></html>'], ['a cut-off PNG', (await draw({ width: 400, height: 200 }, 'image/png')).subarray(0, 60)]] as const) {
    const said = await encodePicture(Buffer.from(bytes), { width: 100, height: 100 }).then(() => 'accepted', (err: Error) => err.message);
    if (what === 'a cut-off PNG') {
      const whole = await draw({ width: 400, height: 200 }, 'image/png');
      const late = await encodePicture(whole.subarray(0, whole.length - 20), { width: 100, height: 100 }).then(() => 'accepted', (err: Error) => err.message);
      check('a PNG missing only its last bytes is refused', late.includes('not a whole picture'), late);
    }
    check(`${what} is refused`, said.includes('not a whole picture Chrome can read'), said);
  }
}

// ---- Corners ----
{
  const red = `data:image/png;base64,${(await draw({ width: 100, height: 100 }, 'image/png', '#ff0000')).toString('base64')}`;
  const corner = async (props: Partial<SceneNode>) => {
    const c = createCanvas('corner');
    Object.assign(c.root, { width: 100, height: 100, fill: '#ffffff' });
    insertNode(c.root, c.root.id, { type: 'image', src: red, width: 100, height: 100, ...props });
    const shot = await takeScreenshot(renderToHtml(expandTree(c.root, c).root, 100, 100, c), { width: 100, height: 100, scale: 1 });
    return (await pixels(`data:image/png;base64,${shot}`, [[0.02, 0.02], [0.98, 0.98], [0.5, 0.5]])).colors.map((color) => (near(color, [255, 0, 0]) ? 'picture' : near(color, [255, 255, 255]) ? 'page' : color.join())).join();
  };
  for (const [what, props, want] of [
    ['a radius clips the picture', { cornerRadius: 40 }, 'page,page,picture'],
    ['one corner only', { cornerRadius: [40, 0, 0, 0] }, 'page,picture,picture'],
    ['no radius, no clipping', {}, 'picture,picture,picture'],
    ['a radius of 0', { cornerRadius: 0 }, 'picture,picture,picture'],
    ['overflow set by hand is kept', { cornerRadius: 40, overflow: 'visible' }, 'picture,picture,picture'],
  ] as const) check(what, (await corner(props as Partial<SceneNode>)) === want, await corner(props as Partial<SceneNode>));
}

await shutdown();
console.log(allPass ? '\nAll image-encode checks passed.' : '\nSOME TESTS FAILED');
process.exit(allPass ? 0 : 1);
