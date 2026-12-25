// Relief of the whole city, every node of the 10 m grid (23 million) and every lot. The numbers to compare with are docs/reference/terrain-rivers.json.
import { LANDMARKS, SITES, UPLANDS, CITY_SLOPE } from '../../plan/masterplan.js';
import { zoneOf, corridorHalf } from '../../core/constants.js';
import {
  reader,
  Faults,
  fill,
  near,
  patches,
  quadSlope,
  at,
  zoneAt,
  quant,
  n,
  RES,
  H,
  X,
  Z,
  r1,
  r2,
  course,
} from '../lib/land.mjs';
export const title = 'Relief: heights and slopes, no spikes, pits or steps, cuts and banks, lots on slopes, skyline';
const DEG = 180 / Math.PI,
  tan = (d) => Math.tan(d / DEG),
  REG = ['lowland', 'terraces', 'mountains', 'hills'];

export function load(build) {
  const R = reader(build),
    g = R.net(),
    rail = R.json('rail.json');
  return {
    raw: R.arr('terrain_raw.f32'),
    T: R.arr('terrain.f32'),
    W: R.arr('water_mask.u8'),
    zones: R.arr('zones.u8'),
    rivers: R.json('rivers.json'),
    relief: R.json('relief.json'),
    edges: g.edges,
    rail: rail.lines,
    yards: rail.yards || [],
    blocks: R.pack('blocks.skt').arrays,
    lots: R.pack('buildings.skt').arrays,
  };
}
export const check = async ({ build, ref, log }) => analyse(load(build), ref('terrain-rivers').values, log);

export function analyse(D, V, log = () => {}) {
  const F = new Faults(),
    M = {},
    { raw, T, W, zones } = D,
    N = n * n,
    m4 = (n - 1) / 4 + 1;
  // ---------------------------------------------------------------- land forms: ranges as grown in stage 00, terraces from the plan, the rest is lowland
  const reg = new Uint8Array(m4 * m4);
  for (const u of UPLANDS)
    fill(
      [[...u.rim, ...u.back]],
      (k) => {
        reg[k] = 1;
      },
      m4,
      40,
    );
  for (const r of D.relief.ranges)
    fill(
      [r.poly],
      (k) => {
        reg[k] = /^(ne|new|hill_e)$/.test(r.id) ? 3 : 2;
      },
      m4,
      40,
    );
  const regAt = (k) => reg[Math.round(((k / n) | 0) / 4) * m4 + Math.round((k % n) / 4)];
  // places where rock faces or built walls are right: 1 = rocky shore, dam, sites cut into the rock; 2 = beside water that lies between walls or dikes
  const rock = new Uint8Array(N),
    c = D.rivers.coast;
  for (let i = 1; i < c.length; i++)
    if (/cliff|rock/.test(D.rivers.coastTypes[i - 1]))
      near([c[i - 1], c[i]], 130, (k) => {
        rock[k] = 1;
      });
  for (const s of D.rivers.islands)
    if (s.kind === 'natural') {
      fill([s.poly], (k) => {
        rock[k] = 1;
      });
      near([...s.poly, s.poly[0]], 40, (k) => {
        rock[k] = 1;
      });
    }
  for (const l of LANDMARKS)
    if (SITES[l.id] && !SITES[l.id].tilt)
      near(
        [
          [l.x, l.z],
          [l.x + 1, l.z],
        ],
        Math.hypot(l.w, l.d) / 2 + (l.id === 'dam' ? 320 : SITES[l.id].kind === 'ledge' ? 240 : 40),
        (k) => {
          rock[k] ||= 1;
        },
      );
  for (const r of D.rivers.rivers)
    for (const st of course(r)
      .p.slice(1)
      .map((q, i) => [r.pts[i], q]))
      near(
        st.map((q) => [q.x, q.z]),
        Math.max(st[0].w, st[1].w) / 2 + 16,
        (k) => {
          rock[k] ||= 2;
        },
      );
  // ---------------------------------------------------------------- slopes of the land as nature made it (terrain_raw), steepest triangle of every 10 m quad
  const hist = REG.map(() => new Float64Array(91)),
    steep = new Uint8Array(N),
    hh = REG.map(() => []);
  let over = 0,
    mountain = 0;
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const k = j * n + i;
      if (W[k] || W[k + 1] || W[k + n] || W[k + n + 1]) continue;
      const d = Math.atan(quadSlope(raw, k)) * DEG,
        r = regAt(k);
      hist[r][Math.floor(d)]++;
      if (!(k % 97)) hh[r].push(raw[k]);
      if (rock[k]) continue;
      if (r > 1) {
        mountain++;
        if (d > 45) over++;
      }
      if (d > V.mountain_slope_soil_covered_max_deg.max) steep[k] = 1;
    }
  const share = (h, a, b = 91) => {
    let s = 0,
      t = 0;
    h.forEach((v, i) => {
      t += v;
      if (i >= a && i < b) s += v;
    });
    return r2((100 * s) / t);
  };
  M.slopes = Object.fromEntries(
    REG.map((q, i) => [
      q,
      {
        km2: Math.round((hist[i].reduce((a, b) => a + b, 0) * RES * RES) / 1e6),
        'pct_0_2_5_8_15_30_45': [
          [0, 2],
          [2, 5],
          [5, 8],
          [8, 15],
          [15, 30],
          [30, 45],
          [45, 91],
        ]
          .map(([a, b]) => share(hist[i], a, b))
          .join(' '),
        height: [0.05, 0.5, 0.95, 1].map((p) => Math.round(quant(hh[i], p))).join(' '),
      },
    ]),
  );
  let mode = 0,
    best = 0;
  for (let d = 2; d < 60; d++) {
    const v = hist[2][d - 1] + hist[2][d] * 2 + hist[2][d + 1];
    if (v > best) {
      best = v;
      mode = d;
    }
  }
  M.mountain_modal_slope_deg = mode;
  const rng = (what, v, k, o = {}) => {
    const q = V[k],
      lo = o.min ?? q.min,
      hi = o.max ?? q.max;
    if (!(v >= lo && v <= hi)) F.add(what, 0, 0, v, `${lo} to ${hi} (${k})`, 1e6);
  };
  rng('most frequent slope of the mountains', mode, 'mountain_modal_slope_deg');
  M.mountain_above_45_pct = r2((100 * over) / mountain);
  if (M.mountain_above_45_pct > 3)
    F.add('too much rock steeper than 45 degrees', 0, 0, M.mountain_above_45_pct, 3, 1e6); // section 6 of the reference text
  M.terraces_above_8deg_pct = share(hist[1], 8);
  rng('terraces: share steeper than 8 degrees', M.terraces_above_8deg_pct, 'terrace_share_steeper_than_8deg_pct'); // low confidence, but the text says that zero is wrong
  // steeper than soil can stand: in the ranges small rock faces are right ("less common and small"), elsewhere they are faults
  // (outside the ranges the mean plane of the quad counts, a single one of its two triangles may be up to 7 degrees steeper)
  const P45 = patches(steep);
  let faces = 0,
    largest = 0;
  for (const p of P45) {
    const r = regAt(p.k),
      k = p.list.reduce((a, q) => (quadSlope(raw, q) > quadSlope(raw, a) ? q : a), p.k),
      d = r1(Math.atan(quadSlope(raw, k)) * DEG);
    if (r > 1) {
      faces++;
      largest = Math.max(largest, p.m);
      if (d > 65) F.add('natural slope like a wall', X(k), Z(k), d, 65, d);
    } else if (
      p.list.some(
        (q) =>
          Math.hypot(
            raw[q + 1] + raw[q + n + 1] - raw[q] - raw[q + n],
            raw[q + n] + raw[q + n + 1] - raw[q] - raw[q + 1],
          ) /
            20 >
          1,
      )
    )
      F.add('natural slope above 45 degrees outside the ranges', X(k), Z(k), d, 45, p.m * d);
  }
  M.rock_faces = { count: faces, largest_m2: largest * 100 };
  // relief of the terraces in cells of 500 m, hypsometric integral of the ranges in cells of 2 km
  const cell = (s, f) => {
    for (let j = 0; j + s < n; j += s)
      for (let i = 0; i + s < n; i += s) {
        let lo = 1e9,
          hi = -1e9,
          sum = 0,
          m = 0,
          r = 0;
        for (let b = 0; b <= s; b += 2)
          for (let a = 0; a <= s; a += 2) {
            const k = (j + b) * n + i + a;
            if (W[k]) continue;
            const h = raw[k];
            m++;
            sum += h;
            if (h < lo) lo = h;
            if (h > hi) hi = h;
            r |= 1 << regAt(k);
          }
        if (m > (s * s) / 5) f(lo, hi, sum / m, r);
      }
  };
  const rt = [],
    hi = [];
  cell(50, (a, b, m, r) => {
    if (r === 2) rt.push(b - a);
  });
  cell(200, (a, b, m, r) => {
    if (r === 4 && b - a > 150) hi.push((m - a) / (b - a));
  });
  M.terrace_relief_500m = [0.1, 0.5, 0.9].map((q) => r1(quant(rt, q))).join(' ');
  M.hypsometric_integral = r2(quant(hi, 0.5));
  rng('hypsometric integral of the ranges', M.hypsometric_integral, 'hypsometric_integral_mature_ratio');
  if (quant(rt, 0.5) < 5) F.add('terraces without relief', 0, 0, quant(rt, 0.5), 5, 1e6);
  // valleys and ridges: turning points of 120 profiles across the ranges, at least 12 m from top to bottom
  const vs = [];
  for (let q = 0; q < 240; q++) {
    const row = q & 1,
      o = Math.round(((q >> 1) + 0.5) * (n / 120));
    let ext = null,
      dir = 0,
      lastV = -1;
    for (let i = 0; i < n; i += 2) {
      const k = row ? o * n + i : i * n + o;
      if (regAt(k) !== 2 || W[k]) {
        ext = null;
        dir = 0;
        lastV = -1;
        continue;
      }
      const h = raw[k];
      if (!ext) {
        ext = { h, i };
        continue;
      }
      if (dir >= 0 ? h > ext.h : h < ext.h) ext = { h, i };
      else if (Math.abs(h - ext.h) > 12) {
        if (dir < 0) {
          if (lastV >= 0) vs.push((ext.i - lastV) * RES);
          lastV = ext.i;
        }
        dir = dir < 0 ? 1 : -1;
        ext = { h, i };
      }
    }
  }
  M.mountain_valley_spacing_m = Math.round(quant(vs, 0.5));
  rng('distance of neighbouring mountain valleys', M.mountain_valley_spacing_m, 'mountain_valley_spacing_m', {
    max: V.mountain_valley_spacing_m.max * 1.3,
  }); // low confidence and measured along straight lines that cut valleys obliquely: 30 % more room above
  log('slopes');
  // ---------------------------------------------------------------- spikes and pits: a node far above or below all of its eight neighbours
  const O = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1],
    lone = (A, k) => {
      let lo = 1e9,
        hi = -1e9;
      for (const o of O) {
        const v = A[k + o];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      const h = A[k];
      return h > hi ? h - hi : h < lo ? h - lo : 0;
    };
  let spikes = 0;
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      if (W[k]) continue;
      const h = raw[k];
      if (!(h > -50 && h < 1500)) {
        F.add('height out of range', X(k), Z(k), h, '-50 to 1500', 1e7);
        continue;
      }
      const e = raw[k + 1],
        w = raw[k - 1];
      if (h > e !== h > w) continue;
      const s = lone(raw, k);
      if (Math.abs(s) > (rock[k] === 1 ? 10 : regAt(k) > 1 ? 5 : 2)) {
        spikes++;
        F.add(
          s > 0 ? 'spike of the relief' : 'pit of the relief',
          X(k),
          Z(k),
          r1(s),
          regAt(k) > 1 ? 5 : 2,
          Math.abs(s),
        );
      }
    }
  M.spikes = spikes;
  // hollows without outlet: flood from all water and the border inwards, always at the lowest place first (levels of 2 cm)
  {
    const seen = new Uint8Array(N),
      B = [],
      put = (k, h) => {
        const b = Math.max(0, Math.ceil((h + 20) * 50));
        (B[b] ||= []).push(k);
      },
      holes = new Uint8Array(N);
    let deep = 0,
      cells = 0;
    for (let k = 0; k < N; k++) {
      const i = k % n;
      if (W[k] || i === 0 || i === n - 1 || k < n || k >= N - n) {
        seen[k] = 1;
        if (!W[k] || !W[k + 1] || !W[k - 1] || !W[k + n] || !W[k - n]) put(k, raw[k]);
      }
    }
    for (let b = 0; b < B.length; b++) {
      const l = B[b];
      if (!l) continue;
      const y = b / 50 - 20;
      for (let h = 0; h < l.length; h++) {
        const k = l[h];
        for (const o of O) {
          const q = k + o;
          if (q < 0 || q >= N || seen[q]) continue;
          seen[q] = 1;
          if (raw[q] < y - 1) {
            holes[q] = 1;
            cells++;
            deep = Math.max(deep, y - raw[q]);
          }
          put(q, Math.max(raw[q], y));
        }
      }
      B[b] = null;
    }
    // Low ground behind a dike or a harbour wall lies lower than its rim in reality too (Koto, Edogawa): sewers and pumps drain it. Such polders are counted; a large one needs a
    // pump or gate of the river system within 4 km. Lakes and pits of a few cells: only what is deeper than 1 m and larger than 300 m2 counts.
    const works = D.rivers.structures.filter((q) => /pump|gate/.test(q.kind)),
      dikes = D.rivers.rivers.flatMap((r) => r.pts.filter((q) => /levee|wall|mouth|canal|trench/.test(q.cs))),
      polders = [];
    const p = patches(holes)
      .filter((q) => q.m > 2)
      .filter((q) => {
        const x = X(q.k),
          z = Z(q.k);
        const R = regAt(q.k) === 0 ? 1500 : 500;
        if (
          regAt(q.k) > 1 ||
          raw[q.k] > 45 ||
          !dikes.some((v) => q.list.some((k, i) => !(i % 40) && Math.hypot(v.x - X(k), v.z - Z(k)) < R))
        )
          return true;
        polders.push(q.m / 100);
        let d = 1e9;
        for (const w of works)
          for (let i = 0; i < q.list.length; i += 50)
            d = Math.min(d, Math.hypot(w.x - X(q.list[i]), w.z - Z(q.list[i])));
        if (q.m > 5000 && d > 4000) F.add('polder without a pump', x, z, Math.round(d), 4000, q.m);
        return false;
      });
    M.polders = {
      count: polders.length,
      ha: Math.round(polders.reduce((a, b) => a + b, 0)),
      largest_ha: Math.round(Math.max(0, ...polders)),
    };
    M.hollows = {
      deeper_than_1m: p.length,
      ha: r1(p.reduce((a, q) => a + q.m, 0) / 100),
      deepest_with_polders: r1(deep),
    };
    for (const q of p) F.add('hollow without outlet', X(q.k), Z(q.k), q.m * 100 + ' m2', '1 m deep, 300 m2', q.m);
  }
  // level ground inside the ranges: a highland basin of 1 or 2 km2 exists in nature (Oze, 8 km2, is the largest of Honshu's marshes), more than 3 km2 in these small ranges is a filled hollow
  {
    const lev = new Uint8Array(N);
    for (let k = 2 * n; k < N - 2 * n; k++)
      if (
        !W[k] &&
        regAt(k) === 2 &&
        Math.hypot(raw[k + 2] - raw[k - 2], raw[k + 2 * n] - raw[k - 2 * n]) / (4 * RES) < 0.03
      )
        lev[k] = 1;
    const p = patches(lev)
      .filter((q) => q.m > 2000)
      .sort((a, b) => b.m - a.m);
    M.level_floors_in_the_mountains = { above_20ha: p.length, largest_ha: Math.round((p[0]?.m || 0) / 100) };
    for (const q of p)
      if (q.m > 30000)
        F.add('mountain basin levelled like a lake', X(q.k), Z(q.k), Math.round(q.m / 100) + ' ha', '300 ha', q.m);
  }
  // steps of the height grid: (a) flat treads between steep risers on natural slopes, (b) rows of the 40 m grid or of the 4.8 km jobs that show in the slope
  {
    let tread = 0,
      all = 0;
    const list = new Uint8Array(N);
    for (let j = 2; j < n - 3; j++)
      for (let i = 2; i < n - 3; i++) {
        const k = j * n + i;
        if (regAt(k) < 2 || rock[k] || W[k]) continue;
        const gx = (raw[k + 1] - raw[k - 1]) / 20,
          gz = (raw[k + n] - raw[k - n]) / 20,
          g = Math.hypot(gx, gz),
          wide = Math.hypot(raw[k + 2] - raw[k - 2], raw[k + 2 * n] - raw[k - 2 * n]) / 40;
        if (wide < 0.35) continue;
        all++;
        const o = Math.abs(gx) > Math.abs(gz) ? 1 : n;
        if (
          g < 0.1 ||
          (Math.abs(raw[k + o] - raw[k]) < 0.6 &&
            Math.abs(raw[k + 2 * o] - raw[k + o]) > 6 &&
            Math.abs(raw[k] - raw[k - o]) > 6)
        ) {
          tread++;
          list[k] = 1;
        }
      }
    M.treads_on_steep_slopes_pct = r2((100 * tread) / all);
    for (const p of patches(list))
      if (p.m > 12) F.add('stairs in a natural slope', X(p.k), Z(p.k), p.m * 100 + ' m2', '1200 m2', p.m);
    const bend = (o, len) => {
      const a = new Float64Array(len),
        c = new Uint32Array(len);
      for (let j = 1; j < n - 1; j += 3)
        for (let i = 1; i < n - 1; i++) {
          const k = o === 1 ? j * n + i : i * n + j;
          if (W[k] || W[k + o] || W[k - o] || regAt(k) < 2 || rock[k]) continue;
          a[i % len] += Math.min(6, Math.abs(raw[k + o] + raw[k - o] - 2 * raw[k]));
          c[i % len]++;
        }
      return a.map((v, i) => v / Math.max(1, c[i]));
    };
    const imprint = (a) => {
      const s = [...a].sort((p, q) => p - q),
        m = s[s.length >> 1];
      return r2(Math.max(...a) / m);
    };
    M.imprint_40m = [1, n].map((o) => imprint(bend(o, 4))).join(' ');
    M.imprint_jobs = [1, n].map((o) => imprint(bend(o, 481))).join(' ');
    for (const o of [1, n]) {
      const v = imprint(bend(o, 4)),
        w = imprint(bend(o, 481));
      if (v > 1.5) F.add('the coarse 40 m grid shows in the relief', 0, 0, v, 1.5, 1e5);
      if (w > 2) F.add('a seam between two parts of the relief', 0, 0, w, 2, 1e5);
    }
  }
  log('grid');
  // ---------------------------------------------------------------- what the city did to the relief: terrain.f32 against terrain_raw.f32
  // 1 = under a block, 2 = under a road or railway on the ground, 3 = within 25 m of one (visible cut or bank), 4 = tunnel mouth, trench, bridge head, landmark
  const by = new Uint8Array(N),
    A = D.blocks,
    soft = new Uint8Array(N);
  for (let i = 0; i < A.bi.length / 5; i++) {
    const rings = [];
    for (let r = A.bi[i * 5 + 3]; r < A.bi[i * 5 + 4]; r++) {
      const p = [];
      for (let q = A.ro[r]; q < A.ro[r + 1]; q++) p.push([A.P[q * 3], A.P[q * 3 + 1]]);
      rings.push(p);
    }
    fill(
      rings,
      A.bi[i * 5 + 1] === 0
        ? (k) => {
            by[k] = 1;
          }
        : (k) => {
            soft[k] = 1;
          },
    );
    if (A.bi[i * 5 + 1] === 0)
      for (const r of rings)
        near([...r, r[0]], 15, (k) => {
          if (!by[k]) by[k] = 3;
        });
  } // one node of the grid beside a levelled block: the foot of the cut behind the houses
  const pt = (e) => e.pts.map((p) => [p[0], p[2]]),
    wide = 45;
  for (const e of D.edges) {
    if (e.st === 'V' || e.st === 'T' || e.st === 'B') continue;
    const w = corridorHalf(e);
    near(pt(e), w + wide, (k, d) => {
      if (d <= w + 2) by[k] = 2;
      else if (!by[k] && !soft[k]) by[k] = 3;
      else if (!by[k]) by[k] = 3;
    });
  }
  for (const l of D.rail)
    for (let i = 1; i < l.pts.length; i++) {
      const s = l.st[i - 1];
      if (s === 'T' || s === 'V' || s === 'B') continue;
      near(
        [
          [l.pts[i - 1][0], l.pts[i - 1][2]],
          [l.pts[i][0], l.pts[i][2]],
        ],
        9 + (l.tracks || 2) * 2 + 40,
        (k, d) => {
          if (d < 4 + (l.tracks || 2) * 2.2) by[k] = 2;
          else if (!by[k]) by[k] = 3;
        },
      );
    }
  for (const y of D.yards) {
    const c = Math.cos(y.yaw),
      s = Math.sin(y.yaw),
      Q = Math.hypot(y.w, y.d) / 2 + 45,
      i0 = Math.max(0, Math.ceil((y.x - Q + H) / RES)),
      i1 = Math.min(n - 1, (y.x + Q + H) / RES),
      j1 = Math.min(n - 1, (y.z + Q + H) / RES);
    for (let j = Math.max(0, Math.ceil((y.z - Q + H) / RES)); j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * n + i,
          u = i * RES - H - y.x,
          v = j * RES - H - y.z,
          d = Math.hypot(
            Math.max(0, Math.abs(u * c - v * s) - y.w / 2),
            Math.max(0, Math.abs(u * s + v * c) - y.d / 2),
          );
        if (d <= 0) by[k] = 2;
        else if (d < 45 && !by[k]) by[k] = 3;
      }
  } // level ground of the depots
  const heads = (p, st) => {
    for (let i = 1; i < p.length; i++)
      if (st(i - 1) !== 'G')
        for (const q of [p[i - 1], p[i]])
          near(
            [
              [q[0], q[2]],
              [q[0] + 1, q[2]],
            ],
            60,
            (k) => {
              if (by[k] !== 1) by[k] = 4;
            },
          );
  };
  for (const e of D.edges)
    if (e.st === 'T' || e.st === 'U') heads(e.pts, () => e.st);
    else if (e.st !== 'G')
      for (const q of [e.pts[0], e.pts[e.pts.length - 1]])
        near(
          [
            [q[0], q[2]],
            [q[0] + 1, q[2]],
          ],
          45,
          (k) => {
            if (by[k] !== 1) by[k] = 4;
          },
        );
  for (const l of D.rail) heads(l.pts, (i) => (l.st[i] === 'V' ? 'G' : l.st[i]));
  for (const l of LANDMARKS)
    near(
      [
        [l.x, l.z],
        [l.x + 1, l.z],
      ],
      Math.hypot(l.w, l.d) / 2 + 60,
      (k) => {
        if (by[k] !== 1 && by[k] !== 2) by[k] = 4;
      },
    );
  const dif = [[], [], [], [], []],
    far = new Uint8Array(N),
    high = new Uint8Array(N),
    wall = new Uint8Array(N),
    lim = V.retaining_wall_height_concrete_m.max;
  let changed = 0;
  for (let k = 0; k < N; k++) {
    if (W[k]) continue;
    const d = T[k] - raw[k];
    if (Math.abs(d) < 0.3) continue;
    changed++;
    const b = by[k];
    if (!(changed % 7)) dif[b].push(Math.abs(d));
    if (b === 0 && Math.abs(d) > 1) far[k] = 1;
    else if (b && b !== 4 && Math.abs(d) > lim) high[k] = 1;
  }
  M.graded_km2 = r1((changed * RES * RES) / 1e6);
  M.cut_or_bank_m = Object.fromEntries(
    ['elsewhere', 'under_blocks', 'under_roads_and_rail', 'beside_them', 'portals_and_landmarks'].map((q, i) => [
      q,
      'p50 p95 p99.9 max ' + [0.5, 0.95, 0.999, 1].map((p) => r1(quant(dif[i], p))).join(' '),
    ]),
  );
  for (const p of patches(far))
    if (p.m > 2) {
      const k = p.list.reduce((a, q) => (Math.abs(T[q] - raw[q]) > Math.abs(T[a] - raw[a]) ? q : a), p.k);
      F.add(
        'ground moved far from any road, block or landmark',
        X(k),
        Z(k),
        r1(T[k] - raw[k]),
        '1 m',
        Math.abs(T[k] - raw[k]) * p.m,
      );
    }
  // The limit of the reference is for walls. A cutting or bank with sloped sides may be higher: rock is cut at up to 1 : 0.5 (20 m from one node to the next), earth is heaped at 1 : 1.5 or
  // held by a wall of at most 10 m. Steps above that are faults unless the hillside was as steep before. Own limit for sloped cuts: 30 m, deeper ones are built as tunnels; for banks 15 m, higher ones as viaducts.
  {
    const deepCut = [],
      bank = [];
    for (const p of patches(high)) {
      let k = p.k,
        wk = p.k,
        wv = 0;
      for (const q of p.list) {
        if (Math.abs(T[q] - raw[q]) > Math.abs(T[k] - raw[k])) k = q;
        for (const o of O) {
          const s = Math.abs(T[q] - T[q + o]) / (Math.abs(o) === 1 || Math.abs(o) === n ? 1 : Math.SQRT2);
          if (
            s > (T[q] < raw[q] ? 20 : lim + 6.7) &&
            s > wv &&
            s > Math.abs(raw[q] - raw[q + o]) + 3 &&
            Math.sign(T[q] - T[q + o]) * (raw[q] - raw[q + o]) < s - 3
          ) {
            wv = s;
            wk = q;
          }
        }
      }
      const d = T[k] - raw[k],
        x = { under: ['', 'block', 'road', 'beside'][by[k]], ha: p.m / 100 };
      (d < 0 ? deepCut : bank).push(Math.abs(d));
      if (wv)
        F.add(
          'finished ground steeper than a rock cut or a bank with a wall',
          X(wk),
          Z(wk),
          r1(wv),
          T[wk] < raw[wk] ? 20 : r1(lim + 6.7),
          wv,
          x,
        );
      if (d < -30) F.add('cutting deeper than 30 m', X(k), Z(k), r1(-d), 30, -d, x);
      if (d > 15) F.add('bank higher than 15 m', X(k), Z(k), r1(d), 15, d, x);
    }
    M.sloped_cuts_and_banks_above_10m = {
      cuts: deepCut.length,
      banks: bank.length,
      deepest_cut_p50_p95_max: [0.5, 0.95, 1].map((q) => r1(quant(deepCut, q))).join(' '),
    };
  }
  // slopes one can see in the finished terrain: steeper than a bank may be and steeper than the land was, not hidden below a block or road
  let vis = 0,
    bad = 0;
  for (let j = 1; j < n - 2; j++)
    for (let i = 1; i < n - 2; i++) {
      const k = j * n + i;
      if (W[k] || rock[k] || by[k] === 4) continue;
      const q = [k, k + 1, k + n, k + n + 1];
      if (q.some((v) => by[v] === 1 || by[v] === 2 || W[v])) continue;
      const s = quadSlope(T, k);
      if (s < 0.3 || Math.abs(T[k] - raw[k]) + Math.abs(T[k + n + 1] - raw[k + n + 1]) < 0.3) continue;
      vis++;
      if (s > tan(60) && s > quadSlope(raw, k) + 0.5) {
        bad++;
        wall[k] = 1;
      }
    }
  M.made_slopes = { visible_quads: vis, steeper_than_60deg: bad };
  for (const p of patches(wall)) {
    const k = p.list.reduce((a, q) => (quadSlope(T, q) > quadSlope(T, a) ? q : a), p.k);
    F.add(
      'made slope like a bare wall in the open ground',
      X(k),
      Z(k),
      r1(Math.atan(quadSlope(T, k)) * DEG),
      60,
      p.m * quadSlope(T, k),
    );
  }
  {
    let c = 0;
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const k = j * n + i;
        if (W[k] || by[k] === 1 || by[k] === 2 || by[k] === 4 || T[k] === raw[k]) continue;
        const s = lone(T, k);
        if (Math.abs(s) > 3 && Math.abs(lone(raw, k)) < 2) {
          c++;
          F.add(
            s > 0 ? 'spike of the finished terrain' : 'pit of the finished terrain',
            X(k),
            Z(k),
            r1(s),
            3,
            Math.abs(s),
          );
        }
      }
    M.spikes_finished = c;
  }
  log('cuts and banks');
  // ---------------------------------------------------------------- lots: natural slope below them, height of the wall on their low side
  {
    const f = D.lots.b_f32,
      u = D.lots.b_u32,
      L = f.length / 9,
      cl = [0, 0, 0, 0],
      byZone = {},
      drops = [];
    let lots30 = 0,
      tall = 0,
      stacked = 0; // VERTICAL is the city on the slope: its houses stand in the hillside with up to four lower floors (15 m) whose outer wall is the drop, no retaining wall
    for (let i = 0; i < L; i++) {
      const x = f[i * 9],
        z = f[i * 9 + 2],
        w = f[i * 9 + 4],
        d = f[i * 9 + 5],
        s = Math.max(12, Math.min(60, Math.hypot(w, d) / 2)),
        g = Math.hypot(at(raw, x + s, z) - at(raw, x - s, z), at(raw, x, z + s) - at(raw, x, z - s)) / (2 * s),
        a = Math.atan(g) * DEG,
        zn = (u[i * 3 + 2] >>> 8) & 255,
        dr = f[i * 9 + 7];
      cl[a < 5 ? 0 : a < 15 ? 1 : a < 30 ? 2 : 3]++;
      const q = (byZone[zoneOf(zn).key] ||= [0, 0]);
      q[0]++;
      if (a > V.buildable_slope_ordinary_lot_deg.max) q[1]++;
      if (!(i % 5)) drops.push(dr);
      if (a > V.buildable_slope_hillside_lot_deg.max) {
        lots30++;
        F.add('lot on natural ground steeper than 30 degrees', x, z, r1(a), V.buildable_slope_hillside_lot_deg.max, a, {
          zone: zoneOf(zn).key,
        });
      }
      if (dr > lim && zoneOf(zn).key === 'VERTICAL' && dr <= 15) stacked++;
      else if (dr > lim) {
        tall++;
        F.add('retaining wall of a lot higher than 10 m', x, z, r1(dr), lim, dr, { zone: zoneOf(zn).key });
      }
    }
    M.lots = {
      count: L,
      'pct_below_5_15_30_above': cl.map((v) => r2((100 * v) / L)).join(' '),
      steeper_than_30deg: lots30,
      wall_p95_max_m: r1(quant(drops, 0.95)) + ' ' + r1(quant(drops, 1)),
      higher_than_10m: tall,
      lower_floors_in_the_slope_10_to_15m: stacked,
      steeper_than_15deg_pct_by_zone: Object.fromEntries(
        Object.entries(byZone)
          .filter((q) => q[1][1] > 20)
          .map(([k, q]) => [k, r1((100 * q[1]) / q[0])]),
      ),
    };
  }
  // ---------------------------------------------------------------- the mountains as seen from three places: highest angle in every direction, steps of 0.1 degrees
  M.skyline = {};
  for (const [name, x, z, y] of [
    ['city centre, 200 m up', -1500, 5200, 200],
    ['harbour, ferry deck', -6000, 11000, 12],
    ['airport apron', 4800, 17600, 8],
  ]) {
    const a = [],
      end = [];
    for (let q = 1500; q < 3900; q++) {
      const t = (q / 3600) * 2 * Math.PI,
        dx = Math.sin(t + Math.PI),
        dz = Math.cos(t + Math.PI);
      let m = -1,
        e = 0;
      for (let d = 400; d < 60000; d += d < 6000 ? 20 : 40) {
        const u = x + dx * d,
          v = z + dz * d;
        if (Math.abs(u) > H - 5 || Math.abs(v) > H - 5) break;
        const g = (at(raw, u, v) - y - (d * d) / 1.48e7) / d;
        if (g > m) {
          m = g;
          e = Math.max(Math.abs(u), Math.abs(v));
        }
      }
      a.push(Math.atan(m) * DEG);
      end.push(e > H - 60 ? 1 : 0);
    }
    let ext = a[0],
      dir = 1,
      tops = 0,
      jump = 0,
      ji = 0,
      flat = 0,
      run = 0;
    for (let i = 1; i < a.length; i++) {
      if (dir > 0 ? a[i] > ext : a[i] < ext) ext = a[i];
      else if (Math.abs(a[i] - ext) > 0.12) {
        if (dir > 0) tops++;
        dir = -dir;
        ext = a[i];
      }
      const s = Math.abs(a[i] - a[i - 1]);
      if (s > jump && end[i] === end[i - 1]) {
        jump = s;
        ji = i;
      }
      if (a[i] > 0.6 && s < 0.002) run++;
      else run = 0;
      flat = Math.max(flat, run);
    }
    const top = Math.max(...a),
      hill = a.filter((v) => v > 0.3).length;
    M.skyline[name] = {
      highest_deg: r2(top),
      summits: tops,
      degrees_of_horizon_with_mountains: Math.round(hill / 10),
      cut_by_the_map_border_pct: Math.round((100 * end.filter((v, i) => v && a[i] > 0.3).length) / Math.max(1, hill)),
      largest_step_deg: r2(jump),
      longest_level_deg: flat / 10,
    };
    if (top < 1) F.add('no mountains to be seen', x, z, r2(top), 1, 1e5);
    if (tops < 5) F.add('skyline without summits', x, z, tops, 5, 1e5);
    if (jump > 0.6 && name !== 'harbour, ferry deck')
      F.add('step in the skyline', x, z, r2(jump), 0.6, jump, { direction: 150 + ji / 10 });
    if (flat > 60) F.add('skyline cut off level', x, z, flat / 10, 6, flat);
  }
  M.faults = F.count;
  return { pass: F.n === 0, metrics: M, failures: F.list() };
}
