// Works in the streets, one per 1.5 km2: gen/stages/80-streetlife.mjs decides where, what is closed and how the traffic passes. Everything stands inside the closed part.
//   k 0: kerb lane of an avenue, 1: half of a two-way street with guards who let the directions through by turns, 2: lane beside the median, 3: building pit of the underground in the middle of an avenue
// lod 0 everything, lod 1 the same shapes without small things, lod 2 only the hoarding and the crane.
import { M } from '../../core/matids.js';
import { Rng } from '../../core/rng.js';
import { beam } from '../props/street.kit.js';
import { letters } from '../props/signs3d.js';
import { Frame, PI } from './roadworks-frame.js';

const ANIMAL = ['monkey', 'rabbit', 'frog', 'panda', 'dolphin'],
  FRESH = 0x6f7480,
  DARK = 0x3b3f52,
  STEEL = 0xa9a29c,
  col = (mb, hex, mat = M.PLAIN, p = 0) => mb.color(hex).mat(mat, p, 0);
export default {
  lods: [0, 1, 2],
  build(t, lod, out) {
    for (const r of Array.isArray(t.meta.roadworks) ? t.meta.roadworks : [])
      if (Number.isFinite(r?.x + r?.z + r?.yaw + r?.L) && t.inCell(r.x, r.z)) {
        const s = new Site(r, lod, out);
        if (r.k === 3) s.pit();
        else if (lod < 2) s.lane();
      }
  },
};

class Site extends Frame {
  constructor(r, lod, out) {
    super(r, out);
    this.lod = lod;
    this.rng = new Rng(r.sd);
    this.mb = out.mesh();
    this.kind = ANIMAL[r.sd % ANIMAL.length];
  }
  /** Row of animal barriers from a0 to a1 at lateral place v, faces to the side of `to` (-1 right, 1 left). */
  bars(a0, a1, v, to = -1) {
    const n = Math.floor((a1 - a0) / 1.6);
    for (let i = 0; i < n; i++) {
      this.inst(
        'rw_bar_' + (i % 7 === 6 ? ANIMAL[(this.r.sd + 2) % 5] : this.kind),
        to < 0 ? a0 + i * 1.6 + 0.2 : a0 + (i + 1) * 1.6 - 0.2,
        v,
        to < 0 ? -PI / 2 : PI / 2,
      );
      if (i % 4 === 2 && this.lod === 0) this.inst('rw_lamp', a0 + i * 1.6 + 1.0, v + (to < 0 ? 0.38 : -0.38), 0);
    }
    if (n) this.block(a0 + n * 0.8, v, n * 1.6, 0.35, 0.95);
  }
  /** Row across the closed part. */
  gate(a, v0, v1, face) {
    const w = v1 - v0,
      n = Math.max(1, Math.floor(w / 1.6));
    for (let i = 0; i < n; i++) {
      const v = v0 + (w - n * 1.6) / 2 + (face > 0 ? i * 1.6 + 0.15 : (i + 1) * 1.6 - 0.15);
      this.inst('rw_bar_' + this.kind, a, v, face > 0 ? 0 : PI);
    }
    this.block(a, (v0 + v1) / 2, 0.35, n * 1.6, 0.95);
  }
  cones(a0, v0, a1, v1, step = 1.5) {
    const l = Math.hypot(a1 - a0, v1 - v0),
      n = Math.max(1, Math.round(l / step));
    for (let i = 0; i <= n; i++)
      if (!this.lod || !(i & 1))
        this.inst(
          i & 1 ? 'rw_cone' : 'rw_cone_lamp',
          a0 + ((a1 - a0) * i) / n,
          v0 + ((v1 - v0) * i) / n,
          this.rng.f(-0.3, 0.3),
        );
  }
  man(id, a, v, turn) {
    if (this.lod === 0) this.inst(id, a, v, turn);
  }

  /** One lane closed: v from r.c (towards the traffic that goes on) to r.t. */
  lane() {
    const { r } = this,
      half = r.k === 1,
      L = r.L / 2,
      flip = r.k === 2,
      w = r.t - r.c,
      wide = w > 3; // flip: the traffic passes on the kerb side
    const near = (d) => (flip ? r.t - d : r.c + d),
      far = (d) => (flip ? r.c + d : r.t - d),
      T = half ? 3.2 : 10,
      a0 = -L + T,
      a1 = L - (half ? 3.2 : 1.2),
      dir = flip ? 1 : -1,
      V = (d0, d1) => [Math.min(near(d0), near(d1)), Math.max(near(d0), near(d1))];
    this.cones(-L + 0.2, far(0.35), a0 - 0.5, near(0.3));
    if (half) this.cones(L - 0.2, far(0.35), a1 + 0.5, near(0.3));
    this.bars(a0, a1, near(0.27), dir);
    const e1 = a1 - 0.2,
      g = V(0.5, w - 0.05);
    if (!half) this.gate(e1 + 0.35, g[0], g[1], 1);
    this.inst('rw_sign_warn', a0 - (half ? 1.2 : 5.6), far(0.62), PI);
    let a = a0 + 0.6;
    if (wide) {
      this.inst(flip ? 'rw_arrow_l' : 'rw_arrow_r', a, near(1.45), PI, 0);
      this.block(a, near(1.45), 1, 1.9, 2.2);
    } else this.inst('rw_lamp', a, near(0.75), 0);
    this.inst('rw_sign_bow', a + 1.3, far(0.62), PI);
    this.inst('rw_sign_info', a1 - 0.9, near(1.25), 0);
    if (half) {
      this.man('rw_guard_wave', a0 - 0.9, near(0.95), PI);
      this.man('rw_guard_hold', a1 + 0.9, near(0.95), 0);
    } else this.man('rw_guard_wave', a0 - 1.4, near(1.0), PI);
    const from = a + (wide ? 2.6 : 2.3),
      to = a1 - 2.0;
    this.work(from, to, near, far, w, wide, dir);
  }
  /** What is being done between a = from and a = to. d of near(d) counts from the edge of the closed part to its far side. */
  work(from, to, near, far, w, wide, dir) {
    const { r, rng, mb, lod } = this,
      room = to - from;
    if (room < 6) return;
    const v = r.v % 4,
      back = far(0.95),
      box = (d0, d1) => {
        const p = near(d0),
          q = near(d1);
        return [Math.min(p, q), Math.max(p, q)];
      };
    if (v === 0) {
      // pipes: trench, spoil, small excavator, pipes on wood
      const l = Math.min(room - 6.4, 13);
      if (l > 3.4) {
        this.trench(from, from + l, back, 1.05);
        this.man('rw_man_dig', from + l + 0.6, near(1.0), PI + 0.35);
      }
      const a = from + Math.max(0, l) + 1.9;
      this.inst('con_mini', a + 1.4, near(w / 2 + 0.15), PI, rng.i(0, 255));
      this.block(a + 0.6, near(w / 2 + 0.15), 3.8, 1.6, 2.2);
      this.inst('rw_heap', a + 3.9, near(w - 1.15), 0, rng.i(0, 255));
      if (wide && l > 6) {
        this.inst('con_pipes', from + 2.4, near(1.35), 0, 1);
        this.block(from + 2.4, near(1.35), 4.2, 1.2, 1);
        this.inst('rw_tools', from + 6.3, near(1.3), rng.f(-0.3, 0.3), rng.i(0, 255));
        this.man('rw_man_look', from + 7.6, near(1.1), (dir * -PI) / 2);
      }
    } else if (v === 1) {
      // new asphalt: finisher, roller, rakes
      const [v0, v1] = box(0.55, w - 0.02);
      if (lod < 2) {
        col(mb, FRESH, M.ASPHALT);
        this.slab(mb, from - 0.4, to + 0.2, v0, v1, 0.05);
      }
      const y = 0.05,
        c = (v0 + v1) / 2;
      let a = from + 1.8;
      this.inst('con_roller', a, wide ? near(1.6) : c, 0, rng.i(0, 255), y);
      this.block(a, wide ? near(1.6) : c, 3.2, 1.6, 2.4);
      a += 3.9;
      if (wide && room > 15) {
        this.inst('rw_paver', a + 1.6, c, 0, rng.i(0, 255), y);
        this.block(a + 1.6, c, 4.6, 2.6, 2.4);
        this.man2('rw_man_rake', a - 1.35, near(2.4), 0.2, y);
        if (room > 20) {
          this.inst('con_dumper', a + 6.6, c, 0, rng.i(0, 255), y);
          this.block(a + 6.6, c, 3.9, 2.2, 2.2);
        }
      } else {
        this.man2('rw_man_rake', a - 0.2, c, 0.3, y);
        this.inst('rw_rammer', a + 2, c + 0.2, 0.4, rng.i(0, 255), y);
        this.man2('rw_man_stand', a + 3.1, c - 0.2, 2.6, y);
      }
    } else if (v === 2) {
      // cable: open manhole, drum, generator, van of the company
      this.inst('rw_manhole', from + 1.0, near(w / 2 + 0.1), PI / 2, 0);
      this.block(from + 1.0, near(w / 2 + 0.1), 1.5, 1.5, 1);
      this.inst('rw_drum', from + 3.5, near(w - 0.95), PI / 2, 0);
      this.block(from + 3.5, near(w - 0.95), 1.5, 0.9, 1.45);
      this.man('rw_man_look', from + 2.45, near(0.95), PI + 0.2);
      this.inst('con_generator', from + 5.7, near(w - 0.85), PI / 2, rng.i(0, 255));
      this.block(from + 5.7, near(w - 0.85), 2, 1.2, 1.7);
      if (room > 12) {
        this.inst('truck_kei', from + 9.3, near(w / 2 + 0.2), 0, rng.i(0, 255));
        this.block(from + 9.3, near(w / 2 + 0.2), 3.5, 1.7, 1.8);
      }
      if (room > 16) {
        this.inst('rw_tools', from + 12.7, near(w / 2 + 0.1), 0.2, rng.i(0, 255));
        this.man('rw_man_stand', from + 14, near(w / 2), -2.2);
      }
    } else {
      // steel plates over a covered trench, stores beside it
      const l = Math.min(room - 6.5, 16),
        [v0, v1] = box(w - 1.75, w - 0.2);
      for (let k = 0, n = Math.max(1, Math.floor(l / 2.5)); k < n; k++) {
        col(mb, k % 3 === 1 ? 0x9a928d : STEEL, M.RUST);
        this.slab(mb, from + k * 2.5, from + k * 2.5 + 2.46, v0, v1, 0.055 + (k & 1) * 0.004);
      }
      const a = from + Math.max(2.5, l) + 1.9;
      this.inst('rw_plates', a, near(w / 2 + 0.2), 0, 0);
      this.block(a, near(w / 2 + 0.2), 3, 1.6, 0.5);
      this.inst('rw_tools', a + 2.9, near(w / 2 + 0.1), 0.3, rng.i(0, 255));
      this.man('rw_man_stand', from + 1.2, near(0.95), 0.6);
      if (wide && l > 6) this.inst('con_generator', from + 5, near(1.35), PI / 2, rng.i(0, 255));
    }
  }
  man2(id, a, v, turn, y) {
    if (this.lod === 0) this.inst(id, a, v, turn, 0, y);
  }
  /** Open trench: a dark bottom between sheeting that stands a little above the road, with pipe, struts and planks to cross it. */
  trench(a0, a1, v, w) {
    const { mb, lod } = this,
      h = w / 2;
    col(mb, DARK, M.SOIL);
    this.flat(mb, a0 + 0.06, a1 - 0.06, v - h + 0.06, v + h - 0.06, 0.052);
    col(mb, 0xc4a070, M.WOOD);
    for (const s of [-1, 1]) this.slab(mb, a0, a1, s > 0 ? v + h - 0.07 : v - h, s > 0 ? v + h : v - h + 0.07, 0.24);
    for (const [p, q] of [
      [a0, a0 + 0.07],
      [a1 - 0.07, a1],
    ])
      this.slab(mb, p, q, v - h + 0.07, v + h - 0.07, 0.22);
    this.block((a0 + a1) / 2, v, a1 - a0, w, 0.3);
    if (lod) return;
    col(mb, 0x6fa8dc);
    beam(mb, this.p(a0 + 0.1, v + 0.05, 0.13), this.p(a1 - 0.1, v + 0.05, 0.13), 0.15);
    col(mb, 0xd9e3ea);
    for (let a = a0 + 2; a < a1 - 0.5; a += 2.6)
      beam(mb, this.p(a, v + 0.05, 0.13), this.p(a + 0.14, v + 0.05, 0.13), 0.2);
    col(mb, 0xb4bec8);
    for (let a = a0 + 1.2; a < a1 - 0.6; a += 2.6)
      beam(mb, this.p(a, v - h + 0.05, 0.18), this.p(a, v + h - 0.05, 0.18), 0.05, 0.05, false);
    col(mb, 0xd6b483, M.WOOD);
    const m = (a0 + a1) / 2 + 0.3;
    for (let k = 0; k < 3; k++) {
      const y0 = 0.262,
        a = m + k * 0.27;
      this.flat(mb, a, a + 0.24, v - h - 0.25, v + h + 0.2, y0 + 0.045);
      mb.quad(
        this.p(a, v + h + 0.2, y0),
        this.p(a, v - h - 0.25, y0),
        this.p(a, v - h - 0.25, y0 + 0.045),
        this.p(a, v + h + 0.2, y0 + 0.045),
      );
      mb.quad(
        this.p(a + 0.24, v - h - 0.25, y0),
        this.p(a + 0.24, v + h + 0.2, y0),
        this.p(a + 0.24, v + h + 0.2, y0 + 0.045),
        this.p(a + 0.24, v - h - 0.25, y0 + 0.045),
      );
    }
  }

  /** Underground railway being built below the avenue: hoarding in the two inner lanes, crane, pit, stores; the traffic keeps to the outer lanes. */
  pit() {
    const { r, lod, rng, mb } = this,
      W = r.c - 0.55,
      H = r.L / 2 - 11,
      tone = [0x8fc4e6, 0xf3efe4, 0xa9d3b0, 0xf4d58a][r.sd % 4],
      n = Math.max(6, Math.round((2 * H) / 3)),
      s = (2 * H) / n;
    for (const v of [-W, W])
      for (let i = 0; i < n; i++) {
        const a = -H + i * s,
          k = Math.sign(v),
          v0 = v - 0.04,
          v1 = v + 0.04;
        col(mb, i % 5 === 2 ? 0xf6f4ee : tone, M.METAL_PANEL);
        this.slab(mb, a + (lod ? 0 : 0.02), a + s - (lod ? 0 : 0.02), v0, v1, 2.6, -0.05);
        if (lod) continue;
        col(mb, 0x5f86b8);
        this.slab2(mb, a + 0.03, a + s - 0.03, k > 0 ? v1 : v0, k, 0.25, 0.55);
        if (i % 5 === 2) this.text(mb, a + s / 2, v + k * 0.07, k, '安心通行');
        if (!(i % 3)) {
          col(mb, 0xffd76a, M.EMISSIVE, 130);
          const p = this.p(a, v, 2.6);
          mb.cbox(p[0], p[1] + 0.02, p[2], 0.09, 0.14, 0.09, 'xXYzZ');
        }
      }
    for (const a of [-H, H]) {
      const k = Math.sign(a);
      col(mb, 0xf0c04a, M.METAL_PANEL);
      for (const [u0, u1] of [
        [-W + 0.06, -0.03],
        [0.03, W - 0.06],
      ])
        this.slab(mb, a - k * 0.14 - 0.04, a - k * 0.14 + 0.04, u0, u1, 2.35, -0.05);
    }
    this.block(0, 0, 2 * H, 2 * W + 0.1, 2.6);
    if (lod < 2)
      for (const k of [1, -1]) {
        const q = this.turned(k);
        q.cones(-r.L / 2 + 0.3, 0.25, -H - 0.6, W, 1.5);
        q.cones(-r.L / 2 + 1.6, -0.3, -H - 0.6, -W + 0.1, 1.8);
        q.inst('rw_arrow_l', -H - 3.4, 0.9, PI);
        q.block(-H - 3.4, 0.9, 1, 1.9, 2.2);
        q.inst('rw_sign_warn', -H - 6.4, 0.45, PI);
        q.inst('rw_sign_bow', -H - 1.2, -0.9, PI);
        q.inst('rw_sign_info', -H - 1.2, 1.1, PI);
        q.man('rw_guard_wave', -H - 4.6, -0.35, PI);
      }
    // inside: pit under steel beams, crane beside it, office and stores
    const c0 = -H + 1.2;
    this.inst('con_crawler', c0 + 4.6, 0, 0, rng.i(0, 255));
    if (lod > 1) return;
    let a = c0 + 16;
    const l = Math.min(12, H - a - 10);
    if (l > 4) {
      this.shaft(a, a + l, W - 0.75);
      a += l + 1;
    }
    if (H - a > 7) {
      this.inst('con_office_s', a + 3.3, W - 1.6, 0, rng.i(0, 255));
      this.inst('con_rebar', a + 3.2, -W + 1.3, 0, 0);
      a += 7;
    }
    if (H - a > 2.4) {
      this.inst('con_generator', a + 1.2, W - 1.3, 0, rng.i(0, 255));
      this.inst('con_toilet', a + 1.2, -W + 0.9, 0, 0);
    }
    this.man('rw_man_look', c0 + 15.2, 1.2, 0.2);
    this.man('rw_man_stand', c0 + 15.3, -0.6, 0.6);
    this.inst('con_mastlight', c0 + 13.0, -W + 1.45, 0, 0);
  }
  turned(k) {
    if (k > 0) return this;
    const s = Object.create(this);
    s.ux = -this.ux;
    s.uz = -this.uz;
    s.r = { ...this.r, yaw: this.r.yaw + PI, g: -this.r.g };
    return s;
  }
  /** Band on the outer face of the hoarding, 2.2 cm in front of it. */
  slab2(mb, a0, a1, v, k, y0, y1) {
    const u = v + k * 0.024,
      q = [this.p(a0, u, y0), this.p(a1, u, y0), this.p(a1, u, y1), this.p(a0, u, y1)];
    if (k < 0) mb.quad(q[0], q[1], q[2], q[3]);
    else mb.quad(q[1], q[0], q[3], q[2]);
  }
  text(mb, a, v, k, s) {
    const p = this.p(a, v, 0);
    mb.push()
      .translate(p[0], p[1], p[2])
      .rotateY(this.r.yaw + (k > 0 ? PI / 2 : -PI / 2));
    letters(mb, s, 0, 1.7, 0.42, 0.03);
    mb.pop();
  }
  shaft(a0, a1, h) {
    const { mb, lod } = this;
    col(mb, DARK, M.SOIL);
    this.flat(mb, a0 + 0.1, a1 - 0.1, -h + 0.1, h - 0.1, 0.055);
    col(mb, 0xb98a5e, M.RUST);
    for (const s of [-1, 1]) this.slab(mb, a0, a1, s > 0 ? h - 0.14 : -h, s > 0 ? h : -h + 0.14, 0.62);
    for (const [p, q] of [
      [a0, a0 + 0.14],
      [a1 - 0.14, a1],
    ])
      this.slab(mb, p, q, -h + 0.14, h - 0.14, 0.58);
    if (lod) return;
    col(mb, 0xe0823c);
    for (let a = a0 + 1.5; a < a1 - 0.8; a += 2.4)
      beam(mb, this.p(a, -h + 0.1, 0.42), this.p(a, h - 0.1, 0.42), 0.22, 0.22, false);
    col(mb, 0x9fb4c8);
    for (const v of [-0.9, 0.9]) beam(mb, this.p(a0 + 0.12, v, 0.2), this.p(a1 - 0.12, v, 0.2), 0.12, 0.12, false);
  }
}
