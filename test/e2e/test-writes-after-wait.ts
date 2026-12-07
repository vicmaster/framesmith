// A tool that waits (for a model, for a font) and then saves must save on top of
// what the canvas file holds by then. The standalone viewer saves a comment from
// its own process, and a git pull rewrites the file; before this test, the save
// at the end of canvas_revise, canvas_evaluate mode "llm" and set_fonts wrote the
// copy read before the wait and dropped that change.
// The model and the stylesheet come from a local server that holds each answer
// until the test has changed the file. Runs on the global store and a bound repo.
//
// Usage: npx tsx test/e2e/test-writes-after-wait.ts

import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

// Each waiting request runs the next step, then gets its answer.
type Step = { answer: string; during?: () => unknown };
let steps: Step[] = [];
const server = createServer((req, res) => {
  req.resume().on('end', async () => {
    const step = steps.shift();
    await step?.during?.();
    if (req.url!.endsWith('.css')) { res.end(step?.answer ?? ''); return; }
    if (req.url!.endsWith('.woff2')) { res.end('font'); return; }
    res.statusCode = step ? 200 : 400;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: step?.answer } }] }));
  });
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const rubric = (variety: number) => JSON.stringify({ rubric: { variety: { score: variety, rationale: '' } }, summary: 's', suggestions: [] });

/** The canvas's file under dir. */
function fileOf(canvasId: string, dir: string): string | null {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) { const hit = fileOf(canvasId, p); if (hit) return hit; continue; }
    if (!entry.endsWith('.json')) continue;
    try { if (JSON.parse(readFileSync(p, 'utf-8')).id === canvasId) return p; } catch { /* not a canvas */ }
  }
  return null;
}

for (const store of ['global', 'repo'] as const) {
  const home = mkdtempSync(join(tmpdir(), 'framesmith-wait-home-'));
  const repo = mkdtempSync(join(tmpdir(), 'framesmith-wait-repo-'));
  const client = new Client({ name: 'test-writes-after-wait', version: '0' });
  await client.connect(new StdioClientTransport({
    command: resolve('node_modules/.bin/tsx'),
    args: [resolve('src/index.ts')],
    cwd: repo,
    env: { ...process.env, FRAMESMITH_HOME: home, CANVAS_MCP_PROJECT_DIR: repo, FRAMESMITH_VIEWER_URL: 'http://127.0.0.1:9', FRAMESMITH_LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'test', OPENAI_BASE_URL: `${base}/v1` } as Record<string, string>,
    stderr: 'ignore',
  }));
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 60_000 }) as { isError?: boolean; content: Array<{ text?: string }> };
    const text = r.content[0]?.text ?? '';
    try { return { isError: r.isError, ...JSON.parse(text) }; } catch { return { isError: r.isError, text }; }
  };
  if (store === 'repo') await call('canvas_bind', { dir: repo });

  const dir = store === 'repo' ? join(repo, '.framesmith') : join(home, 'canvases');
  const fresh = async () => {
    const { canvasId } = await call('canvas_create', { name: `c-${Math.random()}`, width: 300, height: 200 });
    await call('batch_design', { canvasId, operations: 'I("document", { type: "text", name: "Title", content: "Hello", fontSize: 16, color: "#111111" })' });
    const path = fileOf(canvasId, dir)!;
    const read = () => JSON.parse(readFileSync(path, 'utf-8'));
    return {
      canvasId, path, read,
      ops: `U("${read().root.children[0].id}", { fontSize: 40 })`,
      /** What the standalone viewer does: read the file, add a comment, save. */
      comment: (text: string) => () => {
        const c = read();
        c.metadata = { ...c.metadata, feedback: [...(c.metadata?.feedback ?? []), { id: `fb-${text}`, comment: text, at: new Date().toISOString() }] };
        writeFileSync(path, JSON.stringify(c, null, 2));
      },
      /** What a pull does: the design itself changes. */
      rename: () => { const c = read(); c.root.children[0].content = 'Pulled'; writeFileSync(path, JSON.stringify(c, null, 2)); },
      comments: () => (read().metadata?.feedback ?? []).map((f: { comment: string }) => f.comment).join(),
    };
  };

  {
    const c = await fresh();
    steps = [{ answer: rubric(5), during: c.comment('one') }];
    const r = await call('canvas_evaluate', { canvasId: c.canvasId, mode: 'llm' });
    check(`${store}: canvas_evaluate keeps a comment left while the model answers`, c.comments() === 'one', c.comments());
    check(`${store}: canvas_evaluate still stamps its verdict`, c.read().metadata.critique?.overall === 68 && r.llmCritique?.score === 68);
    check(`${store}: canvas_evaluate reports the comment and holds the design back`, r.openFeedback === 1 && /comment/i.test(r.directive) && !/^READY/.test(r.directive), String(r.directive).slice(0, 120));
  }
  {
    const c = await fresh();
    steps = [{ answer: rubric(2), during: c.comment('a') }, { answer: c.ops, during: c.comment('b') }, { answer: rubric(5), during: c.comment('c') }];
    const r = await call('canvas_revise', { canvasId: c.canvasId });
    check(`${store}: canvas_revise keeps a comment left in every step`, c.comments() === 'a,b,c', c.comments());
    check(`${store}: canvas_revise still applies and stamps the accepted pass`, r.stoppedReason === 'passed' && c.read().root.children[0].fontSize === 40 && c.read().metadata.critique?.overall === 68, r.stoppedReason);
  }
  for (const reload of [false, true]) {
    const c = await fresh();
    const pull = async () => { c.rename(); if (reload) await call('read_nodes', { canvasId: c.canvasId }); };
    steps = [{ answer: rubric(2) }, { answer: c.ops }, { answer: rubric(5), during: pull }];
    const r = await call('canvas_revise', { canvasId: c.canvasId });
    const [node] = c.read().root.children;
    check(`${store}: canvas_revise applies its pass on a pulled design${reload ? ' another tool already reloaded' : ''}`, r.stoppedReason === 'passed' && node.content === 'Pulled' && node.fontSize === 40, `${r.stoppedReason} ${node.content} ${node.fontSize}`);
    const [inMemory] = (await call('read_nodes', { canvasId: c.canvasId })).children;
    check(`${store}: the server and the file agree`, inMemory.content === 'Pulled' && inMemory.fontSize === 40);
  }
  for (const at of [0, 2]) {
    const c = await fresh();
    steps = [{ answer: rubric(2) }, { answer: c.ops }, { answer: rubric(5) }];
    steps[at].during = () => rmSync(c.path);
    const r = await call('canvas_revise', { canvasId: c.canvasId });
    check(`${store}: canvas_revise says so when the canvas is deleted during step ${at + 1}`, r.isError === true && /no longer available/.test(r.text ?? ''), r.text ?? r.stoppedReason);
    check(`${store}: and does not bring the file back`, fileOf(c.canvasId, dir) === null);
  }
  {
    const c = await fresh();
    steps = [{ answer: rubric(5), during: () => rmSync(c.path) }];
    const r = await call('canvas_evaluate', { canvasId: c.canvasId, mode: 'llm' });
    check(`${store}: canvas_evaluate returns its result for a canvas deleted meanwhile`, r.llmCritique?.score === 68 && !r.isError);
    check(`${store}: and does not bring the file back`, fileOf(c.canvasId, dir) === null);
  }
  {
    const c = await fresh();
    const stylesheet = `@font-face { font-family: 'Probe'; font-weight: 400; src: url(${base}/p.woff2) format('woff2'); }`;
    steps = [{ answer: stylesheet, during: c.comment('font') }];
    const r = await call('set_fonts', { canvasId: c.canvasId, fonts: [{ family: 'Probe', url: `${base}/probe.css` }] });
    check(`${store}: set_fonts keeps a comment left while a stylesheet loads`, c.comments() === 'font', c.comments() || JSON.stringify(r).slice(0, 160));
    check(`${store}: set_fonts still registers the font`, c.read().fonts?.[0]?.family === 'Probe');
    const gone = await fresh();
    steps = [{ answer: stylesheet, during: () => rmSync(gone.path) }];
    const g = await call('set_fonts', { canvasId: gone.canvasId, fonts: [{ family: 'Probe', url: `${base}/probe.css` }] });
    check(`${store}: set_fonts says so when the canvas is deleted meanwhile`, g.isError === true && /deleted while the fonts were loading/.test(g.text ?? ''), g.text);
    check(`${store}: and does not bring the file back`, fileOf(gone.canvasId, dir) === null);
    // Probe is cached now, so resolving it by name needs no network.
    const d = await fresh();
    await call('set_fonts', { canvasId: d.canvasId, fonts: [{ family: 'probe', url: 'https://example.test/old.woff2' }, { family: 'Other', url: 'https://example.test/other.woff2' }] });
    await call('set_fonts', { canvasId: d.canvasId, families: ['Probe'] });
    check(`${store}: families merge, replacing the same family`, d.read().fonts.map((f: { family: string; url: string }) => `${f.family} ${f.url.split('/').at(-1)}`).join() === 'Other other.woff2,Probe p.woff2', JSON.stringify(d.read().fonts));
  }
  await client.close();
}

server.closeAllConnections();
server.close();
console.log(allPass ? '\nAll writes-after-wait checks passed.' : '\nSOME TESTS FAILED');
process.exit(allPass ? 0 : 1);
