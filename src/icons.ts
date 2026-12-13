import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 16 Slice B — two icon sets behind one `icon` prop:
//   - Lucide (stroke-based, 1,900+): unprefixed names — `icon: "search"` (back-compat)
//   - Material Symbols (fill-based, 3,800+ × outlined/rounded/sharp): `icon: "material:check"`,
//     style picked by `iconStyle` (default outlined); `-fill` suffixed names
//     (`material:check-fill`) select the filled variant.
// Phase 37 slice F — the icons ship as data files in the package (icons/, made
// by scripts/build-icons.ts from the two icon packages, which are now only
// build dependencies): `npx -y framesmith` re-installs on every start, and the
// packages' 29,000 files made each start take 13 to 16 seconds. Each file
// loads on first use and stays in memory: Lucide's whole set, and one
// Material style at a time.

/** Where the icon data lives: icons/ at the package root, beside dist/ (or src/). */
export const ICONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');

const loadedSets = new Map<string, Map<string, string>>();

/** One data file's icons by name. A missing file is a broken install or an
 * unbuilt checkout, never "no such icon", so it throws rather than miss. */
export function iconSet(file: string): Map<string, string> {
  const loaded = loadedSets.get(file);
  if (loaded) return loaded;

  const path = join(ICONS_DIR, file);
  if (!existsSync(path)) {
    throw new Error(`framesmith's icon data is missing (${path}). In a checkout, run \`npm run build\`; otherwise reinstall framesmith.`);
  }
  // [name, svg] pairs in the packages' file order (scripts/build-icons.ts).
  const data = JSON.parse(readFileSync(path, 'utf-8')) as { icons: [string, string][] };
  const set = new Map(data.icons);
  loadedSets.set(file, set);
  return set;
}

export type MaterialStyle = 'outlined' | 'rounded' | 'sharp';

export interface IconRef {
  set: 'lucide' | 'material';
  name: string;
}

/** Split an icon reference on the set prefix. Unprefixed → Lucide (back-compat);
 * unknown prefixes are treated as Lucide names (a Lucide miss degrades to the
 * unknown-icon comment downstream, same as any typo). */
export function parseIconRef(ref: string): IconRef {
  const sep = ref.indexOf(':');
  if (sep > 0 && ref.slice(0, sep).toLowerCase() === 'material') {
    return { set: 'material', name: ref.slice(sep + 1).trim() };
  }
  return { set: 'lucide', name: ref };
}

// ── Lucide (stroke-based) ────────────────────────────────────────────────────

const loadLucide = (): Map<string, string> => iconSet('lucide.json');

function lucideSvg(name: string, size: number, color?: string): string | null {
  const svg = loadLucide().get(name);
  if (!svg) return null;

  // Replace size and color attributes
  let result = svg
    .replace(/width="24"/, `width="${size}"`)
    .replace(/height="24"/, `height="${size}"`);

  if (color) {
    result = result.replace(/stroke="currentColor"/, `stroke="${color}"`);
  }

  return result;
}

// ── Material Symbols (fill-based, one style's file loaded on first use) ──────

const MATERIAL_STYLES: readonly MaterialStyle[] = ['outlined', 'rounded', 'sharp'];

function materialSvg(name: string, size: number, color?: string, style: MaterialStyle = 'outlined'): string | null {
  // Names are file paths — allow only what Material Symbols file names use
  // (letters, digits, `_` for multi-word names like chevron_right, `-` for the
  // -fill suffix) and reject anything path-like (`.`, `/`).
  if (!name || !/^[a-z0-9_-]+$/i.test(name)) return null;
  const resolvedStyle = MATERIAL_STYLES.includes(style) ? style : 'outlined';
  const raw = iconSet(`material-${resolvedStyle}.json`).get(name);
  if (!raw) return null;

  // Material SVGs ship width/height="48" and fill-inheriting paths (no fill attr).
  let result = raw
    .replace(/width="48"/, `width="${size}"`)
    .replace(/height="48"/, `height="${size}"`);
  if (color) {
    result = result.replace('<svg ', `<svg fill="${color}" `);
  }
  return result;
}

// ── public API ───────────────────────────────────────────────────────────────

export function getIconSvg(ref: string, size = 24, color?: string, style?: MaterialStyle): string | null {
  const { set, name } = parseIconRef(ref);
  // Color is interpolated into an SVG attribute — drop anything that could
  // escape it (an unresolved/malformed value degrades to currentColor).
  const safeColor = color && !/["'<>;]/.test(color) ? color : undefined;
  return set === 'material' ? materialSvg(name, size, safeColor, style) : lucideSvg(name, size, safeColor);
}

export function listIconNames(): string[] {
  return Array.from(loadLucide().keys()).sort();
}
