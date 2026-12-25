// Level crossings, tram track in the street and tunnel portals.
import { M } from '../../core/matids.js';
import { segInt } from '../../core/geo.js';
import { sweep, cap, frame } from './rail-path.js';
import { C } from './rail-track.js';

/** Places where a street on the ground crosses this ground track: [{ s, a, b, r0, r1, e, y, hx, hz, sin, cot }]. a..b = arc range of the paved deck, r0..r1 = roadway.
 *  A crossing near the end of the piece is found on the first span of the neighbour too, so both pieces draw their share of the deck. */
/** Gaps [[from, to], ...] that the crossings leave in the wall at lateral distance d (left positive). */
export function fenceGaps(X, d) {
  return X.flatMap((x) => [x, ...(x.more || [])]).map((x) => {
    const c = x.s + d * x.cot,
      h = (x.e.w / 2 + Math.max(x.e.swL || 0, x.e.swR || 0) + 0.35) / x.sin;
    return [c - h, c + h];
  });
}
export function crossings(P, env) {
  const X = [];
  if (P.pc.kind === 'tram' || P.pc.kind === 'monorail' || P.pc.st !== 'G') return X;
  const V = P.v.slice(),
    pc = P.pc,
    far = (q, r, e) => ({ x: q[0], y: q[1], z: q[2], s: r.s + e * Math.hypot(q[0] - r.x, q[2] - r.z) });
  if (pc.pre && !pc.e0 && pc.nb?.[0] === 'G') V.unshift(far(pc.p[0], V[0], -1));
  if (pc.post && !pc.e1 && pc.nb?.[1] === 'G') V.push(far(pc.p[pc.p.length - 1], V[V.length - 1], 1));
  const o = P.off(P.len / 2),
    reach = Math.max(o[0], -o[o.length - 1]) + 2.0;
  for (let i = 1; i < V.length; i++) {
    const a = V[i - 1],
      b = V[i];
    env.edges.query(
      Math.min(a.x, b.x) - 1,
      Math.min(a.z, b.z) - 1,
      Math.max(a.x, b.x) + 1,
      Math.max(a.z, b.z) + 1,
      ({ e, p, q }) => {
        if (e.st !== 'G' || e.lvl > 0) return;
        const r = segInt([a.x, a.z], [b.x, b.z], [p[0], p[2]], [q[0], q[2]]);
        if (!r) return;
        const s = a.s + (b.s - a.s) * r.t,
          y = p[1] + (q[1] - p[1]) * r.u,
          ry = a.y + (b.y - a.y) * r.t;
        if (Math.abs(y - ry) > 1.6) return;
        const lr = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1,
          lt = Math.hypot(b.x - a.x, b.z - a.z) || 1,
          hx = (q[0] - p[0]) / lr,
          hz = (q[2] - p[2]) / lr,
          sin = Math.abs(((b.x - a.x) * hz - (b.z - a.z) * hx) / lt),
          cos = Math.sqrt(Math.max(0, 1 - sin * sin)),
          tx = (b.x - a.x) / lt,
          tz = (b.z - a.z) / lt,
          along = tx * hx + tz * hz,
          across = hx * tz - hz * tx;
        if (sin < 0.35 || X.some((v) => v.e.id === e.id && Math.abs(v.s - s) < 3)) return;
        const skew = (reach * cos) / sin,
          w0 = e.w / 2 / sin + skew,
          w1 = (e.w / 2 + Math.max(e.swL || 0, e.swR || 0)) / sin + skew + 0.3;
        X.push({ s, a: s - w1, b: s + w1, r0: s - w0, r1: s + w0, e, y, hx, hz, sin, cot: along / across });
      },
    );
  }
  X.sort((p, q) => p.s - q.s);
  const out = [];
  for (const x of X) {
    const l = out[out.length - 1];
    if (x.b < P.s0 + 0.1 || x.a > P.s1 - 0.1) continue;
    if (l && x.a < l.b + 2) {
      l.b = Math.max(l.b, x.b);
      l.r1 = Math.max(l.r1, x.r1);
      (l.more ||= []).push(x);
    } else out.push(x);
  }
  return out;
}
/** Paved deck with flush rails between the tracks, in place of ballast and sleepers. */
export function crossingDeck(mb, P, x, a, b, lat, env, lod) {
  const g = P.k.g / 2,
    o = lat.o.map((f) => (typeof f === 'function' ? f(P.at(x.s, false)) : f)),
    hi = o[0] + 1.75,
    lo = o[o.length - 1] - 1.75,
    parts = [[a, b]]; // the sidewalks come down to the level of the road here (roads.js, e.lc)
  for (const [s0, s1] of parts) {
    if (s1 - s0 < 0.05) continue;
    const R = P.run(s0, s1, 2.5),
      Y = (d) => (r) => {
        const q = env.roadAt(r.x + r.nx * d, r.z + r.nz * d, P.pc.p[0][1] + 3);
        return Math.max(0, q === null ? 0 : q - r.y) + 0.045;
      };
    const D = [lo];
    for (const c of o.slice().reverse())
      D.push(c - g - 0.04, c - g + 0.04, c - g + 0.1, c + g - 0.1, c + g - 0.04, c + g + 0.04);
    D.push(hi);
    const F = D.map((d) => Y(d));
    for (let i = 1; i < D.length; i++) {
      const k = (i - 1) % 6,
        steel = i > 1 && (k === 1 || k === 5),
        slot = i > 1 && (k === 2 || k === 4),
        on = (i > 1 && i < D.length - 1) || i === 1 || i === D.length - 1;
      if (!on) continue;
      const lift = steel ? 0.02 : slot ? 0.018 : 0;
      mb.use(steel ? C.steel : slot ? 0x6f7a8c : i % 6 === 4 ? 0xc6b9a4 : 0xaeb2b8, steel || slot ? M.PLAIN : M.PAVING);
      if (lod && (steel || slot)) continue;
      sweep(mb, R, [
        [D[i - 1], (r) => F[i - 1](r) + lift],
        [D[i], (r) => F[i](r) + lift],
      ]);
    }
    mb.use(0xb9bcc0, M.CONCRETE);
    sweep(mb, R, [
      [lo, -0.62],
      [lo, F[0]],
    ]);
    sweep(mb, R, [
      [hi, F[F.length - 1]],
      [hi, -0.62],
    ]);
    const c0 = [
      [lo, -0.62],
      [lo, F[0]],
      [hi, F[F.length - 1]],
      [hi, -0.62],
    ];
    if (s0 === a) cap(mb, R, 0, c0);
    if (s1 === b) cap(mb, R, 1, c0);
  }
}
/** Is the sidewalk of the road e level with the roadway beside the point (x, z)? True within the ranges e.lc round the tracks. */
function lowered(e, x, z) {
  const R = (Array.isArray(e.lc) ? e.lc : []).filter(Array.isArray);
  if (!R.length) return false;
  let s = 0,
    best = 1e9,
    at = 0;
  for (let i = 1; i < e.p.length; i++) {
    const p = e.p[i - 1],
      q = e.p[i],
      dx = q[0] - p[0],
      dz = q[2] - p[2],
      l = Math.hypot(dx, dz) || 1e-9,
      k = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[2]) * dz) / (l * l))),
      d = Math.hypot(x - p[0] - dx * k, z - p[2] - dz * k);
    if (d < best) {
      best = d;
      at = s + l * k;
    }
    s += l;
  }
  return R.some((r) => at > Math.min(r[0], r[1]) - 0.3 && at < Math.max(r[0], r[1]) + 0.3);
}
/** Warning posts, lamps and barrier machines. The arms and the burning lamps are moved by systems/railways.js through out.extra('railx'). */
export function crossingGear(mb, out, P, x0, lat, env, line) {
  for (const x of [x0, ...(x0.more || [])]) {
    if (x.s < P.s0 || x.s >= P.s1) continue;
    const o = lat.o.map((f) => (typeof f === 'function' ? f(P.at(x.s, false)) : f)),
      q = P.at(x.s),
      dist = (Math.max(o[0], -o[o.length - 1]) + 3.1) / x.sin,
      w = x.e.w / 2,
      two = x.e.w > 6.2,
      arms = [],
      lamps = [];
    for (const d of [1, -1]) {
      const hx = x.hx * d,
        hz = x.hz * d,
        sw = (d > 0 ? x.e.swL : x.e.swR) || 0,
        swR = (d > 0 ? x.e.swR : x.e.swL) || 0; // (hx,hz) = driving direction towards the track
      for (const sd of two ? [1, -1] : [1]) {
        const off = sd * (w + 0.45),
          px = q.x - hx * dist + hz * off,
          pz = q.z - hz * dist - hx * off,
          gy = env.roadAt(px, pz, q.y + 3) ?? x.y,
          y = gy + ((sd > 0 ? sw : swR) > 0 && !lowered(x.e, px, pz) ? 0.15 : 0),
          yaw = Math.atan2(-hx, -hz);
        mb.push().translate(px, y, pz).rotateY(yaw);
        for (let i = 0; i < 12; i++) {
          mb.use(i % 2 ? 0x3f4658 : 0xf6c431, M.PLAIN).cyl(
            0,
            i * 0.36 - (i ? 0 : 0.4),
            0,
            0.075,
            0.36 + (i ? 0 : 0.4),
            8,
            { cap: i === 11 },
          );
        }
        for (const t of [0.62, -0.62]) {
          mb.push()
            .translate(0, 3.72, 0.1 + (t > 0 ? 0.03 : 0))
            .rotateZ(t);
          for (let i = 0; i < 5; i++) {
            mb.use(i % 2 ? 0x3f4658 : 0xf6c431, M.PLAIN);
            const a = -0.7 + i * 0.28;
            mb.quad([a, -0.09, 0.02], [a + 0.28, -0.09, 0.02], [a + 0.28, 0.09, 0.02], [a, 0.09, 0.02]);
            mb.quad([a + 0.28, -0.09, -0.005], [a, -0.09, -0.005], [a, 0.09, -0.005], [a + 0.28, 0.09, -0.005]);
          }
          mb.pop();
        }
        mb.use(0x46506a, M.PLAIN).box(-0.55, 2.72, -0.05, 0.55, 2.82, 0.05, 'xXyYzZ');
        for (const lx of [-0.36, 0.36]) {
          mb.push()
            .translate(lx, 2.77, 0.06)
            .rotateX(Math.PI / 2);
          mb.use(0x3f4658, M.PLAIN).cyl(0, 0, 0, 0.2, 0.05, 14);
          mb.use(0xb4544c, M.PLAIN).cyl(0, 0.05, 0, 0.115, 0.03, 12);
          mb.pop();
          lamps.push([
            px + Math.cos(yaw) * lx - hx * 0.17,
            y + 2.77,
            pz - Math.sin(yaw) * lx - hz * 0.17,
            yaw,
            lx > 0 ? 1 : 0,
          ]);
        }
        mb.use(0x46506a, M.PLAIN).box(-0.4, 2.1, 0.08, 0.4, 2.42, 0.2, 'xXyYZz');
        mb.use(0xf2f2ee, M.PLAIN).box(-0.3, 1.45, 0.08, 0.3, 1.95, 0.11, 'xXyYZz');
        mb.use(0xd8483e, M.PLAIN);
        mb.quad([-0.22, 1.53, 0.132], [0.22, 1.53, 0.132], [0.22, 1.63, 0.132], [-0.22, 1.63, 0.132]);
        mb.use(0xf6c431, M.PLAIN).box(-0.24, -0.3, 0.42, 0.24, 1.0, 0.86);
        mb.use(0x3f4658, M.PLAIN).box(-0.26, 0.45, 0.4, 0.26, 0.6, 0.88, 'xXYyzZ');
        mb.pop();
        const len = two ? w - 0.15 : x.e.w + 0.1,
          ax = px - hx * 0.64,
          az = pz - hz * 0.64;
        arms.push([ax, y + 0.92, az, yaw, +(len + 0.45).toFixed(2), sd]);
      }
    }
    out.extra('railx', {
      id: `${line}:${x.e.id}`,
      line,
      s: P.pc.i0,
      x: q.x,
      y: q.y,
      z: q.z,
      r: dist + 4,
      edge: x.e.id,
      hx: x.hx,
      hz: x.hz,
      arms,
      lamps,
    });
  }
}
/** Tram rails flush in the street: a paved band per track a few centimetres proud of the asphalt. */
export function tramTrack(gr, mb, P, a, b, lat, env, lod) {
  const R = P.run(a, b, lod === 0 ? 5 : 12.5),
    g = P.k.g / 2,
    F = new Map(),
    Y = (d, up) => (r) => {
      let v = F.get(r);
      if (v === undefined) {
        v = -Infinity;
        for (const o of lat.o) {
          const f = typeof o === 'function' ? o(r) : o,
            q = env.roadAt(r.x + r.nx * f, r.z + r.nz * f, r.y + 2.5);
          if (q !== null) v = Math.max(v, q - r.y);
        }
        if (v === -Infinity) v = 0;
        F.set(r, v);
      }
      /* also down to a street that lies lower, like StreetLift in systems/trains.street.js */ return v + up;
    };
  for (const c of lat.o) {
    const at = (t) => (typeof c === 'function' ? (r) => c(r) + t : c + t),
      h = 1.15;
    gr.use(0xcfc9c0, M.PAVING);
    if (lod) {
      sweep(gr, R, [
        [at(-h), Y(0, -0.4)],
        [at(-h), Y(0, 0.06)],
        [at(h), Y(0, 0.06)],
        [at(h), Y(0, -0.4)],
      ]);
      if (lod === 1) {
        gr.use(C.steel, M.PLAIN);
      }
      continue;
    }
    sweep(gr, R, [
      [at(-h), Y(0, -0.4)],
      [at(-h), Y(0, 0.05)],
      [at(h), Y(0, 0.05)],
      [at(h), Y(0, -0.4)],
    ]);
    for (const s of [1, -1]) {
      gr.use(C.steel, M.PLAIN);
      const q = s > 0 ? [g - 0.04, g + 0.04] : [-g - 0.04, -g + 0.04];
      sweep(gr, R, [
        [at(q[0]), Y(0, 0.07)],
        [at(q[1]), Y(0, 0.07)],
      ]);
      gr.use(0x77818f, M.PLAIN);
      const z = s > 0 ? [g - 0.095, g - 0.04] : [-g + 0.04, -g + 0.095];
      sweep(gr, R, [
        [at(z[0]), Y(0, 0.07)],
        [at(z[1]), Y(0, 0.07)],
      ]);
    }
  }
}
/** Poles between the two tram tracks with arms and a simple contact wire. */
export function tramWire(mb, P, lod, style, env, wire) {
  if (lod === 2) return;
  const L = P.len,
    n = Math.max(1, Math.round(L / 34)),
    mid = P.tracks > 1;
  for (let i = 0; i < n; i++) {
    let s = ((i + 0.5) * L) / n,
      q = null;
    for (const t of [0, 4, -4, 8, -8, 12, -12]) {
      const p = P.at(Math.max(1, Math.min(L - 1, s + t)));
      if (!env.junction(p.x, p.z, 1)) {
        q = p;
        break;
      }
    }
    if (!q || !P.has(q.s)) continue;
    frame(mb, q, mid ? 0 : 2.6);
    mb.use(0x5f8f84, M.PLAIN);
    mb.cyl(0, -0.4, 0, 0.09, 6.9, 8, { r1: 0.06 });
    if (lod === 0) {
      mb.cyl(0, -0.35, 0, 0.16, 0.95, 8, { r1: 0.14 });
      const o = P.off(q.s);
      for (const d of o) {
        const x = mid ? d : d - 2.6,
          g = Math.sign(x);
        mb.beam([0, 5.75, 0], [x + g * 0.35, 5.6, 0], 0.06, 0.06);
        mb.beam([0, 6.35, 0], [x * 0.7, 5.68, 0], 0.035, 0.035, false);
        mb.box(x - 0.02, 5.12, -0.02, x + 0.02, 5.6, 0.02, 'xXzZ');
      }
      if (mid) {
        mb.use(0xfff4d8, M.EMISSIVE, 30).sphere(0, 6.62, 0, 0.17, 8, 6);
      }
    }
    mb.pop();
  }
  if (lod === 0) {
    mb.use(C.wire, M.PLAIN);
    for (let i = 0; i < P.tracks; i++) {
      let p = null;
      const m = Math.max(2, Math.round(L / 12));
      for (let k = 0; k <= m; k++) {
        const s = (L * k) / m,
          c = P.pt(s, P.offI(i, s), 5.1);
        if (p && P.has(Math.min(s, L - 0.01))) wire(mb, p, c, 0.022);
        p = c;
      }
    }
  }
}
/** Measures of a tunnel mouth: inner half widths, springing, crown, top of the shell, depth of the modelled part. Shared with the terrain cut-outs of rail-near.js. */
export const BORE = { wall: 1.6, depth: 26, spring: 3.2, crown: (kind) => (kind === 'hsr' ? 7.6 : 6.9), roof: 0.9 };
/** Tunnel mouth at an end of a piece whose neighbour runs underground: head wall, shell with a planted roof, lined tube. end = 1: the tunnel starts behind the last point. */
export function portal(mb, P, end, lat, kind, env, lod) {
  const s = end ? P.s1 : P.s0,
    dir = end ? 1 : -1,
    q = P.at(end ? s - 0.01 : s + 0.01),
    fn = (g) => (typeof g === 'function' ? g(q) : g),
    wl = fn(lat.wl) + 0.1,
    wr = fn(lat.wr) + 0.1,
    { spring, depth: D, wall: W } = BORE,
    top = BORE.crown(kind),
    Hr = top + BORE.roof,
    w = (wl + wr) / 2,
    c = (wl - wr) / 2,
    n = lod === 0 ? 14 : 6;
  const hill = (d, t) => env.h(q.x + q.nx * d + q.hx * dir * t, q.z + q.nz * d + q.hz * dir * t) - q.y,
    H = Math.max(top + 1.6, Math.min(top + 5, Math.max(...[0, 5, 10].map((t) => hill(c, t))) + 0.8)),
    g0 = -0.62,
    L = c + w + W,
    Rr = c - w - W,
    stone = kind === 'hsr' ? 0xdfe4e6 : 0xd6cfc0,
    mat = kind === 'hsr' ? M.CONCRETE : M.STONE;
  frame(mb, q);
  const F = (x, y, z) => [x, y, dir * z],
    quad = (a, b, d, e) => (dir > 0 ? mb.quad(e, d, b, a) : mb.quad(a, b, d, e)),
    out = (a, b, d, e) => (dir > 0 ? mb.quad(a, b, d, e) : mb.quad(e, d, b, a)),
    arc = (i) => {
      const t = (i / n) * Math.PI;
      return [c + w * Math.cos(t), spring + (top - spring) * Math.sin(t)];
    };
  mb.use(stone, mat);
  quad(F(c + w, g0 - 1.5, 0), F(L, g0 - 1.5, 0), F(L, H, 0), F(c + w, H, 0));
  quad(F(Rr, g0 - 1.5, 0), F(c - w, g0 - 1.5, 0), F(c - w, H, 0), F(Rr, H, 0)); // head wall, faces the open line
  for (let i = 0; i < n; i++) {
    const a = arc(i),
      b = arc(i + 1);
    quad(F(b[0], b[1], 0), F(a[0], a[1], 0), F(a[0], H, 0), F(b[0], H, 0));
  }
  if (lod === 0) {
    mb.use(kind === 'hsr' ? 0xf2f4f4 : 0xeee6d6, mat);
    const a2 = (i) => {
        const t = (i / n) * Math.PI;
        return [c + (w + 0.55) * Math.cos(t), spring + (top + 0.55 - spring) * Math.sin(t)];
      },
      k = -0.045;
    for (let i = 0; i < n; i++) {
      const a = arc(i),
        b = arc(i + 1),
        d = a2(i),
        e = a2(i + 1);
      quad(F(b[0], b[1], k), F(a[0], a[1], k), F(d[0], d[1], k), F(e[0], e[1], k));
    }
  } // ring of voussoirs
  const zz = (a, b) => [dir * a, dir * b].sort((x, y) => x - y);
  mb.use(stone, mat);
  {
    const [a, b] = zz(0, 0.5);
    mb.box(Rr, Hr, a, L, H, b, dir > 0 ? 'xXZ' : 'xXz');
  }
  mb.use(kind === 'hsr' ? 0xeef1f2 : 0xe6dfd0, mat);
  {
    const [a, b] = zz(-0.35, 0.8);
    mb.box(Rr - 0.25, H, a, L + 0.25, H + 0.6, b, 'xXyYzZ');
  }
  mb.use(0xcbd3da, M.CONCRETE);
  for (const [x, o] of [
    [L, 1],
    [Rr, -1],
  ]) {
    const p = [F(x, g0 - 1.5, 0), F(x, g0 - 1.5, D), F(x, Hr, D), F(x, Hr, 0)];
    o > 0 === dir > 0 ? mb.quad(p[1], p[0], p[3], p[2]) : mb.quad(...p);
  }
  if (hill(c, D) < Hr) out(F(Rr, g0 - 1.5, D), F(L, g0 - 1.5, D), F(L, Hr, D), F(Rr, Hr, D));
  mb.use(0xa6d27c, M.GRASS);
  {
    const [a, b] = zz(0.5, D);
    mb.box(Rr, Hr - 0.1, a, L, Hr, b, 'Y');
  }
  mb.use(0x8d97ab, M.CONCRETE);
  const inner = (a, b) => {
    const p = [F(a[0], a[1], 0), F(a[0], a[1], D), F(b[0], b[1], D), F(b[0], b[1], 0)];
    dir > 0 ? mb.quad(...p) : mb.quad(p[3], p[2], p[1], p[0]);
  };
  inner([c + w, g0], [c + w, spring]);
  for (let i = 0; i < n; i++) inner(arc(i), arc(i + 1));
  inner([c - w, spring], [c - w, g0]);
  mb.use(C.gravel, M.GRAVEL);
  {
    const [a, b] = zz(0, D);
    mb.box(c - w, g0 - 0.1, a, c + w, g0, b, 'Y');
  }
  if (lod === 0) {
    mb.use(C.steel, M.PLAIN);
    const [a, b] = zz(0, D);
    for (const o of lat.o)
      for (const g of [P.k.g / 2, -P.k.g / 2]) {
        const x = fn(o) + g;
        mb.box(x - 0.045, g0, a, x + 0.045, 0, b, 'xXY');
      }
    mb.use(0xfff0c8, M.EMISSIVE, 120);
    for (let z = 6; z < D; z += 8) {
      const [u, v] = zz(z, z + 1.4);
      mb.box(c - w + 0.06, 2.9, u, c - w + 0.22, 3.05, v, 'XyzZ');
      mb.box(c + w - 0.22, 2.9, u, c + w - 0.06, 3.05, v, 'xyzZ');
    }
  }
  mb.use(0x2f3850, M.PLAIN);
  const pl = [
    [c + w, g0],
    [c - w, g0],
    [c - w, spring],
  ];
  for (let i = n - 1; i > 0; i--) pl.push(arc(i));
  pl.push([c + w, spring]);
  for (let i = 1; i < pl.length - 1; i++) {
    const t = [pl[0], pl[i], pl[i + 1]].map((p) => F(p[0], p[1], D));
    dir > 0 ? mb.tri(...t) : mb.tri(t[2], t[1], t[0]);
  }
  mb.pop();
}
