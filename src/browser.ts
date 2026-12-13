// Phase 37 slice A: framesmith depends on puppeteer-core, which never downloads
// a browser on install. This finds one: an explicit path, then a Chrome, Chrome
// for Testing, Chromium or Edge installed where each OS puts it, then a browser
// framesmith downloaded earlier, then Puppeteer's cache. Only when all of those
// come up empty does the first render download Chrome, once, into
// ~/.framesmith/browsers/, away from the cache disk pressure evicts.

import { accessSync, constants, existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import puppeteer, { type Browser, type LaunchOptions } from 'puppeteer-core';
import { Browser as BrowserName, detectBrowserPlatform, getInstalledBrowsers, install } from '@puppeteer/browsers';
import { PUPPETEER_REVISIONS } from 'puppeteer-core/internal/revisions.js';

/** A place framesmith looks for a browser: what it is, and where. */
export interface Place {
  label: string;
  path: string;
  /** Found in a download cache, which can be emptied: never worth pinning in a client config. */
  cache?: true;
}

/** What the search reads from the machine, so each step can be faked in tests. */
export interface SearchDeps {
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  home: string;
  framesmithHome: string;
  isExecutable: (path: string) => boolean;
  /** The Chrome binaries in a Puppeteer-layout cache folder, newest first. */
  cached: (cacheDir: string) => Promise<string[]>;
}

/** The browser found, or every place tried. `explicit` is set when an env
 * var named a path that is not a browser: a choice the user made never falls
 * through to another browser. */
export type Search =
  | { found: Place; tried: Place[] }
  | { found: null; tried: Place[]; explicit?: Place };

/** The env vars that name a browser, in the order they win. PUPPETEER_EXECUTABLE_PATH
 * is read explicitly because MCP clients often start servers with a minimal env. */
export const BROWSER_ENV_VARS = ['FRAMESMITH_CHROME_PATH', 'PUPPETEER_EXECUTABLE_PATH'] as const;

export const FIXES =
  'Fixes:\n' +
  '  1. Install Google Chrome (https://www.google.com/chrome/), then restart your MCP client.\n' +
  '  2. Or set FRAMESMITH_CHROME_PATH to a Chrome, Chromium or Edge binary in the MCP server\'s env config. ' +
  'MCP clients often start servers with a minimal env, so set it there, not in your shell profile.';

/** Where framesmith keeps a Chrome it downloaded. */
export function browsersDir(framesmithHome = defaultFramesmithHome()): string {
  return join(framesmithHome, 'browsers');
}

function defaultFramesmithHome(): string {
  return process.env.FRAMESMITH_HOME ?? process.env.CANVAS_MCP_HOME ?? join(homedir(), '.framesmith');
}

/** The browsers installed where each OS puts them, in the order they are tried:
 * Chrome, Chrome for Testing, Chromium, Edge. */
export function installedPlaces(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): Place[] {
  if (platform === 'darwin') {
    const app = (name: string, binary = name): string[] => [
      `/Applications/${name}.app/Contents/MacOS/${binary}`,
      join(home, 'Applications', `${name}.app`, 'Contents', 'MacOS', binary),
    ];
    return [
      ...app('Google Chrome').map((path) => ({ label: 'Google Chrome', path })),
      ...app('Google Chrome for Testing').map((path) => ({ label: 'Chrome for Testing', path })),
      ...app('Chromium').map((path) => ({ label: 'Chromium', path })),
      ...app('Microsoft Edge').map((path) => ({ label: 'Microsoft Edge', path })),
    ];
  }

  if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter((r): r is string => !!r);
    const under = (label: string, ...rel: string[]): Place[] => roots.map((root) => ({ label, path: join(root, ...rel) }));
    return [
      ...under('Google Chrome', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      ...under('Chromium', 'Chromium', 'Application', 'chrome.exe'),
      ...under('Microsoft Edge', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ];
  }

  // Linux and the other Unixes. The real binary comes before the /usr/bin
  // launcher: those launchers are shell scripts that need readlink and dirname
  // on PATH, and MCP clients may start the server with a minimal PATH.
  const at = (label: string, paths: string[]): Place[] => paths.map((path) => ({ label, path }));
  return [
    ...at('Google Chrome', ['/opt/google/chrome/chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable']),
    ...at('Chromium', ['/usr/lib/chromium/chromium', '/usr/lib/chromium-browser/chromium-browser', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium']),
    ...at('Microsoft Edge', ['/opt/microsoft/msedge/msedge', '/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable']),
  ];
}

/** Walk every place in order and stop at the first browser. */
export async function searchBrowser(deps: SearchDeps): Promise<Search> {
  const tried: Place[] = [];

  for (const name of BROWSER_ENV_VARS) {
    const path = deps.env[name];
    if (!path) continue;

    const place = { label: name, path };
    tried.push(place);
    if (deps.isExecutable(path)) return { found: place, tried };
    return { found: null, tried, explicit: place };
  }

  for (const place of installedPlaces(deps.platform, deps.env, deps.home)) {
    tried.push(place);
    if (deps.isExecutable(place.path)) return { found: place, tried };
  }

  const caches: Place[] = [
    { label: 'framesmith\'s downloaded Chrome', path: browsersDir(deps.framesmithHome) },
    { label: 'Puppeteer\'s cache', path: deps.env.PUPPETEER_CACHE_DIR || join(deps.home, '.cache', 'puppeteer') },
  ];
  for (const cache of caches) {
    tried.push(cache);
    const binary = (await deps.cached(cache.path)).find((p) => deps.isExecutable(p));
    if (binary) return { found: { label: cache.label, path: binary, cache: true }, tried };
  }

  return { found: null, tried };
}

function isExecutable(path: string): boolean {
  try {
    if (!statSync(path).isFile()) return false;
    if (process.platform !== 'win32') accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function cachedChromes(cacheDir: string): Promise<string[]> {
  if (!existsSync(cacheDir)) return [];
  try {
    const installed = await getInstalledBrowsers({ cacheDir });
    return installed
      .filter((b) => b.browser === BrowserName.CHROME)
      .sort((a, b) => b.buildId.localeCompare(a.buildId, undefined, { numeric: true }))
      .map((b) => b.executablePath);
  } catch {
    return [];
  }
}

export function systemDeps(): SearchDeps {
  return {
    env: process.env,
    platform: process.platform,
    home: homedir(),
    framesmithHome: defaultFramesmithHome(),
    isExecutable,
    cached: cachedChromes,
  };
}

/** The Chrome build this puppeteer-core release was made for. */
export const CHROME_BUILD = PUPPETEER_REVISIONS.chrome;

export interface DownloadOptions {
  /** Another host for the archive (tests serve one locally). */
  baseUrl?: string;
  log?: (line: string) => void;
}

export interface Download {
  path: string;
  megabytes: number;
  seconds: number;
}

/** Download the Chrome build puppeteer-core was made for into `dir`. */
export async function downloadChrome(dir: string, options: DownloadOptions = {}): Promise<Download> {
  const platform = detectBrowserPlatform();
  if (!platform) throw new Error(`Chrome for Testing has no download for this platform (${process.platform} ${process.arch}).`);

  const log = options.log ?? ((line: string) => console.error(line));
  const started = Date.now();
  let total = 0;
  let nextQuarter = 1;
  log(`framesmith: no browser found, so downloading Chrome ${CHROME_BUILD} (about 200 MB) into ${dir}. ` +
    'This happens once and usually takes a minute or two; later renders use it.');

  const installed = await install({
    browser: BrowserName.CHROME,
    buildId: CHROME_BUILD,
    cacheDir: dir,
    platform,
    baseUrl: options.baseUrl,
    retry: 2,
    downloadProgressCallback: (done, size) => {
      total = size;
      if (size > 0 && done / size >= nextQuarter / 4) {
        log(`framesmith: Chrome download ${nextQuarter * 25}%`);
        nextQuarter++;
      }
    },
  });

  const download = {
    path: installed.executablePath,
    megabytes: Math.round(total / 1e6),
    seconds: Math.round((Date.now() - started) / 1000),
  };
  log(`framesmith: Chrome is ready at ${download.path}`);
  return download;
}

/** A note for the result of the render that downloaded Chrome, taken once. */
let downloadNote: string | null = null;

export function takeDownloadNote(): string | null {
  const note = downloadNote;
  downloadNote = null;
  return note;
}

/** One download at a time: renders that need it meanwhile wait for the same one. */
let downloading: Promise<Download> | null = null;

/** The message for a search that found nothing (and a download that failed, if one ran). */
export function notFoundMessage(search: Search, failed?: { dir: string; error: string }): string {
  if (search.found) return '';
  if (search.explicit) {
    return `Failed to launch Chrome for rendering: ${search.explicit.label} is set to ${search.explicit.path}, ` +
      'which is not an executable file.\n' +
      `Point it at a Chrome, Chromium or Edge binary, or remove it to let framesmith find an installed browser.`;
  }

  const unset = BROWSER_ENV_VARS.map((name) => `  - ${name} (not set)`);
  const places = search.tried.map((p) => `  - ${p.label}: ${p.path}`);
  return 'Failed to launch Chrome for rendering: no browser found.\n' +
    `Looked in, in order:\n${[...unset, ...places].join('\n')}\n` +
    (failed ? `Downloading Chrome into ${failed.dir} failed: ${failed.error}\n` : '') +
    FIXES;
}

/** Find a browser to render with, downloading Chrome once if none is found. */
export async function findBrowser(
  deps: SearchDeps = systemDeps(),
  download: (dir: string) => Promise<Download> = downloadChrome,
): Promise<Place> {
  const search = await searchBrowser(deps);
  if (search.found) return search.found;
  if (search.explicit) throw new Error(notFoundMessage(search));

  const dir = browsersDir(deps.framesmithHome);
  if (!downloading) {
    const next = download(dir);
    downloading = next;
    next.then(
      (d) => {
        downloadNote = `Browser: no Chrome, Chromium or Edge was installed, so framesmith downloaded Chrome ` +
          `(${d.megabytes} MB, ${d.seconds}s) into ${dir}. This happened once; later renders use it.`;
      },
      () => {},
    ).finally(() => { if (downloading === next) downloading = null; });
  }

  try {
    const done = await downloading;
    return { label: 'framesmith\'s downloaded Chrome', path: done.path, cache: true };
  } catch (err) {
    throw new Error(notFoundMessage(search, { dir, error: err instanceof Error ? err.message : String(err) }));
  }
}

/** Launch a headless browser framesmith found. Every launch goes through here:
 * puppeteer-core has no browser of its own to fall back to. */
export async function launchChrome(options: LaunchOptions = {}): Promise<Browser> {
  const { path } = await findBrowser();
  return puppeteer.launch({ headless: true, ...options, executablePath: path });
}
