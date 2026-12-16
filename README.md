# Check CLI Examples

Find the README line that still uses an old flag. Give this agent skill the release’s saved `--help` output and a Markdown guide. It compares each direct example with the option declarations for its own subcommand.

In the bundled Fern fixture, `fern render --outfile` is absent from the saved render help. The next line uses `--json`, which *is* advertised under `fern list`. The report distinguishes those findings and gives the relevant filenames and lines.

## Install for your coding agents

With Git and Node.js 22.20 or later, install this skill for your user account across projects.

```sh
npx --yes skills@1.10.1 add Golden007-prog/check-cli-examples --skill check-cli-examples -g -a codex claude-code antigravity gemini-cli cursor --copy
```

Use `$check-cli-examples` in Codex or `/check-cli-examples` in Claude Code and Antigravity CLI. You can also describe the task in a new session. Omit `-g` for a project-only install. Local user installs apply to that machine. [Browse the ten skills and setup guide](https://golden007-prog.github.io/one-fact-flip/toolbox/skills/).

## Try the bundled comparison

Node.js 22 or newer is sufficient. Run from this repository root.

```sh
node skills/check-cli-examples/scripts/check.mjs --docs skills/check-cli-examples/examples/quickstart.md --snapshots skills/check-cli-examples/examples/snapshots.json
```

The example intentionally exits with code 1. It scans eight invocations and reports five findings on lines 6–10. Substitute `clean.md` to see a clean example, or add `--json` for structured findings.

| Exit | Meaning |
| --- | --- |
| 0 | All directly recognized examples passed the supported checks |
| 1 | One or more option spellings were unlisted |
| 2 | Invalid arguments, I/O failure, or malformed snapshot map |
| 3 | Human review is needed, including when no direct examples were found |

## Check your own guide

Use a map with the executable name, its release identifier and one record per command. Store previously captured plain-text help beside the map. Use trusted, release-matched snapshots for evidence.

```json
{
  "program": "fern",
  "version": "2.4.0",
  "commands": [
    { "path": [], "file": "root-help.txt" },
    { "path": ["render"], "file": "render-help.txt" }
  ]
}
```

The checker accepts common English Options/Flags and Commands/Subcommands sections. It supports short and long options, comma-delimited command aliases, ordinary single-line quoted values, `--flag=value` and the `--` terminator. It reads direct invocations in fenced shell or console examples, unlabeled fences, and single-backtick inline code. It never executes README snippets.

Complex shell syntax, unknown command names, and flags advertised in a different scope are marked for review. A version-matched snapshot can still omit hidden or inherited options. Wrappers such as `npx fern`, piped-in invocations, unusual help layouts and other Markdown dialects need separate inspection. Exit 0 does not establish that a command can actually run.

### Check a missing value against Node.js help

Node.js advertises `--env-file=...` in its help. A README that shows
`node --env-file` leaves out the filename. The checker reports
`review` with code `option-argument` on that line. The example
`node --env-file=.env app.js` supplies the value and passes this check.
The checker reads neither the environment file nor the application.

To reproduce with Node.js 22 or later, run these commands from this repository in a POSIX shell.

```sh
work=$(mktemp -d)
node --help > "$work/node-help.txt"
printf '{"program":"node","version":"%s","commands":[{"path":[],"file":"node-help.txt"}]}\n' "$(node -v)" > "$work/snapshots.json"
printf '%s\n' '```sh' 'node --env-file' 'node --env-file=.env app.js' '```' > "$work/guide.md"
node skills/check-cli-examples/scripts/check.mjs --docs "$work/guide.md" --snapshots "$work/snapshots.json" --json
```

Expect two examples, a single finding on line 2 and exit code 3.
The report names the saved help line so you can compare the declaration with the guide.

## Contribute a fixture

1. Add a short, redistributable Markdown snippet and the relevant help snapshots under `skills/check-cli-examples/examples/`. Use fictional release data when a real fixture would expose private context.
2. Add an assertion in `test/check.test.mjs` for the scope, line number, and finding type. Include a nearby valid example that should stay quiet.
3. Run `node --test`. In the pull request, explain which CLI convention the fixture demonstrates.

The installed workflow lives in [SKILL.md](skills/check-cli-examples/SKILL.md). Two grounding prompts and their expected evidence are in [evals.json](evals/evals.json).

## Related work

Vite Plus's `sync-upstream-cli-help` skill uses versioned upstream help changes to maintain Vite Plus's internal help text. This project audits the commands people paste into their own Markdown documentation. [Vite Plus workflow](https://github.com/voidzero-dev/vite-plus/blob/main/.claude/skills/sync-upstream-cli-help/SKILL.md)

Click documents how automatic help and custom aliases work, including a command choosing `-h` for its help option. This checker reads the supplied declarations, so it does not assume all commands accept the same aliases. [Click help pages](https://click.palletsprojects.com/en/stable/documentation/)
