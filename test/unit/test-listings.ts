// Phase 37 slice D: framesmith listed where people look. Checks server.json (the
// official MCP registry) against the registry's own schema (a copy in
// test/fixtures) and against package.json, and checks the Claude plugin
// (.claude-plugin/marketplace.json, plugin/.claude-plugin/plugin.json): that it
// runs exactly the server the installer writes, carries the package's version,
// and holds no skill, hook, agent or command, so it adds nothing only Claude gets.
//
// Usage: npx tsx test/unit/test-listings.ts

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLAUDE_PLUGIN_INSTALL, SERVER_ARGS, SERVER_COMMAND } from '../../src/install.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && extra ? ` — ${extra}` : ''}`);
}

type Json = Record<string, unknown>;
const read = (path: string): Json => JSON.parse(readFileSync(path, 'utf-8')) as Json;

const pkg = read('package.json') as { name: string; version: string; mcpName?: string };

// --- server.json ---
interface Schema { $id: string; definitions: Record<string, { properties: Record<string, { maxLength?: number; pattern?: string }>; required?: string[] }> }
const schema = read('test/fixtures/server.schema.json') as unknown as Schema;
const server = read('server.json') as {
  $schema: string; name: string; description: string; version: string; title?: string;
  packages: { registryType: string; identifier: string; version: string; transport: { type: string }; environmentVariables?: Json[] }[];
};
const detail = schema.definitions.ServerDetail;
const pkgDef = schema.definitions.Package;
const inputKeys = new Set([...Object.keys(schema.definitions.Input.properties), 'name']);

check('server.json names the schema the test checks it against', server.$schema === schema.$id, `${server.$schema} / ${schema.$id}`);
check('server.json has every field the schema requires', (detail.required ?? []).every((k) => k in server), JSON.stringify(detail.required));
check('…and no field the schema does not know', Object.keys(server).every((k) => k in detail.properties), Object.keys(server).filter((k) => !(k in detail.properties)).join(', '));
check('name matches the registry pattern', new RegExp(detail.properties.name.pattern ?? '.').test(server.name));
check(`description fits the registry's ${detail.properties.description.maxLength} characters`, server.description.length <= (detail.properties.description.maxLength ?? 100), `${server.description.length}`);
check('name is package.json mcpName (how the registry checks npm ownership)', server.name === pkg.mcpName && server.name === 'io.github.vicmaster/framesmith', `${server.name} / ${pkg.mcpName}`);
check('server.json version is the package version', server.version === pkg.version, `${server.version} / ${pkg.version}`);

const npm = server.packages[0];
check('one npm package, run over stdio', server.packages.length === 1 && npm.registryType === 'npm' && npm.transport.type === 'stdio');
check('…named and versioned as package.json', npm.identifier === pkg.name && npm.version === pkg.version, `${npm.identifier}@${npm.version}`);
check('…with every package field the schema requires', (pkgDef.required ?? []).every((k) => k in npm) && Object.keys(npm).every((k) => k in pkgDef.properties));

const reference = readFileSync('docs/REFERENCE.md', 'utf-8');
const env = npm.environmentVariables ?? [];
check('environment variables use only fields the schema knows', env.every((v) => Object.keys(v).every((k) => inputKeys.has(k))));
check('…all optional (framesmith runs with none)', env.length > 0 && env.every((v) => v.isRequired === false));
check('…and each is documented in docs/REFERENCE.md', env.every((v) => reference.includes(`\`${String(v.name)}\``)), env.map((v) => v.name).join(', '));
check('API keys are marked secret', env.filter((v) => /API_KEY$/.test(String(v.name))).every((v) => v.isSecret === true));

// --- Claude plugin ---
const marketplace = read('.claude-plugin/marketplace.json') as { name: string; owner?: { name?: string }; plugins: { name: string; source: string; description?: string }[] };
check('marketplace.json has a name, an owner and one plugin', !!marketplace.name && !!marketplace.owner?.name && marketplace.plugins.length === 1);
const entry = marketplace.plugins[0];
const pluginDir = entry.source.replace(/^\.\//, '');
check('the plugin lives in its own folder, not the repo root', pluginDir === 'plugin' && existsSync(join(pluginDir, '.claude-plugin', 'plugin.json')),
  'a .mcp.json at the root would also be this repo\'s project MCP config');

const plugin = read(join(pluginDir, '.claude-plugin', 'plugin.json')) as { name: string; version?: string; mcpServers?: Record<string, { command: string; args: string[]; env?: Json }> };
check('plugin and marketplace entry share the name "framesmith"', plugin.name === 'framesmith' && entry.name === 'framesmith');
check('plugin version is the package version', plugin.version === pkg.version, `${plugin.version} / ${pkg.version}`);
const mcp = plugin.mcpServers?.framesmith;
// Anthropic's directory blocks a launcher that runs a package without an exact
// version, so the plugin pins the release it ships with (the installer and the
// README keep the bare name, which follows new releases).
const pinned = [...SERVER_ARGS.slice(0, -1), `${SERVER_ARGS[SERVER_ARGS.length - 1]}@${pkg.version}`];
check('the plugin runs the installer\'s server pinned to this version (`npx -y framesmith@<version>`)',
  mcp?.command === SERVER_COMMAND && JSON.stringify(mcp.args) === JSON.stringify(pinned) && Object.keys(plugin.mcpServers ?? {}).length === 1, JSON.stringify(mcp?.args));
check('the plugin passes no environment (the directory flags credentials from the user\'s machine)', !mcp?.env);
const extras = readdirSync(pluginDir).filter((f) => f !== '.claude-plugin' && f !== 'README.md');
check('the plugin carries no skill, hook, agent or command (only its manifest and README)', extras.length === 0, extras.join(', '));
const readme = readFileSync(join(pluginDir, 'README.md'), 'utf-8').replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
check('the plugin README has the 40 words outside code the directory requires', readme.split(/\s+/).filter(Boolean).length >= 40);
check('…and says what it sends where (fonts, the browser download, the optional AI providers)',
  /Google Fonts/.test(readme) && /Chrome for Testing/.test(readme) && /Anthropic|OpenAI/.test(readme));
check('the plugin declares its licence', (plugin as { license?: string }).license === 'MIT');
// The directory takes a square PNG of 512 to 2048 px, under 2 MB, at
// .claude-plugin/icon.png. Designed in framesmith: .framesmith/releases/plugin-icon.json.
const icon = readFileSync(join(pluginDir, '.claude-plugin', 'icon.png'));
const [iconW, iconH] = [icon.readUInt32BE(16), icon.readUInt32BE(20)];
check('the plugin icon is a square PNG of 512 to 2048 px, under 2 MB',
  icon.subarray(1, 4).toString() === 'PNG' && iconW === iconH && iconW >= 512 && iconW <= 2048 && icon.length < 2_000_000, `${iconW}x${iconH}, ${icon.length} bytes`);
check('the installer\'s plugin command names this marketplace and plugin', CLAUDE_PLUGIN_INSTALL === `claude plugin install ${plugin.name} --marketplace vicmaster/framesmith` && marketplace.name === 'framesmith');

const install = readFileSync('docs/INSTALL.md', 'utf-8');
check('docs/INSTALL.md gives the plugin install command', install.includes(CLAUDE_PLUGIN_INSTALL));

console.log(allPass ? '\nAll listings checks passed.' : '\nSome listings checks FAILED.');
process.exit(allPass ? 0 : 1);
