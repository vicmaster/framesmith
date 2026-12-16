// Phase 35 slice B — generate_design_system follows the project's direction,
// driven through the real MCP handler: with neither seed nor fonts the chosen
// candidate's accent, faces, ground and ink are used (project and canvas
// scope); a pair under AA is kept out and said so; an explicit seed or fonts
// leaves the direction unused; with no seed and no direction the call is
// refused. System faces keep the run off the network.
//
// Usage: npx tsx test/e2e/test-design-system-from-direction.ts

import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const home = mkdtempSync(join(tmpdir(), 'framesmith-ds-direction-'));
const cwd = mkdtempSync(join(tmpdir(), 'framesmith-ds-direction-cwd-'));
const transport = new StdioClientTransport({
  command: resolve('node_modules/.bin/tsx'),
  args: [resolve('src/index.ts')],
  cwd,
  env: { ...process.env, FRAMESMITH_HOME: home, CANVAS_MCP_PROJECT_DIR: cwd, FRAMESMITH_VIEWER_URL: 'http://localhost:1' } as Record<string, string>,
  stderr: 'ignore',
});
const client = new Client({ name: 'test-ds-direction', version: '0' });
await client.connect(transport);

type Reply = { content: { type: string; text?: string }[]; isError?: boolean };
const call = async (name: string, args: Record<string, unknown>) =>
  (await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000 })) as Reply;
const json = (r: Reply) => JSON.parse(r.content[0]?.text ?? '{}');
const text = (r: Reply) => r.content[0]?.text ?? '';

const FACES = ['Georgia', 'Impact', 'Courier New', 'Trebuchet MS', 'Verdana', 'Tahoma', 'Times New Roman'];
const candidates = (ground: string, ink: string) => FACES.map((face, i) => ({
  name: `Direction ${i}`, world: `object ${i}`, thesis: `idea ${i}`, refuses: 'cream, serif, terracotta',
  palette: { strategy: 'one-colour', ground, ink, accent: '#1E3A9E' },
  type: { display: face, body: 'Verdana' }, signature: `sig ${i}`, firstScreen: `first ${i}`,
}));

try {
  const ws = json(await call('workspace_create', { name: 'Kiln' }));
  const wsId = ws.id ?? ws.workspace?.id;
  const projectId = (j => j.id ?? j.project?.id)(json(await call('project_create', { workspaceId: wsId, name: 'Site' })));
  const otherId = (j => j.id ?? j.project?.id)(json(await call('project_create', { workspaceId: wsId, name: 'App' })));

  const refused = await call('generate_design_system', { projectId: otherId, personality: 'technical' });
  check('no seed and no direction is refused', refused.isError === true && /seed is required/.test(text(refused)), text(refused).slice(0, 160));

  // seed 0000000000000009 picks candidate 2 of 7: Courier New.
  await call('design_direction', { projectId, candidates: candidates('#D2AE82', '#14204A'), seed: '0000000000000009' });
  const r = json(await call('generate_design_system', { projectId, personality: 'technical' }));
  check('with neither seed nor fonts, the result says fromDirection', r.fromDirection === true && r.direction?.chosen === 2 && r.direction?.seed === '0000000000000009', JSON.stringify(r.direction));
  check('the chosen candidate\'s accent is the seed', String(r.seed?.hex).toUpperCase() === '#1E3A9E', JSON.stringify(r.seed));
  check('its faces replace the personality\'s pair', r.fonts?.display === 'Courier New' && r.fonts?.body === 'Verdana' && r.typographyRoles?.display?.fontFamily === 'Courier New');
  check('a ground and ink at AA are applied', r.groundInk?.applied === true && r.groundInk.contrast >= 4.5, JSON.stringify(r.groundInk));
  const ds = json(await call('project_get_design_system', { projectId }));
  const colors = ds.colors ?? ds.designSystem?.colors ?? {};
  check('...and written as $bg-primary and $text-primary', colors['bg-primary'] === '#D2AE82' && colors['text-primary'] === '#14204A', JSON.stringify({ bg: colors['bg-primary'], text: colors['text-primary'] }));

  // A canvas in the project reads its project's direction.
  const c = json(await call('canvas_create', { name: 'Landing', projectId }));
  const onCanvas = json(await call('generate_design_system', { canvasId: c.canvasId ?? c.id, personality: 'soft', preserveInherited: false }));
  check('canvas scope uses the canvas\'s project direction', onCanvas.fromDirection === true && onCanvas.fonts?.display === 'Courier New');

  const explicit = json(await call('generate_design_system', { projectId, personality: 'technical', seed: '#0E7490' }));
  check('an explicit seed leaves the direction unused', explicit.fromDirection === undefined && explicit.fonts?.display === 'Space Grotesk');
  const ownFonts = json(await call('generate_design_system', { projectId, personality: 'technical', seed: '#0E7490', fonts: { display: 'Impact', body: 'Tahoma' } }));
  check('fonts alone replace the pair without a direction', ownFonts.fromDirection === undefined && ownFonts.fonts?.display === 'Impact' && ownFonts.typographyRoles?.body?.fontFamily === 'Tahoma');

  // At canvas scope an inherited $bg-primary wins by default: the result must
  // say the direction's pair did not reach the canvas.
  await call('generate_design_system', { projectId, personality: 'technical', seed: '#0E7490' });
  const c2 = json(await call('canvas_create', { name: 'Pricing', projectId }));
  const inherited = json(await call('generate_design_system', { canvasId: c2.canvasId ?? c2.id, personality: 'technical' }));
  check('an inherited ground kept at canvas scope reports applied: false', inherited.fromDirection === true && inherited.groundInk?.applied === false && /preserveInherited/.test(inherited.groundInk?.note ?? ''), JSON.stringify(inherited.groundInk));
  const whole = json(await call('generate_design_system', { canvasId: c2.canvasId ?? c2.id, personality: 'technical', preserveInherited: false }));
  check('...and with preserveInherited: false it lands', whole.groundInk?.applied === true, JSON.stringify(whole.groundInk));

  // A dark ground: the result reports the colors that were written.
  await call('design_direction', { projectId, candidates: candidates('#22292C', '#EFF2EC'), seed: '0000000000000009' });
  const onDark = json(await call('generate_design_system', { projectId, personality: 'technical' }));
  const darkDs = json(await call('project_get_design_system', { projectId }));
  const written = darkDs.colors ?? darkDs.designSystem?.colors ?? {};
  check('semantics reports the direction\'s ground and ink', onDark.semantics?.['bg-primary'] === '#22292C' && onDark.semantics?.['text-primary'] === '#EFF2EC', JSON.stringify(onDark.semantics));
  check('...and every color it reports is the one written', Object.entries({ ...onDark.semantics, ...onDark.controls }).every(([name, hex]) => written[name] === hex));
  check('the cards are dark, not white', written['bg-surface'] !== '#FFFFFF' && Number.parseInt(written['bg-surface'].slice(1, 3), 16) < 0x60, written['bg-surface']);
  // A canvas that keeps another page's colors is not handed this dark palette's.
  await call('generate_design_system', { projectId, personality: 'technical', seed: '#0E7490' });
  const c3 = json(await call('canvas_create', { name: 'About', projectId }));
  const keptLight = json(await call('generate_design_system', { canvasId: c3.canvasId ?? c3.id, personality: 'technical' }));
  check('a canvas that keeps its light page gets a light system', keptLight.groundInk?.applied === false && keptLight.semantics?.['bg-surface'] === '#FFFFFF', JSON.stringify(keptLight.semantics));

  // A ground and ink that don't read are refused at the roll. A record an older
  // version rolled can still hold them: they are kept out, and the result says why.
  const refused = await call('design_direction', { projectId, candidates: candidates('#D2AE82', '#C9A273'), seed: '0000000000000009' });
  check('a pair under AA is refused at the roll', JSON.stringify(refused).includes('text needs 4.5:1'));
  const file = join(home, 'directions.json');
  writeFileSync(file, readFileSync(file, 'utf-8').replaceAll('#22292C', '#D2AE82').replaceAll('#EFF2EC', '#C9A273'));
  const weak = json(await call('generate_design_system', { projectId, personality: 'technical' }));
  check('a pair under AA is not applied, with a note', weak.groundInk?.applied === false && /4\.5:1/.test(weak.groundInk?.note ?? ''), JSON.stringify(weak.groundInk));
} finally {
  await client.close();
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
