// Pictures of the whole city for the far terrain (src/systems/farterrain.js), written by stage 90:
//   ground.png  4800 x 4800, 10 m per pixel: ground colours (same paint as the near terrain), roads, rail, sports fields.
//               alpha = road glow at night, 255 = none
//   relief.png  2400 x 2400, 20 m per pixel: r, g = ground normal x, z (127 = 0), b = form of the land (127 even, more = ridge, less = valley)
//   height25.skt  25 m height grid, pressed below the water surface where a river, canal or lake passes (narrow water stays visible)
// Between streets the picture shows the block grounds of extras_ground.json in the colours of src/layers/blocks.js, elsewhere the painted terrain.
// The shade between dense buildings goes into relief.png (b), because the far terrain fades that in behind the switch from near to far.
// Optional artifacts ground_marks.json, park_marks.json, field_marks.json: [{ poly: [[x, z]...], kind, color? }] and every extras_*.json item with a `poly` and a sport,
// court, runway, pond ... `kind` are painted as well, so other stages can put their areas on the map.
import { PNG } from 'pngjs';
import { HM, ROAD_LIST, ROADS } from '../../core/constants.js';
import { encodePack } from '../../core/pack.js';
import { GROUND } from '../../src/layers/blocks.js';
import { parallel, sharedCopy, sharedArr, THREADS } from './parallel.mjs';

export const N = 4800; // pixels per side
const ASPHALT = 0x8f97a3,
  LIGHT = 0xa4a9b0,
  WALK = 0xd6d6d1,
  BALLAST = 0xb9b2aa;
const KINDS = [
  [/baseball|diamond/, 0xcdb48c],
  [/tennis|court|basket|futsal/, 0x74aa8c],
  [/track|run_oval/, 0xcf8068],
  [/soccer|football|pitch|rugby|sport|field_grass|golf|fairway/, 0x92cc6c],
  [/runway|taxiway|apron/, 0xa9adb3],
  [/plaza|parking|forecourt/, 0xd3d0c8],
  [/pond|pool|lake/, 0x55aee6],
  [/school|yard_sand|playground/, 0xddcba6],
  [/lawn/, 0xa6d47e],
  [/greenhouse/, 0xdde8ea],
  [/solar/, 0x7f97b8],
];

/** Paints roads and areas on the 10 m grid: colour, coverage and night glow per pixel. */
class Lines {
  constructor() {
    this.cov = sharedArr(Uint8Array, N * N);
    this.col = sharedArr(Uint8Array, N * N * 3);
    this.glow = sharedArr(Uint8Array, N * N);
  }
  /** band |d| < r (metres) around segment a-b, colour hex, glow 0..1 */
  seg(ax, az, bx, bz, r, hex, glow = 0) {
    const x0 = (ax + 24000) / 10,
      z0 = (az + 24000) / 10,
      x1 = (bx + 24000) / 10,
      z1 = (bz + 24000) / 10,
      R = r / 10,
      q = R + 0.75,
      dx = x1 - x0,
      dz = z1 - z0,
      l2 = dx * dx + dz * dz || 1e-9;
    const i0 = Math.max(0, Math.floor(Math.min(x0, x1) - q)),
      i1 = Math.min(N - 1, Math.floor(Math.max(x0, x1) + q)),
      j0 = Math.max(0, Math.floor(Math.min(z0, z1) - q)),
      j1 = Math.min(N - 1, Math.floor(Math.max(z0, z1) + q)),
      { cov, col } = this;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = i + 0.5 - x0,
          pz = j + 0.5 - z0;
        let t = (px * dx + pz * dz) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(px - dx * t, pz - dz * t),
          c = Math.min(0.5, d + R) - Math.max(-0.5, d - R);
        if (c <= 0) continue;
        const o = j * N + i,
          v = Math.min(255, Math.round(c * 255)),
          old = cov[o],
          w = v / Math.max(1, v + old);
        if (v > 3) {
          col[o * 3] += ((hex >> 16) - col[o * 3]) * w;
          col[o * 3 + 1] += (((hex >> 8) & 255) - col[o * 3 + 1]) * w;
          col[o * 3 + 2] += ((hex & 255) - col[o * 3 + 2]) * w;
          if (v > old) cov[o] = v;
        }
        const g = Math.round(c * glow * 255);
        if (g > this.glow[o]) this.glow[o] = g;
      }
  }
  poly(p, hex) {
    let z0 = 1e9,
      z1 = -1e9;
    for (const q of p) {
      z0 = Math.min(z0, q[1]);
      z1 = Math.max(z1, q[1]);
    }
    for (let j = Math.max(0, Math.floor((z0 + 24000) / 10)); j <= Math.min(N - 1, Math.floor((z1 + 24000) / 10)); j++) {
      const hit = new Map();
      for (let s = 0; s < 4; s++) {
        const z = -24000 + (j + (s + 0.5) / 4) * 10,
          X = [];
        for (let i = 0; i < p.length; i++) {
          const a = p[i],
            b = p[(i + 1) % p.length];
          if (a[1] > z !== b[1] > z) X.push((a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0]) + 24000) / 10);
        }
        X.sort((a, b) => a - b);
        for (let k = 0; k + 1 < X.length; k += 2)
          for (let i = Math.max(0, Math.floor(X[k])); i <= Math.min(N - 1, Math.floor(X[k + 1])); i++)
            hit.set(i, (hit.get(i) || 0) + Math.max(0, Math.min(i + 1, X[k + 1]) - Math.max(i, X[k])) / 4);
      }
      for (const [i, c] of hit) {
        const o = j * N + i,
          v = Math.round(c * 255);
        if (v < 4 || v < this.cov[o]) continue;
        this.cov[o] = v;
        this.col[o * 3] = hex >> 16;
        this.col[o * 3 + 1] = (hex >> 8) & 255;
        this.col[o * 3 + 2] = hex & 255;
      }
    }
  }
}
function paintRoads(L, g) {
  const list = g.edges.filter((e) => e.st !== 'T' && !((e.st === 'V' || e.st === 'B') && e.cls <= ROADS.COLLECTOR)); // big bridges and viaducts are real geometry at any distance
  const each = (e, f) => {
    for (let s = 1; s < e.pts.length; s++) f(e.pts[s - 1], e.pts[s]);
  };
  for (const e of list) {
    const sw = (e.swL + e.swR) / 2;
    if (sw > 0.5) each(e, (a, b) => L.seg(a[0], a[2], b[0], b[2], e.w / 2 + sw, WALK));
  }
  // narrow streets first, wide ones on top
  list.sort((a, b) => ROAD_LIST[a.cls].pr - ROAD_LIST[b.cls].pr || a.id - b.id);
  for (const e of list) {
    const small = e.cls === ROADS.LANE || e.cls === ROADS.ALLEY || e.cls === ROADS.SERVICE,
      foot = e.cls === ROADS.PEDESTRIAN || e.cls === ROADS.STAIR,
      main = e.cls <= ROADS.COLLECTOR;
    each(e, (a, b) =>
      L.seg(a[0], a[2], b[0], b[2], e.w / 2, foot ? 0xd9cfc0 : small ? LIGHT : ASPHALT, main ? 0.24 : 0.16),
    );
  }
}
function paintRail(L, rail) {
  for (const l of rail.lines || []) {
    if (l.kind === 'metro') continue;
    const p = l.pts || [],
      r = Math.max(1, l.tracks || 2) * 2.1;
    for (let i = 1; i < p.length; i++)
      if ((l.st?.[i - 1] ?? 'G') === 'G') L.seg(p[i - 1][0], p[i - 1][2], p[i][0], p[i][2], r, BALLAST);
  }
}
function paintMarks(L, ctx) {
  const ok = (p) =>
      Array.isArray(p) &&
      p.length > 2 &&
      p.every((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[q.length - 1])),
    xz = (p) => p.map((q) => [q[0], q[q.length - 1]]);
  let n = 0;
  for (const f of ctx.listBuild()) {
    const own = /^(ground|park|field)_marks\.json$/.test(f);
    if (f === 'extras_ground.json' || (!own && !/^extras_\w+\.json$/.test(f))) continue;
    for (const m of ctx.readJSON(f)) {
      if (!ok(m?.poly)) continue;
      const kind = String(m.kind ?? m.type ?? m.k ?? ''),
        hex = own && Number.isFinite(m.color) ? m.color : KINDS.find((k) => k[0].test(kind))?.[1];
      if (hex !== undefined) {
        L.poly(xz(m.poly), hex);
        n++;
      }
    }
  }
  return n;
}
/** Block grounds in flat shared arrays: corners (x, z), first corner of each item, colour, first and last row of tiles. */
function blockGrounds(ctx) {
  const L = (ctx.has('extras_ground.json') ? ctx.readJSON('extras_ground.json') : []).filter(
    (q) => Array.isArray(q?.p) && q.p.length > 8 && Number.isFinite(q.x) && Number.isFinite(q.z),
  );
  let m = 0;
  for (const q of L) m += (q.p.length / 3) | 0;
  const P = sharedArr(Float32Array, m * 2),
    off = sharedArr(Uint32Array, L.length + 1),
    hex = sharedArr(Uint32Array, L.length),
    row = sharedArr(Int16Array, L.length * 2);
  let n = 0;
  L.forEach((q, i) => {
    let a = 1e9,
      b = -1e9;
    for (let k = 0; k + 2 < q.p.length; k += 3) {
      const z = q.z + q.p[k + 1] / 100;
      P[n * 2] = q.x + q.p[k] / 100;
      P[n * 2 + 1] = z;
      n++;
      if (z < a) a = z;
      if (z > b) b = z;
    }
    off[i + 1] = n;
    row[i * 2] = Math.floor((a + 24000) / 500);
    row[i * 2 + 1] = Math.floor((b + 24000) / 500);
    hex[i] = (GROUND[q.k] || GROUND[1]).hex[Math.abs((q.x * 7 + q.z * 13) | 0) % 3];
  }); // variant as in blocks.js
  return { P, off, hex, row };
}
/** Height minus its wide average: ridges positive, valleys negative (20 m grid, sliding boxes). */
function form(H, W, S) {
  const n = N / 2,
    box = (a, r) => {
      const t = new Float32Array(n * n),
        o = new Float32Array(n * n),
        run = (src, dst, st, lines) => {
          for (let l = 0; l < n; l++) {
            const b = l * lines;
            let s = 0;
            for (let i = -r; i <= r; i++) s += src[b + Math.max(0, Math.min(n - 1, i)) * st];
            for (let i = 0; i < n; i++) {
              dst[b + i * st] = s / (2 * r + 1);
              s += src[b + Math.min(n - 1, i + r + 1) * st] - src[b + Math.max(0, i - r) * st];
            }
          }
        };
      run(a, t, 1, n);
      run(t, o, n, 1);
      return o;
    };
  const h = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = (j * 2 + 1) * HM.n + i * 2 + 1;
      h[j * n + i] = W[k] === 1 ? 0 : H[k];
    }
  const a = box(box(h, 5), 5),
    b = box(box(h, 16), 16),
    o = S(Float32Array, n * n);
  for (let k = 0; k < o.length; k++) o[k] = Math.tanh((h[k] - a[k]) / 16) * 0.5 + Math.tanh((h[k] - b[k]) / 55) * 0.6;
  return o;
}
/** 25 m heights; where water is near a sample it takes the bed of that water, a bit deeper. */
function heights25(H, W, Lv) {
  const n = 1921,
    o = new Uint16Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = i * 2.5,
        z = j * 2.5,
        a = Math.min(HM.n - 2, x | 0),
        b = Math.min(HM.n - 2, z | 0),
        k = b * HM.n + a,
        u = x - a,
        v = z - b;
      let y =
          u >= v
            ? H[k] + (H[k + 1] - H[k]) * u + (H[k + HM.n + 1] - H[k + 1]) * v
            : H[k] + (H[k + HM.n + 1] - H[k + HM.n]) * u + (H[k + HM.n] - H[k]) * v,
        w = 1e9;
      for (let q = Math.max(0, Math.round(z) - 1); q <= Math.min(HM.n - 1, Math.round(z) + 1); q++)
        for (let p = Math.max(0, Math.round(x) - 1); p <= Math.min(HM.n - 1, Math.round(x) + 1); p++) {
          const c = q * HM.n + p;
          if (W[c])
            w = Math.min(
              w,
              (W[c] === 1 ? 0 : Lv && Number.isFinite(Lv[c]) ? Lv[c] : H[c]) - (W[c] === 1 ? 2.2 : 3.2),
              H[c],
            );
        }
      if (w < 1e8) y = Math.min(y, w);
      o[j * n + i] = Math.max(0, Math.min(65535, Math.round((Math.max(-60, y) + 100) * 40)));
    }
  return { meta: { n, res: 25, h0: -100, hs: 1 / 40 }, arrays: { h: o } };
}
export async function groundMap(ctx, { graph, zones }) {
  const t0 = performance.now(),
    H = sharedCopy(ctx.readArr('terrain.f32')),
    W = sharedCopy(ctx.has('water_mask.u8') ? ctx.readArr('water_mask.u8') : new Uint8Array(HM.n * HM.n)),
    L = new Lines();
  if (ctx.has('rail.json')) paintRail(L, ctx.readJSON('rail.json'));
  const marks = paintMarks(L, ctx);
  paintRoads(L, graph);
  let lots = null;
  if (ctx.has('buildings.skt')) {
    const F = ctx.readPack('buildings.skt').arrays.b_f32,
      n = F.length / 9;
    lots = sharedArr(Float32Array, n * 4);
    for (let i = 0; i < n; i++) lots.set([F[i * 9], F[i * 9 + 2], F[i * 9 + 4] * F[i * 9 + 5], F[i * 9 + 6]], i * 4);
  }
  const img = new PNG({ width: N, height: N }),
    rel = new PNG({ width: N / 2, height: N / 2 }),
    out = sharedArr(Uint8Array, N * N * 4),
    rout = sharedArr(Uint8Array, N * N);
  const F = form(H, W, sharedArr),
    rows = Array.from({ length: 96 }, (_, i) => i).sort((a, b) => ((a * 37) % 96) - ((b * 37) % 96));
  await parallel(new URL('./groundmap-kernel.mjs', import.meta.url), rows, {
    threads: Math.min(6, THREADS),
    shared: {
      H,
      W,
      Z: sharedCopy(zones.d),
      cov: L.cov,
      col: L.col,
      glow: L.glow,
      lots,
      form: F,
      blocks: blockGrounds(ctx),
      out,
      rout,
    },
  });
  img.data.set(out);
  rel.data.set(rout);
  const pack = { deflateLevel: 6, filterType: 4 };
  ctx.writeData('ground.png', PNG.sync.write(img, pack));
  ctx.writeData('relief.png', PNG.sync.write(rel, { ...pack, colorType: 2 }));
  ctx.writeData(
    'height25.skt',
    encodePack(heights25(H, W, ctx.has('water_level.f32') ? ctx.readArr('water_level.f32') : null)),
  );
  ctx.log?.(`ground map ${((performance.now() - t0) / 1000).toFixed(1)}s, ${marks} marked areas`);
}
