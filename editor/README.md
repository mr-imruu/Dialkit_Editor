# DialKit Editor

A live design editor for a scroll-driven landing page, built on
[DialKit](https://github.com/joshpuckett/dialkit)'s vanilla browser build.
It was made for the Lumen & Wick candle page, but the page engine stays in
its own file. This repository holds only the editor layer:
`dialkit-controls.js`.

## What it adds

**Timeline dock (bottom of the screen)**: one row per animated layer.
- **Intro** (seconds): loader glow and caption, video grow and shade, nav
  colour, title move, award and photo cards, photo montage start, note and
  Discover.
- **Scroll** (1 s = one screen height): panel rise, hero fade and blur, and
  the grid step (title, copy, copy swap, Discover, both tiles, text card).
- Drag or resize a bar, or edit its curve, and that layer's timing changes.
  Scrubbing the intro scrubs the video. Scrubbing or playing the Scroll
  timeline scrolls the page, and scrolling the page moves its playhead.
- While the inspector is open, the dock narrows so it never sits under it.

**Lumen & Wick panel**
- Playback: replay or skip the intro, jump to hero / peek / grid, show or
  hide the timeline.
- Loader: tile size, glow, shade.
- Scroll feel: smoothness, tile tilt, trailing, blur.
- Theme fonts: sans / serif / accent, from a list, any Google Font name, or
  an uploaded font file.
- Photo card, palette, debug slot outlines.

**Text panel**: every text layer, Figma style.
- Text content (`|` = line break; nav links are comma-separated).
- Font (theme, list, Google Font name, or **Upload font file…**), weight,
  size (% of the responsive size), line height, letter spacing, italic,
  case, align, colour.
- Untouched properties keep the page's own CSS, so responsive layouts stay
  intact.

**Media panel**: uploaders for every placeholder.
- Hero video (upload / use original) and its poster.
- Photo card shots 1–3, left and right grid tiles. Each shows a preview and
  offers an Original option.

Everything persists in the browser (localStorage for values, IndexedDB for
uploaded fonts and video). Nothing is uploaded anywhere.

## What's in the repo

```
dialkit-controls.js          the editor
vendor/dialkit/
  browser.global.js          DialKit 2.2.1 vanilla browser build (window.DialKit)
  styles.css                 DialKit styles
  LICENSE                    DialKit's MIT license (© Josh Puckett)
```

DialKit ships bundled, so nothing needs installing and there's no build step.

## Setup

Copy the `editor/` folder into your project as `dialkit_editor/`. Then load DialKit's
stylesheet and browser build, then the page engine, then the editor:

```html
<link rel="stylesheet" href="dialkit_editor/vendor/dialkit/styles.css">
…
<script src="dialkit_editor/vendor/dialkit/browser.global.js"></script>
<script src="main.js"></script>
<script src="dialkit_editor/dialkit-controls.js"></script>
```

To update DialKit later, copy the new build over the vendored files:

```bash
npm i dialkit@latest
cp node_modules/dialkit/dist/vanilla/browser.global.js node_modules/dialkit/dist/vanilla/styles.css dialkit_editor/vendor/dialkit/
```

Add `?dial=0` to the URL to run the page without the editor.

## Engine contract

The editor talks to the page only through `window.LumenWick`, which the page
engine (`main.js`) defines:

| Member | Purpose |
| --- | --- |
| `P` | Tunables object the panels write into (`glow`, `shade`, `tileScale`, `cutEvery`, `pushIn`, `lerp`, `tilt`, `trail`, `blur`) |
| `INTRO`, `SCROLL` | DialKit timeline configs: groups of `{ at, duration, from:{p:0}, to:{p:1}, transition }` clips |
| `STEP2` | Scroll position of the grid step, in screen heights |
| `reduce` | `prefers-reduced-motion` flag (no timelines when true) |
| `root`, `body`, `video` | `<html>`, `<body>` and the hero `<video>` |
| `lenis`, `H` | Getters: the Lenis instance and viewport height |
| `measure()` | Re-reads layout after text or size changes |
| `replay()`, `skipIntro()`, `peekAt()` | Playback helpers |
| `attachTimelines(intro, scroll, TimelineStore)` | Hands the timelines to the engine; their playheads and clip values then drive the animation |
| `textHook = fn` | Runs before every layout measure (re-applies text sizes) |
| `frameHook = fn` | Runs once per animation frame (fits the dock beside the panel) |

The page's CSS also needs `--f-sans`, `--f-serif` and `--f-accent` font
variables for the theme-font picker. The Media panel reads the `--sheet`,
`--plate` and `--poster` image variables.
