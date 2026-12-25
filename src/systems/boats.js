// Ship traffic on the bay, the rivers, canals and ponds. Where everything lies and sails is planned at start from the data by boats.routes.js
// (a few milliseconds per frame), boats.sim.js moves the vessels, boats.draw.js draws them. Checked by verify/boats.mjs.
//   app.boats.list            vessels: { prop, x, y, z, h (yaw, bow = +z), w (speed m/s), L, B, leg }
//   app.boats.pick(prop)      nearest vessel of a kind to the camera (any kind when left out), for tours and rides
import { G } from '../engine/globals.js';
import { planBoats } from './boats.routes.js';
import { Traffic } from './boats.sim.js';
import { Fleet, Lights } from './boats.draw.js';

const PLAN_MS = 4,
  BUILD_MS = 5,
  STEP = 0.25,
  SHIFT = 600,
  SLOTS = 64,
  WAKE = 6000,
  SWING = 0.16;
/** Ships at anchor swing together: the wind goes round a little in about twenty minutes. */
const veer = (time) => SWING * (Math.sin(time / 190) * 0.7 + Math.sin(time / 71 + 1.3) * 0.3);
export async function create(app) {
  const defs = app.props?.defs,
    field = app.water?.field;
  if (!defs?.has?.('boat_tug') || !field || !app.coarse) {
    console.warn('[boats] needs the props, the water system and the height map');
    return { list: [], update() {} };
  }
  const get = (n) => app.json(n).catch(() => null),
    [rivers, main, rail, small, harbour] = await Promise.all([
      get('rivers.json'),
      get('majors.json'),
      get('rail.json'),
      get('bridges.json'),
      get('harbour.json'),
    ]),
    majors = [...(Array.isArray(main) ? main : main?.edges || []), ...(Array.isArray(small) ? small : [])]; // every bridge over water, the small ones too
  const fleet = new Fleet(app.scene, defs, app.materials.city),
    org = fleet.group.position,
    items = [],
    live = [],
    wakes = Array(SLOTS).fill(null),
    near = [],
    hex = new Map();
  let plan = planBoats({ field, ground: app.coarse, rivers, majors, rail, defs, harbour }),
    sim = null,
    pairs = [],
    lights = null,
    age = 1e9,
    lens = 0,
    ms = 0;
  const seen = { x: 1e9, y: 0, z: 0 };
  const tintOf = (d, seed) => {
    const t = d.tint?.length ? d.tint[seed % d.tint.length] : 0xffffff;
    if (!hex.has(t)) hex.set(t, [(t >> 16) / 255, ((t >> 8) & 255) / 255, (t & 255) / 255]);
    return hex.get(t);
  }; // sRGB like the vertex colours

  /** Turns the plan into a flat list of things to draw. v: moving vessel, sway: floats, solid: stands on the ground. */
  function settle(P) {
    for (const w of P.warnings) console.info('[boats]', w);
    sim = new Traffic(P.vessels);
    pairs = P.pairs;
    let lamps = 0;
    const add = (id, o, k) => {
      const d = defs.get(id);
      if (!d) return;
      const [w, h, L] = d.size,
        it = {
          id,
          d,
          L,
          r: Math.max(w, h, L),
          x: o.x,
          y: o.y || 0,
          z: o.z,
          h: o.h || 0,
          seed: o.seed || 0,
          tint: tintOf(d, o.seed || 0),
          name: Fleet.names(o.seed || 0),
          v: null,
          float: true,
          sy: 1,
          shear: 0,
          lod: -1,
          b: null,
          i: 0,
          lit: null,
          calm: 1,
          ...k,
        };
      if (id === 'ship_lng') it.name[1] = Fleet.GAS;
      items.push(it);
      fleet.caps.set(id, (fleet.caps.get(id) || 0) + 1);
      lamps += (d.lights?.length || 0) + 1;
    };
    const calm = (x, z) => (field.name(x, z) === 'sea' ? 1 : 0.35);
    for (const v of [...P.vessels, ...pairs.flatMap((p) => p.tugs)])
      add(v.prop, v, { v, lit: 'way', calm: calm(v.x, v.z) });
    for (const s of P.still)
      add(s.id, s, {
        h0: s.h,
        swing: s.swing || 0,
        lit: s.anchor || s.berth ? 'anchor' : null,
        calm: s.berth ? 0.2 : calm(s.x, s.z) * 0.7,
      });
    for (const f of P.fixed) {
      const buoy = f.sway === 1;
      add(f.id, f, { float: buoy, solid: !buoy, shear: f.shear || 0, lit: defs.get(f.id)?.lights ? 'mark' : null });
    }
    lights = new Lights(fleet.group, lamps);
    api.list = P.vessels;
    api.plan = P;
    age = 1e9;
  }
  /** Writes the matrix of an item: heading, slight pitch, roll and heave. */
  function pose(it, time) {
    const v = it.v;
    if (v) {
      it.x = v.x;
      it.y = v.y;
      it.z = v.z;
      it.h = v.h;
    } else if (it.swing) it.h = it.h0 + veer(time);
    const X = it.b.X,
      k = it.i * 16,
      s = Math.sin(it.h),
      c = Math.cos(it.h);
    let roll = 0,
      pitch = 0,
      up = 0;
    if (it.float) {
      const q = it.calm,
        L = it.L,
        w = 6.2832 / (2.1 + Math.sqrt(L) * 0.75),
        p = it.seed % 97;
      roll = (Math.sin(time * w + p) * q * 0.9) / (L + 14);
      pitch = (Math.sin(time * w * 0.77 + p * 1.7) * q * 0.45) / (L + 14);
      up = (Math.sin(time * w * 0.61 + p * 2.3) * q * 1.1) / (L + 12);
    }
    X[k] = c;
    X[k + 1] = roll;
    X[k + 2] = -s;
    X[k + 3] = 0;
    X[k + 4] = -c * roll - s * pitch;
    X[k + 5] = 1;
    X[k + 6] = s * roll - c * pitch;
    X[k + 7] = 0;
    X[k + 8] = s;
    X[k + 9] = pitch - it.shear;
    X[k + 10] = c;
    X[k + 11] = 0;
    X[k + 12] = it.x - org.x;
    X[k + 13] = it.y + up;
    X[k + 14] = it.z - org.z;
    X[k + 15] = 1;
  }
  /** Chooses the level of detail of everything and fills the batches. */
  function sort(cam, zoom, time) {
    const p = cam.position;
    fleet.clear();
    live.length = near.length = 0;
    age = 0;
    seen.x = p.x;
    seen.y = p.y;
    seen.z = p.z;
    lens = zoom;
    if (Math.abs(p.x - org.x) > SHIFT || Math.abs(p.z - org.z) > SHIFT)
      org.set(Math.round(p.x / 500) * 500, 0, Math.round(p.z / 500) * 500);
    for (const it of items) {
      const v = it.v;
      if (v) {
        it.x = v.x;
        it.y = v.y;
        it.z = v.z;
      }
      const d = Math.hypot(it.x - p.x, it.y - p.y, it.z - p.z) * zoom,
        r = it.r,
        keep = 1.07;
      it.dist = d;
      it.b = null;
      if (d > 800 + r * 230) {
        it.lod = -1;
        continue;
      }
      const l0 = 70 + r * 3.4,
        l1 = 280 + r * 15;
      let lod = d < l0 ? 0 : d < l1 ? 1 : 2;
      if (it.lod === 0 && lod === 1 && d < l0 * keep) lod = 0;
      else if (it.lod === 1 && lod === 2 && d < l1 * keep) lod = 1;
      it.lod = lod;
      if (d < 900 && r < 70 && !it.solid) {
        const g = app.ground(it.x, it.z);
        if (g > it.y + 0.5) continue;
      } // the real bank is wider than the map says
      const b = fleet.get(it.id, lod);
      if (!b) continue;
      it.b = b;
      it.i = b.n++;
      const c = it.tint,
        k = it.i * 3;
      b.C[k] = c[0];
      b.C[k + 1] = c[1];
      b.C[k + 2] = c[2];
      if (b.names) {
        b.names.array[it.i * 2] = it.name[0];
        b.names.array[it.i * 2 + 1] = it.name[1];
      }
      pose(it, time);
      if (it.float && (v || d < 420)) live.push(it);
      if (v && v.w > 0.25 && d < WAKE) near.push(v);
    }
    fleet.show();
    if (!app.water?.wake) return;
    if (near.length > SLOTS) {
      near.sort(
        (a, b) => Math.hypot(a.x - p.x, a.z - p.z) / (a.L + 20) - Math.hypot(b.x - p.x, b.z - p.z) / (b.L + 20),
      );
      near.length = SLOTS;
    }
    for (const v of near) v.near = age + 1;
    for (let i = 0; i < SLOTS; i++) {
      const v = wakes[i];
      if (v && !v.near) {
        app.water.wake(i, 0, 0, 0, 0, 0);
        v.wake = -1;
        wakes[i] = null;
      }
    }
    for (const v of near) {
      if (!(v.wake >= 0)) {
        const i = wakes.indexOf(null);
        if (i >= 0) {
          wakes[i] = v;
          v.wake = i;
        }
      }
    }
    for (const v of near) v.near = 0;
  }
  function shine() {
    lights.n = 0;
    const on = G.uLamp.value > 0.02;
    if (on)
      for (const it of items) {
        const L = it.d.lights;
        if (!it.lit || !L || it.dist > 14000 || (it.dist > 3500 && it.L < 60 && it.lit !== 'mark')) continue;
        if (it.lod < 0 && it.lit !== 'mark') continue;
        const s = Math.sin(it.h),
          c = Math.cos(it.h),
          x = it.x - org.x,
          z = it.z - org.z,
          ph = (it.seed % 64) / 64,
          sail = it.lit === 'way' && it.v.w > 0.15;
        for (const l of L) {
          let k = l[3];
          if (it.lit !== 'mark' && !sail) {
            if (k === 1 || k === 2) continue;
            k = 4;
          }
          lights.put(x + c * l[0] + s * l[2], it.y + l[1] + 0.25, z - s * l[0] + c * l[2], s, c, k, ph);
        }
        if (it.d.glow) lights.put(x, it.y + it.d.size[1] * 0.75, z, s, c, it.id === 'boat_yakata' ? 8 : 9, ph);
      }
    lights.show(on);
  }
  const api = {
    list: [],
    group: fleet.group,
    get ms() {
      return ms;
    },
    pending: () => (plan ? 1 : 0) + fleet.want.length,
    pick(prop) {
      const p = app.camera.position;
      let best = null,
        d = Infinity;
      for (const v of api.list) {
        if (prop && v.prop !== prop) continue;
        const q = Math.hypot(v.x - p.x, v.z - p.z);
        if (q < d) {
          d = q;
          best = v;
        }
      }
      return best;
    },
    update(dt, time) {
      const t0 = performance.now();
      if (plan) {
        try {
          let r;
          do r = plan.next();
          while (!r.done && performance.now() - t0 < PLAN_MS);
          if (r.done) {
            plan = null;
            settle(r.value);
          }
        } catch (e) {
          plan = null;
          console.error('[boats]', e);
        }
        return;
      }
      if (!sim) return;
      if (dt > 0)
        for (let t = Math.min(dt, 2); t > 0; t -= STEP) {
          const d = Math.min(t, STEP);
          sim.update(d);
          for (const p of pairs) p.update(d);
        }
      const cam = app.camera,
        p = cam.position,
        zoom = Math.tan((cam.fov * Math.PI) / 360) / 0.4663,
        had = fleet.want.length;
      if (had) fleet.work(BUILD_MS);
      age += dt;
      const move = Math.abs(p.x - seen.x) + Math.abs(p.y - seen.y) + Math.abs(p.z - seen.z);
      if (age > 0.4 || had || move > 12 || Math.abs(zoom - lens) > 0.02) sort(cam, zoom, time);
      else if (dt > 0) {
        for (const it of live) pose(it, time);
        fleet.move(live);
      }
      if (app.water?.wake)
        for (let i = 0; i < SLOTS; i++) {
          const v = wakes[i];
          if (v) app.water.wake(i, v.x, v.z, v.h, v.w, v.L);
        }
      shine();
      ms += (performance.now() - t0 - ms) * 0.05;
    },
  };
  return api;
}
