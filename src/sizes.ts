// Differences between screen sizes. A design is authored at its artboard and
// adapts down; a node's `at` holds what changes on a smaller screen, and
// `hidden` leaves a node out. Every render and check knows the width it is for,
// so the tree it reads is settled here first: no reader needs to know `at`.

import type { SceneNode, SizeName } from './types.js';

/** Widest screen each size covers, largest first. A phone takes the tablet's
 * changes too, then its own. `mobile` is where `responsive: "stack"` turns. */
export const SIZES: ReadonlyArray<{ name: SizeName; upTo: number }> = [
  { name: 'tablet', upTo: 1023 },
  { name: 'mobile', upTo: 767 },
];

/** What a size cannot change: what the node is, and what is inside it. */
const FIXED = new Set(['id', 'type', 'name', 'children', 'componentId', 'overrides', 'at', 'exact', 'settled']);

/** Properties a render scales down from the artboard. Given for a size, they
 * are already meant for it. */
const SCALED = ['fontSize', 'padding'] as const;

const isPlain = (value: unknown): value is object => !!value && typeof value === 'object' && !Array.isArray(value);

/** A node's changes for a size, the larger sizes' included. */
export function changesAt(node: SceneNode, size: SizeName): Partial<SceneNode> | undefined {
  const upToThis = SIZES.slice(0, SIZES.findIndex((s) => s.name === size) + 1);
  const layers = upToThis.map((s) => node.at?.[s.name]).filter(isPlain);
  if (!layers.length) return undefined;

  const changes: Partial<SceneNode> = Object.assign({}, ...layers);
  for (const key of FIXED) delete changes[key as keyof SceneNode];
  return { ...changes, exact: SCALED.filter((key) => changes[key] !== undefined && changes[key] !== null) };
}

/** The size a screen `width` wide gets; none at an artboard's usual width. */
const sizeFor = (width: number): SizeName | undefined => SIZES.filter((s) => width <= s.upTo).at(-1)?.name;

/** What applies to a node on a screen `width` wide, and where it is written. */
export function changesOn(node: SceneNode, width: number): { size: SizeName; changes: Partial<SceneNode> } | undefined {
  const size = sizeFor(width);
  const changes = size && changesAt(node, size);
  return changes && { size, changes };
}

const varies = (node: SceneNode): boolean => node.at !== undefined || node.hidden !== undefined || (node.children ?? []).some(varies);

/** The tree as a screen `width` wide shows it: each node with its changes, and
 * without the hidden ones. A tree nothing changes in is returned as it is. */
export function treeAt(root: SceneNode, width: number): SceneNode {
  if (!varies(root)) return root;
  const size = sizeFor(width);

  const settle = (node: SceneNode): SceneNode => {
    const whole = size && node.at?.[size];
    // Resolved tokens leave each size as the whole node (resolveSizes): laid
    // over this one, a default only this one has would show through.
    const { at: _at, settled: _settled, children: _children, ...own } = whole?.settled
      ? { ...whole, id: node.id, type: node.type } as SceneNode
      : { ...node, ...(size ? changesAt(node, size) : {}) };
    for (const [key, value] of Object.entries(own)) if (value === null) delete (own as Record<string, unknown>)[key];
    return node.children ? { ...own, children: node.children.map(settle).filter((child) => child.hidden !== true) } : own;
  };
  return settle(root);
}

/** What is wrong with the `at` of some properties or their inline children. */
export function sizeWarning(props: object): string | undefined {
  const problems = new Set<string>();
  (function visit(node: { at?: unknown; hidden?: unknown; children?: unknown }) {
    const checkHidden = (value: unknown) => { if (value !== undefined && value !== null && typeof value !== 'boolean') problems.add('hidden is true or false, without quotes: anything else leaves the node shown.'); };
    checkHidden(node.hidden);
    if (node.at && !isPlain(node.at)) problems.add('at takes the changes per size: at: { mobile: { width: "100%" } }.');
    else if (node.at) {
      for (const [size, changes] of Object.entries(node.at)) {
        if (!SIZES.some((s) => s.name === size)) problems.add(`at.${size} does nothing: the sizes are ${SIZES.map((s) => `${s.name} (below ${s.upTo + 1}px)`).join(' and ')}.`);
        else if (changes !== null && !isPlain(changes)) problems.add(`at.${size} does nothing: it takes properties, { width: "100%" }.`);
        else if (changes) {
          checkHidden((changes as { hidden?: unknown }).hidden);
          const fixed = Object.keys(changes).filter((key) => FIXED.has(key));
          if (fixed.length) problems.add(`${fixed.join(', ')} cannot differ by size, so at.${size} leaves it alone: add a second node and show one of them per size with hidden.`);
        }
      }
    }
    if (Array.isArray(node.children)) for (const child of node.children) if (child && typeof child === 'object') visit(child);
  })(props);
  return problems.size ? [...problems].join(' ') : undefined;
}

/** The width a design is drawn at when nothing else is asked for. */
export const artboardWidth = (root: SceneNode): number => (typeof root.width === 'number' ? root.width : 1440);
