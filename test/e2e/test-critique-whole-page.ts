// The vision critique must see the whole page. It used to get only the
// artboard, so a long page was scored on its first screen and nothing said so.
// Driven through the real tools; the model is a local server that keeps what it
// was sent.
//
// Usage: npx tsx test/e2e/test-critique-whole-page.ts

import { mkdtempSync } from 'node:fs';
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

type Block = { type: string; text?: string; source?: { data: string } };
const requests: { sizes: [width: number, height: number][]; text: string }[] = [];
const sizeOf = (png: string): [number, number] => { const b = Buffer.from(png, 'base64'); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const axes = (names: string[], score: number) => Object.fromEntries(names.map((n) => [n, { score, rationale: 'r' }]));
const CRITIQUE = ['hierarchy', 'execution', 'specificity', 'restraint', 'variety'];
const FLOW = ['navigation-consistency', 'terminology-consistency', 'state-visibility', 'hierarchy-consistency'];
const answers: string[] = [];
const server = createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; }).on('end', () => {
    const content = (JSON.parse(body) as { messages: { content: Block[] }[] }).messages[0].content;
    requests.push({ sizes: content.filter((b) => b.type === 'image').map((b) => sizeOf(b.source!.data)), text: content.filter((b) => b.type === 'text').map((b) => b.text).join('\n') });
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ content: [{ type: 'text', text: answers.shift() ?? JSON.stringify({ rubric: axes([...CRITIQUE, ...FLOW], 4), summary: 's', suggestions: [] }) }] }));
  });
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));

const cwd = mkdtempSync(join(tmpdir(), 'framesmith-whole-cwd-'));
const env: Record<string, string> = {
  ...process.env as Record<string, string>,
  FRAMESMITH_HOME: mkdtempSync(join(tmpdir(), 'framesmith-whole-')), CANVAS_MCP_PROJECT_DIR: cwd, FRAMESMITH_VIEWER_URL: 'http://127.0.0.1:9',
  FRAMESMITH_LLM_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
};
delete env.ANTHROPIC_AUTH_TOKEN;
const client = new Client({ name: 'test-critique-whole-page', version: '0' });
await client.connect(new StdioClientTransport({ command: resolve('node_modules/.bin/tsx'), args: [resolve('src/index.ts')], cwd, env, stderr: 'ignore' }));
const call = async (name: string, args: Record<string, unknown>) => {
  const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000 }) as { content: { text?: string }[] };
  return JSON.parse(r.content[0]?.text ?? '{}');
};

/** A page of `sections` 700px sections on an artboard of the given size. */
async function page(name: string, sections: number, size: { width?: number; height?: number } = {}): Promise<string> {
  const { canvasId, id } = await call('canvas_create', { name, projectId, ...size });
  const ops = Array.from({ length: sections }, (_, i) => `s${i}=I("document", { type: "frame", width: "100%", height: 700, fill: "#${i % 2 ? 'FFFFFF' : 'E5E7EB'}", padding: 48 })\nI(s${i}, { type: "text", content: "Section ${i + 1}", fontSize: 32 })`);
  await call('batch_design', { canvasId: canvasId ?? id, operations: ops.join('\n') });
  return canvasId ?? id;
}
const total = (sizes: [number, number][]) => sizes.reduce((sum, [, height]) => sum + height, 0);

let projectId: string | undefined;
try {
  const ws = await call('workspace_create', { name: 'W' });
  const project = await call('project_create', { workspaceId: ws.id ?? ws.workspace?.id, name: 'P' });
  projectId = project.id ?? project.project?.id;

  const long = await page('Long', 10, { width: 1440, height: 900 });
  const judged = await call('canvas_evaluate', { canvasId: long, mode: 'llm' });
  const sent = requests.at(-1)!;
  check('a long page is sent whole', total(sent.sizes) === 7000, JSON.stringify(sent.sizes));
  check('...in pictures small enough to read', sent.sizes.length > 1 && sent.sizes.every(([w, h]) => w === 1440 && h <= 1400), JSON.stringify(sent.sizes));
  check('...and the model is told they are one page, and where the first screen ends', /one page/i.test(sent.text) && sent.text.includes('900'), sent.text.slice(0, 300));
  check('the result says what was judged', JSON.stringify(judged.llmCritique?.saw) === JSON.stringify({ width: 1440, height: 7000, pictures: sent.sizes.length }), JSON.stringify(judged.llmCritique?.saw));

  const tall = await page('Tall artboard', 10, { width: 1440, height: 7000 });
  await call('canvas_evaluate', { canvasId: tall, mode: 'llm' });
  check('an artboard as tall as its page is cut up too', total(requests.at(-1)!.sizes) === 7000 && requests.at(-1)!.sizes.length > 1, JSON.stringify(requests.at(-1)!.sizes));

  const short = await page('Short', 1, { width: 1440, height: 900 });
  const one = await call('canvas_evaluate', { canvasId: short, mode: 'llm' });
  check('a page that fits its artboard is one picture of it', JSON.stringify(requests.at(-1)!.sizes) === '[[1440,900]]', JSON.stringify(requests.at(-1)!.sizes));
  check('...with nothing said about parts', !/one page/i.test(requests.at(-1)!.text) && one.llmCritique?.saw?.pictures === 1);

  // canvas_revise: the first verdict fails, so it judges, revises, judges again.
  requests.length = 0;
  answers.push(JSON.stringify({ rubric: axes(CRITIQUE, 2), summary: 's', suggestions: [] }), 'U("document", { gap: 8 })');
  await call('canvas_revise', { canvasId: long });
  check('canvas_revise shows every call the whole page', requests.length === 3 && requests.every((r) => total(r.sizes) >= 7000), JSON.stringify(requests.map((r) => total(r.sizes))));

  // The flow critique compares screens, so each stays one picture; it must say
  // which ones it did not see to the end.
  const flow = await call('project_evaluate', { projectId, canvasIds: [long, short], mode: 'llm' });
  check('a flow gets one picture per screen', JSON.stringify(requests.at(-1)!.sizes) === '[[1440,900],[1440,900]]', JSON.stringify(requests.at(-1)!.sizes));
  check('...and names the screens judged by their first one', JSON.stringify(flow.flowFirstScreenOnly) === '["Long"]', JSON.stringify(flow.flowFirstScreenOnly));
} finally {
  await client.close();
  server.close();
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
