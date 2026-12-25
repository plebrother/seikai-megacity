// Far-city record: every building as up to 3 instanced boxes, 16 bytes each, grouped in 2 km chunks.
//   p u16x4: x, z (0..2000 m in the chunk), base y (0.05 m steps from -100), height (0.01 m)
//   s u8x4 : w, d (quadratic, 0..400 m), yaw (256 steps of 2*pi), fac | shape << 3
//   c u8x4 : wall r,g,b, index into the palette of the roofs: meta.pal, 256 colours made from the roofs of the city; records without it use ROOF_PAL
//   t u8x2 : tile offset inside the chunk (tx & 3, tz & 3) so the shader can hide streamed tiles
// Within a chunk instances are sorted by importance, so distant chunks can draw a prefix only.
export const FAR_CHUNK = 2000,
  FAR_CHUNKS = 24;
export const ROOF_PAL = [
  0xb9c2c6, 0x5b6b86, 0x8c5a4c, 0x4f5d52, 0x6d6a72, 0xd9dcda, 0x9aa7ad, 0x7d8f6d, 0xa8705a, 0x3f4a5c, 0xc9b79a,
  0x5f7f9a, 0x86b0a0, 0xe0d8c8, 0x707880, 0xb08870,
];
export const encSize = (m) => Math.max(1, Math.min(255, Math.round(Math.sqrt(m / 400) * 255)));
export const decSize = (v) => (v / 255) ** 2 * 400;
/** Boxes of a low house that are worth drawing from more than a kilometre away: the big ones, and long ones (galleries, wings) that belong to its outline. v: volumes, l: longer sides. Returns the indices. */
export function keepFar(v, l) {
  const m = Math.max(...v),
    o = [];
  for (let k = 0; k < v.length; k++) if (v[k] >= Math.max(0.3 * m, 100) || (l[k] > 30 && v[k] > 0.08 * m)) o.push(k);
  return o.length ? o : [v.indexOf(m)];
}
export function nearestRoof(hex) {
  let b = 0,
    bd = 1e9;
  for (let i = 0; i < 16; i++) {
    const p = ROOF_PAL[i],
      d =
        (((p >> 16) & 255) - ((hex >> 16) & 255)) ** 2 +
        (((p >> 8) & 255) - ((hex >> 8) & 255)) ** 2 +
        ((p & 255) - (hex & 255)) ** 2;
    if (d < bd) {
      bd = d;
      b = i;
    }
  }
  return b;
}
/** 256 colours that fit the given roofs best (median cut over 15 bit colours, weight = area, then two rounds of moving to the mean). Returns { pal, index(hex) }. */
export function roofPalette(boxes, n = 256) {
  const W = new Float64Array(32768 * 4),
    key = (h) => ((h >> 9) & 0x7c00) | ((h >> 6) & 0x3e0) | ((h >> 3) & 31),
    used = [];
  for (const b of boxes) {
    const o = key(b.roof) * 4,
      a = Math.sqrt(b.w * b.d);
    if (!W[o + 3]) used.push(o);
    W[o] += a * ((b.roof >> 16) & 255);
    W[o + 1] += a * ((b.roof >> 8) & 255);
    W[o + 2] += a * (b.roof & 255);
    W[o + 3] += a;
  }
  used.sort((a, b) => a - b);
  const at = (o, k) => W[o + k] / W[o + 3];
  const stat = (L) => {
    let w = 0;
    const m = [0, 0, 0],
      q = [0, 0, 0];
    for (const o of L) {
      w += W[o + 3];
      for (let k = 0; k < 3; k++) {
        const v = at(o, k);
        m[k] += W[o + k];
        q[k] += v * v * W[o + 3];
      }
    }
    const v = m.map((x, k) => q[k] - (x * x) / w),
      k = v.indexOf(Math.max(...v));
    return { L, m: m.map((x) => x / w), k, e: L.length > 1 ? v[k] : 0 };
  };
  const S = used.length ? [stat(used)] : [{ L: [], m: [128, 128, 128], k: 0, e: 0 }];
  while (S.length < n) {
    let b = 0;
    for (let i = 1; i < S.length; i++) if (S[i].e > S[b].e) b = i;
    const { L, m, k, e } = S[b];
    if (!(e > 0)) break;
    const lo = L.filter((o) => at(o, k) <= m[k]),
      hi = L.filter((o) => at(o, k) > m[k]);
    if (!lo.length || !hi.length) {
      S[b].e = 0;
      continue;
    }
    S[b] = stat(lo);
    S.push(stat(hi));
  }
  let C = S.map((q) => q.m);
  const near = (r, g, b) => {
    let k = 0,
      d = 1e9;
    for (let i = 0; i < C.length; i++) {
      const e = (C[i][0] - r) ** 2 + (C[i][1] - g) ** 2 + (C[i][2] - b) ** 2;
      if (e < d) {
        d = e;
        k = i;
      }
    }
    return k;
  };
  for (let t = 0; t < 2; t++) {
    const M = C.map(() => [0, 0, 0, 0]);
    for (const o of used) {
      const q = M[near(at(o, 0), at(o, 1), at(o, 2))];
      for (let k = 0; k < 4; k++) q[k] += W[o + k];
    }
    C = C.map((c, i) => (M[i][3] ? [M[i][0] / M[i][3], M[i][1] / M[i][3], M[i][2] / M[i][3]] : c));
  }
  C = C.map((c) => c.map(Math.round));
  const memo = new Map(),
    index = (h) => {
      let i = memo.get(h);
      if (i === undefined) memo.set(h, (i = near((h >> 16) & 255, (h >> 8) & 255, h & 255)));
      return i;
    };
  return { pal: C.map((c) => (c[0] << 16) | (c[1] << 8) | c[2]), index };
}
/** boxes: array of {x,y,z,yaw,w,d,h,color,roof,fac,shape,imp}; y is the bottom, h total height. */
export function encodeFar(boxes) {
  const by = new Map(),
    P = roofPalette(boxes);
  for (const b of boxes) {
    const cx = Math.floor((b.x + 24000) / FAR_CHUNK),
      cz = Math.floor((b.z + 24000) / FAR_CHUNK);
    if (cx < 0 || cz < 0 || cx >= FAR_CHUNKS || cz >= FAR_CHUNKS) continue;
    const k = cz * FAR_CHUNKS + cx;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(b);
  }
  const n = boxes.length,
    p = new Uint16Array(n * 4),
    s = new Uint8Array(n * 4),
    c = new Uint8Array(n * 4),
    t = new Uint8Array(n * 2),
    chunks = [];
  let o = 0;
  for (const [k, list] of [...by].sort((a, b) => a[0] - b[0])) {
    const cx = k % FAR_CHUNKS,
      cz = Math.floor(k / FAR_CHUNKS),
      ox = cx * FAR_CHUNK - 24000,
      oz = cz * FAR_CHUNK - 24000;
    list.sort((a, b) => b.imp - a.imp);
    let top = -1e9,
      low = 1e9;
    const start = o;
    for (const b of list) {
      p[o * 4] = Math.round(((b.x - ox) / FAR_CHUNK) * 65535);
      p[o * 4 + 1] = Math.round(((b.z - oz) / FAR_CHUNK) * 65535);
      p[o * 4 + 2] = Math.max(0, Math.round((b.y + 100) * 20));
      p[o * 4 + 3] = Math.min(65535, Math.round(b.h * 100));
      s[o * 4] = encSize(b.w);
      s[o * 4 + 1] = encSize(b.d);
      s[o * 4 + 2] = Math.round((((b.yaw / (Math.PI * 2)) % 1) + 1) * 256) & 255;
      s[o * 4 + 3] = (b.fac & 7) | ((b.shape || 0) << 3);
      c[o * 4] = (b.color >> 16) & 255;
      c[o * 4 + 1] = (b.color >> 8) & 255;
      c[o * 4 + 2] = b.color & 255;
      c[o * 4 + 3] = P.index(b.roof);
      t[o * 2] = Math.min(3, Math.floor((b.x - ox) / 500));
      t[o * 2 + 1] = Math.min(3, Math.floor((b.z - oz) / 500));
      top = Math.max(top, b.y + b.h);
      low = Math.min(low, b.y);
      o++;
    }
    chunks.push({ cx, cz, start, n: o - start, y0: +low.toFixed(1), y1: +top.toFixed(1) });
  }
  return {
    meta: { chunks, pal: P.pal },
    arrays: { p: p.slice(0, o * 4), s: s.slice(0, o * 4), c: c.slice(0, o * 4), t: t.slice(0, o * 2) },
  };
}
