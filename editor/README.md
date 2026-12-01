# Editor

`dialkit-controls.js`: a live design editor for the Lumen & Wick page, built on this repo's DialKit and its `createDialStudio()` layout.

- **Timeline** (bottom): Intro / Scroll tabs, one row per layer; drag a bar to retime it. Each tab has a live mini-map (Intro: Loader · Grow · Hero; Scroll: Hero · Peek · Grid): click a stop to go there.
- **Inspector, Controls tab**: Text (base fonts, then a layers list; pick a layer to edit its words, font, weight, size, spacing, case, colour), Media (images, video, photo card), Colours, Debug.
- **Inspector, Playback tab**: Intro (skip, tile, glow, shade), Hero (photo card timing), Scroll (smoothness, tilt, lag, blur).

## Setup

DialKit is a visual-editing tool, so load it only on your own machine. After `main.js`:

```html
<script>
  (function () {
    var q = new URLSearchParams(location.search).get('dial');
    var local = /^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$/.test(location.hostname);
    if (q === '0' || !(local || q === '1')) return;   // live site: nothing loads
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'dialkit_editor/dist/vanilla/styles.css';
    document.head.appendChild(css);
    ['dialkit_editor/dist/vanilla/browser.global.js', 'dialkit_editor/editor/dialkit-controls.js'].forEach(function (src) {
      var s = document.createElement('script');
      s.src = src;
      s.async = false;   // DialKit first, then the editor
      document.body.appendChild(s);
    });
  })();
</script>
```

| Where | Editor |
| --- | --- |
| `localhost`, `127.0.0.1`, `*.localhost` | loads |
| Any other host (the live site) | not loaded, no DialKit files requested |
| `?dial=1` | loads anywhere (if the files are deployed) |
| `?dial=0` | off, to preview what visitors see |

### Ignore rules

Keep this folder out of the site's pushes and deploys. In the site's root:

`.gitignore`

```gitignore
# DialKit is a local visual-editing tool; it never ships with the site
dialkit_editor/
```

`.vercelignore` (Vercel CLI deploys)

```gitignore
dialkit_editor/
node_modules/
.claude/
```

On hosts where you drag the folder in (e.g. Netlify Drop), leave `dialkit_editor/` out of what you upload.

The page's `main.js` must expose `window.LumenWick` (the hooks the editor drives) and size its layout from `#stage` and the `--vw1` / `--vh1` CSS variables, so the page can reflow beside the open editor.
