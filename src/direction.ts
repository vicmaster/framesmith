// Phase 35 slice A: the direction record.
//
// On a marketing page the agent writes several candidate directions, each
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

export const DIRECTIONS_FILE = 'directions.json';

/** Candidates per roll. The run that avoided the default look wrote 7; fewer
 * than 5 leaves the seed little to choose from. */
export const MIN_CANDIDATES = 5;
export const MAX_CANDIDATES = 7;

export const PALETTE_STRATEGIES = ['quiet', 'one-colour', 'several', 'drenched'] as const;
export type PaletteStrategy = typeof PALETTE_STRATEGIES[number];

/** Looks a model reaches for when the brief leaves the aesthetic open. Slice C
 * matches a canvas against them; here they are the names a pin may use. */
export const DEFAULT_LOOK_NAMES = ['warm-paper'] as const;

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

    const type = (c.type ?? {}) as Record<string, unknown>;
    for (const f of ['display', 'body']) if (blank(type[f])) problems.push(`${at}.type.${f} is missing or empty`);

    if (c.pinned !== undefined) {
      const pin = (c.pinned ?? {}) as Record<string, unknown>;
      if (!DEFAULT_LOOK_NAMES.includes(pin.look as typeof DEFAULT_LOOK_NAMES[number])) {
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

/** The file's entries keyed by project id, or why they cannot be read. A
 * missing file is no directions. */
export function readDirections(path = directionsPath()): { entries: Record<string, Direction>; problem?: string } {
  if (!existsSync(path)) return { entries: {} };
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf-8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('it does not hold a JSON object');
    return { entries: parsed as Record<string, Direction> };
  } catch (err) {
    return { entries: {}, problem: `${path} cannot be read (${(err as Error).message}). Fix or remove it; framesmith will not overwrite it.` };
  }
}

export function getDirection(projectId: string): { direction?: Direction; problem?: string } {
  const { entries, problem } = readDirections();
  return problem ? { problem } : { direction: entries[projectId] };
}

/** Store (or, with null, remove) a project's direction. Throws instead of
 * overwriting a file it cannot read. */
export function writeDirection(projectId: string, direction: Direction | null, path = directionsPath()): void {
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
