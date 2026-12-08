// Phase 34 slice C over MCP: generate_image fills a slot, in the global store and in
// a bound repo (FR-C1, C2, C7); it asks before spending anything and never takes a
// user's own picture (C0, C2); the style is remembered (C5); what happens to the
// canvas while a picture is being made is respected (C9); and an agent reads markers,
// not picture data (C8). Fake CLIs on a PATH of their own.
//
// Usage: npx tsx test/e2e/test-generate-image.ts

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { Canvas, GeneratedImage, SceneNode } from '../../src/types.js';
import { alive, clearRuns, fakeRuns, installFake, nodeOnlyPath, until } from '../fake-cli.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra && !cond ? ` — ${extra}` : ''}`);
}

/** A real PNG of one colour. */
function png(width: number, height: number, rgb: number[]): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: width }, () => Buffer.from(rgb)))]);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

const box = realpathSync(mkdtempSync(join(tmpdir(), 'framesmith-generate-')));
process.on('exit', () => rmSync(box, { recursive: true, force: true }));
const home = join(box, 'home');
const temp = join(box, 'tmp');
const log = join(box, 'runs.jsonl');
const codexHome = join(box, 'codex');
const picture = join(box, 'picture.png');
const gate = join(box, 'gate');
const bin = join(box, 'bin');
mkdirSync(temp);
writeFileSync(picture, png(900, 600, [0, 128, 0]));
for (const name of ['codex', 'claude']) installFake(bin, name);
const PATH = `${bin}:${nodeOnlyPath(join(box, 'node'))}`;

type Reply = Partial<GeneratedImage> & { nodeId?: string; replaced?: string; canvasId?: string; critique?: { active: string | null }; images?: { active: string | null; alsoAvailable: string[]; problem?: string }; children?: SceneNode[] };

async function connect(cwd: string, extra: Record<string, string> = {}) {
  const env: Record<string, string> = { ...process.env as Record<string, string> };
  for (const name of Object.keys(env)) if (/^(ANTHROPIC|OPENAI|FRAMESMITH_(LLM|IMAGE|CLI))_/.test(name)) delete env[name];
  Object.assign(env, { PATH, TMPDIR: temp, FRAMESMITH_HOME: home, CANVAS_MCP_PROJECT_DIR: cwd, FRAMESMITH_VIEWER_URL: 'http://127.0.0.1:9', CODEX_HOME: codexHome, FAKE_CLI_LOG: log, FAKE_CLI_PICTURE: picture, FAKE_CLI_GATE: gate, ...extra });
  const client = new Client({ name: 'test-generate-image', version: '0' });
  const transport = new StdioClientTransport({ command: process.execPath, args: ['--import', import.meta.resolve('tsx'), resolve('src/index.ts')], cwd, env, stderr: 'ignore' });
  await client.connect(transport);
  const tool = async (name: string, args: Record<string, unknown>, signal?: AbortSignal) => {
    const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000, signal }) as { content: Array<{ text?: string }>; isError?: boolean };
    const text = r.content[0]?.text ?? '';
    let json: Reply = {};
    try { json = JSON.parse(text); } catch { /* a plain message */ }
    return { text, json, isError: !!r.isError };
  };
  /** A 400 by 300 canvas holding the nodes the operations add. */
  const canvas = async (operations: string) => {
    const { json } = await tool('canvas_create', { name: `c${Math.random()}`, width: 400, height: 300 });
    const { text } = await tool('batch_design', { canvasId: json.canvasId, operations });
    return { canvasId: json.canvasId!, ids: (JSON.parse(text) as { nodeIds: Record<string, string> }).nodeIds };
  };
  return { client, tool, canvas };
}

const SLOT = 'slot=I("document", { type: "frame", name: "Media", width: 200, height: 100, cornerRadius: 12, fill: "#eeeeee" })\nI(slot, { type: "icon", icon: "image", iconSize: 24 })';
const repo = join(box, 'repo');
mkdirSync(repo);

for (const store of ['global', 'repo'] as const) {
  const { client, tool, canvas } = await connect(store === 'repo' ? repo : box);
  if (store === 'repo') await tool('canvas_bind', { projectDir: repo });
  await tool('ai_provider', { critique: null, images: null });
  writeFileSync(picture, png(900, 600, [0, 128, 0]));
  const fileOf = (canvasId: string) => {
    const all = store === 'global' ? readdirSync(join(home, 'canvases')).map((f) => join(home, 'canvases', f))
      : readdirSync(join(repo, '.framesmith'), { recursive: true, encoding: 'utf-8' }).filter((f) => f.endsWith('.json')).map((f) => join(repo, '.framesmith', f));
    return all.find((f) => (JSON.parse(readFileSync(f, 'utf-8')) as Canvas).id === canvasId)!;
  };
  const saved = (canvasId: string) => JSON.parse(readFileSync(fileOf(canvasId), 'utf-8')) as Canvas;
  const node = (canvasId: string, id: string) => {
    const find = (n: SceneNode): SceneNode | undefined => (n.id === id ? n : n.children?.map(find).find(Boolean));
    return find(saved(canvasId).root);
  };
  const named = (what: string) => `${store}: ${what}`;

  // ---- Nothing is spent before the user chose ----
  const first = await canvas(SLOT);
  clearRuns(log);
  const before = readFileSync(fileOf(first.canvasId), 'utf-8');
  const ask = await tool('generate_image', { canvasId: first.canvasId, nodeId: first.ids.slot, prompt: 'A cup' });
  check(named('asks first, naming only what can make images'), ask.isError && ask.text.includes('ASK THE USER') && ask.text.includes('"codex"') && !ask.text.includes('claude'), ask.text);
  const forced = await tool('generate_image', { canvasId: first.canvasId, nodeId: first.ids.slot, prompt: 'A cup', provider: 'codex' });
  check(named('naming one in the call does not get around it'), forced.isError && forced.text.includes('has chosen for images'), forced.text);
  const claude = await tool('ai_provider', { critique: 'codex', images: 'claude-code' });
  check(named('claude-code is refused for images, naming those that work, and nothing is saved'), claude.isError && claude.text.includes('claude-code cannot be used for images: it cannot make images') && claude.text.includes('Available for images: codex') && (await tool('ai_provider', {})).json.critique?.active === null, claude.text);
  check(named('nothing ran and nothing changed'), fakeRuns(log).length === 0 && readFileSync(fileOf(first.canvasId), 'utf-8') === before);

  const both = await tool('ai_provider', { critique: 'claude-code', images: 'codex' });
  check(named('one call settles both jobs'), both.json.critique?.active === 'claude-code' && both.json.images?.active === 'codex', both.text);

  // ---- A picture in a frame ----
  const made = await tool('generate_image', { canvasId: first.canvasId, nodeId: first.ids.slot, prompt: 'A ceramic cup', style: 'soft light' });
  const frame = node(first.canvasId, first.ids.slot)!;
  const image = frame.children![0];
  check(named('the picture replaces the icon and fills the frame'), frame.children!.length === 1 && image.id === made.json.nodeId && image.type === 'image' && image.width === '100%' && image.height === '100%' && image.cornerRadius === 12, made.text);
  check(named('the result has the facts, not the picture'), made.json.provider === 'codex' && made.json.width === 400 && made.json.height === 267 && made.json.bytes! > 500 && made.json.style === 'soft light' && made.json.replaced === 'icon "image"' && !made.text.includes('base64') && made.text.length < 1500, made.text);
  check(named('what was sent'), made.json.prompt!.startsWith('A ceramic cup\n') && made.json.prompt!.includes('about 2.0 to 1') && made.json.prompt!.includes('Style: soft light') && fakeRuns(log)[0].input.endsWith(made.json.prompt!), made.json.prompt);
  const record = saved(first.canvasId).metadata?.images?.[image.id];
  check(named('the same facts are on the canvas'), !!record && (['provider', 'model', 'prompt', 'style', 'width', 'height', 'bytes'] as const).every((key) => record[key] === made.json[key]), JSON.stringify(record));
  check(named('saved as a JPEG'), store === 'global' ? image.src!.startsWith('data:image/jpeg;base64,') : /^asset:[0-9a-f]+\.jpg$/.test(image.src!) && existsSync(join(repo, '.framesmith', 'assets', image.src!.slice(6))), image.src!.slice(0, 60));

  const read = await tool('read_nodes', { canvasId: first.canvasId });
  const marker = /<inline image\/jpeg, \d+ KB>/.exec(read.text)?.[0];
  check(named('an agent reads a marker'), !!marker && !read.text.includes('base64'), read.text.slice(0, 300));
  const putBack = await tool('batch_design', { canvasId: first.canvasId, operations: `D("${first.ids.slot}")\nI("document", { type: "image", src: "${marker}" })` });
  const bulk = await tool('replace_matching_properties', { canvasId: first.canvasId, match: { type: 'image' }, set: { src: marker } });
  check(named('which cannot be written back over the picture'), putBack.text.includes('"ok": false') && bulk.isError && node(first.canvasId, image.id)?.src === image.src, `${putBack.text} ${bulk.text}`);

  // ---- Again, with the style remembered, then forgotten ----
  writeFileSync(picture, png(900, 600, [0, 0, 160]));
  const again = await tool('generate_image', { canvasId: first.canvasId, nodeId: first.ids.slot, prompt: 'A jug' });
  check(named('the same slot takes another, in the same style'), again.json.nodeId === image.id && again.json.style === 'soft light' && !!again.json.replaced?.startsWith('<inline image/jpeg') && node(first.canvasId, image.id)!.src !== image.src, again.text);
  const forgot = await tool('generate_image', { canvasId: first.canvasId, nodeId: image.id, prompt: 'A jug', style: '' });
  const after = await tool('generate_image', { canvasId: first.canvasId, nodeId: image.id, prompt: 'A jug' });
  check(named('an empty style forgets it'), !forgot.isError && !forgot.json.style && !after.json.style && !after.json.prompt!.includes('Style'), after.text);

  // ---- A picture the user put there ----
  const photo = await canvas('photo=I("document", { type: "image", src: "https://example.com/team.jpg", width: 200, height: 100 })');
  clearRuns(log);
  const kept = await tool('generate_image', { canvasId: photo.canvasId, nodeId: photo.ids.photo, prompt: 'A cup' });
  check(named('a picture of the user\'s is not taken'), kept.isError && kept.text.includes('https://example.com/team.jpg') && kept.text.includes('replace: true') && fakeRuns(log).length === 0 && node(photo.canvasId, photo.ids.photo)!.src === 'https://example.com/team.jpg', kept.text);
  const replaced = await tool('generate_image', { canvasId: photo.canvasId, nodeId: photo.ids.photo, prompt: 'A cup', replace: true });
  check(named('unless the call says so'), replaced.json.replaced === 'https://example.com/team.jpg' && node(photo.canvasId, photo.ids.photo)!.src !== 'https://example.com/team.jpg', replaced.text);

  // ---- Slots that are not ----
  const odd = await canvas([
    'flat=I("document", { type: "frame", width: 200 })', 'line=I("document", { type: "frame", width: 200, height: 1 })',
    'full=I("document", { type: "frame", width: 200, height: 100 })', 'I(full, { type: "text", content: "Hi", fontSize: 14 })',
    'padded=I("document", { type: "frame", width: 200, height: 100, padding: 20 })', 'bare=I("document", { type: "image", width: 80, height: 80 })', 'loose=I("document", { type: "image", width: 80 })',
    'half=I("document", { type: "frame", width: 200, height: 120 })', 'share=I(half, { type: "frame", width: "50%", height: "100%" })',
  ].join('\n'));
  clearRuns(log);
  for (const [what, id, says] of [['a frame with no height', odd.ids.flat, 'too small'], ['an image with no height', odd.ids.loose, 'too small'], ['a line', odd.ids.line, 'too small'], ['a frame with text', odd.ids.full, 'already holds text'], ['the root', 'document', 'root cannot hold']] as const) {
    const r = await tool('generate_image', { canvasId: odd.canvasId, nodeId: id, prompt: 'x' });
    check(named(`refused before anything is sent: ${what}`), r.isError && r.text.includes(says) && fakeRuns(log).length === 0, r.text);
  }
  const padded = await tool('generate_image', { canvasId: odd.canvasId, nodeId: odd.ids.padded, prompt: 'x' });
  check(named('padding counts: the picture is measured, not the frame'), padded.json.prompt!.includes('about 2.7 to 1'), padded.text);
  const share = await tool('generate_image', { canvasId: odd.canvasId, nodeId: odd.ids.share, prompt: 'x' });
  check(named('a slot sized in percent'), !!share.json.prompt?.includes('about 1 to 1.2'), share.text);
  const bare = await tool('generate_image', { canvasId: odd.canvasId, nodeId: odd.ids.bare, prompt: 'x' });
  check(named('an image node with no picture yet'), bare.json.nodeId === odd.ids.bare && bare.json.prompt!.includes('Shape: square'), bare.text);

  // ---- The rest of the layout stays as it was ----
  {
    const rects = async (canvasId: string) => {
      const all: Record<string, string> = {};
      const walk = (r: { nodeId: string; x: number; y: number; width: number; height: number; children?: never[] }) => { all[r.nodeId] = [r.x, r.y, r.width, r.height].join(); r.children?.forEach(walk); };
      (JSON.parse((await tool('snapshot_layout', { canvasId })).text) as Parameters<typeof walk>[0][]).forEach(walk);
      return all;
    };
    const icon = 'I(slot, { type: "icon", icon: "image", iconSize: 24 })';
    for (const [what, operations] of [
      ['a roomy column', 'box=I("document", { type: "frame", layout: "vertical", width: 300, height: 290 })\nI(box, { type: "frame", width: 280, height: 100 })\nslot=I(box, { type: "frame", width: 160, height: 100 })'],
      ['a column that squeezes it', 'box=I("document", { type: "frame", layout: "vertical", width: 300, height: 150, overflow: "auto" })\nI(box, { type: "frame", width: 280, height: 100 })\nslot=I(box, { type: "frame", width: 160, height: 100 })'],
      ['a column that clips', 'box=I("document", { type: "frame", layout: "vertical", width: 300, height: 120, overflow: "hidden" })\nI(box, { type: "text", content: "Hello", fontSize: 14 })\nI(box, { type: "frame", width: 280, height: 100 })\nslot=I(box, { type: "frame", width: 160, height: 100 })'],
      ['a row that squeezes it', 'box=I("document", { type: "frame", layout: "horizontal", width: 300, height: 100 })\nI(box, { type: "frame", width: 280, height: 80 })\nslot=I(box, { type: "frame", width: 160, height: 80 })'],
    ]) {
      for (const placeholder of ['', `\n${icon}`]) {
        const c = await canvas(operations + placeholder);
        const was = await rects(c.canvasId);
        const r = await tool('generate_image', { canvasId: c.canvasId, nodeId: c.ids.slot, prompt: 'x' });
        const is = await rects(c.canvasId);
        const moved = Object.keys(was).filter((id) => is[id] && is[id] !== was[id]).map((id) => `${id === c.ids.slot ? 'slot' : id} ${was[id]} -> ${is[id]}`);
        check(named(`${what}${placeholder ? ', with an icon' : ''}: nothing moves`), !r.isError && moved.length === 0 && Object.keys(was).length >= 4, moved.join('; ') || r.text);
      }
    }
  }

  // ---- What happens meanwhile is respected ----
  const during = async (meanwhile: (canvasId: string, ids: Record<string, string>) => Promise<unknown> | unknown) => {
    const c = await canvas(`${SLOT}\ntitle=I("document", { type: "text", content: "Before", fontSize: 14 })`);
    clearRuns(log);
    writeFileSync(gate, '');
    const call = tool('generate_image', { canvasId: c.canvasId, nodeId: c.ids.slot, prompt: 'A cup' });
    await until(() => fakeRuns(log).length > 0, 60_000);
    await meanwhile(c.canvasId, c.ids);
    unlinkSync(gate);
    return { ...c, result: await call };
  };
  {
    const r = await during((canvasId, ids) => tool('batch_design', { canvasId, operations: `U("${ids.title}", { content: "After" })` }));
    check(named('an edit made meanwhile is kept, and the picture saved'), !r.result.isError && node(r.canvasId, r.ids.title)!.content === 'After' && node(r.canvasId, r.ids.slot)!.children![0].type === 'image', r.result.text);
  }
  {
    const r = await during((canvasId) => {
      const file = fileOf(canvasId);
      const canvasNow = JSON.parse(readFileSync(file, 'utf-8')) as Canvas;
      canvasNow.metadata = { ...canvasNow.metadata, pulled: 'yes' };
      writeFileSync(file, JSON.stringify(canvasNow, null, 2) + '\n');
    });
    check(named('a change to the file meanwhile is kept'), !r.result.isError && saved(r.canvasId).metadata?.pulled === 'yes' && !!saved(r.canvasId).metadata?.images, r.result.text);
  }
  {
    const r = await during((canvasId, ids) => tool('batch_design', { canvasId, operations: `D("${ids.slot}")` }));
    check(named('a slot deleted meanwhile: nothing is written'), r.result.isError && r.result.text.includes('nothing was saved') && !node(r.canvasId, r.ids.slot) && !saved(r.canvasId).metadata?.images, r.result.text);
  }
  {
    const r = await during((canvasId, ids) => tool('batch_design', { canvasId, operations: `I("${ids.slot}", { type: "text", content: "Mine", fontSize: 14 })` }));
    check(named('a slot filled meanwhile: nothing is written'), r.result.isError && r.result.text.includes('nothing was saved') && r.result.text.includes('already holds') && node(r.canvasId, r.ids.slot)!.children!.length === 2, r.result.text);
  }
  {
    const r = await during(async (canvasId, ids) => {
      const icon = node(canvasId, ids.slot)!.children![0].id;
      await tool('batch_design', { canvasId, operations: `D("${icon}")\nI("${ids.slot}", { type: "image", src: "https://example.com/mine.jpg" })` });
    });
    check(named('the user\'s picture put there meanwhile is kept'), r.result.isError && r.result.text.includes('another picture was put') && node(r.canvasId, r.ids.slot)!.children![0].src === 'https://example.com/mine.jpg', r.result.text);
  }
  {
    const r = await during((canvasId) => tool('canvas_delete', { canvasId }));
    check(named('a canvas deleted meanwhile does not come back'), r.result.isError && r.result.text.includes('was deleted') && !fileOf(r.canvasId), r.result.text);
  }

  // ---- A cancel ----
  {
    const c = await canvas(SLOT);
    const untouched = readFileSync(fileOf(c.canvasId), 'utf-8');
    clearRuns(log);
    writeFileSync(gate, '');
    const abort = new AbortController();
    const call = tool('generate_image', { canvasId: c.canvasId, nodeId: c.ids.slot, prompt: 'A cup' }, abort.signal).catch(() => {});
    await until(() => fakeRuns(log).length > 0, 60_000);
    const { pid } = fakeRuns(log)[0];
    const ran = alive(pid);
    abort.abort();
    check(named('a cancel stops the program and writes nothing'), ran && await until(() => !alive(pid), 5000) && readFileSync(fileOf(c.canvasId), 'utf-8') === untouched);
    await call;
    unlinkSync(gate);
  }

  // ---- Failures ----
  {
    const c = await canvas(SLOT);
    const untouched = readFileSync(fileOf(c.canvasId), 'utf-8');
    const good = readFileSync(picture);
    writeFileSync(picture, good.subarray(0, good.length - 30));
    const broken = await tool('generate_image', { canvasId: c.canvasId, nodeId: c.ids.slot, prompt: 'A cup' });
    writeFileSync(picture, good);
    check(named('a broken picture is an error that names who made it'), broken.isError && broken.text.includes('codex: what came back is not a whole picture') && readFileSync(fileOf(c.canvasId), 'utf-8') === untouched, broken.text);
    const blank = await tool('generate_image', { canvasId: c.canvasId, nodeId: c.ids.slot, prompt: '   ' }).catch((err: Error) => ({ isError: true, text: err.message }));
    check(named('a blank prompt is refused'), blank.isError, blank.text);
  }
  check(named('Codex\'s own folder is left clean, apart from the cancelled run'), readdirSync(join(codexHome, 'generated_images')).length <= 1, readdirSync(join(codexHome, 'generated_images')).join());
  await client.close();
}

// ---- The picture as rendered, through the scaffold an agent starts from ----
{
  const { client, tool } = await connect(box, { FRAMESMITH_IMAGE_PROVIDER: 'codex' });
  const { json } = await tool('canvas_create', { name: 'catalogue' });
  await tool('apply_structure', { canvasId: json.canvasId, structure: 'catalogue' });
  for (const n of [1, 2]) {
    const r = await tool('generate_image', { canvasId: json.canvasId, nodeId: `cat-${n}-media`, prompt: 'A cup' });
    check(`catalogue slot ${n} is filled`, !r.isError && r.json.prompt!.includes('about 1.8 to 1'), r.text);
  }
  await client.close();
}

console.log(allPass ? '\nAll generate-image checks passed.' : '\nSOME TESTS FAILED');
process.exit(allPass ? 0 : 1);
