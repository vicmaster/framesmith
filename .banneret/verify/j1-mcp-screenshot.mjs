// Journey 1: an MCP client starts the built server over stdio, creates a canvas, draws on it
// and takes a screenshot. Exit 0 = every check passed, 1 = a check failed, 2 = crashed.
// Broken twin: FRAMESMITH_CHROME_PATH=/nonexistent/chrome makes the screenshot fail (exit 1).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startJourney, startMcp, guarded, textOf, jsonOf, decodePng, portOpen, leftovers } from './lib.mjs';

const j = startJourney('j1-mcp-screenshot');
const TEAL = [0x0f, 0x76, 0x6e];
const PAPER = [0xf5, 0xf5, 0xf4];

await guarded(j, async () => {
  const mcp = await startMcp(j);
  const log = {};

  const info = mcp.client.getServerVersion();
  log.initialize = { serverInfo: info, capabilities: mcp.client.getServerCapabilities() };
  j.check('initialize handshake answered by framesmith', info?.name === 'framesmith', JSON.stringify(info));

  const tools = (await mcp.client.listTools()).tools.map((t) => t.name);
  log.tools = tools;
  j.check('tools/list has canvas_create, batch_design, screenshot', ['canvas_create', 'batch_design', 'screenshot'].every((t) => tools.includes(t)), `${tools.length} tools`);

  const created = await mcp.call('canvas_create', { name: 'Verify J1', width: 400, height: 300 });
  log.canvas_create = created;
  const c = jsonOf(created);
  j.check('canvas_create returns a canvasId', !created.isError && typeof c?.canvasId === 'string', textOf(created).slice(0, 200));
  j.check('embedded viewer runs on the journey port, not a shared one', String(c?.viewerUrl ?? '').includes(`:${mcp.viewerPort}`) && await portOpen(mcp.viewerPort), c?.viewerUrl);

  const ops = [
    'U("document", { fill: "#F5F5F4", layout: "vertical", padding: 24, gap: 12 })',
    'title=I("document", { type: "text", content: "Journey one", fontSize: 24, color: "#1C1917" })',
    'block=I("document", { type: "rectangle", width: 160, height: 80, fill: "#0F766E" })',
  ].join('\n');
  const drawn = await mcp.call('batch_design', { canvasId: c.canvasId, operations: ops });
  log.batch_design = drawn;
  const d = jsonOf(drawn);
  j.check('batch_design ok with both nodes bound', !drawn.isError && d?.ok === true && d?.nodeIds?.title && d?.nodeIds?.block, textOf(drawn).slice(0, 300));

  const file = join(j.home, 'canvases', `${c.canvasId}.json`);
  const stored = existsSync(file) ? readFileSync(file, 'utf8') : '';
  j.check('canvas persisted under FRAMESMITH_HOME with the drawn nodes', stored.includes('Journey one') && stored.includes('#0F766E'), file);

  const shot = await mcp.call('screenshot', { canvasId: c.canvasId });
  const img = (shot.content ?? []).find((x) => x.type === 'image');
  log.screenshot = { isError: !!shot.isError, content: (shot.content ?? []).map((x) => (x.type === 'image' ? { type: 'image', mimeType: x.mimeType, bytes: Buffer.from(x.data, 'base64').length } : x)) };
  if (j.check('screenshot returns an image/png content item', !shot.isError && img?.mimeType === 'image/png', textOf(shot).slice(0, 300))) {
    const png = Buffer.from(img.data, 'base64');
    j.write('screenshot.png', png);
    const p = decodePng(png);
    j.check('PNG is the 400x300 artboard at scale 2', p.width === 800 && p.height === 600, `${p.width}x${p.height}`);
    j.check('PNG background is the drawn #F5F5F4', p.count(PAPER) > 800 * 600 * 0.5 && p.at(4, 4).every((v, i) => Math.abs(v - PAPER[i]) <= 4), JSON.stringify(p.at(4, 4)));
    const teal = p.count(TEAL);
    j.check('PNG shows the 160x80 #0F766E block (>= 90% of 320x160 px)', teal >= 320 * 160 * 0.9 && teal <= 320 * 160 * 1.1, `${teal} px`);
  }
  j.write('responses.json', log);

  const pid = mcp.pid;
  const stopped = await mcp.stop();
  j.write('server-stderr.log', mcp.stderr());
  j.check(`server process (pid ${pid}) exited after the client closed`, stopped);
  j.check('embedded viewer port closed after stop', !(await portOpen(mcp.viewerPort)), `port ${mcp.viewerPort}`);
  j.check('no Chrome left with a profile in the run dir', leftovers(j.runDir).length === 0, leftovers(j.runDir).join(' | '));
});
