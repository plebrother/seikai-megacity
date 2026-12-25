// Prepares the map pictures off the main thread.
//   { type:'zones', png:Blob, heights:Float32Array, hn, zones:[[id,color]...] } -> { ids:Uint8Array(n*n), n, pic:ImageBitmap n x n }, n = twice the size of the png
//   { type:'streets', png:Blob } -> { pic:ImageBitmap } white street lines on transparent ground, read from the asphalt in ground.png
//   { type:'tile', key, url } -> { key, lines:[Float32Array x 3] } streets of one tile, wide to narrow, as n, x0,z0, x1,z1 ... ; stays alive
//      and names:[{ x, z, a, len, name, r, kind }] one per street of the tile, spots:[{ x, z, y, h, name }] schools, temples ... (needs arch: names of the archetypes, once)
import { decodePack } from '../../core/pack.js';
const WATER = 26,
  WATER_PNG = [0x6f, 0xb6, 0xe6];
const pixels = async (blob, size) => {
  const im = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }),
    n = size || im.width,
    cx = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true });
  cx.imageSmoothingEnabled = false;
  cx.drawImage(im, 0, 0, n, n);
  im.close();
  return { n, d: cx.getImageData(0, 0, n, n).data };
};
// quadratic B-spline weights of the 3 neighbours around position f (-.5 .. .5 from the centre one)
const W3 = (f) => [0.5 * (0.5 - f) ** 2, 0.75 - f * f, 0.5 * (0.5 + f) ** 2];

async function zones({ png, heights, hn, zones: list }) {
  const { n, d } = await pixels(png),
    memo = new Map(),
    pal = [...list.map(([id, c]) => [id, c >> 16, (c >> 8) & 255, c & 255]), [WATER, ...WATER_PNG]];
  const idOf = (r, g, b) => {
    const k = (r << 16) | (g << 8) | b;
    let v = memo.get(k);
    if (v === undefined) {
      let best = 1e9;
      v = 0;
      for (const [id, x, y, z] of pal) {
        const q = (x - r) ** 2 + (y - g) ** 2 + (z - b) ** 2;
        if (q < best) {
          best = q;
          v = id;
        }
      }
      if (best > 900) v = 0;
      memo.set(k, v);
    }
    return v;
  };
  const raw = new Uint8Array(n * n);
  for (let i = 0; i < raw.length; i++) raw[i] = idOf(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  // Majority of 3 x 3, twice: removes specks and one-pixel lines, which would make the borders restless.
  let ids = raw;
  for (let pass = 0; pass < 2; pass++) {
    const o = ids.slice(),
      cnt = new Uint8Array(32);
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const k = j * n + i,
          c = ids[k];
        if (ids[k - 1] === c && ids[k + 1] === c && ids[k - n] === c && ids[k + n] === c) continue;
        cnt.fill(0);
        let best = c,
          m = 0;
        for (let b = -n; b <= n; b += n)
          for (let a = -1; a < 2; a++) {
            const v = ids[k + a + b],
              q = (cnt[v] += v === c ? 1.5 : 1);
            if (q > m) {
              m = q;
              best = v;
            }
          }
        o[k] = best;
      }
    ids = o;
  }
  // Twice the resolution: near a border every cell takes the zone with the largest Gaussian share around it, which rounds the staircase of
  // the raster off. Water is decided first and with a narrow kernel, so that rivers keep their width.
  const N = n * 2,
    fine = new Uint8Array(N * N),
    wt = new Float32Array(32),
    wx = [W3(-0.25), W3(0.25)],
    R = 3,
    ker = [0, 1].map((e) =>
      Float32Array.from({ length: 7 }, (_, q) => Math.exp(-((q - R - (e ? 0.25 : -0.25)) ** 2) / 4.2)),
    ),
    flat = new Uint8Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        c = ids[k];
      let same = 1;
      for (let b = -R; b <= R && same; b++)
        for (let a = -R; a <= R; a++) {
          const y = j + b,
            x = i + a;
          if (x >= 0 && y >= 0 && x < n && y < n && ids[y * n + x] !== c) {
            same = 0;
            break;
          }
        }
      flat[k] = same;
    }
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = i >> 1,
        b = j >> 1,
        k = b * n + a;
      let id = ids[k];
      if (flat[k] || a < 1 || b < 1 || a > n - 2 || b > n - 2) {
        fine[j * N + i] = id;
        continue;
      }
      const X = wx[i & 1],
        Y = wx[j & 1];
      let w = 0;
      for (let q = 0; q < 3; q++)
        for (let p = 0; p < 3; p++) if (ids[k + (q - 1) * n + p - 1] === WATER) w += X[p] * Y[q];
      if (w > 0.5) {
        fine[j * N + i] = WATER;
        continue;
      }
      wt.fill(0);
      const kx = ker[i & 1],
        ky = ker[j & 1];
      for (let q = -R; q <= R; q++) {
        const y = b + q;
        if (y < 0 || y >= n) continue;
        for (let p = -R; p <= R; p++) {
          const x = a + p;
          if (x >= 0 && x < n) wt[ids[y * n + x]] += kx[p + R] * ky[q + R];
        }
      }
      wt[WATER] = 0;
      let m = 0;
      for (let z = 0; z < 32; z++)
        if (wt[z] > m) {
          m = wt[z];
          id = z;
        }
      fine[j * N + i] = id;
    }
  // The picture: colours, a little relief, a darker coast line.
  const im = new ImageData(N, N),
    o = im.data,
    col = Array.from({ length: 32 }, () => [223, 230, 234]);
  for (const [id, c] of list) {
    const m = (v) => Math.round(v + (255 - v) * 0.16);
    col[id] = [m(c >> 16), m((c >> 8) & 255), m(c & 255)];
  }
  col[WATER] = [126, 194, 240];
  const H = heights,
    hs = hn > 1 ? (hn - 1) / N : 0,
    ht = (i, j) =>
      H[Math.min(hn - 1, Math.max(0, Math.round(j * hs))) * hn + Math.min(hn - 1, Math.max(0, Math.round(i * hs)))];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        id = fine[k],
        coast =
          id !== WATER &&
          i > 0 &&
          j > 0 &&
          i < N - 1 &&
          j < N - 1 &&
          (fine[k - 1] === WATER || fine[k + 1] === WATER || fine[k - N] === WATER || fine[k + N] === WATER)
            ? 0.22
            : 0;
      let s = 1;
      if (H && id !== WATER) {
        const g = ht(i - 1, j) - ht(i + 3, j) + ht(i, j - 1) - ht(i, j + 3);
        s = 1 - Math.max(-0.1, Math.min(0.16, g * -0.0016));
      }
      const c = col[id],
        e = k * 4;
      for (let q = 0; q < 3; q++) o[e + q] = Math.min(255, c[q] * s * (1 - coast));
      o[e + 3] = 255;
    }
  const pic = await createImageBitmap(im);
  postMessage({ ids: fine, n: N, pic }, [fine.buffer, pic]);
}

async function streets({ png }) {
  const N = 4800,
    S = 480,
    im = await createImageBitmap(png, {
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
      resizeWidth: N,
      resizeHeight: N,
      resizeQuality: 'pixelated',
    }),
    cx = new OffscreenCanvas(N, S).getContext('2d', { willReadFrequently: true }),
    n = N / 2,
    out = new ImageData(n, n),
    o = out.data;
  for (let y = 0; y < N; y += S) {
    cx.clearRect(0, 0, N, S);
    cx.drawImage(im, 0, -y);
    const d = cx.getImageData(0, 0, N, S).data;
    const road = (k) => {
      const q = Math.abs(d[k] - 0x8f) + Math.abs(d[k + 1] - 0x97) + Math.abs(d[k + 2] - 0xa3);
      return q > 88 || d[k + 2] < d[k] ? 0 : 1 - q / 88;
    };
    for (let j = 0; j < S; j += 2)
      for (let i = 0; i < N; i += 2) {
        const k = (j * N + i) * 4,
          a = road(k),
          b = road(k + 4),
          c = road(k + N * 4),
          e = road(k + N * 4 + 4),
          v = Math.min(1, (a + b + c + e) * 0.25 + 0.45 * Math.max(a, b, c, e)),
          t = (((y + j) >> 1) * n + (i >> 1)) * 4;
        o[t] = o[t + 1] = o[t + 2] = 255;
        o[t + 3] = v * v * 235;
      }
  }
  im.close();
  const pic = await createImageBitmap(out);
  postMessage({ pic }, [pic]);
}
/** Street width group: 0 avenues and wider, 1 ordinary streets, 2 lanes and paths. */
const wide = (c) => (c <= 4 ? 0 : c === 5 || c === 6 || c === 9 || c === 10 ? 1 : 2);
const SPOT = {
  school: '学校',
  kindergarten: '幼儿园',
  clinic: '诊所',
  hospital: '医院',
  fire: '消防署',
  police: '警署',
  library: '图书馆',
  hall: '市民会馆',
  temple: '寺院',
  shrine: '神社',
  church: '教堂',
  cemetery: '墓园',
  market: '市场',
  hotel: '酒店',
  sports: '运动场',
  garden_square: '花园广场',
  quad: '学院',
  busdepot: '公交车场',
  waterworks: '水厂',
  substation: '变电所',
  gas: '加油站',
  carpark: '停车场',
};
let uses = null; // archetype index -> name of a special lot; only the families that draw such lots are loaded
const spotNames = async (arch) => {
  const { USES } = await import('../buildings/uses.js'),
    by = new Set(Object.values(USES).map((u) => u.by)),
    of = new Map();
  for (const m of await Promise.allSettled([...by].map((f) => import(`../buildings/${f}.js`))))
    for (const a of m.value?.archetypes || [])
      if (a.use && SPOT[a.use]) of.set(a.id, a.zh && a.zh.length <= 6 && a.use === 'hall' ? a.zh : SPOT[a.use]);
  return arch.map((id) => of.get(id));
};
async function tile({ key, url, arch }) {
  if (arch) uses = spotNames(arch).catch(() => []);
  const use = (await uses) || [],
    names = new Map(),
    spots = [];
  const lines = [[], [], []];
  try {
    const r = await fetch(url),
      pk = r.ok ? decodePack(await r.arrayBuffer()) : null,
      F = pk?.arrays?.b_f32,
      U = pk?.arrays?.b_u32;
    if (F && U && use.length)
      for (let i = 0; i < U.length / 3; i++) {
        const n = use[U[i * 3]];
        if (n)
          spots.push({
            x: Math.round(F[i * 9]),
            z: Math.round(F[i * 9 + 2]),
            y: F[i * 9 + 1],
            h: F[i * 9 + 6],
            name: n,
          });
      }
    for (const e of pk?.meta.edges || [])
      if (e.nm && e.cls > 1 && e.st !== 'T' && e.p?.length > 1) {
        let L = 0;
        const p = e.p;
        for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
        const o = names.get(e.nm);
        if (o && o.len >= L) continue;
        let s = L / 2,
          i = 1;
        for (; i < p.length - 1; i++) {
          const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
          if (s <= l) break;
          s -= l;
        }
        const a = p[i - 1],
          b = p[i],
          l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
        names.set(e.nm, {
          x: a[0] + ((b[0] - a[0]) * s) / l,
          z: a[2] + ((b[2] - a[2]) * s) / l,
          a: Math.atan2(b[2] - a[2], b[0] - a[0]),
          len: L,
          name: e.nm,
          r: wide(e.cls),
          kind: e.kind || e.x?.kind || '',
        });
      }
    for (const e of pk?.meta.edges || [])
      if (e.cls > 1 && e.st !== 'T' && Array.isArray(e.p) && e.p.length > 1) {
        const a = lines[wide(e.cls)];
        a.push(e.p.length);
        for (const q of e.p) a.push(q[0], q[q.length - 1]);
      }
  } catch {
    /* a missing tile has no streets */
  }
  const out = lines.map((a) => Float32Array.from(a));
  postMessage(
    { key, lines: out, names: [...names.values()], spots },
    out.map((a) => a.buffer),
  );
}
onmessage = (e) =>
  ({ zones, streets, tile })[e.data.type](e.data).catch((x) => postMessage({ error: String(x.stack || x) }));
