---
name: check-cli-examples
description: Audit README CLI examples against saved, versioned help output for each subcommand. Use when a CLI release changes an option or alias, documentation drifts, or a maintainer asks which example lines need review.
compatibility: Node.js 22 or newer
---

# Check CLI examples

Start with the target Markdown file and a snapshot map for the release it documents. The map names the executable, version, and a saved help text file for each command path. The root command has an empty path. A missing subcommand snapshot limits what can be concluded about its options.

1. Locate the directory containing this installed `SKILL.md`. Resolve the helper at `scripts/check.mjs` relative to that directory. Resolve the user's Markdown and snapshot-map paths from the user's project. Pass each path as a separate argument.
2. Review the map to confirm the program and version match the requested release. The helper reads each listed `.txt` file beside the map. See the bundled `examples/snapshots.json` for its shape. If the actual release evidence is unavailable, identify the missing scope and ask for its saved help.
3. Run `node "<installed-skill-directory>/scripts/check.mjs" --docs "<target-Markdown>" --snapshots "<snapshot-map>" --json`. The helper reads text and does not invoke the target program or the snippets.
4. Report the version, number of direct examples scanned, each exact Markdown line, option or command spelling, command scope and help filename. An `unlisted` option is absent from the parser's recognized declarations. For `review`, say whether the cause is another scope, a possible positional argument, missing evidence, or shell syntax.
5. Recommend a replacement only when the saved declarations and descriptions establish the intended meaning. A similarly spelled option in another subcommand is insufficient. Identify unchecked examples and request a human or project-specific verification when appropriate.

The CLI reports declarations, not runtime behavior. Hidden flags, inherited options and aliases may work even when ordinary help omits them. A clean report covers the recognized option surface of the direct examples it scanned.
