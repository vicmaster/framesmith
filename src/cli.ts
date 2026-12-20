// Phase 23 slice C (#148, #149) — the CI entry points. Sync being *available*
// but never *demanded* is exactly how both #148 incidents happened, so the
// gate checks must be runnable where they fail loudly: a pre-commit hook or a
// CI job, no MCP client involved.
//
//   framesmith verify <canvasIdOrName> --hash <sha256r:...>  exit 0 match / 1 mismatch / 2 error
//   framesmith check-drift <canvasIdOrName> --url <url>      exit 0 in-sync / 1 drift / 2 error
//
// Shared flags: --project-dir <dir> (where the .framesmith/ walk starts,
// default cwd), --json (machine output). check-drift also takes --viewport
// WxH, --selector <css>, --wait-for <selector|ms>. `verify` never touches
// Chrome; `check-drift` needs it (same import pipeline as canvas_import_url).
// Gated pages (auth headers/cookies) are the MCP tool's job — credentials
// don't belong in shell history.
//
// Later commands live here too: `share`, `import-feedback`, and
//
//   framesmith bind [dir]                                    exit 0 bound / 2 error
//
// Kept free of MCP/server imports; Chrome-touching modules load lazily inside
// the check-drift branch so `verify` stays fast enough for a pre-commit hook.

import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { detectBinding, projectStartDir, readWorkspaceFile, setRepoBackend, migrateLegacyHome, registerRepo } from './repo-store.js';
import { loadPersistedWorkspaces, ensureDefaultWorkspaceAndProject, listProjects, listWorkspaces, loadRepoWorkspace } from './workspaces.js';
import { loadPersistedCanvases, listCanvases, getCanvas, touchCanvas } from './scene-graph.js';
import { canvasVersionHash, checkVersionHash } from './version.js';
import { computeStructuralDrift } from './drift.js';
import { expandTree } from './expand.js';
import { treeAt } from './sizes.js';
import type { Canvas } from './types.js';

interface CliFlags {
  url?: string;
  hash?: string;
  projectDir?: string;
  json: boolean;
  viewport?: { width: number; height: number };
  selector?: string;
  waitFor?: string | number;
  out?: string;
  name?: string;
  projects?: string[];
}

const USAGE = `framesmith commands:

  framesmith verify <canvasIdOrName> --hash <sha256r:...>
      Exit 0 when the recorded hash still matches the canvas, 1 when the
      design changed since it was recorded, 2 on error. Chrome-free.
      A missing --hash is an error (exit 2), never a skip. Legacy sha256:
      hashes still verify, with a warning: they don't cover inherited
      workspace/project tokens.

  framesmith check-drift <canvasIdOrName> --url <http(s)://...>
      Structural drift between the canvas and the live page.
      Exit 0 in sync, 1 drifted, 2 on error. Needs Chrome.
      Extra flags: --viewport WxH, --selector <css>, --wait-for <selector|ms>

  framesmith share <projectOrCanvas> [--out <file or folder>]
      One HTML file someone else can review: they click, comment, and send a
      comments file back. Saved in the current folder unless --out says where.

  framesmith import-feedback <comments.json>
      Put a reviewer's comments on the canvases they were made on.

  framesmith bind [dir] [--name <workspace>] [--project <name>]...
      Keep a repo's canvases in its own .framesmith/ folder, as files you
      commit. Does from a terminal what the init tool does in a session, so a
      setup script can bind a repo before any agent runs. The folder goes at
      the nearest git root above dir (default: here). New workspaces get the
      projects Foundations and UI unless --project names others. Safe to run
      again: a repo already bound is kept, and gains any project it lacks.
      --name only names a new workspace. --project-dir works in place of dir.
      Exit 0 bound, 2 on error.

  Shared flags: --project-dir <dir>  start the .framesmith/ discovery there
                --json               machine-readable output

Run with no arguments to start the MCP server (the default).`;

function parseFlags(args: string[]): { positional: string[]; flags: CliFlags } | { error: string } {
  const positional: string[] = [];
  const flags: CliFlags = { json: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) { positional.push(a); continue; }
    const next = () => {
      const v = args[++i];
      if (v === undefined) throw new Error(`${a} requires a value`);
      return v;
    };
    try {
      switch (a) {
        case '--url': flags.url = next(); break;
        case '--hash': flags.hash = next(); break;
        case '--project-dir': flags.projectDir = next(); break;
        case '--json': flags.json = true; break;
        case '--out': flags.out = next(); break;
        case '--name': flags.name = next(); break;
        case '--project': (flags.projects ??= []).push(next()); break;
        case '--selector': flags.selector = next(); break;
        case '--wait-for': {
          const v = next();
          flags.waitFor = /^\d+$/.test(v) ? parseInt(v, 10) : v;
          break;
        }
        case '--viewport': {
          const m = next().match(/^(\d+)x(\d+)$/i);
          if (!m) return { error: '--viewport expects WIDTHxHEIGHT, e.g. 1440x900' };
          flags.viewport = { width: parseInt(m[1], 10), height: parseInt(m[2], 10) };
          break;
        }
        default: return { error: `Unknown flag ${a}\n\n${USAGE}` };
      }
    } catch (err) {
      return { error: (err as Error).message };
    }
  }
  return { positional, flags };
}

/** Mirror the server's boot: bind to the repo when a .framesmith/ marker is
 * found walking up from the project dir, else the global store. Read-only —
 * no registry self-registration, nothing written. */
function loadStore(projectDir?: string): { bound: string | null } {
  if (projectDir) process.env.FRAMESMITH_PROJECT_DIR = projectDir;
  migrateLegacyHome();
  const binding = detectBinding(projectStartDir());
  const repoFile = binding ? readWorkspaceFile(binding.dir) : null;
  if (binding && repoFile) {
    setRepoBackend(binding.root, binding.dir);
    loadRepoWorkspace(repoFile);
    loadPersistedCanvases();
    return { bound: binding.dir };
  }
  loadPersistedWorkspaces();
  ensureDefaultWorkspaceAndProject();
  loadPersistedCanvases();
  return { bound: null };
}

/** Resolve by exact id first, then by exact name (case-insensitive). An
 * ambiguous name is an error — a gate must never check the wrong canvas. */
function resolveCanvas(ref: string): { canvas: Canvas } | { error: string } {
  const byId = getCanvas(ref);
  if (byId) return { canvas: byId };
  const matches = listCanvases().filter((c) => c.name.toLowerCase() === ref.toLowerCase() && !c.archived);
  if (matches.length === 1) return { canvas: getCanvas(matches[0].id)! };
  if (matches.length > 1) {
    return { error: `Canvas name "${ref}" is ambiguous — matches ${matches.map((m) => `${m.id} (project ${m.projectId})`).join(', ')}. Use the id.` };
  }
  return { error: `Canvas "${ref}" not found (by id or name). Available: ${listCanvases().filter((c) => !c.archived).map((c) => `${c.name} [${c.id}]`).join(', ') || '(none)'}` };
}

/** `share` and `import-feedback`: the two ends of a review by someone else. */
async function runReview(command: 'share' | 'import-feedback', rest: string[]): Promise<number> {
  const parsed = parseFlags(rest);
  if ('error' in parsed) { process.stderr.write(parsed.error + '\n'); return 2; }
  const { positional: [ref], flags } = parsed;
  if (!ref) { process.stderr.write(`Missing ${command === 'share' ? '<projectOrCanvas>' : '<comments.json>'}.\n\n${USAGE}\n`); return 2; }
  const review = await import('./review-file.js');
  loadStore(flags.projectDir);

  try {
    if (command === 'import-feedback') {
      const result = review.importComments(review.readReviewFile(ref, process.cwd()), getCanvas, touchCanvas);
      process.stdout.write(flags.json ? JSON.stringify(result, null, 2) + '\n'
        : [`${result.added} comment${result.added === 1 ? '' : 's'} from ${result.reviewer} added${result.alreadyThere ? `, ${result.alreadyThere} already there` : ''}.`,
          ...result.canvases.filter((c) => c.added).map((c) => `  ${c.name}: ${c.added}${c.changedSince ? ' (the design changed since the review was made)' : ''}`),
          ...(result.notHere ? [`Not in this project: ${result.notHere.join(', ')}`] : [])].join('\n') + '\n');
      return result.canvases.length ? 0 : 1;
    }

    const projects = listWorkspaces().flatMap((w) => listProjects(w.id));
    const named = projects.filter((p) => p.id === ref || p.name.toLowerCase() === ref.toLowerCase());
    if (named.length > 1) throw new Error(`"${ref}" names ${named.length} projects. Use an id: ${named.map((p) => p.id).join(', ')}.`);
    let canvases: Canvas[];
    if (named.length) canvases = review.reviewCanvases(named[0].id);
    else {
      const found = resolveCanvas(ref);
      if ('error' in found) throw new Error(`No project or canvas is called "${ref}". Projects: ${projects.map((p) => p.name).join(', ')}.`);
      canvases = [found.canvas];
    }
    if (!canvases.length) throw new Error(`"${ref}" has no screens to review yet.`);

    const title = named[0]?.name ?? canvases[0].name;
    const { html, fontWarnings } = await review.buildReviewFile(canvases, title);
    const path = review.saveReview(html, flags.out ?? '.', title, process.cwd());
    for (const warning of fontWarnings) process.stderr.write(`Font: ${warning}\n`);
    process.stdout.write(flags.json ? JSON.stringify({ path, screens: canvases.length }, null, 2) + '\n'
      : `${path}\n${canvases.length} screen${canvases.length === 1 ? '' : 's'}. Send the file, or put it on any static host. The reviewer sends back a comments file: framesmith import-feedback <file>\n`);
    return 0;
  } catch (err) {
    process.stderr.write((err as Error).message + '\n');
    return 2;
  }
}

/** `bind`: the `init` tool's binding, from a terminal. */
async function runBind(rest: string[]): Promise<number> {
  const parsed = parseFlags(rest);
  if ('error' in parsed) { process.stderr.write(parsed.error + '\n'); return 2; }
  const { positional, flags } = parsed;
  const dir = resolve(positional[0] ?? flags.projectDir ?? process.cwd());
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) { process.stderr.write(`No folder at ${dir}.\n`); return 2; }

  const { initWorkspace } = await import('./bind.js');
  const alreadyBound = loadStore(dir).bound !== null;
  const result = initWorkspace({ dir, workspaceName: flags.name, projects: flags.projects });
  if (!result.ok) { process.stderr.write(result.error + '\n'); return 2; }

  const { workspace, projects, projectsCreated } = result;
  // loadStore registers nothing, so a repo bound elsewhere (a fresh clone) is
  // registered here for the viewer to show it.
  if (workspace.canvasDir) registerRepo(workspace.canvasDir);

  if (flags.json) {
    process.stdout.write(JSON.stringify({ bound: workspace.canvasDir, alreadyBound, workspace, projects, projectsCreated }, null, 2) + '\n');
    return 0;
  }
  const added = alreadyBound && projectsCreated.length ? `\nAdded: ${projectsCreated.join(', ')}` : '';
  process.stdout.write(`${alreadyBound ? 'Already bound' : 'Bound'}: ${workspace.canvasDir}\n`
    + `Workspace "${workspace.name}", projects: ${projects.map((p) => p.name).join(', ')}${added}\n`
    + (alreadyBound ? '' : 'Commit .framesmith/ so the canvases travel with the repo.\n'));
  return 0;
}

export async function runCli(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (command === 'help' || command === '--help' || command === '-h') {
    const { SETUP_USAGE } = await import('./setup.js');
    process.stdout.write(`${SETUP_USAGE}\n\n${USAGE}\n`);
    return 0;
  }
  // Phase 37 slice B: the setup commands live in their own module.
  if (command === 'install' || command === 'uninstall' || command === 'update' || command === 'doctor') {
    const { runSetup, realDeps } = await import('./setup.js');
    return runSetup(command, rest, realDeps());
  }
  if (command === 'share' || command === 'import-feedback') return runReview(command, rest);
  if (command === 'bind') return runBind(rest);
  if (command !== 'verify' && command !== 'check-drift') {
    process.stderr.write(`Unknown command "${command}"\n\n${USAGE}\n`);
    return 2;
  }
  const parsed = parseFlags(rest);
  if ('error' in parsed) { process.stderr.write(parsed.error + '\n'); return 2; }
  const { positional, flags } = parsed;
  const ref = positional[0];
  if (!ref) { process.stderr.write(`Missing <canvasIdOrName>.\n\n${USAGE}\n`); return 2; }

  const { bound } = loadStore(flags.projectDir);
  const resolved = resolveCanvas(ref);
  if ('error' in resolved) { process.stderr.write(resolved.error + '\n'); return 2; }
  const { canvas } = resolved;

  if (command === 'verify') {
    if (!flags.hash) { process.stderr.write(`verify requires --hash <sha256r:...>\n`); return 2; }
    const { versionHash, matches, warning } = checkVersionHash(canvas, flags.hash);
    if (flags.json) {
      process.stdout.write(JSON.stringify({ canvasId: canvas.id, name: canvas.name, versionHash, expectedHash: flags.hash, matches, bound, ...(warning ? { warning } : {}) }, null, 2) + '\n');
    } else {
      if (warning) process.stderr.write(`WARNING — ${warning}\n`);
      process.stdout.write(matches
        ? `OK — "${canvas.name}" still matches ${flags.hash}\n`
        : `STALE — "${canvas.name}" is now ${versionHash}; the recorded approval (${flags.hash}) no longer describes the current design.\n`);
    }
    return matches ? 0 : 1;
  }

  if (command === 'check-drift') {
    if (!flags.url || !/^https?:\/\//i.test(flags.url)) {
      process.stderr.write(`check-drift requires --url <http(s)://...>\n`);
      return 2;
    }
    // Lazy: this path (and only this path) needs the import pipeline + Chrome.
    const { importForDrift } = await import('./import.js');
    const { shutdown } = await import('./screenshot.js');
    try {
      const w = flags.viewport?.width ?? (typeof canvas.root.width === 'number' ? canvas.root.width : 1440);
      const h = flags.viewport?.height ?? (typeof canvas.root.height === 'number' ? canvas.root.height : 900);
      const imported = await importForDrift(flags.url, { viewport: { width: w, height: h }, selector: flags.selector, waitFor: flags.waitFor });
      const drift = computeStructuralDrift(treeAt(expandTree(canvas.root, canvas).root, w), imported.root, imported.textRoot);
      const versionHash = canvasVersionHash(canvas);
      if (flags.json) {
        process.stdout.write(JSON.stringify({ canvasId: canvas.id, name: canvas.name, versionHash, url: flags.url, ...drift }, null, 2) + '\n');
      } else {
        const blocking = drift.findings.filter((f) => f.severity !== 'info');
        process.stdout.write(drift.inSync
          ? `IN SYNC — "${canvas.name}" structurally matches ${flags.url} (${versionHash})\n`
          : `DRIFTED — "${canvas.name}" vs ${flags.url}: ${blocking.length} finding(s)\n${blocking.map((f) => `  [${f.severity}] ${f.kind}: ${f.detail}`).join('\n')}\n`);
      }
      return drift.inSync ? 0 : 1;
    } catch (err) {
      process.stderr.write(`check-drift failed: ${(err as Error).message}\n`);
      return 2;
    } finally {
      await shutdown();
    }
  }

  return 2; // unreachable — command validated above
}
