/* dialkit_editor — DialKit editor for the Lumen & Wick landing page.

   Adds, on top of the page engine in main.js:
   • a layer-wise timeline dock (bottom) for the intro and scroll motion
   • the "Lumen & Wick" panel: playback, loader, scroll feel, theme fonts,
     photo card, palette, debug
   • the "Text" panel: every text layer with Figma-style type controls,
     Google Fonts or uploaded font files
   • the "Media" panel: image + video uploaders for every placeholder

   Needs: DialKit's vanilla browser build (window.DialKit) and its styles,
   loaded after main.js, which exposes window.LumenWick. Add ?dial=0 to the
   URL to run the page without the editor. */
(() => {
  'use strict';
  const E = window.LumenWick;
  if (!E || !window.DialKit || new URLSearchParams(location.search).get('dial') === '0') return;
  const { P, INTRO, SCROLL, STEP2, reduce, root, body, video, measure, replay, skipIntro, peekAt } = E;

  /* ───────── Timelines (one row per layer) ───────── */
  let introTL = null, scrollTL = null;
  if (!reduce) {
    introTL = DialKit.createDialTimeline('Intro', INTRO, { id: 'lw-intro-v2', persist: true, autoplay: false });
    scrollTL = DialKit.createDialTimeline('Scroll  (1s = 1 screen)', SCROLL, { id: 'lw-scroll-v2', persist: true, autoplay: false });
    E.attachTimelines(introTL, scrollTL, DialKit.TimelineStore);
  }

  /* ───────── Fonts (DialKit typography picker) ───────── */
  const BUNDLED = { Inter: 1, 'Libre Caslon Text': 1, Fraunces: 1 };
  const FALLBACK = { sans: 'system-ui, sans-serif', serif: 'Georgia, serif', accent: 'Georgia, serif' };
  const loadedFonts = new Set();

  /* Uploaded font files: registered with the FontFace API and kept in this
     browser's IndexedDB so they come back after a reload. They stay on this
     machine; nothing is sent anywhere. */
  const UPLOADED = ' (uploaded)';
  const fontDB = () => new Promise((res, rej) => {
    const r = indexedDB.open('lumen-wick-fonts', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('fonts');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  async function registerFont(name, buf) {
    const face = new FontFace(name, buf, { weight: '100 900', style: 'normal' });
    await face.load();
    document.fonts.add(face);
  }
  async function storeFont(name, buf) {
    try {
      const db = await fontDB();
      db.transaction('fonts', 'readwrite').objectStore('fonts').put(buf, name);
    } catch (e) {}
  }
  async function restoreFonts() {
    try {
      const db = await fontDB();
      const store = db.transaction('fonts').objectStore('fonts');
      const keys = await new Promise(r => { const q = store.getAllKeys(); q.onsuccess = () => r(q.result); });
      const vals = await new Promise(r => { const q = store.getAll(); q.onsuccess = () => r(q.result); });
      await Promise.all(keys.map((k, i) => registerFont(k, vals[i]).catch(() => {})));
      if (keys.length) measure();
    } catch (e) {}
  }
  /* Opens a file picker; resolves with the registered family name. */
  function pickFontFile() {
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf';
      input.onchange = async () => {
        const file = input.files && input.files[0];
        if (!file) return resolve(null);
        const name = file.name.replace(/\.(woff2?|ttf|otf)$/i, '').replace(/[_-]+/g, ' ').trim() + UPLOADED;
        try {
          const buf = await file.arrayBuffer();
          await registerFont(name, buf);
          storeFont(name, buf);
          resolve(name);
        } catch (e) {
          alert(`Couldn't read "${file.name}" as a font. Use a .woff2, .woff, .ttf or .otf file.`);
          resolve(null);
        }
      };
      input.click();
    });
  }
  /* Loads a Google Font with every weight and italic it has: tries the full
     variable range, then upright weights only, then the plain family. */
  function loadFont(name) {
    if (!name || BUNDLED[name] || name === 'system-ui' || loadedFonts.has(name) || name.endsWith(UPLOADED)) return;
    loadedFonts.add(name);
    const fam = encodeURIComponent(name).replace(/%20/g, '+');
    // Weight ranges differ per family; the first one Google accepts wins
    const tries = [
      `${fam}:ital,wght@0,100..900;1,100..900`, `${fam}:wght@100..900`,
      `${fam}:ital,wght@0,400..900;1,400..900`, `${fam}:wght@400..900`,
      `${fam}:ital,wght@0,300..700;1,300..700`, `${fam}:wght@300..700`,
      `${fam}:wght@200..800`, fam,
    ];
    const next = i => {
      if (i >= tries.length) return;
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${tries[i]}&display=swap`;
      link.onload = () => document.fonts.load(`16px "${name}"`).then(measure, measure);
      link.onerror = () => { link.remove(); next(i + 1); };
      document.head.appendChild(link);
    };
    next(0);
  }
  function setFont(role, family) {
    const name = String(family || '').trim();
    if (!name) return;
    loadFont(name);
    const value = name === 'system-ui' ? FALLBACK[role] : `"${name}", ${FALLBACK[role]}`;
    if (root.style.getPropertyValue(`--f-${role}`) !== value) {
      root.style.setProperty(`--f-${role}`, value);
      requestAnimationFrame(measure);
    }
  }



  const jump = frac => {
    skipIntro();
    const y = frac * E.H;
    if (E.lenis) { E.lenis.start(); E.lenis.scrollTo(y, { duration: 1.4, force: true }); }
    else window.scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
  };

  // Timeline dock: full width along the bottom. Panel: top-right, clear of it.
  let onDockVisibility = () => {};
  let tlBtn = null;   // the round timeline toggle; rides on top of the dock
  let dockTick = null; // per-frame update for the timeline tabs / mini-map
  const dock = reduce ? null : DialKit.createDialTimelineRoot({
    theme: 'dark', defaultVisible: false, defaultOpen: true,
    onVisibilityChange: v => onDockVisibility(v),   // also fires for DialKit's own "Toggle timeline"
  });
  if (dock) dock.element.setAttribute('data-lenis-prevent', '');

  /* Timeline toggle: a round button bottom-left, styled like the inspector's
     button top-right. Starts hidden, like the inspector; click to open. */
  if (dock) {
    const css = document.createElement('style');
    css.textContent = `
      .lw-tl-toggle {
        position: fixed; left: 4px; bottom: 4px; z-index: 9999;
        width: 42px; height: 42px; border-radius: 50%;
        display: grid; place-items: center; padding: 0; cursor: pointer;
        background: rgb(33, 33, 33); color: rgba(255, 255, 255, .7);
        border: 1px solid rgba(255, 255, 255, .1);
        box-shadow: rgba(0, 0, 0, .25) 0 4px 16px;
        -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px);
        transition: color .15s, border-color .15s, transform .15s;
      }
      .lw-tl-toggle:hover { color: #fff; }
      .lw-tl-toggle:active { transform: scale(.94); }
      .lw-tl-toggle[aria-pressed="true"] { color: #fff; border-color: rgba(255, 255, 255, .28); }
      .lw-tl-toggle svg { width: 16px; height: 16px; }
      .lw-tl-toggle:focus-visible { outline: 2px solid rgba(255, 255, 255, .6); outline-offset: 2px; }`;
    document.head.appendChild(css);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lw-tl-toggle';
    btn.setAttribute('data-lenis-prevent', '');
    btn.innerHTML = '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 4h7M5 8h9M2 12h5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
    document.body.appendChild(btn);

    tlBtn = btn;
    let shown = false;
    const reflect = v => {
      shown = v;
      btn.setAttribute('aria-pressed', String(v));
      btn.setAttribute('aria-label', v ? 'Hide timeline' : 'Show timeline');
      btn.title = v ? 'Hide timeline' : 'Show timeline';
    };
    onDockVisibility = reflect;
    btn.addEventListener('click', () => { const next = !shown; dock.setVisible(next); reflect(next); });
    reflect(false);
  }

  const dialRoot = DialKit.createDialRoot({ position: 'top-right', theme: 'dark', defaultOpen: false });
  dialRoot.element.setAttribute('data-lenis-prevent', '');
  dialRoot.element.style.zIndex = '1000';

  /* When the panel reaches down into the dock's rows, the dock's right edge
     stops 12px short of the panel, so the timeline narrows instead of hiding
     under it. Collapsed (just the round button) → full width again. */
  if (dock) {
    const GAP = 4;   // editor spacing: screen edges and gaps between inspector, timeline and page
    const stage = document.getElementById('stage');
    const canvasCss = document.createElement('style');
    canvasCss.textContent = `
      html.lw-canvas, html.lw-canvas body { background: rgb(24, 24, 24); }   /* a step darker than the inspector / timeline grey (33) */
      html.lw-canvas #stage { transition: transform .25s cubic-bezier(.2,.7,.2,1), border-radius .25s; border-radius: 12px; overflow: hidden; }
      /* Same ${GAP}px spacing for the inspector and the timeline */
      .dialkit-root { --dial-panel-inset: ${GAP}px; }
      /* The open inspector always runs the full height, however little it shows */
      .dialkit-panel-inner:not([data-collapsed="true"]) { min-height: calc(100vh - ${2 * GAP}px); box-shadow: none !important; }
      .dialkit-timeline { left: ${GAP}px; bottom: ${GAP}px; }`;
    document.head.appendChild(canvasCss);

    let lastRight = -1, lastBtn = '', lastCanvas = '';
    dock.element.style.transition = 'right .25s cubic-bezier(.2,.7,.2,1)';
    E.frameHook = () => {
      const W = innerWidth, Hh = innerHeight;
      const panelEl = dialRoot.element.querySelector('.dialkit-panel');
      const p = panelEl ? panelEl.getBoundingClientRect() : null;
      const panelOpen = !!p && p.width > 100;          // collapsed = just the round button
      const dockOpen = !dock.element.hidden;

      // Timeline width: always ends at the inspector's left edge while it is open
      const right = panelOpen ? Math.round(W - p.left + GAP) : GAP;
      if (right !== lastRight) { dock.element.style.right = `${right}px`; lastRight = right; }

      const d = dockOpen ? dock.element.getBoundingClientRect() : null;

      // Toggle sits on the dock's top-left edge and follows it as it resizes.
      // With the dock hidden it floats over the website's bottom-left corner,
      // like the inspector's button floats over the top-right (this follows
      // the page when the open inspector has scaled it down).
      if (tlBtn) {
        let bottom, left;
        if (d) {
          bottom = Math.round(Hh - d.top + GAP);
          left = Math.round(d.left);
        } else {
          const pg = stage.getBoundingClientRect();
          bottom = Math.round(Hh - pg.bottom + GAP);
          left = Math.round(pg.left + GAP);
        }
        const pos = `${left}px ${bottom}px`;
        if (pos !== lastBtn) { tlBtn.style.left = `${left}px`; tlBtn.style.bottom = `${bottom}px`; lastBtn = pos; }
      }

      // Page area. The open inspector narrows the page (it reflows, like a
      // narrower window). The open timeline does not squash it: the page keeps
      // the window's full-height layout and is scaled down evenly to fit above
      // the timeline, centred, so it keeps its real proportions.
      // A ${GAP}px gap surrounds the page on every side, like the inspector.
      let area = '';
      if (panelOpen || d) {
        const aw = Math.round((panelOpen ? p.left - GAP : W - GAP) - GAP);
        const ah = Math.round(Hh - 2 * GAP);
        const sc = d ? Math.min(1, (d.top - 2 * GAP) / ah) : 1;
        area = `${aw}x${ah}x${sc.toFixed(4)}`;
      }
      if (dockTick) dockTick();
      if (area !== lastCanvas) {
        const st = stage.style;
        if (area) {
          const [aw, ah, sc] = area.split('x').map(Number);
          st.left = `${GAP}px`; st.top = `${GAP}px`; st.right = 'auto'; st.bottom = 'auto';
          st.width = `${aw}px`; st.height = `${ah}px`;
          st.transformOrigin = '0 0';
          st.transform = sc < 1 ? `translateX(${((aw - aw * sc) / 2).toFixed(1)}px) scale(${sc})` : '';
          root.style.setProperty('--vw1', `${aw / 100}px`);
          root.style.setProperty('--vh1', `${ah / 100}px`);
        } else {
          st.left = st.top = st.right = st.bottom = st.width = st.height = st.transform = st.transformOrigin = '';
          root.style.removeProperty('--vw1');
          root.style.removeProperty('--vh1');
        }
        root.classList.toggle('lw-canvas', !!area);
        const sizeChanged = area.split('x').slice(0, 2).join('x') !== lastCanvas.split('x').slice(0, 2).join('x');
        lastCanvas = area;
        if (sizeChanged) measure();
      }
    };
  }

  const SANS = ['Inter', 'Manrope', 'DM Sans', 'Work Sans', 'Outfit', 'system-ui'];
  const SERIF = ['Libre Caslon Text', 'Cormorant Garamond', 'Playfair Display', 'EB Garamond', 'DM Serif Display'];
  const ACCENT = ['Fraunces', 'Instrument Serif', 'Newsreader', 'Italiana', 'Cormorant'];

  /* Panels are grouped by category. The inspector shows them in two tabs
     (see "Inspector tabs" below): Playback, and everything else. */

  // Playback tab
  // Playback tab, grouped by page phase (matches the timeline's tabs).
  // Replay and Hero / Peek / Grid jumps live in the timeline now.
  const playKit = DialKit.createDialKit('Playback', {
    intro: {
      skip: { type: 'action', label: 'Skip intro' },
      tileSize: [P.tileScale, 0.5, 1.8, 0.01],
      glow: [P.glow, 0, 1.5, 0.05],
      shade: [P.shade, 0, 1, 0.05],
    },
    hero: {
      photoCutEvery: [P.cutEvery, 0.5, 6, 0.02],
      photoPushIn: [P.pushIn, 0, 0.25, 0.005],
    },
    scroll: {
      smoothness: [P.lerp, 0.01, 0.3, 0.005],
      tileTilt: [P.tilt, 0, 30, 0.5],
      tileLag: [P.trail, 0.02, 1, 0.01],
      fadeBlur: [P.blur, 0, 24, 0.5],
    },
  }, {
    id: 'lw-playback-v2',
    persist: true,
    onAction: path => { if (String(path).endsWith('skip')) skipIntro(); },
  });
  playKit.subscribe(v => {
    const it = v.intro, he = v.hero, sc = v.scroll;
    const tileChanged = P.tileScale !== it.tileSize;
    P.tileScale = it.tileSize;
    P.glow = it.glow;
    P.shade = it.shade;
    P.cutEvery = he.photoCutEvery;
    P.pushIn = he.photoPushIn;
    P.lerp = sc.smoothness;
    if (E.lenis) E.lenis.options.lerp = sc.smoothness;
    P.tilt = sc.tileTilt;
    P.trail = sc.tileLag;
    P.blur = sc.fadeBlur;
    if (tileChanged) measure();
  });

  // Controls tab: Fonts
  const fontKit = DialKit.createDialKit('Fonts', {
    sans: {
      _collapsed: true,
      font: { type: 'select', options: SANS, default: 'Inter' },
      custom: { type: 'text', default: '', placeholder: 'Any Google Font, e.g. Sora' },
      upload: { type: 'action', label: 'Upload font file…' },
    },
    serif: {
      _collapsed: true,
      font: { type: 'select', options: SERIF, default: 'Libre Caslon Text' },
      custom: { type: 'text', default: '', placeholder: 'Any Google Font, e.g. Lora' },
      upload: { type: 'action', label: 'Upload font file…' },
    },
    accent: {
      _collapsed: true,
      font: { type: 'select', options: ACCENT, default: 'Fraunces' },
      custom: { type: 'text', default: '', placeholder: 'Any Google Font, e.g. Gloock' },
      upload: { type: 'action', label: 'Upload font file…' },
    },
  }, {
    id: 'lw-fonts',
    persist: true,
    onAction: path => {
      const [role, a] = String(path).split('.');
      if (a === 'upload') pickFontFile().then(name => { if (name) fontKit.setValue(`${role}.custom`, name); });
    },
  });
  let fontTimer = 0;
  fontKit.subscribe(v => {
    // Debounced so typing a custom name doesn't request every partial word
    clearTimeout(fontTimer);
    fontTimer = setTimeout(() => {
      for (const role of ['sans', 'serif', 'accent']) setFont(role, v[role].custom || v[role].font);
    }, 500);
  });

  // Controls tab: Colours
  const colourKit = DialKit.createDialKit('Colours', {
    amber: { type: 'color', default: '#e3a04a' },
    cream: { type: 'color', default: '#f3e7d5' },
    stage: { type: 'color', default: '#181616' },
    card: { type: 'color', default: '#221d18' },
  }, { id: 'lw-colours', persist: true });
  colourKit.subscribe(v => {
    for (const k of ['amber', 'cream', 'stage', 'card']) root.style.setProperty(`--${k}`, v[k]);
  });

  // Controls tab: Debug
  const debugKit = DialKit.createDialKit('Debug', { showSlots: false }, { id: 'lw-debug', persist: true });
  debugKit.subscribe(v => body.classList.toggle('show-slots', !!v.showSlots));

  /* ───────── Text panel: every text layer, Figma-style ─────────
     Each layer gets its words plus font, weight, size, line height, letter
     spacing, italic, case, alignment and colour. Defaults are read from the
     page as it renders, and a property is written inline only once it differs
     from that default, so untouched text keeps its responsive CSS.
     Lines: use " | " in the text box for a line break. */
  const TEXTS = [
    ['logo', 'Logo', '.logo'],
    ['nav', 'Nav links', '.links a', { mode: 'list' }],
    ['noteHeading', 'Note heading', '.note-top'],
    ['notePill', 'Note pill', '.pill'],
    ['noteText', 'Note text', '.note-sub'],
    ['awardLabel', 'Award label', '.since-k'],
    ['awardYear', 'Award year', '.since-y'],
    ['awardTitle', 'Award title', '.award-t'],
    ['awardText', 'Award text', '.award-c'],
    ['loaderCaption', 'Loader caption', '.caption'],
    ['heroTitle', 'Hero title', '.tblock .tb-h'],
    ['heroCopy', 'Hero copy', '.tblock .tb-p'],
    ['heroDiscover', 'Hero Discover', '.hero-disc'],
    ['exploreMore', 'Explore more', '.explore'],
    ['ritualTitle', 'Ritual title', '.ptitle, .slot .pt', { mode: 'words', weight: '.w6' }],
    ['ritualCopy', 'Ritual copy', '.pcopy p, .slot.pcopy-box p'],
    ['ritualDiscover', 'Ritual Discover', '.pdisc-box'],
    ['cardHeading', 'Card heading', '.tc-h'],
    ['cardText', 'Card text', '.tc-b'],
    ['cardLink', 'Card link', '.tc-more'],
  ];
  const FONTS = ['Theme', 'Inter', 'Libre Caslon Text', 'Fraunces', 'Manrope', 'DM Sans', 'Work Sans', 'Outfit',
    'Cormorant Garamond', 'Playfair Display', 'EB Garamond', 'DM Serif Display', 'Instrument Serif',
    'Newsreader', 'Italiana', 'system-ui'];
  const WEIGHTS = [
    { value: '100', label: 'Thin 100' }, { value: '200', label: 'Extra Light 200' },
    { value: '300', label: 'Light 300' }, { value: '400', label: 'Regular 400' },
    { value: '500', label: 'Medium 500' }, { value: '600', label: 'Semi Bold 600' },
    { value: '700', label: 'Bold 700' }, { value: '800', label: 'Extra Bold 800' },
    { value: '900', label: 'Black 900' },
  ];
  const CASES = [
    { value: 'none', label: 'As typed' }, { value: 'uppercase', label: 'UPPER' },
    { value: 'lowercase', label: 'lower' }, { value: 'capitalize', label: 'Title Case' },
  ];
  const ALIGNS = ['left', 'center', 'right', 'justify'];

  const hex = c => {
    const m = String(c).match(/\d+(\.\d+)?/g);
    if (!m) return '#000000';
    return '#' + m.slice(0, 3).map(n => Math.round(+n).toString(16).padStart(2, '0')).join('');
  };
  const firstText = n => {
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    let t;
    while ((t = w.nextNode())) if (t.nodeValue.trim()) return t;
    return null;
  };
  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  const items = TEXTS.map(([key, label, sel, opt = {}]) => {
    const nodes = [...document.querySelectorAll(sel)];
    const n = nodes[0];
    const cs = getComputedStyle(n);
    const fs = parseFloat(cs.fontSize) || 16;
    let mode = opt.mode || (n.querySelector('br') ? 'lines' : n.children.length ? 'first' : 'plain');
    let text;
    if (mode === 'list') text = nodes.map(x => x.textContent.trim()).join(', ');
    else if (mode === 'words') text = n.textContent.replace(/\s+/g, ' ').trim();
    else if (mode === 'lines') {
      const parts = []; let cur = '';
      n.childNodes.forEach(c => { if (c.nodeName === 'BR') { parts.push(cur.trim()); cur = ''; } else cur += c.textContent; });
      parts.push(cur.trim());
      text = parts.join(' | ');
    } else text = (firstText(n) || { nodeValue: '' }).nodeValue.trim();
    const lh = cs.lineHeight === 'normal' ? 1.2 : parseFloat(cs.lineHeight) / fs;
    const ls = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) / fs;
    const wN = getComputedStyle(opt.weight ? n.querySelector(opt.weight) || n : n).fontWeight;
    const align = cs.textAlign === 'start' ? 'left' : cs.textAlign === 'end' ? 'right' : cs.textAlign;
    const def = {
      text,
      weight: String(Math.round(+wN / 100) * 100 || 400),
      lineHeight: Math.round(lh * 100) / 100,
      letterSpacing: Math.round(ls * 1000) / 1000,
      italic: cs.fontStyle === 'italic',
      case: CASES.some(c => c.value === cs.textTransform) ? cs.textTransform : 'none',
      align: ALIGNS.includes(align) ? align : 'left',
      color: hex(cs.color),
    };
    return { key, label, nodes, mode, opt, def };
  });

  const textConfig = {};
  for (const it of items) {
    const d = it.def;
    textConfig[it.key] = {
      _collapsed: true,
      text: { type: 'text', default: d.text, placeholder: it.mode === 'list' ? 'Comma, separated, items' : 'Type text — use | for a line break' },
      font: { type: 'select', options: FONTS, default: 'Theme' },
      customFont: { type: 'text', default: '', placeholder: 'Any Google Font name' },
      upload: { type: 'action', label: 'Upload font file…' },
      weight: { type: 'select', options: WEIGHTS, default: d.weight },
      size: [100, 25, 300, 1],
      lineHeight: [d.lineHeight, 0.6, 2.5, 0.01],
      letterSpacing: [d.letterSpacing, -0.1, 0.5, 0.005],
      italic: d.italic,
      case: { type: 'select', options: CASES, default: d.case },
      align: { type: 'select', options: ALIGNS, default: d.align },
      color: { type: 'color', default: d.color },
    };
  }

  function setText(it, value) {
    const v = String(value ?? '');
    if (it.mode === 'list') {
      const parts = v.split(',').map(s => s.trim());
      it.nodes.forEach((n, i) => { if (parts[i] !== undefined && n.textContent !== parts[i]) n.textContent = parts[i]; });
      return;
    }
    for (const n of it.nodes) {
      if (it.mode === 'words') {
        const s = v.trim(), i = s.indexOf(' ');
        const a = n.querySelector('.w1'), b = n.querySelector('.w6');
        if (a && b) { a.textContent = i < 0 ? '' : s.slice(0, i + 1); b.textContent = i < 0 ? s : s.slice(i + 1); }
      } else if (it.mode === 'lines') {
        const html = v.split('|').map(p => esc(p.trim())).join(' <br>');
        if (n.innerHTML !== html) n.innerHTML = html;
      } else if (it.mode === 'first') {
        const t = firstText(n);
        if (t) { const trail = t.nodeValue.match(/\s*$/)[0]; const lead = t.nodeValue.match(/^\s*/)[0]; t.nodeValue = lead + v + trail; }
      } else if (n.textContent !== v) n.textContent = v;
    }
  }

  let TV = null;
  function applyStyle(it, v) {
    const d = it.def;
    const fam = (v.customFont || '').trim() || (v.font !== 'Theme' ? v.font : '');
    // Wait for typing to pause before requesting a typed font name
    clearTimeout(it.fontTimer);
    if (fam) it.fontTimer = setTimeout(() => loadFont(fam), v.customFont ? 600 : 0);
    const famCss = fam ? (fam === 'system-ui' ? 'system-ui, sans-serif' : `"${fam}", system-ui, sans-serif`) : '';
    for (const n of it.nodes) {
      const st = n.style;
      st.fontFamily = famCss;
      // Size is a % of the layer's own responsive size, so it holds at every viewport
      st.fontSize = '';
      if (v.size !== 100) st.fontSize = `${(parseFloat(getComputedStyle(n).fontSize) * v.size / 100).toFixed(2)}px`;
      const wTargets = it.opt.weight ? n.querySelectorAll(it.opt.weight) : [n];
      wTargets.forEach(w => { w.style.fontWeight = v.weight !== d.weight ? v.weight : ''; });
      st.lineHeight = Math.abs(v.lineHeight - d.lineHeight) > 0.004 ? String(v.lineHeight) : '';
      st.letterSpacing = Math.abs(v.letterSpacing - d.letterSpacing) > 0.0004 ? `${v.letterSpacing}em` : '';
      st.fontStyle = v.italic !== d.italic ? (v.italic ? 'italic' : 'normal') : '';
      st.textTransform = v.case !== d.case ? v.case : '';
      st.textAlign = v.align !== d.align ? v.align : '';
      st.color = v.color && v.color.toLowerCase() !== d.color ? v.color : '';
    }
  }
  function applyAllText() {
    if (!TV) return;
    for (const it of items) if (TV[it.key]) { setText(it, TV[it.key].text); applyStyle(it, TV[it.key]); }
  }

  const textKit = DialKit.createDialKit('Text', textConfig, {
    id: 'lumen-wick-text',
    persist: true,
    onAction: path => {
      const [key, a] = String(path).split('.');
      if (a === 'upload') pickFontFile().then(name => { if (name) textKit.setValue(`${key}.customFont`, name); });
    },
  });
  restoreFonts();
  let textRaf = 0;
  textKit.subscribe(v => {
    TV = v;
    cancelAnimationFrame(textRaf);
    textRaf = requestAnimationFrame(() => { E.textHook = applyAllText; measure(); });
  });

  /* ───────── Media panel: image + video uploaders ─────────
     Each image slot is a DialKit image control: it previews the current
     picture and takes a local upload (up to 10 MB; stays in this browser).
     "Original" puts the spec image back. The hero video is uploaded with a
     button and kept in IndexedDB, like uploaded fonts. */
  const cssUrl = v => (getComputedStyle(root).getPropertyValue(v).match(/url\(["']?(.*?)["']?\)/) || [])[1] || '';
  const SHEET = cssUrl('--sheet'), PLATE = cssUrl('--plate'), POSTER = cssUrl('--poster');
  const orig = (url, label = 'Original') => ({ type: 'image', options: [{ value: url, label }], default: url });

  const MEDIA = {
    // key: [elements it paints, original image]
    photoCard1: ['.photo .ph.tl', SHEET],
    photoCard2: ['.photo .ph.bl', SHEET],
    photoCard3: ['.photo .plate', PLATE],
    tileLeft: ['.tileL .ph', SHEET],
    tileRight: ['.tileR .ph', SHEET],
  };

  const mediaKit = DialKit.createDialKit('Media', {
    heroVideo: {
      uploadVideo: { type: 'action', label: 'Upload video…' },
      originalVideo: { type: 'action', label: 'Use original video' },
      poster: orig(POSTER),
    },
    photoCard: {
      photoCard1: orig(SHEET, 'Original (sheet cell)'),
      photoCard2: orig(SHEET, 'Original (sheet cell)'),
      photoCard3: orig(PLATE),
    },
    gridTiles: {
      tileLeft: orig(SHEET, 'Original (sheet cell)'),
      tileRight: orig(SHEET, 'Original (sheet cell)'),
    },
  }, {
    id: 'lumen-wick-media',
    persist: true,
    onAction: path => {
      const a = String(path).split('.').pop();
      if (a === 'uploadVideo') pickVideo();
      else if (a === 'originalVideo') useOriginalVideo();
    },
  });

  mediaKit.subscribe(v => {
    const pv = v.heroVideo.poster;
    if (pv && pv !== POSTER) root.style.setProperty('--poster', `url("${pv}")`);
    else root.style.removeProperty('--poster');
    const flat = { ...v.photoCard, ...v.gridTiles };
    for (const key in MEDIA) {
      const [sel, url] = MEDIA[key];
      const val = flat[key];
      document.querySelectorAll(sel).forEach(n => {
        if (val && val !== url) {
          // Uploaded picture fills the box instead of using the sheet crop
          n.style.backgroundImage = `url("${val}")`;
          n.style.backgroundSize = 'cover';
          n.style.backgroundPosition = 'center';
        } else {
          n.style.backgroundImage = n.style.backgroundSize = n.style.backgroundPosition = '';
        }
      });
    }
  });

  /* Hero video */
  const ORIGINAL_VIDEO = video.getAttribute('src');
  let videoURL = null;
  async function videoStore(mode, blob) {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('lumen-wick-media', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('media');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const store = db.transaction('media', mode === 'get' ? 'readonly' : 'readwrite').objectStore('media');
    return new Promise(res => {
      const q = mode === 'get' ? store.get('heroVideo') : mode === 'put' ? store.put(blob, 'heroVideo') : store.delete('heroVideo');
      q.onsuccess = () => res(q.result);
      q.onerror = () => res(null);
    });
  }
  function setVideo(src, restart) {
    if (videoURL && src !== videoURL) URL.revokeObjectURL(videoURL);
    video.src = src;
    video.load();
    if (restart) video.addEventListener('loadeddata', () => replay(), { once: true });
  }
  function pickVideo() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/mp4,video/webm,video/quicktime,video/*';
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      setVideo(url, true);
      videoURL = url;
      videoStore('put', file).catch(() => {});
    };
    input.click();
  }
  function useOriginalVideo() {
    videoStore('delete').catch(() => {});
    setVideo(ORIGINAL_VIDEO, true);
    videoURL = null;
  }
  // Bring back an uploaded video after a reload
  videoStore('get').then(blob => {
    if (blob) { videoURL = URL.createObjectURL(blob); setVideo(videoURL, false); }
  }).catch(() => {});

  /* ───────── Inspector tabs ─────────
     Two tabs under the inspector header. Controls: the category sections
     (Text, with base fonts merged in; Media, Colours, Debug). Playback: playback, loader and
     scroll feel. The last tab you picked is remembered. */
  const TABS = [
    { id: 'controls', label: 'Controls', sections: ['Text', 'Media', 'Colours', 'Debug'] },
    { id: 'playback', label: 'Playback', sections: ['Playback'] },
  ];
  const ORDER = [...TABS.flatMap(t => t.sections), 'Fonts'];
  let activeTab = 'controls';
  try { activeTab = localStorage.getItem('lw-inspector-tab') || activeTab; } catch (e) {}

  const tabCss = document.createElement('style');
  tabCss.textContent = `
    /* The root header's version toolbar is hidden; the tabs take its place */
    .dialkit-folder-root > .dialkit-panel-header .dialkit-panel-toolbar { display: none; }
    .lw-tabs { display: flex; gap: 2px; padding: 3px; margin: 2px 0 10px; border-radius: 9px;
      background: rgba(255, 255, 255, .06); }
    .lw-tab { flex: 1; padding: 6px 8px; border: 0; border-radius: 7px; cursor: pointer;
      background: transparent; color: rgba(255, 255, 255, .55); font: inherit; font-size: 12px; font-weight: 500;
      transition: background .15s, color .15s; }
    .lw-tab:hover { color: rgba(255, 255, 255, .85); }
    .lw-tab[aria-selected="true"] { background: rgba(255, 255, 255, .14); color: #fff; }
    .lw-tab:focus-visible { outline: 2px solid rgba(255, 255, 255, .5); outline-offset: 1px; }

    /* Section actions as icons beside the section title */
    .dialkit-folder-section > .dialkit-folder-header .dialkit-panel-section-toolbar-clip { display: none !important; }
    .dialkit-folder-section > .dialkit-folder-header > .dialkit-folder-header-top { display: flex; align-items: center; gap: 6px; }
    .dialkit-folder-section > .dialkit-folder-header > .dialkit-folder-header-top > .dialkit-folder-title-row { flex: 1; min-width: 0; }
    .lw-sec-actions { display: flex; align-items: center; gap: 2px; }
    .dialkit-root .lw-sec-actions button {
      width: 26px; height: 26px; min-width: 0; padding: 0; margin: 0; flex: none;
      display: flex; align-items: center; justify-content: center; overflow: hidden; gap: 0;
      border: 0; border-radius: 7px; cursor: pointer;
      background: transparent; color: rgba(255, 255, 255, .55); font-size: 0; line-height: 0;
      transition: background .15s, color .15s; }
    .dialkit-root .lw-sec-actions button:hover { background: rgba(255, 255, 255, .1); color: #fff; }
    .dialkit-root .lw-sec-actions button[hidden] { display: none; }
    .dialkit-root .lw-sec-actions button svg { width: 15px; height: 15px; margin: 0; flex: none; }
    .dialkit-root .lw-sec-actions button > span { display: none; }
    .dialkit-versions-actions:empty { display: none; }
    /* With no saved versions the strip is empty: drop its frame and divider */
    .dialkit-folder-section .dialkit-versions:has(> .dialkit-versions-strip[hidden]) { display: none; }
    .dialkit-folder-section.lw-first-sec { border-top: 0 !important; }
    /* No divider lines in the inspector: folders, sections, header, versions */
    .dialkit-root .dialkit-folder,
    .dialkit-root .dialkit-folder-section,
    .dialkit-root .dialkit-panel-header,
    .dialkit-root .dialkit-versions { border-top: 0 !important; border-bottom: 0 !important; }

    /* Text section: layers box + the selected layer's type controls */
    .lw-layers { margin: 4px 0 10px; border: 1px solid rgba(255, 255, 255, .08); border-radius: 8px;
      max-height: 216px; overflow-y: auto; overscroll-behavior: contain; padding: 3px;
      scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, .2) transparent; }
    .lw-layer { display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px;
      border: 0; border-radius: 6px; background: transparent; color: rgba(255, 255, 255, .7);
      font: inherit; font-size: 12px; text-align: left; cursor: pointer; }
    .lw-layer:hover { background: rgba(255, 255, 255, .06); color: #fff; }
    .lw-layer[aria-selected="true"] { background: rgba(255, 255, 255, .14); color: #fff; }
    .lw-layer-icon { width: 14px; flex: none; font: 600 11px/1 Georgia, serif; opacity: .6; text-align: center; }
    .lw-layer-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .lw-layer-hint { font-size: 10px; opacity: .45; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 45%; }
    .lw-type-label { margin: 2px 0 6px; font-size: 11px; font-weight: 600; letter-spacing: .02em; color: rgba(255, 255, 255, .5); }
    .lw-base-font { margin-bottom: 0; padding-bottom: 0; border-bottom: 0; }
    .lw-base-font > .dialkit-folder-header { min-height: 30px; }
    .lw-layers-label { margin-top: 10px; }
    .lw-layer-folder > .dialkit-folder-header { display: none !important; }
    .lw-layer-folder { border-bottom: 0; margin-bottom: 0; }
    .lw-text-outline { outline: 1.5px solid #4c8dff !important; outline-offset: 3px; }`;
  document.head.appendChild(tabCss);

  const sectionTitle = sec => {
    const t = sec.querySelector(':scope > .dialkit-folder-header .dialkit-folder-title');
    return t ? t.textContent.trim() : '';
  };

  /* Copy parameters / Save version / All versions become icon buttons in a
     row beside each section title, instead of two full-width rows. */
  function compactSections() {
    for (const sec of dialRoot.element.querySelectorAll('.dialkit-folder-section')) {
      const top = sec.querySelector(':scope > .dialkit-folder-header > .dialkit-folder-header-top');
      if (!top) continue;
      let row = top.querySelector(':scope > .lw-sec-actions');
      if (!row) {
        row = document.createElement('div');
        row.className = 'lw-sec-actions';
        // Clicking an icon must not fold the section or drag the panel
        for (const ev of ['pointerdown', 'mousedown', 'click']) row.addEventListener(ev, e => e.stopPropagation());
        const chevron = top.querySelector(':scope > .dialkit-folder-icon');
        top.insertBefore(row, chevron || null);
      }
      const copy = sec.querySelector(':scope > .dialkit-folder-header .dialkit-panel-section-toolbar > button');
      const actions = sec.querySelector(':scope > .dialkit-folder-content .dialkit-versions-actions');
      const wanted = [...(actions ? actions.children : []), copy].filter(Boolean);
      for (const b of wanted) {
        if (b.parentElement !== row) row.appendChild(b);
        if (!b.title) b.title = (b.getAttribute('aria-label') || b.textContent || '').trim();
        if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', b.title);
      }
    }
  }

  /* Text section, Figma style: a scrollable box listing every text layer;
     the selected layer's type controls show below it. */
  let selectedLayer = items[0] && items[0].key;
  try { selectedLayer = localStorage.getItem('lw-text-layer') || selectedLayer; } catch (e) {}
  const norm = t => String(t).toLowerCase().replace(/\s+/g, ' ').trim();
  const outline = (it, on) => it && it.nodes.forEach(n => n.classList.toggle('lw-text-outline', on));

  function textLayers() {
    const sec = [...dialRoot.element.querySelectorAll('.dialkit-folder-section')].find(x => sectionTitle(x) === 'Text');
    if (!sec) return;
    const inner = sec.querySelector(':scope > .dialkit-folder-content > .dialkit-folder-inner');
    if (!inner) return;
    // Layer folders, matched to the text items by label
    const folders = new Map();
    for (const f of inner.querySelectorAll(':scope > .dialkit-folder')) {
      const t = f.querySelector(':scope > .dialkit-folder-header .dialkit-folder-title');
      // DialKit titles folders from their key: heroTitle → "Hero Title"
      const keyTitle = k => k.replace(/([A-Z])/g, ' $1');
      const it = t && items.find(i => norm(keyTitle(i.key)) === norm(t.textContent) || norm(i.label) === norm(t.textContent));
      if (it) folders.set(it.key, f);
    }
    if (!folders.size) return;
    if (!folders.has(selectedLayer)) selectedLayer = items[0].key;

    let box = inner.querySelector(':scope > .lw-layers');
    if (!box) {
      box = document.createElement('div');
      box.className = 'lw-layers';
      box.setAttribute('role', 'listbox');
      box.setAttribute('aria-label', 'Text layers');
      for (const it of items) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'lw-layer';
        b.setAttribute('role', 'option');
        b.dataset.key = it.key;
        const hint = (it.def.text || '').replace(/\s*\|\s*/g, ' ');
        b.innerHTML = '<span class="lw-layer-icon">T</span><span class="lw-layer-name"></span><span class="lw-layer-hint"></span>';
        b.querySelector('.lw-layer-name').textContent = it.label;
        b.querySelector('.lw-layer-hint').textContent = hint;
        b.title = hint;
        b.addEventListener('click', () => {
          selectedLayer = it.key;
          try { localStorage.setItem('lw-text-layer', it.key); } catch (e) {}
          textLayers();
        });
        // Hovering a layer outlines that text on the page
        b.addEventListener('mouseenter', () => outline(it, true));
        b.addEventListener('mouseleave', () => outline(it, false));
        box.appendChild(b);
      }
      const mk = (cls, text) => { const d = document.createElement('div'); d.className = `lw-type-label ${cls}`; d.textContent = text; return d; };
      const first = folders.get(items[0].key) || inner.querySelector(':scope > .dialkit-folder');
      // Order: Base fonts · Layers (box) · Type (selected layer's controls)
      inner.insertBefore(mk('lw-base-label', 'Base fonts'), first);
      inner.insertBefore(mk('lw-layers-label', 'Layers'), first);
      inner.insertBefore(box, first);
      inner.insertBefore(mk('lw-type-only', 'Type'), first);
    }

    // Base fonts (the Fonts panel's Sans / Serif / Accent) live at the top of
    // Text: each layer whose Font is "Theme" uses them
    const fontSec = [...dialRoot.element.querySelectorAll('.dialkit-folder-section')].find(x => sectionTitle(x) === 'Fonts');
    const fontInner = fontSec && fontSec.querySelector(':scope > .dialkit-folder-content > .dialkit-folder-inner');
    const layersLabel = inner.querySelector(':scope > .lw-layers-label');
    if (fontInner && layersLabel) {
      for (const f of [...fontInner.querySelectorAll(':scope > .dialkit-folder')]) {
        f.classList.add('lw-base-font');
        inner.insertBefore(f, layersLabel);
      }
    }
    // Keep each layer's current words as its hint
    for (const b of box.children) {
      const v = TV && TV[b.dataset.key];
      if (v) { const h = String(v.text || '').replace(/\s*\|\s*/g, ' '); const el = b.querySelector('.lw-layer-hint'); if (el.textContent !== h) { el.textContent = h; b.title = h; } }
      b.setAttribute('aria-selected', String(b.dataset.key === selectedLayer));
    }
    // Only the selected layer's controls show, always open, without its header
    for (const [key, f] of folders) {
      const on = key === selectedLayer;
      f.style.display = on ? '' : 'none';
      f.classList.toggle('lw-layer-folder', on);
      if (on && f.dataset.open === 'false') f.querySelector(':scope > .dialkit-folder-header').click();
    }
  }

  function applyTabs() {
    compactSections();
    textLayers();
    const inner = dialRoot.element.querySelector('.dialkit-folder-root > .dialkit-folder-content > .dialkit-folder-inner');
    if (!inner) return;
    // The tabs live inside the root header, which DialKit keeps pinned at the
    // top while the inspector scrolls (and measures, so section titles pin
    // just below them)
    const header = dialRoot.element.querySelector('.dialkit-folder-root > .dialkit-panel-header');
    if (!header) return;
    let bar = header.querySelector(':scope > .lw-tabs');
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'lw-tabs';
      bar.setAttribute('role', 'tablist');
      for (const t of TABS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'lw-tab';
        b.setAttribute('role', 'tab');
        b.dataset.tab = t.id;
        b.textContent = t.label;
        b.addEventListener('click', () => {
          activeTab = t.id;
          try { localStorage.setItem('lw-inspector-tab', activeTab); } catch (e) {}
          applyTabs();
          // A tab with a single section opens it, so its controls show at once
          if (t.sections.length === 1) {
            const sec = [...inner.querySelectorAll(':scope > .dialkit-folder-section')]
              .find(x => sectionTitle(x) === t.sections[0]);
            if (sec && sec.dataset.open === 'false') sec.querySelector(':scope > .dialkit-folder-header').click();
          }
        });
        bar.appendChild(b);
      }
      // Keep header gestures (collapse, panel drag) from firing on the tabs
      for (const ev of ['pointerdown', 'mousedown', 'click']) bar.addEventListener(ev, e => e.stopPropagation());
      header.appendChild(bar);
    }
    const tab = TABS.find(t => t.id === activeTab) || TABS[0];
    bar.querySelectorAll('.lw-tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab.id)));

    // Category order, then show only this tab's sections
    const secs = [...inner.querySelectorAll(':scope > .dialkit-folder-section')];
    const rank = sec => { const i = ORDER.indexOf(sectionTitle(sec)); return i < 0 ? ORDER.length : i; };
    const sorted = [...secs].sort((a, b) => rank(a) - rank(b));
    if (sorted.some((sec, i) => sec !== secs[i])) sorted.forEach(sec => inner.appendChild(sec));
    let firstShown = true;
    for (const sec of secs) {
      const shown = tab.sections.includes(sectionTitle(sec));
      sec.style.display = shown ? '' : 'none';
      // The first section in a tab sits under the header's own divider: no second line
      sec.classList.toggle('lw-first-sec', shown && firstShown);
      if (shown) firstShown = false;
    }
  }

  // DialKit re-renders the panel as it opens and as panels register
  let tabRaf = 0;
  new MutationObserver(() => { cancelAnimationFrame(tabRaf); tabRaf = requestAnimationFrame(applyTabs); })
    .observe(dialRoot.element, { childList: true, subtree: true });
  applyTabs();

  /* ───────── Keep editor scrolling off the page ─────────
     Wheel/trackpad scrolling over the inspector, the timeline or the toggle
     scrolls only that UI. When it is already at its end (or doesn't scroll),
     the browser would hand the scroll to the page; this stops that. */
  const scrollCss = document.createElement('style');
  scrollCss.textContent = `.dialkit-root, .dialkit-root * { overscroll-behavior: contain; }`;
  document.head.appendChild(scrollCss);

  const canScroll = (el, dy, dx) => {
    const cs = getComputedStyle(el);
    if (dy && /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) {
      if (dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
    }
    if (dx && /(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) {
      if (dx < 0 ? el.scrollLeft > 0 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1) return true;
    }
    return false;
  };
  const isEditorUI = el => el && el.closest && el.closest('.dialkit-root, .lw-tl-toggle');
  window.addEventListener('wheel', e => {
    const ui = isEditorUI(e.target);
    if (!ui || e.ctrlKey || e.metaKey) return;          // pinch / Cmd-zoom stay with the timeline
    for (let el = e.target; el && el !== document.body; el = el.parentElement) {
      if (canScroll(el, e.deltaY, e.deltaX)) return;     // some editor area can take it
      if (el === ui) break;
    }
    e.preventDefault();                                  // nothing left to scroll: don't move the page
  }, { passive: false, capture: true });

  /* ───────── Timeline: Intro / Scroll tabs + mini-map ─────────
     One timeline at a time. The Scroll tab adds a mini-map of the page's three
     states (Hero · Peek · Grid): click one to jump there; the current state
     lights up and a thin bar follows the scroll position. */
  if (dock) {
    const TL_TABS = [
      { id: 'intro', label: 'Intro', match: n => /^intro/i.test(n) },
      { id: 'scroll', label: 'Scroll', match: n => /^scroll/i.test(n) },
    ];
    let tlTab = 'intro';
    try { tlTab = localStorage.getItem('lw-timeline-tab') || tlTab; } catch (e) {}

    const tlCss = document.createElement('style');
    tlCss.textContent = `
      /* Pinned strip: stays on top while the dock scrolls; timeline headers pin under it */
      .lw-tl-tabs { position: sticky; top: 0; z-index: 9; margin: 0 -12px; padding: 8px 12px 6px;
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        background: var(--dial-glass-bg, rgb(33,33,33)); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); }
      .lw-tl-pill { display: flex; align-items: center; gap: 2px; padding: 3px; width: max-content;
        border-radius: 9px; background: rgba(255,255,255,.06); }
      .dialkit-timeline-dock .dialkit-timeline-header { top: var(--lw-tl-tabs-h, 0px) !important; }
      /* Time ruler pins just under the map */
      .dialkit-timeline-dock .dialkit-timeline-ruler-row { top: calc(var(--lw-tl-tabs-h, 0px) + var(--lw-tl-map-h, 0px)) !important;
        z-index: 7; background: var(--dial-glass-bg, rgb(33,33,33)); }
      /* Playhead pins with the ruler; its time flag sits on the ruler, not over the map */
      .dialkit-timeline-dock .dialkit-timeline-playhead-anchor { top: calc(var(--lw-tl-tabs-h, 0px) + var(--lw-tl-map-h, 0px)) !important; }
      .dialkit-timeline-dock .dialkit-timeline-playhead-flag { margin-top: 9px; }
      /* The tabs name the timeline, so its own title is hidden (its slot keeps the buttons right) */
      .dialkit-timeline-dock .dialkit-timeline-title { visibility: hidden; }
      /* Each timeline's buttons sit in the tab strip; its own header row is gone */
      .dialkit-timeline-dock .dialkit-timeline-section > .dialkit-timeline-header { display: none !important; }
      .lw-tl-tabs > .dialkit-timeline-actions { margin-left: auto; }
      .dialkit-timeline-dock .dialkit-timeline-section { border-top: 0 !important; padding-top: 0 !important; }
      /* Timeline still scrolls (wheel / trackpad) but without visible scrollbars */
      .dialkit-timeline-dock, .dialkit-timeline-dock * { scrollbar-width: none; }
      .dialkit-timeline-dock::-webkit-scrollbar, .dialkit-timeline-dock *::-webkit-scrollbar { display: none; width: 0; height: 0; }
      .lw-tl-tabs > .dialkit-timeline-actions[data-lw-hidden] { display: none; }
      .lw-tl-tab { padding: 5px 14px; border: 0; border-radius: 7px; background: transparent; cursor: pointer;
        color: rgba(255,255,255,.55); font: inherit; font-size: 12px; font-weight: 500; }
      .lw-tl-tab:hover { color: rgba(255,255,255,.85); }
      .lw-tl-tab[aria-selected="true"] { background: rgba(255,255,255,.14); color: #fff; }
      /* Pinned under the tabs while the timeline scrolls */
      .lw-minimap { position: sticky; top: var(--lw-tl-tabs-h, 0px); z-index: 8; display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px 8px; margin: 0 -12px; padding: 0 12px 4px;
        background: var(--dial-glass-bg, rgb(33,33,33)); }
      .lw-stop { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 2px; border: 0; border-radius: 6px;
        background: rgba(255,255,255,.04); transition: background .15s;
        cursor: pointer; color: rgba(255,255,255,.55); font: inherit; font-size: 11px; text-align: left; }
      .lw-stop:hover { color: #fff; }
      /* Thumbnail keeps the page's real shape (no stretching) */
      .lw-thumb { display: block; flex: none; position: relative; height: 22px; aspect-ratio: var(--lw-page-ar, 1.6);
        border-radius: 3px; overflow: hidden; background: #1b1918;
        outline: 1px solid rgba(255,255,255,.08); outline-offset: -1px; transition: outline-color .15s; }
      .lw-stop[aria-current="true"] { color: #fff; }
      .lw-stop[aria-current="true"] { background: rgba(76,141,255,.14); }
      .lw-stop[aria-current="true"] .lw-thumb { outline: 1.5px solid #4c8dff; }
      .lw-thumb .ph1 { position: absolute; inset: 0; background: var(--poster) center 40% / cover no-repeat; }
      .lw-thumb .cream { position: absolute; left: 0; right: 0; bottom: 0; background: var(--cream, #f3e7d5); }
      .lw-thumb .ttl { position: absolute; left: 8%; height: 4px; border-radius: 2px; background: rgba(26,20,12,.75); }
      .lw-thumb .cell { position: absolute; border-radius: 2px; background-image: var(--sheet); background-size: 201.5% 201.5%; }
      .lw-thumb .card { position: absolute; border-radius: 2px; background: var(--card, #221d18); }
      /* Name and scroll time beside the thumbnail */
      .lw-stop:hover { background: rgba(255,255,255,.08); }
      .lw-live { position: absolute; left: 0; top: 0; transform-origin: 0 0; pointer-events: none; }
      .lw-thumb.has-live > :not(.lw-live) { display: none; }
      .lw-tag { display: flex; align-items: baseline; gap: 6px; min-width: 0; text-align: left; line-height: 1.2; white-space: nowrap; }
      .lw-tag b { font-weight: 500; font-size: 11px; color: #fff; }
      .lw-tag em { font-style: normal; font-size: 10px; color: rgba(255,255,255,.5); }
      .lw-progress { grid-column: 1 / -1; position: relative; height: 2px; border-radius: 1px; background: rgba(255,255,255,.1); }
      .lw-progress i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 1px; background: #4c8dff; }`;
    document.head.appendChild(tlCss);

    const sectionName = sec => {
      const id = sec.querySelector('.dialkit-timeline-identity');
      return id ? id.textContent.trim() : '';
    };
    const TS = DialKit.TimelineStore;
    const INTRO_ID = 'lw-intro-v2';
    const introLen = () => { const t = TS.getTransport(INTRO_ID); return (t && t.duration) || INTRO.duration; };
    const introClip = k => { const v = introTL && introTL.getValues()[k]; return v ? { at: v.at, dur: v.duration } : { at: INTRO[k].at, dur: INTRO[k].duration }; };
    // Map stops per tab: Scroll stops are scroll positions, Intro stops are intro times
    const STOPS = {
      scroll: () => [
        { id: 'hero', label: 'Hero', at: 0 },
        { id: 'peek', label: 'Peek', at: peekAt() },
        { id: 'grid', label: 'Grid', at: STEP2 },
      ],
      intro: () => {
        const g = introClip('videoGrow');
        return [
          { id: 'loader', label: 'Loader', at: Math.max(0, Math.min(0.3, g.at - 0.05)) },
          { id: 'grow', label: 'Grow', at: g.at + g.dur * 0.5 },
          { id: 'reveal', label: 'Hero', at: introLen() },
        ];
      },
    };
    const thumbHTML = {
      hero: '<span class="ph1"></span>',
      peek: '<span class="ph1"></span><span class="cream" style="height:38%"><span class="ttl" style="top:22%;width:38%"></span><span class="ttl" style="top:55%;width:24%;opacity:.5"></span></span>',
      grid: '<span class="cream" style="top:0"><span class="ttl" style="top:9%;width:34%"></span><span class="cell" style="left:6%;top:26%;width:44%;height:66%;background-position:100% 0"></span><span class="card" style="left:54%;top:26%;width:40%;height:30%"></span><span class="cell" style="left:54%;top:60%;width:40%;height:32%;background-position:100% 100%"></span></span>',
      loader: '<span class="cream" style="top:0"><span class="ph1" style="inset:auto;left:44%;top:42%;width:12%;height:34%;border-radius:2px"></span></span>',
      grow: '<span class="cream" style="top:0"><span class="ph1" style="inset:auto;left:18%;top:14%;width:64%;height:78%;border-radius:3px"></span></span>',
      reveal: '<span class="ph1"></span>',
    };
    const pageY = () => (E.lenis ? E.lenis.scroll : scrollY) / (E.H || innerHeight);
    function goToStop(kind, at) {
      if (kind === 'scroll') return jump(at);
      // Intro: back to the top, then hold the intro at that moment
      if (pageY() > 0.002 && E.lenis) E.lenis.scrollTo(0, { immediate: true, force: true });
      else if (pageY() > 0.002) window.scrollTo(0, 0);
      TS.pause(INTRO_ID);
      TS.seek(INTRO_ID, at);
    }

    function applyTimelineTabs() {
      const dk = dock.element.querySelector('.dialkit-timeline-dock');
      if (!dk) return;
      let bar = dk.querySelector(':scope > .lw-tl-tabs');
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'lw-tl-tabs';
        const pill = document.createElement('div');
        pill.className = 'lw-tl-pill';
        pill.setAttribute('role', 'tablist');
        bar.appendChild(pill);
        for (const t of TL_TABS) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'lw-tl-tab';
          b.setAttribute('role', 'tab');
          b.dataset.tab = t.id;
          b.textContent = t.label;
          b.addEventListener('click', () => {
            const changed = tlTab !== t.id;
            tlTab = t.id;
            try { localStorage.setItem('lw-timeline-tab', tlTab); } catch (e) {}
            applyTimelineTabs();
            // Going to Intro plays the intro from the top
            if (t.id === 'intro' && changed) replay();
          });
          pill.appendChild(b);
        }
        dk.insertBefore(bar, dk.firstChild);
        // Timeline headers pin just below the strip, whatever its height
        new ResizeObserver(() => dk.style.setProperty('--lw-tl-tabs-h', `${bar.offsetHeight}px`)).observe(bar);
      }
      bar.querySelectorAll('.lw-tl-tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tlTab)));
      const active = TL_TABS.find(t => t.id === tlTab) || TL_TABS[0];
      for (const sec of dk.querySelectorAll(':scope > .dialkit-timeline-section')) {
        const name = sectionName(sec);
        const isActive = active.match(name);
        sec.style.display = isActive ? '' : 'none';
        // Move this timeline's buttons (play, replay, versions, copy, fold) into
        // the strip; if DialKit re-renders them, the new set replaces the old
        const tab = TL_TABS.find(t => t.match(name));
        const fresh = sec.querySelector(':scope > .dialkit-timeline-header > .dialkit-timeline-actions');
        if (tab && fresh) {
          bar.querySelectorAll(`:scope > .dialkit-timeline-actions[data-lw-for="${tab.id}"]`).forEach(old => old.remove());
          fresh.dataset.lwFor = tab.id;
          bar.appendChild(fresh);
        }
        if (tab) {
          bar.querySelectorAll(`:scope > .dialkit-timeline-actions[data-lw-for="${tab.id}"]`).forEach(a => {
            if (isActive) a.removeAttribute('data-lw-hidden'); else a.setAttribute('data-lw-hidden', '');
          });
        }
        // Each timeline gets its mini-map between its header and its tracks
        if (tab && !sec.querySelector(':scope > .lw-minimap')) {
          const kind = tab.id;
          const map = document.createElement('div');
          map.className = 'lw-minimap';
          map.dataset.kind = kind;
          for (const st of STOPS[kind]()) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'lw-stop';
            b.dataset.stop = st.id;
            b.innerHTML = `<span class="lw-thumb">${thumbHTML[st.id]}</span><span class="lw-tag"><b>${st.label}</b><em></em></span>`;
            b.setAttribute('aria-label', `Jump to ${st.label}`);
            b.addEventListener('click', () => goToStop(kind, STOPS[kind]().find(x => x.id === st.id).at));
            map.appendChild(b);
          }
          const prog = document.createElement('div');
          prog.className = 'lw-progress';
          prog.innerHTML = '<i></i>';
          map.appendChild(prog);   // progress bar lives inside the pinned map
          const body = sec.querySelector(':scope > .dialkit-timeline-body');
          sec.insertBefore(map, body);
          // The ruler pins below the map, whatever its height
          new ResizeObserver(() => sec.style.setProperty('--lw-tl-map-h', `${map.offsetHeight}px`)).observe(map);
        }
      }
    }

    /* Live thumbnails: when the page rests at a state, a copy of the real page
       (current text, fonts, colours, photos, the video's current frame) is
       scaled into that state's thumbnail. Refreshed every few seconds while
       resting there, so edits show up. Unvisited states keep the sketch. */
    function snapshot(map, stopId) {
      const thumb = map.querySelector(`.lw-stop[data-stop="${stopId}"] .lw-thumb`);
      const stage = document.getElementById('stage');
      if (!thumb || !stage) return;
      const W = stage.clientWidth, H = stage.clientHeight;
      if (!W || !H || !thumb.clientHeight) return;
      const clone = stage.cloneNode(true);
      clone.removeAttribute('id');
      clone.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
      clone.querySelectorAll('.lw-text-outline').forEach(n => n.classList.remove('lw-text-outline'));
      clone.style.cssText += ';position:absolute;left:0;top:0;right:auto;bottom:auto;width:' + W + 'px;height:' + H + 'px;overflow:hidden;background:var(--cream);transform:none;';
      // The video becomes a still of its current frame
      const v = stage.querySelector('video'), cv = clone.querySelector('video');
      if (cv) {
        const c = document.createElement('canvas');
        c.width = 480; c.height = Math.round(480 * ((v && v.videoHeight) || 9) / ((v && v.videoWidth) || 16));
        c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;';
        try { if (v && v.readyState >= 2) c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); } catch (e) {}
        cv.replaceWith(c);
      }
      const holder = document.createElement('div');
      holder.className = 'lw-live';
      holder.style.width = W + 'px';
      holder.style.height = H + 'px';
      holder.style.transform = `scale(${thumb.clientHeight / H})`;
      holder.appendChild(clone);
      thumb.querySelectorAll(':scope > .lw-live').forEach(n => n.remove());
      thumb.appendChild(holder);
      thumb.classList.add('has-live');
    }
    const shotAt = {};

    // Live state per tab: which stop is current, progress, and snapshots
    const lastMini = {};
    let restKey = '', restSince = 0;
    function updateMap(map, kind, pos, len, rested) {
      const H = E.H || innerHeight;
      const ar = ((document.getElementById('stage').clientWidth || innerWidth) / H).toFixed(3);
      if (map.style.getPropertyValue('--lw-page-ar') !== ar) map.style.setProperty('--lw-page-ar', ar);
      const st = STOPS[kind]();
      const near = st.reduce((a, b) => (Math.abs(b.at - pos) < Math.abs(a.at - pos) ? b : a));
      const now = performance.now();
      const shotKey = kind + near.id;
      if (rested && Math.abs(near.at - pos) < (kind === 'intro' ? 0.04 : 0.01) && now - (shotAt[shotKey] || 0) > 2500) {
        shotAt[shotKey] = now;
        snapshot(map, near.id);
      }
      const key = `${near.id}|${pos.toFixed(3)}|${st.map(x => x.at.toFixed(3)).join(',')}`;
      if (key === lastMini[kind]) return;
      lastMini[kind] = key;
      for (const b of map.querySelectorAll('.lw-stop')) {
        const s2 = st.find(x => x.id === b.dataset.stop);
        b.setAttribute('aria-current', String(b.dataset.stop === near.id && Math.abs(near.at - pos) < (kind === 'intro' ? 0.15 : 0.08)));
        b.querySelector('em').textContent = `${s2.at.toFixed(2)}s`;
      }
      const bar = map.querySelector('.lw-progress > i');
      if (bar) bar.style.width = `${Math.max(0, Math.min(1, pos / len)) * 100}%`;
    }

    dockTick = () => {
      if (dock.element.hidden) return;
      const map = dock.element.querySelector(`.lw-minimap[data-kind="${tlTab}"]`);
      const it = TS.getTransport(INTRO_ID);
      const introDone = !it || (!it.playing && it.time >= it.duration - 0.01);
      const y = pageY();
      const now = performance.now();
      if (tlTab === 'intro') {
        // Once the intro has finished, scrolling down moves the timeline to Scroll
        if (introDone && y > 0.02) {
          tlTab = 'scroll';
          try { localStorage.setItem('lw-timeline-tab', tlTab); } catch (e) {}
          applyTimelineTabs();
          return;
        }
        if (!map || !it) return;
        const k = `i${it.time.toFixed(3)}${it.playing}`;
        if (k !== restKey) { restKey = k; restSince = now; }
        // Snapshot while the page is at the top: a paused moment, or the play passing a stop
        const rested = y < 0.005 && (it.playing || now - restSince > 300);
        updateMap(map, 'intro', it.time, it.duration, rested);
        return;
      }
      if (!map) return;
      const pos = Math.max(0, Math.min(STEP2, y));
      const k = `s${pos.toFixed(3)}`;
      if (k !== restKey) { restKey = k; restSince = now; }
      updateMap(map, 'scroll', pos, STEP2, introDone && now - restSince > 400);
    };

    let tlRaf = 0;
    new MutationObserver(() => { cancelAnimationFrame(tlRaf); tlRaf = requestAnimationFrame(applyTimelineTabs); })
      .observe(dock.element, { childList: true, subtree: true });
    applyTimelineTabs();
  }
})();
