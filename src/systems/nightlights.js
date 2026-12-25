// The city after dark, as far as it is not in the streamed tiles.
//   app.materials.glow       material of the mesh bucket 'glow' (src/layers/night.js, night.kit.js)
//   nightlights.far.js       lamps of the expressways and sparks of the street grid outside the tiles
//   nightlights.marks.js     obstacle lights, lighthouse, floodlit landmarks, glow above the centres
// Nothing here is drawn while the lamps are off (uLamp = 0): materials and meshes are switched to invisible, not only dark.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { DISTRICTS } from '../../plan/masterplan.js';
import { makeGlowMaterial } from './nightlights.glow.js';
import { majorLamps, streetSparks } from './nightlights.far.js';
import { Beacons, Floods, lighthouse, skyGlow, yardLamps, wharfLamps } from './nightlights.marks.js';

const SKY = {
  1: [5200, 0.06],
  15: [3600, 0.04],
  16: [3800, 0.045],
  56: [3000, 0.04],
  41: [3000, 0.03],
  39: [4200, 0.035],
}; // district: radius, strength
export async function create(app) {
  const glow = (app.materials.glow = makeGlowMaterial()),
    group = new THREE.Group();
  group.name = 'nightlights';
  app.scene.add(group);
  glow.visible = false;
  const s = {
      group,
      busy: 0,
      always: [],
      beacons: new Beacons(app, group),
      floods: new Floods(),
      pending: () => s.busy,
    },
    add = (m) => {
      if (m) {
        s.always.push(m);
        group.add(m);
      }
    };
  const job = (p) => {
    s.busy++;
    p.catch((e) => console.error('[nightlights]', e)).finally(() => s.busy--);
  };
  if (app.tiles) {
    // a page without the city needs only the material
    add(
      skyGlow(
        DISTRICTS.filter((d) => SKY[d.id]).map((d) => [d.x, d.z, ...SKY[d.id]]),
        (x, z) => app.coarse?.at(x, z) ?? 0,
      ),
    );
    if (G.uGround.value) streetSparks().forEach(add);
    job(app.json('majors.json').then((m) => add(majorLamps(m))));
    job(
      app
        .json('mainroads.json')
        .then((m) => add(majorLamps(m)))
        .catch(() => {}),
    );
    job(
      app
        .json('harbour.json')
        .then((m) => add(wharfLamps(m)))
        .catch(() => {}),
    );
    job(new Promise((r) => setTimeout(r, 0)).then(() => s.beacons.load()));
  }
  let house = false;
  const yards = new Set();
  s.update = () => {
    const on = G.uLamp.value > 0.003;
    glow.visible = on;
    for (const m of s.always) m.visible = on;
    for (const m of s.floods.mats) m.visible = on;
    for (const q of app.landmarks?.items || []) {
      if (!house && q.l.id === 'lighthouse') {
        house = true;
        add(lighthouse(q.l));
      }
      if (!yards.has(q.l.id)) {
        yards.add(q.l.id);
        add(yardLamps(q.l));
      }
      const a = q.lod?.[0],
        b = q.lod?.[1];
      if (b) {
        s.floods.add(q, b);
        s.beacons.landmark(q, b);
      }
      if (a) s.floods.add(q, a);
    }
    if (s.beacons.dirty && !s.busy) {
      s.beacons.dirty = false;
      s.beacons.build();
    }
    if (s.beacons.mesh) s.beacons.mesh.visible = on;
  };
  return s;
}
