// Differences between screen sizes: a node's `at` holds the properties that
// change on a tablet (below 1024px) or a phone (below 768px, on top of the
// tablet's), and `hidden` leaves a node out.
//
// Usage: npx tsx test/unit/test-sizes.ts

import '../env.js';
import { createCanvas } from '../../src/scene-graph.js';
import { evaluateCanvas } from '../../src/evaluate.js';
import { parseAndExecute } from '../../src/operations.js';
import { renderToHtml } from '../../src/renderer.js';
import { resolveVariables } from '../../src/variables.js';
import { collectReferencedFamilies } from '../../src/fonts.js';
import { computeStructuralDrift } from '../../src/drift.js';
import { treeAt } from '../../src/sizes.js';
import type { Canvas, DesignVariables, SceneNode } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const TOKENS: DesignVariables = {
  colors: { accent: '#2563EB', ink: '#111111', paper: '#FFFFFF' },
  spacing: { md: 16 },
  typography: { display: { fontSize: 80, fontWeight: 700, lineHeight: 1 }, heading: { fontSize: 32, fontWeight: 600, lineHeight: 1.2 } },
};
const canvasOf = (ops: string, variables = TOKENS): Canvas => {
  const canvas = createCanvas('Sizes');
  canvas.variables = variables;
  const results = parseAndExecute(canvas.root, ops, canvas);
  if (results.some((r) => !r.ok)) throw new Error(JSON.stringify(results));
  return canvas;
};
const html = (canvas: Canvas, width: number) => renderToHtml(resolveVariables(canvas.root, canvas.variables), width, 900, canvas);
/** The opening tag of the node drawn with this name's id. */
const tag = (canvas: Canvas, width: number, at = 0) => html(canvas, width).match(new RegExp(`<[a-z]+ data-node-id="${canvas.root.children![at].id}"[^>]*>`))?.[0] ?? '';

// ── which size applies ──────────────────────────────────────────────────────
{
  const c = canvasOf('I("document", { type: "frame", width: 400, height: 10, opacity: 0.9, at: { tablet: { width: 300, opacity: 0.8 }, mobile: { width: "100%" } } })');
  check('the artboard draws the node as it is', tag(c, 1440).includes('width: 400px') && tag(c, 1024).includes('width: 400px'), tag(c, 1024));
  check('a tablet is anything below 1024', tag(c, 1023).includes('width: 300px') && tag(c, 768).includes('width: 300px'));
  check('a phone is anything below 768, on top of the tablet', tag(c, 767).includes('width: 100%') && tag(c, 390).includes('opacity: 0.8'), tag(c, 390));
  const plain = canvasOf('I("document", { type: "frame", width: 400, padding: 40 })');
  const resolved = resolveVariables(plain.root, TOKENS);
  check('a design without it is left alone', treeAt(resolved, 390) === resolved);
}

// ── hidden ──────────────────────────────────────────────────────────────────
{
  const c = canvasOf(`
I("document", { type: "frame", name: "wide only", height: 10, at: { mobile: { hidden: true } } })
I("document", { type: "button", label: "Menu", hidden: true, at: { mobile: { hidden: false } } })
I("document", { type: "text", content: "Never shown", hidden: true })`);
  check('hidden on a phone, there everywhere else', tag(c, 1440, 0) !== '' && tag(c, 390, 0) === '');
  check('and the other way round', tag(c, 1440, 1) === '' && tag(c, 390, 1) !== '');
  check('hidden everywhere', !html(c, 1440).includes('Never shown') && !html(c, 390).includes('Never shown'));
}

// ── values ──────────────────────────────────────────────────────────────────
{
  const c = canvasOf(`
I("document", { type: "button", label: "Copy the command", at: { mobile: { width: "100%", label: "Copy" } } })
I("document", { type: "text", content: "Title", fontSize: "$display", at: { mobile: { fontSize: "$heading", color: "$accent" } } })
I("document", { type: "frame", padding: [64, 48], height: 10, at: { mobile: { padding: [40, "$md"] } } })
I("document", { type: "frame", maxWidth: 600, height: 10, at: { mobile: { maxWidth: null } } })
I("document", { type: "text", content: "Bold", fontSize: "$display", fontWeight: 900, at: { mobile: { fontSize: "$heading" } } })
I("document", { type: "button", label: "Go", at: { mobile: { variant: "ghost" } } })`);
  check('the copy button fills the width on a phone, with its own label', /width: 100%/.test(tag(c, 390, 0)) && html(c, 390).includes('>Copy<') && html(c, 1440).includes('>Copy the command<'), tag(c, 390, 0));
  check('a token resolves, a type role whole', tag(c, 390, 1).includes('font-size: 32px') && tag(c, 390, 1).includes('font-weight: 600') && tag(c, 390, 1).includes('color: #2563EB'), tag(c, 390, 1));
  check('a size and a padding given for a phone are drawn as given', tag(c, 390, 2).includes('padding: 40px 16px'), tag(c, 390, 2));
  check('null drops a property there', tag(c, 1440, 3).includes('max-width: 600px') && !tag(c, 390, 3).includes('600px'));
  check('a weight set on the node beats the role\'s, as it does elsewhere', tag(c, 390, 4).includes('font-weight: 900'));
  check('a button of another variant takes that variant\'s colours', tag(c, 1440, 5).includes('#2563EB') && !/background-color: #2563EB/.test(tag(c, 390, 5)), tag(c, 390, 5));
}

{
  const c = canvasOf(`
I("document", { type: "button", label: "x", variant: "secondary", at: { mobile: { variant: "primary" } } })
I("document", { type: "button", label: "x", variant: "primary" })
I("document", { type: "button", label: "x", disabled: true, at: { mobile: { disabled: false } } })
I("document", { type: "button", label: "x" })
I("document", { type: "frame", height: 1, hidden: false, at: { tablet: { width: 5 } } })`);
  const style = (i: number) => tag(c, 390, i).replace(/data-node-id="[^"]*"/, '');
  check('nothing of the old variant is left over', style(0) === style(1), style(0));
  check('nor of a state it no longer has', style(2) === style(3), style(2));
  check('a phone takes what only the tablet says', tag(c, 390, 4).includes('width: 5px'));
}

{
  const roles: DesignVariables = { typography: { display: { fontSize: 100, fontFamily: 'Spectral', fontWeight: 500, lineHeight: 1, letterSpacing: -4 }, heading: { fontSize: 30, fontFamily: 'Karla' } } };
  const c = canvasOf(`
I("document", { type: "text", content: "Title", fontSize: "$display", at: { tablet: { fontSize: 60 }, mobile: { fontSize: 50, color: "#111111" } } })
I("document", { type: "text", content: "Own face", fontSize: "$display", fontFamily: "Inter", at: { mobile: { fontSize: 50, letterSpacing: 0 } } })
I("document", { type: "text", content: "Other role", fontSize: "$display", at: { mobile: { fontSize: "$heading" } } })
I("document", { type: "text", content: "Switched", fontSize: "$display", at: { tablet: { fontSize: "$heading" }, mobile: { fontSize: 24 } } })
I("document", { type: "text", content: "Loose", fontSize: "$loose", at: { mobile: { fontSize: 50 } } })`, { typography: { ...roles.typography, loose: { fontSize: 0, letterSpacing: -4 } } });
  const phone = tag(c, 390, 0);
  check('a size of its own keeps the rest of the role', phone.includes('font-size: 50px') && phone.includes('Spectral') && phone.includes('font-weight: 500') && phone.includes('line-height: 1'), phone);
  check('with the tracking in proportion', phone.includes('letter-spacing: -2px') && tag(c, 800, 0).includes('letter-spacing: -2.4px'), tag(c, 800, 0));
  check('what the node or the size sets wins', tag(c, 390, 1).includes('Inter') && tag(c, 390, 1).includes('letter-spacing: 0px'), tag(c, 390, 1));
  check('twin: another role brings its own', tag(c, 390, 2).includes('Karla') && !tag(c, 390, 2).includes('letter-spacing'), tag(c, 390, 2));
  check('a phone keeps the role the tablet switched to', tag(c, 390, 3).includes('24px') && tag(c, 390, 3).includes('Karla') && !tag(c, 390, 3).includes('letter-spacing'), tag(c, 390, 3));
  check('a role without a usable size leaves its tracking alone', tag(c, 390, 4).includes('letter-spacing: -4px'), tag(c, 390, 4));
}

// ── components ──────────────────────────────────────────────────────────────
{
  const c = canvasOf('I("document", { type: "frame", height: 1 })');
  c.components.card = { id: 'card', type: 'component', name: 'card', children: [{ id: 'cta', type: 'button', name: 'cta', label: 'Buy', at: { mobile: { width: '100%' } } } as SceneNode] };
  c.root.children = [
    { id: 'one', type: 'instance', componentId: 'card', at: { mobile: { hidden: true } } } as SceneNode,
    { id: 'two', type: 'instance', componentId: 'card', overrides: { cta: { at: { mobile: { label: 'Buy now' } } } } } as SceneNode,
  ];
  const phone = html(c, 390);
  check('an instance, a component\'s child and an override each take one', !phone.includes('"one/cta"') && phone.includes('"two/cta"') && phone.includes('Buy now') && html(c, 1440).includes('"one/cta"'));
}

// ── what the checks see ─────────────────────────────────────────────────────
{
  const faint = canvasOf('I("document", { type: "frame", name: "box", fill: "$paper", padding: 16, children: [{ type: "text", name: "faint", content: "Hard to read", color: "#EEEEEE", hidden: true, at: { mobile: { hidden: false } } }] })');
  const contrast = (c: Canvas) => evaluateCanvas(c, { mode: 'fast', categories: ['color'] }).then((r) => r.issues.filter((i) => /contrast/i.test(i.message)).length);
  check('canvas_evaluate judges what the artboard shows', await contrast(faint) === 0);
  faint.root.width = 390;
  check('...so on a phone artboard it judges the phone', await contrast(faint) > 0);

  const typo = canvasOf('I("document", { type: "frame", height: 1, fill: "$paper", at: { mobile: { fill: "$papr", padding: ["$md", "$mdd"] } } })');
  const issues = (await evaluateCanvas(typo, { mode: 'fast', categories: ['structure'] })).issues.filter((i) => i.rule === 'unknown-token');
  check('a misspelt token is found in there too, with its place', issues.length === 2 && issues.some((i) => i.message.includes('at.mobile.fill')) && issues.some((i) => i.message.includes('at.mobile.padding[1]')) && issues.every((i) => !i.fix), JSON.stringify(issues.map((i) => i.message)));
}

{
  const c = canvasOf(`
I("document", { type: "icon", name: "arrow", icon: "chevron-right", at: { mobile: { icon: "chevron-dwn" } } })
I("document", { type: "text", content: "On the page" })
I("document", { type: "text", content: "Phone only", hidden: true, fontFamily: "Inter", at: { mobile: { hidden: false, fontFamily: "Lora" } } })`);
  const icons = (await evaluateCanvas(c, { mode: 'fast', categories: ['structure'] })).issues.filter((i) => /Unknown icon/.test(i.message));
  check('an icon that is wrong on a phone only is found', icons.length === 1 && /at\.mobile\.icon/.test(icons[0].message) && !icons[0].fix, JSON.stringify(icons));
  check('fonts used at a smaller size are loaded too', collectReferencedFamilies(resolveVariables(c.root, TOKENS)).includes('Lora'));
  const page = treeAt(c.root, 1440);
  check('the drift check compares the size it opens the page at', computeStructuralDrift(page, page).counts.canvas.texts === 1 && computeStructuralDrift(treeAt(c.root, 390), page).findings.some((f) => JSON.stringify(f).includes('Phone only')));
}

{
  const c = canvasOf('I("document", { type: "frame", name: "box", fill: "#FF0000", height: 10, at: { mobile: { fill: "#2563EB" } } })');
  c.root.width = 390;
  const [issue] = (await evaluateCanvas(c, { mode: 'fast', categories: ['consistency'] })).issues.filter((i) => /2563EB/i.test(i.message));
  check('a finding about a value in at carries no fix for the wider design', !!issue && !issue.fix && /at\.mobile/.test(issue.suggestion ?? ''), JSON.stringify(issue));
  c.root.children![0] = { ...c.root.children![0], fill: '#2563EB', at: { mobile: { height: 20 } } };
  const [own] = (await evaluateCanvas(c, { mode: 'fast', categories: ['consistency'] })).issues.filter((i) => /2563EB/i.test(i.message));
  check('twin: one about the node\'s own value keeps it', !!own?.fix, JSON.stringify(own));
}

// ── mistakes ────────────────────────────────────────────────────────────────
{
  const c = createCanvas('Mistakes');
  const warn = (ops: string) => parseAndExecute(c.root, ops, c)[0];
  check('an unknown size says which there are', /phone/.test(warn('I("document", { type: "frame", at: { phone: { width: 1 } } })').warning ?? '') && /mobile/.test(warn('I("document", { type: "frame", at: { phone: { width: 1 } } })').warning ?? ''));
  check('children cannot differ, and it says what to do', /hidden/.test(warn('I("document", { type: "frame", at: { mobile: { children: [] } } })').warning ?? ''));
  check('so is a hidden in quotes, which hides nothing', /without quotes/.test(warn('I("document", { type: "text", content: "x", hidden: "true" })').warning ?? '') && treeAt({ id: 'r', type: 'document', children: [{ id: 'a', type: 'text', hidden: 'true' as unknown as boolean }] }, 390).children!.length === 1);
  check('and changes that are not properties', ['"x"', '[1]'].every((v) => /at\.mobile/.test(warn(`I("document", { type: "frame", at: { mobile: ${v} } })`).warning ?? '')));
  for (const at of ['x', [1], 5, { mobile: 'x' }, { tablet: [{ fill: '#000000' }] }, { mobile: null }]) renderToHtml(resolveVariables({ id: 'r', type: 'document', children: [{ id: 'a', type: 'frame', at }] } as unknown as SceneNode, TOKENS), 390, 800);
  check('in an inline child too', /phone/.test(warn('I("document", { type: "frame", children: [{ type: "frame", at: { phone: {} } }] })').warning ?? ''));
  check('twin: a right one has no warning', warn('I("document", { type: "frame", at: { tablet: { gap: 8 }, mobile: { hidden: true } } })').warning === undefined);
}

console.log(allPass ? '\nALL CHECKS PASSED' : '\nSOME CHECKS FAILED');
process.exit(allPass ? 0 : 1);
