// Fake `codex`, `claude` and custom command for tests: real programs on a PATH of
// their own, so nothing a test does can reach the real CLIs.
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface FakeRun {
  name: string;
  /** The file that ran. */
  self: string;
  args: string[];
  input: string;
  cwd: string;
  pid: number;
  children: number[];
  files: { file: string; base64: string }[];
  keys: string[];
  path: string;
}

const source = fileURLToPath(new URL('./fixtures/fake-cli.cjs', import.meta.url));

export function installFake(dir: string, name: string): string {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, name);
  copyFileSync(source, path);
  chmodSync(path, 0o755);
  return path;
}

/** A folder holding only `node`, which the fakes need to start. */
export function nodeOnlyPath(dir: string): string {
  mkdirSync(dir, { recursive: true });
  symlinkSync(process.execPath, join(dir, 'node'));
  return dir;
}

export function fakeRuns(log: string): FakeRun[] {
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf-8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

export const clearRuns = (log: string) => rmSync(log, { force: true });

export function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

export async function until(condition: () => boolean, ms = 10_000): Promise<boolean> {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (condition()) return true;
    await new Promise((done) => setTimeout(done, 20));
  }
  return condition();
}
