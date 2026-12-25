// The airfield of the airport island: runways, taxiways, aprons and yards in one plane (core/airport.js), paint, lights, masts, fences, parked aircraft and the buildings outside of the terminal pad.
// Works in the frame of the island (x = u, z = v) with y = 0 on the pavement. Paint lies 28 mm above it (100 and 300 mm on lod 1 and 2), nothing is stacked.
import * as A from '../../core/airport.js';
import { M } from '../../core/matids.js';
import { triangulate } from '../../core/geo.js';
import { bridge } from '../../core/airport.font.js';
import { beam, sheet, parkedCars } from '../../core/buildkit.js';
import { Rng } from '../../core/rng.js';
import { io } from './buildings.js';
import { halo, disc, GLOW } from './night.kit.js';
import { buildSite, wallText } from './airfield.sites.js';
import { itemsOf, DOORS } from './airfield.plan.js';
const { TOP, GRASS, PAD, TYPES, wv, uv, yawOf } = A,
  G = GRASS - TOP,
  C0 = wv(0, 0),
  MARK = [0.028, 0.1, 0.3];
const SURF = {
  runway: [0x8d95a3, M.ASPHALT],
  taxi: [0xa7adb5, M.ASPHALT],
  shoulder: [0xb4bbb4, M.ASPHALT],
  apron: [0xd0d5d9, M.CONCRETE],
  yard: [0xb5bbc3, M.ASPHALT],
  road: [0xaeb4bb, M.ASPHALT],
  gravel: [0xcdc8b6, M.GRAVEL],
};
const onPad = (a, b) => {
  const e = 0.02,
    s = (k, w) => Math.abs(a[k] - w) < e && Math.abs(b[k] - w) < e,
    i = (k, x, y) => Math.min(a[k], b[k]) > x - e && Math.max(a[k], b[k]) < y + e;
  return (
    ((s(0, PAD.u0) || s(0, PAD.u1)) && i(1, PAD.v0, PAD.v1)) || ((s(1, PAD.v0) || s(1, PAD.v1)) && i(0, PAD.u0, PAD.u1))
  );
};

/** Walk polygons are made of typed arrays: ground for the walker, but no way for the crowd (pedestrians-nav.js takes plain arrays only). */
function surfaces(t, lod, out, mb) {
  const clip = [
      [t.x0, t.z0],
      [t.x1, t.z0],
      [t.x1, t.z1],
      [t.x0, t.z1],
    ].map((p) => uv(p[0], p[1])),
    S = A.surfaces(clip);
  if (!S.list.length) return;
  for (const s of S.list) {
    const p = s.holes.length ? bridge(s.poly, s.holes) : s.poly,
      [hex, mat] = SURF[s.kind] || SURF.yard;
    mb.use(hex, mat).poly(p, lod === 2 && s.kind === 'shoulder' ? -0.1 : 0);
    if (lod === 0)
      for (const T of triangulate(p))
        out.walk(
          T.map((i) => {
            const w = wv(p[i][0], p[i][1]);
            return Float64Array.of(w[0], TOP, w[1]);
          }),
        );
  }
  // grass bank around everything paved, down below the terrain
  if (lod === 2) return bank(S.rim, mb, 2.4, G - 0.25);
  bank(S.rim, mb, 1.7, G - 0.2);
}
function bank(rim, mb, w, y) {
  mb.use(0x9fcb74, M.GRASS);
  for (const r of rim)
    for (const [p, src] of [[r.poly, r.src], ...r.holes.map((h, i) => [h, r.holeSrc?.[i]])]) {
      const n = p.length,
        on = p.map((a, i) => src?.[i] !== -1 && !onPad(a, p[(i + 1) % n])),
        N = p.map((a, i) => {
          const b = p[(i + 1) % n],
            l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
        });
      let ar = 0;
      for (let i = 0; i < n; i++) {
        const a = p[i],
          b = p[(i + 1) % n];
        ar += a[0] * b[1] - b[0] * a[1];
      }
      const hole = p !== r.poly,
        sg = (ar > 0 ? 1 : -1) * (hole ? -1 : 1),
        off = (i, e) => {
          const j = e ? (i + 1) % n : (i + n - 1) % n,
            a = N[i],
            c = on[j] ? N[j] : a,
            x = a[0] + c[0],
            z = a[1] + c[1],
            k = (2 * w) / Math.max(1, x * x + z * z),
            q = p[e ? (i + 1) % n : i];
          return [q[0] + x * k * sg, y, q[1] + z * k * sg];
        };
      for (let i = 0; i < n; i++) {
        if (!on[i]) continue;
        const a = p[i],
          b = p[(i + 1) % n],
          c = off(i, 0),
          d = off(i, 1),
          q = [[a[0], 0, a[1]], [b[0], 0, b[1]], d, c];
        mb.quad(...(sg > 0 ? [q[1], q[0], q[3], q[2]] : q));
      }
    }
}
const ramp = (mb, r) => {
  const [a, b, c, d] = r.poly,
    y = G + r.y,
    P = (p, k) => [p[0], k, p[1]];
  mb.use(...SURF.road).quad(P(a, 0), P(d, y), P(c, y), P(b, 0));
  mb.use(0x9fcb74, M.GRASS);
  const side = (p, q, s) => {
    const dx = q[0] - p[0],
      dz = q[1] - p[1],
      l = Math.hypot(dx, dz) || 1,
      n = [(dz / l) * s, (-dx / l) * s],
      e = [
        [p[0], 0, p[1]],
        [q[0], y, q[1]],
        [q[0] + n[0] * 0.5, G - 0.2, q[1] + n[1] * 0.5],
        [p[0] + n[0] * 1.6, G - 0.2, p[1] + n[1] * 1.6],
      ];
    mb.quad(...(s > 0 ? e.slice().reverse() : e));
  };
  side(a, d, orient(r.poly));
  side(b, c, -orient(r.poly));
};
const orient = (p) => {
  const [a, b, , d] = p,
    c = (d[0] - a[0]) * (b[1] - a[1]) - (d[1] - a[1]) * (b[0] - a[0]);
  return c > 0 ? 1 : -1;
};

function paint(I, lod, mb) {
  const y = MARK[lod],
    f = [1, 1.7, 3][lod];
  for (const b of I.bands) {
    if (lod < b.min || lod > b.max) continue;
    const w = (b.w < 0.5 ? b.w * f : b.w) / 2,
      n = b.p.length,
      P = [];
    for (let i = 0; i < n; i++)
      P.push(
        [b.p[i][0] - b.n[i][0] * w, y, b.p[i][1] - b.n[i][1] * w],
        [b.p[i][0] + b.n[i][0] * w, y, b.p[i][1] + b.n[i][1] * w],
      );
    mb.use(b.hex, M.PLAIN);
    for (let i = 0; i + 1 < n; i++) mb.quad(P[i * 2 + 1], P[i * 2 + 3], P[i * 2 + 2], P[i * 2]);
  }
  for (const q of I.polys) if (lod >= q.min && lod <= q.max) mb.use(q.hex, M.PLAIN).poly(q.p, y);
}
function lights(I, lod, mb, gl) {
  const g = [1, 1.6, 2.6][lod];
  for (const l of I.lights) {
    if (lod > l.max) continue;
    if (lod === 0 && l.fx) {
      const base = l.fx === 1 ? G : 0;
      if (l.fx === 1)
        mb.use(0xf2a33c, M.PLAIN).box(l.u - 0.07, base, l.v - 0.07, l.u + 0.07, l.y - 0.18, l.v + 0.07, 'xXzZ');
      mb.use(l.hex, M.EMISSIVE, 60).box(
        l.u - 0.12,
        l.fx === 1 ? l.y - 0.18 : 0,
        l.v - 0.12,
        l.u + 0.12,
        l.y + 0.02,
        l.v + 0.12,
        'xXYzZ',
      );
    }
    halo(gl, l.u, l.y + 0.06, l.v, Math.min(12, l.r * g), l.hex, l.k, lod ? GLOW.HALO_FAR : GLOW.HALO);
  }
}
const RING = Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]),
  FAN = Array.from({ length: 14 }, (_, i) => [0, i + 1, i + 2]);
const STEEL = 0xb9c4cc,
  W = 0xf4f5f2,
  ORANGE = 0xf08a3c,
  RED = 0xe5522f;
const post = (mb, u, v, y0, y1, r = 0.07) => mb.box(u - r, y0, v - r, u + r, y1, v + r, 'xXzZ');
const THING = {
  row(mb, o, lod) {
    const { u, v, y } = o;
    if (lod === 2 || o.pave) {
      if (!lod) {
        mb.use(STEEL, M.PLAIN).box(u - 0.12, 0, v - 2.7, u + 0.12, 0.08, v + 2.7, 'xXYzZ');
      }
      return;
    }
    const g = u < -A.HW + 6 ? 0.12 : G - 0.1,
      bar = (v0, v1) => {
        mb.use(ORANGE, M.PLAIN).box(u - 0.09, y, v0, u + 0.09, y + 0.14, v1);
        if (lod) return;
        for (let q = v0 + 0.4; q <= v1; q += Math.max(1.2, (v1 - v0 - 0.8) / 4)) post(mb, u, q, g, y, 0.05);
        mb.use(0xfff6de, M.EMISSIVE, 70);
        const n = Math.round((v1 - v0) / 1.2);
        for (let i = 0; i < n; i++)
          mb.cbox(u - 0.02, y + 0.14, v0 + 0.3 + (i * (v1 - v0 - 0.6)) / Math.max(1, n - 1), 0.26, 0.24, 0.26, 'xXYzZ');
      };
    bar(v - 2.8, v + 2.8);
    if (o.wide) {
      bar(v - 16, v - 3.4);
      bar(v + 3.4, v + 16);
    }
    if (o.red && u > -A.HW + 6) {
      bar(v - 13.4, v - 9.6);
      bar(v + 9.6, v + 13.4);
    }
  },
  pier(mb, o, lod) {
    const { u, v } = o;
    mb.use(0xd8dcda, M.CONCRETE).box(u - 15, -0.55, v - 1.7, u + 15, 0.1, v + 1.7, o.last ? 'xyYzZ' : 'yYzZ');
    mb.use(0xc3c9cb, M.CONCRETE);
    for (const s of [-1, 1]) mb.cyl(u, -16, v + s * 1.1, 0.42, 15.45, lod ? 5 : 10, { cap: false });
    if (lod) return;
    mb.use(0xbfc7cc, M.CONCRETE).box(u - 0.6, -1.3, v - 2, u + 0.6, -0.56, v + 2, 'xXyzZ');
    mb.use(ORANGE, M.PLAIN);
    for (const s of [-1, 1]) {
      for (let q = -14; q < 15; q += 4) post(mb, u + q, v + s * 1.55, 0.1, 1.1, 0.04);
      mb.box(u - 15, 1.1, v + s * 1.55 - 0.04, u + 15, 1.18, v + s * 1.55 + 0.04, 'yYzZ');
    }
  },
  papi(mb, { u, v }, lod) {
    if (lod === 2) return;
    mb.use(ORANGE, M.PLAIN).box(u - 0.7, G + 0.45, v - 0.9, u + 0.8, G + 1.05, v + 0.9);
    if (lod) return;
    mb.use(STEEL);
    for (const a of [-0.5, 0.6]) for (const b of [-0.7, 0.7]) post(mb, u + a, v + b, G - 0.1, G + 0.45, 0.05);
    mb.use(0xdff2ff, M.EMISSIVE, 40).box(u - 0.73, G + 0.55, v - 0.7, u - 0.71, G + 0.95, v + 0.7, 'x');
  },
  sock(mb, { u, v }, lod) {
    if (lod === 2) return;
    mb.use(W, M.PLAIN).cyl(u, G - 0.1, v, 0.09, 7.2, 6);
    mb.push()
      .translate(u, G + 6.9, v)
      .rotateY(0.35)
      .rotateZ(-1.75);
    for (let i = 0; i < 5; i++) {
      const r0 = 0.62 - i * 0.08;
      mb.use(i % 2 ? W : ORANGE, M.PLAIN).cyl(0, 0.25 + i * 0.85, 0, r0, 0.85, lod ? 6 : 10, {
        r1: r0 - 0.08,
        cap: i === 4,
      });
    }
    mb.pop();
    if (!lod) mb.use(0xf2c33c, M.PLAIN).cyl(u, G - 0.1, v, 2.2, 0.16, 20);
  },
  glide(mb, { u, v }, lod) {
    if (lod === 2) return;
    for (let i = 0; i < 5; i++) {
      mb.use(i % 2 ? W : RED, M.PLAIN);
      for (const s of [-0.5, 0.5])
        mb.box(u + s - 0.09, i * 3 + (i ? 0 : G - 0.1), v - 0.09, u + s + 0.09, i * 3 + 3, v + 0.09, 'xXzZ');
      if (!lod) beam(mb, [u - 0.41, i * 3 + 0.2, v], [u + 0.41, i * 3 + 2.8, v], 0.08, 0.08, false);
    }
    mb.use(W, M.PLAIN);
    for (const y of [5, 9.5, 14]) mb.box(u - 0.8, y, v - 0.5, u - 0.6, y + 0.8, v + 0.5);
    mb.use(W, M.PLASTER).box(u + 3, G - 0.1, v - 1.6, u + 7, 2.6, v + 1.6);
    mb.use(RED, M.PLAIN).box(u + 2.9, 2.6, v - 1.7, u + 7.1, 2.8, v + 1.7);
  },
  localizer(mb, { u, v }, lod) {
    if (lod === 2) return;
    mb.use(RED, M.PLAIN);
    for (let i = 0; i < 14; i++) {
      const q = v - 19.5 + i * 3;
      post(mb, u, q, G - 0.1, 2.4, 0.07);
      mb.use(i % 2 ? W : RED).box(u - 1.4, 2.4, q - 0.06, u + 1.1, 2.54, q + 0.06);
      if (!lod) for (let k = 0; k < 4; k++) mb.box(u - 1.2 + k * 0.7, 2.54, q - 0.5, u - 1.12 + k * 0.7, 2.62, q + 0.5);
    }
    mb.use(W, M.PLASTER).box(u + 8, G - 0.1, v + 24, u + 12, 2.7, v + 27);
    mb.use(RED, M.PLAIN).box(u + 7.9, 2.7, v + 23.9, u + 12.1, 2.9, v + 27.1);
  },
  sign(mb, o, lod) {
    if (lod === 2) return;
    const parts = [[o.red, 0xd8432f, W], ...(o.yellow ? [[o.yellow, 0xf7c531, 0x33415f]] : [])];
    mb.push().translate(o.u, G, o.v).rotateY(Math.atan2(o.d[0], o.d[1]));
    let x = -parts.reduce((s, p) => s + p[0].length * 0.62 + 0.7, 0) / 2;
    for (const [s, hex, ink] of parts) {
      const w = s.length * 0.62 + 0.7;
      mb.use(hex, M.EMISSIVE, 26).box(x, 0.35, -0.16, x + w, 1.45, 0.16);
      if (!lod) {
        wallText(mb, s, x + w / 2, 0.58, 0.19, 0.66, ink, { centre: true, t: 0.16 });
        mb.use(0x7f93a8, M.PLAIN);
        for (const q of [x + 0.3, x + w - 0.3]) post(mb, q, 0, -0.1, 0.35, 0.06);
      }
      x += w + 0.02;
    }
    mb.pop();
  },
  mast(mb, o, lod) {
    const { u, v, y, h } = o;
    mb.use(0xe3e8ec, M.PLAIN).cyl(u, y - 0.1, v, 0.42, h, lod === 2 ? 4 : lod ? 6 : 10, { r1: 0.2, cap: false });
    if (lod === 2) {
      mb.cbox(u, y + h - 1, v, 3, 1, 3);
      return;
    }
    mb.use(0x8b99a8).cyl(u, y + h - 0.5, v, 1.7, 0.24, lod ? 6 : 12, { capBottom: true });
    if (lod) return;
    mb.use(0xd8dde0, M.CONCRETE).cbox(u, y - 0.12, v, 1.7, 0.5, 1.7, 'xXYzZ');
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4,
        c = Math.cos(a),
        s = Math.sin(a);
      mb.push()
        .translate(u + c * 1.75, y + h + 0.05, v + s * 1.75)
        .rotateY(-a + Math.PI / 2)
        .rotateX(0.65);
      mb.use(0x7f93a8, M.PLAIN)
        .box(-0.42, -0.4, -0.2, 0.42, 0.4, 0.05, 'xXyYz')
        .use(0xfff6de, M.EMISSIVE, 45)
        .box(-0.38, -0.36, 0.05, 0.38, 0.36, 0.09, 'xXyYZ');
      mb.pop();
    }
  },
  fence(mb, o, lod) {
    const { a, b } = o,
      y = G - 0.1;
    if (lod === 2) return;
    mb.use(0xb4c0c8, M.MESH);
    sheet(mb, [a, b], y, y + 2.6);
    if (lod) return;
    mb.use(0xc6ced4, M.PLAIN);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.max(1, Math.round(l / 5));
    for (let i = 0; i < n; i++) {
      const u = a[0] + ((b[0] - a[0]) * (i + 0.001)) / n,
        v = a[1] + ((b[1] - a[1]) * (i + 0.001)) / n;
      post(mb, u, v, y, y + 3, 0.05);
    }
    beam(mb, [a[0], y + 2.66, a[1]], [b[0], y + 2.66, b[1]], 0.05, 0.05, false);
  },
  blast(mb, o, lod) {
    const { u, v, len } = o,
      z0 = v - len / 2 + 0.2,
      z1 = v + len / 2 - 0.2,
      Q = [
        [-2.6, G - 0.1],
        [-1.5, 0.9],
        [-0.5, 2.3],
        [0, 4.4],
      ];
    for (let i = 0; i < 3; i++) {
      const [a, y0] = Q[i],
        [b, y1] = Q[i + 1];
      mb.use(i % 2 ? W : 0xe9a08c, M.METAL_PANEL)
        .quad([u + a, y0, z0], [u + a, y0, z1], [u + b, y1, z1], [u + b, y1, z0])
        .quad([u + a + 0.12, y0, z1], [u + a + 0.12, y0, z0], [u + b + 0.12, y1, z0], [u + b + 0.12, y1, z1]);
    }
    if (lod) return;
    mb.use(0x8b99a8, M.PLAIN);
    for (let z = z0 + 0.3; z < z1; z += 4.8) {
      beam(mb, [u + 0.25, 4.3, z], [u + 2.4, G - 0.1, z], 0.14, 0.14, false);
      beam(mb, [u + 0.2, G + 0.2, z], [u + 0.2, 4.3, z], 0.12, 0.12, false);
    }
  },
  inverter(mb, { u, v }, lod) {
    if (lod === 2) return;
    mb.use(0xd8dcdc, M.CONCRETE)
      .cbox(u, 0, v, 4.2, 0.24, 8.4, 'xXYzZ')
      .use(0xeef1f0, M.METAL_PANEL)
      .cbox(u, 0.24, v, 2.7, 2.7, 6.6, 'xXYzZ');
    if (lod) return;
    mb.use(0x9fb3c4, M.PLAIN);
    for (const s of [-2.1, 0, 2.1]) mb.box(u + 1.35, 0.6, v + s - 0.8, u + 1.39, 2.5, v + s + 0.8, 'XYyzZ');
  },
  /** Two low slopes back to back: one plane would be seen edge-on, and vanish, from a whole zone north of the field. */
  panel(mb, { u, v }, lod) {
    const D = 2.35,
      a = 0.75,
      b = 1.25;
    mb.use(0x6f8fbe, M.SOLAR)
      .quad([u - 13, a, v + D], [u + 13, a, v + D], [u + 13, b, v + 0.06], [u - 13, b, v + 0.06])
      .quad([u + 13, a, v - D], [u - 13, a, v - D], [u - 13, b, v - 0.06], [u + 13, b, v - 0.06]);
    if (lod) return;
    mb.use(0x9fb0c6, M.PLAIN);
    const c = 0.1;
    mb.quad([u + 13, a - c, v + D], [u - 13, a - c, v + D], [u - 13, b - c, v + 0.06], [u + 13, b - c, v + 0.06]).quad(
      [u - 13, a - c, v - D],
      [u + 13, a - c, v - D],
      [u + 13, b - c, v - 0.06],
      [u - 13, b - c, v - 0.06],
    );
    for (const s of [-11, 0, 11])
      for (const z of [-1.7, 1.7]) mb.box(u + s - 0.06, 0, v + z - 0.06, u + s + 0.06, 0.7, v + z + 0.06, 'xXzZ');
  },
};
/** Aircraft on a stand that is not used by the timetable, and the equipment around every stand. */
function stand(out, { s, u, v }, lod) {
  const t = TYPES[s.type],
    d = s.d,
    L = [d[1], -d[0]],
    here = !s.fly && !s.off,
    put = (id, lx, lz, e = d, y = 0, seed = 1) => {
      const [x, z] = wv(u + d[0] * lz + L[0] * lx, v + d[1] * lz + L[1] * lx);
      out.inst(id, x, TOP + y, z, yawOf(e[0], e[1]), 1, seed);
    },
    k = Math.round(Math.abs(u * 7 + v * 3)) % 97,
    D = DOORS[s.type],
    N = t.nose,
    B = [-d[0], -d[1]],
    R = D?.R || 1.4;
  if (here) {
    put(s.prop, 0, 0, d, 0, k);
    put('gear_' + s.type, 0, 0);
  }
  if (lod > 1) return;
  if (s.mx) {
    if (here && D) put('gse_stairs', R + 3.1, N - D.z, [-L[0], -L[1]]);
    put('gse_gpu', -5, N + 2, L);
    return;
  }
  if (s.free) {
    if (here && k % 2) put('gse_gpu', -3, N + 1.6, d);
    return;
  }
  if (here) {
    const big = 'wb wl jb'.includes(s.type);
    put('gse_gpu', -4.6, N - 2.4, d);
    if (!s.gate && (s.type === 'nb') | (s.type === 'nl') && !s.gate)
      put('gse_stairs', R + 3.1, N - D.z, [-L[0], -L[1]]);
    if (!s.gate) put('airport_pushback', 0, N + 5.4, B, 0, k);
    if (big) {
      put('gse_cater', -(R + 4.7), N - 10, L);
      put('gse_loader', -(R + 6), N - 14.6, L);
      put('gse_uld', -(R + 13.5), N - 9, B, 0, k + 3);
      put('gse_uld', -(R + 16.5), N - 12, d, 0, k + 4);
      if (s.cargo) put('gse_uld', R + 12, N - 12, d, 0, k + 5);
    } else if (s.type !== 'tp') {
      put('gse_belt', -(R + 4.7), -7.4, L);
      put('gse_dolly', -(R + 9.8), -9, d, 0, k + 1);
      put('truck_tanker', -(R + 9), N - 4, d, 0, k);
    } else put('gse_dolly', -(R + 6), -7, d, 0, k + 1);
  } else if (!s.off) {
    put('gse_gpu', -6.4, N + 0.5, d, 0, k);
    if (k % 3) put(k % 2 ? 'gse_dolly' : 'gse_uld', -9.6, N - 3.4, B, 0, k);
    if (k % 4 < 2) put('gse_belt', -12.6, N - 2, d);
    else put('airport_tug', -12.6, N - 1, k % 2 ? d : B, 0, k);
  }
}
const SOLID = new Set([
  'hangar',
  'workshop',
  'satellite',
  'shed',
  'gaterm',
  'firestation',
  'gse',
  'block',
  'garage',
  'expo',
  'plant',
]);
function site(t, lod, out, mb, b) {
  if (b.land) {
    const p = A.siteBox(b, 5),
      hit = t.meta.edges?.some(
        (e) =>
          e.st !== 'T' &&
          e.lvl === 0 &&
          (e.st === 'G' || e.p[0][1] < TOP + b.h) &&
          e.p.some((q, i) => {
            if (!i) return false;
            const a = uv(e.p[i - 1][0], e.p[i - 1][2]),
              c = uv(q[0], q[2]),
              n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 6);
            for (let k = 0; k <= n; k++) {
              const x = a[0] + ((c[0] - a[0]) * k) / n,
                y = a[1] + ((c[1] - a[1]) * k) / n;
              if (inside(p, x, y)) return true;
            }
            return false;
          }),
      );
    if (hit) return;
  }
  const paved = b.kind !== 'met' && A.siteBox(b, -2).every((q) => A.AREAS.some((a) => inside(a.poly, q[0], q[1]))),
    y = paved || b.kind === 'radar' ? 0 : G - 0.05;
  mb.push().translate(b.u, y, b.v).rotateY(Math.atan2(b.f[0], b.f[1]));
  buildSite(mb, b, lod, new Rng(b.seed * 7919 + 5));
  mb.pop();
  if (lod === 0 && SOLID.has(b.kind)) {
    const [x, z] = wv(b.u, b.v);
    out.block({ x, z, yaw: yawOf(b.f[0], b.f[1]), w: b.w - 1, d: b.d - 1, y0: TOP + y - 0.5, y1: TOP + y + b.h });
  }
}
const inside = (p, x, y) => {
  let r = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0])
      r = !r;
  return r;
};

export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    const c = uv((t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2),
      h = (t.x1 - t.x0) * 0.75;
    if (Math.abs(c[0]) > A.HW + 200 + h || Math.abs(c[1]) > A.HD + 30 + h) return;
    const I = itemsOf(t),
      frame = (b, fn) => {
        b.push().translate(C0[0], TOP, C0[1]).rotateY(A.YAW);
        try {
          fn(b);
        } finally {
          b.pop();
        }
      };
    frame(out.mesh('ground'), (mb) => {
      surfaces(t, lod, out, mb);
      paint(I, lod, mb);
      for (const r of A.LAND.ramps) {
        const w = wv((r.poly[0][0] + r.poly[2][0]) / 2, (r.poly[0][1] + r.poly[2][1]) / 2);
        if (t.inCell(w[0], w[1]) && w[0] >= t.x0 && w[0] < t.x1 && w[1] >= t.z0 && w[1] < t.z1) {
          ramp(mb, r);
          if (lod === 0)
            out.walk(
              r.poly.map((p, i) => {
                const q = wv(p[0], p[1]);
                return Float64Array.of(q[0], TOP + (i > 1 ? G + r.y : 0), q[1]);
              }),
            );
        }
      }
    });
    if (I.lights.length)
      frame(out.mesh('glow'), (gl) => {
        frame(out.mesh(), (mb) => lights(I, lod, mb, gl));
        for (const o of I.things)
          if (o.k === 'mast' || o.k === 'pool')
            disc(
              gl,
              RING.map((p) => [o.u + p[0] * 42, o.v + p[1] * 42]),
              FAN,
              0.235,
              o.u,
              o.v,
              42,
              0xffe9c4,
              0.22,
            );
      });
    if (!I.things.length && !I.bays.length && !I.trees.length) return;
    const mb = out.mesh();
    mb.io = lod < 2 ? io(mb, out) : null;
    frame(mb, () => {
      for (const o of I.things) {
        if (o.k === 'stand') stand(out, o, lod);
        else if (o.k === 'site') site(t, lod, out, mb, o.b);
        else if (o.k === 'prop') {
          if (lod < 2) {
            const w = wv(o.u, o.v);
            out.inst(o.id, w[0], TOP, w[1], yawOf(o.d[0], o.d[1]), 1, o.seed);
          }
        } else THING[o.k]?.(mb, o, lod);
      }
      for (const b of I.bays)
        parkedCars(
          mb,
          b.x0,
          b.x1,
          b.v,
          0,
          { w: 2.6, depth: 5.2, dir: b.dir, fill: b.fill, stops: false },
          new Rng(Math.round(b.x0 * 13 + b.v * 7) >>> 0),
          lod,
        );
      for (const [i, p] of A.HELIPADS.entries()) {
        const w = wv(p[0], p[1]);
        if (i > 1 && w[0] >= t.x0 && w[0] < t.x1 && w[1] >= t.z0 && w[1] < t.z1) {
          const y = yawOf(1, 0);
          out.inst(i > 1 ? 'ac_he_b' : 'ac_he_r', w[0], TOP, w[1], y, 1, i);
          out.inst('heli_rotor', w[0], TOP + 3.4, w[1], y + 0.7, 1, i);
        }
      }
    });
    mb.io = null;
    mb.use(0xffffff, 0);
    if (lod < 2)
      for (const q of I.trees) {
        const w = wv(q.u, q.v),
          y = Math.min(GRASS + 0.3, Math.max(GRASS - 1, t.h.at(w[0], w[1])));
        out.inst(q.id, w[0], y, w[1], q.seed, q.s, q.seed);
      }
  },
};
