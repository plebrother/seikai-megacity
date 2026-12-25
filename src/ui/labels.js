// Names floating in the scene, drawn on one 2D canvas: positions follow the camera every frame without touching the DOM; the choice of
// labels (at most MAX, never overlapping, hidden behind hills, near the ground also behind houses) is made ten times per second. Sets: labels(app).set('landmarks', items).
import { root, visible } from './dom.js';
const MAX = 14,
  LOW = 300,
  RAYS = 4,
  FONT = '"Microsoft YaHei UI","PingFang SC","Noto Sans CJK SC",system-ui,sans-serif',
  cache = new WeakMap();
export function labels(app) {
  let l = cache.get(app);
  if (!l) cache.set(app, (l = new Labels(app)));
  return l;
}
class Labels {
  constructor(app) {
    this.app = app;
    this.sets = new Map();
    this.show = new Map();
    this.items = [];
    this.on = visible(app);
    this.m = new Float64Array(16);
    this.last = 0;
    this.time = 0;
    this.W = 0;
    this.rects = [];
    this.pinned = null;
    this.block = [];
    this.dir = { x: 0, y: 0, z: 0 };
    this.c = document.createElement('canvas');
    this.c.className = 'labels';
    this.c.setAttribute('aria-hidden', 'true');
    root().prepend(this.c);
    this.g = this.c.getContext('2d');
  }
  /** items: { id, name, x, y, z, color, near, far, weight, style: 'pin' | 'area' | 'plate', local, data }. fade: labels of the same id go on without a new fade, dropped ones fade out. */
  set(key, items, fade = false) {
    const old = fade ? new Map((this.sets.get(key) || []).map((q) => [q.id, q])) : null;
    const list = items.map((q) => {
      const o = old?.get(q.id);
      if (o) {
        old.delete(q.id);
        return Object.assign(o, q);
      }
      return {
        near: 60,
        far: 14000,
        weight: 1,
        style: 'pin',
        color: '#2a62c4',
        ...q,
        a: 0,
        want: false,
        sx: 0,
        sy: 0,
        d: 0,
        img: null,
        key,
      };
    });
    if (old)
      for (const o of old.values())
        if (o.a > 0.02) {
          o.far = -1;
          list.push(o);
        }
    this.sets.set(key, list);
    if (!this.show.has(key)) this.show.set(key, true);
    this.collect();
  }
  toggle(key, v) {
    if (this.show.get(key) !== v) {
      this.show.set(key, v);
      this.last = 0;
    }
  }
  collect() {
    this.items = [...this.sets.values()].flat();
  }
  sprite(q) {
    const s = this.s,
      Z = this.zoom,
      g0 = this.g,
      area = q.style === 'area',
      plate = q.style === 'plate',
      px = (s < 1.5 ? (area ? 15 : plate ? 13 : 15) : area ? 14 : plate ? 12.5 : 13.5) * Z;
    /* 霁 needs 15 real pixels, below that its upper part closes up */ g0.font = `600 ${px * s}px ${FONT}`;
    const tw = g0.measureText(q.name).width / s,
      w = Math.ceil(tw + (area ? 30 : plate ? 16 : 20) * Z),
      h = Math.round((area ? 27 : plate ? 22 : 26) * Z),
      P = 6,
      c = document.createElement('canvas');
    c.width = Math.ceil((w + 2 * P) * s);
    c.height = Math.ceil((h + 2 * P) * s);
    const g = c.getContext('2d');
    g.scale(s, s);
    g.translate(P, P);
    g.shadowColor = 'rgba(24,52,100,.35)';
    g.shadowBlur = 5 * s;
    g.shadowOffsetY = 1.2 * s;
    g.fillStyle = plate ? q.color : 'rgba(255,255,255,.93)';
    g.beginPath();
    g.roundRect(0, 0, w, h, area ? h / 2 : plate ? 4 : 6);
    g.fill();
    g.shadowColor = 'transparent';
    if (area) {
      g.fillStyle = q.color;
      g.beginPath();
      g.arc(13 * Z, h / 2, 5 * Z, 0, 7);
      g.fill();
    } else if (plate) {
      g.strokeStyle = 'rgba(255,255,255,.9)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.roundRect(1.6, 1.6, w - 3.2, h - 3.2, 2.6);
      g.stroke();
    } else {
      g.fillStyle = q.color;
      g.beginPath();
      g.roundRect(0, 0, 4, h, [6, 0, 0, 6]);
      g.fill();
    }
    g.fillStyle = plate ? '#fff' : '#1d3354';
    g.font = `600 ${px}px ${FONT}`;
    g.textBaseline = 'middle';
    g.fillText(q.name, (area ? 22 : plate ? 8 : 11) * Z, h / 2 + 0.8);
    q.img = c;
    q.w = w;
    q.h = h;
    q.P = P;
    q.s = s;
  }
  hidden(q, c) {
    // behind a hill?
    if (this.low && !q.local && q !== this.pinned && this.behind(q, c)) return true;
    const n = Math.min(24, (3 + q.d / 600) | 0),
      hf = this.app.coarse;
    if (!hf?.at) return false;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (hf.at(c.x + (q.x - c.x) * t, c.z + (q.z - c.z) * t) > c.y + (q.y - c.y) * t + 4) return true;
    }
    return false;
  }
  /** Is the place behind a house? One ray through the boxes of the far city, at most RAYS per call: the answer is kept until the camera has moved on or half a second is over. */
  behind(q, c) {
    const far = this.app.controls?.world?.far;
    if (!far?.source?.()) return false;
    const age = this.last - (q.seenAt ?? -1e9),
      way = Math.abs(c.x - q.seenX) + Math.abs(c.y - q.seenY) + Math.abs(c.z - q.seenZ);
    if (!(age < 500 && way < 1) && !(age < 1500 && this.rays <= 0)) {
      if (this.rays <= 0) return true;
      this.rays--;
      q.seenAt = this.last;
      q.seenX = c.x;
      q.seenY = c.y;
      q.seenZ = c.z;
      const d = this.dir;
      d.x = (q.x - c.x) / q.d;
      d.y = (q.y - c.y) / q.d;
      d.z = (q.z - c.z) / q.d;
      const lim = q.d - (q.data?.w ? Math.max(q.data.w, q.data.d) * 0.5 : 0) - 5;
      q.covered = lim > 5 && far.ray(c, d, lim) < lim;
    }
    return q.covered;
  }
  layout(W, H) {
    const cam = this.app.camera,
      c = cam.position,
      kept = [];
    const agl = c.y - Math.max(0, this.app.ground(c.x, c.z) || 0);
    this.reach = agl < 45 ? 0.3 : 1;
    /* from a street only what is near */ this.low = agl < LOW;
    this.rays = RAYS;
    for (const q of this.items) {
      q.want = false;
      const e = this.m,
        w = e[3] * q.x + e[7] * q.y + e[11] * q.z + e[15];
      q.d = Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z);
      q.pr = -1;
      if (!this.show.get(q.key) || w <= 1) continue;
      const pin = q === this.pinned;
      if (!pin && (q.d < q.near * 0.9 || q.d > q.far * (q.local ? 1 : this.reach))) continue;
      const x = (((e[0] * q.x + e[4] * q.y + e[8] * q.z + e[12]) / w) * 0.5 + 0.5) * W,
        y = (0.5 - ((e[1] * q.x + e[5] * q.y + e[9] * q.z + e[13]) / w) * 0.5) * H;
      if (x < 30 || x > W - 30 || y < 40 || y > H - 10) continue;
      q.lx = x;
      q.ly = y;
      q.pr = (pin ? 1e6 : q.weight / (400 + q.d)) * (q.a > 0.05 ? 1.35 : 1);
    }
    this.items.sort((a, b) => b.pr - a.pr);
    for (const q of this.items) {
      if (q.pr < 0 || kept.length >= MAX) break;
      if (!q.img || q.s !== this.s) this.sprite(q);
      const x0 = q.lx - q.w / 2 - 5,
        x1 = x0 + q.w + 10,
        y1 = q.ly - this.stem(q) + 4,
        y0 = y1 - q.h - 8;
      if (y0 < 4) continue;
      let ok = true;
      for (const k of kept)
        if (x0 < k.x1 && x1 > k.x0 && y0 < k.y1 && y1 > k.y0) {
          ok = false;
          break;
        }
      if (ok)
        for (const k of this.block)
          if (x0 < k.right && x1 > k.left && y0 < k.bottom && y1 > k.top) {
            ok = false;
            break;
          }
      if (!ok || this.hidden(q, c)) continue;
      q.want = true;
      kept.push({ x0, x1, y0, y1 });
    }
    this.count = kept.length;
  }
  stem(q) {
    return q.style === 'pin' ? 20 : 0;
  }
  /** Label under a screen point, or null. */
  hit(x, y) {
    for (const q of this.items)
      if (q.a > 0.4 && q.want && Math.abs(x - q.sx) < q.w / 2 + 4 && y > q.sy - this.stem(q) - q.h - 4 && y < q.sy + 6)
        return q;
    return null;
  }
  update() {
    const now = performance.now(),
      dt = Math.min(0.1, (now - this.time) / 1000),
      g = this.g;
    this.time = now;
    if (!this.on && !this.rects.length) return;
    const W = innerWidth,
      H = innerHeight,
      s = Math.min(2, Math.max(1, devicePixelRatio || 1)),
      z = innerWidth >= 2200 && innerHeight >= 1200 ? 1.2 : 1;
    if (W !== this.W || H !== this.H || s !== this.s) {
      this.zoom = z;
      this.W = W;
      this.H = H;
      this.s = s;
      this.c.width = Math.round(W * s);
      this.c.height = Math.round(H * s);
      this.rects.length = 0;
      this.last = 0;
    }
    const cam = this.app.camera;
    cam.updateMatrixWorld();
    const p = cam.projectionMatrix.elements,
      v = cam.matrixWorldInverse.elements,
      e = this.m;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++)
        e[i * 4 + j] = p[j] * v[i * 4] + p[4 + j] * v[i * 4 + 1] + p[8 + j] * v[i * 4 + 2] + p[12 + j] * v[i * 4 + 3];
    if (now - this.last > 100) {
      this.last = now;
      if (this.on) this.layout(W, H);
      else for (const q of this.items) q.want = false;
    }
    g.setTransform(s, 0, 0, s, 0, 0);
    for (const r of this.rects) g.clearRect(r[0], r[1], r[2], r[3]);
    let n = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const q = this.items[i];
      q.a = Math.max(0, Math.min(1, q.a + (q.want ? dt : -dt) * 5));
      if (q.a <= 0 || !q.img) continue;
      const w = e[3] * q.x + e[7] * q.y + e[11] * q.z + e[15];
      if (w <= 1) {
        q.a = 0;
        continue;
      }
      const x = (q.sx = (((e[0] * q.x + e[4] * q.y + e[8] * q.z + e[12]) / w) * 0.5 + 0.5) * W),
        y = (q.sy = (0.5 - ((e[1] * q.x + e[5] * q.y + e[9] * q.z + e[13]) / w) * 0.5) * H),
        st = this.stem(q),
        far = q === this.pinned || q.local ? 1 : Math.max(0.42, Math.min(1, (q.far - q.d) / (q.far * 0.55))),
        rx = Math.round((x - q.w / 2) * s) / s,
        ry = Math.round((y - st - q.h) * s) / s;
      g.globalAlpha = q.a * far;
      if (st) {
        g.strokeStyle = 'rgba(255,255,255,.95)';
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(x, y - st);
        g.lineTo(x, y - 3);
        g.stroke();
        g.fillStyle = q.color;
        g.beginPath();
        g.arc(x, y - 1, 3.2, 0, 7);
        g.fill();
        g.stroke();
      }
      g.drawImage(q.img, rx - q.P, ry - q.P, q.img.width / s, q.img.height / s);
      const r = (this.rects[n++] ||= [0, 0, 0, 0]);
      r[0] = rx - 8;
      r[1] = ry - 8;
      r[2] = q.w + 16;
      r[3] = q.h + st + 18;
    }
    this.rects.length = n;
    g.globalAlpha = 1;
  }
}
