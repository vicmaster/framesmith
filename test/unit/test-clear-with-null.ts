// Setting a property to null clears it: the design system's or the node type's
// own value applies again, as if it had never been set. null used to be stored,
// so it counted as set and blocked that value. On a component instance it means
// "without the component's value". Canvases saved with nulls render right too.
//
// Usage: npx tsx test/unit/test-clear-with-null.ts

import '../env.js';
import { createCanvas, findNode, replaceMatchingProperties } from '../../src/scene-graph.js';
import { parseAndExecute } from '../../src/operations.js';
import { expandTree } from '../../src/expand.js';
import { renderToHtml } from '../../src/renderer.js';
import type { Canvas, SceneNode } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const TOKENS = {
  colors: { accent: '#FF5B22', 'bg-surface': '#2E3639', 'text-primary': '#EFF2EC', border: '#50585C' },
  typography: { display: { fontSize: 64, fontWeight: 600, lineHeight: 1.1, letterSpacing: -1 } },
};

function canvasWith(ops: string): { canvas: Canvas; run: (ops: string) => void; ids: Record<string, string> } {
  const canvas = createCanvas('null');
  canvas.variables = structuredClone(TOKENS);
  const ids: Record<string, string> = {};
  const run = (script: string) => {
    for (const r of parseAndExecute(canvas.root, script, canvas)) {
      if (!r.ok) throw new Error(r.error);
      if (r.binding) ids[r.binding] = r.nodeId!;
    }
  };
  run(ops);
  return { canvas, run, ids };
}
const stored = ({ canvas }: { canvas: Canvas }, id: string) => findNode(canvas.root, id)!.node;
const drawn = ({ canvas }: { canvas: Canvas }, id: string) => findNode(expandTree(canvas.root, canvas, canvas.variables).root, id)!.node;
const html = ({ canvas }: { canvas: Canvas }) => renderToHtml(expandTree(canvas.root, canvas, canvas.variables).root, 1440, 900, canvas);

{
  const c = canvasWith('t=I("document", { type: "text", content: "Title", fontSize: "$display", letterSpacing: 4, lineHeight: 2 })');
  const { t } = c.ids;
  check('control: a set property wins over the role', drawn(c, t).letterSpacing === 4);
  c.run(`U("${t}", { letterSpacing: null, lineHeight: null })`);
  check('U: a cleared property takes the role\'s value', drawn(c, t).letterSpacing === -1 && drawn(c, t).lineHeight === 1.1, JSON.stringify([drawn(c, t).letterSpacing, drawn(c, t).lineHeight]));
  check('...and is gone from the saved node', !('letterSpacing' in stored(c, t)) && stored(c, t).content === 'Title');
}
{
  const c = canvasWith('s=I("document", { type: "select", value: "Admin", fill: "#FF0000", stroke: "#00FF00" })');
  c.run(`U("${c.ids.s}", { fill: null, stroke: null })`);
  check('a cleared control colour takes its default', drawn(c, c.ids.s).fill === '#2E3639' && !!drawn(c, c.ids.s).stroke && drawn(c, c.ids.s).stroke !== '#00FF00', JSON.stringify([drawn(c, c.ids.s).fill, drawn(c, c.ids.s).stroke]));
}
{
  const c = canvasWith(`a=I("document", { type: "text", content: "A", fontSize: "$display", letterSpacing: null })
b=I("document", { type: "text", content: "B", fontSize: "$display", letterSpacing: 4 })
d=C(b, "document", { letterSpacing: null })
e=I("document", { type: "text", content: "E", letterSpacing: 4 })
f=R(e, { type: "text", content: "F", fontSize: "$display", letterSpacing: null })`);
  for (const [op, id] of [['I', c.ids.a], ['C', c.ids.d], ['R', c.ids.f]]) {
    check(`${op}: null is the same as leaving it out`, drawn(c, id).letterSpacing === -1 && !('letterSpacing' in stored(c, id)), String(drawn(c, id).letterSpacing));
  }
  check('C leaves its source alone', stored(c, c.ids.b).letterSpacing === 4);
  replaceMatchingProperties(c.canvas.root, { letterSpacing: 4 }, { letterSpacing: null } as unknown as Partial<SceneNode>);
  check('replace_matching_properties clears too', drawn(c, c.ids.b).letterSpacing === -1 && !('letterSpacing' in stored(c, c.ids.b)));
}
{
  const child = '{ type: "text", name: "in", content: "x", fontSize: "$display", letterSpacing: null }';
  const c = canvasWith(`a=I("document", { type: "frame", children: [${child}] })\nb=I("document", { type: "frame" })`);
  c.run(`U("${c.ids.b}", { children: [${child}] })`);
  check('inline children are cleared too', [c.ids.a, c.ids.b].every((id) => !('letterSpacing' in stored(c, id).children![0])));
}
{
  // Nested values keep their own meaning of null.
  const c = canvasWith('n=I("document", { type: "chart", kind: "bar", series: [{ data: [1, 2], highlight: null }], gap: null })');
  check('a null inside a value is kept', (stored(c, c.ids.n).series![0] as { highlight?: unknown }).highlight === null && !('gap' in stored(c, c.ids.n)));
}
{
  const c = canvasWith(`card=I("document", { type: "component", name: "Card", fill: "#111111", cornerRadius: 8 })
title=I(card, { type: "text", name: "title", content: "T", fontSize: "$display", letterSpacing: 4 })
i=I("document", { type: "instance", componentId: card, cornerRadius: null, overrides: { title: { letterSpacing: null } } })
plain=I("document", { type: "instance", componentId: card })`);
  const inst = drawn(c, c.ids.i);
  const title = inst.children![0];
  check('an instance drops what its component sets', inst.cornerRadius === undefined && inst.fill === '#111111', JSON.stringify([inst.cornerRadius, inst.fill]));
  check('...and an override clears a child\'s property back to the role', title.letterSpacing === -1, String(title.letterSpacing));
  check('another instance keeps the component\'s values', drawn(c, c.ids.plain).cornerRadius === 8 && drawn(c, c.ids.plain).children![0].letterSpacing === 4);
}
{
  // Saved by an older framesmith.
  const c = canvasWith('t=I("document", { type: "text", content: "Old", fontSize: "$display" })\nf=I("document", { type: "frame", width: 200, fill: "#111111" })');
  Object.assign(stored(c, c.ids.t), { letterSpacing: null, maxWidth: null });
  Object.assign(stored(c, c.ids.f), { height: null, minHeight: null, stroke: null, shadow: null, gridColumns: null, borderLeft: null });
  check('a saved null no longer blocks the role', drawn(c, c.ids.t).letterSpacing === -1, String(drawn(c, c.ids.t).letterSpacing));
  check('...and never reaches the page', !/null/.test(html(c)), html(c).match(/[^;"]*null[^;"]*/)?.[0]);
  check('reading does not change the saved node', stored(c, c.ids.t).letterSpacing === null);
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
