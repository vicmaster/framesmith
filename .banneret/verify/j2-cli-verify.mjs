// Journey 2: the approval gate. An MCP client designs a canvas and records its versionHash,
// the server stops, then the CLI `framesmith verify <id> --hash <hash>` (as CI would run it)
// confirms the design is unchanged. Exit 0 = every check passed, 1 = a check failed, 2 = crashed.
// Broken twin: J2_HASH=sha256r:0000000000000000 records a wrong hash; the CLI exits 1 (STALE).

import { startJourney, startMcp, guarded, textOf, jsonOf, run, SERVER } from './lib.mjs';

const j = startJourney('j2-cli-verify');

await guarded(j, async () => {
  const mcp = await startMcp(j);
  const created = jsonOf(await mcp.call('canvas_create', { name: 'Verify J2 Settings', width: 480, height: 320 }));
  j.check('canvas_create returns a canvasId', typeof created?.canvasId === 'string');
  const id = created.canvasId;
  const drawn = await mcp.call('batch_design', { canvasId: id, operations: [
    'f=I("document", { type: "frame", layout: "vertical", gap: 8, padding: 24 })',
    'I(f, { type: "text", content: "Control type", fontSize: 13 })',
    'I(f, { type: "select", value: "Manual" })',
  ].join('\n') });
  j.check('batch_design ok', jsonOf(drawn)?.ok === true, textOf(drawn).slice(0, 200));
  const version = jsonOf(await mcp.call('canvas_version', { canvasId: id }));
  j.check('canvas_version returns a sha256r: hash', /^sha256r:[0-9a-f]{16}$/.test(version?.versionHash ?? ''), version?.versionHash);
  const stopped = await mcp.stop();
  j.write('server-stderr.log', mcp.stderr());
  j.check('server exited after the client closed', stopped);

  const recorded = process.env.J2_HASH ?? version.versionHash;
  j.write('approval.json', { canvasId: id, versionHash: recorded });
  const cli = await run(process.execPath, [SERVER, 'verify', id, '--hash', recorded, '--json'], { cwd: j.runDir, env: j.env() });
  j.write('cli-verify.json', { argv: ['verify', id, '--hash', recorded, '--json'], code: cli.code, stdout: cli.stdout, stderr: cli.stderr });
  let out = null;
  try { out = JSON.parse(cli.stdout); } catch {}
  j.check('framesmith verify exits 0 for the recorded hash', cli.code === 0, `exit ${cli.code}: ${cli.stdout.trim().slice(0, 160)}`);
  j.check('verify --json reports matches: true for this canvas', out?.matches === true && out?.canvasId === id && out?.versionHash === version.versionHash, cli.stdout.trim().slice(0, 200));

  const byName = await run(process.execPath, [SERVER, 'verify', 'Verify J2 Settings', '--hash', recorded], { cwd: j.runDir, env: j.env() });
  j.write('cli-verify-by-name.txt', `exit ${byName.code}\n${byName.stdout}${byName.stderr}`);
  j.check('framesmith verify by canvas name exits 0 with an OK line', byName.code === 0 && byName.stdout.includes('OK'), `exit ${byName.code}: ${byName.stdout.trim().slice(0, 160)}`);
});
