// The project's test runner.
//
// Every test in this repo is a plain script: it prints PASS/FAIL lines and
// exits 0 or 1. That convention works and this runner does not change it — it
// just discovers the scripts, runs them, and reports. Before it existed the
// test files could only be run one at a time by hand, which is how two of them
// came to be failing at the v2.0.0 tag without anyone noticing.
//
// The folder a test lives in sets its tier:
//
//   test/unit     Node only. Run with Chrome made unlaunchable, so a unit test
//                 that reaches for a browser fails instead of passing quietly.
//   test/browser  launches Chrome
//   test/e2e      spawns the MCP server or the CLI
//   test/manual   needs a human or a running viewer; never run here
//
//   npm run test:fast   — test/unit
//   npm run test:full   — test/unit, test/browser and test/e2e
//   npm test            — test:fast
//
// Each test gets its own temp folder (TMPDIR, TMP and TEMP point at it), removed
// when the test ends — passed, failed or timed out — so the stores, repos and
// Chrome profiles tests make under os.tmpdir() never pile up.
//
// Pass substrings of a test's path to run a subset: `npx tsx scripts/run-tests.ts cliche`
// or `unit/` for a folder. `--root <dir>` reads the folders from another directory
// (the runner's own tests use it).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir, userInfo } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { buildIcons, iconsStale } from './build-icons.js';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// FRAMESMITH_TEST_TIMEOUT_MS overrides it (test/unit/test-runner-timeout.ts uses 3s).
const TIMEOUT_MS = Number(process.env.FRAMESMITH_TEST_TIMEOUT_MS) || 180_000;

/** A Chrome path that does not exist. A unit test that launches Chrome, through
 * src/screenshot.ts or src/browser.ts launchChrome, fails on it. */
const NO_CHROME = join(REPO, 'no-chrome-in-unit-tests');

/** What a failed launch prints: src/screenshot.ts's message, then Puppeteer's own. */
const LAUNCH_FAILURE = /Failed to launch Chrome for rendering|Tried to find the browser at the configured path/;

type Tier = 'fast' | 'full';
const TIER_FOLDERS: Record<Tier, string[]> = { fast: ['unit'], full: ['unit', 'browser', 'e2e'] };

const args = process.argv.slice(2);
const rootAt = args.indexOf('--root');
const root = rootAt >= 0 ? resolve(args[rootAt + 1]) : join(REPO, 'test');
if (rootAt >= 0) args.splice(rootAt, 2);
const tier: Tier = args.includes('--full') ? 'full' : 'fast';
const filters = args.filter((a) => !a.startsWith('--'));

// Tests read paths relative to the repo root (`resolve('src/index.ts')`).
process.chdir(REPO);

// The icons render from generated data (Phase 37 slice F); a fresh checkout,
// or one whose icon packages changed, gets it built before any test runs.
if (iconsStale()) {
  console.log('Building icons/ from the icon packages (scripts/build-icons.ts)…');
  buildIcons();
}

/** Test paths under the root, as `<folder>/<file>`. */
const discover = (folder: string): string[] => {
  const dir = join(root, folder);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.ts')).sort().map((f) => `${folder}/${f}`);
};

const selected = TIER_FOLDERS[tier]
  .flatMap(discover)
  .filter((t) => filters.length === 0 || filters.some((q) => t.includes(q)));

/** How many tests run at once. Every test already has its own temp folder,
 * store and Chrome profile, and none binds a fixed port, so they can share the
 * machine. Node-only tests are cheap: one per core, minus one for the runner,
 * up to 6. A browser or e2e test may start Chrome (300 MB or more each), so
 * those run half as many, up to 3. FRAMESMITH_TEST_JOBS sets both (1 runs the
 * suite one test at a time, as before). */
const CORES = availableParallelism();
const JOBS_OVERRIDE = Number(process.env.FRAMESMITH_TEST_JOBS) || 0;
const UNIT_JOBS = JOBS_OVERRIDE || Math.max(1, Math.min(6, CORES - 1));
const HEAVY_JOBS = JOBS_OVERRIDE || Math.max(1, Math.min(3, Math.floor(CORES / 2)));

/** tsx itself, not through npx: npx spends about half a second resolving it
 * on every start, about 90 seconds over the full tier. */
const TSX = join(REPO, 'node_modules', '.bin', 'tsx');

/** Every process under `pid`, however deep. */
function descendants(pid: number): number[] {
  const children = new Map<number, number[]>();
  for (const line of execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf-8' }).split('\n')) {
    const [child, parent] = line.trim().split(/\s+/).map(Number);
    children.set(parent, [...(children.get(parent) ?? []), child]);
  }
  const under = (parent: number): number[] => (children.get(parent) ?? []).flatMap((child) => [child, ...under(child)]);
  return under(pid);
}

/** End a test and all it started. Its process group is not enough: Puppeteer
 * gives each Chrome a group of its own, and a test killed outright never gets
 * to close it. */
function killTest(child: ChildProcess): void {
  if (!child.pid) return;
  let started: number[] = [];
  try { started = descendants(child.pid); } catch { /* no ps: the group is still killed */ }

  for (const target of [-child.pid, ...started]) {
    try { process.kill(target, 'SIGKILL'); } catch { /* already gone */ }
  }
}

/** The tests running now, each with its temp folder. Their process groups
 * don't get the terminal's Ctrl-C, so the runner passes an interrupt on to
 * every one, and removes their folders, before exiting. */
const running = new Map<ChildProcess, string>();
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    for (const [child, scratch] of running) {
      killTest(child);
      removeScratch(scratch);
    }
    process.exit(130);
  });
}

/** The system temp dir; each test's folder sits in it. A runner started by a
 * test (the runner's own tests) inherits the outer runner's base instead of
 * nesting its folders inside that test's, because tsx opens a Unix socket
 * under TMPDIR and macOS caps socket paths at about 104 characters. */
const SYSTEM_TMP = process.env.FRAMESMITH_RUN_TMP_BASE || tmpdir();

/** Caches that live in os.tmpdir(): tsx's compile cache (and its IPC socket)
 * and Node's module compile cache. A link to the shared one keeps each warm
 * across tests; removing the test's folder removes the link, never the cache. */
const SHARED_CACHES = [`tsx-${userInfo().uid}`, 'node-compile-cache'];
function linkCaches(scratch: string): void {
  for (const name of SHARED_CACHES) {
    const shared = join(SYSTEM_TMP, name);
    try { mkdirSync(shared, { recursive: true }); symlinkSync(shared, join(scratch, name), 'dir'); } catch { /* the tool makes its own */ }
  }
}

function removeScratch(dir: string): void {
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* a file still held open; the OS temp cleaner gets it */ }
}

type Result = { test: string; ok: boolean; why: string; ms: number; timedOut?: boolean; retried?: boolean };

function run(test: string): Promise<Result> {
  const unit = test.startsWith('unit/');
  const scratch = mkdtempSync(join(SYSTEM_TMP, 'framesmith-run-'));
  linkCaches(scratch);
  const env = {
    ...process.env,
    TMPDIR: scratch, TMP: scratch, TEMP: scratch,
    FRAMESMITH_RUN_TMP_BASE: SYSTEM_TMP,
    ...(unit ? { FRAMESMITH_CHROME_PATH: NO_CHROME, PUPPETEER_EXECUTABLE_PATH: NO_CHROME } : {}),
  };
  return new Promise((done) => {
    const started = Date.now();
    // Its own process group, so a timeout kills tsx AND the node it starts.
    // Killing only the process we spawned orphaned the one under it, which
    // kept the pipes open, and 'close' never fired: one hung test stalled the
    // whole run.
    const child = spawn(TSX, [join(root, test)], { stdio: ['ignore', 'pipe', 'pipe'], detached: true, env });
    running.set(child, scratch);
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => killTest(child), TIMEOUT_MS);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      running.delete(child);
      removeScratch(scratch);
      const ms = Date.now() - started;
      if (signal === 'SIGKILL') {
        // The last lines it printed say where it stopped; without them a hang is a guess.
        const tail = out.trimEnd().split('\n').slice(-8).map((l) => `        | ${l.slice(0, 200)}`).join('\n');
        return done({ test, ok: false, timedOut: true, why: `timed out after ${TIMEOUT_MS / 1000}s${tail ? `, last output:\n${tail}` : ', with no output'}`, ms });
      }
      if (code === 0) return done({ test, ok: true, why: '', ms });

      const first = out.split('\n').filter((l) => /^FAIL|Error|error TS/.test(l))[0] ?? `exit ${code}`;
      const launched = unit && LAUNCH_FAILURE.test(out)
        ? '\n        this test launches Chrome: move it to test/browser'
        : '';
      done({ test, ok: false, why: first.trim().slice(0, 160) + launched, ms });
    });
  });
}

/** Run tests `jobs` at a time, printing each result as it finishes. */
async function pool(tests: string[], jobs: number): Promise<Result[]> {
  const results: Result[] = [];
  const queue = [...tests];
  const worker = async () => {
    for (let test = queue.shift(); test !== undefined; test = queue.shift()) {
      const r = await run(test);
      results.push(r);
      console.log(r.ok ? `  ok    ${test}  ${(r.ms / 1000).toFixed(1)}s` : `  FAIL  ${test}  ${r.why}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, tests.length) }, worker));
  return results;
}

/** Each test's last duration, so the slowest start first and the run does not
 * end on one long test running alone. Kept in node_modules/.cache (ignored by
 * git, absent in a fresh checkout or CI, where the order is alphabetical). */
const TIMES_FILE = join(REPO, 'node_modules', '.cache', 'framesmith-test-times.json');
const lastTimes: Record<string, number> = (() => {
  try { return JSON.parse(readFileSync(TIMES_FILE, 'utf-8')); } catch { return {}; }
})();
const slowestFirst = (tests: string[]) => [...tests].sort((a, b) => (lastTimes[b] ?? Infinity) - (lastTimes[a] ?? Infinity) || a.localeCompare(b));

const unitTests = slowestFirst(selected.filter((t) => t.startsWith('unit/')));
const heavyTests = slowestFirst(selected.filter((t) => !t.startsWith('unit/')));
console.log(`${selected.length} tests (${tier} tier)${filters.length ? ` matching ${filters.join(', ')}` : ''}, ${UNIT_JOBS} at a time${heavyTests.length ? ` (${HEAVY_JOBS} for browser and e2e)` : ''}\n`);

const started = Date.now();
const results = [...await pool(unitTests, UNIT_JOBS), ...await pool(heavyTests, HEAVY_JOBS)];

// Under parallel load a browser test now and then stops making progress until the
// timeout kills it, then passes in seconds on its own (seen in about one parallel
// full run in three; no render step was found to hang). A test that timed out while
// others ran beside it gets one more run, alone. Passing then counts as passed but is
// listed, so the flake stays visible; timing out again is a failure. Ordinary
// failures are never retried.
const parallel = UNIT_JOBS > 1 || HEAVY_JOBS > 1;
const stuck = parallel ? results.filter((r) => r.timedOut) : [];
if (stuck.length) console.log(`\nRetrying ${stuck.length} test(s) that timed out under parallel load, one at a time:`);
for (const first of stuck) {
  const again = await run(first.test);
  console.log(again.ok ? `  ok    ${first.test}  ${(again.ms / 1000).toFixed(1)}s (on retry)` : `  FAIL  ${first.test}  ${again.why}`);
  results[results.indexOf(first)] = again.ok ? { ...again, retried: true } : again;
}
const failures = results.filter((r) => !r.ok).sort((a, b) => a.test.localeCompare(b.test));
if (root === join(REPO, 'test')) {
  for (const r of results) if (r.ok) lastTimes[r.test] = r.ms;
  try { mkdirSync(dirname(TIMES_FILE), { recursive: true }); writeFileSync(TIMES_FILE, JSON.stringify(lastTimes)); } catch { /* ordering is only an optimisation */ }
}
const passed = results.length - failures.length;

console.log(`\n${passed}/${selected.length} passed in ${((Date.now() - started) / 1000).toFixed(0)}s`);
const retried = results.filter((r) => r.retried);
if (retried.length) console.log(`passed on retry after timing out under parallel load: ${retried.map((r) => r.test).join(', ')}`);
const slowest = results.filter((r) => r.ok).sort((a, b) => b.ms - a.ms).slice(0, 5);
if (results.length > 5) console.log(`slowest: ${slowest.map((r) => `${r.test} ${(r.ms / 1000).toFixed(1)}s`).join(', ')}`);
if (tier === 'fast') {
  const skipped = discover('browser').length + discover('e2e').length;
  if (skipped) console.log(`${skipped} browser and e2e tests not run in this tier — use npm run test:full`);
}

if (failures.length) {
  console.log(`\n${failures.length} failing:`);
  for (const f of failures) console.log(`  ${f.test}  ${f.why}`);
  process.exit(1);
}
