// The page a reviewer opens (src/review-file.ts): one file, no server, no
// framesmith. They may never have seen a design tool, so there is one way to
// comment (click something, write) and one way out (Send comments).

import type { ReviewData, ReviewScreen } from '../../review-file.js';
import { reviewScript } from '../client/review.js';
import { FAVICON_HTML, icon } from '../components.js';
import { esc, scriptJson } from '../shared.js';
import { COMPONENTS_CSS, themeCss } from '../styles.js';

const REVIEW_CSS = `
  html, body { height: 100%; }
  [hidden] { display: none !important; }
  .review { display: grid; grid-template: auto minmax(0, 1fr) / 232px minmax(0, 1fr) 320px; height: 100vh; }
  .top { grid-column: 1 / -1; display: flex; align-items: center; gap: var(--space-md); min-height: 56px; padding: var(--space-xs) var(--space-md); background: var(--bg-surface); border-bottom: 1px solid var(--border); }
  .top-title { min-width: 0; flex: 1; }
  .top h1 { font-family: var(--family-display); font-size: 18px; font-weight: 600; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .top p { font-size: var(--font-label); color: var(--text-secondary); }
  .top .tablist { border-bottom: none; }

  .screens { overflow-y: auto; padding: var(--space-sm); background: var(--bg-surface); border-right: 1px solid var(--border); display: flex; flex-direction: column; gap: 2px; }
  .screen { display: flex; align-items: center; gap: var(--space-xs); min-height: 36px; padding: 0 var(--space-xs); border: none; border-radius: var(--radius-sm); background: none; color: var(--text-primary); font: inherit; font-weight: 500; text-align: left; cursor: pointer; }
  .screen:hover { background: var(--hover); }
  .screen[aria-current="true"] { background: var(--accent-tint); font-weight: 600; }
  .screen--state { margin-left: var(--space-md); font-weight: 400; color: var(--text-secondary); }
  .screen span:first-child { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .screen-count { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: var(--accent); color: var(--bg-surface); font-size: var(--font-caption); font-weight: 600; line-height: 18px; text-align: center; font-variant-numeric: tabular-nums; }

  .stage { overflow: auto; padding: var(--space-lg); }
  .sheet { position: relative; margin: 0 auto; background: var(--bg-surface); box-shadow: var(--elevation-raised); overflow: hidden; cursor: pointer; }
  .sheet iframe { display: block; border: none; transform-origin: 0 0; }
  .box { position: absolute; pointer-events: none; border: 2px solid var(--accent); border-radius: 4px; }
  .box--hover { border-style: dashed; }
  .pin { position: absolute; width: 24px; height: 24px; margin: -12px 0 0 -12px; border: 2px solid var(--bg-surface); border-radius: 50%; background: var(--accent); color: var(--bg-surface); font: inherit; font-size: var(--font-caption); font-weight: 600; line-height: 1; cursor: pointer; box-shadow: var(--elevation-raised); }

  .panel { display: flex; flex-direction: column; min-height: 0; background: var(--bg-surface); border-left: 1px solid var(--border); }
  .compose { display: flex; flex-direction: column; gap: var(--space-xs); padding: var(--space-md); border-bottom: 1px solid var(--border); }
  .target { display: flex; align-items: center; gap: var(--space-2xs); min-height: 24px; font-size: var(--font-label); color: var(--text-secondary); }
  .target strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-primary); font-weight: 600; }
  .target .btn { height: 24px; width: 24px; }
  textarea, input[type="text"] { width: 100%; padding: var(--space-xs) var(--space-sm); border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--bg-surface); color: var(--text-primary); font: inherit; }
  textarea { min-height: 80px; resize: vertical; }
  ::placeholder { color: var(--text-secondary); opacity: 1; }
  .compose .btn { align-self: flex-end; }
  .btn:disabled { opacity: 0.5; cursor: default; }

  .comments { flex: 1; overflow-y: auto; padding: var(--space-xs) var(--space-md); list-style: none; }
  .comments li { display: flex; gap: var(--space-xs); padding: var(--space-sm) 0; border-bottom: 1px solid var(--border); }
  .comments li:last-child { border-bottom: none; }
  .num { flex-shrink: 0; width: 20px; height: 20px; border-radius: 50%; background: var(--neutral-tint); font-size: var(--font-caption); font-weight: 600; line-height: 20px; text-align: center; }
  .said { flex: 1; min-width: 0; }
  .said p { white-space: pre-wrap; overflow-wrap: anywhere; }
  .about { display: block; max-width: 100%; padding: 0; border: none; background: none; font: inherit; font-size: var(--font-label); color: var(--text-secondary); text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  button.about { cursor: pointer; }
  button.about:hover { color: var(--text-primary); text-decoration: underline; }
  .none { padding: var(--space-lg) 0; color: var(--text-secondary); }

  .send { display: flex; flex-direction: column; gap: var(--space-xs); padding: var(--space-md); border-top: 1px solid var(--border); }
  .send label { font-size: var(--font-label); font-weight: 500; }
  .send .btn--primary { height: 40px; }
  .send-status { font-size: var(--font-label); color: var(--text-secondary); }
  .send-status:empty { display: none; }

  @media (max-width: 960px) {
    .review { grid-template: auto auto minmax(320px, 60vh) auto / minmax(0, 1fr); height: auto; }
    .top { flex-wrap: wrap; }
    .top-title { flex-basis: 100%; }
    .screens { flex-direction: row; border-right: none; border-bottom: 1px solid var(--border); overflow-x: auto; }
    .screen { flex-shrink: 0; min-height: 44px; padding: 0 var(--space-sm); }
    .screen--state { margin-left: 0; }
    .stage { padding: var(--space-sm); }
    .panel { border-left: none; border-top: 1px solid var(--border); }
    .compose .btn, .send .btn { min-height: 44px; }
    textarea, input[type="text"] { font-size: 16px; }
  }`;

const screenRow = (screen: ReviewScreen, i: number): string => `<button type="button" class="screen${screen.state ? ' screen--state' : ''}" data-screen="${i}" aria-current="${i === 0}"><span title="${esc(screen.name)}">${esc(screen.state ? screen.state.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase()) : screen.name)}</span><span class="screen-count" hidden></span></button>`;

export function renderReviewPage(data: ReviewData, fontCss: string): string {
  const n = data.screens.filter((s) => !s.state).length;
  const when = new Date(data.at).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(data.title)} · design review</title>
${FAVICON_HTML}
<style>
  ${fontCss}
  ${themeCss()}
  ${COMPONENTS_CSS}
  ${REVIEW_CSS}
</style>
</head>
<body>
  <div class="review">
    <header class="top">
      <div class="top-title">
        <h1>${esc(data.title)}</h1>
        <p>${n === 1 ? '1 screen' : `${n} screens`} to review, as of ${esc(when)}. Click anything in the design to comment on it.</p>
      </div>
      <div class="tablist" id="sizes" role="tablist" aria-label="Screen size"></div>
    </header>
    <nav class="screens" aria-label="Screens">${data.screens.map(screenRow).join('')}</nav>
    <main class="stage" id="stage" aria-label="Design">
      <div class="sheet" id="sheet">
        <iframe id="design" title="Design" sandbox="allow-same-origin"></iframe>
        <div class="box box--hover" id="hover" hidden></div>
        <div class="box" id="chosen" hidden></div>
        <div id="pins"></div>
      </div>
    </main>
    <aside class="panel" aria-label="Comments">
      <form class="compose" id="compose">
        <div class="target"><span>About</span><strong id="target">the whole screen</strong><button type="button" class="btn btn--ghost btn--icon" id="untarget" aria-label="Comment on the whole screen instead" hidden>${icon('x', 14)}</button></div>
        <textarea id="words" aria-label="Your comment" placeholder="What should change, or what works?"></textarea>
        <button type="submit" class="btn btn--secondary" id="add" disabled>Add comment</button>
      </form>
      <ol class="comments" id="comments"></ol>
      <div class="send">
        <label for="name">Your name</label>
        <input type="text" id="name" autocomplete="name" maxlength="60">
        <button type="button" class="btn btn--primary" id="send" disabled>Send comments</button>
        <button type="button" class="btn btn--ghost" id="copy" disabled>Copy them as text</button>
        <p class="send-status" id="status" role="status"></p>
      </div>
    </aside>
  </div>
  <script type="application/json" id="review">${scriptJson(data)}</script>
  <script>${reviewScript(icon('trash-2', 14))}</script>
</body>
</html>`;
}
