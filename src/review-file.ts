// A review someone else can do: one HTML file with a project's screens, to send
// or to put on any static host. The reviewer clicks and comments, then sends back
// a comments file, which lands on the same canvases as a comment made in the
// viewer. Nothing here opens a port or calls a service.

import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { expandTree, storedId } from './expand.js';
import { cachedFontFaces, cachedFontFile, warmFamilies } from './fonts.js';
import { prepareRender } from './prepare-render.js';
import { renderToHtml } from './renderer.js';
import { findNode, getCanvas, listCanvases } from './scene-graph.js';
import { DEFAULT_WINDOW, resolveSurface, WINDOW_PROFILES, windowProfile } from './surfaces.js';
import type { Canvas, FeedbackEntry } from './types.js';
import { canvasVersionHash } from './version.js';
import { renderReviewPage } from './viewer/pages/review.js';
import { artboardSize, baseRows, buildNodeIndex, PHONE } from './viewer/shared.js';
import { VIEWER_FONT_FAMILIES } from './viewer/tokens.js';

/** One width a screen is shown at. */
export interface ReviewSize { key: string; label: string; w: number; h: number; html: string }

export interface ReviewScreen {
  canvasId: string;
  name: string;
  /** A state variant's state ("empty"), under its base. */
  state?: string;
  versionHash: string;
  sizes: ReviewSize[];
  nodes: ReturnType<typeof buildNodeIndex>;
}

export interface ReviewData {
  id: string;
  title: string;
  at: string;
  screens: ReviewScreen[];
  /** Fonts and pictures, each once: the pages name them as `<assetMark><n>.`. */
  assets: string[];
  assetMark: string;
}

/** What the reviewer sends back. */
interface ReviewComments {
  framesmithReview: 1;
  reviewer?: string;
  screens: Array<{ canvasId: string; name?: string; versionHash?: string; comments: Array<Partial<FeedbackEntry>> }>;
}

/** The canvases a project's review shows, in the order they were made: each
 * screen, then its states. */
export function reviewCanvases(projectId: string): Canvas[] {
  const rows = listCanvases();
  const made = (id: string) => getCanvas(id)?.createdAt ?? '';
  return baseRows(rows, projectId)
    .sort((a, b) => made(a.id).localeCompare(made(b.id)))
    .flatMap((row) => [row.id, ...(row.variants ?? []).map((v) => v.canvasId)])
    .flatMap((id) => getCanvas(id) ?? [])
    .filter((canvas) => canvas.root.children?.length);
}

/** The widths worth reviewing: a web page's phone, tablet and artboard, an app
 * window's narrower widths, a phone screen's own. The artboard comes first. */
function widthsOf(canvas: Canvas): Array<Omit<ReviewSize, 'html'>> {
  const { w, h } = artboardSize(canvas);
  const { type, device } = resolveSurface(canvas);
  const own = { key: 'artboard', label: type === 'web' ? 'Desktop' : String(w), w, h };
  if (type === 'mobile') return [own];
  if (type === 'desktop-app') {
    const profile = windowProfile(device ?? DEFAULT_WINDOW) ?? WINDOW_PROFILES[DEFAULT_WINDOW];
    return [own, ...profile.breakpoints.filter((bw) => bw < w).sort((a, b) => b - a).map((bw) => ({ key: `w${bw}`, label: String(bw), w: bw, h }))];
  }
  return [own, { key: 'tablet', label: 'Tablet', w: 768, h: 1024 }, { key: 'mobile', label: 'Phone', w: PHONE.width, h: PHONE.height }].filter((s) => s === own || s.w < w);
}

/** The review as one HTML page, and the fonts that could not be loaded. */
export async function buildReviewFile(canvases: Canvas[], title: string): Promise<{ html: string; fontWarnings: string[] }> {
  const assetMark = `fs-asset-${randomBytes(6).toString('hex')}-`;
  const assets: string[] = [];
  const known = new Map<string, number>();
  // A design's fonts and pictures repeat on every screen and width.
  const share = (html: string) => html.replace(/data:[\w.+/-]+;base64,[A-Za-z0-9+/=]{200,}/g, (uri) => {
    if (!known.has(uri)) known.set(uri, assets.push(uri) - 1);
    return `${assetMark}${known.get(uri)}.`;
  });

  const fontWarnings = new Set<string>();
  const screens: ReviewScreen[] = [];
  for (const canvas of canvases) {
    const { resolved, renderOpts, fontWarnings: warnings } = await prepareRender(canvas);
    warnings.forEach((w) => fontWarnings.add(w));
    screens.push({
      canvasId: canvas.id,
      name: canvas.name,
      ...(canvas.metadata?.variant ? { state: canvas.metadata.variant.state } : {}),
      versionHash: canvasVersionHash(canvas),
      sizes: widthsOf(canvas).map((size) => ({ ...size, html: share(renderToHtml(resolved, size.w, size.h, canvas, renderOpts)) })),
      nodes: buildNodeIndex(expandTree(canvas.root, canvas).root),
    });
  }

  const data: ReviewData = { id: randomBytes(8).toString('hex'), title, at: new Date().toISOString(), screens, assets, assetMark };
  return { html: renderReviewPage(data, await chromeFonts()), fontWarnings: [...fontWarnings] };
}

/** The page's own faces, inlined; what is missing falls back to the system's. */
async function chromeFonts(): Promise<string> {
  await warmFamilies({ typography: Object.fromEntries(VIEWER_FONT_FAMILIES.map((family) => [family, { fontFamily: family }])) });
  return VIEWER_FONT_FAMILIES.flatMap((family) => cachedFontFaces(family)).flatMap((face) => {
    const file = cachedFontFile(face.file);
    if (!file) return [];
    return `@font-face { font-family: '${face.family}'; src: url('data:${file.mime};base64,${readFileSync(file.path).toString('base64')}'); font-weight: ${face.weight ?? '400'}; font-style: ${face.style ?? 'normal'}; font-display: swap; }`;
  }).join('\n');
}

// ── the way back ───────────────────────────────────────────────────────────

const MAX_COMMENTS = 500;
const MAX_COMMENT = 4000;
/** All of a file's words together: an agent reads them in one go. */
const MAX_WORDS = 100_000;
const SIZE = /^(artboard|tablet|mobile|w\d{3,4})$/;
const line = (value: unknown, max: number): string | undefined =>
  (typeof value === 'string' && value.trim() ? value.replace(/\s+/g, ' ').trim().slice(0, max) : undefined);

/** A comments file, checked: it comes from someone else. Throws when it is not one. */
export function readComments(text: string): ReviewComments {
  let file: ReviewComments | undefined;
  try { file = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { /* not JSON */ }
  if (file?.framesmithReview !== 1 || !Array.isArray(file.screens)) {
    throw new Error('This is not a comments file from a framesmith review. The reviewer gets one by pressing "Send comments" in the page.');
  }

  const screens = file.screens.flatMap((s) => (s && typeof s.canvasId === 'string' && Array.isArray(s.comments) ? [s] : []));
  if (screens.reduce((n, s) => n + s.comments.length, 0) > MAX_COMMENTS) throw new Error(`The file holds more than ${MAX_COMMENTS} comments.`);
  const words = screens.flatMap((s) => s.comments).reduce((n, c) => n + (typeof c?.comment === 'string' ? Math.min(c.comment.length, MAX_COMMENT) : 0), 0);
  if (words > MAX_WORDS) throw new Error(`The comments are longer than ${MAX_WORDS.toLocaleString('en')} characters together.`);
  return { framesmithReview: 1, reviewer: line(file.reviewer, 60), screens };
}

export interface AddedComments { added: number; alreadyThere: number; changedSince: boolean }

/** Adds one screen's comments to its canvas. Bringing a file in twice adds
 * nothing the second time; a comment on a node that is gone stays, without it. */
export function addComments(canvas: Canvas, screen: ReviewComments['screens'][number], reviewer?: string): AddedComments {
  const feedback = ((canvas.metadata ??= {}).feedback ??= []);
  const present = new Set(feedback.map((entry) => entry.id));
  const shown = expandTree(canvas.root, canvas).root;
  let added = 0;
  let alreadyThere = 0;

  for (const raw of screen.comments) {
    const comment = typeof raw?.comment === 'string' ? raw.comment.trim().slice(0, MAX_COMMENT) : '';
    if (!comment) continue;
    const id = typeof raw.id === 'string' && /^fb-[\w-]{6,40}$/.test(raw.id) ? raw.id : `fb-${randomBytes(6).toString('hex')}`;
    if (present.has(id)) { alreadyThere++; continue; }

    const nodeId = line(raw.nodeId, 200);
    const onNode = nodeId && (findNode(shown, nodeId) ? storedId(nodeId) : nodeId);
    const at = typeof raw.at === 'string' && !Number.isNaN(Date.parse(raw.at)) ? new Date(raw.at).toISOString() : new Date().toISOString();
    const [name, words] = [line(raw.node?.name, 80), line(raw.node?.text, 80)];
    feedback.push({
      id, comment, at,
      by: reviewer ?? 'Reviewer',
      ...(typeof raw.size === 'string' && SIZE.test(raw.size) ? { size: raw.size } : {}),
      ...(onNode ? { nodeId: onNode, node: { type: line(raw.node?.type, 30) ?? 'node', ...(name ? { name } : {}), ...(words ? { text: words } : {}) } } : {}),
    });
    present.add(id);
    added++;
  }

  return { added, alreadyThere, changedSince: typeof screen.versionHash === 'string' && screen.versionHash !== canvasVersionHash(canvas) };
}

/** A file name a title makes: "Ferry app" → ferry-app-review.html. */
export const reviewFileName = (title: string): string =>
  `${title.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'design'}-review.html`;

/** A path from the user: relative to `root`, absolute, or under ~. */
const userPath = (path: string, root: string): string => resolve(root, path.replace(/^~(?=$|[/\\])/, homedir()));

/** Writes a review to a folder (named after its title) or an .html file. */
export function saveReview(html: string, outputPath: string, title: string, root: string): string {
  const target = userPath(outputPath, root);
  const there = statSync(target, { throwIfNoEntry: false });
  const named = /\.html?$/i.test(target) && !there?.isDirectory();
  if (there?.isFile() && !named) throw new Error(`"${outputPath}" is a file. Give a folder, or a name ending in .html.`);

  const path = named ? target : join(target, reviewFileName(title));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, html);
  return path;
}

const MAX_FILE_MB = 5;

export function readReviewFile(path: string, root: string): ReviewComments {
  const file = userPath(path, root);
  const stats = statSync(file, { throwIfNoEntry: false });
  if (!stats?.isFile()) throw new Error(`"${path}" was not found: there is no ${file}.`);
  if (stats.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`"${path}" is larger than ${MAX_FILE_MB} MB, so it is not a comments file.`);
  return readComments(readFileSync(file, 'utf-8'));
}

/** Adds every comment to its canvas and saves the ones that changed. */
export function importComments(file: ReviewComments, canvasOf: (id: string) => Canvas | undefined, save: (id: string) => void) {
  const notHere: string[] = [];
  const canvases = file.screens.flatMap((screen) => {
    const canvas = canvasOf(screen.canvasId);
    if (!canvas) { notHere.push(line(screen.name, 80) ?? screen.canvasId.slice(0, 80)); return []; }
    const result = addComments(canvas, screen, file.reviewer);
    if (result.added) save(canvas.id);
    return [{ canvasId: canvas.id, name: canvas.name, ...result }];
  });
  const total = (key: 'added' | 'alreadyThere') => canvases.reduce((n, c) => n + c[key], 0);

  return { reviewer: file.reviewer ?? 'Reviewer', added: total('added'), alreadyThere: total('alreadyThere'), canvases, ...(notHere.length ? { notHere } : {}) };
}
