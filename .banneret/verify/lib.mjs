// Shared helpers for the verify journeys. Plain Node ESM, run against the built dist/.
// Every journey: its own run dir under $VERIFY_RUNS, else os.tmpdir() (cwd, HOME, FRAMESMITH_HOME
// and TMPDIR of everything it starts), free ports picked at run time, evidence written under
// $VERIFY_EVIDENCE/<journey>, everything it started stopped by PID before it exits.

import { spawn, execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createServer, connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

export const ROOT = realpathSync(resolve(fileURLToPath(new URL('../../', import.meta.url))));
export const SERVER = join(ROOT, 'dist', 'index.js');
export const VIEWER = join(ROOT, 'dist', 'viewer-standalone.js');

export function startJourney(name) {
  const base = process.env.VERIFY_EVIDENCE;
  if (!base) bail(`VERIFY_EVIDENCE is not set: point it at a directory outside ${ROOT}`);
  mkdirSync(base, { recursive: true });
  const evidenceRoot = realpathSync(base);
  if (evidenceRoot === ROOT || evidenceRoot.startsWith(ROOT + sep)) bail(`VERIFY_EVIDENCE (${evidenceRoot}) is inside the copy ${ROOT}`);
  const evidence = join(evidenceRoot, name);
  rmSync(evidence, { recursive: true, force: true });
  mkdirSync(evidence, { recursive: true });

  const runDir = realpathSync(mkdtempSync(join(process.env.VERIFY_RUNS || tmpdir(), `fsverify-${name}-`)));
  const home = join(runDir, 'home');
  const userHome = join(runDir, 'user-home');
  const tmp = join(runDir, 'tmp');
  mkdirSync(home);
  mkdirSync(userHome);
  mkdirSync(tmp);

  const checks = [];
  const started = []; // { pid, label }
  const j = {
    name, evidence, runDir, home, tmp, checks, started,
    check(label, ok, detail = '') {
      checks.push({ label, ok: !!ok, detail: String(detail).slice(0, 500) });
      const short = String(detail).replace(/\s+/g, ' ').slice(0, 200);
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${short ? `  (${short})` : ''}`);
      return !!ok;
    },
    write(file, data) {
      writeFileSync(join(evidence, file), typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 2));
    },
    env(extra = {}) {
      // Whitelisted parent env only: no stray FRAMESMITH_* or CANVAS_* from the caller, and a HOME of
      // its own, so no ~/ default (client configs, ~/.codex, browser caches) reaches the real one.
      const keep = ['PATH', 'USER', 'LANG', 'FRAMESMITH_CHROME_PATH', 'PUPPETEER_EXECUTABLE_PATH'];
      const env = {};
      for (const k of keep) if (process.env[k] !== undefined) env[k] = process.env[k];
      return { ...env, HOME: userHome, FRAMESMITH_HOME: home, TMPDIR: tmp, ...extra };
    },
  };
  console.log(`journey ${name}: run dir ${runDir}, evidence ${evidence}`);
  return j;
}

export function bail(msg) {
  console.error(`ERROR  ${msg}`);
  process.exit(2);
}

export function freePort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.once('error', rej);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
  });
}

export function portOpen(port) {
  return new Promise((res) => {
    const sock = connect(port, '127.0.0.1');
    sock.once('connect', () => { sock.destroy(); res(true); });
    sock.once('error', () => res(false));
  });
}

export function alive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

export async function waitGone(pid, ms = 10_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!alive(pid)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return !alive(pid);
}

// Processes whose command line names this journey's run dir (Chrome profiles live under its TMPDIR).
export function leftovers(runDir) {
  const out = execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' });
  return out.split('\n').filter((l) => l.includes(runDir) && !l.includes(`ps -axo`)).map((l) => l.trim());
}

// MCP client over stdio against the built server, the way an MCP client launches it.
export async function startMcp(j, { cwd = j.runDir } = {}) {
  const { Client } = await import(join(ROOT, 'node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js'));
  const { StdioClientTransport } = await import(join(ROOT, 'node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js'));
  const viewerPort = await freePort();
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER],
    cwd,
    env: j.env({ FRAMESMITH_VIEWER_PORT: String(viewerPort) }),
    stderr: 'pipe',
  });
  let stderr = '';
  transport.stderr?.on('data', (d) => { stderr += d; });
  const client = new Client({ name: 'banneret-verify', version: '0' });
  await client.connect(transport);
  const pid = transport.pid;
  j.started.push({ pid, label: 'mcp server' });
  return {
    client, pid, viewerPort,
    stderr: () => stderr,
    async call(name, args) {
      const r = await client.callTool({ name, arguments: args });
      return r;
    },
    async stop() {
      await client.close();
      const gone = await waitGone(pid);
      if (!gone) { try { process.kill(pid, 'SIGKILL'); } catch {} }
      return gone;
    },
  };
}

export function textOf(result) {
  return (result.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
}

// The first text item carries the tool's JSON; later items are extras (font warnings, hints).
export function jsonOf(result) {
  const first = (result.content ?? []).find((c) => c.type === 'text');
  try { return JSON.parse(first?.text ?? ''); } catch { return null; }
}

export function run(cmd, args, opts) {
  return new Promise((res) => {
    const child = spawn(cmd, args, opts);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => res({ code, stdout, stderr, pid: child.pid }));
  });
}

// Close out: stop anything still alive by PID, copy the end state, check nothing is left, remove the run dir.
export async function finish(j, forceExit) {
  for (const { pid, label } of j.started) {
    if (alive(pid)) {
      j.check(`${label} (pid ${pid}) already stopped at finish`, false, 'still alive, sent SIGKILL');
      try { process.kill(pid, 'SIGKILL'); } catch {}
      await waitGone(pid, 3000);
    }
  }
  if (existsSync(j.home)) cpSync(j.home, join(j.evidence, 'home-end-state'), { recursive: true });
  // Chrome helpers can take a moment to exit after the browser closes.
  let left = leftovers(j.runDir);
  for (let i = 0; i < 30 && left.length; i++) {
    await new Promise((r) => setTimeout(r, 200));
    left = leftovers(j.runDir);
  }
  j.check('no process left that names the run dir', left.length === 0, left.join(' | '));
  rmSync(j.runDir, { recursive: true, force: true });
  const failed = j.checks.filter((c) => !c.ok);
  const result = { journey: j.name, exit: failed.length ? 1 : 0, failed: failed.map((c) => c.label), checks: j.checks };
  j.write('result.json', result);
  console.log(failed.length ? `\nJOURNEY ${j.name} FAILED: ${failed.map((c) => c.label).join('; ')}` : `\nJOURNEY ${j.name} PASSED`);
  process.exit(forceExit ?? result.exit);
}

// Guard for the whole journey body: a crash still stops what was started, exit 2.
export async function guarded(j, body) {
  try {
    await body();
  } catch (err) {
    j.check(`journey body ran without throwing`, false, err?.stack ?? err);
    for (const { pid } of j.started) if (alive(pid)) { try { process.kill(pid, 'SIGTERM'); } catch {} await waitGone(pid, 5000); }
    await finish(j, 2);
  }
  await finish(j);
}

// Minimal PNG decoder: 8-bit RGB or RGBA, non-interlaced (what Chrome writes).
export function decodePng(buf) {
  const sig = '89504e470d0a1a0a';
  if (buf.subarray(0, 8).toString('hex') !== sig) throw new Error('not a PNG');
  let off = 8, width = 0, height = 0, colorType = 0, depth = 0, interlace = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; colorType = data[9]; interlace = data[12]; }
    if (type === 'IDAT') idat.push(data);
    if (type === 'IEND') break;
    off += 12 + len;
  }
  if (depth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) throw new Error(`unsupported PNG: depth ${depth} colorType ${colorType} interlace ${interlace}`);
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const px = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[y * stride + x - bpp] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? px[(y - 1) * stride + x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * stride + x] = v & 255;
    }
  }
  return {
    width, height,
    at(x, y) { const i = y * stride + x * bpp; return [px[i], px[i + 1], px[i + 2]]; },
    count(rgb, tol = 4) {
      let n = 0;
      for (let i = 0; i < px.length; i += bpp) if (Math.abs(px[i] - rgb[0]) <= tol && Math.abs(px[i + 1] - rgb[1]) <= tol && Math.abs(px[i + 2] - rgb[2]) <= tol) n++;
      return n;
    },
  };
}
