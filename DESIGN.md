# OpenAgenticWeb design system

Release owners compare evidence, inspect exceptions and authorize changes. Put the decision, its scope and its evidence together. Keep exact machine names in inspectors and protocol records.

## Color

[Shared palette](studio/src/palette.css) is the source for Studio, Flagship and administration. Each cell gives the three arguments to OKLCH in lightness, chroma and hue order. System preference applies until the user selects a theme.

| Semantic role | Precision Quartz · Light | Machined Carbon · Dark |
| --- | --- | --- |
| Background | 0.976 0.003 250 | 0.152 0.010 250 |
| Card and popover | 1 0 0 | 0.204 0.012 250 |
| Sidebar and secondary | 0.985 0.003 250 | 0.176 0.011 250 |
| Muted surface | 0.946 0.005 250 | 0.138 0.009 250 |
| Foreground, including Titanium Ink in Dark | 0.24 0.022 250 | 0.945 0.008 85 |
| Secondary foreground | 0.37 0.025 250 | 0.83 0.012 250 |
| Muted foreground | 0.45 0.022 250 | 0.72 0.012 250 |
| Primary and ring | 0.44 0.145 256 | 0.69 0.145 254 |
| Primary foreground | 0.99 0.003 85 | 0.12 0.009 250 |
| Divider | 0.87 0.011 250 | 0.285 0.014 250 |
| Input border | 0.56 0.015 250 | 0.59 0.018 250 |
| Positive | 0.48 0.13 168 | 0.73 0.125 168 |
| Warning | 0.56 0.14 48 | 0.76 0.13 52 |
| Destructive | 0.49 0.165 24 | 0.69 0.16 24 |

Mix 14% primary into card in OKLab for selected items. Use the foreground for text and primary for the selected icon. Chart roles 1 through 5 use primary, positive, warning, destructive and muted foreground. Pair every state with text. Keep control boundaries at least 3:1, body text 4.5:1 and one visible focus ring per control.

## Typography and layout

Use locally bundled Instrument Sans (Fontsource Variable, 400–700) for the brand, headings and headline metrics. IBM Plex Sans 400, 500, 600 and 700 carries prose and controls. IBM Plex Mono 400 carries code and numeric columns. Use tabular figures, right-aligned numeric headers and cells, and at least 24 px between adjacent cell contents.

At a 15 px root use 12–13 px for supporting labels, 14–15 px for body, 17 px for section headings, 22.5 px for the workspace heading and 31 px for headline figures. Use 1.5 body leading and 1.25 display leading. Scale with rem on large screens. Use a 4 px rhythm with 8, 12, 16, 24 and 32 px gaps and 6 px control, 7 px topology node and 12 px panel radii. Reserve fully rounded ends for compact statuses. Keep the 400 px assistant dock beside the workspace from 1100 px and use a modal below it.

## Components and motion

The [open-code primitives](studio/src/components/ui) use semantic CSS variables. Compose Card with its header, title, content and footer. Use Button for actions, Badge for exceptions, Separator for grouping, and Empty with Spinner for pending states. The [native generator](tools/oaw-art/oaw_art.cpp) owns geometry. Center the complete loading group in its pane or 100dvh viewport. Rotate calibration arcs linearly in opposite directions. Use cubic-bezier(0.16, 1, 0.3, 1) for tick travel and transitions. Reduced motion leaves geometry stationary.

## Story structure

Every screen opens with a Scene, borrowed from Keith Johnstone's *Impro*: the question the screen answers, the obvious answer in one sentence, then three beats. **Strength** is the platform (the routine that is working). **Change** is the tilt (the one exception or difference). **Next step** is the decision, and it always belongs to the reviewer: the AI offers, people approve. Keep every test, estimated and unmeasured qualifier in the beat text, and compute every number from evidence.

## Words

Write for someone who has never heard of an AI agent. Say "AI", "app", "job", "test" and "version", never "agent", "workflow", "release", "verification", "drift", "federation" or "containment" in visible copy. Prefer nouns to descriptive verbs in labels: pages, headings, columns and buttons are nouns ("Preview", "Paid conversion", "Restore", "Readiness check", "Setup kit"). Questions and verdicts stay full sentences, because they carry the story. Spell out "X of Y" in sentences; keep "X/Y" for dense tables. Each step in a flow has its own button, and every flow ends with one obvious next move. Page keys in URLs and code stay stable: `src/labels.js` maps them to visible names, and scripted walkthroughs resolve controls through `say()`.

The C++ `--stage` mode turns the release inventories into a seating chart. Your apps sit at the centre. Rings are levels of trust: green filled seats mean reading, amber means form filling with a person's submit, hollow dashed means people only. Wedges are applications. The same three colours mark access in coverage bars. Studio renders the generated geometry with live tokens; the flagship inlines it as static SVG.

The palette uses warm neutrals (hue 60–85): rehearsal paper in light, blackbox stage in dark. `--spot` and `--spot-ink` mark the reviewer's move and the screen question. The Scene carries one soft spotlight gradient, the only atmospheric element.

## Zero-slop rules

Use solid surfaces and one level of containment. Avoid decorative grids, frosted glass, neon halos, accent rails, thick card edges, pulsing dots and spring overshoot. Show verified totals once and expose failures individually. Never infer success from absent evidence. Use explicit action verbs and label estimates. Put assumptions in Method. Check source, rendered pages, contrast, keyboard navigation, clearance and reduced motion before release.
