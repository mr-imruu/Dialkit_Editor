# Dialkit_Editor

My customised version of [DialKit](https://github.com/joshpuckett/dialkit) by Josh Puckett (MIT), plus a live page editor in [`editor/`](editor/).

## Use

```bash
npm install
npm run build     # build once
npm run dev       # rebuild on save
```

The browser build lands in `dist/vanilla/` (`browser.global.js` + `styles.css`).

## DialKit Studio (added in this version)

`createDialStudio()` (vanilla) turns the panel and timeline dock into an editor layout:

- Inspector tabs that group panels, compact icon actions beside section titles, no dividers, flat and full height
- A layers list that shows one folder of a panel at a time, with optional base folders on top
- Timeline tabs (one timeline per tab), a round toggle, buttons in the tab strip, pinned map and ruler
- Per-tab mini-maps whose stops become live snapshots of the page
- The page reflows beside the open inspector and scales above the open timeline, with a gap and rounded corners

```js
const studio = DialKit.createDialStudio({
  inspector: { tabs: [{ id: 'controls', label: 'Controls', sections: ['Text', 'Media'] }] },
  timeline: { tabs: [{ id: 'intro', label: 'Intro', match: 'Intro', map: { stops, position, length, go } }] },
  layers: { section: 'Text', items },
  page: { element: document.getElementById('stage'), onResize: measure },
});
```

Styles are in `src/styles/theme.css`, scoped to `html[data-dialkit-studio]`, so the default DialKit look is unchanged without Studio. Types: `src/vanilla/studio.ts`.

## Where to use it

| | Where |
| --- | --- |
| **Ready now** | Any plain HTML / CSS / JS page: landing pages, product launches, portfolios, campaign microsites, animated heroes, scroll stories |
| **With a little setup** | React / Next.js, Vue / Nuxt, Svelte, Solid: DialKit's panels and timelines have official versions for each. Studio is in the plain-JS build for now, but works as a script on a local copy |
| **Through custom code** | Webflow, Framer, WordPress, Shopify themes: load it on a local or preview copy only |
| **Not a fit** | Emails, native apps, anything without a live web page |

## What you can do

| Area | Tune live |
| --- | --- |
| **Motion** | Intro and scroll animations on a timeline: drag bars to retime, edit easing and springs, scrub, replay |
| **Scroll** | Where things start and stop, smoothness, tilts, trailing |
| **Typography** | Every text: words, font (list, Google Fonts or uploaded files), weight, size, spacing, case, colour, plus site-wide base fonts |
| **Colour** | Brand palette swatches that recolour the page |
| **Media** | Swap images, video and posters with real content |
| **Layout** | Any number you expose: sizes, gaps, positions |
| **Variations** | Save versions with thumbnails, compare them |
| **Responsive** | The page reflows beside the editor; resize to check narrower layouts |

Each timeline tab has a mini-map with live thumbnails of its key moments.

## Start a new project

1. Copy this repo into the project as `dialkit_editor/` and build it (`npm install`, `npm run build`).
2. Add the local-only loader and the ignore rules from [editor/README.md](editor/README.md).
3. Write a small editor file for the page: its panels, timelines and `createDialStudio()` settings. The page shares its numbers and animations with the editor (see `window.LumenWick` in the editor README).

## Remember

- **Edits live in your browser.** Changes are saved only in that browser (localStorage). To make them permanent, use **Copy parameters** and write the values into the site's code.
- **It's for you, not visitors.** Load it only on your own machine and keep `dialkit_editor/` out of the site's pushes and deploys.

## Editor

Timelines for every animated layer, a Figma-style text panel, font and media uploaders. See [editor/README.md](editor/README.md).

## Docs

DialKit's full documentation: [original README](https://github.com/joshpuckett/dialkit#readme) · [reference](docs/reference.md)
