// What stands on the land beside the water: roads with sidewalks, junctions, block grounds, lots, tracks, stations, landmark pads, bridges overhead.
// probe(ray) walks inland from the shore and tells where the first of them begins and how high its surface lies.
import { SpatialGrid, bbox, inPoly, lotCorners, signedArea } from '../../core/geo.js';
import { openGround, groundAt } from '../../core/ground.js';
import { LAYER, LU } from '../../core/constants.js';
import { clamp, lerp } from '../../core/noise.js';
import * as P from '../../plan/masterplan.js';
import { railStrips, wayStrips } from './strips.mjs';

export class Env {
  /** near(x0, z0, x1, z1): is there a shore close to the box? Only such things are kept. */
  constructor(ctx, near) {
    this.T = ctx.height('terrain.f32');
    this.Z = ctx.readArr('zones.u8');
    const G = (this.G = new SpatialGrid(24)),
      put = (o, x0, z0, x1, z1) => G.insert(o, x0, z0, x1, z1);
    this.n = 0;
    const seg = (a, b, r, o) => {
      const x0 = Math.min(a[0], b[0]) - r,
        x1 = Math.max(a[0], b[0]) + r,
        z0 = Math.min(a[2], b[2]) - r,
        z1 = Math.max(a[2], b[2]) + r;
      if (!near(x0, z0, x1, z1)) return;
      const dx = b[0] - a[0],
        dz = b[2] - a[2];
      this.n++;
      put(
        { t: 's', ax: a[0], az: a[2], dx, dz, l2: dx * dx + dz * dz || 1, ya: a[1], yb: b[1], r, ...o },
        x0,
        z0,
        x1,
        z1,
      );
    };
    const poly = (p, o) => {
      const b = bbox(p);
      if (!near(b.x0, b.z0, b.x1, b.z1)) return;
      this.n++;
      put({ t: 'p', p, b, ...o }, b.x0, b.z0, b.x1, b.z1);
    };
    const g = ctx.has('net.skt') ? ctx.readGraph('net.skt') : { edges: [], nodes: [] };
    for (const e of g.edges) {
      if (!e?.pts || e.st === 'T') continue;
      const sw = Math.max(e.swL || 0, e.swR || 0),
        up = e.st === 'B' || e.st === 'V';
      for (let i = 1; i < e.pts.length; i++)
        seg(
          e.pts[i - 1],
          e.pts[i],
          e.w / 2 + sw + (up ? 0.4 : 0),
          up
            ? { up: 1, D: e.cls <= 2 ? 2.1 : 1.5 }
            : { kind: 'road', add: sw > 0.5 ? LAYER.SIDEWALK : 0, core: e.w / 2, cls: e.cls },
        );
    }
    if (ctx.has('junctions.skt')) {
      const J = ctx.readPack('junctions.skt').arrays;
      for (const q of g.nodes) {
        const a = J.off[q.id],
          b = J.off[q.id + 1];
        if (!(b - a > 2) || !near(q.x - 30, q.z - 30, q.x + 30, q.z + 30)) continue;
        const p = [];
        for (let k = a; k < b; k++) p.push([J.P[k * 2], J.P[k * 2 + 1]]);
        const es = (q.edges || []).map((i) => g.edges[i]).filter(Boolean),
          up = es.length && es.every((e) => e.st === 'B' || e.st === 'V');
        poly(p, up ? { up: 1, y: q.y, D: 2.1 } : { y: q.y, kind: 'road' });
      }
    }
    for (const it of ctx.has('extras_ground.json') ? ctx.readJSON('extras_ground.json') : []) {
      let x0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        z1 = -1e9;
      for (let i = 0; i < it.p.length; i += 3) {
        const x = it.p[i],
          z = it.p[i + 1];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      x0 = it.x + x0 / 100;
      x1 = it.x + x1 / 100;
      z0 = it.z + z0 / 100;
      z1 = it.z + z1 / 100;
      if (!near(x0, z0, x1, z1)) continue;
      const p = [];
      for (let i = 0; i < it.p.length; i += 3) p.push([it.x + it.p[i] / 100, it.z + it.p[i + 1] / 100]);
      this.n++;
      put({ t: 'g', p, it, b: { x0, z0, x1, z1 }, kind: 'block', k: it.k }, x0, z0, x1, z1);
    }
    if (ctx.has('buildings.skt')) {
      const F = ctx.readPack('buildings.skt').arrays.b_f32;
      for (let o = 0; o < F.length; o += 9) {
        const r = Math.hypot(F[o + 4], F[o + 5]) / 2;
        if (near(F[o] - r, F[o + 2] - r, F[o] + r, F[o + 2] + r))
          poly(lotCorners(F[o], F[o + 2], F[o + 3], F[o + 4] + 0.5, F[o + 5] + 0.5), { y: F[o + 1], kind: 'lot' });
      }
    }
    for (const r of ctx.has('extras_rail.json') ? ctx.readJSON('extras_rail.json') : []) {
      if (r.st === 'T' || !r.p) continue;
      const up = r.st === 'B' || r.st === 'V';
      for (let i = 1 + (r.pre ? 1 : 0); i < r.p.length - (r.post ? 1 : 0); i++)
        seg(
          r.p[i - 1],
          r.p[i],
          (r.tracks || 2) * 2.1 + (up ? 1.2 : 2.6),
          up ? { up: 1, D: 2.6 } : { kind: 'rail', add: -0.6 },
        );
    }
    // merge areas between the carriageways of expressways and the tracks behind a terminus
    try {
      for (const s of wayStrips({ nodes: g.nodes, edges: g.edges }, this.T, true)) {
        if (s.id[0] !== 'm') continue;
        const q = g.nodes[+s.id.slice(1)],
          y = q?.y ?? 0;
        poly(s.pts, s.st === 'G' ? { y, kind: 'road' } : { up: 1, y, D: 2.1 });
      }
    } catch {
      /* older graph */
    }
    try {
      const rail = ctx.has('rail.json') ? ctx.readJSON('rail.json') : { lines: [] },
        ends = new Set(rail.lines.flatMap((l) => l.pts));
      for (const s of railStrips(rail, this.T)) {
        const [a, b] = s.axis;
        if (s.axis.length !== 2 || ends.has(a)) continue;
        const y = (a[1] + b[1]) / 2;
        poly(s.pts, s.st === 'B' || s.st === 'V' ? { up: 1, y, D: 2.6 } : { y: y - 0.6, kind: 'rail' });
      }
    } catch {
      /* older railway */
    }
    for (const s of ctx.has('extras_stations.json') ? ctx.readJSON('extras_stations.json') : []) {
      if (s.kind === 'under' || !Number.isFinite(s.yaw)) continue;
      const q = lotCorners(s.x, s.z, s.yaw, (s.width || 18) + 4, (s.len || 160) + 4);
      if (s.kind === 'elevated') poly(q, { up: 1, y: s.y ?? 8, D: 2.4 });
      else poly(q, { y: s.y ?? this.T.at(s.x, s.z), kind: 'station' });
    }
    const pads = ctx.has('pads.json') ? ctx.readJSON('pads.json') : {};
    for (const l of P.LANDMARKS) {
      if (!l.w || l.zone === 'WATER' || /bridge/.test(l.id)) continue;
      poly(lotCorners(l.x, l.z, l.yaw || 0, l.w + 0.6, l.d + 0.6), {
        y: pads[l.id] ?? this.T.at(l.x, l.z),
        kind: 'pad',
        id: l.id,
      });
    }
    // small things that stand up from the ground: columns of viaducts and bridges, stairs and lifts of footbridges and skywalks. They end no wall, but no single work stands in them.
    this.K = new SpatialGrid(16);
    const read = (f) => {
        try {
          const v = ctx.has(f) ? ctx.readJSON(f) : [];
          return Array.isArray(v) ? v : [];
        } catch {
          return [];
        }
      },
      stand = (x, z, r) => {
        if (Number.isFinite(x + z + r) && near(x - r, z - r, x + r, z + r))
          this.K.insert({ x, z, r }, x - r, z - r, x + r, z + r);
      };
    for (const q of read('extras_piers.json'))
      for (const l of q.legs || []) stand(q.x + l[0], q.z + l[1], (l[2] || 0.5) + 0.15);
    for (const f of ['extras_foot_clear.json', 'extras_sky_clear.json'])
      for (const q of read(f)) {
        const x = q.cx ?? q.x,
          z = q.cz ?? q.z,
          w = q.w,
          d = q.d;
        if (
          !(w > 0 && d > 0) ||
          Math.abs(x) > 24000 ||
          Math.abs(z) > 24000 ||
          (q.y0 ?? q.y ?? 0) > this.T.at(x, z) + 2.6
        )
          continue;
        const n = Math.max(1, Math.round(Math.max(w, d) / Math.min(w, d))),
          c = Math.cos(q.yaw || 0),
          s = Math.sin(q.yaw || 0),
          r = Math.max(Math.min(w, d), Math.max(w, d) / n) * 0.6;
        for (let i = 0; i < n; i++) {
          const k = ((i + 0.5) / n - 0.5) * Math.max(w, d),
            u = w > d ? k : 0,
            v = w > d ? 0 : k;
          stand(x + u * c + v * s, z - u * s + v * c, r);
        }
      }
    this.parks = P.PARKS.map((q) => ({
      id: q.id,
      kind: q.kind,
      p: q.poly || lotCorners(q.cx, q.cz, q.yaw || 0, q.w, q.d),
    })).map((q) => ({ ...q, b: bbox(q.p) }));
  }
  zone(x, z) {
    const i = Math.floor((x + 24000) / LU.res),
      j = Math.floor((z + 24000) / LU.res);
    return i < 0 || j < 0 || i >= LU.n || j >= LU.n ? 0 : this.Z[j * LU.n + i];
  }
  park(x, z) {
    return this.parks.find((q) => x > q.b.x0 && x < q.b.x1 && z > q.b.z0 && z < q.b.z1 && inPoly(q.p, x, z)) || null;
  }
  /** Is (x, z) on thing o, m metres around it included? */
  on(o, x, z, m = 0) {
    if (o.t === 's') {
      const k = clamp(((x - o.ax) * o.dx + (z - o.az) * o.dz) / o.l2, 0, 1),
        d = Math.hypot(x - o.ax - o.dx * k, z - o.az - o.dz * k);
      return d < o.r + m;
    }
    if (x < o.b.x0 - m || x > o.b.x1 + m || z < o.b.z0 - m || z > o.b.z1 + m) return false;
    if (inPoly(o.p, x, z)) return true;
    if (m <= 0) return false;
    const p = o.p;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const dx = p[i][0] - p[j][0],
        dz = p[i][1] - p[j][1],
        k = clamp(((x - p[j][0]) * dx + (z - p[j][1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      if (Math.hypot(x - p[j][0] - dx * k, z - p[j][1] - dz * k) < m) return true;
    }
    return false;
  }
  /** Height of the surface of o at a place. */
  y(o, x, z) {
    if (o.t === 's') {
      const k = clamp(((x - o.ax) * o.dx + (z - o.az) * o.dz) / o.l2, 0, 1);
      return lerp(o.ya, o.yb, k) + (o.add || 0);
    }
    if (o.t === 'p') return o.y;
    o.G ||= openGround(o.it);
    let v = groundAt(o.G, x, z);
    if (Number.isFinite(v)) return v;
    const { P: Q, Y } = o.G;
    let b = 1e18;
    v = 0;
    for (let i = 0; i < Q.length; i++) {
      const d = (Q[i][0] - x) ** 2 + (Q[i][1] - z) ** 2;
      if (d < b) {
        b = d;
        v = Y[i];
      }
    }
    return v;
  }
  things(x0, z0, x1, z1) {
    const o = [];
    this.G.query(x0, z0, x1, z1, (q) => {
      o.push(q);
    });
    return o;
  }
  /** First thing on the ray from e0 to e1 metres inland: { e, y, o } or null; over = height of the lowest underside above the first `head` metres. */
  probe(q, e0, e1, head = 2) {
    const ax = q.x + q.nx * e0,
      az = q.z + q.nz * e0,
      bx = q.x + q.nx * (e1 + 0.5),
      bz = q.z + q.nz * (e1 + 0.5),
      L = this.things(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
    let over = 1e3,
      hit = null;
    const decks = [];
    if (L.length) {
      for (const o of L)
        if (o.up)
          for (let e = 0; e <= Math.max(head, e1); e += 0.5) {
            const x = q.x + q.nx * e,
              z = q.z + q.nz * e;
            if (this.on(o, x, z, 0.3)) {
              const v = this.y(o, x, z) - o.D;
              if (e <= head) over = Math.min(over, v);
              else decks.push([e, v]);
            }
          }
      const S = L.filter((o) => !o.up);
      for (let e = e0; S.length && e < e1 + 0.5; e += 0.5) {
        const x = q.x + q.nx * e,
          z = q.z + q.nz * e,
          o = S.find((v) => this.on(v, x, z));
        if (!o) continue;
        let a = e - 0.5,
          b = e;
        if (e > e0)
          for (let i = 0; i < 5; i++) {
            const m = (a + b) / 2;
            if (S.some((v) => this.on(v, q.x + q.nx * m, q.z + q.nz * m))) b = m;
            else a = m;
          }
        else b = e0;
        hit = { e: b, y: this.y(o, q.x + q.nx * (b + 0.05), q.z + q.nz * (b + 0.05)), o };
        break;
      }
    }
    return { hit, over, decks };
  }
  /** Does a column, stair or lift stand within r metres of (x, z)? */
  stands(x, z, r) {
    let b = false;
    this.K.query(x - r, z - r, x + r, z + r, (o) => {
      if (!b && Math.hypot(o.x - x, o.z - z) < o.r + r) b = true;
    });
    return b;
  }
  /** Is a rectangle free of everything on the ground (and of decks lower than `clear` above y)? */
  free(x, z, yaw, w, d, { m = 0.5, y = 0, clear = 6, not = null } = {}) {
    const c = lotCorners(x, z, yaw, w, d),
      b = bbox(c),
      n = Math.max(2, Math.ceil(w / 2.5)),
      k = Math.max(2, Math.ceil(d / 2.5)),
      co = Math.cos(yaw),
      si = Math.sin(yaw),
      L = this.things(b.x0 - m, b.z0 - m, b.x1 + m, b.z1 + m).filter((o) => !(not && not(o)));
    let post = false;
    this.K.query(b.x0 - m, b.z0 - m, b.x1 + m, b.z1 + m, (o) => {
      const dx = o.x - x,
        dz = o.z - z,
        u = Math.abs(dx * co - dz * si) - w / 2,
        v = Math.abs(dx * si + dz * co) - d / 2;
      if (Math.hypot(Math.max(0, u), Math.max(0, v)) < o.r + m) post = true;
    });
    if (post) return false;
    if (!L.length) return true;
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= k; j++) {
        const u = (i / n - 0.5) * w,
          v = (j / k - 0.5) * d,
          px = x + u * co + v * si,
          pz = z - u * si + v * co;
        for (const o of L) if (this.on(o, px, pz, m) && !(o.up && this.y(o, px, pz) - o.D > y + clear)) return false;
      }
    return true;
  }
}
void signedArea;
