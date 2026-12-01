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

  /* ───────── DialKit Studio ─────────
     The editor layout (inspector tabs, layers list, timeline tabs with live
     mini-maps, the page area beside the editor) is built into DialKit as
     createDialStudio(). This file only passes what is specific to this page. */
  const TS = DialKit.TimelineStore;
  const INTRO_ID = 'lw-intro-v2';
  const introT = () => TS.getTransport(INTRO_ID);
  const introLen = () => { const t = introT(); return (t && t.duration) || INTRO.duration; };
  const introDone = () => { const t = introT(); return !t || (!t.playing && t.time >= t.duration - 0.01); };
  const introClip = k => { const v = introTL && introTL.getValues()[k]; return v ? { at: v.at, dur: v.duration } : { at: INTRO[k].at, dur: INTRO[k].duration }; };
  const pageY = () => (E.lenis ? E.lenis.scroll : scrollY) / (E.H || innerHeight);

  // Sketches shown in a mini-map stop until its live snapshot exists
  const sketchCss = document.createElement('style');
  sketchCss.textContent = `
    .dks-thumb .ph1 { position: absolute; inset: 0; background: var(--poster) center 40% / cover no-repeat; }
    .dks-thumb .cream { position: absolute; left: 0; right: 0; bottom: 0; background: var(--cream, #f3e7d5); }
    .dks-thumb .ttl { position: absolute; left: 8%; height: 4px; border-radius: 2px; background: rgba(26,20,12,.75); }
    .dks-thumb .cell { position: absolute; border-radius: 2px; background-image: var(--sheet); background-size: 201.5% 201.5%; }
    .dks-thumb .card { position: absolute; border-radius: 2px; background: var(--card, #221d18); }
    .lw-text-outline { outline: 1.5px solid #4c8dff !important; outline-offset: 3px; }`;
  document.head.appendChild(sketchCss);
  const SKETCH = {
    hero: '<span class="ph1"></span>',
    peek: '<span class="ph1"></span><span class="cream" style="height:38%"><span class="ttl" style="top:22%;width:38%"></span><span class="ttl" style="top:55%;width:24%;opacity:.5"></span></span>',
    grid: '<span class="cream" style="top:0"><span class="ttl" style="top:9%;width:34%"></span><span class="cell" style="left:6%;top:26%;width:44%;height:66%;background-position:100% 0"></span><span class="card" style="left:54%;top:26%;width:40%;height:30%"></span><span class="cell" style="left:54%;top:60%;width:40%;height:32%;background-position:100% 100%"></span></span>',
    loader: '<span class="cream" style="top:0"><span class="ph1" style="inset:auto;left:44%;top:42%;width:12%;height:34%;border-radius:2px"></span></span>',
    grow: '<span class="cream" style="top:0"><span class="ph1" style="inset:auto;left:18%;top:14%;width:64%;height:78%;border-radius:3px"></span></span>',
    reveal: '<span class="ph1"></span>',
  };

  const studio = DialKit.createDialStudio({
    theme: 'dark',
    gap: 4,
    rootAttribute: 'data-lenis-prevent',
    page: { element: document.getElementById('stage'), unitVars: { width: '--vw1', height: '--vh1' }, onResize: measure },
    inspector: {
      tabs: [
        { id: 'controls', label: 'Controls', sections: ['Text', 'Media', 'Colours', 'Debug'] },
        { id: 'playback', label: 'Playback', sections: ['Playback'] },
      ],
      order: ['Text', 'Media', 'Colours', 'Debug', 'Playback', 'Fonts'],
      storageKey: 'lw-inspector-tab',
    },
    layers: {
      section: 'Text',
      baseSection: 'Fonts',
      labels: { base: 'Base fonts', layers: 'Layers', controls: 'Type' },
      ariaLabel: 'Text layers',
      storageKey: 'lw-text-layer',
      items: items.map(it => ({
        key: it.key,
        label: it.label,
        hint: () => String((TV && TV[it.key] ? TV[it.key].text : it.def.text) || '').replace(/\s*\|\s*/g, ' '),
        highlight: on => it.nodes.forEach(n => n.classList.toggle('lw-text-outline', on)),
      })),
    },
    timeline: reduce ? undefined : {
      storageKey: 'lw-timeline-tab',
      // Going to Intro plays the intro from the top
      onSelect: (id) => { if (id === 'intro') replay(); },
      tabs: [
        {
          id: 'intro', label: 'Intro', match: 'Intro',
          map: {
            stops: () => {
              const g = introClip('videoGrow');
              return [
                { id: 'loader', label: 'Loader', at: Math.max(0, Math.min(0.3, g.at - 0.05)) },
                { id: 'grow', label: 'Grow', at: g.at + g.dur * 0.5 },
                { id: 'reveal', label: 'Hero', at: introLen() },
              ];
            },
            position: () => { const t = introT(); return t ? t.time : 0; },
            length: introLen,
            go: (stop) => {
              // Back to the top, then hold the intro at that moment
              if (pageY() > 0.002) { if (E.lenis) E.lenis.scrollTo(0, { immediate: true, force: true }); else window.scrollTo(0, 0); }
              TS.pause(INTRO_ID);
              TS.seek(INTRO_ID, stop.at);
            },
            live: () => pageY() < 0.005,
            capturePlaying: () => { const t = introT(); return !!(t && t.playing); },
            snapTolerance: 0.04,
            currentTolerance: 0.15,
            sketch: SKETCH,
          },
        },
        {
          id: 'scroll', label: 'Scroll', match: 'Scroll',
          map: {
            stops: () => [
              { id: 'hero', label: 'Hero', at: 0 },
              { id: 'peek', label: 'Peek', at: peekAt() },
              { id: 'grid', label: 'Grid', at: STEP2 },
            ],
            position: () => Math.max(0, Math.min(STEP2, pageY())),
            length: () => STEP2,
            go: (stop) => jump(stop.at),
            live: introDone,
            sketch: SKETCH,
          },
        },
      ],
    },
  });

  // Once the intro has finished, scrolling down moves the timeline to Scroll
  if (!reduce) {
    const follow = () => {
      requestAnimationFrame(follow);
      if (studio.isTimelineVisible() && studio.getTimelineTab() === 'intro' && introDone() && pageY() > 0.02) studio.setTimelineTab('scroll');
    };
    requestAnimationFrame(follow);
  }
})();
