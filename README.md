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

## Editor

Timelines for every animated layer, a Figma-style text panel, font and media uploaders. See [editor/README.md](editor/README.md).

## Docs

DialKit's full documentation: [original README](https://github.com/joshpuckett/dialkit#readme) · [reference](docs/reference.md)
