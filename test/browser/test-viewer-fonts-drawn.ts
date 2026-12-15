import '../env.js';
// What the viewer draws against what a screenshot draws: text in a face only
// the design system names must come out as the same picture in both.
// The face is a real font file placed in the font cache; no network.
//
// Usage: npx tsx test/browser/test-viewer-fonts-drawn.ts

import type { Page } from 'puppeteer-core';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { loadPersistedWorkspaces, ensureDefaultWorkspaceAndProject } from '../../src/workspaces.js';
import { createCanvas } from '../../src/scene-graph.js';
import { startViewer } from '../../src/viewer.js';
import { prepareRender } from '../../src/prepare-render.js';
import { renderToHtml } from '../../src/renderer.js';
import { loadContent, shutdown, withPage } from '../../src/screenshot.js';
import { DEFAULT_PROJECT_ID } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

function freePort(): Promise<number> {
  return new Promise((done) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => done(port));
    });
  });
}

const fontsDir = join(process.env.FRAMESMITH_HOME!, 'fonts');
mkdirSync(fontsDir, { recursive: true });
copyFileSync(resolve('node_modules/lucide-static/font/lucide.woff2'), join(fontsDir, 'probe.woff2'));
writeFileSync(join(fontsDir, 'registry.json'), JSON.stringify({
  version: 1,
  families: { 'probe face': { family: 'Probe Face', fetchedAt: '', complete: true, faces: [{ family: 'Probe Face', url: 'https://fonts.gstatic.com/s/probeface/a.woff2', file: 'probe.woff2', weight: '400' }] } },
}));

loadPersistedWorkspaces();
ensureDefaultWorkspaceAndProject();
const canvas = createCanvas('fonts', DEFAULT_PROJECT_ID);
canvas.variables = { typography: { body: { fontFamily: 'Probe Face', fontSize: 16 }, display: { fontFamily: 'Probe Face', fontSize: 40 } } };
const glyphs = '\ue585\ue586\ue587';
canvas.root.children = [
  { id: 'by-token', type: 'text', content: glyphs, fontSize: '$display' as unknown as number },
  { id: 'by-default', type: 'text', content: glyphs, fontSize: 40 },
];

/** Each text node as a picture, once the page's fonts are in. */
const pictures = (load: (page: Page) => Promise<unknown>) => withPage(async (page) => {
  await page.setViewport({ width: 1440, height: 900 });
  await load(page);
  await page.evaluate('document.fonts.ready.then(() => true)');
  const shots: string[] = [];
  for (const id of ['by-token', 'by-default']) {
    const node = await page.$(`[data-node-id="${id}"]`);
    shots.push(await node!.screenshot({ encoding: 'base64' }));
  }
  return shots;
});

try {
  const url = `http://127.0.0.1:${await startViewer(await freePort())}/canvas/${canvas.id}/html`;
  const viewer = await pictures((page) => page.goto(url, { waitUntil: 'load' }));

  const { resolved, renderOpts } = await prepareRender(canvas);
  const screenshot = await pictures((page) => loadContent(page, renderToHtml(resolved, 1440, 900, canvas, renderOpts)));
  const bare = await pictures((page) => loadContent(page, renderToHtml(resolved, 1440, 900, canvas)));

  check('control: without its fonts the text looks different', bare.every((shot, i) => shot !== screenshot[i]));
  check("text in a token's face is drawn as in a screenshot", viewer[0] === screenshot[0]);
  check('text with no face of its own is drawn as in a screenshot', viewer[1] === screenshot[1]);
} finally {
  await shutdown();
}

process.exit(allPass ? 0 : 1);
