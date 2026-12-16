// What becomes of a picture too large for a tool's answer: a JPEG, smaller only
// if it must be, with a note that says which.
//
// Usage: npx tsx test/browser/test-answer-pictures.ts

import '../env.js';
import { pictureParts } from '../../src/answer-pictures.js';
import { shutdown, withPage } from '../../src/screenshot.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra && !cond ? ` — ${extra}` : ''}`);
}

/** A PNG of noise on its left half; the right half stays clear. */
const picture = (width: number, height: number) => withPage((page) => page.evaluate(`(function () {
  var c = document.createElement('canvas'); c.width = ${width}; c.height = ${height};
  var x = c.getContext('2d'); var d = x.createImageData(${width / 2}, ${height});
  for (var i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : Math.random() * 255;
  x.putImageData(d, 0, 0);
  return c.toDataURL('image/png').split(',')[1];
})()`)) as Promise<string>;
const look = (part: { data?: string; mimeType?: string }) => withPage((page) => page.evaluate(`(async function () {
  var i = new Image(); i.src = 'data:${part.mimeType};base64,${part.data}'; await i.decode();
  var c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
  var x = c.getContext('2d'); x.drawImage(i, 0, 0);
  return { width: c.width, height: c.height, right: Array.from(x.getImageData(Math.floor(c.width * 0.9), 5, 1, 1).data) };
})()`)) as Promise<{ width: number; height: number; right: number[] }>;
type Part = { type: string; data?: string; mimeType?: string; text?: string };

const large = await picture(800, 600);
const small = await picture(40, 30);

{
  const [jpeg, note] = await pictureParts([large], large.length - 1) as Part[];
  const seen = await look(jpeg);
  check('just over the limit: a JPEG at full size', jpeg.mimeType === 'image/jpeg' && seen.width === 800 && seen.height === 600, JSON.stringify(seen));
  check('what was clear is white, not black', seen.right.slice(0, 3).every((v) => v > 245), JSON.stringify(seen.right));
  check('the note says JPEG, at full size', /sent as JPEG, at full size/.test(note.text ?? ''), note.text);
}
{
  const limit = 60_000;
  const [jpeg, note] = await pictureParts([large], limit) as Part[];
  const seen = await look(jpeg);
  const said = Number(/at (\d+)% of its size/.exec(note.text ?? '')?.[1]);
  check('far over it: smaller, in proportion', jpeg.data!.length <= limit && seen.width < 800 && Math.abs(seen.width / seen.height - 4 / 3) < 0.02, JSON.stringify(seen));
  check('and the note gives the size it has', Math.abs(said - seen.width / 8) <= 1, `${note.text} ${seen.width}`);
}
{
  const parts = await pictureParts([small, large, small], 90_000) as Part[];
  check('of several, only the large one changes, in its place', parts.map((p) => p.mimeType).join() === 'image/png,image/jpeg,image/png,' && parts[0].data === small, parts.map((p) => p.mimeType).join());
  check('together they fit', parts.reduce((sum, p) => sum + (p.data?.length ?? 0), 0) <= 90_000);
  check('and the note counts them', /1 of 3 pictures/.test(parts[3].text ?? ''), parts[3].text);
}

await shutdown();
console.log(allPass ? '\nALL CHECKS PASSED' : '\nSOME CHECKS FAILED');
process.exit(allPass ? 0 : 1);
