// The figure seen in third person: a young traveller with a backpack, built from a few boxes and tubes and moved by swinging the limbs.
import * as THREE from 'three';
import { MeshBuilder } from '../../core/meshbuilder.js';
import { M } from '../../core/matids.js';
import { toGeometry } from '../materials/city.js';
const HIP = 0.86,
  SHOULDER = 1.36,
  part = (fn) => {
    const mb = new MeshBuilder(256);
    fn(mb);
    return toGeometry(mb.finish());
  };
export class Avatar {
  constructor(app) {
    const mat = app.materials.city,
      g = (this.group = new THREE.Group()),
      add = (geo, x, y, z) => {
        const o = new THREE.Mesh(geo, mat);
        o.position.set(x, y, z);
        o.layers.enable(1);
        g.add(o);
        return o;
      };
    g.name = 'walker';
    g.rotation.order = 'YXZ';
    this.t = 0;
    this.a = 0;
    this.lean = 0;
    this.yaw = null;
    this.body = add(
      part((mb) => {
        mb.use(0x4f7fb8, M.PLAIN).box(-0.17, -0.06, -0.1, 0.17, 0.1, 0.1);
        mb.use(0xf6f1e6, M.PLAIN).box(-0.2, 0.1, -0.115, 0.2, 0.55, 0.115, 'xXYzZ');
        mb.use(0xe8604c, M.PLAIN).box(-0.15, 0.14, -0.27, 0.15, 0.52, -0.115, 'xXyYz');
        mb.use(0xc84c3c, M.PLAIN).box(-0.11, 0.17, -0.31, 0.11, 0.34, -0.27, 'xXyYz');
        mb.use(0xf2cda8, M.PLAIN)
          .box(-0.045, 0.55, -0.045, 0.045, 0.63, 0.045, 'xXzZ')
          .sphere(0, 0.735, 0.01, 0.112, 12, 8);
        mb.use(0x5b4a4e, M.PLAIN).sphere(0, 0.77, -0.022, 0.125, 12, 7);
        mb.use(0xf3c94e, M.PLAIN).cyl(0, 0.815, -0.005, 0.135, 0.075, 12).box(-0.09, 0.812, 0.1, 0.09, 0.835, 0.225);
      }),
      0,
      HIP,
      0,
    );
    const arm = part((mb) => {
        mb.use(0xf6f1e6, M.PLAIN).box(-0.05, -0.24, -0.055, 0.05, 0.03, 0.055);
        mb.use(0xf2cda8, M.PLAIN).box(-0.036, -0.56, -0.04, 0.036, -0.24, 0.04, 'xXyzZ');
      }),
      leg = part((mb) => {
        mb.use(0x4f7fb8, M.PLAIN).box(-0.072, -0.74, -0.08, 0.072, 0, 0.08, 'xXzZ');
        mb.use(0xfaf6ee, M.PLAIN).box(-0.08, -HIP + 0.005, -0.1, 0.08, -0.74, 0.17);
      });
    this.arms = [add(arm, 0.262, SHOULDER, 0), add(arm, -0.262, SHOULDER, 0)];
    this.legs = [add(leg, 0.09, HIP, 0), add(leg, -0.09, HIP, 0)];
    app.scene.add(g);
  }
  /** Feet at (x, y, z), heading yaw (0 = +z), speed in m/s. */
  pose(x, y, z, yaw, speed, h) {
    if (this.yaw === null) this.yaw = yaw;
    const d = yaw - this.yaw;
    this.yaw += (d - Math.round(d / 6.283185307) * 6.283185307) * (1 - Math.exp(-h * 10));
    const run = Math.max(0, Math.min(1, (speed - 2.6) / 4)),
      want = speed > 0.15 ? 0.45 + run * 0.45 : 0,
      w = 1 - Math.exp(-h * 9);
    this.a += (want - this.a) * w;
    this.lean += (run * 0.16 - this.lean) * w;
    this.t += h * Math.min(12, 2.2 + speed * 2.1);
    const s = Math.sin(this.t) * this.a;
    this.group.position.set(x, y + Math.abs(Math.cos(this.t)) * 0.03 * this.a - 0.06 * this.a * this.a, z);
    this.group.rotation.set(this.lean, this.yaw, 0);
    this.legs[0].rotation.x = s;
    this.legs[1].rotation.x = -s;
    this.arms[0].rotation.x = -s * 0.9;
    this.arms[1].rotation.x = s * 0.9;
    this.arms[0].rotation.z = 0.07;
    this.arms[1].rotation.z = -0.07;
  }
}
