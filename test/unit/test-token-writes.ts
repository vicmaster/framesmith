// Writing tokens with workspace_ / project_set_design_system and
// set_variables: a type role keeps the fields the write doesn't name, and null
// removes what it names.
//
// Usage: npx tsx test/unit/test-token-writes.ts

import '../env.js';
import { createCanvas } from '../../src/scene-graph.js';
import { createProject, createWorkspace, ensureDefaultWorkspaceAndProject, getCanvasTokens, getProjectDesignSystem, patchCanvasTokens, patchProjectDesignSystem, patchWorkspaceDesignSystem, setProjectDesignSystem } from '../../src/workspaces.js';
import { patchTokens, stillInherited } from '../../src/variables.js';
import type { DesignVariables } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const DISPLAY = { fontSize: 54, lineHeight: 1.2, letterSpacing: -0.5, fontFamily: 'Fraunces', fontWeight: 600 };
const SYSTEM: DesignVariables = {
  colors: { accent: '#2563EB', ink: '#111111' },
  spacing: { md: 16 },
  typography: { display: DISPLAY },
  dark: { colors: { accent: '#93C5FD' }, elevation: { raised: [{ x: 0, y: 1, blur: 2, color: '#000000' }] } },
  motion: { fast: { duration: 150, easing: 'ease' } },
  state: { hover: 0.08, focus: 0.1 },
};

// ── type roles ──────────────────────────────────────────────────────────────
{
  const before = JSON.stringify(SYSTEM);
  const sized = patchTokens(SYSTEM, { typography: { display: { fontSize: 72 } } });
  check('setting a size keeps the rest of the role', same(sized.typography?.display, { ...DISPLAY, fontSize: 72 }), JSON.stringify(sized.typography?.display));
  const tracked = patchTokens(SYSTEM, { typography: { display: { letterSpacing: -2 } } });
  check('a role can change without its size', same(tracked.typography?.display, { ...DISPLAY, letterSpacing: -2 }));
  const cleared = patchTokens(SYSTEM, { typography: { display: { letterSpacing: null } } });
  check('null removes one field of a role', !!cleared.typography?.display && !('letterSpacing' in cleared.typography.display) && cleared.typography.display.fontSize === 54);
  check('the layer passed in is never changed', JSON.stringify(SYSTEM) === before);

  let message = '';
  try { patchTokens(SYSTEM, { typography: { quote: { letterSpacing: 1 } } }); } catch (err) { message = (err as Error).message; }
  check('a new role without a size is refused by name', /quote/.test(message) && /fontSize/.test(message), message);
}

// ── null removes ────────────────────────────────────────────────────────────
{
  const noDark = patchTokens(SYSTEM, { dark: null });
  check('dark: null removes the dark theme', !('dark' in noDark) && same(noDark.colors, SYSTEM.colors));
  const oneDark = patchTokens(SYSTEM, { dark: { colors: { accent: null } } });
  check('a dark colour goes alone, and an empty group goes with it', !!oneDark.dark && !('colors' in oneDark.dark) && !!oneDark.dark.elevation?.raised);
  const oneColour = patchTokens(SYSTEM, { colors: { accent: null, ink: '#222222' } });
  check('one write can remove a token and set another', same(oneColour.colors, { ink: '#222222' }));
  const rest = patchTokens(SYSTEM, { spacing: { md: null }, motion: null, state: { hover: null }, typography: { display: null } });
  check('every category takes null', !rest.spacing && !rest.motion && same(rest.state, { focus: 0.1 }) && !rest.typography, JSON.stringify(rest));
  check('removing what is not there does nothing', same(patchTokens({}, { dark: null, colors: { nope: null } }), {}));
}

// ── the three layers ────────────────────────────────────────────────────────
{
  ensureDefaultWorkspaceAndProject();
  const ws = createWorkspace('Acme');
  const project = createProject(ws.id, 'Site')!;
  patchWorkspaceDesignSystem(ws.id, SYSTEM);

  patchProjectDesignSystem(project.id, { typography: { display: { fontSize: 72 } } });
  check('a role the project only inherits keeps its inherited fields', same(getProjectDesignSystem(project.id)?.typography?.display, { ...DISPLAY, fontSize: 72 }), JSON.stringify(getProjectDesignSystem(project.id)));

  const canvas = createCanvas('Home', project.id);
  patchCanvasTokens(canvas, { typography: { display: { letterSpacing: null } } });
  const display = getCanvasTokens(canvas).typography?.display;
  check('the same on a canvas, from the project', display?.fontSize === 72 && display.fontFamily === 'Fraunces' && display.letterSpacing === undefined, JSON.stringify(display));

  const kept = JSON.stringify(getProjectDesignSystem(project.id));
  let threw = false;
  try { patchProjectDesignSystem(project.id, { colors: { accent: '#FF0000' }, typography: { quote: { fontWeight: 700 } } }); } catch { threw = true; }
  check('a refused write changes nothing', threw && JSON.stringify(getProjectDesignSystem(project.id)) === kept);
  check('an unknown id is undefined', patchProjectDesignSystem('nope', {}) === undefined && patchWorkspaceDesignSystem('nope', {}) === undefined);

  // A generator writes whole roles: nothing of the old one may linger.
  setProjectDesignSystem(project.id, { typography: { display: { fontSize: 40 } } });
  check('twin: a generator or preset still replaces the whole role', same(getProjectDesignSystem(project.id)?.typography?.display, { fontSize: 40 }));
}

// ── removed here, still inherited ───────────────────────────────────────────
{
  const patch = { dark: null, colors: { accent: null, mine: null, ink: '#000000' }, typography: { display: null } };
  check('names what a layer above still supplies', same(stillInherited(patch, SYSTEM), ['dark', 'colors.accent', 'typography.display']), JSON.stringify(stillInherited(patch, SYSTEM)));
  check('a dark token is named too', same(stillInherited({ dark: { colors: { accent: null } } }, SYSTEM), ['dark.colors.accent']));
  check('nothing to say when nothing is inherited', stillInherited(patch, {}).length === 0);
}

if (!allPass) {
  console.log('\nSOME CHECKS FAILED');
  process.exit(1);
}
console.log('\nALL CHECKS PASSED');
