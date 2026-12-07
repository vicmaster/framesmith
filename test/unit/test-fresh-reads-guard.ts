// Every MCP tool reads canvases through freshCanvas (ensureFresh, then
// getCanvas) and lists them through freshListing (ensureAllFresh first), so a
// canvas file edited under the server (a hand edit, a git pull, the viewer) is
// what the tool sees. A raw getCanvas or listCanvases call in index.ts is how
// the read tools went stale before; this fails on the next one.
// test/e2e/test-external-edit-reads.ts checks the behaviour end to end.
//
// Usage: npx tsx test/unit/test-fresh-reads-guard.ts

import { readFileSync } from 'node:fs';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const source = readFileSync(new URL('../../src/index.ts', import.meta.url), 'utf-8');
const lines = source.split('\n');

/** Lines calling `name(` outside the import and outside the helper that wraps it. */
function rawCalls(name: string, helperName: string): number[] {
  const helper = lines.findIndex((l) => l.startsWith(`function ${helperName}(`));
  const helperEnd = lines.indexOf('}', helper);
  check(`index.ts defines ${helperName}`, helper >= 0 && helperEnd > helper);
  const call = new RegExp(`(?<![\\w.])${name}\\(`);
  return lines
    .map((line, i) => ({ code: line.trimStart().startsWith('//') || line.trimStart().startsWith('*') ? '' : line, n: i + 1 }))
    .filter(({ code, n }) => !code.startsWith('import ') && !(n > helper + 1 && n <= helperEnd + 1) && call.test(code))
    .map(({ n }) => n);
}

const rawGets = rawCalls('getCanvas', 'freshCanvas');
check('no tool calls getCanvas directly (use freshCanvas)', rawGets.length === 0, rawGets.map((n) => `index.ts:${n}`).join(', '));
const rawLists = rawCalls('listCanvases', 'freshListing');
check('no tool calls listCanvases directly (use freshListing)', rawLists.length === 0, rawLists.map((n) => `index.ts:${n}`).join(', '));

// A tool that waits and then saves must read the canvas again in between: the
// viewer or a git pull may have changed the file during the wait, and saving the
// copy read before it drops that change (test/e2e/test-writes-after-wait.ts).
// Evaluating in fast mode never leaves the process, so it is not a wait.
/** Offsets of saves in `body` whose nearest wait has no read after it. */
function savesAfterWait(body: string): number[] {
  const at = (re: RegExp, before: number) => Math.max(-1, ...[...body.slice(0, before).matchAll(re)].map((m) => m.index));
  return [...body.matchAll(/\b(?:touchCanvas|stampCritique)\(/g)]
    .map((m) => m.index)
    .filter((save) => at(/\bawait (?!evaluateCanvas\(canvas, \{ mode: 'fast')/g, save) > at(/\bfreshCanvas\(/g, save));
}
check('the check sees a save after a wait', savesAfterWait('const c = freshCanvas(id); await model(); touchCanvas(id);').length === 1);
check('the check accepts a read in between', savesAfterWait('freshCanvas(id); await model(); freshCanvas(id); touchCanvas(id);').length === 0);

const code = lines.map((l) => (/^\s*(\/\/|\*|\/\*)/.test(l) ? '' : l.replace(/ \/\/ .*$/, ''))).join('\n');
// One block per top-level statement: a tool registration or a function.
const blocks = code.split(/^(?=\S)/m).reduce<string[]>((all, part) => (/^[)}\]]/.test(part) && all.length ? [...all.slice(0, -1), all.at(-1)! + part] : [...all, part]), []);
const saving = blocks.filter((b) => /\btouchCanvas\(/.test(b) && !b.startsWith('import '));
check('the tools that save are found', saving.length >= 14, String(saving.length));
const late = saving.flatMap((b) => savesAfterWait(b).map((save) => `index.ts:${code.slice(0, code.indexOf(b) + save).split('\n').length}`));
check('no tool saves after a wait without reading the canvas again', late.length === 0, late.join(', '));

process.exit(allPass ? 0 : 1);
