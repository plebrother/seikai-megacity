// Packs finished tile geometry for the graphics card, in the worker. Decoded by tiles.mat.js.
//  - A mesh is cut into chunks of neighbouring triangles with at most 65535 vertices: 16 bit indices, uploads in small portions, and
//    what lies behind the camera or outside a shadow map is not drawn.
//  - near (lod 0, landmarks): 28 bytes per vertex. Positions stay float: rounding them would open hairline gaps between wall pieces that a
//    pedestrian can see. All chunks of a cell share one origin, so common corners stay bit for bit the same.
//  - far (lod 1 and 2): 20 bytes. Positions are 16 bit steps of 1/256 m (1/128 or 1/64 m for wide chunks) on a grid that is fixed to the world, so
//    neighbours round alike. The fourth component holds the normal (octahedral, 7 + 7 bits) and the class of the texture coordinate.
//  - Texture coordinates are 16 bit in one of four classes: 0 steps of 1/256 up to 128, 1 steps of 1/64 up to 512, 2 as they are (atlases), 3 like 1
//    but relative to the chunk origin (ground patterns run in world coordinates).
const LIM = 65535; // most vertices of a chunk
let map = new Uint32Array(0),
  stamp = new Uint32Array(0),
  tick = 0;
const list = new Uint32Array(LIM + 1),
  ix = new Uint16Array(3 * 262144),
  low = new Uint8Array(262144);
let bin = new Uint8Array(0),
  order = new Uint32Array(0);
const morton = (i, j) => {
  let m = 0;
  for (let b = 0; b < 4; b++) m |= (((i >> b) & 1) << (2 * b)) | (((j >> b) & 1) << (2 * b + 1));
  return m;
};

/** Triangle order by place: squares of about `full` vertices, along a Z curve. Returns null when the mesh is small enough as it is. */
function sortTriangles(s, full) {
  const { pos, idx, nv, ni } = s,
    nt = ni / 3,
    g = Math.min(8, Math.round(Math.sqrt(nv / full)));
  if (g < 2) return null;
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i < nv; i++) {
    const x = pos[i * 3],
      z = pos[i * 3 + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const kx = g / Math.max(1e-3, x1 - x0),
    kz = g / Math.max(1e-3, z1 - z0),
    key = [];
  for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) key.push([morton(i, j), j * g + i]);
  key.sort((a, b) => a[0] - b[0]);
  const rank = new Uint8Array(g * g);
  key.forEach(([, c], r) => (rank[c] = r));
  if (bin.length < nt) {
    bin = new Uint8Array(nt * 1.5);
    order = new Uint32Array(nt * 1.5);
  }
  const cnt = new Uint32Array(g * g + 1);
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3,
      b = idx[t * 3 + 1] * 3,
      c = idx[t * 3 + 2] * 3,
      u = Math.min(g - 1, ((pos[a] + pos[b] + pos[c]) / 3 - x0) * kx) | 0,
      v = Math.min(g - 1, ((pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 - z0) * kz) | 0,
      r = rank[Math.max(0, v) * g + Math.max(0, u)];
    bin[t] = r;
    cnt[r + 1]++;
  }
  for (let r = 0; r < g * g; r++) cnt[r + 1] += cnt[r];
  for (let t = 0; t < nt; t++) order[cnt[bin[t]]++] = t;
  return order;
}
const oct = (x, y, z) => {
  // normal -> two numbers 0..126, exact for the axes
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / l,
    v = z / l;
  if (y < 0) {
    const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1),
      b = (1 - Math.abs(u)) * (v < 0 ? -1 : 1);
    u = a;
    v = b;
  }
  return Math.round((u + 1) * 63) + Math.round((v + 1) * 63) * 128;
};
/**
 * s: { pos, nor, col, uv, mat, idx, nv, ni } (a MeshBuilder's own arrays will do), world: origin of the mesh in the world (whole metres) or null for
 * coordinates that are not aligned with it. ground: number of the first index that belongs to the ground (joined meshes of lod 1 and 2).
 * Returns [{ o: [x,y,z], k: scale, p, n, t, c, i, g, box, tris, bytes }], position = o + p * k, the first g indices of i are the ground.
 */
export function packMesh(s, near, world, ground = Infinity) {
  const out = [],
    full = near ? 34000 : 56000,
    ord = sortTriangles(s, full),
    nt = s.ni / 3;
  let n = 0,
    m = 0,
    last = -1;
  const { idx } = s;
  if (map.length < s.nv) {
    map = new Uint32Array(s.nv * 1.5);
    stamp = new Uint32Array(s.nv * 1.5);
    tick = 0;
  }
  tick++;
  const flush = () => {
    if (m) out.push(chunk(s, n, m, near, world));
    n = m = 0;
    tick++;
  };
  for (let q = 0; q < nt; q++) {
    const t = ord ? ord[q] : q;
    if (ord && bin[t] !== last) {
      last = bin[t];
      if (n > full * 0.6) flush();
    }
    const a = idx[t * 3],
      b = idx[t * 3 + 1],
      c = idx[t * 3 + 2],
      fresh = (stamp[a] !== tick) + (stamp[b] !== tick) + (stamp[c] !== tick);
    if (n + fresh > LIM || m + 3 > ix.length) flush();
    if (stamp[a] !== tick) {
      stamp[a] = tick;
      map[a] = n;
      list[n++] = a;
    }
    if (stamp[b] !== tick) {
      stamp[b] = tick;
      map[b] = n;
      list[n++] = b;
    }
    if (stamp[c] !== tick) {
      stamp[c] = tick;
      map[c] = n;
      list[n++] = c;
    }
    low[m / 3] = t * 3 >= ground ? 1 : 0;
    ix[m++] = map[a];
    ix[m++] = map[b];
    ix[m++] = map[c];
  }
  flush();
  return out;
}
function chunk(s, n, m, near, world) {
  const { pos, nor, col, uv, mat } = s;
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const k = list[i] * 3,
      x = pos[k],
      y = pos[k + 1],
      z = pos[k + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const ext = Math.max(x1 - x0, y1 - y0, z1 - z0),
    step = ext < 255.9 ? 1 / 256 : ext < 511.9 ? 1 / 128 : ext < 1023.9 ? 1 / 64 : 0;
  if (!step) near = true; // NaN ends here too
  const o = near
      ? [0, 0, 0]
      : [Math.floor(x0 / step) * step, Math.floor(y0 / step) * step, Math.floor(z0 / step) * step],
    k = near ? 1 : step * 65535,
    ux = world ? world[0] + o[0] : NaN,
    uz = world ? world[1] + o[2] : NaN;
  let T = new Int16Array(n * 2),
    raw = false;
  const C = new Uint8Array(n * 8),
    P = near ? new Float32Array(n * 3) : new Uint16Array(n * 4),
    N = near ? new Int8Array(n * 4) : null;
  for (let i = 0; i < n; i++) {
    const v = list[i],
      a = v * 4,
      u = uv[v * 2],
      w = uv[v * 2 + 1],
      big = Math.max(Math.abs(u), Math.abs(w));
    let cls = 2;
    if (big <= 1) {
      T[i * 2] = Math.round(u * 32767);
      T[i * 2 + 1] = Math.round(w * 32767);
    } else if (big < 127.9) {
      cls = 0;
      T[i * 2] = Math.round(u * 256);
      T[i * 2 + 1] = Math.round(w * 256);
    } else if (big < 511.9) {
      cls = 1;
      T[i * 2] = Math.round(u * 64);
      T[i * 2 + 1] = Math.round(w * 64);
    } else if (Math.abs(u - ux) < 511.9 && Math.abs(w - uz) < 511.9) {
      cls = 3;
      T[i * 2] = Math.round((u - ux) * 64);
      T[i * 2 + 1] = Math.round((w - uz) * 64);
    } else {
      raw = true;
      break;
    }
    if (near) {
      const q = i * 3,
        p = v * 3;
      P[q] = pos[p];
      P[q + 1] = pos[p + 1];
      P[q + 2] = pos[p + 2];
      N[i * 4] = nor[a];
      N[i * 4 + 1] = nor[a + 1];
      N[i * 4 + 2] = nor[a + 2];
      N[i * 4 + 3] = cls * 32;
    } else {
      const q = i * 4,
        p = v * 3;
      P[q] = Math.round((pos[p] - o[0]) / step);
      P[q + 1] = Math.round((pos[p + 1] - o[1]) / step);
      P[q + 2] = Math.round((pos[p + 2] - o[2]) / step);
      P[q + 3] = oct(nor[a], nor[a + 1], nor[a + 2]) + cls * 16384;
    }
    const c = i * 8;
    C[c] = col[a];
    C[c + 1] = col[a + 1];
    C[c + 2] = col[a + 2];
    C[c + 3] = col[a + 3];
    C[c + 4] = mat[a];
    C[c + 5] = mat[a + 1];
    C[c + 6] = mat[a + 2];
    C[c + 7] = mat[a + 3];
  }
  if (raw) {
    // texture coordinates that fit no class: plain floats for this chunk
    T = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const v = list[i],
        a = v * 4,
        p = v * 3,
        c = i * 8;
      T[i * 2] = uv[v * 2];
      T[i * 2 + 1] = uv[v * 2 + 1];
      for (let j = 0; j < 4; j++) {
        C[c + j] = col[a + j];
        C[c + 4 + j] = mat[a + j];
      }
      if (near) {
        for (let j = 0; j < 3; j++) {
          P[i * 3 + j] = pos[p + j];
          N[i * 4 + j] = nor[a + j];
        }
        N[i * 4 + 3] = 64;
      } else {
        for (let j = 0; j < 3; j++) P[i * 4 + j] = Math.round((pos[p + j] - o[j]) / step);
        P[i * 4 + 3] = oct(nor[a], nor[a + 1], nor[a + 2]) + 2 * 16384;
      }
    }
  }
  const I = new Uint16Array(m);
  let g = 0;
  for (let j = 0; j < m; j += 3)
    if (low[j / 3]) {
      I[g++] = ix[j];
      I[g++] = ix[j + 1];
      I[g++] = ix[j + 2];
    }
  for (let j = 0, q = g; j < m; j += 3)
    if (!low[j / 3]) {
      I[q++] = ix[j];
      I[q++] = ix[j + 1];
      I[q++] = ix[j + 2];
    }
  return {
    o,
    k,
    g,
    p: P,
    n: N,
    t: T,
    c: C,
    i: I,
    box: [(x0 - o[0]) / k, (y0 - o[1]) / k, (z0 - o[2]) / k, (x1 - o[0]) / k, (y1 - o[1]) / k, (z1 - o[2]) / k],
    tris: m / 3,
    bytes: P.byteLength + (N ? N.byteLength : 0) + T.byteLength + C.byteLength + I.byteLength,
  };
}
/** Buffers of packed chunks for postMessage. */
export const buffers = (list) =>
  list.flatMap((q) => [q.p.buffer, ...(q.n ? [q.n.buffer] : []), q.t.buffer, q.c.buffer, q.i.buffer]);
