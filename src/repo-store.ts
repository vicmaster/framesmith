// Phase 10 — repo-bound canvas storage.
//
// When a project tree has a `.framesmith/` directory, that directory is the source
// of truth for a whole workspace: `workspace.json` (the binding + the workspace
// design system + the list of projects) and one subdirectory per project
// holding one open-JSON file per canvas (slug-named, full scene graph embedded).
// The global ~/.framesmith store keeps no copy of a bound canvas — a canvas is
// either repo-bound or global, never both, so there is nothing to reconcile.
//
//   .framesmith/
//     workspace.json        # workspace + projects[] + flattened design system
//     design-system/
//       design-tokens.json
//     ui/
//       bloom-landing.json
//
// This module is deliberately dependency-light (types only) so scene-graph.ts
// and workspaces.ts can both call into it without an import cycle. Higher-level
// orchestration (which workspace to migrate, how tokens layer) lives in bind.ts.

import { mkdirSync, writeFileSync, readFileSync, readdirSync, unlinkSync, existsSync, renameSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { homedir } from 'node:os';
import type { Canvas, DesignVariables, BuildLogEntry } from './types.js';
import { ASSETS_DIR, externalizeAssets, rehydrateAssets } from './assets.js';

export const REPO_DIR_NAME = '.framesmith';
export const WORKSPACE_FILE = 'workspace.json';
export const SCHEMA_VERSION = 1;

export interface RepoProjectEntry {
  id: string;
  name: string;
  /** Subdirectory under `.framesmith/` holding this project's canvas files. */
  dir: string;
  /** Project-level token overrides (Phase 9 layer above the canvas). */
  designSystem?: DesignVariables;
}

/** Binding metadata persisted to `.framesmith/workspace.json`. Carries the
 * workspace design system + per-project overrides so a fresh clone (with empty
 * global state) resolves tokens identically. */
export interface RepoWorkspaceFile {
  schemaVersion: number;
  workspaceId: string;
  workspaceName: string;
  designSystem?: DesignVariables;
  projects: RepoProjectEntry[];
  boundAt: string;
}

export type Backend =
  | { kind: 'global' }
  | { kind: 'repo'; root: string; dir: string };

let backend: Backend = { kind: 'global' };

/** Where a canvas goes when its project has no folder. */
const UNSORTED_DIR = 'unsorted';

/** The name of the project canvases go in when none is given. */
export const UNTITLED = 'Untitled';

// id → path of the canvas file relative to `.framesmith/` (e.g. `ui/login.json`),
// and projectId → its subdirectory name. Learned on load, assigned on write.
// One repo per server process, so module-level maps are sufficient.
const fileById = new Map<string, string>();
const projectDirById = new Map<string, string>();
// id → mtimeMs of the canvas file as the server last wrote/read it. Used to
// detect external edits (git pull, branch switch, hand-edit) before a write.
const mtimeById = new Map<string, number>();

export function getBackend(): Backend { return backend; }
export function isRepoBound(): boolean { return backend.kind === 'repo'; }

export function repoDir(): string {
  if (backend.kind !== 'repo') throw new Error('repoDir() called while not repo-bound');
  return backend.dir;
}
export function setRepoBackend(root: string, dir: string): void {
  backend = { kind: 'repo', root, dir };
}
export function setGlobalBackend(): void {
  backend = { kind: 'global' };
}

/** Reset all module state. Test-only — production has one backend per process. */
export function resetRepoState(): void {
  fileById.clear();
  projectDirById.clear();
  mtimeById.clear();
  backend = { kind: 'global' };
}

// --- Project ↔ subdirectory registry ---
export function registerProjectDir(projectId: string, dir: string): void {
  projectDirById.set(projectId, dir);
}
export function getProjectDir(projectId: string): string | undefined {
  return projectDirById.get(projectId);
}

/** A subdirectory name for a new project, unique among registered projects. */
export function uniqueProjectDir(name: string): string {
  const base = slugify(name);
  const taken = new Set(projectDirById.values());
  let candidate = base;
  let n = 2;
  while (taken.has(candidate)) candidate = `${base}-${n++}`;
  return candidate;
}

// --- Deterministic serialization ---
// Recursively sort object keys so the on-disk JSON is stable across writes and
// diffs cleanly in code review. Arrays keep their order (scene-graph child
// order is meaningful); only object keys are sorted.
function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortKeysDeep((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeysDeep(value), null, 2) + '\n';
}

// --- Slug / filename ---
function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || 'canvas';
}

function uniqueFilename(projectDir: string, name: string): string {
  const base = slugify(name);
  const taken = new Set(
    [...fileById.values()].filter((rel) => dirname(rel) === projectDir).map((rel) => basename(rel)),
  );
  let candidate = `${base}.json`;
  let n = 2;
  while (taken.has(candidate)) candidate = `${base}-${n++}.json`;
  return candidate;
}

// --- Atomic write (write to a sibling temp file, then rename) ---
export function writeAtomic(path: string, content: string): void {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, content);
  renameSync(tmp, path);
}

function fileMtime(path: string): number | null {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return null;
  }
}

/** A file's mtime and size, the "has it changed" key for set-aside files. */
export function fileStamp(path: string): string | null {
  try {
    const s = statSync(path);
    return `${s.mtimeMs}:${s.size}`;
  } catch {
    return null;
  }
}

// Files discovery has set aside, by absolute path → stamp: JSON that is not a
// canvas, a file that does not parse yet, and a canvas file this server
// deleted but could not unlink. Each is looked at again only once it changes.
const setAside = new Map<string, string>();

function setFileAside(path: string): void {
  const stamp = fileStamp(path);
  if (stamp) setAside.set(path, stamp);
}

// --- workspace.json ---
export function readWorkspaceFile(dir: string): RepoWorkspaceFile | null {
  const p = join(dir, WORKSPACE_FILE);
  if (!existsSync(p)) return null;
  try {
    const wf = JSON.parse(readFileSync(p, 'utf-8')) as RepoWorkspaceFile;
    return withUnsortedProject(dir, migrateWorkspaceFile(wf));
  } catch {
    return null;
  }
}

/** The project whose folder is `unsorted/`: the repo's own Untitled project,
 * for canvases made without a projectId. Its id comes from the workspace, so
 * every server, viewer and clone agrees on it before workspace.json lists it. */
export function unsortedProjectEntry(wf: RepoWorkspaceFile): RepoProjectEntry {
  return wf.projects.find((p) => p.dir === UNSORTED_DIR) ?? {
    id: `repo-proj-untitled-${wf.workspaceId.replace(/^repo-ws-/, '')}`,
    name: wf.projects.some((p) => p.name === UNTITLED) ? 'Unsorted' : UNTITLED,
    dir: UNSORTED_DIR,
  };
}

/** Versions up to 2.11.0 wrote canvases to `unsorted/` without listing it in
 * workspace.json, so nothing read them back. A folder that holds a canvas
 * counts as a project; the next workspace write records it. */
function withUnsortedProject(dir: string, wf: RepoWorkspaceFile): RepoWorkspaceFile {
  if (!Array.isArray(wf.projects) || wf.projects.some((p) => p.dir === UNSORTED_DIR)) return wf;
  let files: string[];
  try { files = readdirSync(join(dir, UNSORTED_DIR)); } catch { return wf; }
  if (!files.some((f) => f.endsWith('.json') && f !== BUILD_LOG_FILE)) return wf;
  return { ...wf, projects: [...wf.projects, unsortedProjectEntry(wf)] };
}

/** Forward/back-compat hook for `workspace.json`. Files from an older schema
 * get migrated up here; files from a newer framesmith are read best-effort with
 * a warning. Today there is only v1, so this is a near pass-through — but it is
 * the single place future migrations land. */
function migrateWorkspaceFile(wf: RepoWorkspaceFile): RepoWorkspaceFile {
  const v = typeof wf.schemaVersion === 'number' ? wf.schemaVersion : 1;
  if (v > SCHEMA_VERSION) {
    process.stderr.write(
      `Warning: ${WORKSPACE_FILE} schemaVersion ${v} is newer than this framesmith supports (${SCHEMA_VERSION}); reading best-effort.\n`,
    );
  }
  // (future) if (v < 2) { ...migrate v1 → v2... }
  return wf;
}

export function writeWorkspaceFile(dir: string, file: RepoWorkspaceFile): void {
  mkdirSync(dir, { recursive: true });
  writeAtomic(join(dir, WORKSPACE_FILE), stableStringify(file));
  recordWorkspaceFileState(dir);
}

// workspace.json's mtime + size per `.framesmith/` dir, as of our last
// SUCCESSFUL read or our last write — the workspace.json twin of `mtimeById`,
// so a bound server can tell its own write apart from an external one (git
// pull, branch switch, hand edit). Size rides along because two writes can
// share an mtime on coarse-timestamp filesystems (#222).
const workspaceStateByDir = new Map<string, string>();

function workspaceFileState(dir: string): string | null {
  try {
    const st = statSync(join(dir, WORKSPACE_FILE));
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return null;
  }
}

/** Record the file as seen. Only call after a successful read or our own
 * write — never after a failed read, or a later complete write that keeps the
 * same mtime would be taken as already seen (#222). */
export function recordWorkspaceFileState(dir: string): void {
  const st = workspaceFileState(dir);
  if (st === null) workspaceStateByDir.delete(dir);
  else workspaceStateByDir.set(dir, st);
}

/** True when workspace.json changed on disk since we last successfully read or
 * wrote it. A missing file is not a change (the in-memory copy is kept and the
 * next write recreates it); with nothing recorded yet, this baselines instead. */
export function workspaceFileModified(dir: string): boolean {
  const current = workspaceFileState(dir);
  if (current === null) return false;
  const recorded = workspaceStateByDir.get(dir);
  if (recorded === undefined) {
    workspaceStateByDir.set(dir, current);
    return false;
  }
  return current !== recorded;
}

// --- canvas IO (rootDir = the `.framesmith/` dir) ---
export function writeCanvasToDir(rootDir: string, canvas: Canvas): void {
  const projectDir = projectDirById.get(canvas.projectId) ?? UNSORTED_DIR;
  const targetDir = join(rootDir, projectDir);
  mkdirSync(targetDir, { recursive: true });
  let rel = fileById.get(canvas.id);
  // canvas_move changes projectId: the cached path points at the old project's
  // subdir. Relocate — delete the stale file and allocate a fresh path under the
  // new project dir — so on-disk layout matches the move (else the file lingers
  // in the old dir and the target project renders empty).
  if (rel && dirname(rel) !== projectDir) {
    try {
      const oldAbs = join(rootDir, rel);
      if (existsSync(oldAbs)) unlinkSync(oldAbs);
    } catch {}
    fileById.delete(canvas.id);
    rel = undefined;
  }
  if (!rel) {
    rel = join(projectDir, uniqueFilename(projectDir, canvas.name));
    fileById.set(canvas.id, rel);
  }
  const abs = join(rootDir, rel);
  // Extract inline data: images into assets/ so the committed JSON stays small
  // and diff-friendly. The in-memory canvas keeps its inline data.
  writeAtomic(abs, stableStringify(externalizeAssets(rootDir, canvas)));
  const m = fileMtime(abs);
  if (m !== null) mtimeById.set(canvas.id, m);
}

export function removeCanvasFromDir(rootDir: string, id: string): void {
  const rel = fileById.get(id);
  if (!rel) return;
  const p = join(rootDir, rel);
  try {
    if (existsSync(p)) unlinkSync(p);
  } catch {}
  if (existsSync(p)) {
    // Never let discovery load a deleted canvas back from a file that stayed.
    setFileAside(p);
    process.stderr.write(`Warning: canvas ${id} deleted, but its file ${p} could not be removed\n`);
  }
  fileById.delete(id);
  mtimeById.delete(id);
}

/** The ids of every canvas file the server knows in the repo, including one
 * whose last read failed (mid-write, merge conflict), so a refresh retries it. */
export function knownCanvasIds(): string[] {
  return [...fileById.keys()];
}

/** Whether a known canvas's file is still on disk (false for an unknown id). */
export function canvasFileExists(rootDir: string, id: string): boolean {
  const rel = fileById.get(id);
  return !!rel && existsSync(join(rootDir, rel));
}

/** Forget a canvas whose file was deleted outside the server. */
export function forgetCanvasFile(id: string): void {
  fileById.delete(id);
  mtimeById.delete(id);
}

/** Canvas files in the registered project folders that the server has not
 * loaded: added by a git pull, a branch switch or by hand, or moved from
 * another folder. Each is registered (path and mtime) and returned. A file
 * that does not parse yet, or repeats an id whose file is still on disk, is
 * skipped and looked at again next time. */
export function discoverCanvasFiles(rootDir: string): Canvas[] {
  const knownPaths = new Set(fileById.values());
  const out: Canvas[] = [];
  for (const [projectId, projectDir] of projectDirById) {
    const abs = join(rootDir, projectDir);
    let files: string[];
    try { files = readdirSync(abs).filter((f) => f.endsWith('.json')); } catch { continue; }
    for (const file of files) {
      const rel = join(projectDir, file);
      if (knownPaths.has(rel)) continue;
      const full = join(rootDir, rel);
      const stamp = fileStamp(full);
      if (stamp && setAside.get(full) === stamp) continue;
      let data: Canvas;
      try { data = JSON.parse(readFileSync(full, 'utf-8')) as Canvas; } catch { setFileAside(full); continue; } // mid-write
      if (!data || !data.id || !data.root) { setFileAside(full); continue; } // not a canvas
      // A copy of a canvas whose own file is still there: not set aside, so it
      // is adopted if that file goes away.
      const current = fileById.get(data.id);
      if (current && existsSync(join(rootDir, current))) continue;
      setAside.delete(full);
      fileUnder(data, projectId, projectDirById);
      fileById.set(data.id, rel);
      const m = fileMtime(full);
      if (m !== null) mtimeById.set(data.id, m);
      out.push(rehydrateAssets(rootDir, data));
    }
  }
  return out;
}

/** A canvas whose projectId names no project here is in the one its folder
 * belongs to. */
function fileUnder(canvas: Canvas, folderProjectId: string, known: { has(id: string): boolean }): void {
  if (!known.has(canvas.projectId)) canvas.projectId = folderProjectId;
}

/** Read every canvas file across all registered project subdirectories,
 * rebuilding the id → relative-path map. `projectDirById` must already be
 * populated (from `workspace.json`) before this is called. */
export function loadCanvasesFromDir(rootDir: string): Canvas[] {
  fileById.clear();
  mtimeById.clear();
  const out: Canvas[] = [];
  for (const [projectId, projectDir] of projectDirById) {
    const abs = join(rootDir, projectDir);
    if (!existsSync(abs)) continue;
    let files: string[];
    try {
      files = readdirSync(abs).filter((f) => f.endsWith('.json'));
    } catch {
      continue;
    }
    for (const file of files) {
      const full = join(abs, file);
      try {
        const data = JSON.parse(readFileSync(full, 'utf-8')) as Canvas;
        if (data.id && data.root) {
          fileById.set(data.id, join(projectDir, file));
          const m = fileMtime(full);
          if (m !== null) mtimeById.set(data.id, m);
          fileUnder(data, projectId, projectDirById);
          out.push(rehydrateAssets(rootDir, data));
        }
      } catch {}
    }
  }
  return out;
}

/** True if the canvas file changed on disk since the server last wrote/read it
 * (external git pull / branch switch / hand-edit), or if it was deleted. */
export function externallyModified(rootDir: string, id: string): boolean {
  const rel = fileById.get(id);
  if (!rel) return false;
  const current = fileMtime(join(rootDir, rel));
  if (current === null) return true; // file removed on disk
  const recorded = mtimeById.get(id);
  return recorded !== undefined && current !== recorded;
}

/** Re-read a single canvas file from disk, refreshing its recorded mtime.
 * Returns null if the file is gone or unreadable. */
export function readCanvasFile(rootDir: string, id: string): Canvas | null {
  const rel = fileById.get(id);
  if (!rel) return null;
  const p = join(rootDir, rel);
  try {
    const data = JSON.parse(readFileSync(p, 'utf-8')) as Canvas;
    if (!data.id || !data.root) return null;
    const m = fileMtime(p);
    if (m !== null) mtimeById.set(id, m);
    const folder = [...projectDirById].find(([, dir]) => dir === dirname(rel));
    if (folder) fileUnder(data, folder[0], projectDirById);
    return rehydrateAssets(rootDir, data);
  } catch {
    return null;
  }
}

// --- Discovery ---
/** Walk up from `startDir` to the filesystem root, returning the binding for
 * the nearest ancestor that contains `.framesmith/workspace.json`, else null. The
 * `workspace.json` marker (not a bare `.framesmith` dir) is required so an
 * unrelated directory is never mistaken for a binding. */
export function detectBinding(startDir: string): { root: string; dir: string } | null {
  let dir = startDir;
  while (true) {
    const candidate = join(dir, REPO_DIR_NAME);
    if (existsSync(join(candidate, WORKSPACE_FILE))) return { root: dir, dir: candidate };
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** The directory we treat as the project root when creating a new binding: the
 * nearest ancestor containing `.git`, else `startDir` itself. */
export function findRepoRoot(startDir: string): string {
  let dir = startDir;
  while (true) {
    if (existsSync(join(dir, '.git'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return startDir;
    dir = parent;
  }
}

/** Where discovery starts. `FRAMESMITH_PROJECT_DIR` overrides cwd for MCP
 * clients that don't launch the server in the user's project directory. */
export function projectStartDir(): string {
  return process.env.FRAMESMITH_PROJECT_DIR ?? process.env.CANVAS_MCP_PROJECT_DIR ?? process.cwd();
}

/** Where an agent's file paths start: the bound repo's root, or the root it
 * would get. */
export function picturePlace(): { root: string; assets?: string } {
  return backend.kind === 'repo'
    ? { root: backend.root, assets: join(backend.dir, ASSETS_DIR) }
    : { root: findRepoRoot(projectStartDir()) };
}

// --- Repo registry (Slice 2) ---
// The viewer can't scan the filesystem for bound repos, so each binding records
// its `.framesmith/` path in a global registry. The viewer reads the registry on
// load and mirrors those repos into its (read-only) gallery.

export function dataDir(): string {
  return process.env.FRAMESMITH_HOME ?? process.env.CANVAS_MCP_HOME ?? join(homedir(), '.framesmith');
}
function registryPath(): string {
  return join(dataDir(), 'registry.json');
}

/**
 * One-time rename of the pre-rebrand global store `~/.canvas-mcp` → `~/.framesmith`.
 * Runs at server/viewer startup before anything reads the data dir. No-op if an
 * explicit home env is set, if the new dir already exists, or if there's nothing
 * to migrate — so it's safe to call on every boot.
 */
export function migrateLegacyHome(): void {
  if (process.env.FRAMESMITH_HOME || process.env.CANVAS_MCP_HOME) return;
  const oldDir = join(homedir(), '.canvas-mcp');
  const newDir = join(homedir(), '.framesmith');
  if (!existsSync(oldDir) || existsSync(newDir)) return;
  try {
    renameSync(oldDir, newDir);
    process.stderr.write(`Migrated global store ${oldDir} → ${newDir}\n`);
  } catch (err) {
    process.stderr.write(`Warning: could not migrate ${oldDir} → ${newDir}: ${(err as Error).message}\n`);
  }
}

/** The `.framesmith/` directories of every known bound repo. */
export function readRegistry(): string[] {
  try {
    if (!existsSync(registryPath())) return [];
    const parsed = JSON.parse(readFileSync(registryPath(), 'utf-8')) as { repos?: unknown };
    return Array.isArray(parsed.repos) ? parsed.repos.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Record a bound repo's `.framesmith/` dir in the registry (idempotent). Called on
 * bind and whenever a bound server boots, so existing bindings self-register. */
export function registerRepo(canvasDir: string): void {
  try {
    const repos = readRegistry();
    if (repos.includes(canvasDir)) return;
    repos.push(canvasDir);
    mkdirSync(dataDir(), { recursive: true });
    writeAtomic(registryPath(), stableStringify({ repos }));
  } catch (err) {
    process.stderr.write(`Warning: could not update repo registry: ${(err as Error).message}\n`);
  }
}

/** Read a bound repo's canvases (rehydrated) together with each one's absolute
 * file path, without touching module state (backend / fileById / projectDirById).
 * Used by the viewer to mirror repos read-only and to write lifecycle changes
 * (archive/delete) back to the right file. */
export function readRepoCanvasEntries(canvasDir: string): Array<{ canvas: Canvas; absFile: string }> {
  const wf = readWorkspaceFile(canvasDir);
  if (!wf) return [];
  const known = new Set(wf.projects.map((p) => p.id));
  const out: Array<{ canvas: Canvas; absFile: string }> = [];
  for (const proj of wf.projects) {
    const abs = join(canvasDir, proj.dir);
    if (!existsSync(abs)) continue;
    let files: string[];
    try {
      files = readdirSync(abs).filter((f) => f.endsWith('.json'));
    } catch {
      continue;
    }
    for (const file of files) {
      const full = join(abs, file);
      try {
        const data = JSON.parse(readFileSync(full, 'utf-8')) as Canvas;
        if (!data.id || !data.root) continue;
        fileUnder(data, proj.id, known);
        out.push({ canvas: rehydrateAssets(canvasDir, data), absFile: full });
      } catch {}
    }
  }
  return out;
}

/** Convenience: just the canvases (the viewer's read-only mirror). */
export function readRepoCanvases(canvasDir: string): Canvas[] {
  return readRepoCanvasEntries(canvasDir).map((e) => e.canvas);
}

/** Write one canvas to a specific repo file (externalizing assets), targeting
 * an absolute path rather than the active backend. Used by the viewer to write
 * a lifecycle change back to a mirrored repo canvas. */
export function writeCanvasFileAt(canvasDir: string, absFile: string, canvas: Canvas): void {
  writeAtomic(absFile, stableStringify(externalizeAssets(canvasDir, canvas)));
}

/** Delete one repo canvas file by absolute path. */
export function deleteCanvasFileAt(absFile: string): void {
  try {
    if (existsSync(absFile)) unlinkSync(absFile);
  } catch {}
}

// --- Build log (Phase 11) ---
// A per-project log of provenance entries (which structure / preset / axes
// produced each canvas). Routed by the active backend exactly like canvases:
//   repo-bound → `.framesmith/<projectDir>/build-log.json` — per-project, lives
//                beside the project's canvas files and is git-committed.
//   global     → `~/.framesmith/build-logs.json` — a single file keyed by
//                projectId (the global store is flat, with no per-project subdirs;
//                matches the `workspaces.json` / `projects.json` index convention).
// Written via `stableStringify` so the committed repo log diffs cleanly and
// branch merges stay additive (entries appended in order). The diversification
// signal (Slice C) reads the last N entries to steer the next canvas.

const BUILD_LOG_FILE = 'build-log.json';        // repo: one per project subdir
const GLOBAL_BUILD_LOGS_FILE = 'build-logs.json'; // global: single keyed file

function globalBuildLogsPath(): string {
  return join(dataDir(), GLOBAL_BUILD_LOGS_FILE);
}

/** The build-log file path for a project in the repo backend. Falls back to the
 * `unsorted` subdir (mirroring `writeCanvasToDir`) when a project's dir isn't
 * registered, so read and write always agree on the location. */
function repoBuildLogPath(projectId: string): string {
  if (backend.kind !== 'repo') throw new Error('repoBuildLogPath() called while not repo-bound');
  const projectDir = projectDirById.get(projectId) ?? UNSORTED_DIR;
  return join(backend.dir, projectDir, BUILD_LOG_FILE);
}

/** Every build-log entry for a project, in build order (empty if none yet). */
export function readBuildLog(projectId: string): BuildLogEntry[] {
  if (backend.kind === 'repo') {
    const p = repoBuildLogPath(projectId);
    if (!existsSync(p)) return [];
    try {
      const parsed = JSON.parse(readFileSync(p, 'utf-8'));
      return Array.isArray(parsed) ? (parsed as BuildLogEntry[]) : [];
    } catch {
      return [];
    }
  }
  const p = globalBuildLogsPath();
  if (!existsSync(p)) return [];
  try {
    const all = JSON.parse(readFileSync(p, 'utf-8')) as Record<string, BuildLogEntry[]>;
    const entries = all?.[projectId];
    return Array.isArray(entries) ? entries : [];
  } catch {
    return [];
  }
}

/** Overwrite a project's build log (the routed write behind append + update). */
function writeBuildLog(projectId: string, entries: BuildLogEntry[]): void {
  try {
    if (backend.kind === 'repo') {
      const p = repoBuildLogPath(projectId);
      mkdirSync(dirname(p), { recursive: true });
      writeAtomic(p, stableStringify(entries));
      return;
    }
    const p = globalBuildLogsPath();
    let all: Record<string, BuildLogEntry[]> = {};
    if (existsSync(p)) {
      try {
        all = JSON.parse(readFileSync(p, 'utf-8')) as Record<string, BuildLogEntry[]>;
      } catch {
        all = {};
      }
    }
    all[projectId] = entries;
    mkdirSync(dataDir(), { recursive: true });
    writeAtomic(p, stableStringify(all));
  } catch (err) {
    process.stderr.write(`Warning: could not write build log: ${(err as Error).message}\n`);
  }
}

/** Append a provenance entry to a project's build log. */
export function appendBuildLog(projectId: string, entry: BuildLogEntry): void {
  writeBuildLog(projectId, [...readBuildLog(projectId), entry]);
}

/** Record a preset application in the build log: update the `preset` field on the
 * most-recent entry for `canvasId`, or append a minimal entry if the canvas has
 * none yet (A-T3 — a preset on a hand-built canvas is still logged, never dropped). */
export function recordPresetInBuildLog(
  projectId: string,
  canvasId: string,
  canvasName: string,
  preset: string,
): void {
  const log = readBuildLog(projectId);
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i].canvasId === canvasId) {
      log[i] = { ...log[i], preset, at: new Date().toISOString() };
      writeBuildLog(projectId, log);
      return;
    }
  }
  appendBuildLog(projectId, { canvasId, canvasName, preset, at: new Date().toISOString() });
}

/** Phase 13 — record a compact critique verdict in the build log: update the
 * most-recent entry for `canvasId`, or append a minimal one. Keeps only the
 * overall + needsRevision (the full rubric stays on the canvas metadata) so the
 * git-committed log stays small and diff-friendly. */
export function recordCritiqueInBuildLog(
  projectId: string,
  canvasId: string,
  canvasName: string,
  verdict: { overall: number; needsRevision: boolean },
): void {
  const log = readBuildLog(projectId);
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i].canvasId === canvasId) {
      log[i] = { ...log[i], critiqueOverall: verdict.overall, needsRevision: verdict.needsRevision, at: new Date().toISOString() };
      writeBuildLog(projectId, log);
      return;
    }
  }
  appendBuildLog(projectId, {
    canvasId, canvasName,
    critiqueOverall: verdict.overall, needsRevision: verdict.needsRevision,
    at: new Date().toISOString(),
  });
}
