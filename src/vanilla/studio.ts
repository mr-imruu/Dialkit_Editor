/**
 * DialKit Studio — an editor layout on top of the parameter panel and the
 * timeline dock (vanilla).
 *
 * - Inspector: tabs that group panels, compact icon actions beside section
 *   titles, no dividers, full height, flat.
 * - Layers: a list that picks which folder of a panel is shown (Figma-style),
 *   with optional "base" folders pulled in from another panel.
 * - Timeline: one timeline per tab, a round toggle that rides on the dock,
 *   buttons in the tab strip, pinned header / map / ruler, and per-tab
 *   mini-maps whose thumbnails become live snapshots of the page.
 * - Page: the host page reflows beside the open inspector and scales above the
 *   open timeline, with a gap and rounded corners.
 *
 * Styles live in theme.css under html[data-dialkit-studio].
 */
import { createDialRoot } from './DialRoot';
import type { DialRootOptions } from './DialRoot';
import { createDialTimelineRoot } from './DialTimeline';
import type { DialTimelineHandle } from './DialTimeline';
import { setAutoVersionThumbnails } from '../versions/controller';

export interface StudioTab {
  id: string;
  label: string;
  /** Panel (section) names shown on this tab. */
  sections: string[];
}

export interface StudioStop {
  id: string;
  label: string;
  /** Position in the map's units (seconds, scroll heights…). */
  at: number;
}

export interface StudioMap {
  stops(): StudioStop[];
  /** Current position, in the same units as the stops. */
  position(): number;
  /** Total length, for the progress bar. */
  length(): number;
  go(stop: StudioStop): void;
  /** Placeholder HTML per stop id, shown until a live snapshot exists. */
  sketch?: Record<string, string>;
  /** True when snapshots are allowed at all right now (default: always). */
  live?(): boolean;
  /** True to snapshot while moving (e.g. a timeline playing past a stop);
   *  otherwise a stop is captured once the position rests for a moment. */
  capturePlaying?(): boolean;
  /** How close to a stop counts as "at" it for snapshots. Default 0.01. */
  snapTolerance?: number;
  /** How close to a stop highlights it. Default 0.08. */
  currentTolerance?: number;
  /** Format a stop's position. Default `0.00s`. */
  format?(at: number): string;
}

export interface StudioTimelineTab {
  id: string;
  label: string;
  /** Which dock section belongs to this tab: a title prefix or a test. */
  match: string | ((title: string) => boolean);
  map?: StudioMap;
}

export interface StudioLayer {
  key: string;
  label: string;
  hint?(): string;
  highlight?(on: boolean): void;
}

export interface StudioLayers {
  /** Panel whose folders are the layers. */
  section: string;
  items: StudioLayer[];
  /** Panel whose folders are pulled to the top as base settings. */
  baseSection?: string;
  labels?: { base?: string; layers?: string; controls?: string };
  ariaLabel?: string;
  storageKey?: string;
}

export interface StudioPage {
  element: HTMLElement;
  /** CSS variables set to 1% of the page area's width / height. */
  unitVars?: { width?: string; height?: string };
  /** Called after the page area changes size (re-measure layout). */
  onResize?(): void;
}

export interface DialStudioOptions {
  theme?: DialRootOptions['theme'];
  /** Spacing between screen edges, panel, dock and page. Default 4. */
  gap?: number;
  inspector?: {
    tabs?: StudioTab[];
    /** Section order; sections not on any tab are hidden. */
    order?: string[];
    storageKey?: string;
  };
  timeline?: {
    tabs: StudioTimelineTab[];
    storageKey?: string;
    /** Called when the user picks a timeline tab (not for setTimelineTab). */
    onSelect?(id: string, previous: string): void;
  };
  layers?: StudioLayers;
  page?: StudioPage;
  /** Extra attribute set on every Studio root, e.g. "data-lenis-prevent". */
  rootAttribute?: string;
  /** Keep wheel scrolling over editor UI off the page. Default true. */
  isolateScroll?: boolean;
  /** Capture each panel's version thumbnail automatically after load.
   *  Default false: rasterizing a media-heavy page can stall it for seconds;
   *  thumbnails are still taken when a version is saved. */
  autoThumbnails?: boolean;
}

export interface DialStudio {
  root: ReturnType<typeof createDialRoot>;
  dock: DialTimelineHandle;
  getTimelineTab(): string;
  setTimelineTab(id: string): void;
  isTimelineVisible(): boolean;
  refresh(): void;
  destroy(): void;
}

const store = {
  get(key: string | undefined, fallback: string) {
    if (!key) return fallback;
    try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
  },
  set(key: string | undefined, value: string) {
    if (!key) return;
    try { localStorage.setItem(key, value); } catch { /* storage unavailable */ }
  },
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim();
const keyTitle = (k: string) => k.replace(/([A-Z])/g, ' $1');
const stopGestures = (node: HTMLElement) => {
  for (const ev of ['pointerdown', 'mousedown', 'click']) node.addEventListener(ev, (e) => e.stopPropagation());
};
const titleOf = (folder: Element) => {
  const t = folder.querySelector(':scope > .dialkit-folder-header .dialkit-folder-title');
  return t ? (t.textContent || '').trim() : '';
};

export function createDialStudio(options: DialStudioOptions = {}): DialStudio {
  const html = document.documentElement;
  const gap = options.gap ?? 4;
  html.setAttribute('data-dialkit-studio', '');
  setAutoVersionThumbnails(options.autoThumbnails ?? false);
  html.style.setProperty('--dks-gap', `${gap}px`);

  const attr = options.rootAttribute;
  const mark = (node: HTMLElement) => { if (attr) node.setAttribute(attr, ''); };

  /* ───── Dock + toggle ───── */
  let onDockVisibility: (v: boolean) => void = () => {};
  const dock = createDialTimelineRoot({
    theme: options.theme ?? 'dark', defaultVisible: false, defaultOpen: true,
    onVisibilityChange: (v) => onDockVisibility(v),
  });
  mark(dock.element);

  const toggle = el('button', 'dks-tl-toggle');
  toggle.type = 'button';
  toggle.innerHTML = '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 4h7M5 8h9M2 12h5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  mark(toggle);
  document.body.appendChild(toggle);
  let dockShown = false;
  const reflect = (v: boolean) => {
    dockShown = v;
    toggle.setAttribute('aria-pressed', String(v));
    const label = v ? 'Hide timeline' : 'Show timeline';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
  };
  onDockVisibility = reflect;
  toggle.addEventListener('click', () => { const next = !dockShown; dock.setVisible(next); reflect(next); });
  reflect(false);

  /* ───── Inspector ───── */
  const root = createDialRoot({ position: 'top-right', theme: options.theme ?? 'dark', defaultOpen: false });
  mark(root.element);
  root.element.style.zIndex = '1000';

  const sections = () => [...root.element.querySelectorAll<HTMLElement>('.dialkit-folder-section')];
  const sectionBy = (name: string) => sections().find((s) => titleOf(s) === name);
  const innerOf = (sec: Element) => sec.querySelector<HTMLElement>(':scope > .dialkit-folder-content > .dialkit-folder-inner');

  function compactSections() {
    for (const sec of sections()) {
      const top = sec.querySelector<HTMLElement>(':scope > .dialkit-folder-header > .dialkit-folder-header-top');
      if (!top) continue;
      let row = top.querySelector<HTMLElement>(':scope > .dks-sec-actions');
      if (!row) {
        row = el('div', 'dks-sec-actions');
        stopGestures(row);
        top.insertBefore(row, top.querySelector(':scope > .dialkit-folder-icon'));
      }
      const copy = sec.querySelector<HTMLElement>(':scope > .dialkit-folder-header .dialkit-panel-section-toolbar > button');
      const actions = sec.querySelector(':scope > .dialkit-folder-content .dialkit-versions-actions');
      const wanted = [...(actions ? Array.from(actions.children) as HTMLElement[] : []), copy].filter(Boolean) as HTMLElement[];
      for (const b of wanted) {
        if (b.parentElement !== row) row.appendChild(b);
        if (!b.title) b.title = (b.getAttribute('aria-label') || b.textContent || '').trim();
        if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', b.title);
      }
    }
  }

  /* Layers */
  const lay = options.layers;
  let selected = lay ? store.get(lay.storageKey, lay.items[0]?.key ?? '') : '';
  const opened = new WeakSet<HTMLElement>();
  function applyLayers() {
    if (!lay) return;
    const sec = sectionBy(lay.section);
    const inner = sec && innerOf(sec);
    if (!inner) return;
    const folders = new Map<string, HTMLElement>();
    for (const f of inner.querySelectorAll<HTMLElement>(':scope > .dialkit-folder')) {
      const t = norm(titleOf(f));
      const it = lay.items.find((i) => norm(keyTitle(i.key)) === t || norm(i.label) === t);
      if (it) folders.set(it.key, f);
    }
    if (!folders.size) return;
    if (!folders.has(selected)) selected = lay.items[0].key;

    let box = inner.querySelector<HTMLElement>(':scope > .dks-layers');
    if (!box) {
      box = el('div', 'dks-layers');
      box.setAttribute('role', 'listbox');
      box.setAttribute('aria-label', lay.ariaLabel ?? `${lay.section} layers`);
      for (const it of lay.items) {
        const b = el('button', 'dks-layer');
        b.type = 'button';
        b.setAttribute('role', 'option');
        b.dataset.key = it.key;
        b.append(el('span', 'dks-layer-icon', 'T'), el('span', 'dks-layer-name', it.label), el('span', 'dks-layer-hint'));
        b.addEventListener('click', () => { selected = it.key; store.set(lay.storageKey, it.key); runInspector(); });
        b.addEventListener('mouseenter', () => it.highlight?.(true));
        b.addEventListener('mouseleave', () => it.highlight?.(false));
        box.appendChild(b);
      }
      const first = folders.get(lay.items[0].key) || inner.querySelector(':scope > .dialkit-folder');
      if (lay.baseSection) inner.insertBefore(el('div', 'dks-label dks-label-base', lay.labels?.base ?? 'Base'), first);
      inner.insertBefore(el('div', 'dks-label dks-label-layers', lay.labels?.layers ?? 'Layers'), first);
      inner.insertBefore(box, first);
      inner.insertBefore(el('div', 'dks-label dks-label-controls', lay.labels?.controls ?? 'Properties'), first);
    }
    // Base folders from another panel sit above the list
    if (lay.baseSection) {
      const baseSec = sectionBy(lay.baseSection);
      const baseInner = baseSec && innerOf(baseSec);
      const label = inner.querySelector(':scope > .dks-label-layers');
      if (baseInner && label) {
        for (const f of Array.from(baseInner.querySelectorAll<HTMLElement>(':scope > .dialkit-folder'))) {
          f.classList.add('dks-base-folder');
          inner.insertBefore(f, label);   // only folders still in their own panel are found here
        }
      }
    }
    for (const b of Array.from(box.children) as HTMLElement[]) {
      const it = lay.items.find((i) => i.key === b.dataset.key);
      const hint = it?.hint ? it.hint() : '';
      const h = b.querySelector('.dks-layer-hint');
      if (h && h.textContent !== hint) { h.textContent = hint; b.title = hint; }
      b.setAttribute('aria-selected', String(b.dataset.key === selected));
    }
    for (const [key, f] of folders) {
      const on = key === selected;
      f.style.display = on ? '' : 'none';
      f.classList.toggle('dks-layer-folder', on);
      // Open the selected folder once; never keep clicking (that would toggle it forever)
      if (on && f.dataset.open === 'false' && !opened.has(f)) {
        opened.add(f);
        f.querySelector<HTMLElement>(':scope > .dialkit-folder-header')?.click();
      }
    }
  }

  /* Tabs */
  const tabs = options.inspector?.tabs ?? [];
  const order = options.inspector?.order ?? tabs.flatMap((t) => t.sections);
  let activeTab = store.get(options.inspector?.storageKey, tabs[0]?.id ?? '');
  function applyInspector() {
    compactSections();
    applyLayers();
    if (!tabs.length) return;
    const inner = root.element.querySelector<HTMLElement>('.dialkit-folder-root > .dialkit-folder-content > .dialkit-folder-inner');
    const header = root.element.querySelector<HTMLElement>('.dialkit-folder-root > .dialkit-panel-header');
    if (!inner || !header) return;
    let bar = header.querySelector<HTMLElement>(':scope > .dks-tabs');
    if (!bar) {
      bar = el('div', 'dks-tabs');
      bar.setAttribute('role', 'tablist');
      for (const t of tabs) {
        const b = el('button', 'dks-tab', t.label);
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.dataset.tab = t.id;
        b.addEventListener('click', () => {
          activeTab = t.id;
          store.set(options.inspector?.storageKey, t.id);
          runInspector();
          if (t.sections.length === 1) {
            const sec = sectionBy(t.sections[0]);
            if (sec && sec.dataset.open === 'false') sec.querySelector<HTMLElement>(':scope > .dialkit-folder-header')?.click();
          }
        });
        bar.appendChild(b);
      }
      stopGestures(bar);
      header.appendChild(bar);
    }
    const tab = tabs.find((t) => t.id === activeTab) || tabs[0];
    bar.querySelectorAll<HTMLElement>('.dks-tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab.id)));
    const secs = [...inner.querySelectorAll<HTMLElement>(':scope > .dialkit-folder-section')];
    const rank = (s: HTMLElement) => { const i = order.indexOf(titleOf(s)); return i < 0 ? order.length : i; };
    const sorted = [...secs].sort((a, b) => rank(a) - rank(b));
    if (sorted.some((s, i) => s !== secs[i])) sorted.forEach((s) => inner.appendChild(s));
    for (const s of secs) s.style.display = tab.sections.includes(titleOf(s)) ? '' : 'none';
  }

  /* ───── Timeline tabs + maps ───── */
  const tl = options.timeline;
  const tlTabs = tl?.tabs ?? [];
  let tlTab = store.get(tl?.storageKey, tlTabs[0]?.id ?? '');
  const matches = (t: StudioTimelineTab, name: string) =>
    typeof t.match === 'function' ? t.match(name) : name.toLowerCase().startsWith(t.match.toLowerCase());
  const sectionName = (sec: Element) => {
    const id = sec.querySelector('.dialkit-timeline-identity');
    return id ? (id.textContent || '').trim() : '';
  };

  function buildMap(sec: HTMLElement, tab: StudioTimelineTab) {
    const map = tab.map;
    if (!map || sec.querySelector(':scope > .dks-map')) return;
    const box = el('div', 'dks-map');
    box.dataset.tab = tab.id;
    for (const st of map.stops()) {
      const b = el('button', 'dks-stop');
      b.type = 'button';
      b.dataset.stop = st.id;
      const thumb = el('span', 'dks-thumb');
      thumb.innerHTML = map.sketch?.[st.id] ?? '';
      const tag = el('span', 'dks-tag');
      tag.append(el('b', '', st.label), el('em'));
      b.append(thumb, tag);
      b.setAttribute('aria-label', `Go to ${st.label}`);
      b.addEventListener('click', () => {
        const now = map.stops().find((x) => x.id === st.id);
        if (now) map.go(now);
      });
      box.appendChild(b);
    }
    const prog = el('div', 'dks-progress');
    prog.appendChild(el('i'));
    box.appendChild(prog);
    sec.insertBefore(box, sec.querySelector(':scope > .dialkit-timeline-body'));
    new ResizeObserver(() => sec.style.setProperty('--dks-map-h', `${box.offsetHeight}px`)).observe(box);
  }

  function applyTimeline() {
    if (!tlTabs.length) return;
    const dk = dock.element.querySelector<HTMLElement>('.dialkit-timeline-dock');
    if (!dk) return;
    let bar = dk.querySelector<HTMLElement>(':scope > .dks-tl-tabs');
    if (!bar) {
      bar = el('div', 'dks-tl-tabs');
      const pill = el('div', 'dks-tl-pill');
      pill.setAttribute('role', 'tablist');
      bar.appendChild(pill);
      for (const t of tlTabs) {
        const b = el('button', 'dks-tl-tab', t.label);
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.dataset.tab = t.id;
        b.addEventListener('click', () => {
          const prev = tlTab;
          setTimelineTab(t.id);
          if (prev !== t.id) tl?.onSelect?.(t.id, prev);
        });
        pill.appendChild(b);
      }
      dk.insertBefore(bar, dk.firstChild);
      const strip = bar;
      new ResizeObserver(() => dk.style.setProperty('--dks-tabs-h', `${strip.offsetHeight}px`)).observe(strip);
    }
    bar.querySelectorAll<HTMLElement>('.dks-tl-tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tlTab)));
    const active = tlTabs.find((t) => t.id === tlTab) || tlTabs[0];
    for (const sec of dk.querySelectorAll<HTMLElement>(':scope > .dialkit-timeline-section')) {
      const name = sectionName(sec);
      const tab = tlTabs.find((t) => matches(t, name));
      const isActive = !!tab && tab.id === active.id;
      sec.style.display = isActive ? '' : 'none';
      if (!tab) continue;
      const fresh = sec.querySelector<HTMLElement>(':scope > .dialkit-timeline-header > .dialkit-timeline-actions');
      if (fresh) {
        bar.querySelectorAll(`:scope > .dialkit-timeline-actions[data-dks-for="${tab.id}"]`).forEach((o) => o.remove());
        fresh.dataset.dksFor = tab.id;
        bar.appendChild(fresh);
      }
      bar.querySelectorAll<HTMLElement>(`:scope > .dialkit-timeline-actions[data-dks-for="${tab.id}"]`).forEach((a) => {
        if (isActive) a.removeAttribute('data-dks-hidden'); else a.setAttribute('data-dks-hidden', '');
      });
      buildMap(sec, tab);
    }
  }

  function setTimelineTab(id: string) {
    if (!tlTabs.some((t) => t.id === id)) return;
    tlTab = id;
    store.set(tl?.storageKey, id);
    runTimeline();
  }

  /* Live snapshots of the page into a stop's thumbnail */
  const page = options.page;
  function snapshot(box: HTMLElement, stopId: string) {
    const thumb = box.querySelector<HTMLElement>(`.dks-stop[data-stop="${stopId}"] .dks-thumb`);
    const src = page?.element;
    if (!thumb || !src) return;
    const W = src.clientWidth, H = src.clientHeight;
    if (!W || !H || !thumb.clientHeight) return;
    const clone = src.cloneNode(true) as HTMLElement;
    clone.removeAttribute('id');
    clone.removeAttribute('data-dks-page');
    clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    clone.style.cssText += `;position:absolute;left:0;top:0;right:auto;bottom:auto;width:${W}px;height:${H}px;overflow:hidden;transform:none;`;
    const videos = src.querySelectorAll('video');
    clone.querySelectorAll('video').forEach((cv, i) => {
      const v = videos[i];
      const c = el('canvas');
      c.width = 480;
      c.height = Math.round(480 * ((v && v.videoHeight) || 9) / ((v && v.videoWidth) || 16));
      c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;';
      try { if (v && v.readyState >= 2) c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height); } catch { /* cross-origin frame */ }
      cv.replaceWith(c);
    });
    const holder = el('div', 'dks-live');
    holder.style.width = `${W}px`;
    holder.style.height = `${H}px`;
    holder.style.transform = `scale(${thumb.clientHeight / H})`;
    holder.appendChild(clone);
    thumb.querySelectorAll(':scope > .dks-live').forEach((n) => n.remove());
    thumb.appendChild(holder);
    thumb.classList.add('dks-has-live');
    mo2.takeRecords();
  }

  const shotAt: Record<string, number> = {};
  const lastKey: Record<string, string> = {};
  let restKey = '', restSince = 0;
  function tickMap() {
    if (dock.element.hidden) return;
    const tab = tlTabs.find((t) => t.id === tlTab);
    const map = tab?.map;
    const box = dock.element.querySelector<HTMLElement>(`.dks-map[data-tab="${tlTab}"]`);
    if (!tab || !map || !box) return;
    const src = page?.element;
    if (src && src.clientHeight) {
      const ar = (src.clientWidth / src.clientHeight).toFixed(3);
      if (box.style.getPropertyValue('--dks-page-ar') !== ar) box.style.setProperty('--dks-page-ar', ar);
    }
    const pos = map.position(), len = map.length() || 1;
    const st = map.stops();
    if (!st.length) return;
    const near = st.reduce((a, b) => (Math.abs(b.at - pos) < Math.abs(a.at - pos) ? b : a));
    const now = performance.now();
    const k = `${tab.id}${pos.toFixed(3)}`;
    if (k !== restKey) { restKey = k; restSince = now; }
    const settled = (map.live ? map.live() : true) && ((map.capturePlaying?.() ?? false) || now - restSince > 350);
    if (settled && Math.abs(near.at - pos) < (map.snapTolerance ?? 0.01) && now - (shotAt[tab.id + near.id] || 0) > 2500) {
      shotAt[tab.id + near.id] = now;
      snapshot(box, near.id);
    }
    const key = `${near.id}|${pos.toFixed(3)}|${st.map((x) => x.at.toFixed(3)).join(',')}`;
    if (key === lastKey[tab.id]) return;
    lastKey[tab.id] = key;
    const fmt = map.format ?? ((at: number) => `${at.toFixed(2)}s`);
    for (const b of box.querySelectorAll<HTMLElement>('.dks-stop')) {
      const s2 = st.find((x) => x.id === b.dataset.stop);
      b.setAttribute('aria-current', String(b.dataset.stop === near.id && Math.abs(near.at - pos) < (map.currentTolerance ?? 0.08)));
      const em = b.querySelector('em');
      if (em && s2) em.textContent = fmt(s2.at);
    }
    const bar = box.querySelector<HTMLElement>('.dks-progress > i');
    if (bar) bar.style.width = `${Math.max(0, Math.min(1, pos / len)) * 100}%`;
  }

  /* ───── Frame: dock width, toggle position, page area, maps ───── */
  let lastRight = -1, lastBtn = '', lastArea = '';
  let raf = 0;
  const frame = () => {
    raf = requestAnimationFrame(frame);
    const W = innerWidth, Hh = innerHeight;
    const panel = root.element.querySelector('.dialkit-panel');
    const p = panel ? panel.getBoundingClientRect() : null;
    const panelOpen = !!p && p.width > 100;
    const d = dock.element.hidden ? null : dock.element.getBoundingClientRect();

    const right = panelOpen && p ? Math.round(W - p.left + gap) : gap;
    if (right !== lastRight) { dock.element.style.right = `${right}px`; lastRight = right; }

    let bottom = gap, left = gap;
    if (d) { bottom = Math.round(Hh - d.top + gap); left = Math.round(d.left); }
    else if (page) {
      const pg = page.element.getBoundingClientRect();
      bottom = Math.round(Hh - pg.bottom + gap);
      left = Math.round(pg.left + gap);
    }
    const pos = `${left} ${bottom}`;
    if (pos !== lastBtn) { toggle.style.left = `${left}px`; toggle.style.bottom = `${bottom}px`; lastBtn = pos; }

    tickMap();

    if (!page) return;
    let area = '';
    if (panelOpen || d) {
      const aw = Math.round((panelOpen && p ? p.left - gap : W - gap) - gap);
      const ah = Math.round(Hh - 2 * gap);
      const sc = d ? Math.min(1, (d.top - 2 * gap) / ah) : 1;
      area = `${aw}x${ah}x${sc.toFixed(4)}`;
    }
    if (area === lastArea) return;
    const s = page.element.style;
    const wv = page.unitVars?.width, hv = page.unitVars?.height;
    if (area) {
      const [aw, ah, sc] = area.split('x').map(Number);
      page.element.setAttribute('data-dks-page', '');
      s.left = `${gap}px`; s.top = `${gap}px`; s.right = 'auto'; s.bottom = 'auto';
      s.width = `${aw}px`; s.height = `${ah}px`;
      s.transformOrigin = '0 0';
      s.transform = sc < 1 ? `translateX(${((aw - aw * sc) / 2).toFixed(1)}px) scale(${sc})` : '';
      if (wv) html.style.setProperty(wv, `${aw / 100}px`);
      if (hv) html.style.setProperty(hv, `${ah / 100}px`);
      html.setAttribute('data-dks-canvas', '');
    } else {
      s.left = s.top = s.right = s.bottom = s.width = s.height = s.transform = s.transformOrigin = '';
      if (wv) html.style.removeProperty(wv);
      if (hv) html.style.removeProperty(hv);
      html.removeAttribute('data-dks-canvas');
    }
    const sizeChanged = area.split('x').slice(0, 2).join('x') !== lastArea.split('x').slice(0, 2).join('x');
    lastArea = area;
    if (sizeChanged) page.onResize?.();
  };
  raf = requestAnimationFrame(frame);

  /* ───── Wheel isolation ───── */
  const canScroll = (node: HTMLElement, dy: number, dx: number) => {
    const cs = getComputedStyle(node);
    if (dy && /(auto|scroll)/.test(cs.overflowY) && node.scrollHeight > node.clientHeight + 1) {
      if (dy < 0 ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight - 1) return true;
    }
    if (dx && /(auto|scroll)/.test(cs.overflowX) && node.scrollWidth > node.clientWidth + 1) {
      if (dx < 0 ? node.scrollLeft > 0 : node.scrollLeft + node.clientWidth < node.scrollWidth - 1) return true;
    }
    return false;
  };
  const onWheel = (e: WheelEvent) => {
    const target = e.target as HTMLElement | null;
    const ui = target?.closest?.('.dialkit-root, .dks-tl-toggle') as HTMLElement | null;
    if (!ui || e.ctrlKey || e.metaKey) return;
    for (let n: HTMLElement | null = target; n && n !== document.body; n = n.parentElement) {
      if (canScroll(n, e.deltaY, e.deltaX)) return;
      if (n === ui) break;
    }
    e.preventDefault();
  };
  if (options.isolateScroll !== false) window.addEventListener('wheel', onWheel, { passive: false, capture: true });

  /* ───── Keep layout applied as DialKit re-renders ───── */
  // Re-apply when DialKit re-renders, but ignore the changes Studio makes
  // itself (otherwise each pass would schedule the next one, forever).
  let r1 = 0, r2 = 0;
  const runInspector = () => { applyInspector(); mo1.takeRecords(); };
  const runTimeline = () => { applyTimeline(); mo2.takeRecords(); };
  const mo1 = new MutationObserver(() => { cancelAnimationFrame(r1); r1 = requestAnimationFrame(runInspector); });
  const mo2 = new MutationObserver(() => { cancelAnimationFrame(r2); r2 = requestAnimationFrame(runTimeline); });
  mo1.observe(root.element, { childList: true, subtree: true });
  mo2.observe(dock.element, { childList: true, subtree: true });
  runInspector();
  runTimeline();

  return {
    root,
    dock,
    getTimelineTab: () => tlTab,
    setTimelineTab,
    isTimelineVisible: () => dockShown,
    refresh() { runInspector(); runTimeline(); },
    destroy() {
      cancelAnimationFrame(raf);
      mo1.disconnect();
      mo2.disconnect();
      window.removeEventListener('wheel', onWheel, { capture: true });
      toggle.remove();
      dock.destroy();
      root.destroy();
      html.removeAttribute('data-dialkit-studio');
      html.removeAttribute('data-dks-canvas');
    },
  };
}
