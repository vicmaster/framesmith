// Phase 37 slice F: generate the icon data the published package ships.
//
// framesmith used to depend on `lucide-static` and `@material-symbols/svg-400`
// at run time: 29,000 files, re-unpacked on every `npx -y framesmith` start.
// Now they are devDependencies, and this reads their SVGs once into four data
// files under icons/ (about 14 MB): Lucide, and Material Symbols outlined,
// rounded and sharp (each with its `-fill` variants). Each file holds every SVG
// of its set as the package has it; only Lucide's license comment is removed,
// which the renderer stripped anyway. icons/NOTICE carries both licences.
//
// `npm run build` runs it; scripts/run-tests.ts runs it when icons/ is missing
// or was built from other package versions.
//
// Usage: npx tsx scripts/build-icons.ts

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const ICONS_DIR = join(REPO, 'icons');

/** One data file: where it came from, and every icon as [name, svg], in the
 * packages' file order. A list, not an object: an object would enumerate
 * number-like names ("123", "360") first, and the order decides which name two
 * identical shapes share when the import engine matches an SVG. */
export interface IconData {
  source: string;
  icons: [string, string][];
}

const packageRoot = (name: string): string => dirname(fileURLToPath(import.meta.resolve(`${name}/package.json`)));
const versionOf = (root: string): string => (JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8')) as { version: string }).version;

/** The files to write: name → [source package, folder of SVGs, how to clean one]. */
function plan(): { file: string; pkg: string; root: string; dir: string; clean: (svg: string) => string }[] {
  const lucide = packageRoot('lucide-static');
  const material = packageRoot('@material-symbols/svg-400');
  const stripLicence = (svg: string) => svg.replace(/<!--.*?-->\n?/s, '');
  return [
    { file: 'lucide.json', pkg: 'lucide-static', root: lucide, dir: join(lucide, 'icons'), clean: stripLicence },
    ...(['outlined', 'rounded', 'sharp'] as const).map((style) => ({
      file: `material-${style}.json`, pkg: '@material-symbols/svg-400', root: material, dir: join(material, style), clean: (svg: string) => svg,
    })),
  ];
}

/** The source each data file should record, for the installed packages. */
export function expectedSources(): Record<string, string> {
  return Object.fromEntries(plan().map((p) => [p.file, `${p.pkg}@${versionOf(p.root)}`]));
}

/** Whether icons/ is missing or was built from other package versions. */
export function iconsStale(dir = ICONS_DIR): boolean {
  for (const [file, source] of Object.entries(expectedSources())) {
    const path = join(dir, file);
    if (!existsSync(path)) return true;
    // The source is the first field, so a short read finds it without parsing megabytes.
    const head = readFileSync(path, 'utf-8').slice(0, 200);
    if (!head.includes(JSON.stringify(source))) return true;
  }
  return !existsSync(join(dir, 'NOTICE'));
}

export function buildIcons(dir = ICONS_DIR): { file: string; icons: number; bytes: number }[] {
  mkdirSync(dir, { recursive: true });
  const written = plan().map((p) => {
    const icons: [string, string][] = readdirSync(p.dir).filter((n) => n.endsWith('.svg')).sort()
      .map((f) => [f.slice(0, -'.svg'.length), p.clean(readFileSync(join(p.dir, f), 'utf-8'))]);
    const data: IconData = { source: `${p.pkg}@${versionOf(p.root)}`, icons };
    const text = JSON.stringify(data);
    writeFileSync(join(dir, p.file), text);
    return { file: p.file, icons: icons.length, bytes: Buffer.byteLength(text) };
  });

  const lucide = packageRoot('lucide-static');
  const material = packageRoot('@material-symbols/svg-400');
  writeFileSync(join(dir, 'NOTICE'), [
    'framesmith ships icon artwork from two projects, as data generated from their packages.',
    '',
    `lucide.json: Lucide icons, from lucide-static@${versionOf(lucide)} (https://lucide.dev), under the ISC License:`,
    '',
    readFileSync(join(lucide, 'LICENSE'), 'utf-8').trim(),
    '',
    '---',
    '',
    `material-outlined.json, material-rounded.json, material-sharp.json: Material Symbols, from @material-symbols/svg-400@${versionOf(material)} (https://fonts.google.com/icons), under the Apache License 2.0:`,
    '',
    readFileSync(join(material, 'LICENSE'), 'utf-8').trim(),
    '',
  ].join('\n'));
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const w of buildIcons()) console.log(`icons/${w.file}: ${w.icons} icons, ${(w.bytes / 1e6).toFixed(1)} MB`);
}
