// Phase 34 slice C without Chrome: which nodes take a picture (FR-C2), what is
// asked for (C5), what is recorded (C7), markers instead of inline images (C8), and
// the three providers that make pictures, with fakes (C3, C4).
//
// Usage: npx tsx test/unit/test-image-gen.ts

import '../env.js';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describeSrc, holdsMarker, inlineImagesAsMarkers } from '../../src/assets.js';
import { buildImagePrompt, checkSlotSize, describePicture, findSlot, othersPicture, placePicture, recordPicture, targetSize } from '../../src/image-gen.js';
import { parseAndExecute } from '../../src/operations.js';
import { makeImage, type Provider } from '../../src/providers.js';
import { createCanvas, findNode, insertNode, setCanvasType } from '../../src/scene-graph.js';
import { applyStructure } from '../../src/structures.js';
import type { Canvas, SceneNode } from '../../src/types.js';
import { canvasVersionHash } from '../../src/version.js';
import { alive, clearRuns, fakeRuns, installFake, nodeOnlyPath, until } from '../fake-cli.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra && !cond ? ` — ${extra}` : ''}`);
}
const refused = (work: () => unknown) => { try { work(); return 'accepted'; } catch (err) { return (err as Error).message; } };
const add = (canvas: Canvas, parent: SceneNode, node: Partial<SceneNode> & { type: SceneNode['type'] }) => insertNode(canvas.root, parent.id, node);

// ---- Which nodes take a picture (FR-C2) ----
{
  const c = createCanvas('slots');
  const frame = (children: (Partial<SceneNode> & { type: SceneNode['type'] })[] = []) => {
    const made = add(c, c.root, { type: 'frame', cornerRadius: 12 });
    children.forEach((child) => add(c, made, child));
    return made;
  };
  const empty = frame();
  const bare = frame();
  delete bare.children;
  const withIcon = frame([{ type: 'icon', icon: 'image' }]);
  const withImage = frame([{ type: 'image', src: 'https://example.com/a.jpg' }]);
  const blank = add(c, c.root, { type: 'image' });

  check('an empty frame', findSlot(c, empty.id).frame === empty && findSlot(c, bare.id).frame === bare);
  check('a frame with only an icon', findSlot(c, withIcon.id).frame === withIcon);
  check('a frame with only an image means that image', findSlot(c, withImage.id).image === withImage.children![0]);
  check('an image node, with a picture or without', findSlot(c, blank.id).image === blank && findSlot(c, withImage.children![0].id).image === withImage.children![0]);

  for (const [what, id, says] of [
    ['text', frame([{ type: 'text', content: 'x', name: 'Title' }]).id, 'already holds text "Title"'],
    ['an icon and text', frame([{ type: 'icon', icon: 'x' }, { type: 'text', content: 'x' }]).id, 'already holds icon, text'],
    ['two images', frame([{ type: 'image' }, { type: 'image' }]).id, 'already holds image, image'],
    ['an empty frame inside', frame([{ type: 'frame' }]).id, 'already holds frame'],
    ['five things', frame(Array.from({ length: 5 }, () => ({ type: 'text' as const, content: 'x' }))).id, 'already holds text, text, text, text, text. A picture'],
    ['six things', frame(Array.from({ length: 6 }, () => ({ type: 'text' as const, content: 'x' }))).id, 'text and 1 more. A'],
    ['seven things', frame(Array.from({ length: 7 }, () => ({ type: 'text' as const, content: 'x' }))).id, 'and 2 more'],
    ['a rectangle', add(c, c.root, { type: 'rectangle' }).id, 'is of type rectangle'],
    ['an instance', add(c, c.root, { type: 'instance', componentId: 'x' }).id, 'is of type instance'],
    ['the root', c.root.id, 'root cannot hold'],
    ['a node inside an instance', 'abc/def', 'inside a component instance'],
    ['nothing', 'nope', 'not found'],
  ] as const) check(`refused: ${what}`, refused(() => findSlot(c, id)).includes(says), refused(() => findSlot(c, id)));
  check('refusing changes nothing', withIcon.children!.length === 1 && empty.children!.length === 0);

  const placed = placePicture(c.root, findSlot(c, withIcon.id), 'data:x', 'A cup');
  check('the icon gives way to a picture that fills the frame', JSON.stringify(withIcon.children) === JSON.stringify([placed]) && placed.width === '100%' && placed.height === '100%' && placed.objectFit === 'cover' && placed.cornerRadius === 12 && placed.name === 'A cup', JSON.stringify(withIcon.children));
  const existing = withImage.children![0];
  Object.assign(existing, { width: 40, objectFit: 'contain', name: 'Photo' });
  placePicture(c.root, findSlot(c, withImage.id), 'data:y', 'A cup');
  check('an image keeps everything but its picture', existing.src === 'data:y' && existing.width === 40 && existing.objectFit === 'contain' && existing.name === 'Photo');

  for (const [name, type, ids] of [['catalogue', 'web', [1, 2, 3, 4, 5, 6].map((n) => `cat-${n}-media`)], ['detail', 'mobile', ['dtm-media']]] as const) {
    const s = createCanvas(name);
    if (type === 'mobile') setCanvasType(s.id, { type: 'mobile' });
    applyStructure(s, name);
    check(`the ${name} scaffold's media slots are slots`, ids.every((id) => findSlot(s, id).frame?.id === id));
  }

  check('a slot must be 16 px both ways', [[16, 16], [400, 16]].every(([width, height]) => refused(() => checkSlotSize('x', { width, height })) === 'accepted')
    && [[15, 400], [400, 15], [300, 0]].every(([width, height]) => refused(() => checkSlotSize('x', { width, height })).includes(`${width} by ${height} px`))
    && refused(() => checkSlotSize('x', undefined)).includes('not shown'));
}

// ---- Whose picture it is, and what is recorded (FR-C2, C7) ----
{
  const c = createCanvas('records');
  const image = add(c, c.root, { type: 'image' });
  const facts = { provider: 'codex', model: 'm', prompt: 'p', style: 's', width: 1, height: 2, bytes: 3 };
  check('an empty image is nobody\'s', othersPicture(c, { image }) === undefined);
  image.src = 'https://example.com/photo.jpg';
  check('a picture framesmith did not make', othersPicture(c, { image }) === image.src);
  const before = canvasVersionHash(c);
  recordPicture(c, image, facts);
  check('recording does not move the version hash', canvasVersionHash(c) === before);
  check('one it made is free to replace', othersPicture(c, { image }) === undefined);
  const record = c.metadata!.images![image.id];
  check('the record has the facts, a hash and the time', Object.entries(facts).every(([k, v]) => record[k as keyof typeof record] === v) && /^[0-9a-f]{16}$/.test(record.hash) && !Number.isNaN(Date.parse(record.at)), JSON.stringify(record));
  image.src = 'https://example.com/other.jpg';
  check('one that changed since is not', othersPicture(c, { image }) === image.src);
  const second = add(c, c.root, { type: 'image', src: 'b' });
  c.metadata!.images!.gone = record;
  c.metadata!.critique = undefined;
  c.metadata!.other = 'kept';
  recordPicture(c, second, facts);
  check('records of nodes that are gone are dropped, the rest kept', Object.keys(c.metadata!.images!).sort().join() === [image.id, second.id].sort().join() && c.metadata!.other === 'kept');
}

// ---- What is asked for (FR-C5) ----
{
  const ask = (over: object = {}) => buildImagePrompt({ prompt: ' A cup ', slot: { width: 368, height: 200 }, background: '#F8FAFC', accent: 'rgb(1, 2, 3)', style: 'soft light', ...over });
  const full = ask();
  check('prompt, shape, colours, style and limits', full.startsWith('A cup\n') && full.includes('wide, about 1.8 to 1') && full.includes('background #F8FAFC, accent rgb(1, 2, 3)') && full.includes('Style: soft light') && /No text.*no logos/.test(full), full);
  check('no AI gloss and no clutter, whatever the style', [full, ask({ style: undefined, background: undefined, accent: undefined })].every((p) => p.endsWith('Avoid generic AI gloss, unnecessary text, watermarks, and visual clutter.')), full);
  check('a tall and a square slot', ask({ slot: { width: 100, height: 250 } }).includes('tall, about 1 to 2.5') && ask({ slot: { width: 100, height: 105 } }).includes('Shape: square.'));
  check('where wide and tall begin', [[112, 100, 'wide, about 1.1 to 1'], [109, 100, 'square'], [91, 100, 'square'], [88, 100, 'tall, about 1 to 1.1']].every(([width, height, says]) => ask({ slot: { width, height } }).includes(`Shape: ${says}.`)));
  for (const accent of ['#0F766E', 'RGB(1, 2, 3)', 'hsl(1 2% 3%)', 'oklch(0.7 0.1 200)', 'color(display-p3 1 0 0)']) check(`a colour written ${accent}`, ask({ accent }).includes(`accent ${accent}`));
  check('what the design lacks is left out', !ask({ background: undefined, accent: '$accent', style: undefined }).includes('colours') && !ask({ style: undefined }).includes('Style'), ask({ background: undefined, accent: '$accent' }));
  check('the size asked for is the slot at 2x, capped at 1600', JSON.stringify([[368, 200], [1440, 600], [500, 1200], [800, 100]].map(([width, height]) => targetSize({ width, height }))) === JSON.stringify([
    { width: 736, height: 400 }, { width: 1600, height: 667 }, { width: 667, height: 1600 }, { width: 1600, height: 200 }]));
}

// ---- Markers (FR-C8) ----
{
  const jpeg = `data:image/jpeg;base64,${Buffer.alloc(243_712, 7).toString('base64')}`;
  check('a long inline image is a marker', describeSrc(jpeg) === '<inline image/jpeg, 238 KB>', describeSrc(jpeg));
  const at = (length: number) => `data:image/svg+xml,${'x'.repeat(length - 19)}`;
  check('500 characters are still shown, 501 are not', describeSrc(at(500)) === at(500) && describeSrc(at(501)) === '<inline image/svg+xml, 1 KB>', describeSrc(at(501)));
  const url = `https://example.com/${'a'.repeat(900)}`;
  check('a long address is not an inline image', describeSrc(url) === url);

  const node = { id: 'a', src: jpeg, content: jpeg, children: [{ id: 'b', overrides: { Photo: { src: jpeg } } }, { id: 'r', type: 'list-row', leading: { image: jpeg } }] };
  const shown = JSON.parse(JSON.stringify(node, inlineImagesAsMarkers));
  const marker = '<inline image/jpeg, 238 KB>';
  check('at any depth, and only a picture', shown.src === marker && shown.children[0].overrides.Photo.src === marker && shown.content === jpeg && node.src === jpeg);
  check('a list row\'s picture too', shown.children[1].leading.image === marker, JSON.stringify(shown.children[1]).slice(0, 80));
  check('a marker is recognised wherever it is', holdsMarker({ src: marker }) && holdsMarker({ children: [{ overrides: { P: { src: ` ${marker} ` } } }] }) && !holdsMarker({ content: marker }) && !holdsMarker({ src: 'https://x/<inline' }) && !holdsMarker({ src: 'x<inline a>' }) && !holdsMarker({ src: '<inline a>x' }) && !holdsMarker(undefined));

  const c = createCanvas('markers');
  const image = add(c, c.root, { type: 'image', src: jpeg, name: 'Photo' });
  const frame = add(c, c.root, { type: 'frame' });
  const tree = JSON.stringify(c.root);
  for (const [what, ops] of [
    ['U', `U("${image.id}", { src: "${marker}", width: 10 })`],
    ['U with single quotes', `U("${image.id}", { 'src': '${marker}' })`],
    ['I', `I("${frame.id}", { type: "image", src: "${marker}" })`],
    ['I, nested', `I("${frame.id}", { type: "frame", children: [{ type: "image", src: "${marker}" }] })`],
    ['I, an override', `I("${frame.id}", { type: "instance", componentId: "x", overrides: { Photo: { src: "${marker}" } } })`],
    ['U, a list row\'s picture', `U("${frame.id}", { leading: { image: "${marker}" } })`],
    ['R', `R("${image.id}", { type: "image", src: "${marker}" })`],
    ['C', `C("${image.id}", "${frame.id}", { src: "${marker}" })`],
    ['delete, then put back', `D("${image.id}")\nx=I("${frame.id}", { type: "image", src: "${marker}" })`],
  ]) {
    const results = parseAndExecute(c.root, ops, c);
    check(`batch_design refuses it: ${what}`, results.length === 1 && !results[0].ok && !!results[0].error?.includes('read_nodes') && JSON.stringify(c.root) === tree, JSON.stringify(results));
  }
  const broken = parseAndExecute(c.root, `U("${image.id}", { width: })`, c);
  check('an operation that cannot be read keeps its own message', broken.length === 1 && !broken[0].ok && !broken[0].error!.includes('read_nodes'), JSON.stringify(broken));
  check('a long address is cut in messages', describePicture(`https://example.com/${'a'.repeat(900)}`).length === 160);
  const fine = parseAndExecute(c.root, `U("${image.id}", { width: 10, name: "${marker}" })\nC("${image.id}", "${frame.id}")\nI("${frame.id}", { type: "text", content: "src: ${marker}" })`, c);
  check('everything else still works, and a copy keeps the picture', fine.every((r) => r.ok) && findNode(c.root, frame.id)!.node.children![0].src === jpeg, JSON.stringify(fine));
}

// ---- The providers (FR-C3, C4) ----
const box = realpathSync(mkdtempSync(join(tmpdir(), 'framesmith-draw-')));
process.on('exit', () => rmSync(box, { recursive: true, force: true }));
const bin = nodeOnlyPath(join(box, 'bin'));
const log = join(box, 'runs.jsonl');
const temp = join(box, 'tmp');
const codexHome = join(box, 'codex');
const picture = join(box, 'picture.png');
const THREAD = '01a255a1-b890-78d3-b369-e1a8fcb049b3';
const pictures = join(codexHome, 'generated_images');
mkdirSync(temp);
writeFileSync(picture, 'PICTURE');
installFake(bin, 'codex');
const painter = installFake(join(box, 'tools'), 'painter');
function setup(env: Record<string, string> = {}) {
  for (const name of ['FAKE_CLI_MODE', 'FAKE_CLI_ANSWER', 'FAKE_CLI_PICTURE', 'FAKE_CLI_THREAD', 'FRAMESMITH_CLI_TIMEOUT_MS', 'FRAMESMITH_LLM_CODEX_MODEL', 'FRAMESMITH_IMAGE_OPENAI_MODEL', 'FRAMESMITH_LLM_COMMAND']) delete process.env[name];
  Object.assign(process.env, { PATH: bin, TMPDIR: temp, CODEX_HOME: codexHome, FAKE_CLI_LOG: log, FRAMESMITH_IMAGE_COMMAND: painter, ANTHROPIC_API_KEY: 'secret', OPENAI_API_KEY: 'secret' }, env);
  rmSync(codexHome, { recursive: true, force: true });
  clearRuns(log);
}
const draw = (provider: Provider, signal?: AbortSignal) => {
  process.env.FRAMESMITH_IMAGE_PROVIDER = provider;
  return makeImage({ prompt: 'A cup', width: 736, height: 400, signal });
};
const outcome = (call: ReturnType<typeof makeImage>) => call.then(({ data, model }) => `${data} by ${model}`, (err: Error) => err.message);
{
  setup({ FAKE_CLI_PICTURE: picture });
  mkdirSync(join(pictures, 'another-run'), { recursive: true });
  writeFileSync(join(pictures, 'another-run', 'mine.png'), 'x');
  const got = await outcome(draw('codex'));
  const [run] = fakeRuns(log);
  check('codex: the picture of this run, whatever it replied', got === 'PICTURE by default', got);
  check('codex: exact arguments, image generation left on', JSON.stringify(run.args) === JSON.stringify([
    'exec', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check', '-s', 'read-only',
    '--disable', 'shell_tool', '--disable', 'unified_exec', '--disable', 'apps', '--disable', 'plugins', '--disable', 'browser_use',
    '--disable', 'computer_use', '--disable', 'multi_agent', '-c', 'web_search="disabled"', '--json', '-']), JSON.stringify(run.args));
  check('codex: the prompt on stdin, no key, an empty folder', run.input.endsWith('The picture: A cup') && run.keys.length === 0 && run.files.length === 0);
  check('codex: its folder is cleared, another run\'s is not', readdirSync(pictures).join() === 'another-run' && existsSync(join(pictures, 'another-run', 'mine.png')), readdirSync(pictures).join());

  // Things in the same folder that this run did not write stay, and are not taken.
  setup({ FAKE_CLI_PICTURE: picture });
  const folder = join(pictures, THREAD);
  mkdirSync(join(folder, 'sub'), { recursive: true });
  writeFileSync(join(folder, 'old.png'), 'OLD');
  utimesSync(join(folder, 'old.png'), new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
  symlinkSync(picture, join(folder, 'link.png'));
  check('codex: only files this run wrote are taken and removed', (await outcome(draw('codex'))) === 'PICTURE by default' && readdirSync(folder).sort().join() === 'link.png,old.png,sub', readdirSync(folder).join());
  setup({ FAKE_CLI_THREAD: THREAD });
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'old.png'), 'OLD');
  utimesSync(join(folder, 'old.png'), new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
  check('codex: an old picture is not this run\'s', (await outcome(draw('codex'))).startsWith('Codex made no picture') && existsSync(join(folder, 'old.png')));

  // Codex may leave an empty or unreadable file beside the good one.
  setup({ FAKE_CLI_PICTURE: picture });
  mkdirSync(folder, { recursive: true });
  const later = new Date(Date.now() + 60_000);
  writeFileSync(join(folder, 'empty.png'), '');
  utimesSync(join(folder, 'empty.png'), later, later);
  check('codex: an empty file is not the picture', (await outcome(draw('codex'))) === 'PICTURE by default' && !existsSync(folder));
  setup({ FAKE_CLI_PICTURE: picture });
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'locked.png'), 'x');
  chmodSync(join(folder, 'locked.png'), 0);
  utimesSync(join(folder, 'locked.png'), later, later);
  const locked = await outcome(draw('codex'));
  check('codex: a picture that cannot be read names it', locked.startsWith('Codex made a picture that cannot be read') && !locked.includes(codexHome), locked);

  setup({ FAKE_CLI_PICTURE: picture });
  mkdirSync(pictures, { recursive: true });
  const elsewhere = join(box, 'elsewhere');
  mkdirSync(elsewhere);
  symlinkSync(elsewhere, folder);
  check('codex: a folder that is a link is not followed', (await outcome(draw('codex'))).startsWith('Codex made no picture') && readdirSync(elsewhere).length === 1);
  for (const thread of ['../../elsewhere', 'another-run', `${THREAD}/..`]) {
    setup({ FAKE_CLI_THREAD: thread, FAKE_CLI_PICTURE: picture });
    check(`codex: a run called "${thread}" is refused`, (await outcome(draw('codex'))).startsWith('Codex made no picture'));
  }

  setup({ FAKE_CLI_ANSWER: 'I cannot draw\n that person.' });
  check('codex: no picture, its answer is the reason', (await outcome(draw('codex'))) === 'Codex made no picture: I cannot draw that person.');
  setup({ FAKE_CLI_MODE: 'error', FAKE_CLI_ANSWER: 'You hit your usage limit', FAKE_CLI_PICTURE: picture });
  const limit = await outcome(draw('codex'));
  check('codex: a failure is read from its events, and leaves nothing behind', limit === 'Codex failed: You hit your usage limit' && readdirSync(pictures).length === 0, limit);
  setup({ FAKE_CLI_PICTURE: picture, FRAMESMITH_LLM_CODEX_MODEL: 'picked' });
  await outcome(draw('codex'));
  const { args } = fakeRuns(log)[0];
  check('codex: a model is passed when set', args[args.indexOf('-m') + 1] === 'picked');
}
{
  setup({ FAKE_CLI_PICTURE: picture });
  const got = await outcome(draw('command'));
  const [run] = fakeRuns(log);
  const { out, ...rest } = JSON.parse(run.input);
  check('command: the picture it wrote, its name as the model', got === 'PICTURE by painter', got);
  check('command: prompt, size and where to write', JSON.stringify(rest) === '{"prompt":"A cup","width":736,"height":400}' && out === join(run.cwd, 'picture.png') && run.keys.length === 2, run.input);
  check('command: its folder is gone', readdirSync(temp).length === 0);
  setup();
  check('command: nothing written', (await outcome(draw('command'))).startsWith('painter made no picture'), await outcome(draw('command')));
  writeFileSync(join(box, 'empty.png'), '');
  setup({ FAKE_CLI_PICTURE: join(box, 'empty.png') });
  check('command: an empty file is no picture', (await outcome(draw('command'))).startsWith('painter made no picture'));
  writeFileSync(join(box, 'huge.png'), Buffer.alloc(50_000_001));
  setup({ FAKE_CLI_PICTURE: join(box, 'huge.png') });
  check('command: over 50 MB is refused', (await outcome(draw('command'))) === 'painter made a picture over 50 MB.');
  setup({ FAKE_CLI_MODE: 'error', FAKE_CLI_ANSWER: 'out of paint' });
  check('command: its failure', (await outcome(draw('command'))) === 'painter failed: out of paint');
  setup({ FRAMESMITH_IMAGE_COMMAND: '', FRAMESMITH_LLM_COMMAND: painter });
  check('command: the critique\'s command is not the one for images', (await outcome(draw('command'))).includes('FRAMESMITH_IMAGE_COMMAND is not set') && fakeRuns(log).length === 0);
}
for (const provider of ['codex', 'command'] as const) {
  setup({ FAKE_CLI_MODE: 'hang' });
  const abort = new AbortController();
  const call = outcome(draw(provider, abort.signal));
  await until(() => fakeRuns(log).length > 0);
  const { pid, children } = fakeRuns(log)[0];
  const ran = [pid, ...children].every(alive);
  abort.abort(new Error('cancelled'));
  check(`${provider}: a cancel stops it and its child`, ran && (await call) === 'cancelled' && await until(() => ![pid, ...children].some(alive), 3000));
}
{
  const requests: { url?: string; body: { size: string; model: string; prompt: string; n: number } }[] = [];
  let reply: object = { data: [{ b64_json: Buffer.from('PICTURE').toString('base64') }] };
  let status = 200;
  let onRequest = () => {};
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; }).on('end', () => {
      requests.push({ url: req.url, body: JSON.parse(body) });
      onRequest();
      res.statusCode = status;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(reply));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  setup({ OPENAI_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` });
  const got = await outcome(draw('openai'));
  check('openai: one picture from the images endpoint', got === 'PICTURE by gpt-image-2' && requests[0].url === '/v1/images/generations' && JSON.stringify(requests[0].body) === JSON.stringify({ model: 'gpt-image-2', prompt: 'A cup', size: '1536x1024', n: 1 }), JSON.stringify(requests));
  for (const [width, height, size] of [[123, 100, '1536x1024'], [122, 100, '1024x1024'], [100, 122, '1024x1024'], [100, 123, '1024x1536'], [10, 10, '1024x1024']] as const) {
    await makeImage({ prompt: 'x', width, height });
    check(`openai: ${width} by ${height} asks for ${size}`, requests.at(-1)!.body.size === size, requests.at(-1)!.body.size);
  }
  process.env.FRAMESMITH_IMAGE_OPENAI_MODEL = 'picked';
  check('openai: another model', (await outcome(draw('openai'))) === 'PICTURE by picked' && requests.at(-1)!.body.model === 'picked');
  reply = { data: [] };
  check('openai: no picture', (await outcome(draw('openai'))) === 'OpenAI made no picture.');
  status = 400;
  reply = { error: { message: 'Your request was rejected\nby the safety system' } };
  check('openai: a failure names it and its reason', (await outcome(draw('openai'))) === 'OpenAI failed: 400 Your request was rejected by the safety system', await outcome(draw('openai')));
  const abort = new AbortController();
  onRequest = () => abort.abort(new Error('cancelled'));
  const gone = await outcome(draw('openai', abort.signal));
  check('openai: a cancel is a cancel, not a failure', !gone.includes('OpenAI failed'), gone);
  server.closeAllConnections();
  server.close();
}

console.log(allPass ? '\nAll image-gen checks passed.' : '\nSOME TESTS FAILED');
process.exit(allPass ? 0 : 1);
