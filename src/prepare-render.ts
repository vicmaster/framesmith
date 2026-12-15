import { expandTree } from './expand.js';
import { bodyFontFamilyFromTokens, ensureFontsForRender, type ResolveOptions } from './fonts.js';
import type { RenderOptions } from './renderer.js';
import type { Canvas, SceneNode } from './types.js';
import { getCanvasTokens } from './workspaces.js';

export interface PreparedRender {
  resolved: SceneNode;
  renderOpts: RenderOptions;
  fontWarnings: string[];
}

/** Phase 16 Slice A — the step before every render of a canvas, in the tools
 * and in the viewer, so a person reviewing sees what the agent checked: merge
 * tokens, resolve $refs, and run the font backstop so any referenced family
 * renders in its real face (cache-first; resolution failure degrades to the
 * fallback stack + a warning, never a render failure). */
export async function prepareRender(canvas: Canvas, theme?: 'light' | 'dark', fontOpts?: ResolveOptions): Promise<PreparedRender> {
  const merged = getCanvasTokens(canvas);
  // Phase 32 slice B — instances expanded, then resolved: one tree.
  const resolved = expandTree(canvas.root, canvas, merged, { theme }).root;
  const { extraFonts, warnings } = await ensureFontsForRender(resolved, canvas, merged, fontOpts);
  return { resolved, renderOpts: { extraFonts, bodyFontFamily: bodyFontFamilyFromTokens(merged) }, fontWarnings: warnings };
}
