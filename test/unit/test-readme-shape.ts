// Phase 37 slice C: the README sells and links; the reference lives in docs/.
// Pins the README's shape (short, install near the top), checks that every
// relative link in the README, CONTRIBUTING.md and docs/*.md resolves to a file
// and, when it names one, to a heading anchor as GitHub renders it, that the
// one-click install buttons carry the same server the installer writes, and
// that package.json makes those links work on npmjs.com.
//
// Usage: npx tsx test/unit/test-readme-shape.ts

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { SERVER_ARGS, SERVER_COMMAND } from '../../src/install.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && extra ? ` — ${extra}` : ''}`);
}

const readme = readFileSync('README.md', 'utf-8');

// --- Shape ---
/** The words a visitor reads: image alt text (for screen readers) and link targets left out. */
const visible = readme.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\]\([^)]*\)/g, ']');
const words = visible.split(/\s+/).filter(Boolean).length;
check('the README is under 2,000 words', words < 2000, `${words} words`);
const installLine = readme.split('\n').findIndex((l) => l.includes('npx framesmith install'));
check('`npx framesmith install` is in the first 60 lines', installLine >= 0 && installLine < 60, `line ${installLine + 1}`);
check('the README links each doc', ['docs/INSTALL.md', 'docs/REFERENCE.md', 'docs/VIEWER.md', 'docs/AI-PROVIDERS.md', 'CONTRIBUTING.md'].every((d) => readme.includes(`](${d})`)));

// --- Links ---
/** A heading's anchor as GitHub makes it. */
function slug(heading: string): string {
  return heading.trim().toLowerCase().replace(/[`*]/g, '').replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/ /g, '-');
}

function anchorsOf(text: string): Set<string> {
  const seen = new Map<string, number>();
  const out = new Set<string>();
  let fence = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) { fence = !fence; continue; }
    const m = !fence && line.match(/^#{1,6} (.*)$/);
    if (!m) continue;
    const s = slug(m[1]);
    const n = seen.get(s) ?? 0;
    seen.set(s, n + 1);
    out.add(n === 0 ? s : `${s}-${n}`);
  }
  return out;
}

const docs = ['README.md', 'CONTRIBUTING.md', ...readdirSync('docs').filter((f) => f.endsWith('.md')).map((f) => join('docs', f))];
const anchors = new Map(docs.map((d) => [resolve(d), anchorsOf(readFileSync(d, 'utf-8'))]));
const broken: string[] = [];
let checked = 0;
for (const doc of docs) {
  const text = readFileSync(doc, 'utf-8').replace(/```[\s\S]*?```/g, '');
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^[a-z]+:/i.test(target)) continue;
    checked++;
    const [pathPart, anchor] = target.split('#');
    const path = pathPart.split('?')[0];
    const file = path ? resolve(dirname(doc), path) : resolve(doc);
    if (!existsSync(file)) { broken.push(`${doc}: ${target} (no such file)`); continue; }
    if (anchor && file.endsWith('.md') && !anchors.get(file)?.has(anchor)) {
      broken.push(`${doc}: ${target} (no heading #${anchor} in ${relative('.', file)})`);
    }
  }
}
check(`every relative link resolves (${checked} links in ${docs.length} docs)`, broken.length === 0, `\n  ${broken.join('\n  ')}`);

// --- One-click buttons ---
const server = { command: SERVER_COMMAND, args: SERVER_ARGS };
const cursor = readme.match(/https:\/\/cursor\.com\/[^)\s]*install-mcp\?name=framesmith&config=([^)\s]+)/);
const cursorConfig = cursor ? JSON.parse(Buffer.from(decodeURIComponent(cursor[1]), 'base64').toString('utf-8')) : null;
check('the Cursor button installs `npx -y framesmith`', JSON.stringify(cursorConfig) === JSON.stringify(server), JSON.stringify(cursorConfig));

const vscode = readme.match(/https:\/\/vscode\.dev\/redirect\?url=([^)\s]+)/);
const inner = vscode ? decodeURIComponent(vscode[1]) : '';
const vsConfig = inner.startsWith('vscode:mcp/install?') ? JSON.parse(decodeURIComponent(inner.slice('vscode:mcp/install?'.length))) : null;
check('the VS Code button installs `npx -y framesmith` as "framesmith"',
  vsConfig?.name === 'framesmith' && vsConfig.command === SERVER_COMMAND && JSON.stringify(vsConfig.args) === JSON.stringify(SERVER_ARGS), JSON.stringify(vsConfig));

// --- npm ---
const pkg = JSON.parse(readFileSync('package.json', 'utf-8')) as { repository?: { url?: string }; homepage?: string; bugs?: { url?: string }; files?: string[] };
check('package.json has repository, homepage and bugs (so the README\'s links work on npmjs.com)',
  !!pkg.repository?.url?.includes('github.com/vicmaster/framesmith') && !!pkg.homepage && !!pkg.bugs?.url);
const linked = [...readme.matchAll(/\]\(((?:docs\/[^)#?]+|CONTRIBUTING)\.md)[^)]*\)/g)].map((m) => m[1]);
const unshipped = [...new Set(linked)].filter((f) => !pkg.files?.includes(f));
check('package.json `files` ships every doc the README links to', unshipped.length === 0, unshipped.join(', '));

console.log(allPass ? '\nAll README-shape checks passed.' : '\nSome README-shape checks FAILED.');
process.exit(allPass ? 0 : 1);
