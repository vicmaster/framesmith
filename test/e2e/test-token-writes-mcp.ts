// The three token setters through the real server: they take the same tokens,
// keep what a write leaves out, and remove what it sets to null. The workspace
// and project tools used to drop letterSpacing, elevation, motion, state and
// dark without saying so.
//
// Usage: npx tsx test/e2e/test-token-writes-mcp.ts

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const home = mkdtempSync(join(tmpdir(), 'framesmith-token-writes-'));
const cwd = mkdtempSync(join(tmpdir(), 'framesmith-token-writes-cwd-'));
const client = new Client({ name: 'test-token-writes-mcp', version: '0' });
await client.connect(new StdioClientTransport({
  command: resolve('node_modules/.bin/tsx'),
  args: [resolve('src/index.ts')],
  cwd,
  env: { ...process.env, FRAMESMITH_HOME: home, CANVAS_MCP_PROJECT_DIR: cwd, FRAMESMITH_VIEWER_URL: 'http://localhost:1' } as Record<string, string>,
  stderr: 'ignore',
}));

async function tool(name: string, args: Record<string, unknown>) {
  const r = await client.callTool({ name, arguments: args }) as { content: { text: string }[]; isError?: boolean };
  const texts = r.content.map((c) => c.text);
  let json: Record<string, any> = {};
  try { json = JSON.parse(texts[0]); } catch { /* an error message */ }
  return { json, text: texts.join('\n'), isError: !!r.isError };
}

const listed = (await tool('canvas_create', { name: 'Home' })).json;
const workspace = (await tool('workspace_create', { name: 'Acme' })).json;
const project = (await tool('project_create', { workspaceId: workspace.workspaceId ?? workspace.id, name: 'Site' })).json;
const layers = [
  { tool: 'workspace_set_design_system', id: { workspaceId: workspace.workspaceId ?? workspace.id } },
  { tool: 'project_set_design_system', id: { projectId: project.projectId ?? project.id } },
  { tool: 'set_variables', id: { canvasId: listed.canvasId } },
];
const everything = {
  colors: { accent: '#2563EB' },
  spacing: { md: 16 },
  radius: { md: 8 },
  typography: { display: { fontSize: 'clamp(2rem, 5vw, 4rem)', fontWeight: 600, fontFamily: 'sans', lineHeight: 1.1, letterSpacing: -1 } },
  elevation: { raised: [{ x: 0, y: 1, blur: 2, color: '#000000' }] },
  motion: { fast: { duration: 150, easing: 'ease' } },
  state: { hover: 0.08 },
  dark: { colors: { accent: '#93C5FD' } },
};

for (const layer of layers) {
  const set = async (variables: object) => tool(layer.tool, { ...layer.id, variables });

  const all = await set(everything);
  check(`${layer.tool} stores every kind of token`, Object.entries(everything).every(([k, v]) => JSON.stringify(all.json[k]) === JSON.stringify(v)), JSON.stringify(all.json));

  const sized = await set({ typography: { display: { fontSize: 72 } } });
  check('...a size alone keeps the role', sized.json.typography?.display?.letterSpacing === -1 && sized.json.typography.display.fontFamily === 'sans' && sized.json.typography.display.fontSize === 72);

  const refused = await set({ typography: { quote: { letterSpacing: 1 } } });
  check('...a new role without a size is an error', refused.isError && /quote/.test(refused.text), refused.text);

  const cleared = await set({ dark: null, typography: { display: { letterSpacing: null } } });
  check('...null removes the dark theme and the tracking', !cleared.isError && !('dark' in cleared.json) && !('letterSpacing' in cleared.json.typography.display), cleared.text.slice(0, 200));
}

{
  await tool('workspace_set_design_system', { ...layers[0].id, variables: { dark: { colors: { accent: '#93C5FD' } } } });
  const r = await tool('project_set_design_system', { ...layers[1].id, variables: { dark: null } });
  check('removing what the workspace defines says it is still inherited', /Still inherited: dark\b/.test(r.text), r.text.slice(-200));
}

await client.close();
if (!allPass) {
  console.log('\nSOME CHECKS FAILED');
  process.exit(1);
}
console.log('\nALL CHECKS PASSED');
