// Phase 34 slice C — everything about a generated picture that is not the model:
// which nodes can take one, what is asked for, how it is compressed, and how it is
// put in place. Who makes it is `providers.ts`; the generate_image tool ties them
// together.

import { createHash } from 'node:crypto';
import { describeSrc } from './assets.js';
import { findNode, insertNode } from './scene-graph.js';
import { withPage } from './screenshot.js';
import type { Canvas, GeneratedImage, SceneNode } from './types.js';

/** A slot smaller than this is a divider or a spacer, not a place for a picture. */
const MIN_SLOT = 16;
const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.8;

export interface Size { width: number; height: number }

/** Where a picture goes: an image node, or a frame that gets one. */
type Slot = { image: SceneNode; frame?: undefined } | { image?: undefined; frame: SceneNode };

/** The slot a node id names. Throws, saying what is there, when it is not one. */
export function findSlot(canvas: Canvas, nodeId: string): Slot {
  const node = nodeId === 'document' ? canvas.root : findNode(canvas.root, nodeId)?.node;
  if (!node) {
    throw new Error(nodeId.includes('/')
      ? `"${nodeId}" is inside a component instance, which has no place of its own for a picture. Use a frame or image node of the canvas.`
      : `Node "${nodeId}" not found.`);
  }
  if (node === canvas.root) throw new Error('The canvas root cannot hold a generated picture. Add a frame where it should go.');
  if (node.type === 'image') return { image: node };
  if (node.type !== 'frame') throw new Error(`"${nodeId}" is of type ${node.type}. A picture goes in an image node, or in a frame that is empty or holds only an icon.`);

  const children = node.children ?? [];
  if (children.length === 1 && children[0].type === 'image') return { image: children[0] };
  if (children.length === 0 || (children.length === 1 && children[0].type === 'icon')) return { frame: node };

  const content = children.slice(0, 5).map((child) => (child.name ? `${child.type} "${child.name}"` : child.type)).join(', ');
  throw new Error(`"${nodeId}" already holds ${content}${children.length > 5 ? ` and ${children.length - 5} more` : ''}. A picture goes in an image node, or in a frame that is empty or holds only an icon.`);
}

const hashOf = (src: string) => createHash('sha256').update(src).digest('hex').slice(0, 16);

/** The picture a slot holds that the user could mind losing: any that framesmith
 * did not make, or that changed since it did. */
export function othersPicture(canvas: Canvas, { image }: Slot): string | undefined {
  if (!image?.src) return undefined;
  return canvas.metadata?.images?.[image.id]?.hash === hashOf(image.src) ? undefined : image.src;
}

/** Put `src` in a slot of `root` and return the image node. A frame's placeholder
 * icon gives way to a picture that fills it. */
export function placePicture(root: SceneNode, slot: Slot, src: string, name?: string): SceneNode {
  if (slot.image) {
    slot.image.src = src;
    // It described the old picture. "" stays: the place is decoration.
    if (slot.image.alt) delete slot.image.alt;
    return slot.image;
  }

  const { frame } = slot;
  frame.children = [];
  // Without it a frame squeezed by its parent stops giving way once it has content,
  // and its neighbours move.
  frame.overflow ??= 'hidden';
  return insertNode(root, frame.id, {
    type: 'image', src, width: '100%', height: '100%', objectFit: 'cover',
    ...(name ? { name } : {}),
    ...(frame.cornerRadius !== undefined ? { cornerRadius: frame.cornerRadius } : {}),
  });
}

/** Put an empty box where the picture will go and return its id, to measure the
 * slot alone: a real image would lend its own size to a slot that has none. */
export function placeBox(root: SceneNode, slot: Slot): string {
  const image = placePicture(root, slot, '');
  Object.assign(image, { type: 'frame', src: undefined, children: [] });
  return image.id;
}

/** Record how a picture was made, forgetting those whose node is gone. */
export function recordPicture(canvas: Canvas, image: SceneNode, facts: Omit<GeneratedImage, 'hash' | 'at'>): void {
  const kept = Object.entries(canvas.metadata?.images ?? {}).filter(([id]) => findNode(canvas.root, id));
  const record: GeneratedImage = { ...facts, hash: hashOf(image.src!), at: new Date().toISOString() };
  canvas.metadata = { ...canvas.metadata, images: { ...Object.fromEntries(kept), [image.id]: record } };
}

export function checkSlotSize(nodeId: string, size: Size | undefined): Size {
  if (size && size.width >= MIN_SLOT && size.height >= MIN_SLOT) return size;
  throw new Error(`"${nodeId}" is ${size ? `${size.width} by ${size.height} px` : 'not shown'} once laid out, too small for a picture. Give it a width and a height of its own.`);
}

/** The size to ask for: the slot at 2x, its longest side capped. */
export function targetSize({ width, height }: Size): Size {
  const scale = Math.min(2, MAX_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const COLOR = /^(#|rgb|hsl|oklch|oklab|lab|lch|color\()/i;

export function buildImagePrompt({ prompt, slot, background, accent, style }: { prompt: string; slot: Size; background?: string; accent?: string; style?: string }): string {
  const ratio = slot.width / slot.height;
  const shape = ratio > 1.1 ? `wide, about ${ratio.toFixed(1)} to 1` : ratio < 0.9 ? `tall, about 1 to ${(1 / ratio).toFixed(1)}` : 'square';
  const colors = [['background', background], ['accent', accent]].filter(([, value]) => value && COLOR.test(value)).map(([name, value]) => `${name} ${value}`);

  return [
    prompt.trim(),
    '',
    `Shape: ${shape}. The edges may be cropped, so keep the subject near the middle.`,
    ...(colors.length ? [`It sits in a screen design with these colours: ${colors.join(', ')}. Choose tones that go well with them.`] : []),
    ...(style ? [`Style: ${style}`] : []),
    'No text, no lettering, no logos, no border. Avoid generic AI gloss, unnecessary text, watermarks, and visual clutter.',
  ].join('\n');
}

// A string function: see the __name note in screenshot.ts.
const ENCODER_SOURCE = `(async function (src, slotWidth, slotHeight, maxSide, quality) {
  var img;
  // An <img> shows a file that was cut off as a blank picture; this refuses it.
  try { img = await createImageBitmap(await (await fetch(src)).blob()); } catch (e) { return null; }
  var w = img.width, h = img.height;
  var scale = Math.min(1, Math.max(2 * slotWidth / w, 2 * slotHeight / h), maxSide / Math.max(w, h));
  var canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  var ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { src: canvas.toDataURL('image/jpeg', quality), width: canvas.width, height: canvas.height };
})`;

/** Compress a picture for its slot: a JPEG that covers the slot at 2x, never
 * upscaled and never cropped. */
export async function encodePicture(data: Buffer, slot: Size): Promise<Size & { src: string; bytes: number }> {
  // Chrome looks at the bytes, not the type named here.
  const args = [`data:image/png;base64,${data.toString('base64')}`, slot.width, slot.height, MAX_SIDE, JPEG_QUALITY];
  const picture = await withPage((page) => page.evaluate(`${ENCODER_SOURCE}(${args.map((arg) => JSON.stringify(arg)).join(',')})`)) as (Size & { src: string }) | null;
  if (!picture) throw new Error('what came back is not a whole picture Chrome can read.');

  return { ...picture, bytes: Buffer.from(picture.src.slice(picture.src.indexOf(',') + 1), 'base64').length };
}

/** For messages: a picture without its data. */
export const describePicture = (src: string): string => describeSrc(src).slice(0, 160);

/** What a slot holds that a new picture takes the place of. */
export function describeContent({ image, frame }: Slot): string | undefined {
  if (image) return image.src ? describePicture(image.src) : undefined;
  const icon = frame.children?.[0];
  return icon && `icon "${icon.name ?? icon.icon}"`;
}
