// Which running viewer an MCP server may link to. Only the standalone viewer
// over the same data folder shows every canvas this server can hold; a viewer
// embedded in another session's server shows that session's canvases only. A
// viewer from before /api/viewer existed cannot say which it is, so it is never
// adopted: a second viewer is harmless, a link to the wrong one is not.

import { realpathSync } from 'node:fs';
import { dataDir } from '../repo-store.js';

export type ViewerKind = 'standalone' | 'embedded';

/** What GET /api/viewer answers. */
export interface ViewerIdentity {
  kind: ViewerKind;
  /** The data folder it reads (~/.framesmith unless FRAMESMITH_HOME moves it). */
  home: string;
}

export function viewerIdentity(kind: ViewerKind): ViewerIdentity {
  const home = dataDir();
  try { return { kind, home: realpathSync(home) }; } catch { return { kind, home }; }
}

async function isOurStandalone(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://localhost:${port}/api/viewer`, { signal: AbortSignal.timeout(1000) });
    if (!res.ok) return false;

    const { kind, home } = await res.json() as Partial<ViewerIdentity>;
    return kind === 'standalone' && home === viewerIdentity(kind).home;
  } catch {
    return false;
  }
}

/** The first of these ports where a standalone viewer over our data folder runs. */
export async function findStandaloneViewer(ports: number[]): Promise<number | null> {
  const found = await Promise.all(ports.map(isOurStandalone));
  return ports[found.indexOf(true)] ?? null;
}
