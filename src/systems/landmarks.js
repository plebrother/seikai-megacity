// Landmarks: src/landmarks/<id>.js. The far version is always present, the near one is loaded when the camera comes close and given back when it has gone.
import * as THREE from 'three';
const NEAR = { seikai_tower: 900, sky_spire: 900 }; // lattice towers: the far version draws fewer thin bars and is calmer from a distance
export async function create(app) {
  const list = await app.json('landmarks.json'),
    g = new THREE.Group();
  g.name = 'landmarks';
  app.scene.add(g);
  let busy = 0;
  const it = list.map((l) => ({ l, lod: [null, null], req: [false, false], near: false, show: null, sw: null }));
  const load = (q, k) => {
    q.req[k] = true;
    busy++;
    app.pool
      .request({ type: 'landmark', landmark: q.l, lod: k }, k ? 0 : 50)
      .promise.then((r) => {
        const o = app.tiles.toGroup(r, 0, 0, k);
        o.position.set(q.l.x, q.l.y, q.l.z);
        o.rotation.y = q.l.yaw;
        o.visible = false;
        o.name = 'landmark:' + q.l.id;
        q.lod[k] = o;
        g.add(o);
      })
      .catch(() => {})
      .finally(() => busy--);
  };
  const drop = (q) => {
    const o = q.lod[0];
    q.lod[0] = null;
    q.req[0] = false;
    g.remove(o);
    for (const m of o.children) {
      if (m.isInstancedMesh) m.dispose();
      else m.geometry?.dispose();
    }
  }; // instances share their geometry with the whole city
  return {
    list,
    items: it,
    pending: () => busy,
    update() {
      const c = app.camera.position,
        s = app.tiles.scale;
      for (const q of it) {
        const d = Math.hypot(c.x - q.l.x, c.z - q.l.z, Math.max(0, c.y - q.l.y - q.l.h)) - Math.max(q.l.w, q.l.d) / 2,
          r = (NEAR[q.l.id] || 1400) * s;
        q.near = d < r * (q.near ? 1.06 : 1); // a little slack, so that nothing flips at the border
        if (!q.req[1]) load(q, 1);
        if (q.near && !q.req[0]) load(q, 0);
        if (q.sw) {
          if (q.sw[0].visible || !q.sw[1].visible) continue;
          q.sw = null;
        } // the last change is still under way
        const want = q.near && q.lod[0] ? 0 : q.lod[1] ? 1 : null;
        if (want !== null && want !== q.show) {
          if (q.show === null) q.lod[want].visible = true;
          else app.tiles.swap(...(q.sw = [q.lod[q.show], q.lod[want]]));
          q.show = want;
        } // one level fades into the other
        if (q.lod[0] && q.show === 1 && !q.sw && d > r * 1.7 + 400 && q.l.id !== 'ferris_park') drop(q);
      }
    },
  }; // the rides of the park hold on to their parts
}
