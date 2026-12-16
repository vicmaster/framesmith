// Pictures from disk: src (and a list row's leading.image) takes a file path,
// which batch_design reads into the canvas before any op runs. Only whole-file
// pictures a browser can show are read, and a bad path changes nothing.
//
// Usage: npx tsx test/unit/test-picture-files.ts

import '../env.js';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCanvas } from '../../src/scene-graph.js';
import { parseAndExecute } from '../../src/operations.js';
import { inlinePictures, MAX_PICTURE_MB, pictureFiles, readPicture } from '../../src/picture-files.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}
const errorOf = (fn: () => unknown): string => {
  try { fn(); } catch (err) { return (err as Error).message; }
  return '';
};

const root = mkdtempSync(join(tmpdir(), 'framesmith-pictures-'));
const assets = join(root, '.framesmith', 'assets');
mkdirSync(join(root, 'public'), { recursive: true });
mkdirSync(assets, { recursive: true });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const SVG = '<?xml version="1.0"?>\n<!-- logo -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>';
const put = (file: string, data: Buffer | string) => { writeFileSync(join(root, file), data); return join(root, file); };
const hero = put('public/hero shot.png', PNG);
put('public/logo.svg', SVG);
put('secrets.png', 'API_KEY=do-not-show-this');
put('page.svg', '<html><body><svg></svg></body></html>');
writeFileSync(join(assets, 'abc123.png'), PNG);
const place = { root, assets };
const data = `data:image/png;base64,${PNG.toString('base64')}`;

// ── where a path points ─────────────────────────────────────────────────────
check('a path from the project folder', readPicture('public/hero shot.png', place) === data);
check('the same with ./', readPicture('./public/hero shot.png', place) === data);
check('an absolute path', readPicture(hero, place) === data);
check('a file: URL', readPicture(pathToFileURL(hero).href, place) === data);
check('an asset: reference, as a canvas file on disk writes it', readPicture('asset:abc123.png', place) === data);
check('an asset: reference cannot leave its folder', /not found/.test(errorOf(() => readPicture('asset:../../secrets.png', place))));
check('a missing asset: names the folder', errorOf(() => readPicture('asset:nope.png', place)).includes(assets) && !/absolute/.test(errorOf(() => readPicture('asset:nope.png', place))));
check('asset: without a bound repo says so', /asset:/.test(errorOf(() => readPicture('asset:abc123.png', { root }))));
check('~ is the home folder', errorOf(() => readPicture('~/no-such-picture-8f2.png', place)).includes(join(homedir(), 'no-such-picture-8f2.png')));

// ── what may be read ────────────────────────────────────────────────────────
{
  const kinds: [string, Buffer][] = [
    ['image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])],
    ['image/gif', Buffer.from('GIF89a000000')],
    ['image/webp', Buffer.from('RIFF0000WEBPVP8 ')],
    ['image/avif', Buffer.from('\0\0\0\x20ftypavif0000')],
  ];
  for (const [mime, bytes] of kinds) {
    // The name says nothing: the bytes decide.
    const file = put('any.dat', bytes);
    check(`${mime} is known by its bytes`, readPicture(file, place).startsWith(`data:${mime};base64,`));
  }
  check('an SVG with a declaration and a comment', readPicture('public/logo.svg', place).startsWith('data:image/svg+xml;base64,'));

  put('illustrator.svg', '<?xml version="1.0"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd" [\n<!ENTITY ns "http://x">\n]>\n<svg xmlns="x"/>');
  check('an SVG with entities in its doctype', readPicture('illustrator.svg', place).startsWith('data:image/svg+xml;base64,'));
  put('comments.svg', '<!---->'.repeat(5000));
  const started = performance.now();
  const refused = errorOf(() => readPicture('comments.svg', place));
  check('a file of nothing but comments is refused at once', /not a picture/.test(refused) && performance.now() - started < 1000);

  const text = errorOf(() => readPicture('secrets.png', place));
  check('a file that is not a picture is refused, without its content', /not a picture/.test(text) && !text.includes('do-not-show'), text);
  check('an HTML page holding an svg is not a picture', /not a picture/.test(errorOf(() => readPicture('page.svg', place))));
  check('a folder is refused', /folder|not a file/.test(errorOf(() => readPicture('public', place))));
  put('big.png', Buffer.concat([PNG, Buffer.alloc(MAX_PICTURE_MB * 1024 * 1024)]));
  check('a picture over the limit is refused with both sizes', new RegExp(`${MAX_PICTURE_MB} MB`).test(errorOf(() => readPicture('big.png', place))), errorOf(() => readPicture('big.png', place)));
  const missing = errorOf(() => readPicture('/images/hero.png', place));
  check('a site path that is not on disk says where it looked', missing.includes('/images/hero.png') && missing.includes(root), missing);
}

// ── which values are paths ──────────────────────────────────────────────────
{
  const props = {
    type: 'frame', src: 'a.png',
    children: [{ type: 'image', src: 'https://x.test/b.png' }, { type: 'image', src: data }, { type: 'image', src: '' }, { type: 'list-row', leading: { image: 'c.png' } }, { type: 'text', content: 'd.png' }],
    overrides: { photo: { src: 'e.png' } },
  };
  check('src and image at any depth, never URLs, data or copy', JSON.stringify(pictureFiles(props)) === JSON.stringify(['a.png', 'c.png', 'e.png']), JSON.stringify(pictureFiles(props)));
  const out = inlinePictures(props, new Map([['a.png', 'A'], ['c.png', 'C'], ['e.png', 'E']])) as typeof props;
  check('each path gives way to its picture', out.src === 'A' && out.children[3].leading?.image === 'C' && out.overrides.photo.src === 'E' && out.children[0].src === 'https://x.test/b.png');
}

// ── in a batch ──────────────────────────────────────────────────────────────
{
  const canvas = createCanvas('Pictures');
  const read = (path: string) => readPicture(path, place);
  const ok = parseAndExecute(canvas.root, `
a=I("document", { type: "image", name: "a", src: "public/hero shot.png" })
b=C(a, "document", { name: "b", src: "public/logo.svg" })
row=I("document", { type: "list-row", title: "Ana", leading: { image: "public/hero shot.png" } })
f=I("document", { type: "frame", children: [{ type: "image", src: "public/hero shot.png" }] })`, canvas, read);
  const [a, b, row, f] = canvas.root.children!;
  check('I, C, list rows and inline children all take a path', ok.every((r) => r.ok) && a.src === data && !!b.src?.startsWith('data:image/svg') && row.leading?.image === data && f.children?.[0].src === data, JSON.stringify(ok));
  parseAndExecute(canvas.root, `U("${a.id}", { src: "public/logo.svg" })`, canvas, read);
  check('U takes one too', !!canvas.root.children![0].src?.startsWith('data:image/svg'));

  const before = JSON.stringify(canvas.root);
  const bad = parseAndExecute(canvas.root, `
D("${b.id}")
I("document", { type: "image", src: "public/nope.png" })
I("document", { type: "image", src: "secrets.png" })`, canvas, read);
  check('a bad path stops the batch before any op, naming every one', bad.length === 1 && !bad[0].ok && /nope\.png/.test(bad[0].error!) && /secrets\.png/.test(bad[0].error!) && JSON.stringify(canvas.root) === before, bad[0].error);

  const noReader = parseAndExecute(canvas.root, 'I("document", { type: "image", src: "public/hero shot.png" })', canvas);
  check('ops that are not the agent\'s own (a critique\'s) never read the disk', noReader[0].ok && canvas.root.children!.at(-1)!.src === 'public/hero shot.png');
}

if (!allPass) {
  console.log('\nSOME CHECKS FAILED');
  process.exit(1);
}
console.log('\nALL CHECKS PASSED');
