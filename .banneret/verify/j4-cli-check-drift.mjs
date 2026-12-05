// Journey 4: the drift gate. An MCP client designs a form field (label + select) and stops;
// a local page that ships the same field is served on a free port, and the CLI
// `framesmith check-drift <id> --url <page>` renders both in Chrome and reports IN SYNC.
// Exit 0 = every check passed, 1 = a check failed, 2 = crashed.
// Broken twin: J4_PAGE=radios serves radios where the canvas has a select; the CLI exits 1 (DRIFTED).

import { createServer } from 'node:http';
import { startJourney, startMcp, guarded, textOf, jsonOf, run, SERVER } from './lib.mjs';

const j = startJourney('j4-cli-check-drift');
const PAGES = {
  select: '<!DOCTYPE html><html><body><div><label>Control type</label><select><option selected>Manual</option></select></div></body></html>',
  radios: '<!DOCTYPE html><html><body><div><label>Control type</label><div><input type="radio" checked><input type="radio"></div></div></body></html>',
};

await guarded(j, async () => {
  const mcp = await startMcp(j);
  const id = jsonOf(await mcp.call('canvas_create', { name: 'Verify J4 Field' }))?.canvasId;
  j.check('canvas_create returns a canvasId', typeof id === 'string');
  const drawn = await mcp.call('batch_design', { canvasId: id, operations: [
    'f=I("document", { type: "frame", layout: "vertical", gap: 8 })',
    'I(f, { type: "text", content: "Control type", fontSize: 13 })',
    'I(f, { type: "select", value: "Manual" })',
  ].join('\n') });
  j.check('batch_design ok', jsonOf(drawn)?.ok === true, textOf(drawn).slice(0, 200));
  j.check('server exited after the client closed', await mcp.stop());

  const page = PAGES[process.env.J4_PAGE ?? 'select'];
  if (!page) throw new Error(`J4_PAGE must be one of ${Object.keys(PAGES).join(', ')}`);
  j.write('page.html', page);
  const http = createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(page); });
  await new Promise((r) => http.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${http.address().port}/`;
  try {
    const argv = ['check-drift', id, '--url', url, '--viewport', '800x600', '--json'];
    const cli = await run(process.execPath, [SERVER, ...argv], { cwd: j.runDir, env: j.env() });
    j.write('cli-check-drift.json', { argv, code: cli.code, stdout: cli.stdout, stderr: cli.stderr });
    let out = null;
    try { out = JSON.parse(cli.stdout); } catch {}
    j.check('framesmith check-drift exits 0 against the matching page', cli.code === 0, `exit ${cli.code}: ${(cli.stdout || cli.stderr).trim().slice(0, 200)}`);
    j.check('check-drift --json reports inSync: true with no findings', out?.inSync === true && Array.isArray(out?.findings) && out.findings.length === 0, cli.stdout.trim().slice(0, 200));
  } finally {
    await new Promise((r) => http.close(r));
  }
});
