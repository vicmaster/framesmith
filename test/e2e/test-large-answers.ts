// A picture-heavy page through a real client. The MCP client library closes the
// connection on an answer over 10 MB, and every framesmith tool goes with it:
// what a tool sends must stay under that, and say what changed to fit.
//
// Usage: npx tsx test/e2e/test-large-answers.ts

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { shutdown, withPage } from '../../src/screenshot.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra && !cond ? ` — ${extra}` : ''}`);
}

type Part = { type: string; text?: string; data?: string; mimeType?: string };

/** Noise compresses badly, as a photo does. */
const noise = await withPage((page) => page.evaluate(`(function () {
  var c = document.createElement('canvas'); c.width = 1600; c.height = 1200;
  var x = c.getContext('2d'); var d = x.createImageData(c.width, c.height);
  for (var i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : Math.random() * 60;
  x.putImageData(d, 0, 0);
  return c.toDataURL('image/png').split(',')[1];
})()`)) as string;
const sizeOf = (part: Part) => withPage((page) => page.evaluate(`(async function () {
  var i = new Image(); i.src = 'data:${part.mimeType};base64,${part.data}'; await i.decode(); return i.naturalWidth + 'x' + i.naturalHeight;
})()`)) as Promise<string>;

const home = mkdtempSync(join(tmpdir(), 'framesmith-large-answers-'));
writeFileSync(join(home, 'noise.png'), Buffer.from(noise, 'base64'));

const client = new Client({ name: 'test-large-answers', version: '0' });
await client.connect(new StdioClientTransport({
  command: resolve('node_modules/.bin/tsx'),
  args: [resolve('src/index.ts')],
  cwd: home,
  env: { ...process.env, FRAMESMITH_HOME: home, FRAMESMITH_VIEWER_URL: 'http://localhost:1' } as Record<string, string>,
  stderr: 'ignore',
}));
async function tool(name: string, args: Record<string, unknown>) {
  try {
    const { content } = await client.callTool({ name, arguments: args }) as { content: Part[] };
    return { pictures: content.filter((c) => c.type === 'image'), text: content.map((c) => c.text ?? '').join('\n'), size: JSON.stringify(content).length };
  } catch (err) {
    return { pictures: [], text: `lost: ${(err as Error).message}`, size: 0 };
  }
}
async function canvas(name: string, ops: string): Promise<string> {
  const { text } = await tool('canvas_create', { name, width: 1440, height: 900 });
  const canvasId = JSON.parse(text.split('\nFonts:')[0]).canvasId as string;
  await tool('batch_design', { canvasId, operations: ops });
  return canvasId;
}
const photo = `I("document", { type: "image", src: ${JSON.stringify(join(home, 'noise.png'))}, alt: "", width: 1440, height: 900, objectFit: "cover" })`;

try {
  const plain = await canvas('Plain', 'I("document", { type: "text", content: "Hello" })');
  const heavy = await canvas('Heavy', photo);
  const long = await canvas('Long', [photo, photo, photo, photo].join('\n'));

  const small = await tool('screenshot', { canvasId: plain });
  check('a small picture stays a PNG, with nothing to say', small.pictures[0]?.mimeType === 'image/png' && !small.text, small.text);

  const big = await tool('screenshot', { canvasId: heavy });
  check('a large picture arrives', big.pictures.length === 1, big.text);
  if (big.pictures.length) {
    check('as a JPEG at its full size', big.pictures[0].mimeType === 'image/jpeg' && await sizeOf(big.pictures[0]) === '2880x1800', `${big.pictures[0].mimeType} ${await sizeOf(big.pictures[0])}`);
    check('and the answer says so, and where the PNG is', /JPEG/.test(big.text) && /export/.test(big.text), big.text);
  }

  const whole = await tool('screenshot', { canvasId: long, fullPage: true });
  check('so does a whole page', whole.pictures.length === 1 && whole.size < 10 * 1024 * 1024, `${whole.size} ${whole.text}`);

  const huge = await tool('screenshot', { canvasId: long, fullPage: true, scale: 3 });
  check('one past what Chrome can read back is refused, with what to do', huge.pictures.length === 0 && /smaller scale/.test(huge.text), huge.text);

  const sizes = await tool('screenshot_responsive', { canvasId: heavy });
  check('several pictures fit together', sizes.pictures.length === 3 && sizes.size < 10 * 1024 * 1024, `${sizes.pictures.length} ${sizes.size} ${sizes.text}`);

  const diff = await tool('canvas_diff', { canvasId1: heavy, canvasId2: plain, scale: 2 });
  check('a diff arrives, with its numbers', diff.pictures.length === 1 && diff.text.includes('changePercent'), diff.text);

  check('and the server still answers', (await tool('canvas_list', {})).text.includes('Heavy'));
} finally {
  await client.close().catch(() => {});
  await shutdown();
  rmSync(home, { recursive: true, force: true });
}

console.log(allPass ? '\nALL CHECKS PASSED' : '\nSOME CHECKS FAILED');
process.exit(allPass ? 0 : 1);
