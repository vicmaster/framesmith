// Phase 10 — asset externalization.
//
// Base64 `data:` URIs (images) inlined in a canvas bloat the committed JSON and
// wreck its diff. When writing to a repo `.framesmith/`, we extract each `data:`
// payload to `.framesmith/assets/<content-hash>.<ext>` and replace the value with a
// compact `asset:<file>` reference. On read we rehydrate the reference back to a
// `data:` URI, so the in-memory canvas is always fully inline — the renderer,
// evaluator, and viewer never need to know assets exist. Externalization is
// purely an on-disk serialization concern.
//
// Content-hash filenames make writes deterministic and dedupe identical images.

import { mkdirSync, writeFileSync, readFileSync, existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type { Canvas } from './types.js';

export const ASSETS_DIR = 'assets';
export const ASSET_SCHEME = 'asset:';
// data:<mime>[;base64],<payload>  (s flag: payload may contain newlines)
const DATA_URI_RE = /^data:([^;,]+)(;base64)?,([\s\S]*)$/;

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
};

function extForMime(mime: string): string {
  return MIME_TO_EXT[mime.toLowerCase()] ?? 'bin';
}

function mimeForExt(ext: string): string {
  const hit = Object.entries(MIME_TO_EXT).find(([, e]) => e === ext);
  return hit ? hit[0] : 'application/octet-stream';
}

/** Walk every picture in the tree and the components (an image's `src`, a list
 * row's avatar, an instance's override), applying `fn` and replacing the value
 * when it returns a string. Returns a deep clone — the input canvas is untouched. */
function mapSrc(canvas: Canvas, fn: (src: string) => string | null): Canvas {
  const clone = structuredClone(canvas);
  const walk = (value: object) => {
    for (const [key, inner] of Object.entries(value)) {
      if (inner && typeof inner === 'object') walk(inner);
      else if (typeof inner === 'string' && isPictureKey(key)) {
        const next = fn(inner);
        if (next !== null) (value as Record<string, unknown>)[key] = next;
      }
    }
  };
  walk(clone.root);
  walk(clone.components ?? {});
  return clone;
}

/** Replace inline `data:` image URIs with `asset:<file>` refs, writing each
 * binary into `<rootDir>/assets/`. Used before serializing a canvas to disk. */
export function externalizeAssets(rootDir: string, canvas: Canvas): Canvas {
  return mapSrc(canvas, (src) => {
    if (!src.startsWith('data:')) return null;
    const m = DATA_URI_RE.exec(src);
    if (!m) return null;
    const [, mime, base64Flag, payload] = m;
    const buf = base64Flag
      ? Buffer.from(payload, 'base64')
      : Buffer.from(decodeURIComponent(payload), 'utf-8');
    const hash = createHash('sha256').update(buf).digest('hex').slice(0, 16);
    const file = `${hash}.${extForMime(mime)}`;
    const dir = join(rootDir, ASSETS_DIR);
    const abs = join(dir, file);
    if (!existsSync(abs)) {
      mkdirSync(dir, { recursive: true });
      const tmp = `${abs}.tmp`;
      writeFileSync(tmp, buf);
      renameSync(tmp, abs);
    }
    return `${ASSET_SCHEME}${file}`;
  });
}

/** Replace `asset:<file>` refs with the `data:` URI read from `<rootDir>/assets/`.
 * Used after reading a canvas from disk so downstream code sees inline images. */
export function rehydrateAssets(rootDir: string, canvas: Canvas): Canvas {
  return mapSrc(canvas, (src) => {
    if (!src.startsWith(ASSET_SCHEME)) return null;
    const file = src.slice(ASSET_SCHEME.length);
    // Reject anything that could escape the assets dir.
    if (file.includes('/') || file.includes('\\') || file.includes('..')) return null;
    const abs = join(rootDir, ASSETS_DIR, file);
    if (!existsSync(abs)) return null;
    try {
      const buf = readFileSync(abs);
      const ext = file.split('.').pop() ?? '';
      return `data:${mimeForExt(ext)};base64,${buf.toString('base64')}`;
    } catch {
      return null;
    }
  });
}

// Phase 34 slice C — what an agent sees instead of a long inline image. A picture
// is tens of thousands of characters that say nothing to it.

/** Shorter ones (a hand-written SVG) stay readable and editable. */
const READABLE_SRC = 500;
const MARKER = /^<inline [^<>]*>$/;
/** The properties that hold a picture: an image node's, and a list row's avatar. */
export const isPictureKey = (key: string) => key === 'src' || key === 'image';

/** An inline image as a short marker; any other source as it is. */
export function describeSrc(src: string): string {
  if (src.length <= READABLE_SRC || !src.startsWith('data:')) return src;
  const [, mime, base64, payload] = DATA_URI_RE.exec(src) ?? [undefined, 'image', undefined, src];
  const bytes = base64 ? Buffer.byteLength(payload, 'base64') : payload.length;
  return `<inline ${mime.replace(/[<>]/g, '')}, ${Math.max(1, Math.round(bytes / 1024))} KB>`;
}

/** JSON.stringify replacer: inline images as markers wherever they sit. */
export const inlineImagesAsMarkers = (key: string, value: unknown): unknown =>
  (isPictureKey(key) && typeof value === 'string' ? describeSrc(value) : value);

export const MARKER_REFUSED = '"<inline …>" is only how read_nodes shows a picture, not the picture itself. Nothing was changed. Leave that property out to keep the picture: U() changes the others, M() moves the node and C() copies it.';

/** Whether any picture in some properties, at any depth, is a marker. */
export function holdsMarker(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, inner]) => (isPictureKey(key) && typeof inner === 'string' && MARKER.test(inner.trim())) || holdsMarker(inner));
}
