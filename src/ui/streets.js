// Names at street level: plates over the streets around the camera, exits of stations, public places (schools, temples ...). Reads the edges
// of the streamed cells, so it needs no file of its own. streets(app).here() is the street the camera stands on, or null.
import { TILE, WORLD } from '../../core/constants.js';
import { labels } from './labels.js';
import { data, streetTiles } from './mapdata.js';
const LOW = 170,
  MANY = 7,
  KIND = {
    arcade: '#c2461f',
    mall: '#c2461f',
    market: '#c2461f',
    yokocho: '#a8324e',
    sando: '#8a5a2b',
    greenway: '#2f7d46',
    promenade: '#2f7d46',
    mews: '#5d6b80',
  },
  num = Number.isFinite,
  cache = new WeakMap();
export function streets(app) {
  let s = cache.get(app);
  if (!s) cache.set(app, (s = new Streets(app)));
  return s;
}
class Streets {
  constructor(app) {
    this.app = app;
    this.tiles = new Map();
    this.kept = [];
    this.exits = new Map();
    this.metro = new Map();
    this.time = -1e9;
    this.on = false;
    this.shown = false;
    this.street = null;
    this.lb = labels(app);
    this.lb.set('streets', []);
    app.tiles?.onCell?.((ev, c) => {
      const k = c.tz * 1000 + c.tx,
        t = this.tiles.get(k);
      if (ev === 'show') {
        const net = c.data?.net;
        if (net?.edges) {
          if (t) t.n++;
          else
            this.tiles.set(k, {
              n: 1,
              tx: c.tx,
              tz: c.tz,
              edges: net.edges.filter((e) => e?.nm && e.st !== 'T' && Array.isArray(e.p) && e.p.length > 1),
            });
          c._named = true;
        }
        for (const e of c.data?.extra?.metro || [])
          if (Array.isArray(e?.exits)) for (const id of [].concat(e.st || [])) this.metro.set(String(id), e.exits);
      } else if (t && c._named) {
        c._named = false;
        if (--t.n <= 0) this.tiles.delete(k);
      }
    });
    data(app, 'rail.json').then((r) => {
      for (const l of Array.isArray(r?.lines) ? r.lines : [])
        for (const s of Array.isArray(l.stations) ? l.stations : [])
          if (s?.name) this.exits.set(String(s.id), { name: s.name, exits: Array.isArray(s.exits) ? s.exits : [] });
    });
  }
  here() {
    return this.street;
  }
  /** Called ten times per second; works twice per second. show: labels wanted now. */
  update(now, show) {
    if (now - this.time < 450) return;
    this.time = now;
    const c = this.app.camera,
      g = this.app.ground(c.position.x, c.position.z),
      up = c.position.y - Math.max(0, num(g) ? g : 0);
    this.street = null;
    if (up > LOW) {
      if (this.shown) {
        this.shown = false;
        this.kept = [];
        this.lb.set('streets', []);
      }
      return;
    }
    this.find(c, up, show);
  }
  find(c, up, show) {
    const X = c.position.x,
      Y = c.position.y,
      Z = c.position.z,
      e = c.matrixWorld.elements,
      fl = Math.hypot(e[8], e[10]) || 1,
      fx = -e[8] / fl,
      fz = -e[10] / fl,
      best = new Map(),
      ideal = 55 + up * 1.1,
      far = 190 + up * 1.6;
    let nd = 1e9;
    for (const t of this.tiles.values()) {
      const x0 = t.tx * TILE - WORLD.half,
        z0 = t.tz * TILE - WORLD.half;
      if (Math.max(x0 - X, X - x0 - TILE, z0 - Z, Z - z0 - TILE) > far) continue;
      for (const s of t.edges) {
        const p = s.p,
          reach = (s.w || 6) / 2 + Math.max(s.swL || 0, s.swR || 0) + 3;
        let run = 10;
        for (let i = 1; i < p.length; i++) {
          const a = p[i - 1],
            b = p[i],
            dx = b[0] - a[0],
            dz = b[2] - a[2],
            l2 = dx * dx + dz * dz,
            l = Math.sqrt(l2);
          if (!(l > 0.01)) continue;
          if (up < 30) {
            const u = Math.max(0, Math.min(1, ((X - a[0]) * dx + (Z - a[2]) * dz) / l2)),
              d = Math.hypot(a[0] + dx * u - X, a[2] + dz * u - Z);
            if (d < reach && d < nd && Math.abs(a[1] + (b[1] - a[1]) * u + 1.6 - Y) < 28) {
              nd = d;
              this.street = s.nm;
            }
          }
          if (!show) continue;
          for (; run < l; run += 20) {
            const u = run / l,
              x = a[0] + dx * u,
              z = a[2] + dz * u,
              rx = x - X,
              rz = z - Z,
              d = Math.hypot(rx, rz);
            if (d < 22 || d > far || rx * fx + rz * fz < d * 0.55) continue;
            const cost = Math.abs(d - ideal) + (s.cls || 0) * 6 - (s.kind || s.x?.kind ? 40 : 0),
              q = best.get(s.nm);
            if (!q || cost < q.cost)
              best.set(s.nm, {
                cost,
                x,
                z,
                y: a[1] + (b[1] - a[1]) * u + 4.6,
                name: s.nm,
                color: KIND[s.kind || s.x?.kind] || '#2459b3',
              });
          }
          run -= l;
        }
      }
    }
    if (!show) {
      if (this.shown) {
        this.shown = false;
        this.kept = [];
        this.lb.set('streets', []);
      }
      return;
    }
    const all = [],
      good = (q) => {
        const dx = q.x - X,
          dz = q.z - Z,
          d = Math.hypot(dx, dz);
        return d > 14 && d < far * 1.15 && dx * fx + dz * fz > d * 0.35 && this.clear(c.position, q);
      };
    for (const q of this.kept)
      if (q.street && good(q)) {
        all.push(q);
        best.delete(q.name);
      } // a name stays where it is as long as it can be seen
    for (const q of [...best.values()].sort((a, b) => a.cost - b.cost)) {
      if (all.length >= MANY) break;
      if (this.clear(c.position, q))
        all.push({ ...q, street: true, id: `street:${q.name}:${Math.round(q.x)}:${Math.round(q.z)}`, weight: 0.9 });
    }
    const add = (id, name, x, z, y, color, weight, r) => {
        const q = { id, name, x, z, y, color, weight };
        if (Math.hypot(x - X, z - Z) < r && good(q)) all.push(q);
      },
      G = (q) => {
        const g = this.app.ground(q.x, q.z);
        return Math.max(0, num(g) ? g : 0);
      };
    const seen = new Set();
    for (const [id, s] of this.exits)
      for (const q of s.exits.length ? s.exits : this.metro.get(id) || [])
        if (num(q?.x) && num(q.z) && Math.hypot(q.x - X, q.z - Z) < far && !seen.has(`${q.x | 0}:${q.z | 0}`)) {
          seen.add(`${q.x | 0}:${q.z | 0}`);
          add(
            `exit:${q.x | 0}:${q.z | 0}`,
            `${s.name}站 ${q.name || '出入口'}`,
            q.x,
            q.z,
            (num(q.y) ? q.y : G(q)) + 5,
            '#26705a',
            1.1,
            far,
          );
        }
    const st = streetTiles(this.app),
      i0 = Math.floor((X + WORLD.half) / TILE),
      j0 = Math.floor((Z + WORLD.half) / TILE);
    for (let j = j0 - 1; j <= j0 + 1; j++)
      for (let i = i0 - 1; i <= i0 + 1; i++)
        for (const q of st.info(i, j)?.spots || [])
          add(`spot:${q.x}:${q.z}`, q.name, q.x, q.z, (num(q.y) ? q.y : G(q)) + (q.h || 8) + 3, '#5a4a9c', 0.8, far);
    this.kept = all;
    this.shown = true;
    this.lb.set(
      'streets',
      all.map((q) => ({
        id: q.id,
        name: q.name,
        x: q.x,
        y: q.y,
        z: q.z,
        color: q.color,
        weight: q.weight,
        near: 0,
        far: far * 1.4,
        style: 'plate',
        local: true,
      })),
      true,
    );
  }
  /** Nothing solid between the camera and a point? */
  clear(p, q) {
    const W = this.app.controls?.world;
    if (!W?.ray) return true;
    const dx = q.x - p.x,
      dy = q.y - p.y,
      dz = q.z - p.z,
      d = Math.hypot(dx, dy, dz) || 1;
    try {
      const h = W.ray(p, { x: dx / d, y: dy / d, z: dz / d }, d);
      return !h || h.dist > d - 5;
    } catch {
      return true;
    }
  }
}
