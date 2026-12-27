// Phase 7 slice 1: Workspace + Project persistence and CRUD.
//
// Workspaces and Projects each live in a single JSON index file on disk
// (`workspaces.json`, `projects.json`) under the data dir. They're small
// enough that a single-file index is simpler than per-entity files, and it
// makes the listing operation a cheap in-memory map lookup.
//
// MCP tool exposure is deferred to slice 2 — this module is the in-memory
// + on-disk foundation everything else builds on.

import { nanoid } from 'nanoid';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { DEFAULT_PROJECT_ID, DEFAULT_WORKSPACE_ID, type Canvas, type DesignVariables, type Project, type Workspace } from './types.js';
import { mergeDesignTokens, patchTokens, withoutRetiredSeeds, type TokenPatch } from './variables.js';
import { isRepoBound, repoDir, writeWorkspaceFile, readWorkspaceFile, recordWorkspaceFileState, workspaceFileModified, registerProjectDir, getProjectDir, uniqueProjectDir, unsortedProjectEntry, UNTITLED, type RepoWorkspaceFile } from './repo-store.js';

const workspaces = new Map<string, Workspace>();
const projects = new Map<string, Project>();

// When repo-bound, the single virtual workspace + its projects come from
// `.framesmith/workspace.json`. We keep the parsed file around so mutations
// (rename, design-system edits, project create/delete) can be written back to
// it instead of the global workspaces.json / projects.json indexes.
let repoWorkspaceFile: RepoWorkspaceFile | null = null;

// `FRAMESMITH_HOME` lets tests redirect persistence to a tmp dir without
// touching the real ~/.framesmith tree. Resolved per call so an env var set
// after module import (e.g. by a test harness) still takes effect.
function dataDir(): string {
  return process.env.FRAMESMITH_HOME ?? process.env.CANVAS_MCP_HOME ?? join(homedir(), '.framesmith');
}
function workspacesPath(): string { return join(dataDir(), 'workspaces.json'); }
function projectsPath(): string { return join(dataDir(), 'projects.json'); }

function ensureDataDir(): void {
  mkdirSync(dataDir(), { recursive: true });
}

function writeAtomic(path: string, content: string): void {
  ensureDataDir();
  writeFileSync(path, content);
}

function persistWorkspaces(): void {
  if (isRepoBound()) { persistRepoWorkspaceFile(); return; }
  try {
    writeAtomic(workspacesPath(), JSON.stringify([...workspaces.values()], null, 2));
  } catch (err) {
    process.stderr.write(`Warning: Could not persist workspaces: ${(err as Error).message}\n`);
  }
}

function persistProjects(): void {
  if (isRepoBound()) { persistRepoWorkspaceFile(); return; }
  try {
    writeAtomic(projectsPath(), JSON.stringify([...projects.values()], null, 2));
  } catch (err) {
    process.stderr.write(`Warning: Could not persist projects: ${(err as Error).message}\n`);
  }
}

/**
 * Load the virtual workspace + its projects that back a repo-bound session
 * from a parsed `.framesmith/workspace.json`. The workspace design system + each
 * project's overrides are preserved as separate layers so `getCanvasTokens`
 * resolves them exactly as Phase 9 does. Project → subdirectory mappings are
 * registered with the repo store so canvas IO lands in the right subdir.
 * Virtual entries never reach the global indexes — they are written back only
 * via `persistRepoWorkspaceFile`.
 */
export function loadRepoWorkspace(wf: RepoWorkspaceFile): void {
  workspaces.clear();
  projects.clear();
  repoWorkspaceFile = wf;
  workspaces.set(wf.workspaceId, {
    id: wf.workspaceId,
    name: wf.workspaceName,
    createdAt: wf.boundAt,
    designSystem: wf.designSystem,
  });
  for (const p of wf.projects) {
    projects.set(p.id, {
      id: p.id,
      workspaceId: wf.workspaceId,
      name: p.name,
      createdAt: wf.boundAt,
      designSystem: p.designSystem,
    });
    registerProjectDir(p.id, p.dir);
  }
  if (isRepoBound()) recordWorkspaceFileState(repoDir());
}

/**
 * Reload the bound repo's workspace.json when it changed on disk under this
 * process (git pull, branch switch, hand edit) — the workspace.json twin of
 * scene-graph's `ensureFresh`. Without it the server kept rendering with the
 * old design system, and its next workspace/project write put the old copy
 * back over the pulled change. Workspace/project mutations persist
 * immediately, so memory never holds unsaved state a reload could drop.
 * Called first by every function that reads or writes workspace/project state.
 *
 * #222: a file that exists but can't be parsed (half-written mid-pull, or git
 * merge-conflict markers) is never recorded as seen, so every call retries
 * until it parses. Reads keep the in-memory copy meanwhile; writes are REFUSED,
 * since writing the in-memory copy would silently throw away whatever the
 * file now holds (both sides of a conflict).
 */
let unreadableWarned: string | null = null;
function ensureWorkspaceFresh(intent: 'read' | 'write' = 'read'): void {
  if (!isRepoBound() || !repoWorkspaceFile) return;
  const dir = repoDir();
  if (!workspaceFileModified(dir)) return;
  const wf = readWorkspaceFile(dir);
  if (!wf) {
    const path = join(dir, 'workspace.json');
    if (unreadableWarned !== path) {
      process.stderr.write(`Warning: ${path} changed on disk but can't be read; keeping the in-memory copy and refusing workspace/project writes until it parses\n`);
      unreadableWarned = path;
    }
    if (intent === 'write') {
      throw new Error(`Can't save: ${path} can't be read — is there an unresolved git merge conflict, or is a write still in progress? framesmith won't overwrite it with its in-memory copy. Resolve the conflict (or wait for the write to finish) so the file is valid JSON, then retry. If you're an agent, tell the user rather than choosing a side of the conflict yourself.`);
    }
    return;
  }
  unreadableWarned = null;
  loadRepoWorkspace(wf); // records the file as seen
  process.stderr.write(`workspace.json reloaded from disk (external change detected)\n`);
}

/** Reload workspace.json if it changed on disk, so a project a git pull
 * added has its folder registered before its canvas files are looked for. */
export function refreshWorkspace(): void {
  ensureWorkspaceFresh();
}

/**
 * Additively merge a repo's virtual workspace + projects into the in-memory
 * maps without clearing them or touching backend state (Slice 2). Used by the
 * viewer to show registered repos alongside the global store. Repo ids are
 * `repo-ws-*` / `repo-proj-*`, so they never collide with global entries.
 */
export function mergeRepoWorkspace(wf: RepoWorkspaceFile): void {
  workspaces.set(wf.workspaceId, {
    id: wf.workspaceId,
    name: wf.workspaceName,
    createdAt: wf.boundAt,
    designSystem: wf.designSystem,
  });
  for (const p of wf.projects) {
    projects.set(p.id, {
      id: p.id,
      workspaceId: wf.workspaceId,
      name: p.name,
      createdAt: wf.boundAt,
      designSystem: p.designSystem,
    });
  }
}

/** Rewrite `.framesmith/workspace.json` from the in-memory virtual workspace + its
 * projects. There is exactly one workspace when bound; its projects keep their
 * stable subdirectories (looked up via the repo store). */
function persistRepoWorkspaceFile(): void {
  if (!isRepoBound() || !repoWorkspaceFile) return;
  const ws = [...workspaces.values()][0];
  if (!ws) return;
  repoWorkspaceFile.workspaceName = ws.name;
  repoWorkspaceFile.designSystem = ws.designSystem;
  repoWorkspaceFile.projects = [...projects.values()]
    .filter((p) => p.workspaceId === ws.id)
    .map((p) => ({
      id: p.id,
      name: p.name,
      dir: getProjectDir(p.id) ?? uniqueProjectDir(p.name),
      designSystem: p.designSystem,
    }));
  try {
    writeWorkspaceFile(repoDir(), repoWorkspaceFile);
  } catch (err) {
    process.stderr.write(`Warning: Could not persist repo workspace file: ${(err as Error).message}\n`);
  }
}

/** Load workspaces + projects from disk into memory. Called at server startup. */
export function loadPersistedWorkspaces(): { workspaces: number; projects: number } {
  workspaces.clear();
  projects.clear();
  try {
    if (existsSync(workspacesPath())) {
      const parsed = JSON.parse(readFileSync(workspacesPath(), 'utf-8')) as Workspace[];
      for (const w of parsed) {
        if (w && typeof w.id === 'string') workspaces.set(w.id, w);
      }
    }
  } catch {}
  try {
    if (existsSync(projectsPath())) {
      const parsed = JSON.parse(readFileSync(projectsPath(), 'utf-8')) as Project[];
      for (const p of parsed) {
        if (p && typeof p.id === 'string' && typeof p.workspaceId === 'string') projects.set(p.id, p);
      }
    }
  } catch {}
  return { workspaces: workspaces.size, projects: projects.size };
}

/**
 * Ensure the built-in `Personal` workspace + `Untitled` project exist. Stable
 * IDs (`DEFAULT_WORKSPACE_ID` / `DEFAULT_PROJECT_ID`) make this idempotent —
 * safe to call on every startup, and migration logic can rely on these IDs
 * being valid targets without first checking.
 */
export function ensureDefaultWorkspaceAndProject(): { workspaceId: string; projectId: string } {
  const now = new Date().toISOString();
  let workspaceCreated = false;
  let projectCreated = false;

  if (!workspaces.has(DEFAULT_WORKSPACE_ID)) {
    workspaces.set(DEFAULT_WORKSPACE_ID, { id: DEFAULT_WORKSPACE_ID, name: 'Personal', createdAt: now });
    workspaceCreated = true;
  }
  if (!projects.has(DEFAULT_PROJECT_ID)) {
    projects.set(DEFAULT_PROJECT_ID, { id: DEFAULT_PROJECT_ID, workspaceId: DEFAULT_WORKSPACE_ID, name: 'Untitled', createdAt: now });
    projectCreated = true;
  }
  if (workspaceCreated) persistWorkspaces();
  if (projectCreated) persistProjects();
  return { workspaceId: DEFAULT_WORKSPACE_ID, projectId: DEFAULT_PROJECT_ID };
}

/** The project a canvas goes in when none is given: the built-in Untitled one,
 * or in a bound repo that repo's own Untitled project, added to workspace.json
 * the first time it is needed. */
export function defaultProjectId(): string {
  if (!isRepoBound() || !repoWorkspaceFile) return DEFAULT_PROJECT_ID;
  const untitled = listProjects().find((p) => p.name === UNTITLED);
  if (untitled) return untitled.id;

  ensureWorkspaceFresh('write');
  const { id, name, dir } = unsortedProjectEntry(repoWorkspaceFile);
  if (projects.has(id)) return id; // renamed since it was made

  projects.set(id, { id, workspaceId: repoWorkspaceFile.workspaceId, name, createdAt: new Date().toISOString() });
  registerProjectDir(id, dir);
  persistProjects();
  return id;
}

// ---- Workspaces ----

export function createWorkspace(name: string): Workspace {
  ensureWorkspaceFresh('write');
  const ws: Workspace = { id: nanoid(10), name, createdAt: new Date().toISOString() };
  workspaces.set(ws.id, ws);
  persistWorkspaces();
  return ws;
}

export function getWorkspace(id: string): Workspace | undefined {
  ensureWorkspaceFresh();
  return workspaces.get(id);
}

export function listWorkspaces(): Workspace[] {
  ensureWorkspaceFresh();
  return [...workspaces.values()];
}

export function renameWorkspace(id: string, name: string): Workspace | undefined {
  ensureWorkspaceFresh('write');
  const ws = workspaces.get(id);
  if (!ws) return undefined;
  ws.name = name;
  persistWorkspaces();
  return ws;
}

export function deleteWorkspace(id: string): boolean {
  ensureWorkspaceFresh('write');
  if (id === DEFAULT_WORKSPACE_ID) return false; // protect the default
  const had = workspaces.delete(id);
  if (had) persistWorkspaces();
  return had;
}

// ---- Projects ----

export function createProject(workspaceId: string, name: string): Project | undefined {
  ensureWorkspaceFresh('write');
  if (!workspaces.has(workspaceId)) return undefined;
  const p: Project = { id: nanoid(10), workspaceId, name, createdAt: new Date().toISOString() };
  projects.set(p.id, p);
  // When bound, a new project needs a subdirectory under `.framesmith/` before its
  // workspace.json entry (and any future canvas writes) can be persisted.
  if (isRepoBound()) registerProjectDir(p.id, uniqueProjectDir(name));
  persistProjects();
  return p;
}

export function getProject(id: string): Project | undefined {
  ensureWorkspaceFresh();
  return projects.get(id);
}

export function listProjects(workspaceId?: string): Project[] {
  ensureWorkspaceFresh();
  const all = [...projects.values()];
  return workspaceId ? all.filter((p) => p.workspaceId === workspaceId) : all;
}

export function renameProject(id: string, name: string): Project | undefined {
  ensureWorkspaceFresh('write');
  const p = projects.get(id);
  if (!p) return undefined;
  p.name = name;
  persistProjects();
  return p;
}

export function deleteProject(id: string): boolean {
  ensureWorkspaceFresh('write');
  if (id === DEFAULT_PROJECT_ID) return false; // protect the default
  const had = projects.delete(id);
  if (had) persistProjects();
  return had;
}

// ---- Phase 9: Design system inheritance ----

/** Set (replace) the workspace-level design system. Merges per-category with
 * the existing designSystem so the caller can supply a partial — e.g. update
 * `colors` without resetting `spacing`. */
export function setWorkspaceDesignSystem(id: string, vars: Partial<DesignVariables>): DesignVariables | undefined {
  ensureWorkspaceFresh('write');
  const ws = workspaces.get(id);
  if (!ws) return undefined;
  ws.designSystem = mergeDesignSystem(ws.designSystem, vars);
  persistWorkspaces();
  return ws.designSystem;
}

export function getWorkspaceDesignSystem(id: string): DesignVariables | undefined {
  ensureWorkspaceFresh();
  return workspaces.get(id)?.designSystem;
}

export function setProjectDesignSystem(id: string, vars: Partial<DesignVariables>): DesignVariables | undefined {
  ensureWorkspaceFresh('write');
  const p = projects.get(id);
  if (!p) return undefined;
  p.designSystem = mergeDesignSystem(p.designSystem, vars);
  persistProjects();
  return p.designSystem;
}

export function getProjectDesignSystem(id: string): DesignVariables | undefined {
  ensureWorkspaceFresh();
  return projects.get(id)?.designSystem;
}

/** Writes a partial design system to the workspace layer: a type role keeps the
 * fields the patch leaves out, null removes. The setters above replace whole
 * roles instead, for generators and presets. Throws, changing nothing, on a
 * new role without a size. */
export function patchWorkspaceDesignSystem(id: string, patch: TokenPatch): DesignVariables | undefined {
  ensureWorkspaceFresh('write');
  const ws = workspaces.get(id);
  if (!ws) return undefined;
  ws.designSystem = patchTokens(ws.designSystem ?? {}, patch);
  persistWorkspaces();
  return ws.designSystem;
}

/** The same at the project layer. */
export function patchProjectDesignSystem(id: string, patch: TokenPatch): DesignVariables | undefined {
  ensureWorkspaceFresh('write');
  const p = projects.get(id);
  if (!p) return undefined;
  p.designSystem = patchTokens(p.designSystem ?? {}, patch, workspaces.get(p.workspaceId)?.designSystem);
  persistProjects();
  return p.designSystem;
}

/** The same on a canvas; the caller saves it. */
export function patchCanvasTokens(canvas: Canvas, patch: TokenPatch): DesignVariables {
  canvas.variables = patchTokens(canvas.variables, patch, getInheritedTokens(canvas));
  return canvas.variables;
}

function mergeDesignSystem(base: DesignVariables | undefined, patch: Partial<DesignVariables>): DesignVariables {
  // Per-category merge for every token category, via the same merge the
  // inheritance chain uses — a hand-kept list here dropped `elevation` and
  // `dark.elevation`, and a dark-colour edit replaced the whole dark layer.
  // Spreading `base` first keeps any field the merge doesn't know about.
  return { ...(base ?? {}), ...mergeDesignTokens(base, patch) };
}

/**
 * Resolve the effective design tokens for a canvas by walking the
 * `canvas → project → workspace` chain and merging with rightmost wins
 * (`canvas.variables` overrides project, project overrides workspace).
 *
 * Every render path (MCP tools, viewer, evaluate, diff) must use this
 * helper so Phase 9 inheritance is honored end-to-end. Calling
 * `resolveVariables(canvas.root, canvas.variables)` directly bypasses
 * inheritance and leaves `$workspace_token` references unresolved as
 * literal strings, which crashes the renderer with errors like
 * `node.cornerRadius.map is not a function`.
 */
export function getCanvasTokens(canvas: Canvas): DesignVariables {
  ensureWorkspaceFresh();
  const project = projects.get(canvas.projectId);
  const workspace = project ? workspaces.get(project.workspaceId) : undefined;
  // Phase 32 slice C (FR-C6) — a colour a scaffold used to seed counts as
  // unset, so what the canvas inherits, or derives, shows through.
  return mergeDesignTokens(workspace?.designSystem, project?.designSystem, withoutRetiredSeeds(canvas.variables));
}

/** The tokens a canvas inherits from the workspace + project layers, *excluding*
 * its own variables. Used by apply_preset to detect (and preserve) design-system
 * values a preset would otherwise silently override at the canvas layer. */
export function getInheritedTokens(canvas: Canvas): DesignVariables {
  ensureWorkspaceFresh();
  const project = projects.get(canvas.projectId);
  const workspace = project ? workspaces.get(project.workspaceId) : undefined;
  return mergeDesignTokens(workspace?.designSystem, project?.designSystem);
}
