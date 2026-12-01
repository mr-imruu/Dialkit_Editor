# Editor

`dialkit-controls.js`: a live design editor for the Lumen & Wick page, built on this repo's DialKit and its `createDialStudio()` layout.

- **Timeline** (bottom): Intro / Scroll tabs, one row per layer; drag a bar to retime it. Each tab has a live mini-map (Intro: Loader · Grow · Hero; Scroll: Hero · Peek · Grid): click a stop to go there.
- **Inspector, Controls tab**: Text (base fonts, then a layers list; pick a layer to edit its words, font, weight, size, spacing, case, colour), Media (images, video, photo card), Colours, Debug.
- **Inspector, Playback tab**: Intro (skip, tile, glow, shade), Hero (photo card timing), Scroll (smoothness, tilt, lag, blur).

## Setup

```html
<link rel="stylesheet" href="dialkit_editor/dist/vanilla/styles.css">
<script src="dialkit_editor/dist/vanilla/browser.global.js"></script>
<script src="main.js"></script>
<script src="dialkit_editor/editor/dialkit-controls.js"></script>
```

The page's `main.js` must expose `window.LumenWick` (the hooks the editor drives) and size its layout from `#stage` and the `--vw1` / `--vh1` CSS variables, so the page can reflow beside the open editor. Add `?dial=0` to the URL to hide the editor.
