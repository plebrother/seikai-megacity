// Labels and line list of the x-ray view (DOM, created on first use).
import { css } from './metro-net.js';
const MAX = 80,
  STYLE = `
.mx-l{position:fixed;left:0;top:0;pointer-events:none;z-index:12;font-family:"Microsoft YaHei UI","PingFang SC","Noto Sans CJK SC",sans-serif;overflow:hidden;width:100vw;height:100vh;transition:opacity .5s}
.mx-l>div{position:absolute;left:0;top:0;white-space:nowrap;opacity:0;transition:opacity .22s;will-change:transform}
.mx-l>div.v{opacity:1}
.mx-s{display:flex;align-items:center;gap:4px;padding:3px 9px 3px 4px;border-radius:14px;background:rgba(255,255,255,.95);color:#22385a;font-size:13px;font-weight:700;line-height:18px;box-shadow:0 1px 5px rgba(30,60,110,.28)}
.mx-s.far{font-size:11px;padding:1px 7px 1px 3px;line-height:16px}
.mx-b{display:inline-grid;place-items:center;min-width:18px;height:18px;border-radius:9px;color:#fff;font-size:10px;font-weight:800;box-sizing:border-box;padding:0 3px}
.mx-s.far .mx-b{min-width:15px;height:15px;font-size:9px}
.mx-o{width:9px;height:9px;border-radius:2px;display:inline-block}
.mx-n{padding:2px 9px;border-radius:4px;color:#fff;font-size:12px;font-weight:700;line-height:17px;box-shadow:0 1px 4px rgba(30,60,110,.25)}
.mx-p{position:fixed;left:18px;top:96px;width:246px;max-height:calc(100vh - 262px);z-index:22;background:rgba(255,255,255,.94);color:#22385a;border-radius:10px;box-shadow:0 6px 24px rgba(30,60,110,.22);font-family:"Microsoft YaHei UI","PingFang SC","Noto Sans CJK SC",sans-serif;font-size:13px;display:flex;flex-direction:column;transition:opacity .4s,transform .4s;overflow:hidden}
.mx-p.h{opacity:0;transform:translateX(-24px);pointer-events:none}
.mx-p header{display:flex;align-items:center;justify-content:space-between;padding:10px 12px 8px;font-weight:700;font-size:14px}
.mx-p header button{border:0;background:none;color:#5a7296;font-size:18px;line-height:18px;cursor:pointer;padding:2px 4px}
.mx-c{display:grid;grid-template-columns:1fr 1fr;gap:5px;padding:0 12px 10px}
.mx-c button{display:flex;align-items:center;gap:6px;border:1px solid #d7e2ef;background:#fff;border-radius:6px;padding:4px 7px;font:inherit;font-size:12px;color:inherit;cursor:pointer}
.mx-c button:hover{border-color:#8fb2da}.mx-c button.a{border-color:currentColor;box-shadow:inset 0 0 0 1px currentColor}
.mx-h{margin:0;padding:0 12px 11px;font-size:12px;line-height:1.6;color:#4d6485}.mx-d{padding:8px 12px 9px;border-top:1px solid #e3ebf4}.mx-d h4{margin:0 0 4px;font-size:12px;font-weight:600;color:#5a7296}.mx-d div{display:flex;align-items:center;gap:6px;line-height:21px}.mx-d span:nth-child(2){flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mx-d small{color:#5a7296;font-size:12px;font-variant-numeric:tabular-nums}
@media(max-width:760px){.mx-p{left:10px;right:10px;width:auto;top:66px;max-height:34vh}.mx-c{grid-template-columns:repeat(4,1fr)}.mx-c button{padding:4px 5px;font-size:11px;white-space:nowrap}.mx-h{display:none}}
@media(max-height:520px){.mx-p{top:66px;max-height:calc(100vh - 226px);overflow-y:auto}.mx-t{overflow:visible}.mx-c{grid-template-columns:repeat(4,1fr);gap:4px}.mx-c button{padding:3px}.mx-c button>span:nth-child(2){display:none}.mx-c button:last-child{grid-column:span 4;justify-content:center}.mx-h{display:none}}
.mx-t{overflow-y:auto;min-height:0;border-top:1px solid #e3ebf4;padding:8px 8px 10px 12px}
.mx-t h4{margin:0 0 6px;font-size:12px;font-weight:600;color:#5a7296}
.mx-r{position:relative;display:flex;align-items:center;gap:6px;padding:5px 4px 5px 24px;cursor:pointer;border-radius:5px;border:0;background:none;font:inherit;color:inherit;width:100%;text-align:left}
.mx-r:hover{background:#eef4fb}
.mx-r i{position:absolute;left:8px;top:0;bottom:0;width:5px}.mx-r:first-of-type i{top:50%}.mx-r:last-of-type i{bottom:50%}
.mx-r u{position:absolute;left:4px;top:50%;width:9px;height:9px;margin-top:-6.5px;border-radius:50%;background:#fff;border:2px solid #22385a}
.mx-r b{flex:1;font-weight:600}.mx-r small{color:#7d91ae;font-size:11px}`;
const el = (c, p, t) => {
  const e = document.createElement(c[0] === '<' ? c.slice(1) : 'div');
  if (c[0] !== '<') e.className = c;
  if (t !== undefined) e.textContent = t;
  p?.appendChild(e);
  return e;
};
const short = (l) => (/^m\d+$/i.test(l.id) ? l.id.toUpperCase() : l.zh[0]);
const badge = (l, p) => {
  const b = el('<span', p, short(l));
  b.className = 'mx-b';
  b.style.background = css(l.color);
  b.title = l.zh;
  return b;
};
export function makeHud(view) {
  const root = document.getElementById('ui') || document.body;
  if (!document.getElementById('mx-css')) {
    const s = document.createElement('style');
    s.id = 'mx-css';
    s.textContent = STYLE;
    document.head.appendChild(s);
  }
  const layer = el('mx-l', root);
  layer.style.opacity = 0;
  const items = [];
  for (const g of view.net.groups) {
    if (!g.name) continue;
    const e = el('mx-s', layer),
      ls = [...new Set(g.st.map((q) => q.line))].sort((a, b) => a.idx - b.idx);
    for (const l of ls) badge(l, e);
    el('<span', e, g.name);
    for (const c of [...new Set(g.other.map((q) => q.line))].slice(0, 5)) {
      const o = el('<span', e);
      o.className = 'mx-o';
      o.style.background = css(c.color);
      o.title = c.zh;
    }
    items.push({
      e,
      g,
      x: g.x,
      y: g.y1 + 3,
      z: g.z,
      pr: ls.length * 0.2,
      lines: [...ls, ...g.other.map((q) => q.line)],
      on: false,
      far: false,
    });
  }
  for (const l of view.net.lines) {
    if (!l.metro && !l.under) continue;
    const n = Math.max(1, Math.round(l.L / 5000)),
      o = {};
    for (let i = 0; i < n; i++) {
      let s = ((i + 0.5) * l.L) / n;
      const q = l.stations.reduce(
        (a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a),
        l.stations[0] || { s: -1e9 },
      );
      if (Math.abs(q.s - s) < 400) s = q.s + 420;
      l.at(s, o);
      const e = el('mx-n', layer, l.zh);
      e.style.background = css(l.color);
      items.push({ e, x: o.x, y: o.y + 9, z: o.z, pr: -0.5, lines: [l], line: true, on: false });
    }
  }
  let W = 0,
    H = 0,
    shown = false;
  const m = new view.app.THREE.Matrix4(),
    order = items.slice(),
    kept = [];
  for (const it of items) {
    it.w = 0;
    it.sx = 0;
    it.sy = 0;
    it.d = 0;
    it.tx = 1e9;
    it.ty = 1e9;
  }
  const measure = () => {
    for (const it of items) {
      it.w = it.e.offsetWidth;
      it.h = it.e.offsetHeight;
    }
  };
  // ---- side panel
  const pan = el('mx-p h', root),
    head = el('<header', pan);
  el('<span', head, '地下铁道 · 透视');
  const x = el('<button', head, '×');
  x.title = '关闭透视（X）';
  x.onclick = () => view.api.setXray(false);
  const chips = el('mx-c', pan),
    hint = el('mx-h', pan, '彩色管道是隧道，白色小车是行驶中的列车。点线路看全部车站，点车站飞过去看列车进站、开门。'),
    board = el('mx-d', pan),
    list = el('mx-t', pan);
  let at = 0;
  pan.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
  const btn = new Map();
  for (const l of view.net.lines) {
    if (!l.metro) continue;
    const b = el('<button', chips);
    badge(l, b);
    el('<span', b, l.zh);
    b.onclick = () => view.api.focus(view.focusId === l.id ? null : l.id);
    btn.set(l.id, b);
  }
  const all = el('<button', chips, '全部线路');
  all.onclick = () => view.api.focus(null);
  const hud = {
    show(v) {
      shown = v;
      layer.style.opacity = v ? 1 : 0;
      pan.classList.toggle('h', !v);
      if (v) {
        hud.panel();
        if (!W) measure();
      }
    },
    /** Station list of the highlighted line. */
    panel() {
      list.textContent = '';
      hint.style.display = view.focusId || view.station ? 'none' : '';
      hud.board();
      for (const [id, b] of btn) {
        b.classList.toggle('a', id === view.focusId);
        b.style.color = id === view.focusId ? css(view.byId.get(id).color) : '';
      }
      const l = view.byId.get(view.focusId);
      list.style.display = l ? '' : 'none';
      if (!l) return;
      const f = view.info(l);
      el('<h4', list, `${f.zh}　${f.stations.length} 站 · ${f.km} km${f.closed ? ' · 环线' : ''}`);
      for (const q of f.stations) {
        const r = el('<button', list);
        r.className = 'mx-r';
        const i = el('<i', r);
        i.style.background = css(f.color);
        const u = el('<u', r);
        if (q.transfers.length) u.style.borderWidth = '3px';
        el('<b', r, q.name);
        for (const t of q.transfers.slice(0, 4)) badge(t, r);
        if (q.depth) el('<small', r, `−${q.depth} m`);
        r.title = q.transfers.length ? '换乘 ' + q.transfers.map((t) => t.zh).join('、') : q.name;
        r.onclick = () => view.api.flyTo(q.id);
      }
    },
    /** The next trains of the station that was visited last, once a second. */
    board() {
      at = performance.now();
      const L = shown || view.running ? view.next() : [];
      board.style.display = L.length ? '' : 'none';
      if (!L.length) return;
      board.textContent = '';
      el('<h4', board, view.station.name + ' · 下一班');
      for (const d of L) {
        const r = el('<div', board),
          l = view.byId.get(String(d.line));
        if (l) badge(l, r);
        el('<span', r, /环$/.test(d.to) ? d.to + '方向' : '往 ' + d.to);
        el(
          '<small',
          r,
          d.in < 30
            ? '停车上客'
            : d.in < 90
              ? Math.round(d.in / 10) * 10 + ' 秒后开'
              : Math.round(d.in / 60) + ' 分后开',
        );
      }
    },
    update(cam) {
      if (!shown) return;
      if (performance.now() - at > 1000 && view.station) hud.board();
      const w = innerWidth,
        h = innerHeight;
      if (w !== W || h !== H) {
        W = w;
        H = h;
        measure();
      }
      m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse.copy(cam.matrixWorld).invert());
      const e = m.elements,
        c = cam.position,
        fid = view.focusId;
      for (const it of items) {
        const X = it.x,
          Y = it.y,
          Z = it.z,
          q = e[3] * X + e[7] * Y + e[11] * Z + e[15];
        it.d = Math.hypot(X - c.x, Y - c.y, Z - c.z);
        it.sx = q > 1 ? (((e[0] * X + e[4] * Y + e[8] * Z + e[12]) / q) * 0.5 + 0.5) * w : -999;
        it.sy = (0.5 - ((e[1] * X + e[5] * Y + e[9] * Z + e[13]) / q) * 0.5) * h;
        const hit = !fid || it.lines.some((l) => l.id === fid),
          far = !it.line && it.d > 9000;
        it.key =
          it.sx < -40 ||
          it.sx > w + 40 ||
          it.sy < 20 ||
          it.sy > h + 20 ||
          (it.line && (it.d < 500 || (fid && !hit))) ||
          (!hit && it.d > 2500)
            ? 1e12
            : it.d * (1 - it.pr * 0.3) * (hit && fid ? 0.05 : 1) * (it.on ? 0.85 : 1) + (it.line ? 1500 : 0);
        if (far !== it.far && !it.line) {
          it.far = far;
          it.e.classList.toggle('far', far);
          it.w = it.e.offsetWidth;
          it.h = it.e.offsetHeight;
        }
      }
      order.sort((a, b) => a.key - b.key);
      let n = 0;
      kept.length = 0;
      for (const it of order) {
        let ok = it.key < 1e12 && n < MAX;
        if (ok) {
          const x0 = it.sx - it.w / 2 - 3,
            x1 = x0 + it.w + 6,
            y1 = it.sy - 11,
            y0 = y1 - it.h - 4;
          for (const k of kept)
            if (x0 < k.x1 && x1 > k.x0 && y0 < k.y1 && y1 > k.y0) {
              ok = false;
              break;
            }
          if (ok) {
            it.x0 = x0;
            it.x1 = x1;
            it.y0 = y0;
            it.y1 = y1;
            kept.push(it);
            n++;
          }
        }
        if (ok !== it.on) {
          it.on = ok;
          it.e.classList.toggle('v', ok);
        }
        if (!ok) continue;
        const x = Math.round(it.sx - it.w / 2),
          y = Math.round(it.sy - 12 - it.h);
        if (x !== it.tx || y !== it.ty) {
          it.tx = x;
          it.ty = y;
          it.e.style.transform = `translate(${x}px,${y}px)`;
        }
        const z = n > 40 ? 1 : 60 - n;
        if (z !== it.zi) {
          it.zi = z;
          it.e.style.zIndex = z;
        }
      }
    },
    get count() {
      return kept.length;
    },
  };
  return hud;
}
