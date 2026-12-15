import { nanoid } from 'nanoid';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, unlinkSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { DEFAULT_PROJECT_ID, type Canvas, type SceneNode } from './types.js';
import { isRepoBound, repoDir, writeCanvasToDir, removeCanvasFromDir, loadCanvasesFromDir, externallyModified, readCanvasFile, knownCanvasIds, canvasFileExists, forgetCanvasFile, discoverCanvasFiles, fileStamp } from './repo-store.js';
import { canvasVersionHash } from './version.js';
import { migrateProvenance } from './genre.js';
import { deviceProfile, windowProfile, DEFAULT_DEVICE, DEFAULT_WINDOW, type SurfaceType } from './surfaces.js';

const store = new Map<string, Canvas>();

// --- Disk persistence ---
// `FRAMESMITH_HOME` lets tests redirect persistence to a tmp dir without
// touching the real ~/.framesmith tree. Resolved per call so an env var set
// after module import still takes effect.
function dataDir(): string {
  return process.env.FRAMESMITH_HOME ?? process.env.CANVAS_MCP_HOME ?? join(homedir(), '.framesmith');
}
function canvasDir(): string {
  return join(dataDir(), 'canvases');
}

function ensureDir(): void {
  mkdirSync(canvasDir(), { recursive: true });
}

// id → mtimeMs of the global canvas file as this process last wrote/read it —
// the global-backend mirror of repo-store's mtimeById (Phase 21 closeout).
// Lets ensureFresh detect a write from ANOTHER process (the standalone viewer
// saving a point-and-tell comment, a hand-edit) instead of clobbering it.
const globalMtimeById = new Map<string, number>();

function globalFileMtime(id: string): number | null {
  try {
    return statSync(join(canvasDir(), `${id}.json`)).mtimeMs;
  } catch {
    return null;
  }
}

function persistCanvas(canvas: Canvas): void {
  try {
    if (isRepoBound()) {
      writeCanvasToDir(repoDir(), canvas);
      return;
    }
    ensureDir();
    writeFileSync(join(canvasDir(), `${canvas.id}.json`), JSON.stringify(canvas, null, 2));
    const m = globalFileMtime(canvas.id);
    if (m !== null) globalMtimeById.set(canvas.id, m);
  } catch (err) {
    process.stderr.write(`Warning: Could not persist canvas ${canvas.id}: ${(err as Error).message}\n`);
  }
}

function removePersistedCanvas(id: string): void {
  if (isRepoBound()) {
    removeCanvasFromDir(repoDir(), id);
    return;
  }
  purgeGlobalCanvas(id);
}

/** Delete a canvas file from the global ~/.framesmith store regardless of the
 * active backend. Used during bind migration to drop the global copy after the
 * canvas has been written into the repo `.framesmith/` dir. */
export function purgeGlobalCanvas(id: string): void {
  globalMtimeById.delete(id);
  const filePath = join(canvasDir(), `${id}.json`);
  try {
    if (existsSync(filePath)) unlinkSync(filePath);
  } catch {}
  if (existsSync(filePath)) {
    // Never let discovery load a deleted canvas back from a file that stayed.
    setGlobalFileAside(filePath);
    process.stderr.write(`Warning: canvas ${id} deleted, but its file ${filePath} could not be removed\n`);
  }
}

// Global-store files discovery has set aside (not a canvas, not parseable yet,
// or deleted by this server but not removable), by path → stamp, looked at
// again only once they change. The repo store keeps its own (repo-store.ts).
const globalSetAside = new Map<string, string>();

function setGlobalFileAside(path: string): void {
  const stamp = fileStamp(path);
  if (stamp) globalSetAside.set(path, stamp);
}

/**
 * Load all persisted canvases from disk into the in-memory store. Migrates
 * pre-Phase-7 canvases that have no `projectId` by assigning them to the
 * default project (created by `ensureDefaultWorkspaceAndProject` at startup)
 * and rewriting them to disk so the migration is one-shot per canvas.
 */
export function loadPersistedCanvases(): number {
  store.clear();
  if (isRepoBound()) {
    const canvases = loadCanvasesFromDir(repoDir());
    for (const c of canvases) store.set(c.id, c);
    if (canvases.length > 0) {
      process.stderr.write(`Loaded ${canvases.length} repo canvas(es) from ${repoDir()}\n`);
    }
    return canvases.length;
  }
  try {
    ensureDir();
    const files = readdirSync(canvasDir()).filter(f => f.endsWith('.json'));
    let loaded = 0;
    let migrated = 0;
    for (const file of files) {
      try {
        const data = JSON.parse(readFileSync(join(canvasDir(), file), 'utf-8')) as Canvas;
        if (data.id && data.root) {
          if (!data.projectId) {
            data.projectId = DEFAULT_PROJECT_ID;
            persistCanvas(data);
            migrated++;
          }
          store.set(data.id, data);
          const m = globalFileMtime(data.id);
          if (m !== null) globalMtimeById.set(data.id, m);
          loaded++;
        }
      } catch {}
    }
    if (loaded > 0) {
      const migratedSuffix = migrated > 0 ? ` (${migrated} migrated to default project)` : '';
      process.stderr.write(`Loaded ${loaded} persisted canvas(es) from ${canvasDir()}${migratedSuffix}\n`);
    }
    return loaded;
  } catch {
    return 0;
  }
}

/** Add canvases to the in-memory store without clearing it (Slice 2). Used by
 * the viewer to mirror repo-bound canvases on top of the global store. These
 * are read-only mirrors — never persisted back through this path. */
export function ingestCanvases(canvases: Canvas[]): void {
  for (const c of canvases) {
    if (c.id && c.root) store.set(c.id, c);
  }
}

export function createCanvas(
  name?: string,
  projectId: string = DEFAULT_PROJECT_ID,
  size: { width?: number; height?: number } = {},
  surface?: { type: SurfaceType; device?: string },
): Canvas {
  const id = nanoid(10);
  // Phase 30 slice B — a mobile canvas takes its device's artboard (an
  // explicit width/height wins per side) and reserves the device insets on
  // the root, so in-flow content can never reach them.
  const profile = surface?.type === 'mobile' ? deviceProfile(surface.device ?? DEFAULT_DEVICE) : undefined;
  // Phase 31 — a desktop-app canvas takes its window's artboard; no insets.
  const window = surface?.type === 'desktop-app' ? windowProfile(surface.device ?? DEFAULT_WINDOW) : undefined;
  const canvas: Canvas = {
    id,
    name: name ?? `Canvas ${store.size + 1}`,
    root: {
      id: nanoid(10),
      type: 'document',
      name: 'Document',
      children: [],
      width: size.width ?? profile?.width ?? window?.width ?? 1440,
      height: size.height ?? profile?.height ?? window?.height ?? 900,
      fill: '#FFFFFF',
      ...(profile ? { safeArea: { ...profile.safeArea } } : {}),
    },
    variables: {},
    components: {},
    createdAt: new Date().toISOString(),
    lastModified: new Date().toISOString(),
    projectId,
    ...(surface ? { metadata: { surface: { ...surface } } } : {}),
  };
  store.set(id, canvas);
  persistCanvas(canvas);
  return canvas;
}

export function touchCanvas(canvasId: string): void {
  const canvas = store.get(canvasId);
  if (canvas) {
    canvas.lastModified = new Date().toISOString();
    persistCanvas(canvas);
  }
}

export function getCanvas(id: string): Canvas | undefined {
  return store.get(id);
}

/** Issue #162 — stamp (or clear) the evaluation genre durably: writes
 * metadata.provenance.genre WITHOUT touching tokens/components the way
 * apply_preset does. `null` clears the stamp; other provenance facts
 * (preset, structure, importedFrom, …) are preserved either way. Phase 30:
 * migrates a legacy genre out of `preset` first, so `previous` reports it and
 * a clear removes it. Returns the prior stored genre (raw, not alias-folded),
 * or undefined when the canvas doesn't exist. */
export function setCanvasGenre(canvasId: string, genre: string | null): { previous: string | null } | undefined {
  ensureFresh(canvasId); // stamp on top of what's on disk, not a stale copy
  const canvas = store.get(canvasId);
  if (!canvas) return undefined;
  const prov: Partial<import('./types.js').Provenance> = { ...canvas.metadata?.provenance };
  migrateProvenance(prov);
  const previous = typeof prov.genre === 'string' ? prov.genre : null;
  if (genre === null && previous === null) return { previous }; // nothing to clear — don't dirty the file
  prov.genre = genre;
  if (genre !== null) prov.at = new Date().toISOString();
  canvas.metadata = { ...canvas.metadata, provenance: prov as import('./types.js').Provenance };
  touchCanvas(canvasId);
  return { previous };
}

/** Record (or clear, with null or []) the figures the user supplied for this
 * canvas. Replaces the list wholesale. Metadata only, so the versionHash never
 * moves. Returns the prior list, or undefined when the canvas doesn't exist. */
export function setCanvasFacts(canvasId: string, facts: string[] | null): { previous: string[] } | undefined {
  ensureFresh(canvasId);
  const canvas = store.get(canvasId);
  if (!canvas) return undefined;
  const previous = Array.isArray(canvas.metadata?.facts) ? canvas.metadata!.facts! : [];
  const next = facts && facts.length ? facts : undefined;
  if (!next && !previous.length) return { previous };
  const { facts: _old, ...rest } = canvas.metadata ?? {};
  canvas.metadata = next ? { ...rest, facts: next } : rest;
  touchCanvas(canvasId);
  return { previous };
}

/** Phase 30 slice B — declare (or clear, with null) what medium a canvas is
 * on. Writes only metadata.surface: never the artboard size or the root's
 * safeArea, since either would reflow what the agent placed. Returns the prior
 * declaration, or undefined when the canvas doesn't exist. */
export function setCanvasType(
  canvasId: string,
  surface: { type: SurfaceType; device?: string } | null,
): { previous: { type: SurfaceType; device?: string } | null } | undefined {
  ensureFresh(canvasId);
  const canvas = store.get(canvasId);
  if (!canvas) return undefined;
  const previous = canvas.metadata?.surface ? { ...canvas.metadata.surface } : null;
  if (surface === null && previous === null) return { previous }; // nothing to clear — don't dirty the file
  const metadata = { ...canvas.metadata };
  if (surface === null) delete metadata.surface;
  else metadata.surface = { ...surface };
  if (Object.keys(metadata).length) canvas.metadata = metadata;
  else delete canvas.metadata;
  touchCanvas(canvasId);
  return { previous };
}

/** Phase 35 slice D — record the review against the direction in
 * metadata.directionReview (outside the versionHash). Undefined when the
 * canvas doesn't exist. */
export function setCanvasDirectionReview(canvasId: string, record: import('./direction.js').DirectionReviewRecord): Canvas | undefined {
  ensureFresh(canvasId);
  const canvas = store.get(canvasId);
  if (!canvas) return undefined;
  canvas.metadata = { ...canvas.metadata, directionReview: record };
  touchCanvas(canvasId);
  return canvas;
}

/** Phase 35 — set (or clear, with null) what the canvas is for, in
 * metadata.provenance.purpose. Returns the prior value (null when none), or
 * undefined when the canvas doesn't exist. */
export function setCanvasPurpose(canvasId: string, purpose: 'marketing' | 'product' | null): { previous: 'marketing' | 'product' | null } | undefined {
  ensureFresh(canvasId);
  const canvas = store.get(canvasId);
  if (!canvas) return undefined;
  const previous = canvas.metadata?.provenance?.purpose ?? null;
  if (purpose === previous) return { previous };
  const prov = { ...canvas.metadata?.provenance, at: canvas.metadata?.provenance?.at ?? new Date().toISOString() } as import('./types.js').Provenance;
  if (purpose === null) delete prov.purpose;
  else prov.purpose = purpose;
  canvas.metadata = { ...canvas.metadata, provenance: prov };
  touchCanvas(canvasId);
  return { previous };
}

/**
 * Reload a canvas from disk if its file changed externally since this process
 * last touched it — so the caller mutates the current version instead of
 * clobbering it. Repo backend: git pull / branch switch / hand-edit. Global
 * backend (Phase 21 closeout): the standalone viewer saving a point-and-tell
 * comment from its own process, or a hand-edit of ~/.framesmith/canvases/.
 * If the file was deleted externally, drop it from the store (the caller's
 * not-found path then surfaces a clear error rather than re-creating it).
 * Call this before any mutation + persist, and before feedback reads.
 */
export function ensureFresh(id: string): void {
  if (isRepoBound()) {
    if (!externallyModified(repoDir(), id)) return;
    const fresh = readCanvasFile(repoDir(), id);
    if (fresh && fresh.id !== id) {
      // The path now holds another canvas (a branch switch): this one is gone,
      // and discovery loads the other one from the freed path.
      store.delete(id);
      forgetCanvasFile(id);
      process.stderr.write(`canvas ${id} removed (its file now holds canvas ${fresh.id})\n`);
    } else if (fresh) {
      store.set(id, fresh);
      process.stderr.write(`canvas ${id} reloaded from disk (external change detected)\n`);
    } else if (canvasFileExists(repoDir(), id)) {
      // Mid-write or a merge conflict: out of reach (no stale copy to read or
      // write back) until the file parses, retried on every call.
      if (store.delete(id)) process.stderr.write(`canvas ${id} unavailable: its file can't be read (mid-write or a merge conflict)\n`);
    } else {
      store.delete(id);
      forgetCanvasFile(id);
      process.stderr.write(`canvas ${id} removed (deleted on disk externally)\n`);
    }
    return;
  }
  // Global backend. Only canvases we've seen a persisted file for are checked
  // — a recorded-mtime miss means we can only baseline, not compare (and a
  // canvas whose persist failed must not be dropped just because no file exists).
  if (!store.has(id)) return;
  const current = globalFileMtime(id);
  const recorded = globalMtimeById.get(id);
  if (recorded === undefined) {
    if (current !== null) globalMtimeById.set(id, current);
    return;
  }
  if (current === null) {
    store.delete(id);
    globalMtimeById.delete(id);
    process.stderr.write(`canvas ${id} removed (deleted on disk externally)\n`);
    return;
  }
  if (current === recorded) return;
  try {
    const fresh = JSON.parse(readFileSync(join(canvasDir(), `${id}.json`), 'utf-8')) as Canvas;
    if (fresh.id && fresh.root) {
      store.set(id, fresh);
      globalMtimeById.set(id, current);
      process.stderr.write(`canvas ${id} reloaded from disk (external change detected)\n`);
    }
  } catch {
    // Mid-write / unreadable — keep the in-memory copy and leave the recorded
    // mtime stale so the next call retries the reload.
  }
}

export interface CanvasSummary {
  id: string;
  name: string;
  createdAt: string;
  lastModified: string;
  /** Phase 23 slice A (#149) — content hash of the design (tree + tokens +
   * components + fonts, metadata excluded). Record it in approval records;
   * check it later via canvas_version's expectedHash. */
  versionHash: string;
  projectId: string;
  archived: boolean;
  /** Phase 21 slice C — open point-and-tell comments. Present only when > 0
   * so summaries stay lean; open feedback blocks presenting the canvas. */
  openFeedback?: number;
  /** Phase 24 slice A — present on a state-variant canvas: which base it
   * belongs to and which state it designs. */
  variant?: { of: string; state: string };
  /** Phase 24 slice A — present on a base canvas that has state variants:
   * the designed states and their canvas ids. */
  variants?: { state: string; canvasId: string }[];
}

/** ensureFresh for every canvas the server holds, and in a repo every canvas
 * file it knows (one unreadable at the last read is retried); then load the
 * canvas files nobody has loaded yet. A listing then shows what is on disk
 * now: renamed, archived, deleted, moved and added files alike. */
export function ensureAllFresh(): void {
  const ids = new Set([...store.keys(), ...(isRepoBound() ? knownCanvasIds() : [])]);
  for (const id of ids) ensureFresh(id);
  discoverCanvases();
}

/** Load canvas files that appeared on disk after startup: a git pull or a
 * hand-made file in a bound repo, or another session's canvas in the global
 * store. Returns how many it found. */
export function discoverCanvases(): number {
  const found = isRepoBound() ? discoverCanvasFiles(repoDir()) : discoverGlobalFiles();
  for (const c of found) {
    store.set(c.id, c);
    process.stderr.write(`canvas ${c.id} loaded from disk (added externally)\n`);
  }
  return found.length;
}

function discoverGlobalFiles(): Canvas[] {
  let files: string[];
  try { files = readdirSync(canvasDir()).filter((f) => f.endsWith('.json')); } catch { return []; }
  const out: Canvas[] = [];
  for (const file of files) {
    const id = file.slice(0, -'.json'.length);
    if (store.has(id)) continue;
    const full = join(canvasDir(), file);
    const stamp = fileStamp(full);
    if (stamp && globalSetAside.get(full) === stamp) continue;
    let data: Canvas;
    try { data = JSON.parse(readFileSync(full, 'utf-8')) as Canvas; } catch { setGlobalFileAside(full); continue; } // mid-write
    if (!data || data.id !== id || !data.root) { setGlobalFileAside(full); continue; } // not this canvas
    globalSetAside.delete(full);
    data.projectId ??= DEFAULT_PROJECT_ID;
    const m = globalFileMtime(id);
    if (m !== null) globalMtimeById.set(id, m);
    out.push(data);
  }
  return out;
}

export function listCanvases(): CanvasSummary[] {
  // Roll designed states up onto their base rows so one listing answers
  // "which states exist for this screen" (FR-A2).
  const variantsByBase = new Map<string, { state: string; canvasId: string }[]>();
  for (const c of store.values()) {
    const v = c.metadata?.variant;
    if (!v || c.archived) continue;
    const arr = variantsByBase.get(v.of) ?? [];
    arr.push({ state: v.state, canvasId: c.id });
    variantsByBase.set(v.of, arr);
  }
  return Array.from(store.values()).map((c) => {
    // Inline count (not feedback.ts's openFeedbackCount) — feedback.ts imports
    // from this module, so using the helper here would be a circular import.
    const openFeedback = (c.metadata?.feedback ?? []).filter((e) => !e.resolvedAt).length;
    const variant = c.metadata?.variant;
    const variants = variantsByBase.get(c.id);
    return {
      id: c.id,
      name: c.name,
      createdAt: c.createdAt,
      lastModified: c.lastModified,
      versionHash: canvasVersionHash(c),
      projectId: c.projectId,
      archived: c.archived === true,
      ...(openFeedback > 0 ? { openFeedback } : {}),
      ...(variant ? { variant: { of: variant.of, state: variant.state } } : {}),
      ...(variants ? { variants } : {}),
    };
  });
}

export function deleteCanvas(id: string): boolean {
  removePersistedCanvas(id);
  return store.delete(id);
}

export function archiveCanvas(id: string): Canvas | undefined {
  ensureFresh(id);
  const canvas = store.get(id);
  if (!canvas) return undefined;
  canvas.archived = true;
  canvas.archivedAt = new Date().toISOString();
  canvas.lastModified = canvas.archivedAt;
  persistCanvas(canvas);
  return canvas;
}

export function unarchiveCanvas(id: string): Canvas | undefined {
  ensureFresh(id);
  const canvas = store.get(id);
  if (!canvas) return undefined;
  canvas.archived = false;
  delete canvas.archivedAt;
  canvas.lastModified = new Date().toISOString();
  persistCanvas(canvas);
  return canvas;
}

export function moveCanvas(id: string, projectId: string): Canvas | undefined {
  ensureFresh(id);
  const canvas = store.get(id);
  if (!canvas) return undefined;
  canvas.projectId = projectId;
  canvas.lastModified = new Date().toISOString();
  persistCanvas(canvas);
  return canvas;
}

/** How many (non-archived) canvases sit in a given project. Used by the
 * project_delete handler to refuse deletion when a project is non-empty. */
export function countCanvasesInProject(projectId: string, includeArchived = true): number {
  let count = 0;
  for (const c of store.values()) {
    if (c.projectId !== projectId) continue;
    if (!includeArchived && c.archived) continue;
    count++;
  }
  return count;
}

export interface FindResult {
  node: SceneNode;
  parent: SceneNode | null;
  index: number;
}

export function findNode(root: SceneNode, id: string): FindResult | null {
  if (root.id === id) return { node: root, parent: null, index: -1 };
  return findNodeRecursive(root, id);
}

function findNodeRecursive(parent: SceneNode, id: string): FindResult | null {
  if (!parent.children) return null;
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.id === id) return { node: child, parent, index: i };
    const found = findNodeRecursive(child, id);
    if (found) return found;
  }
  return null;
}

const CONTAINER_TYPES: SceneNode['type'][] = ['frame', 'document', 'component'];

/** Give every node nested under `node` through inline `children` an id (a
 * nested node with no `type` becomes a frame, as a top-level insert does).
 * `fresh` replaces any id the caller wrote: an inserted subtree is new, and an
 * id copied from read_nodes would collide with the node it came from. Without
 * `fresh` (an update that sets children) existing ids are kept, so moved nodes
 * stay addressable. Before this, nested nodes had no id and no tool could
 * reach them. */
function stampChildIds(node: SceneNode, fresh: boolean): void {
  if (!Array.isArray(node.children)) return;
  for (const child of node.children) {
    if (!child || typeof child !== 'object') continue;
    if (fresh || typeof child.id !== 'string' || !child.id) child.id = nanoid(10);
    if (!child.type) child.type = 'frame';
    clearNulls(child);
    if (CONTAINER_TYPES.includes(child.type) && !child.children) child.children = [];
    stampChildIds(child, fresh);
  }
}

/** A property set to null is cleared. An instance keeps its nulls: there they
 * mean "without the component's value" (expand.ts). */
function clearNulls(node: SceneNode): void {
  if (node.type === 'instance') return;
  for (const [key, value] of Object.entries(node)) {
    if (value === null) delete (node as unknown as Record<string, unknown>)[key];
  }
}

export function insertNode(root: SceneNode, parentId: string, data: Partial<SceneNode> & { type: SceneNode['type'] }): SceneNode {
  const result = findNode(root, parentId);
  if (!result) throw new Error(`Parent node "${parentId}" not found`);
  const parent = result.node;
  if (!parent.children) parent.children = [];

  const node: SceneNode = {
    ...data,
    id: nanoid(10),
  };
  clearNulls(node);
  if (CONTAINER_TYPES.includes(node.type) && !node.children) {
    node.children = [];
  }
  stampChildIds(node, true);
  parent.children.push(node);
  return node;
}

/** Structural equality for property values: strict for primitives, JSON-shape
 * for structured values (gradient stops, shadows, padding arrays). Token refs
 * ("$surface") are plain strings, so they compare literally. */
function propEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

export interface BulkMatchOptions {
  /** Limit the walk to the subtree rooted at this node (inclusive). Default: whole document. */
  scopeId?: string;
  /** Only consider nodes of this type. */
  type?: SceneNode['type'];
}

/** Issue #127 — every node (scope-inclusive) whose properties equal ALL the
 * `match` entries, in document order. Throws when the scope node is missing. */
export function collectMatchingNodes(root: SceneNode, match: Record<string, unknown>, opts: BulkMatchOptions = {}): SceneNode[] {
  const scope = opts.scopeId ? findNode(root, opts.scopeId)?.node : root;
  if (!scope) throw new Error(`Scope node "${opts.scopeId}" not found`);
  const matched: SceneNode[] = [];
  const visit = (node: SceneNode): void => {
    if ((!opts.type || node.type === opts.type) &&
        Object.entries(match).every(([key, value]) => propEquals(node[key as keyof SceneNode], value))) {
      matched.push(node);
    }
    node.children?.forEach(visit);
  };
  visit(scope);
  return matched;
}

export interface FindNodesQuery extends BulkMatchOptions {
  /** Property/value predicate — same semantics as replace_matching_properties. */
  match?: Record<string, unknown>;
  /** Case-insensitive substring match on text `content`. */
  text?: string;
  /** Exact match on the node's `name`. */
  name?: string;
}

export interface FoundNode {
  node: SceneNode;
  /** Human-readable location: names (type when unnamed) from the walk root
   * down to the node itself, " / "-joined. */
  path: string;
}

/** Phase 22 slice B (#136) — find nodes by property/text/name instead of id.
 * All provided predicates AND together; results come back in document order
 * with a readable ancestor path. Read-only counterpart to
 * replaceMatchingProperties. Throws when the scope node is missing. */
export function findNodesDetailed(root: SceneNode, query: FindNodesQuery): FoundNode[] {
  const scope = query.scopeId ? findNode(root, query.scopeId)?.node : root;
  if (!scope) throw new Error(`Scope node "${query.scopeId}" not found`);
  const text = query.text?.toLowerCase();
  const out: FoundNode[] = [];
  const visit = (node: SceneNode, trail: string[]): void => {
    const label = node.name ?? node.type;
    const here = [...trail, label];
    const hit =
      (!query.type || node.type === query.type) &&
      (!query.match || Object.entries(query.match).every(([key, value]) => propEquals(node[key as keyof SceneNode], value))) &&
      (text === undefined || (typeof node.content === 'string' && node.content.toLowerCase().includes(text))) &&
      (query.name === undefined || node.name === query.name);
    if (hit) out.push({ node, path: here.join(' / ') });
    node.children?.forEach((child) => visit(child, here));
  };
  visit(scope, []);
  return out;
}

/** Issue #127 — apply `set` to every node matching `match` in one pass.
 * `id`/`type` are stripped from `set` (same safety rule as updateNode).
 * Returns the mutated nodes; the caller persists. */
export function replaceMatchingProperties(root: SceneNode, match: Record<string, unknown>, set: Partial<SceneNode>, opts: BulkMatchOptions = {}): SceneNode[] {
  const matched = collectMatchingNodes(root, match, opts);
  const { id: _id, type: _type, ...safeUpdates } = set;
  for (const node of matched) {
    Object.assign(node, safeUpdates);
    clearNulls(node);
  }
  return matched;
}

export function updateNode(root: SceneNode, nodeId: string, updates: Partial<SceneNode>): SceneNode {
  const result = findNode(root, nodeId);
  if (!result) throw new Error(`Node "${nodeId}" not found`);

  const { id: _id, type: _type, ...safeUpdates } = updates;
  Object.assign(result.node, safeUpdates);
  clearNulls(result.node);
  if (safeUpdates.children) stampChildIds(result.node, false);
  return result.node;
}

export function deleteNode(root: SceneNode, nodeId: string): void {
  const result = findNode(root, nodeId);
  if (!result) throw new Error(`Node "${nodeId}" not found`);
  if (!result.parent) throw new Error('Cannot delete root node');
  result.parent.children!.splice(result.index, 1);
}

function deepCloneWithNewIds(node: SceneNode, overrides?: Partial<SceneNode>, idMap?: Record<string, string>): SceneNode {
  const clone: SceneNode = { ...node, id: nanoid(10), ...overrides };
  clearNulls(clone);
  if (idMap) idMap[node.id] = clone.id;
  if (node.children) {
    clone.children = node.children.map((child) => deepCloneWithNewIds(child, undefined, idMap));
  }
  return clone;
}

/** Phase 24 slice A (FR-A1) — clone a base canvas into a linked state variant.
 * The variant is a full sibling canvas (re-keyed node IDs, same project,
 * copied tokens/components/fonts) stamped with metadata.variant. Provenance
 * (structure/preset/genre — WHAT the screen is) and the surface type carry
 * over; feedback and critique (per-canvas judgments) deliberately don't.
 * Adding a variant to a canvas that is itself a variant links to the ROOT base
 * (spec C6: variant trees deeper than one level have no UX meaning). */
export function addVariant(canvasId: string, state: string): { canvas: Canvas; idMap: Record<string, string> } {
  ensureFresh(canvasId);
  let base = store.get(canvasId);
  if (!base) throw new Error(`Canvas "${canvasId}" not found`);
  const link = base.metadata?.variant;
  if (link) {
    ensureFresh(link.of);
    const root = store.get(link.of);
    if (!root) throw new Error(`Canvas "${canvasId}" is a variant of "${link.of}", which no longer exists — add the variant to a live base canvas.`);
    base = root;
  }
  const normalized = state.trim();
  if (!normalized) throw new Error('state must be a non-empty string (e.g. "empty", "loading", "error")');
  const baseId = base.id;
  const dup = Array.from(store.values()).find(
    (c) => c.metadata?.variant?.of === baseId && c.metadata.variant.state === normalized && !c.archived,
  );
  if (dup) throw new Error(`"${base.name}" already has a "${normalized}" variant (${dup.id}) — edit that canvas instead of adding a second.`);

  const idMap: Record<string, string> = {};
  const clonedRoot = deepCloneWithNewIds(base.root, undefined, idMap);
  const canvas = createCanvas(`${base.name} · ${normalized}`, base.projectId);
  canvas.root = clonedRoot;
  canvas.variables = structuredClone(base.variables);
  canvas.components = structuredClone(base.components);
  if (base.fonts) canvas.fonts = structuredClone(base.fonts);
  canvas.metadata = {
    ...(base.metadata?.provenance ? { provenance: structuredClone(base.metadata.provenance) } : {}),
    ...(base.metadata?.surface ? { surface: structuredClone(base.metadata.surface) } : {}),
    variant: { of: baseId, state: normalized, at: new Date().toISOString() },
  };
  touchCanvas(canvas.id);
  return { canvas, idMap };
}

export function copyNode(root: SceneNode, sourceId: string, parentId: string, overrides?: Partial<SceneNode>): SceneNode {
  const sourceResult = findNode(root, sourceId);
  if (!sourceResult) throw new Error(`Source node "${sourceId}" not found`);
  const parentResult = findNode(root, parentId);
  if (!parentResult) throw new Error(`Parent node "${parentId}" not found`);

  const clone = deepCloneWithNewIds(sourceResult.node, overrides);
  if (!parentResult.node.children) parentResult.node.children = [];
  parentResult.node.children.push(clone);
  return clone;
}

export function moveNode(root: SceneNode, nodeId: string, newParentId: string, index?: number): void {
  const result = findNode(root, nodeId);
  if (!result) throw new Error(`Node "${nodeId}" not found`);
  if (!result.parent) throw new Error('Cannot move root node');

  const node = result.node;
  result.parent.children!.splice(result.index, 1);

  const parentResult = findNode(root, newParentId);
  if (!parentResult) throw new Error(`New parent "${newParentId}" not found`);
  if (!parentResult.node.children) parentResult.node.children = [];

  if (index !== undefined && index >= 0) {
    parentResult.node.children.splice(index, 0, node);
  } else {
    parentResult.node.children.push(node);
  }
}

export function replaceNode(root: SceneNode, nodeId: string, newData: Partial<SceneNode>): SceneNode {
  const result = findNode(root, nodeId);
  if (!result) throw new Error(`Node "${nodeId}" not found`);
  if (!result.parent) throw new Error('Cannot replace root node');

  const newNode: SceneNode = {
    ...newData,
    id: nanoid(10),
    type: newData.type ?? result.node.type,
  };
  clearNulls(newNode);
  if (CONTAINER_TYPES.includes(newNode.type) && !newNode.children) {
    newNode.children = [];
  }
  stampChildIds(newNode, true);
  result.parent.children![result.index] = newNode;
  return newNode;
}
