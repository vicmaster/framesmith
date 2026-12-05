// Journey 3: the standalone viewer. An MCP client designs a canvas and stops; the built
// `framesmith-viewer <port>` starts on a free port over the same FRAMESMITH_HOME, and an HTTP
// client reads the gallery, the canvas list API and the rendered canvas. The viewer is stopped
// with SIGTERM by PID. Exit 0 = every check passed, 1 = a check failed, 2 = crashed.
// Broken twin: J3_VIEWER_HOME=empty starts the viewer over an empty data dir; the seeded
// canvas is not listed (exit 1).

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { startJourney, startMcp, guarded, jsonOf, freePort, portOpen, waitGone, VIEWER } from './lib.mjs';

const j = startJourney('j3-viewer-http');
const NAME = 'Verify J3 Ledger';

async function get(base, path) {
  const r = await fetch(base + path);
  return { status: r.status, type: r.headers.get('content-type') ?? '', body: await r.text() };
}

await guarded(j, async () => {
  const mcp = await startMcp(j);
  const created = jsonOf(await mcp.call('canvas_create', { name: NAME, width: 480, height: 320 }));
  const id = created?.canvasId;
  j.check('canvas_create returns a canvasId', typeof id === 'string');
  const drawn = jsonOf(await mcp.call('batch_design', { canvasId: id, operations: 'I("document", { type: "text", content: "Viewer journey", fontSize: 20 })' }));
  j.check('batch_design ok', drawn?.ok === true);
  j.check('server exited after the client closed', await mcp.stop());

  let viewerHome = j.home;
  if (process.env.J3_VIEWER_HOME === 'empty') { viewerHome = join(j.runDir, 'empty-home'); mkdirSync(viewerHome); }
  const port = await freePort();
  const child = spawn(process.execPath, [VIEWER, String(port)], { cwd: j.runDir, env: j.env({ FRAMESMITH_HOME: viewerHome }) });
  j.started.push({ pid: child.pid, label: 'standalone viewer' });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const exited = new Promise((r) => child.on('exit', (code, signal) => r({ code, signal })));

  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    up = await portOpen(port);
    if (!up) await new Promise((r) => setTimeout(r, 100));
  }
  j.check(`viewer listens on the picked port ${port}`, up, log.trim().slice(0, 200));

  if (up) {
    const list = await get(base, '/api/canvases');
    j.write('api-canvases.json', list.body);
    let rows = [];
    try { rows = JSON.parse(list.body); } catch {}
    if (!Array.isArray(rows)) rows = rows?.canvases ?? [];
    j.check('GET /api/canvases is 200 JSON', list.status === 200 && list.type.includes('json'), `${list.status} ${list.type}`);
    j.check('the canvas list has the seeded canvas by id and name', rows.some((r) => r.id === id && r.name === NAME), `${rows.length} rows`);

    const html = await get(base, `/canvas/${id}/html`);
    j.write('canvas.html', html.body);
    j.check('GET /canvas/<id>/html renders the drawn text', html.status === 200 && html.body.includes('Viewer journey'), `${html.status}`);

    const gallery = await get(base, '/');
    j.write('gallery.html', gallery.body);
    j.check('GET / gallery is 200 HTML naming the canvas', gallery.status === 200 && gallery.type.includes('html') && gallery.body.includes(NAME), `${gallery.status} ${gallery.type}`);
  }

  child.kill('SIGTERM');
  const how = await Promise.race([exited, new Promise((r) => setTimeout(() => r(null), 5000))]);
  j.write('viewer.log', log);
  j.check('viewer exited on SIGTERM', how !== null && await waitGone(child.pid, 1000), JSON.stringify(how));
  j.check('viewer port closed after stop', !(await portOpen(port)), `port ${port}`);
});
