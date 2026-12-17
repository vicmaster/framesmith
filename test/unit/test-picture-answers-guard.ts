// Every picture a tool sends goes through pictureParts (src/answer-pictures.ts),
// which keeps the answer under what an MCP client takes. A picture put in an
// answer by hand can close the connection, and no test would show it until a
// page is heavy enough.
//
// Usage: npx tsx test/unit/test-picture-answers-guard.ts

import { readFileSync } from 'node:fs';
import { pictureParts, PICTURES_LIMIT } from '../../src/answer-pictures.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra && !cond ? ` — ${extra}` : ''}`);
}

const index = readFileSync('src/index.ts', 'utf8');
check('no answer in index.ts is given a picture by hand', !/type: 'image'/.test(index), index.split('\n').find((line) => line.includes("type: 'image'")));
check('the pattern sees one written by hand', /type: 'image'/.test("content: [{ type: 'image', data }]"));

const parts = await pictureParts(['aaaa', 'bbbb']);
check('pictures that fit are sent untouched, in order, with no note', JSON.stringify(parts) === JSON.stringify(['aaaa', 'bbbb'].map((data) => ({ type: 'image', data, mimeType: 'image/png' }))));
check('no pictures, no parts', (await pictureParts([])).length === 0);
check('the limit leaves room for text under 10 MB', PICTURES_LIMIT <= 9 * 1024 * 1024);

console.log(allPass ? '\nALL CHECKS PASSED' : '\nSOME CHECKS FAILED');
process.exit(allPass ? 0 : 1);
