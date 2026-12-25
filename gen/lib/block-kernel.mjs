// Worker side of stage 55: turns traced faces into blocks (clipped by water, parks, pads), decides how the ground is made and triangulates it.
import { HM, LU, LAYER, ZONE_LIST } from '../../core/constants.js';
import { HeightField, CellGrid } from '../../core/heightfield.js';
import { SpatialGrid, inPoly, bbox, selfCuts, area, signedArea, polyLen } from '../../core/geo.js';
import { region } from '../../core/polybool.js';
import { packGround, openGround, groundAt, groundFault } from '../../core/ground.js';
let S = null;
/** clip: [{ pts, set, lab, y?, b }]. Labels of outline pieces: >= 0 edge id, -1 junction, -2 water, -3 park, -4 landmark, -5 yard, -6 canal, -7 railway, -8 expressway or ramp. */
export function init(sh) {
  S = {
    H: new HeightField(sh.T, HM.n, HM.res),
    zo: new CellGrid(sh.Z, LU.n, LU.res),
    it: new CellGrid(sh.I, LU.n, LU.res),
    D: new CellGrid(sh.D, LU.n, LU.res),
    grid: new SpatialGrid(300),
  };
  for (const c of sh.clip) S.grid.insert(c, c.b.x0, c.b.z0, c.b.x1, c.b.z1);
}
export const MODE = { BLOCK: 0, OPEN: 1, FARM: 2 };
/** Drops points within tol of the line through their neighbours, in plan and height; keep(i) protects points. */
export function thinRing(p, tol, ty, keep = () => false) {
  const n = p.length;
  if (n < 5) return p.map((_, i) => i);
  const k = new Uint8Array(n);
  let far = 0,
    m = -1;
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]);
    if (d > m) {
      m = d;
      far = i;
    }
    if (keep(i)) k[i] = 1;
  }
  k[0] = k[far] = 1;
  const a = [];
  for (let i = 0; i < n; i++) if (k[i]) a.push(i);
  const st = a.map((v, i) => [v, i + 1 < a.length ? a[i + 1] : a[0] + n]);
  while (st.length) {
    const [i, j] = st.pop();
    if (j - i < 2) continue;
    const A = p[i % n],
      B = p[j % n],
      dx = B[0] - A[0],
      dz = B[1] - A[1],
      l2 = dx * dx + dz * dz;
    let w = 1,
      c = -1;
    for (let q = i + 1; q < j; q++) {
      const P = p[q % n],
        t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((P[0] - A[0]) * dx + (P[1] - A[1]) * dz) / l2)) : 0,
        e = Math.max(
          Math.hypot(P[0] - A[0] - dx * t, P[1] - A[1] - dz * t) / tol,
          Math.abs(P[2] - A[2] - (B[2] - A[2]) * t) / ty,
        );
      if (e > w) {
        w = e;
        c = q;
      }
    }
    if (c > 0) {
      k[c % n] = 1;
      st.push([i, c], [c, j]);
    }
  }
  const o = [];
  for (let i = 0; i < n; i++) if (k[i]) o.push(i);
  return o;
}
/** j: { off: first point of each ring, face: first ring of each face, P: x z y, L: labels }. */
export function job({ off, face, P, L }) {
  const out = { gone: [], saved: [0, 0, 0, 0], bi: [], bf: [], ro: [0], P: [], L: [], items: [], tri: [] };
  for (let f = 0; f + 1 < face.length; f++) {
    const rings = [];
    for (let r = face[f]; r < face[f + 1]; r++) {
      const p = [],
        l = [];
      for (let i = off[r]; i < off[r + 1]; i++) {
        const q = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]],
          a = p[p.length - 1];
        if (a && Math.abs(a[0] - q[0]) + Math.abs(a[1] - q[1]) < 0.003) {
          l[l.length - 1] = L[i];
          continue;
        }
        p.push(q);
        l.push(L[i]);
      }
      if (p.length > 2) rings.push({ p, l });
    }
    if (rings.length) faceJob(rings, out);
  }
  return {
    gone: out.gone,
    saved: out.saved,
    bi: Int32Array.from(out.bi),
    bf: Float64Array.from(out.bf),
    ro: Uint32Array.from(out.ro),
    P: Float64Array.from(out.P),
    L: Int32Array.from(out.L),
    items: out.items,
    tri: Float32Array.from(out.tri),
  };
}
/** Rings that touch or retrace themselves or each other, cut into simple blocks: where two strips of land meet exactly, a line without width is left between two blocks. Sides that run back over another side cancel out, the rest is chained anew.
 *  Rings of [x, z, y, label]. Returns [{ rings }], every outline with the holes inside it. */
export function pinched(rings) {
  const key = (p) => Math.round(p[0] * 100) + ',' + Math.round(p[1] * 100),
    V = rings.flat(),
    S = [];
  for (const r of rings)
    for (let i = 0; i < r.length; i++) {
      const p = r[i],
        q = r[(i + 1) % r.length],
        dx = q[0] - p[0],
        dz = q[1] - p[1],
        l = Math.hypot(dx, dz);
      if (key(p) === key(q)) continue;
      const at = [];
      for (const v of V) {
        const t = ((v[0] - p[0]) * dx + (v[1] - p[1]) * dz) / (l * l);
        if (t * l > 0.015 && (1 - t) * l > 0.015 && Math.abs((v[0] - p[0]) * dz - (v[1] - p[1]) * dx) / l < 0.015)
          at.push([t, v]);
      }
      at.sort((u, v) => u[0] - v[0]);
      let c = p;
      for (const [t, v] of at) {
        if (key(v) === key(c)) continue;
        const m = [v[0], v[1], p[2] + (q[2] - p[2]) * t, p[3]];
        S.push({ p: c, q: m });
        c = m;
      }
      if (key(c) !== key(q)) S.push({ p: c, q });
    }
  const by = new Map(),
    out = new Map(),
    loops = [];
  for (const e of S) {
    e.a = key(e.p);
    e.b = key(e.q);
    const back = by.get(e.b + '>' + e.a);
    if (back?.length) {
      back.pop().dead = e.dead = true;
      continue;
    }
    const k = e.a + '>' + e.b;
    (by.get(k) || by.set(k, []).get(k)).push(e);
  }
  for (const e of S) if (!e.dead) (out.get(e.a) || out.set(e.a, []).get(e.a)).push(e);
  for (const s0 of S) {
    if (s0.dead || s0.used) continue;
    const loop = [];
    let e = s0;
    while (e && !e.used) {
      e.used = true;
      loop.push(e.p);
      const ux = e.q[0] - e.p[0],
        uz = e.q[1] - e.p[1];
      let b = null,
        w = -9;
      for (const f of out.get(e.b) || []) {
        if (f.used) continue;
        const vx = f.q[0] - f.p[0],
          vz = f.q[1] - f.p[1],
          g = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
        if (g > w) {
          w = g;
          b = f;
        }
      }
      e = b;
    }
    loops.push(loop);
  }
  const all = [];
  while (loops.length) {
    const r = loops.pop(),
      at = new Map();
    let cut = null;
    for (let i = 0; i < r.length && !cut; i++) {
      const k = key(r[i]);
      if (at.has(k)) cut = [at.get(k), i];
      else at.set(k, i);
    }
    if (cut) loops.push(r.slice(cut[0], cut[1]), [...r.slice(0, cut[0]), ...r.slice(cut[1])]);
    else if (r.length > 2) all.push(r);
  }
  const inn = all.filter((r) => signedArea(r) < -0.5),
    P = all
      .filter((r) => signedArea(r) > 1.5)
      .map((r) => ({ A: signedArea(r), rings: [r] }))
      .sort((u, v) => u.A - v.A);
  for (const h of inn) {
    const m = [(h[0][0] + h[1][0]) / 2, (h[0][1] + h[1][1]) / 2],
      o = P.find(
        (q) => q.A > -signedArea(h) && (inPoly(q.rings[0], m[0], m[1]) || inPoly(q.rings[0], h[2][0], h[2][1])),
      );
    if (o) o.rings.push(h);
  }
  return P.map((q) => ({ rings: q.rings }));
}
/** Holes that touch the outline (or each other) in a point: there the hole steps back by 4 cm over 0.6 m, so that the ground around it stays in one piece. */
export function loosened(rings, back = 0.04, arm = 0.3) {
  const done = [rings[0]];
  for (const h of rings.slice(1)) {
    const n = h.length,
      o = [],
      touch = (x, z, r) => {
        for (const q of done)
          for (let i = 0; i < q.length; i++) {
            const a = q[i],
              b = q[(i + 1) % q.length],
              dx = b[0] - a[0],
              dz = b[1] - a[1],
              t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
            if (Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < r) return true;
          }
        return false;
      },
      mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3]],
      inward = (p, ux, uz) => {
        const l = Math.hypot(ux, uz) || 1;
        for (const s of [1, -1]) {
          const q = [p[0] + (s * ux * back) / l, p[1] + (s * uz * back) / l, p[2], p[3]];
          if (inPoly(h, q[0], q[1])) return q;
        }
        return p;
      };
    for (let i = 0; i < n; i++) {
      const p = h[i],
        a = h[(i + n - 1) % n],
        b = h[(i + 1) % n],
        la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1,
        lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
      if (touch(p[0], p[1], 0.025)) {
        let ux = (a[0] - p[0]) / la + (b[0] - p[0]) / lb,
          uz = (a[1] - p[1]) / la + (b[1] - p[1]) / lb;
        if (Math.hypot(ux, uz) < 0.05) {
          ux = -(b[1] - p[1]) / lb;
          uz = (b[0] - p[0]) / lb;
        }
        if (la > arm * 2.2) o.push([...mix(p, a, arm / la).slice(0, 3), a[3]]);
        o.push(inward(p, ux, uz));
        if (lb > arm * 2.2) o.push(mix(p, b, arm / lb));
      } else o.push(p);
      // points of the outline that lie on this side of the hole
      const S = [];
      for (const q of done)
        for (const v of q) {
          const t = ((v[0] - p[0]) * (b[0] - p[0]) + (v[1] - p[1]) * (b[1] - p[1])) / (lb * lb);
          if (
            t * lb > arm + 0.05 &&
            (1 - t) * lb > arm + 0.05 &&
            Math.hypot(p[0] + (b[0] - p[0]) * t - v[0], p[1] + (b[1] - p[1]) * t - v[1]) < 0.025
          )
            S.push(t);
        }
      S.sort((u, v) => u - v);
      let last = -1;
      for (const t of S) {
        if (t - last < (2.2 * arm) / lb) continue;
        last = t;
        o.push(mix(p, b, t - arm / lb), inward(mix(p, b, t), -(b[1] - p[1]), b[0] - p[0]), mix(p, b, t + arm / lb));
      }
    }
    done.push(o);
  }
  return done;
}
function faceJob(rings, out) {
  const { H, zo, it, D, grid } = S,
    R0 = rings[0],
    b = bbox(R0.p),
    A0 = area(R0.p),
    st = Math.max(4, Math.min(80, Math.sqrt(A0) / 9));
  let n = 0,
    ur = 0,
    fa = 0,
    si = 0;
  const zc = new Map(),
    dc = new Map();
  const see = (x, z) => {
    n++;
    const zn = ZONE_LIST[zo.at(x, z)],
      farm = zn.key === 'FARM';
    if (!zn.urban && !farm) return;
    if (farm) fa++;
    else {
      ur++;
      si += it.at(x, z) / 255;
    }
    zc.set(zn.id, (zc.get(zn.id) || 0) + 1);
    const d = D.at(x, z);
    dc.set(d, (dc.get(d) || 0) + 1);
  };
  for (let z = b.z0 + st / 2; z < b.z1; z += st)
    for (let x = b.x0 + st / 2; x < b.x1; x += st)
      if (inPoly(R0.p, x, z) && !rings.some((r, k) => k && inPoly(r.p, x, z))) see(x, z);
  if (!n) for (let i = 0; i < R0.p.length; i += 2) see(R0.p[i][0], R0.p[i][1]);
  if (!ur && !fa) return;
  const top = (m) => [...m].sort((p, q) => q[1] - p[1] || p[0] - q[0])[0]?.[0] ?? 0,
    zone = top(zc),
    dist = top(dc),
    int = ur ? si / ur : 0.2;
  // ---- clip
  const seg = [],
    loops = rings.map((r) => {
      const o = seg.length;
      r.p.forEach((_, i) => seg.push([r.p[i], r.p[(i + 1) % r.p.length], r.l[i]]));
      return { pts: r.p, set: 0, src: (i) => o + i };
    }),
    cl = [];
  grid.query(b.x0, b.z0, b.x1, b.z1, (c) => {
    if (c.b.x0 < b.x1 && c.b.x1 > b.x0 && c.b.z0 < b.z1 && c.b.z1 > b.z0) cl.push(c);
  });
  cl.forEach((c, k) => loops.push({ pts: c.pts, set: c.set, src: () => -1 - k }));
  let parts;
  if (!cl.length && rings.length === 1 && A0 > 0 && !selfCuts(R0.p))
    parts = [{ rings: [R0.p.map((p, i) => [p[0], p[1], p[2], R0.l[i]])] }];
  else {
    const all = rings.flatMap((r) => r.p),
      near = (x, z) => {
        let s = 0,
          w = 0;
        for (const p of all) {
          const q = 1 / ((p[0] - x) ** 2 + (p[1] - z) ** 2 + 1) ** 1.5;
          s += p[2] * q;
          w += q;
        }
        return s / w;
      },
      lift = (p, src) =>
        p.map((q, i) => {
          const u = src[i],
            v = src[(i + p.length - 1) % p.length],
            s = u >= 0 ? seg[u] : v >= 0 ? seg[v] : null;
          let y;
          if (s) {
            const dx = s[1][0] - s[0][0],
              dz = s[1][1] - s[0][1],
              t = Math.max(0, Math.min(1, ((q[0] - s[0][0]) * dx + (q[1] - s[0][1]) * dz) / (dx * dx + dz * dz || 1)));
            y = s[0][2] + (s[1][2] - s[0][2]) * t;
          } else {
            const c = cl[-1 - u],
              e = cl[-1 - v];
            y = c.y ?? e.y ?? near(q[0], q[1]);
          }
          return [q[0], q[1], y, u >= 0 ? seg[u][2] : cl[-1 - u].lab];
        });
    parts = region(loops, (w) => w[0] > 0 && !(w[1] > 0) && !(w[2] > 0) && !(w[3] > 0) && !(w[4] > 0), {
      minArea: 1.5,
    }).map((r) => ({ rings: [lift(r.poly, r.src), ...r.holes.map((h, i) => lift(h, r.holeSrc[i]))] }));
  }
  // land that water, railways or expressways cut into pieces is judged piece by piece: a small urban piece of a huge face is a city block of its own
  const whole = { n, ur, fa, si, zone, dist, int, A: A0 },
    many = parts.length > 1 || (cl.length > 0 && A0 > 20000);
  const judge = (R) => {
    const bb = bbox(R[0]),
      A = area(R[0]),
      s = Math.max(4, Math.min(80, Math.sqrt(A) / 9)),
      zs = new Map(),
      ds = new Map();
    let m = 0,
      u = 0,
      f = 0,
      w = 0;
    for (let z = bb.z0 + s / 2; z < bb.z1; z += s)
      for (let x = bb.x0 + s / 2; x < bb.x1; x += s) {
        if (!inPoly(R[0], x, z) || R.some((r, k) => k && inPoly(r, x, z))) continue;
        m++;
        const zn = ZONE_LIST[zo.at(x, z)],
          farm = zn.key === 'FARM';
        if (!zn.urban && !farm) continue;
        if (farm) f++;
        else {
          u++;
          w += it.at(x, z) / 255;
        }
        zs.set(zn.id, (zs.get(zn.id) || 0) + 1);
        const d = D.at(x, z);
        ds.set(d, (ds.get(d) || 0) + 1);
      }
    return m < 3
      ? whole
      : u + f === 0
        ? null
        : { n: m, ur: u, fa: f, si: w, zone: top(zs), dist: top(ds), int: u ? w / u : 0.2, A };
  };
  for (const q of parts) {
    const redo = q.again,
      Ar = area(q.rings[0]) - q.rings.slice(1).reduce((s, h) => s + area(h), 0),
      per = polyLen([...q.rings[0], q.rings[0][0]]);
    if (Ar / per < 0.12) continue; // hairline between two roads: the skirts of the roads close it
    const v = (q.v ??= many ? judge(q.rings) : whole);
    if (!v) continue;
    const nf = v.fa / v.n,
      nu = v.ur / v.n;
    let mode =
        nf > 0.5 && nu < 0.3
          ? MODE.FARM
          : (v.A < 20000 && nu > 0.25) || (nu > 0.7 && v.A < 400000)
            ? MODE.BLOCK
            : MODE.OPEN,
      item = null,
      G = null;
    if (mode === MODE.BLOCK) {
      const g = q.rings.map((r) => thinRing(r, 0.01, 0.02).map((i) => [r[i][0], r[i][1], r[i][2] + LAYER.BLOCK]));
      item = packGround(g[0], g.slice(1));
      G = openGround(item);
      if (groundFault(G)) {
        const again = redo
          ? []
          : region(item.p.length ? [{ pts: G.P, set: 0, src: (i) => i }] : [], (w) => w[0] > 0, { minArea: 1.5 });
        if (!again.length) {
          const cut = q.cut ? [] : pinched(q.rings);
          if (
            cut.length > 1 ||
            (cut.length && (cut[0].rings.length !== q.rings.length || cut[0].rings[0].length < q.rings[0].length))
          ) {
            for (const c of cut) parts.push({ again: true, cut: true, v, rings: c.rings });
            out.saved[0]++;
            continue;
          }
          if (q.rings.length > 1) {
            let ok = null;
            for (const [bk, arm] of [
              [0.04, 0.3],
              [0.1, 0.5],
            ]) {
              const c = loosened(
                  q.rings.map((r) => thinRing(r, 0.01, 0.02).map((i) => r[i])),
                  bk,
                  arm,
                ).map((r) => r.map((p) => [p[0], p[1], p[2] + LAYER.BLOCK])),
                it = packGround(c[0], c.slice(1)),
                g2 = it.p.length ? openGround(it) : null;
              if (g2 && !groundFault(g2)) {
                ok = [it, g2];
                break;
              }
            }
            if (ok) {
              [item, G] = ok;
              out.saved[1]++;
            }
          }
          if (!item || groundFault(G)) {
            /* an outline that crosses itself by millimetres: the same block with fewer points; a whole block must never be missing */ let ok =
              null;
            for (const [k, [a, b]] of [
              [0, 0],
              [0.03, 0.05],
              [0.1, 0.12],
              [0.3, 0.4],
            ].entries()) {
              if (!k) continue;
              const c = q.rings
                .map((r) => thinRing(r, a, b).map((i) => [r[i][0], r[i][1], r[i][2] + LAYER.BLOCK]))
                .filter((r) => r.length > 2);
              if (!c.length) break;
              const it = packGround(c[0], c.slice(1)),
                g2 = it.p.length ? openGround(it) : null;
              if (g2 && !groundFault(g2)) {
                ok = [it, g2];
                out.saved[k]++;
                break;
              }
            }
            if (!ok) {
              const b0 = bbox(q.rings[0]);
              out.gone.push([(b0.x0 + b0.x1) / 2, (b0.z0 + b0.z1) / 2, Ar, q.rings]);
              continue;
            }
            [item, G] = ok;
          }
        } else {
          for (const r of again) {
            const up = (p, src) =>
              p.map((v, i) => {
                const u = src[i],
                  j = (u + 1) % G.P.length,
                  a = G.P[u],
                  c = G.P[j],
                  dx = c[0] - a[0],
                  dz = c[1] - a[1],
                  t = Math.max(0, Math.min(1, ((v[0] - a[0]) * dx + (v[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))),
                  y = G.Y[u] + (G.Y[j] - G.Y[u]) * t - LAYER.BLOCK;
                let lab = -1,
                  bd = 0.5;
                const m = p[(i + 1) % p.length],
                  mx = (v[0] + m[0]) / 2,
                  mz = (v[1] + m[1]) / 2;
                for (const o of q.rings)
                  for (let k = 0; k < o.length; k++) {
                    const e = o[k],
                      f = o[(k + 1) % o.length],
                      ex = f[0] - e[0],
                      ez = f[1] - e[1],
                      s = Math.max(0, Math.min(1, ((mx - e[0]) * ex + (mz - e[1]) * ez) / (ex * ex + ez * ez || 1))),
                      d = Math.hypot(e[0] + ex * s - mx, e[1] + ez * s - mz);
                    if (d < bd) {
                      bd = d;
                      lab = e[3];
                    }
                  }
                return [v[0], v[1], y, lab];
              });
            parts.push({ again: true, v, rings: [up(r.poly, r.src), ...r.holes.map((h, i) => up(h, r.holeSrc[i]))] });
          }
          continue;
        }
      }
      if (Ar > 9000) {
        let up = 0,
          dn = 0;
        const s = Math.sqrt(Ar) / 8;
        for (let z = b.z0 + s / 2; z < b.z1; z += s)
          for (let x = b.x0 + s / 2; x < b.x1; x += s) {
            const y = groundAt(G, x, z);
            if (y !== y) continue;
            const d = H.at(x, z) - y;
            if (d > up) up = d;
            if (d < dn) dn = d;
          }
        if (up > 8 || dn < -11) {
          mode = MODE.OPEN;
          item = null;
        }
      }
    } // a hill or a gorge inside: leave it
    const bx = item ? item.x : (b.x0 + b.x1) / 2,
      bz = item ? item.z : (b.z0 + b.z1) / 2;
    out.bi.push(v.zone, mode, v.dist, out.ro.length - 1, out.ro.length - 1 + q.rings.length);
    out.bf.push(bx, bz, Ar, v.int);
    for (const r of q.rings) {
      const id = thinRing(r, 0.01, 0.02, (i) => r[i][3] !== r[(i + r.length - 1) % r.length][3]);
      for (const i of id) {
        out.P.push(r[i][0], r[i][1], r[i][2]);
        out.L.push(r[i][3]);
      }
      out.ro.push(out.L.length);
    }
    out.items.push(item);
    if (item) {
      const { P: V, Y, T } = G;
      for (const i of T) out.tri.push(V[i][0], V[i][1], Y[i]);
    }
  }
}
