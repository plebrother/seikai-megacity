// Islands of the pattern waterfront_canal: the land between canals and main roads. Rows of large sites lie parallel to the canal: promenade, first row of sites, a street in the middle of the island, more rows.
// Cross streets go over the canal only at the bridges (200 to 350 m apart); between them footpaths lead from the street to the water, so that every second gap between the towers is a view of the canal.
import { ROADS as R } from '../../core/constants.js';
import { polyLen, pointAt, closestOnLine, resample, offsetLine, area } from '../../core/geo.js';
import { clip } from './street-kernel.mjs';
import { patch, turned, line, borderPad, toGates, clamp, lerp } from './street-london_crescent-patch.mjs';
export const PROM = 6.4,
  ST = {
    axis: { cls: R.STREET, w: 8.4, sw: 3.6, pr: 30 },
    mid: { cls: R.STREET, w: 7.4, sw: 3, pr: 14 },
    cross: { cls: R.STREET, w: 6.6, sw: 2.4, pr: 9 },
    bridge: { cls: R.STREET, w: 7.6, sw: 3, pr: 28, bridge: 1 },
    path: { cls: R.PEDESTRIAN, w: 4.2, sw: 0, pr: -14, x: { kind: 'greenway' } },
    mall: { cls: R.PEDESTRIAN, w: 13, sw: 0, pr: 24, x: { kind: 'mall', tree: 'camphor' } },
    green: { cls: R.PEDESTRIAN, w: 8, sw: 0, pr: 22, x: { kind: 'greenway', tree: 'sakura' } },
    service: { cls: R.LANE, w: 5, lf: 1, lb: 1, sw: 0, pr: -8 },
    lane: { cls: R.LANE, w: 5.4, lf: 1, lb: 1, sw: 1.2, pr: 6 },
    yard: { cls: R.PEDESTRIAN, w: 5.2, sw: 0, pr: 2, x: { kind: 'mall', tree: 'none' } },
  };
const r1 = (v) => Math.round(v * 10) / 10,
  HW = 6;

/** Promenades on both banks of the canals and along the water, streets along parks and along land that belongs to nobody else. */
export function shores(cx) {
  const { sb, lines } = cx,
    prom = (pts, name) =>
      lines.push({
        cls: R.PEDESTRIAN,
        w: PROM,
        sw: 0,
        pts,
        pr: 45,
        name,
        x: { kind: 'promenade', tree: cx.K.old ? 'none' : cx.bank },
      });
  for (const c of sb.canals)
    for (const k of [1, -1]) {
      let run = [];
      const nm = cx.name('prom'),
        end = () => {
          if (polyLen(run) > 45) prom(run, nm);
          run = [];
        };
      for (const q of resample(offsetLine(c.pts, k * (c.half + PROM / 2 + 1)), 14))
        if (sb.inside(q[0], q[1])) run.push(q);
        else end();
      end();
    }
  for (const s of sb.sides)
    if (s.t !== 'road' && s.t !== 'border' && (s.t !== 'land' || s.edge) && polyLen(s.pts) > 50) {
      const wet = s.t === 'water',
        st = ST.mid,
        hw = wet ? PROM / 2 : st.w / 2 + st.sw,
        q = resample(s.pts, 14);
      let best = null,
        low = 9;
      for (let d = hw + 1.5; d < 26; d += 3.5) {
        const p = offsetLine(q, -d);
        let n = 0,
          bad = 0;
        for (const v of resample(p, 7))
          if (sb.inside(v[0], v[1])) {
            n++;
            if (!sb.ok(v[0], v[1])) bad++;
          }
        const f = n ? bad / n : 1;
        if (f < low - 0.02) {
          low = f;
          best = p;
        }
        if (f < 0.004) break;
      }
      if (best) {
        if (wet) prom(best, cx.name('prom'));
        else lines.push({ ...st, pts: best, pr: 40, edge: s.t });
      }
    }
}

/** Places of the bridges: { c: canal, x, z, dx, dz }. Main roads cross the canals at the borders of the superblock, so the bridges keep away from those. */
const whole = (sb, l) => {
  const c = clip(sb, l);
  return c.length === 1 && c[0].cls === l.cls && polyLen(c[0].pts) > polyLen(l.pts) - 1;
};
export function bridges(cx) {
  const { sb, rng } = cx,
    out = [];
  for (const c of sb.canals) {
    if (c.half > 29) continue;
    let run = [];
    const end = () => {
      const L = polyLen(run);
      if (L > 230) {
        const n = Math.max(1, Math.round(L / rng.f(250, 310)) - 1);
        for (let k = 1; k <= n; k++) {
          const s0 = (L * (k + rng.f(-0.08, 0.08))) / (n + 1),
            make = (s, r) => {
              const p = pointAt(run, s),
                a = pointAt(run, Math.max(0, s - 12)),
                q = pointAt(run, Math.min(L, s + 12)),
                l = Math.hypot(q.x - a.x, q.z - a.z) || 1,
                n0 = [-(q.z - a.z) / l, (q.x - a.x) / l];
              return { c, x: p.x, z: p.z, n: n0, bank: [-1, 1].map((k) => [p.x + n0[0] * k * r, p.z + n0[1] * k * r]) };
            };
          // the place nearest to the wanted one where the kernel leaves the bridge in one piece (closed or steep cells on the banks cut it elsewhere)
          let b = null;
          for (let i = 0; i < 45 && !b; i++) {
            const s = s0 + (i & 1 ? 1 : -1) * ((i + 1) >> 1) * 3;
            if (s < 40 || s > L - 40) continue;
            for (const e of [7, 5, 9, 11]) {
              const v = make(s, c.half + PROM + e);
              if (whole(sb, { ...ST.bridge, pts: v.bank })) {
                b = v;
                break;
              }
            }
          }
          out.push(b || make(s0, c.half + PROM + 7));
        }
      }
      run = [];
    };
    for (const p of resample(c.pts, 10))
      if (sb.inside(p[0], p[1])) run.push(p);
      else end();
    end();
  }
  return out;
}

/** Which canal runs along a side of a patch, or null. */
const canalAt = (sb, side) => {
  for (const c of sb.canals) {
    let n = 0;
    for (const f of [0.3, 0.5, 0.7]) {
      const m = side[Math.round((side.length - 1) * f)];
      if (closestOnLine(c.pts, m[0], m[1]).d < 9) n++;
    }
    if (n > 1) return c;
  }
  return null;
};

/** One island or quarter. */
export function island(cx, q) {
  const { sb, rng, lines, areas, K } = cx;
  let E = patch(q);
  if (!E) return false;
  const cans = [E.sides.b, E.sides.r, E.sides.t, E.sides.l].map((s) => canalAt(sb, s)),
    wetK = cans[0] ? 0 : cans[2] ? 2 : cans[1] ? 1 : cans[3] ? 3 : -1;
  if (wetK > 0) E = turned(E, wetK);
  else if (wetK < 0 && E.V > E.U * 1.1) E = turned(E, 1);
  const cb = canalAt(sb, E.sides.b),
    ct = canalAt(sb, E.sides.t),
    cl = canalAt(sb, E.sides.l),
    cr = canalAt(sb, E.sides.r),
    wet = (c) => c.half + PROM + 1.5,
    padOf = (c, s) => (c ? wet(c) : Math.max(0, borderPad(sb, s) - HW));
  const p0 = padOf(cb, E.sides.b),
    p1 = padOf(ct, E.sides.t),
    l0 = padOf(cl, E.sides.l) / E.U,
    l1 = 1 - padOf(cr, E.sides.r) / E.U,
    V = E.V - p0 - p1,
    put = (st, pts, o = {}) => {
      if (pts.length > 1) lines.push({ ...st, ...o, pts });
    };
  if (l1 - l0 < 0.2 || V < 9) return true;
  const over = (b, l) => {
    const m = l[l.length >> 1],
      k = (m[0] - b.x) * b.n[0] + (m[1] - b.z) * b.n[1] > 0 ? 1 : 0,
      P = b.bank[k],
      r = b.c.half + PROM + 14,
      near = Math.hypot(l[0][0] - b.x, l[0][1] - b.z) < Math.hypot(l[l.length - 1][0] - b.x, l[l.length - 1][1] - b.z),
      o = l.filter((p) => Math.abs((p[0] - b.x) * b.n[0] + (p[1] - b.z) * b.n[1]) > r);
    b.used = (b.used || 0) | (1 << k);
    return near ? [P, ...o] : [...o, P];
  }; // a street that goes on over the bridge starts at the bridge head
  if (V < 46) {
    for (const b of cx.bridges) {
      const t = b.c === cb ? 0 : b.c === ct ? 1 : null;
      if (t === null) continue;
      let s = 0,
        d = 1e9;
      for (let i = 0; i <= 80; i++) {
        const p = E.map(i / 80, t),
          v = Math.hypot(p[0] - b.x, p[1] - b.z);
        if (v < d) {
          d = v;
          s = i / 80;
        }
      }
      if (d < 14) put(ST.bridge, over(b, line(E, s, 0, s, 1, 8)));
    }
    return true;
  }
  // ---- rows: beside the water a row of its own depth, the rest is shared out
  const T = [p0 / E.V],
    eb = cb ? K.edge * rng.f(0.94, 1.08) : 0,
    et = ct ? K.edge * rng.f(0.94, 1.08) : 0,
    H = [];
  let rest = V - eb - et;
  if (rest < K.dep * 0.55) {
    const n = Math.max(1, Math.round(V / ((K.edge + K.dep) / 2)));
    for (let i = 0; i < n; i++) H.push(V / n);
  } else {
    const n = Math.max(1, Math.round(rest / (K.dep * rng.f(0.95, 1.06)))),
      W = Array.from({ length: n }, () => rng.f(0.88, 1.12)),
      s = W.reduce((a, b) => a + b, 0);
    if (eb) H.push(eb);
    for (const w of W) H.push((rest * w) / s);
    if (et) H.push(et);
  }
  for (const h of H) T.push(T[T.length - 1] + h / E.V);
  T[T.length - 1] = 1 - p1 / E.V;
  const n = H.length;
  const occ = T.map(() => []),
    C = [],
    far = (P, s, L) => {
      let d = 1e9;
      for (const p of P) d = Math.min(d, Math.abs(p - s) * L);
      return d;
    };
  // ---- bridges fix cross streets of the rows at the water
  const at = new Map();
  const B = Array.from({ length: n }, () => []),
    sOf = (t, b) => {
      let v = 0,
        d = 1e9;
      for (let i = 0; i <= 80; i++) {
        const p = E.map(i / 80, t),
          k = Math.hypot(p[0] - b.x, p[1] - b.z);
        if (k < d) {
          d = k;
          v = i / 80;
        }
      }
      return d < 14 ? v : null;
    };
  for (const b of cx.bridges) {
    if (b.c === cb) {
      const s = sOf(0, b);
      if (s !== null) {
        B[0].push(s);
        at.set(s + '/0', b);
      }
    }
    if (b.c === ct) {
      const s = sOf(1, b);
      if (s !== null) {
        B[n - 1].push(s);
        at.set(s + '/' + (n - 1), b);
      }
    }
  }
  for (let j = 0; j < n; j++) {
    const L = E.at((T[j] + T[j + 1]) / 2),
      fx = [...new Set(B[j])].sort((a, b) => a - b),
      X = [l0, ...fx, l1];
    let best = null;
    for (let tr = 0; tr < 8; tr++) {
      const S = [];
      for (let i = 0; i + 1 < X.length; i++) {
        const l = (X[i + 1] - X[i]) * L,
          m = Math.max(1, Math.round(l / (K.len * rng.f(0.88, 1.14))));
        for (let k = 1; k < m; k++) S.push(X[i] + ((k + rng.f(-0.14, 0.14)) * (X[i + 1] - X[i])) / m);
      }
      let v = 0;
      for (const s of S) {
        const d = far(occ[j], s, L);
        v += d < 4 ? -2 : Math.min(d, 40);
      }
      v /= S.length || 1;
      if (!best || v > best.v) best = { v, S };
    }
    const S = best.S.map((s) => {
        const d = far(occ[j], s, L);
        if (d < 24 || (d < 100 && rng.chance(K.four)))
          for (const p of occ[j]) if (Math.abs(p - s) * L < d + 0.01 && far(fx, p, L) > 50) return p;
        return s;
      }),
      A = [...new Set([...fx, ...S])].sort((a, b) => a - b);
    C.push(A);
    for (const s of A) {
      occ[j].push(s);
      occ[j + 1].push(s);
    }
  }
  // ---- the streets of the island; where they would end at a canal the last stretch is a path
  const axis = n > 2 ? rng.i(1, n - 1) : 1;
  for (let j = 1; j < n; j++) {
    const st = j === axis ? ST.axis : ST.mid,
      nm = j === axis ? cx.name('axis') : undefined,
      S = [...C[j - 1], ...C[j]].filter((s) => s > l0 + 0.03 && s < l1 - 0.03).sort((a, b) => a - b),
      a = cl && S.length ? S[0] : 0,
      b = cr && S.length ? S[S.length - 1] : 1,
      o = { name: nm, x: { kind: '', tree: j === axis ? cx.tree : undefined } };
    if (!o.x.tree) delete o.x;
    if (b - a > 0.02) put(st, toGates(sb, line(E, a, T[j], b, T[j], 18), 15), o);
    if (a > 0) put(ST.path, line(E, 0, T[j], a, T[j], 18), { w: 5 });
    if (b < 1) put(ST.path, line(E, b, T[j], 1, T[j], 18), { w: 5 });
  }
  let mall = cx.mall;
  for (let j = 0; j < n; j++) {
    const L = E.at((T[j] + T[j + 1]) / 2),
      water = (j === 0 && cb) || (j === n - 1 && ct),
      a = j === 0 ? 0 : T[j],
      b = j === n - 1 ? 1 : T[j + 1];
    for (const s of C[j]) {
      const br = B[j].includes(s),
        m = mall > 0 && !br && (water || n > 2) && s > 0.2 && s < 0.8;
      let st = br ? ST.bridge : water ? ST.path : rng.chance(K.old ? 0.45 : 0.25) ? ST.lane : ST.cross;
      if (n === 1 && !br) st = ST.cross;
      if (m) {
        st = ST.mall;
        mall = --cx.mall;
        const p = E.map(s, water && j === 0 ? T[0] + 12 / E.V : lerp(T[j], T[j + 1], 0.5));
        areas.push({ role: 'mall', x: r1(p[0]), z: r1(p[1]) });
      }
      let l = line(E, s, a, s, b, 18);
      if ((j === 0 && !cb) || (j === n - 1 && !ct)) l = toGates(sb, l, 15);
      if (br) l = over(at.get(s + '/' + j), l);
      put(
        st,
        l,
        br
          ? { name: cx.name('bridge') }
          : m
            ? { name: cx.name('mall') }
            : st === ST.path && K.old
              ? { ...ST.yard }
              : {},
      );
    }
    // ---- inside the sites: service yards of the towers, courts between the warehouses
    const X = [l0, ...C[j], l1];
    for (let i = 0; i + 1 < X.length; i++) {
      const w = (X[i + 1] - X[i]) * L,
        h = (T[j + 1] - T[j]) * E.V,
        s = lerp(X[i], X[i + 1], rng.f(0.42, 0.58)),
        k = water ? (j === 0 ? 1 : 0) : rng.i(0, 1),
        O = k ? occ[j + 1] : occ[j];
      if (w < 105 || h < 72 || far(O, s, L) < 34 || !rng.chance(K.service) || (k ? j === n - 1 : j === 0)) continue;
      O.push(s);
      const t0 = k ? T[j + 1] : T[j],
        t1 = t0 + ((k ? -1 : 1) * Math.min(h * 0.58, 62)) / E.V;
      put(ST.service, line(E, s, t0, s, t1), { x: { kind: K.old ? 'mews' : '', turn: K.old ? 0 : 1, tree: 'none' } });
      if (water && rng.chance(0.6)) put(ST.path, line(E, s, t1, s, k ? a : b), {});
    }
  }
  return true;
}
void clamp;
void area;

/** Bank heads that no street of an island reached: a street goes straight inland from the head to the next street or main road; a parallel stub close by gives way to it. */
export function meet(cx) {
  const { sb, lines } = cx,
    road = sb.sides.filter((s) => s.t === 'road');
  for (const b of cx.bridges)
    for (const k of [0, 1]) {
      const P = b.bank[k],
        had = (b.used || 0) & (1 << k),
        s = k ? 1 : -1,
        d = [b.n[0] * s, b.n[1] * s],
        reach = 175;
      if (!sb.inside(P[0], P[1])) continue;
      const cross = (pts, lo) => {
        let best = 1e9;
        for (let i = 0; i + 1 < pts.length; i++) {
          const ax = pts[i][0] - P[0],
            az = pts[i][1] - P[1],
            ex = pts[i + 1][0] - pts[i][0],
            ez = pts[i + 1][1] - pts[i][1],
            D = d[0] * ez - d[1] * ex;
          if (Math.abs(D) < 0.45 * Math.hypot(ex, ez)) continue;
          const t = (ax * ez - az * ex) / D,
            u = (ax * d[1] - az * d[0]) / D;
          if (u >= -0.001 && u <= 1.001 && t > lo && t < best) best = t;
        }
        return best;
      };
      let stub = null,
        sd = 62;
      if (!had)
        for (const l of lines) {
          if (l.edge || l.pr === ST.mall.pr || l.pts.length < 2) continue;
          for (const [e, f] of [
            [l.pts[0], l.pts[l.pts.length - 1]],
            [l.pts[l.pts.length - 1], l.pts[0]],
          ]) {
            const L = Math.hypot(f[0] - e[0], f[1] - e[1]) || 1,
              v = [e[0] - P[0], e[1] - P[1]],
              out = v[0] * d[0] + v[1] * d[1],
              side = Math.abs(v[0] * d[1] - v[1] * d[0]);
            if (
              Math.abs(out) < 24 &&
              side < sd &&
              L < 190 &&
              ((f[0] - e[0]) * d[0] + (f[1] - e[1]) * d[1]) / L > 0.85
            ) {
              sd = side;
              stub = l;
            }
          }
        }
      // a long street that ends beside the head is led onto it
      {
        let far = null,
          fd = 40;
        for (const l of lines) {
          if (
            l === stub ||
            l.pr === ST.bridge.pr ||
            l.edge ||
            l.cls === R.PEDESTRIAN ||
            l.pts.length < 2 ||
            polyLen(l.pts) < 190
          )
            continue;
          for (const e of [0, l.pts.length - 1]) {
            const p = l.pts[e],
              q = pointAt(e ? [...l.pts].reverse() : l.pts, 60),
              v = [p[0] - P[0], p[1] - P[1]],
              side = Math.abs(v[0] * d[1] - v[1] * d[0]);
            const out = v[0] * d[0] + v[1] * d[1];
            if (out > -52 && out < 30 && side < fd && ((q.x - p[0]) * d[0] + (q.z - p[1]) * d[1]) / 60 > 0.8) {
              fd = side;
              far = { l, e };
            }
          }
        }
        if (far) {
          const S = far.e ? [...far.l.pts].reverse() : far.l.pts,
            o = resample(S, 8).filter((p) => (p[0] - P[0]) * d[0] + (p[1] - P[1]) * d[1] > 14 + fd * 1.6);
          if (o.length > 1) {
            const N = [P, ...o];
            far.l.pts = far.e ? N.reverse() : N;
            b.used = (b.used || 0) | (1 << k);
            const i = had
              ? lines.findIndex(
                  (l) =>
                    l.pr === ST.bridge.pr &&
                    l !== far.l &&
                    [l.pts[0], l.pts[l.pts.length - 1]].some((p) => Math.hypot(p[0] - P[0], p[1] - P[1]) < 1),
                )
              : -1;
            if (i >= 0) lines.splice(i, 1);
            continue;
          }
        }
        if (had) continue;
      }
      let hit = 1e9,
        onRoad = false;
      for (const l of lines) if (l !== stub && !l.edge) hit = Math.min(hit, cross(l.pts, 14));
      for (const r of road) {
        const t = cross(r.pts, 6);
        if (t < hit) {
          hit = t;
          onRoad = true;
        }
      }
      const all = cross([...sb.poly, sb.poly[0]], 4);
      if (hit > reach || (!onRoad && all < hit - 1)) continue;
      if (stub) lines.splice(lines.indexOf(stub), 1);
      const Q = [P[0] + d[0] * hit, P[1] + d[1] * hit];
      lines.push({ ...ST.bridge, pts: onRoad ? toGates(sb, [P, Q], 15) : [P, Q], pr: 45, name: cx.name('bridge') });
      b.used = (b.used || 0) | (1 << k);
    }
}
