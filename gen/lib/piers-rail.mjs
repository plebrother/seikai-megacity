// Finds the piers of railways and monorails on viaducts and bridges. Works on the pieces of extras_rail.json, so every arc position is one the rail layer can use.
import { Path } from '../../src/layers/rail-path.js';
import { lateral, lineStyle, deckLow } from '../../src/layers/rail-track.js';
import { MAIN_BRIDGE } from '../../plan/masterplan.js';
import { clamp, TYPES as T } from './piers-env.mjs';
import { row, RULE } from './piers-plan.mjs';

const r2 = (v) => Math.round(v * 100) / 100,
  r3 = (v) => Math.round(v * 1000) / 1000,
  val = (f, r) => (typeof f === 'function' ? f(r) : f),
  SHIFT = [1.5, -1.5, 3, -3, 4.5, -4.5];
const onBridge = (x, z) => {
  const b = MAIN_BRIDGE,
    dx = x - b.cx,
    dz = z - b.cz;
  return (
    Math.abs(dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw)) < b.half + 5 &&
    Math.abs(dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw)) < b.deckW / 2
  );
};

export class Rails {
  constructor(env) {
    this.env = env;
    this.jobs = [];
    this.piers = [];
    this.spots = new Map();
    this.rows = [];
  }
  /** Rows of pieces with the same structure on one line. */
  list(pieces, inRegion) {
    const by = new Map(),
      out = [];
    for (const p of pieces)
      if (p.kind !== 'metro' && p.kind !== 'tram') (by.get(p.line) || by.set(p.line, []).get(p.line)).push(p);
    for (const [line, list] of by) {
      list.sort((a, b) => a.i0 - b.i0);
      let run = null,
        last = null;
      for (const pc of list) {
        const up = pc.st === 'V' || pc.st === 'B',
          n = pc.p.length - (pc.pre ? 1 : 0) - (pc.post ? 1 : 0);
        if (!up || !inRegion(pc.x - 700, pc.z - 700, pc.x + 700, pc.z + 700)) {
          run = null;
          last = pc.i0 + n - 1;
          continue;
        }
        const P = new Path({ ...pc, sta: pc.sta || [] });
        if (!P.ok) {
          run = null;
          continue;
        }
        if (run && (run.st !== pc.st || last !== pc.i0)) run = null;
        if (!run) out.push((run = { line, st: pc.st, kind: pc.kind, list: [] }));
        run.list.push({ pc, P });
        last = pc.i0 + n - 1;
      }
    }
    for (const run of out) {
      let off = 0;
      for (const u of run.list) {
        u.off = off - u.P.s0;
        off += u.P.s1 - u.P.s0;
      }
      run.L = off;
    }
    return (this.runs = out);
  }
  /** pre(run index, piece index) = rated places of a piece from the worker threads. */
  place(pre = null) {
    this.runs.forEach((run, i) => {
      const style = lineStyle(run.line, run.kind),
        carry = (c) => (c && 'GUTVB'.includes(c) ? 'sup' : 'free'),
        ends = [carry(run.list[0].pc.nb?.[0]), carry(run.list[run.list.length - 1].pc.nb?.[1])];
      if (run.st === 'B') this.river(run.line, run, run.L, style, ends);
      else this.viaduct(run.line, run, run.L, style, ends, pre && ((k) => pre(i, k)));
    });
  }
  /** One support: { c, k, d: offsets of the columns, r, h, x0, x1 } at arc s of a path. */
  support(P, s, kind, style, line, st) {
    const env = this.env,
      q = P.at(s),
      lat = lateral(P, s, s),
      a = val(lat.wl, q),
      b = val(lat.wr, q),
      mono = kind === 'monorail' && !st,
      c = mono ? 0 : (a - b) / 2,
      W = a + b,
      low = q.y + (mono ? -1.46 : deckLow(kind)),
      O = env.around(line + P.pc.i0, q, W / 2 + 17),
      own = (this.own ||= new Map()).get(line) || this.own.set(line, new Set([line, 'rail'])).get(line),
      foot = (d, r) => env.foot(O, q.x + q.nx * d, q.z + q.nz * d, r, low, own),
      g = (d) => env.H.at(q.x + q.nx * d, q.z + q.nz * d);
    let best = null;
    const cross = O.some(
        (o) =>
          o.t === T.ROAD ||
          o.t === T.TRACK ||
          o.t === T.CUT ||
          (o.t === T.DECK && !own.has(o.rail ? o.line : o.id)) ||
          o.t === T.LEG,
      ),
      P2 = (d) => [q.x + q.nx * d, q.z + q.nz * d];
    const put = (cost, k, d, r, h, x0, x1) => {
      if (!(cost < Infinity) || (best && best.c <= cost)) return;
      if (low - h - Math.max(...d.map(g)) < 0.6) return;
      if (h && cross) {
        let need = -1e9;
        const n = Math.max(1, Math.ceil((x1 - x0) / 1.3));
        for (let i = 0; i <= n; i++) need = Math.max(need, env.headroom(O, ...P2(x0 + ((x1 - x0) * i) / n), q.y, own));
        if (low - h < need) {
          if (low - need >= 0.7) {
            h = low - need;
            cost += 0.2;
          } else cost += 1.2 + (need - low + h) * 0.8;
        }
        if (env.beamHits(O, ...P2(x0), ...P2(x1), 0.6, low - h, low, own)) return;
      }
      if (best && best.c <= cost) return;
      best = { c: cost, k, d, r, h, x0, x1, q, low };
    };
    if (mono) {
      put(foot(0, 0.95), 'mono', [0], 0.85, 1.7, -2.85, 2.85);
      if (!best)
        for (const o of [0.5, -0.5, 1, -1, 1.5, -1.5])
          put(0.4 + Math.abs(o) * 0.4 + foot(o, 0.95), 'mono', [o], 0.85, 1.7, -2.85, 2.85);
    } else if ((st ? 'frame' : style.via) === 'frame') {
      const d = W > 14 ? [a - 1.53, c, -b + 1.53] : [a - 1.53, -b + 1.53];
      put(
        d.reduce((v, x) => v + foot(x, 0.6), 0),
        'frame',
        d,
        0.45,
        0.75,
        -b + 0.75,
        a - 0.75,
      );
    } else {
      const d = W > 14 ? [a * 0.42, -b * 0.42] : [c],
        r = W > 14 ? 0.95 : 1.02,
        t = 1 + clamp((low - g(c) - 14) * 0.015, 0, 0.5);
      put(
        d.reduce((v, x) => v + foot(x, r * t + 0.1), 0),
        'column',
        d,
        r * t,
        0,
        0,
        0,
      );
    }
    if (best && best.c < 0.8) return best;
    const h = 1.25,
      r = 0.75,
      hs = W / 2;
    if (!mono) {
      for (let o = 0; o <= hs * 0.35; o += 0.5)
        for (const x of o ? [c + o, c - o] : [c])
          put(0.7 + o * 0.4 + foot(x, 1.1), 'beam', [x], 1.0, h, -b + 0.6, a - 0.6);
      if (hs > 3.4)
        for (const w of [hs * 0.6, hs * 0.45])
          for (const o of [0, 1, -1])
            put(
              0.8 + Math.abs(o) * 0.2 + foot(c + o - w, r + 0.1) + foot(c + o + w, r + 0.1),
              'beam',
              [c + o + w, c + o - w],
              r,
              h,
              -b + 0.5,
              a - 0.5,
            );
    }
    // one strong column beside the deck, its head reaches under it
    if (!best || best.c > 2.2)
      for (let o = hs * 0.35 + 0.5; o <= hs + 4; o += 0.5)
        for (const x of [c + o, c - o]) {
          const R = 1.15 + Math.min(0.35, o * 0.03);
          put(
            1.7 + o * 0.16 + foot(x, R + 0.1),
            'beam',
            [x],
            R,
            1.7 + o * 0.05,
            mono ? Math.min(-2.85, x - R) : Math.min(x - R, -b + 0.5),
            mono ? Math.max(2.85, x + R) : Math.max(x + R, a - 0.5),
          );
        }
    if (!best || best.c > 1.8) {
      const side = (from, dir) => {
          const o = [];
          for (let d = 0; d < hs + 14 && o.length < 4; d += 0.5) {
            const f = foot(from + dir * d, r + 0.1);
            if (f < Infinity && !(o.length && o[o.length - 1][1] <= f + 0.05)) o.push([from + dir * d, f]);
          }
          return o;
        },
        A = side(c + 1.6, 1),
        B = side(c - 1.6, -1);
      for (const [l, fl] of A)
        for (const [e, fe] of B)
          if (l - e < 36) {
            const x1 = mono ? Math.max(l + r, 2.85) : Math.max(l + r, a - 0.5),
              x0 = mono ? Math.min(e - r, -2.85) : Math.min(e - r, -b + 0.5);
            put(1.3 + (l - e) * 0.05 + fl + fe, 'beam', [l, e], r, l - e > 18 ? 1.6 : h, x0, x1);
          }
    }
    return best;
  }
  /** Places for supports along one piece: [{ s, c, solid?, b, extra, st }], s = arc of the piece. */
  sections(u, line, kind, style) {
    const { P } = u,
      S = [],
      arch = style.via === 'arch',
      mono = kind === 'monorail',
      step = !mono && style.via === 'frame' ? 1.25 : 2.5,
      skip = (s) => {
        const q = P.at(s);
        return !P.has(s) || (mono && onBridge(q.x, q.z));
      },
      add = (s, st, extra) => {
        if (s < P.s0 + 0.8 || s > P.s1 - 0.8) return null;
        const b = this.support(P, s, kind, style, line, st);
        if (b) S.push({ s, b, c: b.c + extra, extra, st: st ? 1 : 0 });
        return b;
      },
      n = Math.max(1, Math.round((P.s1 - P.s0) / step));
    for (let k = 0; k < n; k++) {
      const s = P.s0 + ((k + 0.5) * (P.s1 - P.s0)) / n,
        st = P.station(s),
        q = P.at(s);
      if (skip(s) || (arch && !st) || (!st && q.y + deckLow(kind) - this.env.H.at(q.x, q.z) < 0.9))
        S.push({ s, solid: 1, c: 0 });
      else if (!st) add(s, null, 0);
    }
    for (const st of P.sta)
      for (let v = Math.ceil((P.s0 - st.c - 5) / 10) * 10 + 5; v + st.c < P.s1; v += 10) {
        if (v + st.c < P.s0 || Math.abs(v) >= st.len / 2) continue;
        const b = add(v + st.c, st, 0);
        if (!b || b.c > 0.8)
          for (const t of SHIFT) if (Math.abs(v + t) < st.len / 2) add(v + t + st.c, st, 0.3 + Math.abs(t) * 0.12);
      }
    return S;
  }
  strip(v) {
    const b = v.b;
    return b ? [v.s, v.c, v.extra, v.st, b.c, b.k, b.d, b.r, b.h, b.x0, b.x1, b.low] : [v.s];
  }
  viaduct(line, run, L, style, ends, pre) {
    const kind = run.kind,
      open = kind === 'monorail' ? RULE.mono : style.via === 'single' ? RULE.rail : RULE.frame,
      S = [],
      arch = style.via === 'arch',
      stAt = (s) => {
        const u = run.list.find((u) => s >= u.off + u.P.s0 && s <= u.off + u.P.s1) || run.list[run.list.length - 1];
        return u.P.station(s - u.off);
      };
    run.list.forEach((u, k) => {
      for (const v of pre
        ? pre(k).map((a) =>
            a.length === 1
              ? { s: a[0], solid: 1, c: 0 }
              : {
                  s: a[0],
                  c: a[1],
                  extra: a[2],
                  b: { c: a[4], k: a[5], d: a[6], r: a[7], h: a[8], x0: a[9], x1: a[10], low: a[11], q: u.P.at(a[0]) },
                  st: a[3],
                },
          )
        : this.sections(u, line, kind, style)) {
        if (v.b && pre) {
          const { q, d, r, h, x0, x1, low } = v.b;
          if (this.env.clash(q, q.nx, q.nz, d, r, x0, x1, h ? 0.6 : 0, low - h, low)) {
            const b = this.support(u.P, v.s, kind, style, line, v.st ? u.P.station(v.s) : null);
            if (!b) continue;
            v.b = b;
            v.c = b.c + v.extra;
          }
        }
        S.push({ ...v, s: v.s + u.off, u });
      }
    });
    S.sort((a, b) => a.s - b.s);
    const P = row(S, [0, ends[0]], [L, ends[1]], (s) => (stAt(s) ? RULE.frame : open));
    this.rows.push({
      line,
      L,
      sup: [ends[0] === 'sup' ? 0 : null, ...P.map((p) => p.s), ends[1] === 'sup' ? L : null].filter((v) => v !== null),
      type: open,
      P,
      mode: arch ? 'arch' : 'rail',
      stAt,
    });
    for (const p of P) if (p.b) this.build(p, line, kind);
    this.note(run, P, L, (g, s) => g > (kind === 'monorail' ? 32 : style.via === 'single' && !stAt(s) ? 34 : 17));
  }
  build(p, line, kind) {
    const env = this.env,
      { b } = p,
      q = b.q,
      m = b.h ? (b.x0 + b.x1) / 2 : b.d.reduce((v, x) => v + x, 0) / b.d.length,
      at = (d) => [q.x + q.nx * d, q.z + q.nz * d],
      [x, z] = at(m),
      O = env.near(x, z, 30),
      n = Math.hypot(q.nx, q.nz),
      legs = b.d.map((d) => {
        const [lx, lz] = at(d),
          g = env.ground(lx, lz, O, b.low - b.h),
          w = env.water(lx, lz, O),
          road = O.some((o) => o.t === T.ROAD && near(o, lx, lz) < o.half + b.r + 2.2);
        return {
          v: [
            r2(lx - x),
            r2(lz - z),
            r2(b.r),
            r2(g.y),
            (road ? 1 : 0) | (g.road ? 2 : 0) | (w && g.y < w.level ? 4 : 0),
            ...(!(w && g.y < w.level) && env.drop(lx, lz, b.r, g.y) ? [env.drop(lx, lz, b.r, g.y)] : []),
          ],
          w: w && g.y < w.level ? w.level : null,
          lx,
          lz,
        };
      }),
      wl = legs.find((l) => l.w !== null)?.w;
    if (Math.min(...legs.map((l) => b.low - b.h - l.v[3])) < 0.1) return; // the ground of the block reaches the head
    this.piers.push(
      (p.rec = {
        x: r2(x),
        z: r2(z),
        yaw: r3(q.yaw),
        k: b.k,
        w: r2(b.h ? (b.x1 - b.x0) * n : 2 * b.r * 1.75),
        d: b.k === 'frame' ? 0.9 : 2 * r2(b.r),
        y0: Math.min(...legs.map((l) => l.v[3])),
        y1: r2(b.low),
        h: r2(b.h),
        legs: legs.map((l) => l.v),
        own: line,
        ...(kind === 'monorail' ? { mono: 1 } : {}),
        ...(wl !== undefined ? { wl: r2(wl) } : {}),
      }),
    );
    for (const l of legs) env.leg(l.lx, l.lz, b.r, b.low);
    if (b.h) env.beam(...at(b.x0), ...at(b.x1), 0.6, b.low - b.h);
  }
  /** Notes the arcs of the supports per piece, and the spans that need a stronger girder. */
  note(run, P, L, strong) {
    const G = [];
    for (let i = 1; i < P.length; i++)
      if (P[i].b && P[i - 1].b && strong(P[i].s - P[i - 1].s, (P[i].s + P[i - 1].s) / 2)) G.push([P[i - 1].s, P[i].s]);
    for (const u of run.list) {
      const a = u.off + u.P.s0,
        b = u.off + u.P.s1;
      this.spots.set(u.pc, {
        d: P.filter((p) => p.rec && p.u === u).map((p) => ({ s: r2(p.s - u.off), ...p.rec })),
        g: G.filter(([p, q]) => q > a && p < b).map(([p, q]) => [
          r2(Math.max(a, p) - u.off),
          r2(Math.min(b, q) - u.off),
          r2(p - u.off),
          r2(q - u.off),
          ...(run.kind === 'monorail' ? [this.belly(run, p, q)] : []),
        ]),
      });
    }
    void L;
  }
  /** How much deeper the steel beam of a long monorail span may get above what passes below. */
  belly(run, p, q) {
    const own = new Set([run.line, 'rail']);
    let dep = clamp((q - p) / 17 - 1.4, 0, 1.8);
    for (let s = p + 3; s < q - 2; s += 2.5) {
      const u = run.list.find((v) => s <= v.off + v.P.s1) || run.list[run.list.length - 1],
        c = u.P.at(s - u.off),
        k = 1 - ((2 * (s - p)) / (q - p) - 1) ** 2;
      for (const d of [-2.2, 0, 2.2]) {
        const x = c.x + c.nx * d,
          z = c.z + c.nz * d,
          h = Math.max(this.env.headroom(this.env.near(x, z, 14), x, z, c.y, own), this.env.H.at(x, z) + 3);
        dep = Math.min(dep, Math.max(0, (c.y - 1.5 - h) / Math.max(0.1, k)));
      }
    }
    return r2(dep);
  }
  river(line, run, L, style, ends) {
    const env = this.env,
      kind = run.kind,
      mono = kind === 'monorail',
      S = [],
      own = new Set([line, 'rail']),
      bot = kind === 'hsr' ? -3 : mono ? -2.52 : style.bridge === 'girder' ? -2.52 : -1.67;
    const wall = (u, s) => {
      const q = u.P.at(clamp(s, u.P.s0, u.P.s1)),
        lat = lateral(u.P, q.s, q.s),
        a = mono ? 2.6 : val(lat.wl, q) - 0.9,
        b = mono ? 2.6 : val(lat.wr, q) - 0.9,
        O = env.near(q.x, q.z, a + b + 10);
      if (mono && onBridge(q.x, q.z)) return { solid: 1 };
      let c = 0;
      const m = Math.max(2, Math.ceil((a + b) / 1.8));
      for (let i = 0; i <= m; i++) {
        const d = -b + ((a + b) * i) / m,
          f = env.foot(O, q.x + q.nx * d, q.z + q.nz * d, 1.4, q.y + bot, own);
        if (f === Infinity) return null;
        c = Math.max(c, f);
      }
      const bed = Math.min(...[-b, 0, a].map((d) => env.H.at(q.x + q.nx * d, q.z + q.nz * d)));
      if (q.y + bot - bed < 0.8) return null;
      return { c: c * 0.5, q, a, b, bed, O };
    };
    for (const u of run.list) {
      const { P, off } = u,
        n = Math.max(1, Math.round((P.s1 - P.s0) / 2));
      for (let k = 1; k < n; k++) {
        const s = P.s0 + ((P.s1 - P.s0) * k) / n,
          b = wall(u, s);
        if (b) S.push(b.solid ? { s: s + off, solid: 1, c: 0, u } : { s: s + off, u, b, c: b.c });
      }
    }
    // the ends of the pieces, where one truss stops and the next one begins
    const J = [];
    run.list.forEach((u, i) => {
      for (const [s, on] of [
        [u.P.s0, i === 0],
        [u.P.s1, true],
      ]) {
        if (!on) continue;
        const v = s + u.off,
          b = wall(u, s),
          end =
            (v < 0.01 && 'GUT'.includes(run.list[0].pc.nb?.[0] || '-')) ||
            (v > L - 0.01 && 'GUT'.includes(run.list[run.list.length - 1].pc.nb?.[1] || '-'));
        if (b && !b.solid && !end) J.push({ s: v, u, b, c: 0, must: 1 });
      }
    });
    const P = row(
      [...S.filter((q) => !J.some((j) => Math.abs(j.s - q.s) < 1)), ...J].sort((a, b) => a.s - b.s),
      [0, ends[0]],
      [L, ends[1]],
      () => RULE.river,
    );
    this.rows.push({
      line,
      L,
      sup: [0, ...P.map((p) => p.s), L],
      type: RULE.river,
      P,
      mode: 'river',
      stAt: () => null,
    });
    for (const p of P)
      if (p.b) {
        const { q, a, b, bed, O } = p.b,
          m = (a - b) / 2,
          n = Math.hypot(q.nx, q.nz),
          x = q.x + q.nx * m,
          z = q.z + q.nz * m,
          l = (a + b) / 2,
          w = env.water(x, z, O);
        this.piers.push(
          (p.rec = {
            x: r2(x),
            z: r2(z),
            yaw: r3(q.yaw),
            k: 'river',
            w: r2((a + b) * n),
            d: 2.3,
            y0: r2(bed),
            y1: r2(q.y + bot),
            legs: [-1, -0.5, 0, 0.5, 1].map((i) => [r2(q.nx * i * l), r2(q.nz * i * l), 1.15]),
            own: line,
            ...(w ? { wl: r2(w.level) } : {}),
          }),
        );
        env.beam(q.x - q.nx * b, q.z - q.nz * b, q.x + q.nx * a, q.z + q.nz * a, 1.15, -1e3);
      }
    this.note(run, P, L, () => false);
  }
}
const near = (o, x, z) => {
  const dx = o.bx - o.ax,
    dz = o.bz - o.az,
    t = clamp(((x - o.ax) * dx + (z - o.az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - o.ax - dx * t, z - o.az - dz * t);
};
