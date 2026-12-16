import '../env.js';
// Phase 23 slice B (#148) — canvas_check_drift end-to-end: a real page served
// from a local http server (no external network), imported ephemerally and
// structurally compared against a canvas. Covers the in-sync path (a canvas
// built to match the page) and the drifted path (the radiogroup-vs-select
// incident against live HTML).
//
// Usage: npx tsx test/browser/test-check-drift-url.ts   (needs Chrome)

import { createServer, type Server } from 'node:http';
import { importForDrift } from '../../src/import.js';
import { shutdown } from '../../src/screenshot.js';
import { computeStructuralDrift } from '../../src/drift.js';
import { createCanvas } from '../../src/scene-graph.js';
import { parseAndExecute } from '../../src/operations.js';

interface Check { name: string; ok: boolean; detail?: string }
const checks: Check[] = [];
const expect = (name: string, ok: boolean, detail?: string) => checks.push({ name, ok, detail });

const PAGE = `<!DOCTYPE html><html><head><style>
  body { margin: 0; font-family: Arial; padding: 24px; }
  .field { display: flex; flex-direction: column; gap: 8px; width: 360px; }
  label { font-size: 13px; color: #334155; }
</style></head><body>
  <div class="field">
    <label>Control type</label>
    <select><option selected>Manual</option><option>Computed</option></select>
  </div>
  <div class="field">
    <label>Email alerts</label>
    <input type="checkbox" checked>
  </div>
</body></html>`;

// Sentences the importer joins or splits: neighbouring paragraphs of one style,
// a line break, a link inside a sentence, hidden text, and copy next to a table.
const COPY = `<!DOCTYPE html><html><body style="margin:0;font-family:Arial">
  <h1>Agents write UI fast.<br>It tends to look the same.</h1>
  <section><p>One.</p><p>Two.</p></section>
  <p>This page was designed in framesmith. <a href="#">See its canvas</a>.</p>
  <p>Press <b>Comment</b>, then say <em>what</em> you would change.</p>
  <nav><a href="#">Pricing</a></nav>
  <button>Save time</button>
  <p style="display:none">Never shown.</p>
  <table><tr><th>Name</th><th>Role</th></tr><tr><td>Ana</td><td>Design</td></tr><tr><td>Luis</td><td>Legal</td></tr></table>
</body></html>`;

const server: Server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(req.url === '/copy' ? COPY : PAGE);
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = (server.address() as { port: number }).port;
const url = `http://127.0.0.1:${port}/`;

try {
  const imported = await importForDrift(url, { viewport: { width: 800, height: 600 } });

  // A canvas that MATCHES the page structurally → in sync.
  const matching = createCanvas('drift-in-sync');
  parseAndExecute(matching.root, `
f1=I("document", { type: "frame", layout: "vertical", gap: 8 })
I(f1, { type: "text", content: "Control type", fontSize: 13 })
I(f1, { type: "select", value: "Manual" })
f2=I("document", { type: "frame", layout: "vertical", gap: 8 })
I(f2, { type: "text", content: "Email alerts", fontSize: 13 })
I(f2, { type: "checkbox", checked: true })
`, matching);
  const inSync = computeStructuralDrift(matching.root, imported.root, imported.textRoot);
  expect('matching canvas → inSync', inSync.inSync, JSON.stringify(inSync.findings));

  // The incident canvas: a radio group where the page shipped a select.
  const drifted = createCanvas('drift-radio-vs-select');
  parseAndExecute(drifted.root, `
f1=I("document", { type: "frame", layout: "vertical", gap: 8 })
I(f1, { type: "text", content: "Control type", fontSize: 13 })
opts=I(f1, { type: "frame", layout: "vertical", gap: 4 })
I(opts, { type: "radio", checked: true })
I(opts, { type: "radio" })
f2=I("document", { type: "frame", layout: "vertical", gap: 8 })
I(f2, { type: "text", content: "Email alerts", fontSize: 13 })
I(f2, { type: "checkbox", checked: true })
`, drifted);
  const r = computeStructuralDrift(drifted.root, imported.root, imported.textRoot);
  const mm = r.findings.filter((f) => f.kind === 'control-mismatch');
  expect('radiogroup canvas vs live select page → drifted', !r.inSync);
  expect('exactly one control-mismatch against live HTML', mm.length === 1, JSON.stringify(r.findings));
  expect('finding names both control kinds', !!mm[0] && /radio group/.test(mm[0].detail) && /select/.test(mm[0].detail), mm[0]?.detail);
  expect('checkbox side stays clean', !r.findings.some((f) => f.detail.includes('checkbox')), JSON.stringify(r.findings));

  const copy = await importForDrift(`${url}copy`, { viewport: { width: 800, height: 600 } });
  const compare = (...texts: string[]) => {
    const canvas = createCanvas('copy');
    for (const t of texts) parseAndExecute(canvas.root, `I("document", { type: "text", content: ${JSON.stringify(t)} })`, canvas);
    return computeStructuralDrift(canvas.root, copy.root, copy.textRoot);
  };
  const missing = (...texts: string[]) => compare(...texts).findings.filter((f) => f.kind === 'missing-in-page').map((f) => f.detail);
  const present = (name: string, ...texts: string[]) => expect(name, missing(...texts).length === 0, missing(...texts).join(' | '));

  present('a sentence with a line break is found', 'Agents write UI fast.\nIt tends to look the same.');
  present('...also when the canvas draws its lines apart', 'Agents write UI fast.', 'It tends to look the same.');
  present('neighbouring paragraphs of one style are found', 'One.', 'Two.');
  present('...also when the canvas draws them as one text', 'One.\nTwo.');
  present('a sentence with a link in it is found', 'This page was designed in framesmith. See its canvas.');
  present('a sentence with several styled words is found', 'Press Comment, then say what you would change.');

  const absent = (name: string, text: string, ...others: string[]) => expect(name, missing(text, ...others).length === 1 && missing(text, ...others)[0].includes(text), missing(text, ...others).join(' | ') || 'not reported');
  absent('part of a longer text is not the text', 'Save');
  absent('part of a sentence is not the sentence', 'This page was designed');
  absent('a changed word is reported', 'This page was designed in framesmith. See its code.');
  absent('a hidden text is reported', 'Never shown.');
  expect('a text drawn twice and shipped once is reported once', missing('Pricing', 'Pricing').length === 1, missing('Pricing', 'Pricing').join(' | '));
  expect('a word inside a found sentence is not found again', missing('Press Comment, then say what you would change.', 'Comment').length === 1);

  const everything = compare('Agents write UI fast.\nIt tends to look the same.', 'One.', 'Two.', 'This page was designed in framesmith. See its canvas.', 'Press Comment, then say what you would change.', 'Pricing', 'Save time');
  expect('no page text is left over once all of it is drawn', everything.counts.unmatchedPageTexts === 0, JSON.stringify(everything.counts));
} finally {
  server.close();
  await shutdown();
}

let allPass = true;
for (const c of checks) {
  if (!c.ok) allPass = false;
  console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
}
console.log(allPass ? '\nAll check-drift-url tests passed.' : '\nSOME TESTS FAILED');
process.exit(allPass ? 0 : 1);
