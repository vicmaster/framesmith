// A picture from disk through the real server: a path from the project folder is
// drawn in the next screenshot, read back as a short marker, and kept as a file
// in a bound repo. Before this a path was stored as written and drew nothing.
//
// Usage: npx tsx test/e2e/test-picture-files-mcp.ts

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { shutdown, withPage } from '../../src/screenshot.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

/** A red PNG; `noise` in green and blue makes it large on disk. */
async function picture(width: number, height: number, noise: number): Promise<Buffer> {
  const url = await withPage((page) => page.evaluate(`(function () {
    var c = document.createElement('canvas'); c.width = ${width}; c.height = ${height};
    var x = c.getContext('2d'); var d = x.createImageData(c.width, c.height);
    for (var i = 0; i < d.data.length; i += 4) { d.data[i] = 220; d.data[i + 1] = Math.random() * ${noise}; d.data[i + 2] = Math.random() * ${noise}; d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0);
    return c.toDataURL('image/png');
  })()`)) as string;
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
}

const home = mkdtempSync(join(tmpdir(), 'framesmith-picture-files-'));
const repo = mkdtempSync(join(tmpdir(), 'framesmith-picture-files-repo-'));
mkdirSync(join(repo, '.git'));
mkdirSync(join(repo, 'app'));
mkdirSync(join(repo, 'public'));
writeFileSync(join(repo, 'public', 'red.png'), await picture(40, 40, 0));
const large = await picture(2000, 1900, 40);
writeFileSync(join(repo, 'public', 'large.png'), large);

const client = new Client({ name: 'test-picture-files-mcp', version: '0' });
await client.connect(new StdioClientTransport({
  command: resolve('node_modules/.bin/tsx'),
  args: [resolve('src/index.ts')],
  cwd: repo,
  // Started in a folder of the repo: paths still begin at its root.
  env: { ...process.env, FRAMESMITH_HOME: home, CANVAS_MCP_PROJECT_DIR: join(repo, 'app'), FRAMESMITH_VIEWER_URL: 'http://localhost:1' } as Record<string, string>,
  stderr: 'ignore',
}));

type Part = { type: string; text?: string; data?: string };
async function tool(name: string, args: Record<string, unknown>) {
  const { content } = await client.callTool({ name, arguments: args }) as { content: Part[] };
  let json: Record<string, any> = {};
  try { json = JSON.parse(content[0].text ?? ''); } catch { /* a message */ }
  return { json, text: content.map((c) => c.text ?? '').join('\n'), image: content.find((c) => c.type === 'image')?.data };
}
async function centre(canvasId: string, nodeId: string): Promise<number[]> {
  const { image } = await tool('screenshot', { canvasId, nodeId });
  if (!image) return [];
  return withPage((page) => page.evaluate(`(async function () {
    var i = new Image(); i.src = 'data:image/png;base64,${image}'; await i.decode();
    var c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
    var x = c.getContext('2d'); x.drawImage(i, 0, 0);
    return Array.from(x.getImageData(c.width >> 1, c.height >> 1, 1, 1).data).slice(0, 3);
  })()`)) as Promise<number[]>;
}
const isRed = ([r, g, b]: number[]) => r > 190 && g < 60 && b < 60;

const { canvasId } = (await tool('canvas_create', { name: 'Home', width: 600, height: 400 })).json;
const placed = (await tool('batch_design', { canvasId, operations: `
small=I("document", { type: "image", src: "public/red.png", width: 100, height: 100 })
big=I("document", { type: "image", src: "public/large.png", width: 200, height: 200, objectFit: "cover" })` })).json;
check('a path from the repo root is accepted', placed.ok === true, JSON.stringify(placed));
check('the picture is drawn', isRed(await centre(canvasId, placed.nodeIds.small)), String(await centre(canvasId, placed.nodeIds.small)));
check(`one of ${(large.length / 1024 / 1024).toFixed(1)} MB is drawn too`, large.length > 5 * 1024 * 1024 && isRed(await centre(canvasId, placed.nodeIds.big)));
check('read_nodes shows a marker, not the data', /<inline image\/png, \d+ KB>/.test((await tool('read_nodes', { canvasId, nodeIds: [placed.nodeIds.big] })).text));

const bad = await tool('batch_design', { canvasId, operations: `D("${placed.nodeIds.small}")\nI("document", { type: "image", src: "public/nope.png" })` });
check('a path to nothing says where it looked and changes nothing', bad.json.ok === false && bad.text.includes(join('public', 'nope.png')) && isRed(await centre(canvasId, placed.nodeIds.small)), bad.text);

await tool('batch_design', { canvasId, operations: `U("${placed.nodeIds.small}", { fill: "#FFFFFF", src: "" })` });
const replaced = await tool('replace_matching_properties', { canvasId, match: { src: '' }, set: { src: 'public/red.png' } });
check('replace_matching_properties takes a path', replaced.json.count === 1 && isRed(await centre(canvasId, placed.nodeIds.small)), replaced.text);
const missing = await tool('replace_matching_properties', { canvasId, match: { type: 'image' }, set: { src: 'public/nope.png' } });
check('...and refuses a bad one', /not found/.test(missing.text), missing.text);
const preview = await tool('replace_matching_properties', { canvasId, match: { type: 'image' }, set: { src: 'public/nope.png' }, dryRun: true });
check('...in a dry run too', /not found/.test(preview.text), preview.text);

const list = (await tool('canvas_list', {})).json;
const workspaceId = list.workspaces?.[0]?.id ?? list.workspaces?.[0]?.workspaceId ?? 'default-workspace';
const bound = await tool('canvas_bind', { workspaceId });
const files = readdirSync(join(repo, '.framesmith', 'assets'));
check('a bound repo keeps both pictures as files', files.length === 2, `${bound.text.slice(0, 160)} ${files}`);

rmSync(join(repo, 'public'), { recursive: true });
check('the canvas has its own copy: the original can go', isRed(await centre(canvasId, placed.nodeIds.small)));
const reused = (await tool('batch_design', { canvasId, operations: `again=I("document", { type: "image", src: "asset:${files.find((f) => readFileSync(join(repo, '.framesmith', 'assets', f)).length < 5000)}", width: 50, height: 50 })` })).json;
check('an asset: reference from the canvas file is drawn at once', reused.ok === true && isRed(await centre(canvasId, reused.nodeIds.again)), JSON.stringify(reused));

await client.close();
await shutdown();
console.log(allPass ? '\nALL CHECKS PASSED' : '\nSOME CHECKS FAILED');
process.exit(allPass ? 0 : 1);
