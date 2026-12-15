// The viewer's canvas render (/canvas/:id/html) must draw in the same fonts a
// screenshot does: the families the design system names, from the font cache or
// Google Fonts, and typography.body as the document default. It used to load
// only the fonts declared with set_fonts. Google Fonts is stubbed.
//
// Usage: npx tsx test/unit/test-viewer-fonts.ts

import '../env.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { loadPersistedWorkspaces, ensureDefaultWorkspaceAndProject } from '../../src/workspaces.js';
import { createCanvas } from '../../src/scene-graph.js';
import { startViewer } from '../../src/viewer.js';
import { DEFAULT_PROJECT_ID, type Canvas, type DesignVariables, type SceneNode } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

/** A free port, so the test never meets a running viewer on 3001. */
function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });
}

// Google Fonts knows "Fetched Face" and nothing else; loopback requests (the
// test's own, to the viewer) go through.
const asked: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith('http://127.0.0.1')) return realFetch(input, init);

  asked.push(url);
  await new Promise((r) => setTimeout(r, 50));
  if (url.includes('family=Fetched+Face')) {
    return new Response(`@font-face { font-family: 'Fetched Face'; font-weight: 400; src: url(https://fonts.gstatic.com/s/fetchedface/a.woff2) format('woff2'); }`);
  }
  if (url.endsWith('/fetchedface/a.woff2')) return new Response('fetched-bytes');
  return new Response('', { status: 503 });
};
const askedFor = (part: string) => asked.filter((url) => url.includes(part)).length;

// "Cached Face" is already in the font cache, as a screenshot leaves it.
const fontsDir = join(process.env.FRAMESMITH_HOME!, 'fonts');
mkdirSync(fontsDir, { recursive: true });
writeFileSync(join(fontsDir, 'cached.woff2'), 'cached-bytes');
writeFileSync(join(fontsDir, 'registry.json'), JSON.stringify({
  version: 1,
  families: {
    'cached face': {
      family: 'Cached Face', fetchedAt: '', complete: true,
      faces: [{ family: 'Cached Face', url: 'https://fonts.gstatic.com/s/cachedface/a.woff2', file: 'cached.woff2', weight: '400' }],
    },
  },
}));

loadPersistedWorkspaces();
ensureDefaultWorkspaceAndProject();

function canvasWith(name: string, typography: DesignVariables['typography'], text: Partial<SceneNode>): Canvas {
  const canvas = createCanvas(name, DEFAULT_PROJECT_ID);
  canvas.variables = { typography };
  canvas.root.children = [{ id: 't', type: 'text', content: 'Hello', ...text }];
  return canvas;
}

const base = `http://127.0.0.1:${await startViewer(await freePort())}`;
const htmlOf = async (canvas: Canvas, query = '') => (await fetch(`${base}/canvas/${canvas.id}/html${query}`)).text();
const declares = (html: string, family: string) => new RegExp(`@font-face \\{[^}]*font-family: "${family}"`).test(html);
const bodyFont = (html: string) => html.match(/ {2}body \{[^}]*font-family: ([^;]+);/)?.[1] ?? '';

const cached = canvasWith('cached', { display: { fontFamily: 'Cached Face', fontSize: 40 } }, { fontSize: '$display' as unknown as number });
check('a cached family named by a token is declared', declares(await htmlOf(cached), 'Cached Face'));
check('also at another width and in the dark theme', declares(await htmlOf(cached, '?w=390&h=844&theme=dark'), 'Cached Face'));

const body = canvasWith('body', { body: { fontFamily: 'Cached Face', fontSize: 16 } }, {});
check('typography.body is the document default', bodyFont(await htmlOf(body)).startsWith('"Cached Face"'), bodyFont(await htmlOf(body)));

// A clone on a new machine: nothing in the cache yet.
const fetched = canvasWith('fetched', undefined, { fontFamily: 'Fetched Face' });
const frames = await Promise.all([htmlOf(fetched), htmlOf(fetched, '?w=390&h=844'), htmlOf(fetched, '?w=768&h=1024')]);
check('an uncached family is fetched before the first render', frames.every((html) => declares(html, 'Fetched Face')));
check('frames rendered together share one download', askedFor('/fetchedface/a.woff2') === 1, `${askedFor('/fetchedface/a.woff2')} downloads`);

// Offline, a page full of frames must not ask again for each one.
const missing = canvasWith('missing', undefined, { fontFamily: 'Missing Face' });
const fallback = await htmlOf(missing);
check('a family that cannot be loaded still renders', fallback.includes('Hello') && !declares(fallback, 'Missing Face'));
const afterFirst = askedFor('Missing+Face');
await htmlOf(missing);
check('and is not asked for again on the next frame', afterFirst > 0 && askedFor('Missing+Face') === afterFirst, `${afterFirst} then ${askedFor('Missing+Face')}`);

process.exit(allPass ? 0 : 1);
