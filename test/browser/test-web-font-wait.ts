import '../env.js';
// A face registered by URL (set_fonts) must be loaded before a render is
// captured or measured. setContent resolves at domcontentloaded, before the
// font downloads, so captures showed the fallback face (found in the
// 2026-12-10 landing-page experiment: Big Shoulders Display rendered as Times).
// A local server serves a real woff2 after a delay; no external network.
//
// Usage: npx tsx test/browser/test-web-font-wait.ts

import { createServer, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import { withPage, loadContent, computeLayout, shutdown, FONT_WAIT_MS } from '../../src/screenshot.js';
import { renderToHtml } from '../../src/renderer.js';
import type { Canvas, SceneNode } from '../../src/types.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const font = readFileSync(resolve('node_modules/lucide-static/font/lucide.woff2'));
const DELAY_MS = 800;
const server: Server = createServer((req, res) => {
  if (req.url === '/never.woff2') return; // never answers
  setTimeout(() => {
    res.writeHead(200, { 'content-type': 'font/woff2', 'access-control-allow-origin': '*' });
    res.end(font);
  }, DELAY_MS);
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const page = (url: string) => `<!DOCTYPE html><html><head><style>
@font-face { font-family: "Probe Web"; src: url("${url}") format("woff2"); font-display: swap; }
</style></head><body><p style="font-family: 'Probe Web', serif">probe</p></body></html>`;
const loaded = `document.fonts.check('16px "Probe Web"')`;

try {
  // The old path: setContent alone captures before the font arrives.
  const before = await withPage(async (p) => {
    await p.setContent(page(`${base}/a.woff2`), { waitUntil: 'domcontentloaded' });
    return p.evaluate(loaded);
  });
  check('control: setContent alone leaves the web font unloaded', before === false);

  const after = await withPage(async (p) => {
    await loadContent(p, page(`${base}/b.woff2`));
    return p.evaluate(loaded);
  });
  check('loadContent waits until the web font is loaded', after === true);

  // A font that never arrives must not hang the render.
  const t0 = Date.now();
  await withPage((p) => loadContent(p, page(`${base}/never.woff2`)));
  const waited = Date.now() - t0;
  check(`a font that never arrives gives up after about ${FONT_WAIT_MS} ms`, waited >= FONT_WAIT_MS - 200 && waited < FONT_WAIT_MS + 5_000, `${waited} ms`);

  // End to end through the renderer: a canvas font registered by URL changes
  // the measured layout (the icon font's glyphs are not the fallback's).
  const root = (family: string): SceneNode => ({
    id: 'doc', type: 'document', children: [
      { id: 't', type: 'text', content: '\ue585\ue586\ue587', fontSize: 40, fontFamily: family, lineHeight: 1, width: 'fit-content' },
    ],
  });
  const canvas = (r: SceneNode): Canvas => ({
    id: 'c', name: 'c', projectId: 'p', createdAt: '', lastModified: '', root: r, variables: {}, components: {},
    fonts: [{ family: 'Probe Web', url: `${base}/c.woff2` }],
  });
  const widthOf = async (family: string) => {
    const rects = await computeLayout(renderToHtml(root(family), 900, 300, canvas(root(family))), undefined, 3, { width: 900, height: 300 });
    const find = (list: typeof rects): number | undefined => {
      for (const r of list) {
        if (r.nodeId === 't') return r.width;
        const w = find(r.children ?? []);
        if (w !== undefined) return w;
      }
      return undefined;
    };
    return find(rects);
  };
  const web = await widthOf('Probe Web');
  const fallback = await widthOf('serif');
  check('a URL font is applied when layout is measured', web !== undefined && fallback !== undefined && Math.abs(web - fallback) > 1, `web ${web} vs fallback ${fallback}`);
} finally {
  server.close();
  await shutdown();
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
