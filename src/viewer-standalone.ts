#!/usr/bin/env node

/**
 * Standalone canvas viewer — runs independently of the MCP server.
 *
 * Usage:
 *   framesmith-viewer              # auto-pick port starting at 3001
 *   framesmith-viewer 3004         # use a specific port
 *   FRAMESMITH_VIEWER_PORT=3004 framesmith-viewer
 *
 * This watches ~/.framesmith/ for changes and serves them via the same viewer
 * UI, showing the global store plus every repo bound with `canvas_bind`
 * (registered in registry.json). Started inside a repo that holds designs, a
 * fresh clone included, it registers that repo and opens on it. Run it in a terminal tab and it stays alive
 * regardless of whether a Claude Code session is active.
 */

import { loadGlobalAndRegisteredRepos, watchAggregateSources } from './aggregate.js';
import { detectBinding, migrateLegacyHome, projectStartDir, readRegistry, readWorkspaceFile, registerRepo } from './repo-store.js';
import { listCanvases } from './scene-graph.js';
import { startViewer, getViewerUrl } from './viewer.js';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { mkdirSync } from 'node:fs';

// Match the env-overridable data dir scene-graph.ts uses, so FRAMESMITH_HOME
// relocates the watcher too.
const DATA_DIR = process.env.FRAMESMITH_HOME ?? process.env.CANVAS_MCP_HOME ?? join(homedir(), '.framesmith');
const CANVAS_DIR = join(DATA_DIR, 'canvases');

/** Register the repo the viewer was started in, as a server started there does,
 * and return its project ids. Empty outside a repo that holds designs. */
function registerCurrentRepo(): string[] {
  const binding = detectBinding(projectStartDir());
  if (!binding) return [];

  const workspace = readWorkspaceFile(binding.dir);
  if (!workspace) {
    console.error(`${join(binding.dir, 'workspace.json')} cannot be read, so this repo's canvases are not shown.`);
    return [];
  }
  registerRepo(binding.dir);
  return workspace.projects.map((p) => p.id);
}

async function main() {
  // Migrate the pre-rebrand global store before anything creates the new dir.
  migrateLegacyHome();

  // Ensure directory exists
  mkdirSync(CANVAS_DIR, { recursive: true });

  const repoProjects = registerCurrentRepo();

  // Load the global store plus every registered repo's `.framesmith/` (read-only).
  loadGlobalAndRegisteredRepos();
  const withCanvases = new Set(listCanvases().filter((c) => !c.archived).map((c) => c.projectId));
  const startProject = repoProjects.find((id) => withCanvases.has(id)) ?? repoProjects[0];

  // Determine port
  const portArg = process.argv[2];
  const port = portArg
    ? parseInt(portArg, 10)
    : parseInt(process.env.FRAMESMITH_VIEWER_PORT ?? process.env.CANVAS_VIEWER_PORT ?? '0', 10);

  // Start HTTP viewer
  await startViewer(port, { kind: 'standalone', startProject });

  const url = getViewerUrl();
  const repoDirs = readRegistry();
  console.log(`\n  Framesmith Viewer is running at: ${url}\n`);
  console.log(`  Watching ${DATA_DIR} for changes...`);
  for (const dir of repoDirs) console.log(`  Watching bound repo ${dir} for changes...`);
  console.log(`\n  Press Ctrl+C to stop.\n`);

  // Re-aggregate on any change to ANY source: global canvases, registry.json,
  // and every bound repo's .framesmith/ (a repo bound while the viewer runs
  // starts updating live too — its watcher attaches on the registry reload).
  watchAggregateSources(DATA_DIR, ({ repos, canvases }) => {
    console.log(`  Reloaded: ${canvases} canvas(es) from ${repos} bound repo(s) + the global store`);
  });

  // Keep process alive
  process.on('SIGINT', () => {
    console.log('\nShutting down viewer...');
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    process.exit(0);
  });
}

main().catch((err) => {
  console.error('Failed to start canvas viewer:', err);
  process.exit(1);
});
