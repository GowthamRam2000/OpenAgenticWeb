# Native Studio artwork

From `studio`, run `npm run build:art` with Apple Clang and Node 24. Run
`node --test tests/cpp-art.test.mjs` to compile independently and compare the
outputs. The local executable is ignored by Git.

The Node driver reads top-level release and baseline digests and both drift
patch hashes. It passes them to the standard-library C++20 program, updates
the three generated modules and favicon, and embeds vector plates between
named HTML comments. Rebuild after changing release inputs.

From this directory, `./oaw_art --seal <64-hex-digest>` prints a 24-unit SVG.
`--batch` takes whitespace-separated digests on stdin and prints the sorted
ES module. Use `--loader`, `--icons`, `--art`, `--cover`, `--charter` or `--mark` for individual assets.

Each byte sets the radius and angle of one tick. The center uses three
golden-angle curves. Unknown release hashes get a radial fallback until the
next build. The seal visualizes an existing SHA-256 digest. Integrity checks
still require comparison of the full digest against a trusted record.

The source deck embeds the generated cover and keeps its audited screenshot
references. The build also writes a portable single-file copy with embedded
screenshots, Instrument Sans, IBM Plex Sans, IBM Plex Mono and their licenses to `studio/runs/EXECUTIVE_DECK.html`.


The icon module contains a tinted facet and stroke geometry on a 24-unit grid
for each of 14 marks. From Studio, run `node tests/icon-sheet.mjs` to render
the production Glyph component at 24 and 48 px in both themes.
