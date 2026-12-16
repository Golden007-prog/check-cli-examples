import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { checkExamples, loadSnapshots, parseHelp } from '../skills/check-cli-examples/scripts/check.mjs';

const file = name => fileURLToPath(new URL('../skills/check-cli-examples/examples/' + name, import.meta.url));
const script = fileURLToPath(new URL('../skills/check-cli-examples/scripts/check.mjs', import.meta.url));
const data = await loadSnapshots(file('snapshots.json'));
const audit = text => checkExamples(text, data);
const fenced = text => ['```sh', text, '```'].join('\n');

test('check a working README including alias, end-of-options, quotes and root flags', async () => {
  const report = audit(await readFile(file('clean.md'), 'utf8'));
  assert.equal(report.examples, 4);
  assert.deepEqual(report.findings, []);
});
test('line-accurate findings distinguish unlisted, other scope, unknown group, missing snapshot and dynamic shell', async () => {
  const report = audit(await readFile(file('quickstart.md'), 'utf8'));
  assert.equal(report.examples, 8);
  assert.deepEqual(report.findings.map(f => [f.line, f.code, f.status]), [
    [6, 'option-not-shown', 'unlisted'], [7, 'option-not-shown', 'review'],
    [8, 'command-not-shown', 'review'], [9, 'missing-snapshot', 'review'], [10, 'shell-syntax', 'review'],
  ]);
  assert.match(report.findings[1].detail, /list-help.txt:4/);
});
test('an option appearing in prose or a description is never treated as a declaration', () => {
  const help = 'Examples:\n  fern --ghost\nOptions:\n  --real     Use --old for historic builds\n';
  assert.deepEqual([...parseHelp(help).flags.keys()], ['--real']);
});
test('quoted data is lexical only and advanced shell/short bundles receive review', () => {
  for (const text of ['fern render `danger`', 'fern render "$HOME"', 'fern render a && other',
    'fern render *.md', 'fern render --output', 'fern render -abc', "fern render 'unfinished", 'fern render --output --format']) {
    const report = audit(fenced(text));
    assert.equal(report.findings[0].status, 'review', text);
  }
});
test('suppress unrelated languages and comments, and preserve CRLF line numbers', () => {
  const sample = ['<!--', '`fern render --dropped`', '-->', '```text', 'fern render --dropped', '```',
    'Use `fern list --bogus` now.'].join('\r\n');
  const report = audit(sample);
  assert.equal(report.examples, 1);
  assert.equal(report.findings[0].line, 7);
});
test('no snippets and no option section are reported as unknown', () => {
  assert.equal(audit('Nothing here').findings[0].code, 'no-examples');
  const partial = { program: 'fern', version: '1', scopes: new Map([['', { ...parseHelp('Usage: fern'), file: 'root.txt' }]]) };
  assert.equal(checkExamples(fenced('fern --unknown'), partial).findings[0].status, 'review');
});
test('CLI runs from an unrelated directory and returns documented exit codes', () => {
  const args = [script, '--docs', file('clean.md'), '--snapshots', file('snapshots.json'), '--json'];
  const clean = execFileSync(process.execPath, args, { encoding: 'utf8', cwd: fileURLToPath(new URL('..', import.meta.url)) });
  assert.equal(JSON.parse(clean).examples, 4);
  assert.equal(spawnSync(process.execPath, [script, '--docs', file('quickstart.md'), '--snapshots', file('snapshots.json')]).status, 1);
  assert.equal(spawnSync(process.execPath, [script, '--docs']).status, 2);
});

test('a required =... value applies to all aliases and preserves subcommand scope', () => {
  const help = [
    'Options:',
    '  -p, --profile=...    Select a profile',
    '  --color[=...]        Choose a color mode',
    '  --quiet              See --profile=... for profiles',
    'Commands:',
    '  render               Render a document',
  ].join('\n');
  const scopes = new Map(data.scopes);
  scopes.set('', { ...parseHelp(help), file: 'root.txt' });
  const report = checkExamples(fenced([
    'fern -p',
    'fern --profile',
    'fern --profile staging render --format plain',
    'fern --profile=staging render --format plain',
    'fern --color',
    'fern --quiet',
    'fern -p staging render --old',
  ].join('\n')), { ...data, scopes });
  assert.deepEqual(report.findings.map(f => [f.line, f.status, f.code, f.token, f.scope]), [
    [2, 'review', 'option-argument', '-p', 'fern'],
    [3, 'review', 'option-argument', '--profile', 'fern'],
    [6, 'review', 'optional-value', '--color', 'fern'],
    [8, 'unlisted', 'option-not-shown', '--old', 'fern render'],
  ]);
});

test('Node help marks missing values for --env-file and -e without running examples', () => {
  const help = execFileSync(process.execPath, ['--help'], { encoding: 'utf8' });
  const scopes = new Map([['', { ...parseHelp(help), file: 'node-help.txt' }]]);
  const markdown = fenced([
    'node --env-file',
    'node --env-file=.env app.js',
    'node -e',
    'node --eval "42"',
    'node --version',
  ].join('\n'));
  const report = checkExamples(markdown, { program: 'node', version: process.version, scopes });
  assert.equal(report.examples, 5);
  assert.deepEqual(report.findings.map(f => [f.line, f.status, f.code, f.token]), [
    [2, 'review', 'option-argument', '--env-file'],
    [4, 'review', 'option-argument', '-e'],
  ]);
});
