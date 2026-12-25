// Kernel of verify/walkrobot.mjs: the real walk mode (src/systems/walk.js) runs without a page. A robot holds W and turns towards the next point of its route, as somebody would who follows a path.
import fs from 'node:fs';
import { decodePack } from '../../core/pack.js';
import { HeightField } from '../../core/heightfield.js';
import { parseTile, tileView, buildCell, buildLandmark, loadLayers } from '../../src/engine/build.js';
import { loadRegistry } from '../../src/buildings/index.js';
import { loadProps } from '../../src/engine/props.js';
import { lotSolids } from '../../src/systems/walk.solids.js';
import { buildWater } from '../../src/systems/water-geometry.js';
import { ROADS as R } from '../../core/constants.js';
const ev = {},
  el = {
    addEventListener(n, f) {
      (ev[n] ||= []).push(f);
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1600, height: 900 }),
    setPointerCapture() {},
  },
  fire = (n, e) => {
    for (const f of ev[n] || []) f({ preventDefault() {}, target: null, ...e });
  };
let S, reg, props, L, world, app, walk, cb, coarse;
const T = new Map(),
  C = new Map(),
  M = new Map(),
  { hypot, atan2, max, min, abs, cos, sin, PI } = Math;
export async function init(s) {
  S = s;
  globalThis.addEventListener = (n, f) => {
    (ev[n] ||= []).push(f);
  };
  globalThis.innerWidth = 1600;
  globalThis.document = {
    createElement: () => ({ style: {} }),
    body: { appendChild() {} },
    pointerLockElement: el,
    exitPointerLock() {},
  };
  globalThis.Worker = class {
    postMessage(list) {
      for (const q of list) {
        let r = null;
        try {
          r = lotSolids(reg, props.defs, q.b);
        } catch {
          /* no walls */
        }
        this.onmessage({ data: { k: q.k, r } });
      }
    }
    terminate() {}
  };
  reg = await loadRegistry();
  props = await loadProps();
  L = (await loadLayers()).layers.filter(
    (l) => !['terrain', 'buildings', 'vegetation', 'night', 'signage', 'roads', 'blocks'].includes(l.id),
  );
  const J = (f) => JSON.parse(fs.readFileSync(`${s.data}/${f}`, 'utf8'));
  world = J('world.json');
  const h = decodePack(fs.readFileSync(s.data + '/height50.skt')),
    H = new Float32Array(h.arrays.h.length);
  for (let i = 0; i < H.length; i++) H[i] = h.meta.h0 + h.arrays.h[i] * h.meta.hs;
  coarse = new HeightField(H, h.meta.n, h.meta.res);
  const water = buildWater(J('rivers.json'), coarse).field,
    list = J('landmarks.json');
  const ground = (x, z) =>
    tile(Math.floor((x + 24000) / 500), Math.floor((z + 24000) / 500))?.h.at(x, z) ?? coarse.at(x, z);
  app = {
    camera: {
      position: {
        x: 0,
        y: 0,
        z: 0,
        set(x, y, z) {
          this.x = x;
          this.y = y;
          this.z = z;
        },
      },
      rotation: { x: 0, y: 0, z: 0, set() {} },
      fov: 62,
      updateProjectionMatrix() {},
    },
    renderer: { domElement: el },
    world,
    ground,
    landmarks: { list, items: [] },
    water: {
      level: (x, z) => {
        const y = water.level(x, z);
        return y === null || ground(x, z) > y + 0.02 ? null : y;
      },
    },
    tiles: {
      onCell(f) {
        cb = f;
      },
      t: new Map(),
    },
    controls: null,
    trains: null,
    json: async (f) => J(f),
    pack: async (f) => decodePack(fs.readFileSync(`${s.data}/${f}`)),
    file: async (f) => ({
      arrayBuffer: async () => {
        const b = fs.readFileSync(`${s.data}/${f}`);
        return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      },
    }),
  };
  walk = await (await import('../../src/systems/walk.js')).create(app);
}
export function tile(i, j) {
  const k = `${i}_${j}`;
  let t = T.get(k);
  if (t === undefined) {
    const f = `${S.data}/tiles/${k}.skt`;
    t = i >= 0 && j >= 0 && fs.existsSync(f) ? parseTile(fs.readFileSync(f)) : null;
    T.set(k, t);
    if (T.size > 40) T.delete(T.keys().next().value);
  }
  return t;
}
/** Decks and walls of the 250 m cells around a place, as the streamed city would have them. */
async function around(x, z) {
  const a = Math.floor((x + 24000) / 250),
    b = Math.floor((z + 24000) / 250),
    want = new Set();
  for (let j = -1; j < 2; j++)
    for (let i = -1; i < 2; i++) {
      const cx = a + i,
        cz = b + j,
        mx = max(cx * 250 - 24000 - x, x - (cx * 250 - 23750), 0),
        mz = max(cz * 250 - 24000 - z, z - (cz * 250 - 23750), 0);
      if (hypot(mx, mz) < 60) want.add(cz * 200 + cx);
    }
  for (const [k, c] of C)
    if (!want.has(k) && C.size > 12) {
      cb('hide', c);
      C.delete(k);
    }
  for (const k of want)
    if (!C.has(k)) {
      const cx = k % 200,
        cz = (k - cx) / 200,
        t = tile(cx >> 1, cz >> 1);
      let c = { lod: 0, data: { blocks: [], walks: [], extra: {} } };
      if (t) {
        const r = buildCell(tileView(t, 0, (cx & 1) + 2 * (cz & 1), world.archetypes), L, reg, { pack: () => null });
        c.data = { blocks: r.blocks, walks: r.walks, extra: r.extra };
      }
      C.set(k, c);
      cb('show', c);
    }
  for (const l of app.landmarks.list)
    if (!M.has(l.id) && hypot(x - l.x, z - l.z) < hypot(l.w, l.d) / 2 + 120) {
      const r = await buildLandmark(l, 0),
        g = {
          children: Object.entries(r.meshes)
            .filter(([n]) => n === 'city' || n === 'ground')
            .map(([name, m]) => ({
              isMesh: true,
              name,
              geometry: { index: { array: m.idx }, attributes: { position: { array: m.pos } } },
            })),
        };
      M.set(l.id, 1);
      app.landmarks.items.push({ l, lod: [g] });
    }
}
const W = () => walk.world,
  F = [];
/** Puts the robot down at a point, on the surface nearest to y. */
async function put(x, y, z) {
  await around(x, z);
  await W().need(x, z, 230);
  W().around(x, z);
  for (let i = 0; i < 4000 && !W().prepare(x, z); i++);
  if (!walk.active) {
    fire('keydown', {});
    await walk.enter(x, z, { yaw: 0 });
    await around(x, z);
    await W().need(x, z, 230);
    W().around(x, z);
  }
  const b = walk.position;
  b.x = x;
  b.z = z;
  W().floors(x, z, F);
  let h = null;
  for (let i = 0; i < F.length; i += 2) if (h === null || abs(F[i] - y) < abs(h - y)) h = F[i];
  b.y = h ?? y;
  walk.update(1 / 30);
  return h;
}
const face = (dx, dz) => {
  let d = atan2(-dx, -dz) + walk.yaw * (PI / 180);
  d -= Math.round(d / (2 * PI)) * 2 * PI;
  fire('pointermove', { movementX: -d / (0.0022 * (62 / 60)), movementY: 0 });
};
/** What is in the way in front of a stuck walker? */
function why(dx, dz) {
  const b = walk.position,
    w = W(),
    out = [];
  let block = null;
  for (const d of [0.35, 0.6, 0.9])
    w.blocks(b.x + dx * d, b.z + dz * d, 0.32, (q) => {
      if (b.y + 1.7 < q.y0 || b.y + 0.45 > q.y1) return;
      if (!block) block = `${q.yard ? 'lot' : q.lot ? 'lotbox' : 'block'} ${(q.y1 - b.y).toFixed(1)}`;
    });
  if (block) return block;
  for (const d of [0.3, 0.6, 0.9]) {
    let wall = false;
    w.walls(b.x + dx * d, b.z + dz * d, b.y, () => {
      wall = true;
    });
    if (wall) return 'landmark';
  }
  let up = 1e9,
    down = -1e9;
  for (const d of [0.4, 0.7, 1]) {
    w.floors(b.x + dx * d, b.z + dz * d, F);
    for (let i = 0; i < F.length; i += 2) {
      const h = F[i] - b.y;
      if (h > 0.45 && h < up && h < 3) up = h;
      if (h <= 0.45 && h > down) down = h;
    }
    out.push(down);
  }
  const wl = w.water(b.x + dx * 0.7, b.z + dz * 0.7);
  if (wl !== null && wl > b.y + down + 0.3) return 'water';
  if (down < -0.6) return up < 3 ? `step up ${up.toFixed(1)}` : `drop ${down < -50 ? '?' : (-down).toFixed(1)}`;
  if (up < 3) return `step up ${up.toFixed(1)}`;
  return 'narrow';
}
/** Walks a route [[x, y, z], ...]; returns the places where it does not get on: { x, y, z, why, s } and how often it had to climb. */
export async function follow(P, { tol = 0.7 } = {}) {
  const hit = [];
  let len = 0,
    hop = 0;
  await put(...P[0]);
  fire('keydown', { code: 'KeyW' });
  const b = walk.position;
  let next = 1,
    idle = 0,
    best = 1e9,
    was = b.y,
    cell = 0;
  while (next < P.length) {
    const p = P[next];
    let dx = p[0] - b.x,
      dz = p[2] - b.z,
      d = hypot(dx, dz);
    if (d < tol) {
      len += hypot(p[0] - P[next - 1][0], p[2] - P[next - 1][2]);
      next++;
      best = 1e9;
      idle = 0;
      continue;
    }
    dx /= d;
    dz /= d;
    if (++cell % 60 === 0) {
      await around(b.x, b.z);
      await W().need(b.x, b.z, 230);
    }
    face(dx, dz);
    walk.update(1 / 30);
    if (abs(b.y - was) > 0.12 && idle > 8) {
      hop++;
      idle = 0;
    }
    was = b.y;
    if (d < best - 0.03) {
      best = d;
      idle = 0;
    } else if (++idle > 75) {
      hit.push({
        x: +b.x.toFixed(2),
        y: +b.y.toFixed(2),
        z: +b.z.toFixed(2),
        why: why(dx, dz),
        to: [+dx.toFixed(2), +dz.toFixed(2)],
        s: next,
      });
      do next++;
      while (next < P.length - 1 && hypot(P[next][0] - b.x, P[next][2] - b.z) < 3);
      if (next >= P.length) break;
      fire('keyup', { code: 'KeyW' });
      await put(...P[next]);
      fire('keydown', { code: 'KeyW' });
      next++;
      best = 1e9;
      idle = 0;
      was = b.y;
    }
  }
  fire('keyup', { code: 'KeyW' });
  return { hit, hop, len };
}

// ---------------------------------------------------------------- routes
const SOFT = 'LNKBO',
  stations = (r) => {
    const p = r.p,
      o = [],
      n = r.t === 'D' ? 6 : 8;
    for (let i = 0; i + n - 1 < p.length; i += n) {
      const a = p[i + 2] / 1000,
        q = {
          x: r.x + p[i] / 100,
          z: r.z + p[i + 1] / 100,
          nx: cos(a),
          nz: sin(a),
          y: p[i + (n === 6 ? 3 : 5)] / 100,
          B: n === 6 ? 0 : p[i + 6] / 100,
        };
      o.push(q);
    }
    return o;
  };
const point = (q, r) => {
  const e = r.t === 'D' ? 0 : min(max(1, q.B * 0.5), q.B - 0.4);
  return [q.x + q.nx * e, q.y, q.z + q.nz * e];
};
export async function job({ i, j, kind }) {
  const t = tile(i, j);
  if (!t) return null;
  const out = { k: `${i}_${j}`, kind, n: 0, len: 0, hop: 0, hit: [] },
    go = async (P, tag) => {
      if (P.length < 2) return;
      for (const Q of [P, P.slice().reverse()]) {
        const r = await follow(Q);
        out.n++;
        out.len += r.len;
        out.hop += r.hop;
        for (const h of r.hit) out.hit.push({ ...h, tag });
      }
    };
  if (kind === 'shore') {
    const near = [];
    for (let b = -1; b < 2; b++)
      for (let a = -1; a < 2; a++)
        for (const r of tile(i + a, j + b)?.meta.wfront || [])
          if (r.p && !SOFT.includes(r.t)) {
            const s = stations(r);
            if (s.length > 1) near.push({ r, s });
          }
    for (const r of t.meta.wfront || []) {
      if (!r.p || SOFT.includes(r.t)) continue;
      const s = stations(r);
      if (s.length < 2 || (r.t !== 'D' && min(...s.map((q) => q.B)) < 1.5) || (r.t === 'Q' && r.e)) continue;
      const P = s.map((q) => point(q, r)),
        e = s[s.length - 1];
      let n = null,
        bd = 6;
      for (const c of near) {
        if (c.r === r || (c.r.x === r.x && c.r.z === r.z && c.r.o === r.o)) continue;
        const d = hypot(c.s[0].x - e.x, c.s[0].z - e.z);
        if (d < bd && (c.r.t === 'D') === (r.t === 'D') && (c.r.t === 'D' || min(c.s[0].B, c.s[1].B) > 1.5)) {
          bd = d;
          n = c;
        }
      }
      if (n) for (const q of n.s.slice(0, 3)) P.push(point(q, n.r));
      await go(P, `${r.t}${r.q}`);
    }
  } else
    for (const e of t.meta.edges) {
      if (!e.p || e.st === 'T' || e.st === 'U' || e.cls <= R.RAMP) continue;
      let l = 0;
      for (let k = 1; k < e.p.length; k++) l += hypot(e.p[k][0] - e.p[k - 1][0], e.p[k][2] - e.p[k - 1][2]);
      const a0 = (e.ta || 0) + 0.6,
        b0 = l - (e.tb || 0) - 0.6;
      if (b0 - a0 < 4) continue;
      const ped = e.cls === R.PEDESTRIAN || e.cls === R.STAIR;
      for (const sd of ped ? [0] : [1, -1]) {
        const sw = sd > 0 ? e.swL || 0 : e.swR || 0;
        if (!ped && sw < 1.2) continue;
        const off = ped ? 0 : sd * (e.w / 2 + sw * 0.62),
          P = [];
        let s = 0;
        for (let k = 1; k < e.p.length; k++) {
          const a = e.p[k - 1],
            b = e.p[k],
            q = hypot(b[0] - a[0], b[2] - a[2]) || 1e-6,
            ux = (b[0] - a[0]) / q,
            uz = (b[2] - a[2]) / q;
          for (const v of [max(0, a0 - s), min(q, b0 - s)]) {
            if (v < 0 || v > q || s + v < a0 - 0.01 || s + v > b0 + 0.01) continue;
            P.push([a[0] + ux * v + uz * off, a[1] + ((b[1] - a[1]) * v) / q + 0.15, a[2] + uz * v - ux * off]);
          }
          s += q;
        }
        const Q = P.filter((p, n) => !n || hypot(p[0] - P[n - 1][0], p[2] - P[n - 1][2]) > 0.8);
        await go(Q, `${ped ? (e.cls === R.STAIR ? 'stair' : 'ped') : 'walk'}${e.id}`);
      }
    }
  return out;
}
