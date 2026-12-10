import '../env.js';
/**
 * Three bugs found in the 2026-12-10 landing-page experiment, each reproduced
 * on master before the fix:
 *   1. nodes nested through an inline `children` array got no id, so no tool
 *      could reach them (the agent hand-edited the canvas JSON);
 *   2. "\n" in text content was ignored, so a headline could not choose its
 *      line breaks;
 *   3. honest-content flagged a price the user supplied ("$29" from the
 *      brief) as fabricated data, with no way to say it was real; the
 *      canvas now lists supplied figures (canvas_set_facts).
 * Run with: npx tsx test/unit/test-experiment-fixes.ts
 */
import { createCanvas, findNode, setCanvasFacts } from '../../src/scene-graph.js';
import { parseAndExecute } from '../../src/operations.js';
import { renderToHtml } from '../../src/renderer.js';
import { evaluateCanvas } from '../../src/evaluate.js';
import type { SceneNode } from '../../src/types.js';

let passed = 0;
let failed = 0;
function assert(condition: boolean, label: string, detail?: string) {
  if (condition) { console.log(`  ✓ ${label}`); passed++; }
  else { console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`); failed++; }
}

function allIds(node: SceneNode, out: string[] = []): string[] {
  out.push(node.id);
  for (const child of node.children ?? []) allIds(child, out);
  return out;
}
const bindingId = (results: ReturnType<typeof parseAndExecute>, name: string) =>
  results.find((r) => r.binding === name)?.nodeId ?? '';

// --- 1. inline children get ids ---
{
  console.log('\n── inline children get ids ──');
  const canvas = createCanvas('ids');
  const results = parseAndExecute(canvas.root, `q=I("document", { type: "frame", name: "Q", layout: "vertical", children: [
    { type: "text", content: "Question" },
    { name: "Answer box", children: [ { type: "text", content: "Answer", id: "copied-id" } ] }
  ] })`);
  const q = findNode(canvas.root, bindingId(results, 'q'))!.node;
  const ids = allIds(q);
  assert(ids.every((id) => typeof id === 'string' && id.length > 0), 'every nested node has an id', JSON.stringify(ids));
  assert(new Set(allIds(canvas.root)).size === allIds(canvas.root).length, 'ids are unique in the tree');
  const box = q.children![1];
  assert(box.type === 'frame' && Array.isArray(box.children), 'a nested node with no type becomes a frame, like a top-level insert');
  const answer = box.children![0];
  assert(answer.id !== 'copied-id', 'an id written in an inserted subtree is replaced (it may be a copy of a live node)');

  parseAndExecute(canvas.root, `U("${answer.id}", { content: "Updated" })`);
  assert(findNode(canvas.root, answer.id)?.node.content === 'Updated', 'a nested node can be updated by its id');
  parseAndExecute(canvas.root, `D("${q.children![0].id}")`);
  assert(q.children!.length === 1, 'a nested node can be deleted by its id');

  // replace (R) and update-with-children (U) are the other two ways in
  const r = parseAndExecute(canvas.root, `n=R("${box.id}", { type: "frame", children: [ { type: "text", content: "New" } ] })`);
  const replaced = findNode(canvas.root, bindingId(r, 'n'))!.node;
  assert(!!replaced.children![0].id, 'R: a replacement subtree gets ids');
  const keep = replaced.children![0].id;
  parseAndExecute(canvas.root, `U("${replaced.id}", { children: [ { id: "${keep}", type: "text", content: "Kept" }, { type: "text", content: "Added" } ] })`);
  const kids = findNode(canvas.root, replaced.id)!.node.children!;
  assert(kids[0].id === keep, 'U with children keeps the ids of nodes it moves');
  assert(!!kids[1].id && kids[1].id !== keep, 'U with children gives a new node an id');
}

// --- 2. "\n" breaks lines ---
{
  console.log('\n── line breaks in text ──');
  const canvas = createCanvas('newlines');
  parseAndExecute(canvas.root, `I("document", { type: "text", content: "No more\\n“Is my bowl\\nout yet?”" })
I("document", { type: "text", content: "One line" })
I("document", { type: "text", content: "Cut\\nshort", textOverflow: "ellipsis" })`);
  const [multi, single, cut] = canvas.root.children!;
  const html = renderToHtml(canvas.root, 900, 600, canvas);
  const styleOf = (id: string) => html.match(new RegExp(`data-node-id="${id}"[^>]*style="([^"]*)"`))?.[1] ?? '';
  assert(styleOf(multi.id).includes('white-space: pre-line'), 'text with "\\n" renders with white-space: pre-line');
  assert(!styleOf(single.id).includes('white-space'), 'text without "\\n" renders as before');
  const cutStyle = styleOf(cut.id);
  assert(cutStyle.indexOf('white-space: nowrap') > cutStyle.indexOf('white-space: pre-line'), 'an ellipsis still wins (its nowrap comes later)');
}

// --- 3. a figure the user supplied is not fabricated data ---
{
  console.log('\n── honest-content and supplied facts ──');
  const evaluate = async (ops: string, facts?: string[] | null) => {
    const canvas = createCanvas('prices');
    parseAndExecute(canvas.root, ops);
    if (facts !== undefined) setCanvasFacts(canvas.id, facts);
    const result = await evaluateCanvas(canvas, { mode: 'fast', categories: ['cliche'] });
    return { flagged: result.issues.filter((i) => i.tell === 'honest-content').map((i) => i.message ?? ''), report: result.facts, canvas };
  };
  const PRICE = `r=I("document", { type: "frame", layout: "horizontal" })
I(r, { type: "text", content: "$29" })
I(r, { type: "text", content: "per month" })`;

  assert((await evaluate(PRICE)).flagged.length === 1, 'with no facts, a price is still flagged (the pricing-page gate stays)');
  const listed = await evaluate(PRICE, ['$29/mo', '$79/mo', '30-day trial']);
  assert(listed.flagged.length === 0, 'a price listed as a supplied fact is not flagged');
  assert(listed.report?.exempted.length === 1 && listed.report.exempted[0].text === '$29', 'the result reports each text the facts cleared', JSON.stringify(listed.report));
  assert(JSON.stringify(listed.report?.listed) === JSON.stringify(['$29/mo', '$79/mo', '30-day trial']), 'the result reports the list as given');
  assert((await evaluate(`I("document", { type: "text", content: "$29 · 10,000 studios" })`, ['$29'])).flagged.length === 1, 'an invented figure beside a listed one still flags');
  assert((await evaluate(`I("document", { type: "text", content: "$ 79 / month" })`, ['$79'])).flagged.length === 0, 'figures match without case or spaces');
  assert((await evaluate(`I("document", { type: "text", content: "— Rosa Delgado, Owner" })`, ['Rosa Delgado'])).flagged.length === 1, 'only figures are cleared: a testimonial attribution still flags');
  assert((await evaluate(`I("document", { type: "text", content: "Trusted by 40% of studios" })`, ['40%'])).flagged.length === 1, 'a listed figure does not clear a non-figure claim in the same text');
  assert((await evaluate(PRICE, [])).report === undefined, 'an empty list stores nothing and reports nothing');

  const { canvas } = await evaluate(PRICE, ['$29']);
  setCanvasFacts(canvas.id, null);
  assert(canvas.metadata?.facts === undefined, 'null clears the list');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
