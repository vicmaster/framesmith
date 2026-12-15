// What reads as a data table, and what is only a page section laid out in rows.
// A false table makes canvas_evaluate demand empty and loading states and
// block. The sections here are shapes found on real canvases.
//
// Usage: npx tsx test/unit/test-table-detection.ts

import '../env.js';
import { extractInventory } from '../../src/drift.js';
import { evaluateCanvas } from '../../src/evaluate.js';
import { createCanvas } from '../../src/scene-graph.js';
import type { SceneNode } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

let next = 0;
const id = () => `n${++next}`;
const t = (content: string, fontSize = 14): SceneNode => ({ id: id(), type: 'text', content, fontSize });
const image = (): SceneNode => ({ id: id(), type: 'image', src: 'https://example.com/a.png', width: 400, height: 300 });
const box = (...children: SceneNode[]): SceneNode => ({ id: id(), type: 'frame', layout: 'vertical', children });
const row = (...children: SceneNode[]): SceneNode => ({ id: id(), type: 'frame', layout: 'horizontal', children });
const section = (...children: SceneNode[]): SceneNode => ({ id: id(), type: 'frame', name: 'Section', layout: 'vertical', children });
const root = (...children: SceneNode[]): SceneNode => ({ id: 'document', type: 'document', width: 1440, height: 900, children });
const tables = (node: SceneNode) => extractInventory(root(node)).tables;

const PEOPLE = [['Ana López', 'Design', 'Active'], ['Luis Ochoa', 'Finance', 'Invited'], ['Dana Ruiz', 'Legal', 'Active']];
const header = (...labels: string[]) => row(...labels.map((l) => t(l, 12)));
const people = () => [header('Person', 'Team', 'Status'), ...PEOPLE.map((cells) => row(...cells.map((c) => t(c))))];

const layouts: Array<[string, () => SceneNode]> = [
  ['heading and paragraph, two pictures, sentence and link', () => section(
    row(t('See it before it is built', 40), t('Every screen is drawn first.', 18)),
    row(image(), image()),
    row(t('Works with the agent you use.', 18), { id: id(), type: 'link', label: 'Read the guide' }),
  )],
  ['title bar, stat row, chart beside a list', () => section(
    row(t('Dashboard', 28), box(t('New report'))),
    row(box(t('Revenue'), t('$2.35M', 24)), box(t('Margin'), t('63%', 24)), box(t('Logos'), t('12', 24))),
    row(box(t('Overview', 18), { id: id(), type: 'chart', kind: 'line' }), box(t('Recent activity', 18), t('Ana approved it'))),
  )],
  ['breadcrumb, page title, form area', () => section(
    row(t('Scorecards', 12), t('/', 12), t('2026', 12)),
    row(t('Edit targets', 28), box(t('17 of 17 set', 12))),
    row(box(t('Annual', 16), t('Cumulative')), box(t('Period'), t('Target value'))),
  )],
  ['numbered steps', () => section(
    row(t('01'), box(t('Ask', 20), t('What is it for?'))),
    row(t('02'), box(t('Draw', 20), t('Five directions.'))),
    row(t('03'), box(t('Check', 20), t('Until it reads.'))),
  )],
  ['bulleted rows', () => section(
    row(t('•'), box(t('Copy as HTML'))), row(t('•'), box(t('Copy as rich text'))), row(t('•'), box(t('Copy as Markdown'))),
  )],
];
for (const [name, build] of layouts) check(`not a table: ${name}`, tables(build()).length === 0, JSON.stringify(tables(build()).map((x) => x.headers)));

const real: Array<[string, () => SceneNode, columns: number]> = [
  ['header and text rows', () => section(...people()), 3],
  ['a title row above the header', () => section(row(t('Members', 18), t('3 people', 12)), ...people()), 3],
  ['chips and placeholders in one column', () => section(
    header('Member', 'Finance', 'Legal'),
    row(box(t('Dana', 14), t('Director', 11)), box(box(t('Owner', 11))), box(t('—'))),
    row(box(t('Jose', 14), t('Manager', 11)), box(t('—')), box(box(t('Viewer', 11)))),
    row(box(t('Ana', 14), t('Lead', 11)), box(t('—')), box(t('—'))),
  ), 3],
  ['controls on some rows only', () => section(
    header('User', 'Role'),
    row(t('Ana'), { id: id(), type: 'select', value: 'Admin' }), row(t('Luis'), box(t('Owner'))), row(t('Dana'), { id: id(), type: 'select', value: 'Member' }),
  ), 2],
  ['loading rows', () => section(
    header('Name', 'Role'),
    ...[1, 2, 3].map(() => row({ id: id(), type: 'skeleton', width: 120, height: 12 }, { id: id(), type: 'skeleton', width: 60, height: 12 })),
  ), 2],
  ['a ranking with figures', () => section(
    row(t('1'), t('Acme'), t('$2.1M')), row(t('2'), t('Globex'), t('$1.8M')), row(t('3'), t('Initech'), t('$0.9M')),
  ), 3],
  ['no header, figures in every row', () => section(
    row(t('Net margin'), t('63%')), row(t('New logos'), t('12')), row(t('Test coverage'), t('74%')),
  ), 2],
];
for (const [name, build, columns] of real) check(`a table: ${name}`, tables(build()).length === 1 && tables(build())[0].columnCount === columns, JSON.stringify(tables(build())));

{
  // A layout that used to count as the table hid the real one inside it.
  const inner = { ...section(...people()), name: 'Members' };
  const page = section(row(t('Team', 28), box(t('Invite'))), row(t('All', 12), t('Active', 12), t('Invited', 12)), row(inner, box(t('Filters', 18), t('Team'))));
  check('the table inside a page layout is the one found', tables(page).map((x) => x.name).join() === 'Members', tables(page).map((x) => x.name).join());
}
{
  const evaluate = async (...children: SceneNode[]) => {
    const canvas = createCanvas('coverage');
    canvas.root.children = children;
    return evaluateCanvas(canvas, { mode: 'fast', categories: ['coverage'] });
  };
  const landing = await evaluate(layouts[0][1]());
  check('a landing section asks for no states', landing.coverage?.dataBearing === false && landing.issues.length === 0, landing.issues.map((i) => i.message).join(' | '));

  const table = { ...section(...people()), name: 'Members' };
  const one = await evaluate(table);
  check('the finding names the table it read', one.issues.length === 2 && one.issues.every((i) => i.nodeId === table.id && i.message.includes('"Members"')), one.issues.map((i) => `${i.nodeId}: ${i.message}`).join(' | '));

  const { name: _name, ...unnamed } = section(...people());
  const two = await evaluate(table, unnamed);
  check('...by id when it has no name, and lists every one', two.issues.every((i) => i.message.includes('"Members"') && i.message.includes(unnamed.id)), two.issues.map((i) => i.message).join(' | '));
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
