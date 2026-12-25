// Moves the rides of 虹岛乐园: Ferris wheel with level cabins, carousel, wave swinger, tea cups, planes, coaster trains and log boats.
// The landmark draws those parts as separate static meshes (buckets ferris_*). Rotating parts are turned in place; cabins and trains
// are hidden and replaced by instances, so nothing exists twice. Without this system the park is simply at rest.
import { toGeometry } from '../materials/city.js';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { Rng } from '../../core/rng.js';
import { WHEEL, SPIN, TRAINS, tracks, buildCabin, buildCar, cabinHue } from '../landmarks/ferris_park.js';
const TAU = Math.PI * 2;
/** Flat arrays for a track plus the time at which a train passes every frame. */
function schedule(F, kind) {
  const n = F.length,
    m = new Float32Array(n * 12),
    step = F.len / n,
    y = F.map((f) => f.p[1]),
    top = y.indexOf(Math.max(...y)),
    V = new Float64Array(n);
  F.forEach((f, i) => m.set([...f.s, ...f.u, ...f.t, ...f.p], i * 12));
  const log = kind === 'flume',
    at = kind === 'steel' ? [104, 72] : kind === 'wood' ? [70, -82] : [-108, 31];
  let s0 = 0,
    best = 1e9;
  F.forEach((f, i) => {
    const d = Math.hypot(f.p[0] - at[0], f.p[2] - at[1]);
    if (d < best) {
      best = d;
      s0 = i;
    }
  });
  for (let i = 0; i < n; i++) {
    const rise = F[i].t[1],
      before = (top - i + n) % n < (top - s0 + n) % n;
    V[i] = log ? (rise < -0.25 ? 11 : 2.4) : before ? 4 : Math.sqrt(Math.max(12, 17 * (y[top] - y[i]) + 9));
    const ds = Math.min((i - s0 + n) % n, (s0 - i + n) % n) * step;
    if (ds < 26) V[i] = Math.min(V[i], 1.6 + ds * 0.35);
  }
  for (let k = 0; k < 6; k++)
    for (let i = 0; i < n; i++) V[i] = V[i] * 0.5 + (V[(i + 1) % n] + V[(i + n - 1) % n]) * 0.25;
  const T = new Float64Array(n + 1),
    dwell = log ? 6 : 24;
  for (let k = 0; k < n; k++) T[k + 1] = T[k] + step / V[(s0 + k) % n];
  const total = T[n] + dwell;
  return {
    m,
    n,
    len: F.len,
    step,
    total,
    dist(t) {
      t = ((t % total) + total) % total;
      if (t >= T[n]) return s0 * step;
      let a = 0,
        b = n;
      while (b - a > 1) {
        const c = (a + b) >> 1;
        if (T[c] <= t) a = c;
        else b = c;
      }
      return (s0 + a + (t - T[a]) / (T[a + 1] - T[a])) * step;
    },
  };
}
export async function create(app) {
  const T = app.THREE,
    M4 = new T.Matrix4(),
    seen = new Set(),
    parks = [];
  let tick = 0,
    sch = null;
  const geo = (f) => {
      const mb = new MeshBuilder(4096);
      f(mb);
      return toGeometry(mb.finish());
    },
    C = [WHEEL.x, WHEEL.y, WHEEL.z];
  const inst = (g, n, c, r, group) => {
    const o = new T.InstancedMesh(g, app.materials.city, n);
    o.instanceMatrix.setUsage(T.DynamicDrawUsage);
    o.layers.enable(1);
    o.boundingSphere = new T.Sphere(new T.Vector3(...c), r);
    group.add(o);
    return o;
  };
  function attach(group) {
    const by = Object.fromEntries(group.children.map((o) => [o.name, o]));
    if (!by.ferris_wheel) return;
    const near = !!by.ferris_trains,
      k = { group, wheel: by.ferris_wheel, spins: [], cabins: [], trains: [] };
    for (const [n, s] of Object.entries(SPIN)) if (by[n]) k.spins.push({ o: by[n], ...s });
    if (by.ferris_cabins) {
      by.ferris_cabins.visible = false;
      const lod = near ? 0 : 1,
        body = inst(
          geo((mb) => {
            mb.setSeed(90);
            buildCabin(mb, 'body', 0xffffff, lod);
          }),
          WHEEL.n,
          C,
          WHEEL.R + 6,
          group,
        ),
        col = new T.Color();
      for (let i = 0; i < WHEEL.n; i++) body.setColorAt(i, col.setHex(cabinHue(i), T.LinearSRGBColorSpace));
      k.cabins.push(body);
      if (near)
        k.cabins.push(
          inst(
            geo((mb) => {
              mb.setSeed(90);
              buildCabin(mb, 'trim', 0, 0);
            }),
            WHEEL.n,
            C,
            WHEEL.R + 6,
            group,
          ),
        );
    }
    if (near) {
      const F = tracks();
      sch ||= { steel: schedule(F.steel, 'steel'), wood: schedule(F.wood, 'wood'), flume: schedule(F.flume, 'flume') };
      by.ferris_trains.visible = false;
      for (const name of ['steel', 'wood', 'flume']) {
        const L = TRAINS.filter((t) => t.track === name),
          cars = L.reduce((a, t) => a + t.n, 0),
          car = L[0].car,
          r = new Rng(name),
          lead = inst(
            geo((mb) => buildCar(mb, car, true, r)),
            L.length,
            [0, 20, 0],
            280,
            group,
          ),
          rest =
            cars > L.length
              ? inst(
                  geo((mb) => buildCar(mb, car, false, r)),
                  cars - L.length,
                  [0, 20, 0],
                  280,
                  group,
                )
              : null;
        k.trains.push({ s: sch[name], n: L.length, per: L[0].n, gap: L[0].gap, lead, rest });
      }
    }
    parks.push(k);
  }
  function place(o, i, s, d) {
    const q = ((((d % s.len) + s.len) % s.len) / s.len) * s.n,
      a = (Math.floor(q) % s.n) * 12,
      b = ((Math.floor(q) + 1) % s.n) * 12,
      t = q - Math.floor(q),
      m = s.m,
      e = M4.elements,
      v = (k) => m[a + k] + (m[b + k] - m[a + k]) * t;
    e[0] = -v(0);
    e[1] = -v(1);
    e[2] = -v(2);
    e[3] = 0;
    e[4] = v(3);
    e[5] = v(4);
    e[6] = v(5);
    e[7] = 0;
    e[8] = v(6);
    e[9] = v(7);
    e[10] = v(8);
    e[11] = 0;
    e[12] = v(9);
    e[13] = v(10);
    e[14] = v(11);
    e[15] = 1;
    o.setMatrixAt(i, M4);
  }
  return {
    update(dt, time) {
      if (parks.length < 2 && tick++ % 30 === 0)
        for (const o of app.scene.getObjectByName('landmarks')?.children || [])
          if (o.name === 'landmark:ferris_park' && !seen.has(o)) {
            seen.add(o);
            attach(o);
          }
      for (const k of parks) {
        if (!k.group.visible) continue;
        const a = (time / WHEEL.period) * TAU,
          c = Math.cos(a),
          s = Math.sin(a);
        k.wheel.rotation.z = a;
        k.wheel.position.set(C[0] - (c * C[0] - s * C[1]), C[1] - (s * C[0] + c * C[1]), 0);
        for (const o of k.cabins) {
          for (let i = 0; i < WHEEL.n; i++) {
            const b = a + (i / WHEEL.n) * TAU;
            M4.makeTranslation(C[0] + Math.cos(b) * WHEEL.R, C[1] + Math.sin(b) * WHEEL.R, C[2]);
            o.setMatrixAt(i, M4);
          }
          o.instanceMatrix.needsUpdate = true;
        }
        for (const q of k.spins) {
          const b = time * q.speed,
            cb = Math.cos(b),
            sb = Math.sin(b);
          q.o.rotation.y = b;
          q.o.position.set(q.x - (cb * q.x + sb * q.z), 0, q.z - (-sb * q.x + cb * q.z));
        }
        for (const t of k.trains) {
          let j = 0;
          for (let i = 0; i < t.n; i++) {
            const d = t.s.dist(time + 40 + (i * t.s.total) / t.n);
            place(t.lead, i, t.s, d);
            for (let q = 1; q < t.per; q++) place(t.rest, j++, t.s, d - q * t.gap);
          }
          t.lead.instanceMatrix.needsUpdate = true;
          if (t.rest) t.rest.instanceMatrix.needsUpdate = true;
        }
      }
    },
  };
}
