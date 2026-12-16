// Phase 35 slice A: the direction record.
//
// Before building any screen (Phase 36: every screen, not only marketing
// pages) the agent writes several candidate directions, each
// built around one object or material from the product's world, and framesmith
// picks one by seed, so the model's favourite look does not win by default. The
// record lives per project in its own `directions.json` (beside workspace.json
// in a bound repo, in the data dir otherwise): an older framesmith rewrites
// workspace.json project entries from its own fields and would drop a new one.
// Read on every use, so a pulled change applies at once; an unreadable file is
// reported on read and never overwritten (the #222 rule).

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir, getBackend, stableStringify, writeAtomic } from './repo-store.js';
import { contrastRatio, parseColor } from './color-math.js';
import { hexToOklch } from './color-system.js';
import { classifyFamily, type FontClass } from './font-class.js';

export const DIRECTIONS_FILE = 'directions.json';

/** Candidates per roll. The run that avoided the default look wrote 7; fewer
 * than 5 leaves the seed little to choose from. */
export const MIN_CANDIDATES = 5;
export const MAX_CANDIDATES = 7;

export const PALETTE_STRATEGIES = ['quiet', 'one-colour', 'several', 'drenched'] as const;
export type PaletteStrategy = typeof PALETTE_STRATEGIES[number];

/** Looks a model reaches for when the brief leaves the aesthetic open. A new
 * entry, or a change to one, needs runs that land in it.
 *
 * warm-paper: a cream ground and a serif display face. First measured on the
 * 2026-12-10 Kiln experiment (no-tool and framesmith-only pages: grounds
 * #F6F0E7 / #FDF5F2, Fraunces, terracotta accents), then widened on 2026-12-11.
 * Seven more no-tool landing pages for two developer tools (framesmith, and a
 * made-up Postgres migration CLI) gave five on cream (#F3EFE6 to #F5F2EC) with
 * a serif display (Newsreader, Fraunces, Iowan Old Style, ui-serif) and no
 * terracotta at all: an ink button and monospace labels instead. The accent was
 * never the constant, so the look no longer asks for one. No page built from a
 * design_direction in either experiment lands in it. */
export interface DefaultLook {
  name: string;
  /** What a person would call it, for messages. */
  label: string;
  ground: { l: [number, number]; c: [number, number]; h: [number, number]; says: string };
  display: { classes: FontClass[]; says: string };
  /** Only when the look depends on its accent. */
  accent?: { c: number; h: [number, number]; says: string };
}

export const DEFAULT_LOOKS: DefaultLook[] = [
  {
    name: 'warm-paper',
    label: 'a cream paper ground and a serif display face, whatever the accent',
    ground: { l: [0.92, 1], c: [0.005, 0.05], h: [30, 110], says: 'a light warm tinted ground' },
    display: { classes: ['serif'], says: 'a serif display face' },
  },
];

export const DEFAULT_LOOK_NAMES = DEFAULT_LOOKS.map((l) => l.name);

const inRange = (v: number, [lo, hi]: [number, number]) => v >= lo && v <= hi;

/** The default look a page ground, display face and accent fall in, with the
 * features that matched; null when a part the look needs is missing, not a
 * hex colour, or a face the table does not know. */
export function matchDefaultLook(parts: { ground?: string; display?: string; accent?: string }): { look: DefaultLook; features: string[] } | null {
  const { ground, display, accent } = parts;
  if (!ground || !HEX.test(ground)) return null;
  const face = classifyFamily(display);
  if (face === 'unknown') return null;
  const g = hexToOklch(ground);
  for (const look of DEFAULT_LOOKS) {
    if (!inRange(g.l, look.ground.l) || !inRange(g.c, look.ground.c) || !inRange(g.h, look.ground.h)) continue;
    if (!look.display.classes.includes(face)) continue;
    const features = [`${look.ground.says} (${ground})`, `${look.display.says} (${display})`];
    if (look.accent) {
      if (!accent || !HEX.test(accent)) continue;
      const a = hexToOklch(accent);
      if (a.c < look.accent.c || !inRange(a.h, look.accent.h)) continue;
      features.push(`${look.accent.says} (${accent})`);
    }
    return { look, features };
  }
  return null;
}

export interface Candidate {
  name: string;
  /** The object or material from the product's world the page is built around. */
  world: string;
  /** The one idea the page owns. */
  thesis: string;
  /** The default look this direction rejects. */
  refuses: string;
  palette: { strategy: PaletteStrategy; ground: string; ink: string; accent: string };
  type: { display: string; body: string };
  /** The one element that carries the idea. */
  signature: string;
  /** What the first viewport shows. */
  firstScreen: string;
  /** The user asked for a default look on purpose; `reason` quotes them. */
  pinned?: { look: string; reason: string };
}

export interface Direction {
  candidates: Candidate[];
  /** 64 random bits as 16 hex characters; the pick is seed mod candidates. */
  seed: string;
  chosen: number;
  chosenBy: 'seed' | 'user';
  at: string;
}

/** Phase 36: a project the user wants to look conventional, recorded with
 * their words. It stands in for a direction: no roll, no review, no
 * default-look tell. Only the user's own words make one. */
export interface Conventional {
  conventional: { reason: string };
  at: string;
}

/** What directions.json holds per project. */
export type DirectionEntry = Direction | Conventional;

export function isConventional(entry: DirectionEntry): entry is Conventional {
  return 'conventional' in entry && !!entry.conventional;
}

const HEX = /^#[0-9a-f]{6}$/i;
const SEED = /^[0-9a-f]{16}$/i;
const TEXT_FIELDS = ['name', 'world', 'thesis', 'refuses', 'signature', 'firstScreen'] as const;

const blank = (v: unknown) => typeof v !== 'string' || !v.trim();
const squash = (s: string) => s.toLowerCase().replace(/\s+/g, '');

/** Every problem with a roll's candidates, each naming its field or clash;
 * empty when the roll can be stored. */
export function validateCandidates(candidates: unknown): string[] {
  if (!Array.isArray(candidates)) return ['candidates must be an array'];
  if (candidates.length < MIN_CANDIDATES || candidates.length > MAX_CANDIDATES) {
    return [`write ${MIN_CANDIDATES} to ${MAX_CANDIDATES} candidates (got ${candidates.length})`];
  }

  const problems: string[] = [];
  candidates.forEach((raw, i) => {
    const at = `candidates[${i}]`;
    const c = (raw ?? {}) as Record<string, unknown>;
    for (const f of TEXT_FIELDS) if (blank(c[f])) problems.push(`${at}.${f} is missing or empty`);

    const palette = (c.palette ?? {}) as Record<string, unknown>;
    if (!PALETTE_STRATEGIES.includes(palette.strategy as PaletteStrategy)) {
      problems.push(`${at}.palette.strategy must be one of ${PALETTE_STRATEGIES.join(', ')}`);
    }
    for (const f of ['ground', 'ink', 'accent']) {
      if (typeof palette[f] !== 'string' || !HEX.test(palette[f] as string)) problems.push(`${at}.palette.${f} must be a #RRGGBB colour`);
    }
    // Text that can't be read on its ground would cost the direction both colours
    // later, and the page would fall back to the generic look. Say it here.
    if (['ground', 'ink'].every((f) => typeof palette[f] === 'string' && HEX.test(palette[f] as string))) {
      const contrast = contrastRatio(parseColor(palette.ink as string)!, parseColor(palette.ground as string)!);
      if (contrast < 4.5) problems.push(`${at}.palette: the ink reads at ${(Math.floor(contrast * 100) / 100).toFixed(2)}:1 on the ground, and text needs 4.5:1. Move the two apart`);
    }

    const type = (c.type ?? {}) as Record<string, unknown>;
    for (const f of ['display', 'body']) if (blank(type[f])) problems.push(`${at}.type.${f} is missing or empty`);

    if (c.pinned !== undefined) {
      const pin = (c.pinned ?? {}) as Record<string, unknown>;
      if (!DEFAULT_LOOK_NAMES.includes(pin.look as string)) {
        problems.push(`${at}.pinned.look must name a default look (${DEFAULT_LOOK_NAMES.join(', ')})`);
      }
      if (blank(pin.reason)) problems.push(`${at}.pinned.reason must quote why the user wants that look`);
    }
  });
  if (problems.length) return problems;

  const list = candidates as Candidate[];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      const pair = `candidates[${i}] and candidates[${j}]`;
      if (squash(a.name) === squash(b.name)) problems.push(`${pair} share the name "${a.name}"`);
      if (squash(a.world) === squash(b.world)) problems.push(`${pair} share the world "${a.world}"`);
      if (squash(a.type.display) === squash(b.type.display) && squash(a.type.body) === squash(b.type.body)) {
        problems.push(`${pair} share both faces (${a.type.display} + ${a.type.body})`);
      }
    }
  }

  // At most one candidate may sit in a default look without the user's pin:
  // a roll that is mostly the generic look gives the seed nothing to choose.
  const inDefault = list
    .map((c, i) => ({ i, match: matchDefaultLook({ ground: c.palette.ground, display: c.type.display, accent: c.palette.accent }), pin: c.pinned?.look }))
    .filter((x) => x.match && x.match.look.name !== x.pin);
  if (inDefault.length > 1) {
    const look = inDefault[0].match!.look;
    problems.push(`candidates[${inDefault.map((x) => x.i).join('], candidates[')}] all fall in the default look "${look.name}" (${look.label}); at most one may, unless the user pinned it`);
  }
  return problems;
}

export function newSeed(): string {
  return randomBytes(8).toString('hex');
}

export function isSeed(s: string): boolean {
  return SEED.test(s);
}

/** The seeded pick: seed mod count. */
export function pick(seed: string, count: number): number {
  return Number(BigInt(`0x${seed}`) % BigInt(count));
}

// ── Storage ──────────────────────────────────────────────────────────────────

/** Where directions live for the current backend. */
export function directionsPath(): string {
  const b = getBackend();
  return b.kind === 'repo' ? join(b.dir, DIRECTIONS_FILE) : join(dataDir(), DIRECTIONS_FILE);
}

// projectId → the `.framesmith/` it is mirrored from. Only the standalone
// viewer shows other repos' projects; everywhere else this is empty.
let mirroredProjects: ReadonlyMap<string, string> = new Map();

/** Say which repo each mirrored project's direction is read from. */
export function setMirroredProjects(dirs: ReadonlyMap<string, string>): void {
  mirroredProjects = dirs;
}

/** The file's entries keyed by project id, or why they cannot be read. A
 * missing file is no directions. */
export function readDirections(path = directionsPath()): { entries: Record<string, DirectionEntry>; problem?: string } {
  if (!existsSync(path)) return { entries: {} };
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf-8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('it does not hold a JSON object');
    return { entries: parsed as Record<string, DirectionEntry> };
  } catch (err) {
    return { entries: {}, problem: `${path} cannot be read (${(err as Error).message}). Fix or remove it; framesmith will not overwrite it.` };
  }
}

/** The project's rolled direction, or its conventional record, or why the
 * file cannot be read. */
export function getDirection(projectId: string): { direction?: Direction; conventional?: Conventional; problem?: string } {
  const mirroredFrom = mirroredProjects.get(projectId);
  const { entries, problem } = readDirections(mirroredFrom && join(mirroredFrom, DIRECTIONS_FILE));
  if (problem) return { problem };
  const entry = entries[projectId];
  if (!entry) return {};
  return isConventional(entry) ? { conventional: entry } : { direction: entry };
}

/** Store (or, with null, remove) a project's direction. Throws instead of
 * overwriting a file it cannot read. */
export function writeDirection(projectId: string, direction: DirectionEntry | null, path = directionsPath()): void {
  const { entries, problem } = readDirections(path);
  if (problem) throw new Error(problem);
  if (direction) entries[projectId] = direction;
  else if (projectId in entries) delete entries[projectId];
  else return;
  mkdirSync(join(path, '..'), { recursive: true });
  writeAtomic(path, stableStringify(entries));
}

/** canvas_bind: carry the bound projects' directions from the global file into
 * the repo's, re-keyed with the new project ids. An unreadable global file is
 * left alone and its directions stay behind (reported, never dropped). */
export function moveDirectionsToRepo(repoDir: string, idMap: Map<string, string>): { moved: number; problem?: string } {
  const globalPath = join(dataDir(), DIRECTIONS_FILE);
  const global = readDirections(globalPath);
  if (global.problem) return { moved: 0, problem: global.problem };
  const repoPath = join(repoDir, DIRECTIONS_FILE);
  let moved = 0;
  for (const [oldId, newId] of idMap) {
    const d = global.entries[oldId];
    if (!d) continue;
    writeDirection(newId, d, repoPath);
    writeDirection(oldId, null, globalPath);
    moved++;
  }
  return { moved };
}

// ── Review against the direction (Phase 35 slice D) ─────────────────────────

/** The four questions a build is reviewed against, in order. */
export const REVIEW_IDS = ['first-screen', 'signature', 'world', 'refused'] as const;
export type ReviewId = typeof REVIEW_IDS[number];

/** A passing answer to first-screen, signature or world cites the node ids
 * that show it (evidence); framesmith checks them against the rendered page. */
export interface ReviewAnswer { id: ReviewId; pass: boolean; note?: string; evidence?: string[] }

/** The answers whose passing claim must cite evidence. "refused" is an
 * absence, which the default-look check reads mechanically. */
export const EVIDENCE_IDS: ReviewId[] = ['first-screen', 'signature', 'world'];

/** A region renders at least this tall AND this wide, so a slim nav bar, a
 * toolbar or a thin icon rail does not count. */
export const REGION_MIN_SIZE = 120;
/** Below this many regions, the review steps into a dominant one. */
export const REGION_TARGET = 3;
/** How many levels it steps down at most. */
export const REGION_MAX_STEPS = 3;

/** Recorded on the canvas (metadata.directionReview), outside the version hash. */
export interface DirectionReviewRecord {
  /** The canvas's versionHash when the answers were given. */
  hash: string;
  /** The direction seed the answers were given against. */
  seed: string;
  /** The chosen candidate they were given against (a choose keeps the seed). */
  chosen: number;
  at: string;
  answers: ReviewAnswer[];
  /** What framesmith found when it checked the cited evidence against the
   * rendered page at recording time; any problem fails the review. */
  evidenceProblems?: string[];
}

export type ReviewStatus = 'missing' | 'stale' | 'passed' | 'failed';

/** The checklist for a candidate: what the agent answers from a screenshot. */
export function reviewChecklist(c: Candidate): { id: ReviewId; question: string }[] {
  return [
    { id: 'first-screen', question: `Does the first viewport show this: ${c.firstScreen}?` },
    { id: 'signature', question: `Is the signature element present, and is it the strongest element on the page: ${c.signature}?` },
    { id: 'world', question: `Would someone guess the page is built around this without being told: ${c.world}?` },
    { id: 'refused', question: `Is the look this direction refuses absent: ${c.refuses}?` },
  ];
}

/** Where a recorded review stands for the canvas as it is now. A review given
 * for an older version, a new roll or another chosen candidate is stale. */
export function reviewStatus(record: DirectionReviewRecord | undefined, hash: string, seed: string, chosen: number): ReviewStatus {
  if (!record) return 'missing';
  if (record.hash !== hash || record.seed !== seed || record.chosen !== chosen) return 'stale';
  return record.answers.every((a) => a.pass) && !record.evidenceProblems?.length ? 'passed' : 'failed';
}

/** Every problem with a set of answers; empty when they can be recorded. */
export function validateReview(answers: unknown): string[] {
  if (!Array.isArray(answers)) return ['review must be an array of { id, pass, note? }'];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const [i, raw] of answers.entries()) {
    const a = (raw ?? {}) as Record<string, unknown>;
    if (!REVIEW_IDS.includes(a.id as ReviewId)) { problems.push(`review[${i}].id must be one of ${REVIEW_IDS.join(', ')}`); continue; }
    if (seen.has(a.id as string)) problems.push(`review[${i}] answers "${a.id}" twice`);
    seen.add(a.id as string);
    if (typeof a.pass !== 'boolean') problems.push(`review[${i}].pass must be true or false`);
    if (a.pass === false && (typeof a.note !== 'string' || !a.note.trim())) problems.push(`review[${i}] ("${a.id}") fails, so it needs a note saying what is wrong`);
    if (a.evidence !== undefined && (!Array.isArray(a.evidence) || a.evidence.some((e) => typeof e !== 'string' || !e))) problems.push(`review[${i}].evidence must be an array of node ids`);
    if (a.pass === true && EVIDENCE_IDS.includes(a.id as ReviewId) && (!Array.isArray(a.evidence) || a.evidence.length === 0)) {
      problems.push(`review[${i}] ("${a.id}") passes, so it must cite evidence: the node ids that show it`);
    }
  }
  const missing = REVIEW_IDS.filter((id) => !seen.has(id));
  if (missing.length) problems.push(`answer every question: missing ${missing.join(', ')}`);
  return problems;
}

/** A rendered box, as computeLayout reports it (y from the top of the page). */
export interface EvidenceRect { y: number; width: number; height: number }

/** The parts of a node tree findRegions and regionIndex read. */
export interface RegionNode {
  id: string; name?: string; type?: string; children?: RegionNode[];
  fill?: unknown; stroke?: unknown; strokeWidth?: unknown; shadow?: unknown; shadows?: unknown; src?: unknown;
}

/** Whether a node paints a surface of its own over `ground` (the fill of the
 * nearest ancestor that has one): a different fill, a stroke, a shadow or a
 * picture. A layout wrapper that repeats the page fill paints nothing. */
function paintsSurface(n: RegionNode, ground: unknown): boolean {
  if (n.type === 'image' || typeof n.src === 'string') return true;
  if (n.fill !== undefined && n.fill !== null && n.fill !== 'transparent' && JSON.stringify(n.fill) !== JSON.stringify(ground)) return true;
  if (n.stroke !== undefined && n.stroke !== null && n.strokeWidth !== 0) return true;
  return (Array.isArray(n.shadows) && n.shadows.length > 0) || (typeof n.shadow === 'string' && n.shadow !== '');
}

/** The regions the world evidence is counted against (Phase 36 slice B).
 *  1. Start with the root's direct children that render at least
 *     REGION_MIN_SIZE tall and wide.
 *  2. While there are fewer than REGION_TARGET, replace the largest with its
 *     own children that clear the same floor (at most REGION_MAX_STEPS times;
 *     never with nothing). With one or two regions the largest always holds at
 *     least half of their area, so it is the one the layout is about.
 * A scrolling page with three or more sections is its sections, as before; an
 * app shell's sidebar and main pane become the sidebar plus the main pane's
 * panels. Returned in document order. */
export function findRegions(root: RegionNode, rects: Map<string, { width: number; height: number }>): { id: string; name?: string }[] {
  const area = (n: RegionNode) => { const r = rects.get(n.id); return r ? r.width * r.height : 0; };
  const qualifies = (n: RegionNode) => { const r = rects.get(n.id); return !!r && r.width >= REGION_MIN_SIZE && r.height >= REGION_MIN_SIZE; };
  let regions = (root.children ?? []).filter(qualifies);
  for (let step = 0; step < REGION_MAX_STEPS && regions.length < REGION_TARGET; step++) {
    const largest = regions.reduce<RegionNode | undefined>((best, n) => (!best || area(n) > area(best) ? n : best), undefined);
    if (!largest) break;
    const inner = (largest.children ?? []).filter(qualifies);
    if (!inner.length) break;
    regions = regions.flatMap((n) => (n === largest ? inner : [n]));
  }
  return regions.map((n) => ({ id: n.id, ...(n.name ? { name: n.name } : {}) }));
}

/** The regions each node's evidence covers: a node inside a region (the
 * region itself included) covers that region, and a node that wraps regions
 * covers every region inside it ONLY when it paints a surface of its own (the
 * receipt paper a whole list is printed on), never a layout wrapper (an app
 * shell, a panes row) that would make the check trivial. The canvas root
 * covers nothing. A node outside every region that covers none is not in the
 * map. */
export function regionIndex(regions: { id: string }[], root: RegionNode): Map<string, string[]> {
  const want = new Set(regions.map((r) => r.id));
  const index = new Map<string, string[]>();
  // Returns the regions in n's subtree, as seen from outside every region.
  (function walk(n: RegionNode, ground: unknown, inside?: string): string[] {
    const isRegion = want.has(n.id);
    const here = isRegion ? n.id : inside;
    const childGround = n.fill !== undefined && n.fill !== null && n.fill !== 'transparent' ? n.fill : ground;
    const below = (n.children ?? []).flatMap((c) => walk(c, childGround, here));
    const covers = here ? [here] : n !== root && paintsSurface(n, ground) ? below : [];
    if (covers.length) index.set(n.id, covers);
    return isRegion ? [n.id] : here ? [] : below;
  })(root, undefined);
  return index;
}

/** Check the evidence the passing answers cite against the rendered page.
 * `rects` holds every rendered node by id, `regions` the page's regions (in
 * order, from findRegions), and `regionOf` maps a node id to the regions its
 * evidence covers (regionIndex). Returns the problems; empty when every claim holds:
 *  - first-screen: some cited node is rendered and starts inside the first
 *    viewport (y < viewportHeight);
 *  - signature: every cited node is rendered (non-zero size);
 *  - world: the cited nodes sit in at least half of the regions. */
export function checkEvidence(
  answers: ReviewAnswer[],
  rects: Map<string, EvidenceRect>,
  regions: { id: string; name?: string }[],
  regionOf: (id: string) => string[] | undefined,
  viewportHeight: number,
): string[] {
  const ids = regions.map((s) => s.id);
  const label = (id: string) => regions.find((s) => s.id === id)?.name ?? id;
  const problems: string[] = [];
  const shown = (id: string) => { const r = rects.get(id); return !!r && r.width > 0 && r.height > 0; };
  for (const a of answers) {
    if (!a.pass || !a.evidence?.length) continue;
    const missing = a.evidence.filter((id) => !shown(id));
    if (a.id === 'first-screen') {
      if (!a.evidence.some((id) => shown(id) && rects.get(id)!.y < viewportHeight)) {
        problems.push(`first-screen: none of the cited nodes (${a.evidence.join(', ')}) is rendered inside the first ${viewportHeight}px.`);
      }
    } else if (a.id === 'signature') {
      if (missing.length) problems.push(`signature: ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not rendered on the page.`);
    } else if (a.id === 'world') {
      const covered = new Set(a.evidence.filter(shown).flatMap((id) => regionOf(id) ?? []).filter((s) => ids.includes(s)));
      const need = Math.ceil(regions.length / 2);
      if (regions.length === 0) {
        problems.push(`world: the page has no regions to check it against (blocks at least ${REGION_MIN_SIZE}px tall and wide: page sections, or an app's sidebar and panels); build it in regions, then review again.`);
      } else if (covered.size < need) {
        const missed = ids.filter((s) => !covered.has(s)).map(label);
        problems.push(`world: the cited evidence is in ${covered.size} of ${regions.length} regions${covered.size ? ` (${ids.filter((s) => covered.has(s)).map(label).join(', ')})` : ''}; the idea must show in at least ${need}. Not in: ${missed.join(', ')}. Carry it into more regions, or answer false with a note.`);
      }
    }
  }
  return problems;
}
