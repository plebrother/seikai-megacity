// People in the streets around the camera (radius 350 m, up to 3000).
//   pedestrians-worker.js + -nav.js   walking network from the tile files and the streamed cells (sidewalks, crossings, stairs, decks, parks)
//   pedestrians-sim.js                the crowd itself: ways, signals, avoidance, groups, benches, queues
//   pedestrians-material.js           shader that poses and colours the figures of src/props/people.js
// API: app.pedestrians.stats(), .onCrossing(node, arm) -> somebody on the roadway of that crossing (the cars ask), .rain (0..1, null: from app.weather / G.uWet),
//      .demand (1 = normal number of people), .visible, .nearest(x, z, r) -> { x, y, z, type } | null
import * as THREE from 'three';
import { TILE, TILES } from '../../core/constants.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { toGeometry } from '../materials/city.js';
import { PEOPLE, UMBRELLA, SHADOWS, SK, ARMS, buildPerson, buildUmbrella } from '../props/people.js';
import { Crowd } from './pedestrians-sim.js';
import { makePeopleMaterial, TEX_W } from './pedestrians-material.js';

const CAP = 3000,
  RADIUS = 350,
  NEAR = 52,
  SHADOW = 150,
  TYPES = PEOPLE.length + 1,
  UMB = PEOPLE.length,
  HALF = (TILES * TILE) / 2,
  LINES = Math.ceil((CAP * 2) / 64);
const { hypot, max, min, sin, cos, floor } = Math;
const mesh = (f) => {
  const mb = new MeshBuilder(2048);
  f(mb);
  return toGeometry(mb.finish());
};

export async function create(app) {
  const crowd = new Crowd({ cap: CAP, radius: RADIUS }),
    data = new Float32Array(TEX_W * LINES * 4),
    tex = new THREE.DataTexture(data, TEX_W, LINES, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  const mat = makePeopleMaterial(tex),
    group = new THREE.Group();
  group.name = 'pedestrians';
  app.scene.add(group);
  // --- one mesh per type and level of detail
  const meshes = [];
  for (let l = 0; l < 2; l++)
    for (let t = 0; t < TYPES; t++) {
      const src = mesh((mb) => (t === UMB ? buildUmbrella(mb, l) : buildPerson(mb, PEOPLE[t], l))),
        g = new THREE.InstancedBufferGeometry();
      g.index = src.index;
      Object.assign(g.attributes, src.attributes);
      g.instanceCount = 0;
      const m = new THREE.Mesh(g, mat);
      m.name = (t === UMB ? UMBRELLA : PEOPLE[t]).id + '_' + l;
      m.frustumCulled = false;
      m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false;
      m.visible = false;
      group.add(m);
      meshes.push(m);
    }
  // --- shadows: slim solid shapes that only the shadow cameras see
  const none = new THREE.MeshBasicMaterial(),
    proxy = (key, n) => {
      const m = new THREE.InstancedMesh(mesh(SHADOWS[key]), none, n);
      m.name = 'shadow_' + key;
      m.layers.set(1);
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.count = 0;
      m.visible = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.add(m);
      return m;
    };
  const sh = {
      body: proxy('body', CAP),
      leg: proxy('leg', CAP * 2),
      skirt: proxy('skirt', CAP),
      cart: proxy('cart', 200),
      trolley: proxy('trolley', 400),
      dog: proxy('dog', 200),
      umbrella: proxy('umbrella', CAP),
    },
    shList = Object.values(sh),
    extra = PEOPLE.map((T) =>
      T.items.includes('stroller')
        ? sh.cart
        : T.items.includes('suitcase') || T.items.includes('cart')
          ? sh.trolley
          : T.items.includes('dog')
            ? sh.dog
            : null,
    );
  /** Instance matrix: turned by yaw, inner rotation a about x, scale k (kx, kz in the plane). */
  const place = (m, x, y, z, c, s, a, k, kx = k) => {
    if (m.count >= m.instanceMatrix.count) return;
    const e = m.instanceMatrix.array,
      o = m.count++ * 16,
      ca = cos(a),
      sa = sin(a);
    e[o] = c * kx;
    e[o + 1] = 0;
    e[o + 2] = -s * kx;
    e[o + 4] = -s * sa * k;
    e[o + 5] = ca * k;
    e[o + 6] = -c * sa * k;
    e[o + 8] = s * ca * kx;
    e[o + 9] = sa * kx;
    e[o + 10] = c * ca * kx;
    e[o + 12] = x;
    e[o + 13] = y;
    e[o + 14] = z;
    e[o + 15] = 1;
  };

  // --- network: tiles around the camera are asked for, cells hand in what stands on them
  const worker = new Worker(new URL('./pedestrians-worker.js', import.meta.url), { type: 'module' }),
    tiles = new Map(),
    cells = new Map(),
    errors = [];
  let open = 0,
    sweep = 0;
  worker.postMessage({
    type: 'init',
    base: new URL(app.base, location.href).href,
    fallback: app.fallback ? new URL(app.fallback, location.href).href : null,
    present: app.tiles?.present || null,
  });
  worker.onmessage = ({ data: r }) => {
    open--;
    if (r.error && errors.length < 20) {
      errors.push(r.error);
      console.error('[pedestrians]', r.error);
    }
    const t = tiles.get(r.key);
    if (!t || r.id !== t.id) return;
    if (r.type === 'tile') {
      t.ready = true;
      crowd.addTile(r.key, r.links, r.joins);
    } else if (!r.none) crowd.addCell(r.key, r);
  };
  worker.onerror = (e) => {
    open = 0;
    errors.push(e.message || 'worker failed');
  };
  const send = (t, q, c) => {
    if (t.done & (1 << q)) return;
    t.done |= 1 << q;
    const d = c.data,
      ox = c.tx * TILE - HALF,
      oz = c.tz * TILE - HALF,
      box = [],
      seats = [];
    for (const b of d.blocks || [])
      if (Number.isFinite(b.x + b.z + b.w + b.d + b.y0 + b.y1)) box.push(b.x, b.z, b.yaw || 0, b.w, b.d, b.y0, b.y1);
    for (const [id, h] of [
      ['bench', 0.42],
      ['bench_stone', 0.49],
    ]) {
      const a = d.inst?.[id];
      for (let o = 0; a && o < a.length; o += 6) {
        const w = a[o + 3];
        for (const u of [-0.45, 0.42])
          seats.push(a[o] + ox + cos(w) * u, a[o + 1] - (0.45 - h), a[o + 2] + oz - sin(w) * u, w);
      }
    }
    const stops = (d.extra?.busstops || []).map((s) => ({
        x: s.x,
        z: s.z,
        edge: s.edge,
        side: s.side,
        big: !!s.shelter,
      })),
      m = {
        type: 'cell',
        id: t.id,
        tx: c.tx,
        tz: c.tz,
        q,
        walks: d.walks || [],
        box: Float64Array.from(box),
        seats: Float64Array.from(seats),
        stops,
      };
    open++;
    worker.postMessage(m, [m.box.buffer, m.seats.buffer]);
  };
  app.tiles?.onCell?.((ev, c) => {
    if (c.lod !== 0 || !c.data) return;
    const k = (c.tz * TILES + c.tx) * 4 + c.q;
    if (ev !== 'show') {
      cells.delete(k);
      return;
    }
    cells.set(k, c);
    const t = tiles.get(c.tz * TILES + c.tx);
    if (t) send(t, c.q, c);
  });
  let serial = 1;
  const stream = (x, z) => {
    const far = (k, m) => {
      const tx = k % TILES,
        tz = (k - tx) / TILES,
        x0 = tx * TILE - HALF,
        z0 = tz * TILE - HALF;
      return hypot(max(x0 - x, 0, x - x0 - TILE), max(z0 - z, 0, z - z0 - TILE)) > m;
    };
    for (const k of tiles.keys())
      if (far(k, RADIUS + 190)) {
        tiles.delete(k);
        crowd.dropTile(k);
      }
    const a = floor((x + HALF) / TILE),
      b = floor((z + HALF) / TILE);
    for (let j = b - 1; j <= b + 1; j++)
      for (let i = a - 1; i <= a + 1; i++) {
        const k = j * TILES + i;
        if (
          i < 0 ||
          j < 0 ||
          i >= TILES ||
          j >= TILES ||
          tiles.has(k) ||
          far(k, RADIUS + 40) ||
          (app.tiles?.present && !app.tiles.present.has(k))
        )
          continue;
        const t = { id: serial++, done: 0, ready: false };
        tiles.set(k, t);
        open++;
        worker.postMessage({ type: 'tile', id: t.id, tx: i, tz: j });
        for (let q = 0; q < 4; q++) {
          const c = cells.get(k * 4 + q);
          if (c?.data) send(t, q, c);
        }
      }
  };

  const count = new Int32Array(TYPES * 2),
    start = new Int32Array(TYPES * 2),
    slot = new Int16Array(CAP),
    vis = new Int16Array(CAP),
    lodOf = new Uint8Array(CAP),
    dir = new THREE.Vector3(),
    O = mat.uniforms.uOrigin.value;
  let simMs = 0,
    ms = 0,
    drawn = 0,
    tris = 0,
    idle = true,
    alt = 0,
    wasOff = true;
  function draw(cam) {
    const C = crowd,
      A = C.alive,
      cx = cam.position.x,
      cy = cam.position.y,
      cz = cam.position.z;
    cam.getWorldDirection(dir);
    const tan = Math.tan((cam.fov * Math.PI) / 360) * hypot(1, cam.aspect),
      ca = 1 / hypot(1, tan),
      sa = tan * ca;
    O.set(Math.round(cx / 16) * 16, 0, Math.round(cz / 16) * 16);
    count.fill(0);
    drawn = tris = 0;
    for (const m of shList) m.count = 0;
    const X = C.x,
      Y = C.y,
      Z = C.z,
      F = C.fade,
      U = C.umb,
      ty = C.type;
    let nv = 0;
    for (let i = 0; i < CAP; i++) {
      if (!A[i] || F[i] <= 0) continue;
      const dx = X[i] - cx,
        dy = Y[i] + 0.9 - cy,
        dz = Z[i] - cz,
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > RADIUS * RADIUS) continue;
      const d = Math.sqrt(d2),
        al = dx * dir.x + dy * dir.y + dz * dir.z;
      const pr = Math.sqrt(max(0, d2 - al * al)) * ca - al * sa;
      if (pr > 14) continue;
      if (d < SHADOW) shadow(i, d);
      if (pr > 2.2) continue; // outside the view cone (shadows fall into it from a little further away)
      const l = (lodOf[i] = d > NEAR + (lodOf[i] ? -4 : 4) ? 1 : 0);
      vis[nv++] = i;
      count[(slot[i] = l * TYPES + ty[i])]++;
      if (U[i] > 0.02) count[l * TYPES + UMB]++;
      drawn++;
    }
    let n = 0;
    for (let k = 0; k < meshes.length; k++) {
      const m = meshes[k],
        c = count[k],
        e = m.matrixWorld.elements;
      start[k] = n;
      m.visible = c > 0;
      m.geometry.instanceCount = c;
      e[0] = e[5] = e[10] = n + 1;
      n += c;
      tris += (m.geometry.index.count / 3) * c;
    }
    for (let k = 0; k < nv; k++) {
      const i = vis[k],
        s = slot[i];
      row(start[s]++, i, 0, cx, cy, cz);
      if (U[i] > 0.02) row(start[(s >= TYPES ? TYPES : 0) + UMB]++, i, 1, cx, cy, cz);
    }
    if (n > 0) {
      tex.clearUpdateRanges?.();
      tex.needsUpdate = true;
    }
    for (const m of shList) {
      m.visible = m.count > 0;
      if (m.count) {
        m.instanceMatrix.clearUpdateRanges();
        m.instanceMatrix.addUpdateRange(0, m.count * 16);
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }
  function row(r, i, umb, cx, cy, cz) {
    const C = crowd,
      o = r * 16,
      p = i * 5,
      rim = min(1, max(0, (RADIUS - 6 - hypot(C.x[i] - cx, C.y[i] - cy, C.z[i] - cz)) / 30));
    data[o] = C.x[i] - O.x;
    data[o + 1] = C.y[i];
    data[o + 2] = C.z[i] - O.z;
    data[o + 3] = C.yaw[i];
    data[o + 4] = C.phase[i] % (Math.PI * 200);
    data[o + 5] = C.amp[i];
    data[o + 6] = umb ? C.umb[i] : C.sit[i];
    data[o + 7] = C.umb[i] > 0.02 ? ARMS.UMBRELLA : C.mode[i];
    data[o + 8] = C.pal[p];
    data[o + 9] = C.pal[p + 1];
    data[o + 10] = C.pal[p + 2];
    data[o + 11] = umb ? UMBRELLA.accents[floor(C.seed[i] * 977) % UMBRELLA.accents.length] : C.pal[p + 3];
    data[o + 12] = C.pal[p + 4];
    data[o + 13] = umb ? C.scale[i] * C.k[i] : C.scale[i];
    data[o + 14] = min(C.fade[i], rim);
    data[o + 15] = C.seed[i];
  }
  function shadow(i, d) {
    const C = crowd,
      T = PEOPLE[C.type[i]],
      y = C.yaw[i],
      c = cos(y),
      s = sin(y),
      k = C.k[i] * C.scale[i] * min(1, C.fade[i], (SHADOW - d) / 12);
    if (k < 0.05) return;
    const X = C.x[i],
      Z = C.z[i],
      sit = C.sit[i],
      sw = C.amp[i] * sin(C.phase[i]),
      Y = C.y[i] - 0.9 * k * (1 - cos(sw)) + (0.52 - 0.9 * k) * sit;
    place(sh.body, X, Y, Z, c, s, 0, k);
    if (sit < 0.5 && d > 70) place(sh.skirt, X, C.y[i] - 0.3 * k, Z, c, s, 0, k * 1.32, k * 0.72);
    else if (sit < 0.5) {
      const h = C.y[i] + (SK.hip - 0.9 * (1 - cos(sw))) * k,
        u = 0.075 * k;
      if (T.top === 'kimono' || T.legs === 'long') place(sh.skirt, X, C.y[i] - 0.3 * k, Z, c, s, 0, k * 1.32, k * 0.9);
      else {
        place(sh.leg, X + c * u, h, Z - s * u, c, s, -sw, k);
        place(sh.leg, X - c * u, h, Z + s * u, c, s, sw, k);
        if (T.legs === 'skirt') place(sh.skirt, X, Y, Z, c, s, 0, k);
      }
    }
    if (extra[C.type[i]]) place(extra[C.type[i]], X, C.y[i], Z, c, s, 0, k);
    if (C.umb[i] > 0.4) place(sh.umbrella, X, Y, Z, c, s, 0, k, k * C.umb[i]);
  }

  const S = {
    crowd,
    visible: true,
    rain: null,
    demand: 1,
    update(dt, time) {
      const t0 = performance.now(),
        cam = app.camera,
        p = cam.position;
      alt = p.y - (app.ground?.(p.x, p.z) ?? 0);
      const off = !this.visible || !(alt < RADIUS + 60);
      if (off) {
        if (!wasOff) {
          group.visible = false;
          wasOff = true;
        }
        return;
      }
      if (wasOff) {
        wasOff = false;
        group.visible = true;
        crowd.warm = max(crowd.warm, 1.2);
      }
      if (sweep-- <= 0 || app.viewChanged) {
        sweep = 12;
        stream(p.x, p.z);
      }
      cam.getWorldDirection(dir);
      const l = hypot(dir.x, dir.z),
        tan = Math.tan((cam.fov * Math.PI) / 360) * cam.aspect,
        cone = l > 0.5 ? cos(min(1.5, Math.atan(tan / l) + 0.1)) : -1;
      crowd.view(p.x, p.y, p.z, l > 1e-3 ? dir.x / l : 0, l > 1e-3 ? dir.z / l : -1, cone);
      const loading = open > 0 || crowd.links.size === 0;
      if (loading && crowd.warm > 0) crowd.warm = max(crowd.warm, 0.5);
      crowd.hour = app.tod?.hour ?? 12.6;
      crowd.rain = this.rain ?? app.weather?.rain ?? app.G.uWet.value;
      crowd.demand = this.demand;
      crowd.update(dt, time % 3600);
      const t1 = performance.now();
      draw(cam);
      const t2 = performance.now();
      simMs += (t1 - t0 - simMs) * 0.05;
      ms += (t2 - t0 - ms) * 0.05;
      idle = open <= 0;
    },
    pending: () => (wasOff ? 0 : max(0, open) + (crowd.warm > 0.3 && !idle ? 1 : 0)),
    onCrossing: (node, arm) => crowd.onCrossing(node, arm),
    nearest(x, z, r = 3) {
      let b = -1,
        bd = r * r;
      for (let i = 0; i < CAP; i++)
        if (crowd.alive[i]) {
          const d = (crowd.x[i] - x) ** 2 + (crowd.z[i] - z) ** 2;
          if (d < bd) {
            bd = d;
            b = i;
          }
        }
      return b < 0 ? null : { x: crowd.x[b], y: crowd.y[b], z: crowd.z[b], type: PEOPLE[crowd.type[b]].zh };
    },
    stats: () => ({
      people: crowd.count,
      drawn,
      tris: Math.round(tris),
      draws: meshes.filter((m) => m.visible).length,
      links: crowd.links.size,
      tiles: tiles.size,
      seats: crowd.seats.length,
      queues: crowd.queues.length,
      sitting: crowd.state.reduce((s, v, i) => s + (crowd.alive[i] && v === 3 ? 1 : 0), 0),
      ms: +ms.toFixed(3),
      simMs: +simMs.toFixed(3),
      ...crowd.log,
      errors,
    }),
  };
  app.traffic?.yieldTo?.(S.onCrossing);
  return S;
}
