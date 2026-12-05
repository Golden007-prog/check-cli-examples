# Fern examples

```sh
fern render --format plain notes.txt
fern r --output='daily note.txt' notes.txt
fern render --outfile report.txt notes.txt
fern render --json notes.txt
fern draw notes.txt
fern inspect notes.txt
fern render "$SOURCE" | formatter
```

A transcript for another program, `other --not-a-fern-flag`, is out of scope.

Use `fern list -j` to list the available formats.
