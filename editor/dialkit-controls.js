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
  if (!reduce) {
    const introTL = DialKit.createDialTimeline('Intro', INTRO, { id: 'lw-intro', persist: true, autoplay: false });
    const scrollTL = DialKit.createDialTimeline('Scroll  (1s = 1 screen)', SCROLL, { id: 'lw-scroll', persist: true, autoplay: false });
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
        position: fixed; left: 12px; bottom: 12px; z-index: 9999;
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
    const GAP = 12;
    const stage = document.getElementById('stage');
    const canvasCss = document.createElement('style');
    canvasCss.textContent = `
      html.lw-canvas, html.lw-canvas body { background: #0e0e0e; }
      html.lw-canvas #stage { border-radius: 10px; box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 12px 40px rgba(0,0,0,.45); }
      #stage { transform-origin: 0 0; transition: transform .3s cubic-bezier(.2,.7,.2,1), border-radius .3s; }`;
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
          bottom = Math.round(Hh - d.top + 8);
          left = Math.round(d.left);
        } else {
          const pg = stage.getBoundingClientRect();
          bottom = Math.round(Hh - pg.bottom + GAP);
          left = Math.round(pg.left + GAP);
        }
        const pos = `${left}px ${bottom}px`;
        if (pos !== lastBtn) { tlBtn.style.left = `${left}px`; tlBtn.style.bottom = `${bottom}px`; lastBtn = pos; }
      }

      // Canvas: the page shrinks to make room for whatever editor UI is open,
      // keeping its real layout, scaled and centred. Inspector open → space
      // left of it; timeline open → space above it. With the inspector closed
      // the page uses the full width (no empty inspector column).
      let canvas = 'none';
      if (panelOpen || d) {
        const fw = (panelOpen ? p.left - GAP : W - GAP) - GAP;
        const fh = (d ? d.top - GAP : Hh - GAP) - GAP;
        const sc = Math.max(0.1, Math.min(fw / W, fh / Hh));
        const x = GAP + (fw - W * sc) / 2, y = GAP + (fh - Hh * sc) / 2;
        canvas = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${sc.toFixed(4)})`;
      }
      if (canvas !== lastCanvas) {
        stage.style.transform = canvas === 'none' ? '' : canvas;
        root.classList.toggle('lw-canvas', canvas !== 'none');
        lastCanvas = canvas;
      }
    };
  }

  const SANS = ['Inter', 'Manrope', 'DM Sans', 'Work Sans', 'Outfit', 'system-ui'];
  const SERIF = ['Libre Caslon Text', 'Cormorant Garamond', 'Playfair Display', 'EB Garamond', 'DM Serif Display'];
  const ACCENT = ['Fraunces', 'Instrument Serif', 'Newsreader', 'Italiana', 'Cormorant'];

  const kit = DialKit.createDialKit('Lumen & Wick', {
    playback: {
      replay: { type: 'action', label: 'Replay intro' },
      skip: { type: 'action', label: 'Skip intro' },
      hero: { type: 'action', label: 'Go to hero' },
      peek: { type: 'action', label: 'Go to peek' },
      grid: { type: 'action', label: 'Go to grid' },
    },
    loader: {
      tileScale: [P.tileScale, 0.5, 1.8, 0.01],
      glow: [P.glow, 0, 1.5, 0.05],
      shade: [P.shade, 0, 1, 0.05],
    },
    scrollFeel: {
      lerp: [P.lerp, 0.01, 0.3, 0.005],
      tilt: [P.tilt, 0, 30, 0.5],
      trail: [P.trail, 0.02, 1, 0.01],
      blur: [P.blur, 0, 24, 0.5],
    },
    themeFonts: {
      _collapsed: true,
      sans: { type: 'select', options: SANS, default: 'Inter' },
      sansCustom: { type: 'text', default: '', placeholder: 'Any Google Font, e.g. Sora' },
      sansUpload: { type: 'action', label: 'Upload font file…' },
      serif: { type: 'select', options: SERIF, default: 'Libre Caslon Text' },
      serifCustom: { type: 'text', default: '', placeholder: 'Any Google Font, e.g. Lora' },
      serifUpload: { type: 'action', label: 'Upload font file…' },
      accent: { type: 'select', options: ACCENT, default: 'Fraunces' },
      accentCustom: { type: 'text', default: '', placeholder: 'Any Google Font, e.g. Gloock' },
      accentUpload: { type: 'action', label: 'Upload font file…' },
    },
    photoCard: {
      _collapsed: true,
      cutEvery: [P.cutEvery, 0.5, 6, 0.02],
      pushIn: [P.pushIn, 0, 0.25, 0.005],
    },
    palette: {
      _collapsed: true,
      amber: { type: 'color', default: '#e3a04a' },
      cream: { type: 'color', default: '#f3e7d5' },
      stage: { type: 'color', default: '#181616' },
      card: { type: 'color', default: '#221d18' },
    },
    debug: {
      _collapsed: true,
      showSlots: false,
    },
  }, {
    id: 'lumen-wick-v2',
    persist: true,
    onAction: path => {
      const a = String(path).split('.').pop();
      if (a === 'replay') replay();
      else if (a === 'skip') skipIntro();
      else if (a === 'hero') jump(0);
      else if (a === 'peek') jump(peekAt());
      else if (a === 'grid') jump(STEP2);
      else if (a.endsWith('Upload')) {
        const role = a.slice(0, -6);
        pickFontFile().then(name => { if (name) kit.setValue(`themeFonts.${role}Custom`, name); });
      }
    },
  });

  let fontTimer = 0;
  kit.subscribe(v => {
    const lo = v.loader, sc = v.scrollFeel, ty = v.themeFonts, pc = v.photoCard, pal = v.palette;


    const tileChanged = P.tileScale !== lo.tileScale;
    P.tileScale = lo.tileScale;
    P.glow = lo.glow;
    P.shade = lo.shade;

    P.lerp = sc.lerp;
    if (E.lenis) E.lenis.options.lerp = sc.lerp;
    P.tilt = sc.tilt;
    P.trail = sc.trail;
    P.blur = sc.blur;

    // Debounced so typing a custom name doesn't request every partial word
    clearTimeout(fontTimer);
    fontTimer = setTimeout(() => {
      setFont('sans', ty.sansCustom || ty.sans);
      setFont('serif', ty.serifCustom || ty.serif);
      setFont('accent', ty.accentCustom || ty.accent);
    }, 500);

    P.cutEvery = pc.cutEvery;
    P.pushIn = pc.pushIn;

    root.style.setProperty('--amber', pal.amber);
    root.style.setProperty('--cream', pal.cream);
    root.style.setProperty('--stage', pal.stage);
    root.style.setProperty('--card', pal.card);

    body.classList.toggle('show-slots', !!v.debug.showSlots);
    if (tileChanged) measure();
  });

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
})();
