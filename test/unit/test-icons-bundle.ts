// Phase 37 slice F: the icons ship as generated data (icons/, from
// scripts/build-icons.ts) instead of the lucide-static and
// @material-symbols/svg-400 packages, which are now only build dependencies.
// Checks every icon of every set renders byte for byte as it did when read
// straight from the packages (the old code is re-implemented here as the
// reference), that the import engine's icon matching finds the same refs, that
// nothing at run time reaches for the packages, and that the licences ship.
//
// Usage: npx tsx test/unit/test-icons-bundle.ts

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { getIconSvg, iconSet, listIconNames, type MaterialStyle } from '../../src/icons.js';
import { matchIcon } from '../../src/import.js';
import { expectedSources, iconsStale } from '../../scripts/build-icons.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && extra ? ` — ${extra}` : ''}`);
}

const root = (pkg: string) => dirname(fileURLToPath(import.meta.resolve(`${pkg}/package.json`)));
const LUCIDE = join(root('lucide-static'), 'icons');
const MATERIAL = root('@material-symbols/svg-400');
const svgs = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4));

// --- The reference: how icons.ts read the packages before slice F ---
function oldLucide(name: string, size: number, color?: string): string | null {
  const path = join(LUCIDE, `${name}.svg`);
  if (!existsSync(path)) return null;
  let result = readFileSync(path, 'utf-8').replace(/width="24"/, `width="${size}"`).replace(/height="24"/, `height="${size}"`);
  if (color) result = result.replace(/stroke="currentColor"/, `stroke="${color}"`);
  return result.replace(/<!--.*?-->\n?/s, '');
}

function oldMaterial(name: string, size: number, color: string | undefined, style: MaterialStyle): string | null {
  const path = join(MATERIAL, style, `${name}.svg`);
  if (!existsSync(path)) return null;
  let result = readFileSync(path, 'utf-8').replace(/width="48"/, `width="${size}"`).replace(/height="48"/, `height="${size}"`);
  if (color) result = result.replace('<svg ', `<svg fill="${color}" `);
  return result;
}

// --- Every icon, byte for byte ---
const variants: [number, string | undefined][] = [[24, undefined], [17, '#1F4E8C']];

const lucideNames = svgs(LUCIDE);
const lucideDiffs = lucideNames.filter((n) => variants.some(([size, color]) => getIconSvg(n, size, color) !== oldLucide(n, size, color)));
check(`all ${lucideNames.length} Lucide icons render byte for byte as before (two sizes, with and without a colour)`, lucideNames.length > 1900 && lucideDiffs.length === 0, lucideDiffs.slice(0, 5).join(', '));

let materialCount = 0;
const materialDiffs: string[] = [];
for (const style of ['outlined', 'rounded', 'sharp'] as const) {
  for (const n of svgs(join(MATERIAL, style))) {
    materialCount++;
    if (variants.some(([size, color]) => getIconSvg(`material:${n}`, size, color, style) !== oldMaterial(n, size, color, style))) materialDiffs.push(`${style}/${n}`);
  }
}
check(`all ${materialCount} Material Symbols icons (three styles, -fill included) render byte for byte as before`, materialCount > 23000 && materialDiffs.length === 0, materialDiffs.slice(0, 5).join(', '));

check('an unknown icon is still null in both sets', getIconSvg('no-such-icon') === null && getIconSvg('material:no_such_icon') === null);
check('a path-like Material name is still refused', getIconSvg('material:../outlined/check') === null);
check('listIconNames is the Lucide set, sorted', JSON.stringify(listIconNames()) === JSON.stringify([...lucideNames].sort()));

// --- Import's icon matching finds the same refs ---
const hash = (paths: string[]) => createHash('sha256').update(paths.map((d) => d.replace(/\s+/g, ' ').trim()).join('|')).digest('hex');
const pathsOf = (svg: string) => [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);
const indexable = (svg: string) => pathsOf(svg).length > 0 && !/<(circle|line|rect|polyline|polygon|ellipse)[\s>]/.test(svg);
const firstRef = new Map<string, string>();
for (const [dir, refOf] of [[LUCIDE, (n: string) => n], [join(MATERIAL, 'outlined'), (n: string) => `material:${n}`]] as const) {
  // Directory order by file name, as the old code read them: `file-audio-2.svg`
  // comes before `file-audio.svg`, so it is the ref two identical shapes share.
  for (const n of readdirSync(dir).filter((f) => f.endsWith('.svg')).sort().map((f) => f.slice(0, -4))) {
    const svg = readFileSync(join(dir, `${n}.svg`), 'utf-8');
    if (!indexable(svg)) continue;
    const key = hash(pathsOf(svg));
    if (!firstRef.has(key)) firstRef.set(key, refOf(n));
  }
}
const matchDiffs: string[] = [];
for (const [dir] of [[LUCIDE], [join(MATERIAL, 'outlined')]] as const) {
  for (const n of svgs(dir)) {
    const svg = readFileSync(join(dir, `${n}.svg`), 'utf-8');
    if (!indexable(svg)) continue;
    const want = firstRef.get(hash(pathsOf(svg)));
    if (matchIcon(pathsOf(svg)) !== want) matchDiffs.push(n);
  }
}
check(`import matches every path-only icon to the same ref as before (${firstRef.size} shapes)`, firstRef.size > 5000 && matchDiffs.length === 0, matchDiffs.slice(0, 5).join(', '));

// --- Nothing at run time reaches for the packages ---
const pkg = JSON.parse(readFileSync('package.json', 'utf-8')) as { dependencies: Record<string, string>; devDependencies: Record<string, string>; files: string[] };
check('the icon packages are devDependencies only', !pkg.dependencies['lucide-static'] && !pkg.dependencies['@material-symbols/svg-400'] &&
  !!pkg.devDependencies['lucide-static'] && !!pkg.devDependencies['@material-symbols/svg-400']);
check('package.json ships icons/', pkg.files.includes('icons'));
const srcFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? srcFiles(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []);
const reaching = srcFiles(resolve('src')).filter((f) => /lucide-static|@material-symbols/.test(readFileSync(f, 'utf-8')));
check('no file under src/ names either package', reaching.length === 0, reaching.join(', '));

// --- The data, its sources and its licences ---
check('icons/ was built from the installed package versions', !iconsStale());
const notice = readFileSync(resolve('icons/NOTICE'), 'utf-8');
const sources = Object.values(expectedSources());
check('icons/NOTICE names both projects, their versions and licences',
  sources.every((s) => notice.includes(s)) && notice.includes('ISC License') && notice.includes('Apache License'), sources.join(', '));
let threw = '';
try { iconSet('no-such-set.json'); } catch (err) { threw = (err as Error).message; }
check('a missing data file throws with the fix, rather than every icon going missing', threw.includes('npm run build'), threw);

console.log(allPass ? '\nAll icon-bundle checks passed.' : '\nSome icon-bundle checks FAILED.');
process.exit(allPass ? 0 : 1);
