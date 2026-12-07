#!/usr/bin/env node
// Stands in for `codex`, `claude` or a custom command in tests: copied under that
// name by test/fake-cli.ts. Logs what it was given to FAKE_CLI_LOG, then behaves
// as FAKE_CLI_MODE says. Output and exit codes follow what codex 0.160.1 and
// claude 2.1.337 did when run for real, logged in and logged out.
const { spawn } = require('node:child_process');
const { appendFileSync, readdirSync, readFileSync, writeFileSync } = require('node:fs');
const { basename } = require('node:path');

const name = basename(process.argv[1]);
const args = process.argv.slice(2);
const mode = process.env.FAKE_CLI_MODE || 'answer';
const answer = process.env.FAKE_CLI_ANSWER || '';
const log = (entry) => appendFileSync(process.env.FAKE_CLI_LOG, `${JSON.stringify(entry)}\n`);
const sleeper = (options) => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], options).pid;

function say(text, isError) {
  if (name === 'codex') {
    process.stderr.write('OpenAI Codex v0.160.1\n--------\nmodel: fake-codex-model\nprovider: openai\n--------\nuser\nmodel: echoed-from-the-prompt\n');
    if (isError) process.stderr.write(`ERROR: Reconnecting... 5/5\n\u001b[31mERROR: ${text}\u001b[0m\n\n`);
    else {
      writeFileSync(args[args.indexOf('-o') + 1], text);
      process.stderr.write('tokens used\n15,390\n');
    }
  } else if (name === 'claude') {
    const line = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
    line({ type: 'system', subtype: 'init', model: 'fake-claude-model' });
    line({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
    line({ type: 'result', subtype: 'success', is_error: !!isError, result: text });
    line({ type: 'system', subtype: 'post_turn_summary' });
  } else if (isError) process.stderr.write(`${text}\n`);
  else process.stdout.write(text);
  process.exitCode = isError ? 1 : 0;
}

// Print exactly what the test asks for: FAKE_CLI_ANSWER is { stdout?, stderr?, file?, code? }.
function raw() {
  const { stdout = '', stderr = '', file, code = 0 } = JSON.parse(answer);
  if (file !== undefined) writeFileSync(args[args.indexOf('-o') + 1], file);
  process.stderr.write(stderr);
  process.stdout.write(stdout);
  process.exitCode = code;
}

if (mode === 'deaf') {
  log({ name });
  process.exit(3);
}

let input = '';
process.stdin.setEncoding('utf-8').on('data', (d) => { input += d; }).on('end', () => {
  const children = mode === 'hang' || mode === 'leftover' ? [sleeper({ stdio: 'inherit' })] : [];
  if (mode === 'escaped') children.push(sleeper({ stdio: 'inherit', detached: true }));
  log({
    name, self: process.argv[1], args, input, cwd: process.cwd(), pid: process.pid, children,
    files: readdirSync('.').sort().map((file) => ({ file, base64: readFileSync(file, 'base64') })),
    keys: ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY'].filter((key) => key in process.env),
    path: process.env.PATH,
  });

  if (mode === 'answer') say(answer);
  else if (mode === 'error') say(answer, true);
  else if (mode === 'raw') raw();
  else if (mode === 'crash') process.kill(process.pid, 'SIGTERM');
  else if (mode === 'leftover' || mode === 'escaped') { say(answer); process.exit(); }
  else if (mode === 'flood') setInterval(() => { process.stdout.write('x'.repeat(1e6)); process.stderr.write('y'.repeat(1e6)); }, 1);
  else setTimeout(() => {}, 60000); // hang
});
