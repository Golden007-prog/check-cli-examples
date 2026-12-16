import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const word = /^[a-zA-Z0-9][\w.-]*$/;
const usage = 'node check.mjs --docs README.md --snapshots snapshots.json [--json]';

export function parseHelp(help) {
  const flags = new Map(), children = new Map();
  let section = '', optionSection = false, partialOptions = false;
  for (const [index, raw] of help.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/).entries()) {
    const text = raw.trim();
    if (/^[\w -]+:$/.test(text)) {
      section = /^(?:(?:global|local|available|additional) )?(?:options|flags):$/i.test(text) ? 'flags'
        : /^(?:(?:available|additional) )?(?:commands|subcommands):$/i.test(text) ? 'commands' : '';
      if (section === 'flags') optionSection = true;
      continue;
    }
    const label = text.split(/\s{2,}|\t/)[0];
    if (section === 'commands') {
      const names = /^([\w.-]+)((?:\s*[,|]\s*[\w.-]+)*)$/.exec(label);
      if (names) {
        for (const name of label.split(/\s*[,|]\s*/)) children.set(name, { name: names[1], line: index + 1 });
      }
    }
    if (section !== 'flags' || !/^-/.test(label)) continue;
    if (/--\[[^\]]+\]/.test(label)) partialOptions = true;
    const matches = Array.from(label.matchAll(/(?:^|[ ,|/])(--[a-zA-Z0-9][\w-]*|-[a-zA-Z0-9])(?=$|[ ,|/=<[])/g));
    // Node uses --flag=... for required values and --flag[=...] for optional ones.
    const takesValue = /(?:\s|=)(?:<[^>]+>|[A-Z][\w.-]*)(?:\s|$)/.test(label) ||
      /=\.{3}(?=$|[ ,|/])/.test(label);
    const optionalValue = /\[.+\]/.test(label);
    for (const match of matches) flags.set(match[1], { line: index + 1, takesValue, optionalValue });
  }
  return { flags, children, optionSection, partialOptions };
}

export async function loadSnapshots(file) {
  const map = JSON.parse(await readFile(file, 'utf8'));
  if (typeof map?.program !== 'string' || !word.test(map.program) || typeof map.version !== 'string' || !map.version.trim() || !Array.isArray(map.commands)) {
    throw new Error('A snapshot map needs a program, version and commands array.');
  }
  const scopes = new Map();
  for (const record of map.commands) {
    if (!Array.isArray(record.path) || !record.path.every(s => typeof s === 'string' && word.test(s)) ||
        typeof record.file !== 'string' || !record.file.endsWith('.txt') || !/^[\w.-]+$/.test(record.file)) {
      throw new Error('Each record needs a command path array and sibling .txt help filename.');
    }
    const key = record.path.join(' ');
    if (scopes.has(key)) throw new Error('Duplicate help scope: ' + key);
    const source = await readFile(resolve(dirname(file), record.file), 'utf8');
    scopes.set(key, { ...parseHelp(source), file: record.file });
  }
  if (!scopes.has('')) throw new Error('Include the root snapshot with path [].');
  return { program: map.program, version: map.version, scopes };
}

function snippets(markdown) {
  const samples = [];
  let fence = null, capture = false, comment = false;
  for (const [i, raw] of markdown.split(/\r?\n/).entries()) {
    if (fence) {
      const close = /^ {0,3}(`+|~+)\s*$/.exec(raw);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      else if (capture) samples.push({ text: raw.trim(), line: i + 1 });
      continue;
    }
    let visible = '', rest = raw;
    while (rest) {
      const marker = comment ? '-->' : '<!--';
      const position = rest.indexOf(marker);
      if (position < 0) { if (!comment) visible += rest; break; }
      if (!comment) visible += rest.slice(0, position);
      rest = rest.slice(position + marker.length);
      comment = !comment;
    }
    const start = /^ {0,3}(`{3,}|~{3,})\s*(\S*)/.exec(visible);
    if (start) { fence = start[1]; capture = /^(?:|sh|bash|zsh|console|shell|terminal|shell-session)$/i.test(start[2]); continue; }
    for (const match of visible.matchAll(/(?<!`)`([^`\n]+)`(?!`)/g)) samples.push({ text: match[1].trim(), line: i + 1 });
  }
  return samples;
}

// Admit only unexpanded, single-line tokens. Shell grammar outside this subset requires review.
function splitSimple(text) {
  if (/[\x00-\x1f|;&$`<>\\()*?{}\[\]~!#]/.test(text)) return null;
  const parts = text.match(/(?:'[^']*'|"[^"]*"|[^\s'"]+)+/g) || [];
  if (parts.join('').length !== text.replace(/\s/g, '').length +
      parts.reduce((n, p) => n + (p.match(/\s/g) || []).length, 0)) return null;
  return parts.map(p => p.replace(/'([^']*)'|"([^"]*)"/g, (_, a, b) => a ?? b));
}

export function checkExamples(markdown, snapshots) {
  const { program, version, scopes } = snapshots;
  const findings = [];
  let examples = 0;
  for (const { text, line } of snippets(markdown)) {
    const source = text.replace(/^\$\s+/, '');
    if (!source.startsWith(program) || !/^(?:\s|$)/.test(source.slice(program.length))) continue;
    examples++;
    let scope = '', current = scopes.get(''), atCommand = true;
    function note(status, code, token, detail) {
      findings.push({ line, status, code, token, scope: [program, scope].filter(Boolean).join(' '), snapshot: current?.file || null, detail });
    }
    const words = splitSimple(source);
    if (!words) { note('review', 'shell-syntax', '', 'Dynamic, multiline or compound syntax requires a human reading.'); continue; }
    for (let i = 1; i < words.length; i++) {
      const value = words[i];
      if (value === '--') break;
      if (value.startsWith('-') && value !== '-') {
        const flag = value.split('=')[0];
        if (!/^(?:--[\w][\w-]*|-[a-zA-Z])$/.test(flag)) {
          note('review', 'flag-shape', flag, 'Inspect this token as a possible short bundle, attached value or operand.'); break;
        }
        const option = current.flags.get(flag);
        if (!option) {
          const elsewhere = [...scopes.entries()].filter(([key, data]) => key !== scope && data.flags.has(flag))
            .map(([key, data]) => (key || '(root)') + ' in ' + data.file + ':' + data.flags.get(flag).line);
          note(current.optionSection && !current.partialOptions && !elsewhere.length ? 'unlisted' : 'review', 'option-not-shown', flag,
            elsewhere.length ? 'Seen under a different scope: ' + elsewhere.join(', ') : 'No matching option declaration in the saved help for this scope.');
          // An unobserved option might consume the next word, including a subcommand.
          break;
        }
        if (option.optionalValue && !value.includes('=')) {
          note('review', 'optional-value', flag, 'Next token may be an option value. Inspect the declaration at help line ' + option.line + '.'); break;
        }
        if (option.takesValue && !value.includes('=')) {
          if (i + 1 === words.length || words[i + 1].startsWith('-')) {
            note('review', 'option-argument', flag, 'Expected a value based on help line ' + option.line + '.'); break;
          }
          i++;
        }
        continue;
      }
      if (!atCommand) continue;
      const child = current.children.get(value);
      const childName = [...(scope ? [scope] : []), child?.name || value].join(' ');
      if (!child && !scopes.has(childName)) {
        if (current.children.size) note('review', 'command-not-shown', value, 'Unlisted command or alias, or a positional argument. Check the usage synopsis.');
        if (current.children.size) break;
        atCommand = false; continue;
      }
      const parent = current;
      scope = childName;
      current = scopes.get(scope);
      if (!current) { note('review', 'missing-snapshot', value, 'The parent lists this command at ' + parent.file + ':' + child.line + ', but no matching child snapshot was supplied.'); break; }
    }
  }
  if (examples === 0) findings.push({ line: null, status: 'review', code: 'no-examples', token: '', scope: program, snapshot: null,
    detail: 'No direct invocations found in the supported Markdown examples.' });
  return { program, version, examples, findings };
}

async function main(args) {
  if (!args.length || (args.length === 1 && args[0] === '--help')) { console.log(usage); return 0; }
  const paths = {}, json = args.includes('--json');
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--json') continue;
    if (!['--docs', '--snapshots'].includes(arg) || paths[arg] || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error(usage);
    paths[arg] = args[++i];
  }
  if (!paths['--docs'] || !paths['--snapshots']) throw new Error(usage);
  const report = checkExamples(await readFile(paths['--docs'], 'utf8'), await loadSnapshots(paths['--snapshots']));
  if (json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(report.program + ' ' + report.version + ' — ' + report.examples + ' direct example(s), ' + report.findings.length + ' finding(s)');
    for (const f of report.findings) console.log([paths['--docs'] + (f.line ? ':' + f.line : ''), f.status, f.code,
      f.token, f.scope, f.snapshot && '[' + f.snapshot + ']', f.detail].filter(Boolean).join('  '));
  }
  return report.findings.some(f => f.status === 'unlisted') ? 1 : report.findings.length ? 3 : 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }).catch(error => { console.error(error.message); process.exitCode = 2; });
}
