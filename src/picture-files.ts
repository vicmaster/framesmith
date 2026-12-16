// Pictures from disk. An agent writes a file path where a picture goes; the file
// is read when it is written, so the canvas holds the picture itself and looks
// the same in every screenshot, in the viewer and on another machine.

import { existsSync, readFileSync, statSync, type Stats } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSET_SCHEME, isPictureKey } from './assets.js';

export const MAX_PICTURE_MB = 10;

/** Where paths start: the project folder, and a bound repo's `.framesmith/assets`. */
export interface PicturePlace { root: string; assets?: string }

/** A picture file as a `data:` URI. Throws, saying what is wrong, when the path
 * holds no picture a browser can show. */
export function readPicture(path: string, place: PicturePlace): string {
  const file = locate(path, place);

  let stats: Stats;
  try {
    stats = statSync(file);
  } catch {
    const hint = path.startsWith('/') ? `A path starting with / is one on this machine, not on the site; a relative one starts at ${place.root}.` : 'An absolute path works too.';
    throw new Error(`"${path}" was not found: there is no ${file}. ${hint}`);
  }
  if (!stats.isFile()) throw new Error(`"${path}" is a folder or a device, not a file.`);
  if (stats.size > MAX_PICTURE_MB * 1024 * 1024) {
    throw new Error(`"${path}" is ${Math.ceil(stats.size / 1024 / 1024)} MB and a picture can be at most ${MAX_PICTURE_MB} MB. Save a smaller copy, about twice the size it is shown at.`);
  }

  const bytes = readFileSync(file);
  const mime = pictureType(bytes);
  if (!mime) throw new Error(`"${path}" is not a picture a browser can show. Use PNG, JPEG, GIF, WebP, AVIF or SVG.`);

  return `data:${mime};base64,${bytes.toString('base64')}`;
}

function locate(path: string, { root, assets }: PicturePlace): string {
  if (path.startsWith(ASSET_SCHEME)) {
    if (!assets) throw new Error(`"${path}" is a picture of a project bound to a repo, and this one is not. Give the file's path.`);
    const name = path.slice(ASSET_SCHEME.length);
    if (!name || /[/\\]|\.\./.test(name) || !existsSync(join(assets, name))) throw new Error(`"${path}" was not found: asset: takes the name of a file in ${assets}.`);
    return join(assets, name);
  }

  if (/^file:/i.test(path)) return fileURLToPath(path);
  return resolve(root, path.replace(/^~(?=[/\\])/, homedir()));
}

/** The type of a picture by its bytes, since a name can say anything. */
function pictureType(bytes: Buffer): string | undefined {
  const ascii = (from: number, to: number) => bytes.toString('latin1', from, to);

  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (ascii(0, 3) === '\xff\xd8\xff') return 'image/jpeg';
  if (/^GIF8[79]a/.test(ascii(0, 6))) return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (/^ftypavi[fs]/.test(ascii(4, 12))) return 'image/avif';
  if (SVG_START.test(bytes.toString('utf-8', 0, SVG_HEAD))) return 'image/svg+xml';
  return undefined;
}

/** An `<svg>` root, after any declaration, doctype or comments. A comment ends at
 * its first `-->`: a looser pattern takes forever on a file of many comments. */
const SVG_START = /^﻿?\s*(?:(?:<\?xml[^>]*>|<!DOCTYPE[^>[]*(?:\[[^\]]*\]\s*)?>|<!--(?:(?!-->)[\s\S])*-->)\s*)*<svg[\s>]/i;
const SVG_HEAD = 64 * 1024;

/** A source that is neither a URL, a picture already, a token nor empty. */
const isPath = (src: string) => src.trim() !== '' && !/^(https?:|data:|blob:|\$)/i.test(src.trim());

/** Every file path that stands for a picture in some properties, at any depth. */
export function pictureFiles(props: unknown): string[] {
  if (!props || typeof props !== 'object') return [];
  return Object.entries(props).flatMap(([key, value]) => {
    if (typeof value === 'string') return isPictureKey(key) && isPath(value) ? [value] : [];
    return pictureFiles(value);
  });
}

/** The same properties with each path given way to its picture. */
export function inlinePictures<T>(props: T, pictures: Map<string, string>): T {
  if (pictures.size === 0 || !props || typeof props !== 'object') return props;
  if (Array.isArray(props)) return props.map((item) => inlinePictures(item, pictures)) as T;
  return Object.fromEntries(Object.entries(props).map(([key, value]) => [
    key,
    typeof value === 'string' && isPictureKey(key) ? pictures.get(value) ?? value : inlinePictures(value, pictures),
  ])) as T;
}

/** Reads every picture some properties name. Throws once, naming each bad path. */
export function readPictures(props: unknown, read: (path: string) => string): Map<string, string> {
  const pictures = new Map<string, string>();
  const problems: string[] = [];
  for (const path of new Set(pictureFiles(props))) {
    try {
      pictures.set(path, read(path));
    } catch (err) {
      problems.push((err as Error).message);
    }
  }
  if (problems.length) throw new Error(`Nothing was changed. ${problems.join(' ')}`);
  return pictures;
}
