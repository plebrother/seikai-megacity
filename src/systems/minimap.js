// Small map (bottom right) and the large map sheet. app.minimap: open(), close(), toggle(), isOpen.
import { ZONE_LIST, WORLD, zoneOf } from '../../core/constants.js';
import { h, icon, root, shield, setText, setAttr, visible, store } from '../ui/dom.js';
import { zoneMap, streetMap, streetTiles, vectors, data } from '../ui/mapdata.js';
import { places, viewOf } from '../ui/places.js';
import { flyTo, overview } from '../ui/fly.js';
import { paintMap, paintCamera, paintPin, LEGEND, swatch } from '../ui/mapview.js';
const LIM = WORLD.half,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export async function create(app) {
  if (!visible(app)) return null;
  const m = { zones: null, streets: null, tiles: streetTiles(app), vec: null, places: null };
  m.tiles.onload.push(() => {
    version++;
  });
  let version = 0,
    streets = null;
  const got = (k) => (v) => {
    m[k] = v;
    version++;
  };
  zoneMap(app).then((z) => {
    got('zones')(z);
    if (!z) card.querySelector('.legend').hidden = true;
  });
  vectors(app).then(got('vec'));
  places(app).then(got('places'));
  const wantStreets = () => (streets ||= streetMap(app).then(got('streets')));
  // ------------------------------------------------------------------ legend: a chip shows only its zone in the scene
  const chips = [],
    chip = (id, text) => {
      const z = zoneOf(id),
        b = h(
          'button.chip',
          { 'aria-pressed': 'false', title: `在城市中突出显示：${z.zh}`, onclick: () => app.zones?.focus(id) },
          h('i', { style: swatch(z) }),
          h('span', { text }),
        );
      if (!app.zones) b.disabled = true;
      chips.push([id, b]);
      return b;
    };
  app.zones?.onChange(() => {
    for (const [id, b] of chips) setAttr(b, 'aria-pressed', app.zones.focused === id ? 'true' : 'false');
  });
  // ------------------------------------------------------------------ small map
  const cv = h('canvas', { role: 'img', 'aria-label': '小地图，点击飞往该处' }),
    g = cv.getContext('2d'),
    btn = (i, t, f) => h('button.mb', { title: t, 'aria-label': t, html: icon(i), onclick: f });
  const card = shield(
    h(
      'section.card.mini',
      { 'aria-label': '小地图' },
      h(
        'div.mini-map',
        {},
        cv,
        h(
          'div.mini-zoom',
          {},
          btn('plus', '放大小地图', () => zoomBy(1.6)),
          btn('minus', '缩小小地图', () => zoomBy(1 / 1.6)),
        ),
        h(
          'div.mini-open',
          {},
          btn('expand', '打开大地图（M）', () => api.open()),
        ),
      ),
      h('div.legend', { role: 'group', 'aria-label': '分区图例' }, ...LEGEND.map(([id, t]) => chip(id, t))),
    ),
  );
  root().append(card);
  const back = document.createElement('canvas'),
    bg = back.getContext('2d'),
    B = { cx: 1e9, cz: 0, k: 0, v: -1, dpr: 0 },
    V = { W: 0, H: 0, cx: 0, cz: 0, k: 0, dpr: 1 };
  let zoom = clamp(+store.get('mapzoom', 1) || 1, 0.25, 8),
    sig = '';
  const zoomBy = (f) => {
    zoom = clamp(zoom * f, 0.25, 8);
    store.set('mapzoom', zoom);
  };
  const size = () => {
    V.W = cv.clientWidth;
    V.H = cv.clientHeight;
    V.dpr = Math.min(2.5, Math.max(1, devicePixelRatio || 1) * (cv.getBoundingClientRect().width / V.W || 1));
    const w = Math.round(V.W * V.dpr),
      q = Math.round(V.H * V.dpr);
    if (w && (cv.width !== w || cv.height !== q)) {
      cv.width = w;
      cv.height = q;
      back.width = w * 2;
      back.height = q * 2;
      B.v = -1;
      sig = '';
    }
  };
  new ResizeObserver(size).observe(cv);
  size();
  cv.addEventListener('wheel', (e) => zoomBy(Math.exp(-e.deltaY * 0.0015)), { passive: true });
  cv.addEventListener('click', (e) => {
    const r = cv.getBoundingClientRect();
    go(
      V.cx + ((e.clientX - r.left) / r.width - 0.5) * (V.W / V.k),
      V.cz + ((e.clientY - r.top) / r.height - 0.5) * (V.H / V.k),
      0,
    );
  });
  function go(x, z, near) {
    // near a marker: fly to that place
    let best = null,
      bd = near;
    if (near && m.places)
      for (const p of m.places)
        if (p.type !== 'district') {
          const d = Math.hypot(p.x - x, p.z - z);
          if (d < bd) {
            bd = d;
            best = p;
          }
        }
    if (best) {
      if (app.ui?.show) app.ui.show(best, true);
      else flyTo(app, viewOf(app, best));
    } else flyTo(app, overview(app, clamp(x, -LIM, LIM), clamp(z, -LIM, LIM)));
  }
  function small() {
    if (!V.W) return;
    const c = app.camera,
      alt = Math.max(30, c.position.y - Math.max(0, app.ground(c.position.x, c.position.z) || 0)),
      span = clamp(1700 + alt * 10, 1700, 34000) / zoom,
      k = V.W / clamp(span, 700, 60000),
      hw = V.W / 2 / k,
      hh = V.H / 2 / k;
    V.k += (k - V.k) * (Math.abs(k / (V.k || 1e-9) - 1) > 3 ? 1 : 0.35);
    if (Math.abs(V.k / k - 1) < 0.004) V.k = k;
    const edge = LIM + 1500,
      fit = (v, r) => (r >= edge ? 0 : clamp(v, r - edge, edge - r));
    const ah = Math.min(hw, hh) * 0.5;
    V.cx = fit(c.position.x - Math.sin(c.rotation.y) * ah, hw);
    V.cz = fit(c.position.z - Math.cos(c.rotation.y) * ah, hh); // more map ahead than behind
    const s = `${V.cx.toFixed(0)},${V.cz.toFixed(0)},${V.k.toFixed(6)},${c.position.x.toFixed(0)},${c.position.z.toFixed(0)},${c.rotation.y.toFixed(3)},${c.aspect.toFixed(2)},${version}`;
    if (s === sig) return;
    sig = s;
    const q = 2 ** (Math.round(Math.log2(V.k) * 2) / 2),
      r = V.k / q; // the static part is kept on a canvas twice as large and moved
    if (
      B.v !== version ||
      B.k !== q ||
      B.dpr !== V.dpr ||
      Math.abs(V.cx - B.cx) * q + V.W / 2 / r > V.W ||
      Math.abs(V.cz - B.cz) * q + V.H / 2 / r > V.H
    ) {
      B.cx = V.cx;
      B.cz = V.cz;
      B.k = q;
      B.v = version;
      B.dpr = V.dpr;
      paintMap(bg, m, { W: V.W * 2, H: V.H * 2, cx: B.cx, cz: B.cz, k: q, dpr: V.dpr }, { small: true });
    }
    g.setTransform(V.dpr * r, 0, 0, V.dpr * r, 0, 0);
    const w = V.W * 2,
      t = V.H * 2;
    g.drawImage(back, V.W / 2 / r - V.W + (B.cx - V.cx) * q, V.H / 2 / r - V.H + (B.cz - V.cz) * q, w, t);
    paintCamera(g, app, V, 0.9);
  }
  // ------------------------------------------------------------------ large map
  let sheet = null,
    open = false,
    dirty = true,
    focusBack = null;
  const L = { W: 0, H: 0, cx: 0, cz: 0, k: 0.03, dpr: 1 },
    minK = () => Math.min(L.W, L.H) / (WORLD.size * 1.12);
  function build() {
    const c = h('canvas', {
        tabindex: '0',
        role: 'img',
        'aria-label': '霁海都地图。拖动平移，滚轮缩放，点击飞往该处；方向键平移，加减号缩放，回车飞往中心',
      }),
      info = h('div.sheet-info', { text: '点击地图即可飞往该处' });
    const legend = h('div.sheet-legend', { role: 'group', 'aria-label': '图例' }),
      x = h('button.mb', {
        'aria-label': '关闭地图',
        title: '关闭（M / Esc）',
        html: icon('close'),
        onclick: () => api.close(),
      });
    const zb = h(
      'div.sheet-zoom',
      {},
      btn('plus', '放大', () => scale(1.6)),
      btn('minus', '缩小', () => scale(1 / 1.6)),
      btn('locate', '回到当前位置', () => {
        L.cx = app.camera.position.x;
        L.cz = app.camera.position.z;
        L.k = Math.max(L.k, 0.05);
        limit();
      }),
    );
    const el = shield(
      h(
        'div.sheet',
        { role: 'dialog', 'aria-modal': 'true', 'aria-label': '城市地图', hidden: true },
        h(
          'div.sheet-box.card',
          {},
          h('header', {}, h('h2', { text: '霁海都 · 城市地图' }), h('span.sub', { text: '48 × 48 km' }), x),
          h('div.sheet-main', {}, h('div.sheet-map', {}, c, zb, info), legend),
        ),
      ),
    );
    el.addEventListener('click', (e) => {
      if (e.target === el) api.close();
    });
    root().append(el);
    sheet = { el, c, info, legend, x, g: c.getContext('2d') };
    const size = () => {
      L.W = c.clientWidth;
      L.H = c.clientHeight;
      L.dpr = Math.min(2, Math.max(1, devicePixelRatio || 1));
      const w = Math.round(L.W * L.dpr),
        q = Math.round(L.H * L.dpr);
      if (w && (c.width !== w || c.height !== q)) {
        c.width = w;
        c.height = q;
      }
      if (sheet.fresh && L.W) {
        sheet.fresh = false;
        L.k = Math.max(minK(), Math.min(L.W, L.H) / 44000);
      }
      limit();
    };
    new ResizeObserver(size).observe(c);
    sheet.size = size;
    // pan, pinch, click, hover
    const P = new Map();
    let moved = 0,
      pinch = 0;
    const pos = (e) => {
        const r = c.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      },
      world = (p) => [L.cx + (p[0] - L.W / 2) / L.k, L.cz + (p[1] - L.H / 2) / L.k];
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      P.set(e.pointerId, pos(e));
      if (P.size === 1) moved = 0;
      pinch = 0;
    });
    c.addEventListener('pointermove', (e) => {
      const p = pos(e),
        o = P.get(e.pointerId);
      if (!o) {
        sheet.hover = world(p);
        return;
      }
      moved += Math.hypot(p[0] - o[0], p[1] - o[1]);
      P.set(e.pointerId, p);
      if (P.size === 1) {
        if (moved > 5) {
          L.cx -= (p[0] - o[0]) / L.k;
          L.cz -= (p[1] - o[1]) / L.k;
          limit();
        }
      } else {
        const [a, b] = [...P.values()],
          d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) scale(d / pinch, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
        pinch = d;
        moved = 99;
      }
    });
    const up = (e) => {
      if (!P.delete(e.pointerId)) return;
      pinch = 0;
      if (e.type === 'pointerup' && moved <= 5 && !P.size) {
        const w = world(pos(e));
        api.close();
        go(w[0], w[1], 14 / L.k);
      }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => {
      sheet.hover = null;
    });
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        scale(Math.exp(-e.deltaY * 0.0016), pos(e));
      },
      { passive: false },
    );
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        api.close();
        return;
      }
      if (e.key === 'Tab') {
        const f = [...el.querySelectorAll('button,canvas')].filter((b) => !b.disabled && b.offsetParent),
          i = f.indexOf(document.activeElement),
          n = e.shiftKey ? i - 1 : i + 1;
        e.preventDefault();
        f[(n + f.length) % f.length]?.focus();
        return;
      }
      if (document.activeElement !== c) return;
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (d) {
        L.cx += (d[0] * 70) / L.k;
        L.cz += (d[1] * 70) / L.k;
        limit();
      } else if (e.key === '+' || e.key === '=') scale(1.4);
      else if (e.key === '-') scale(1 / 1.4);
      else if (e.key === 'Enter') {
        api.close();
        go(L.cx, L.cz, 0);
      } else return;
      e.preventDefault();
      e.stopPropagation();
    });
    return sheet;
  }
  const limit = () => {
    L.k = clamp(L.k, minK() || 0.005, 0.8);
    const e = LIM + 1200,
      f = (v, r) => (r >= e ? 0 : clamp(v, r - e, e - r));
    L.cx = f(L.cx, L.W / 2 / L.k);
    L.cz = f(L.cz, L.H / 2 / L.k);
    dirty = true;
  };
  const scale = (f, p) => {
    const x = p ? p[0] - L.W / 2 : 0,
      y = p ? p[1] - L.H / 2 : 0,
      wx = L.cx + x / L.k,
      wz = L.cz + y / L.k;
    L.k = clamp(L.k * f, minK(), 0.8);
    L.cx = wx - x / L.k;
    L.cz = wz - y / L.k;
    limit();
  };
  async function fillLegend() {
    const s = sheet;
    if (s.filled || !m.zones) return;
    s.filled = true;
    const n = new Uint32Array(256);
    for (const v of m.zones.ids) n[v]++;
    const rl = await data(app, 'rail.json'),
      row = (style, text) => h('div.key', {}, h('b', { style }), h('span', { text }));
    s.legend.append(
      h('h3', { text: '土地分区' }),
      h('div.zones', {}, ...ZONE_LIST.filter((z) => z.id && n[z.id] && z.key !== 'WATER').map((z) => chip(z.id, z.zh))),
      h('h3', { text: '交通' }),
      row('background:#ffc35c;border:1px solid #c97f1c;height:5px', '高速道路'),
      row('background:#fff;border:1px solid #8a9ab5;height:5px', '主要道路与桥梁'),
      ...(Array.isArray(rl?.lines) ? rl.lines : []).map((l) =>
        row(
          l.kind === 'metro'
            ? `background:repeating-linear-gradient(90deg,#${(l.color >>> 0).toString(16).padStart(6, '0')} 0 6px,transparent 6px 9px);height:3px`
            : `background:#${(l.color >>> 0).toString(16).padStart(6, '0')};height:3px`,
          l.zh,
        ),
      ),
    );
    app.zones?.onChange &&
      setTimeout(() => {
        for (const [id, b] of chips) setAttr(b, 'aria-pressed', app.zones.focused === id ? 'true' : 'false');
      });
  }
  let drawn = '',
    tick = 0;
  function large() {
    const c = app.camera,
      s = `${c.position.x.toFixed(0)},${c.position.z.toFixed(0)},${c.rotation.y.toFixed(2)},${version}`;
    if (!dirty && s === drawn) return;
    dirty = false;
    drawn = s;
    if (!L.W) return;
    fillLegend();
    paintMap(sheet.g, m, L, { names: true });
    const pin = app.ui?.selected;
    if (pin) paintPin(sheet.g, pin, L);
    paintCamera(sheet.g, app, L, 1.25);
  }
  function hover() {
    const p = sheet.hover;
    if (!p) {
      setText(sheet.info, matchMedia('(pointer:coarse)').matches ? '双指缩放，点按飞往该处' : '点击地图即可飞往该处');
      return;
    }
    let d = null,
      b = 1.15;
    for (const q of m.places || [])
      if (q.type === 'district') {
        const r = Math.hypot(q.x - p[0], q.z - p[1]) / q.r;
        if (r < b) {
          b = r;
          d = q;
        }
      }
    const z = m.zones?.at(p[0], p[1]) || 0;
    setText(sheet.info, `${d && z !== 26 ? d.name + ' · ' : ''}${z ? zoneOf(z).zh : '城外'}`);
  }
  const api = {
    get isOpen() {
      return open;
    },
    open() {
      if (open) return;
      if (!sheet) {
        build();
        sheet.fresh = true;
      }
      open = true;
      focusBack = document.activeElement;
      sheet.el.hidden = false;
      root().classList.add('modal');
      sheet.size();
      dirty = true;
      wantStreets();
      sheet.c.focus({ preventScroll: true });
      if (app.controls && app.controls.enabled !== undefined) {
        api.held = app.controls.enabled;
        app.controls.enabled = false;
      }
    },
    close() {
      if (!open) return;
      open = false;
      sheet.el.hidden = true;
      root().classList.remove('modal');
      if (app.controls && api.held !== undefined) {
        app.controls.enabled = api.held;
        api.held = undefined;
      }
      focusBack?.focus?.({ preventScroll: true });
      if (document.activeElement === document.body) focusBack = null;
    },
    toggle() {
      open ? api.close() : api.open();
    },
    update() {
      const now = performance.now();
      if (open) {
        if (dirty) large();
        if (now - tick > 100) {
          tick = now;
          large();
          hover();
        }
        return;
      }
      if (now - tick < 100) return;
      tick = now;
      if (!api.t0) api.t0 = now;
      if (now - api.t0 > 4000 && !streets && !matchMedia('(max-width:760px)').matches) wantStreets();
      if (!root().classList.contains('off')) small();
    },
  };
  return api;
}
