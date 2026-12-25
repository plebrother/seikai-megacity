// Houses and trees outside the map. They stand on the street pattern of backdrop-grid.js, are made group by group (2 x 2 cells) while the camera
// comes near, a few milliseconds per frame, and thin out with the distance in the same way as the far city inside (farcity.js).
import * as THREE from 'three';
import { HALF_MAP as HALF, mat, PROJ } from './backdrop-kit.js';
import { CELL, NC, HOUSES, PARK, FLATS, SHEDS, OPEN, LANE, f01 } from './backdrop-grid.js';
import { Rng, hashN } from '../../core/rng.js';
import { clamp, smooth } from '../../core/noise.js';

const WALLS = [0xf4f1ea, 0xede7db, 0xe3e8ec, 0xf2e4d0, 0xe9d9c3, 0xdce6e2, 0xd8e2ea],
  ROOFS = [0x5f6f88, 0x5f6f88, 0x6f7a8e, 0x7a6a78, 0x4f6a72, 0xb5614c, 0x8c5f4e, 0x6e8a78, 0x8a94a3],
  FLAT = [0xc3ccd2, 0xb5c0c8, 0xd3d8d8, 0xa9c4d8, 0x9dbfa2],
  LEAF = [0x8cc66e, 0x6fb45c, 0x5ba35a, 0x7fbf62, 0x4f9d62];
export const REACH = 17000,
  TREES = 7000; // how far from the camera houses and trees are drawn

/** Places taken by roads and railways: segments in a grid of 60 m. */
export class Ways {
  constructor() {
    this.m = new Map();
    this.box = [1e9, 1e9, -1e9, -1e9];
  }
  merge(o) {
    for (const [k, l] of o.m) {
      const a = this.m.get(k);
      if (a) a.push(...l);
      else this.m.set(k, l);
    }
  }
  add(path, hw) {
    if (!path) return;
    const B = this.box;
    for (let i = 0; i < path.length; i += 2) {
      B[0] = Math.min(B[0], path[i]);
      B[1] = Math.min(B[1], path[i + 1]);
      B[2] = Math.max(B[2], path[i]);
      B[3] = Math.max(B[3], path[i + 1]);
    }
    for (let i = 0; i + 3 < path.length; i += 2) {
      const s = [path[i], path[i + 1], path[i + 2], path[i + 3], hw],
        r = hw + 30;
      for (let j = Math.floor((Math.min(s[1], s[3]) - r) / 60); j <= (Math.max(s[1], s[3]) + r) / 60; j++)
        for (let k = Math.floor((Math.min(s[0], s[2]) - r) / 60); k <= (Math.max(s[0], s[2]) + r) / 60; k++) {
          const key = k * 4096 + j,
            l = this.m.get(key);
          if (l) l.push(s);
          else this.m.set(key, [s]);
        }
    }
  }
  hit(x, z, r) {
    const l = this.m.get(Math.floor(x / 60) * 4096 + Math.floor(z / 60));
    if (l)
      for (const [ax, az, bx, bz, hw] of l) {
        const ux = bx - ax,
          uz = bz - az,
          t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1), 0, 1);
        if (Math.hypot(x - ax - ux * t, z - az - uz * t) < hw + r) return true;
      }
    return false;
  }
}

const HEAD = 'in vec4 aA,aB,aC,aR; uniform vec3 uCamPos,uCut; out vec3 vVP,vWP,vN,vC,vU;';
/** aA: x, y, z, yaw. aB: width, height, depth, ridge. uCut: number of drawn instances, length of the soft end, widening of the rest. */
const TOWN_V = `${HEAD} out vec4 vRo; in float aK; void main(){ float c=cos(aA.w),s=sin(aA.w),g=clamp((uCut.x-float(gl_InstanceID))/uCut.y,0.,1.); vec4 B=aB*vec4(63.75,63.75,63.75,7.96875); B.yw*=g; if(B.x<14.&&uCut.z>1.001){ B.xz*=uCut.z; B.y+=fract(float(gl_InstanceID)*.618034)*1.2; } // widened houses overlap: no two roofs at one height
#ifdef BOX
  vec3 e=uCamPos-aA.xyz; vec2 l=vec2(e.x*c-e.z*s,e.x*s+e.z*c),d=vec2(l.x<0.?-1.:1.,l.y<0.?-1.:1.); float H=B.y+B.w*.5; vRo=vec4(aR.rgb,B.w>.1?B.y:1e4); bool up=normal.y>.5; vec3 q=vec3(position.x*d.x*B.x,position.y>.5?H:-3.,position.z*d.y*B.z),n=vec3(normal.x*d.x,normal.y,normal.z*d.y);
  if(up?e.y<=H:normal.x>.5?abs(l.x)<=B.x*.5:abs(l.y)<=B.z*.5){ gl_Position=vec4(2.,2.,2.,1.); return; } vC=up?aR.rgb:aC.rgb; vU=vec3(normal.x>.5?q.z:q.x,q.y,up?-1.:aC.a);
#else
  vRo=vec4(0.,0.,0.,1e4); vec3 q=position; float up=max(0.,q.y-1.); q=vec3(q.x*B.x,q.y>.5?B.y+up*B.w:-3.,q.z*B.z); vec3 n=aK>.5?normalize(vec3(0.,B.z*.5,normal.z*B.w)):normal; vC=aK>.5?aR.rgb:aC.rgb; vU=vec3(abs(normal.x)>.5?q.z:q.x,q.y,aK>.5?-1.:aC.a);
#endif
  vec3 w=aA.xyz+vec3(q.x*c+q.z*s,q.y,-q.x*s+q.z*c); vWP=w; vN=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c); ${PROJ} }`;
const TOWN_F = /* glsl */ `in vec3 vVP,vWP,vN,vC,vU; in vec4 vRo; void main(){ vec3 n=normalize(vN),V=normalize(vWP-uCamPos),a=toLin(vC),e=vec3(0.); if(vU.z>=0.&&vU.y>vRo.a) a=toLin(vRo.rgb); /* the far box shows the slope of the roof as a band */ else if(vU.z>=0.){ vec2 u=vU.xy/vec2(2.7,2.9),fw=fwidth(u); float k=smoothstep(.3,.8,max(fw.x,fw.y)),w=mix(band(u.x,.26,.74,fw.x)*band(u.y,.32,.78,fw.y)*step(0.,vU.y),.24,k); a=mix(a,vec3(.28,.46,.64),w*.8); float id=floor(vU.z*255.+.5),mood=h21(vec2(id*.37,id*.11+floor(vRo.r*31.))),share=min(1.,uWindowLit*mix(.25,2.2,mood*mood)); e=mix(vec3(1.,.70,.36),vec3(1.,.86,.62),mood)*w*mix(step(1.-share,h21(floor(u)+id*.37)),share,k)*uNight*mix(1.,1.7,k); a*=mix(1.,.74,uNight); }
  vec3 c=toonLight(a,n,mat3(viewMatrix)*n,vVP)+e; oC=vec4(aerial(c,vVP,V),1.); oN=vec4((mat3(viewMatrix)*n)*.5+.5,.3+.5*fract(vU.z*7.3)); }`;
const TREE_V = `${HEAD} in float aK; void main(){ float c=cos(aA.w),s=sin(aA.w),g=clamp((uCut.x-float(gl_InstanceID))/uCut.y,0.,1.); vec3 B=aB.xyz*63.75*g; vec3 q=position*B,n=normal; vec3 w=aA.xyz+vec3(q.x*c+q.z*s,q.y,-q.x*s+q.z*c); vWP=w; vN=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c); vC=aK>2.5?aC.rgb:aR.rgb; vU=vec3(0.); ${PROJ} }`;
const TREE_F = /* glsl */ `in vec3 vVP,vWP,vN,vC,vU; void main(){ vec3 n=normalize(vN),V=normalize(vWP-uCamPos); float d=length(vVP); n=normalize(mix(n,vec3(0.,1.,0.),.65*smoothstep(500.,2200.,d))); // far trees are flecks of green, not dark dots
  vec3 q=normalize(mix(n,vec3(0.,1.,0.),smoothstep(300.,1200.,d))); oC=vec4(aerial(toonLight(toLin(vC),n,mat3(viewMatrix)*n,vVP),vVP,V),1.); oN=vec4((mat3(viewMatrix)*q)*.5+.5,mix(.3,.35,smoothstep(300.,1200.,d))); }`;

const geo = (P, N, K, I) => ({
  position: new THREE.Float32BufferAttribute(P, 3),
  normal: new THREE.Float32BufferAttribute(N, 3),
  ...(K ? { aK: new THREE.Float32BufferAttribute(K, 1) } : {}),
  index: I ? new THREE.BufferAttribute(new Uint16Array(I), 1) : null,
});
/** Unit house: walls 0..1, ridge along x at y = 2. */
function house() {
  const P = [],
    N = [],
    K = [],
    I = [],
    a = 0.5,
    face = (pts, n, k) => {
      const o = P.length / 3;
      for (const p of pts) {
        P.push(...p);
        N.push(...n);
        K.push(k);
      }
      for (let i = 1; i + 1 < pts.length; i++) I.push(o, o + i, o + i + 1);
    };
  face(
    [
      [-a, 0, a],
      [a, 0, a],
      [a, 1, a],
      [-a, 1, a],
    ],
    [0, 0, 1],
    0,
  );
  face(
    [
      [a, 0, -a],
      [-a, 0, -a],
      [-a, 1, -a],
      [a, 1, -a],
    ],
    [0, 0, -1],
    0,
  );
  face(
    [
      [a, 0, a],
      [a, 0, -a],
      [a, 1, -a],
      [a, 2, 0],
      [a, 1, a],
    ],
    [1, 0, 0],
    0,
  );
  face(
    [
      [-a, 0, -a],
      [-a, 0, a],
      [-a, 1, a],
      [-a, 2, 0],
      [-a, 1, -a],
    ],
    [-1, 0, 0],
    0,
  );
  face(
    [
      [-a, 1, a],
      [a, 1, a],
      [a, 2, 0],
      [-a, 2, 0],
    ],
    [0, 1, 1],
    1,
  );
  face(
    [
      [a, 1, -a],
      [-a, 1, -a],
      [-a, 2, 0],
      [a, 2, 0],
    ],
    [0, 1, -1],
    1,
  );
  return geo(P, N, K, I);
}
/** Three faces of a box that the vertex shader turns towards the camera. */
const box = () =>
  geo(
    [
      0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, -0.5, 0.5, 1, 0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0.5, -0.5, 1, 0.5, -0.5,
      1, 0.5, 0.5, 1, 0.5, 0.5, 1, -0.5, -0.5, 1, -0.5,
    ],
    [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    null,
    [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11],
  );
/** Unit tree: lumpy crown (aK 2) with a flat underside, near on a short trunk (aK 3) that reaches below the ground. */
function tree(detail) {
  const q = new THREE.IcosahedronGeometry(0.5, detail).attributes.position,
    P = [],
    N = [],
    K = [];
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i) * 2,
      y = q.getY(i) * 2,
      z = q.getZ(i) * 2,
      k = 0.5 * (1 + 0.13 * Math.sin(x * 4.1 + y * 2.3) * Math.sin(z * 3.7 + 1.2) + 0.07 * Math.sin(y * 5 + z * 3));
    P.push(x * k, 0.62 + y * k * (y < 0 ? 0.72 : 1), z * k);
    N.push(x, y, z);
    K.push(2);
  }
  if (detail)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2,
        b = a + Math.PI / 2,
        v = (t, y) => [Math.sin(t) * 0.055, y, Math.cos(t) * 0.055],
        m = a + Math.PI / 4;
      for (const c of [v(a, -0.3), v(b, -0.3), v(b, 0.4), v(a, -0.3), v(b, 0.4), v(a, 0.4)]) {
        P.push(...c);
        N.push(Math.sin(m), 0, Math.cos(m));
        K.push(3);
      }
    }
  return geo(P, N, K);
}
/** Instances [x, y, z, yaw, w, h, d, ridge, colour, roof colour] in scattered order (the first `head` stay in front), as attributes. */
function pack(s, head) {
  const m = s.length / 10,
    A = new Float32Array(m * 4),
    B = new Uint8Array(m * 4),
    C = new Uint8Array(m * 8),
    bb = new THREE.Box3(),
    v = new THREE.Vector3(),
    rest = m - head;
  let step = Math.max(1, Math.floor(rest * 0.618));
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  while (rest > 1 && gcd(step, rest) > 1) step++;
  for (let i = 0; i < m; i++) {
    const o = (i < head ? i : head + (((i - head) * step) % rest)) * 10;
    A.set([s[o], s[o + 1], s[o + 2], s[o + 3]], i * 4);
    B.set(
      [
        Math.min(255, s[o + 4] * 4),
        Math.min(255, s[o + 5] * 4),
        Math.min(255, s[o + 6] * 4),
        Math.min(255, s[o + 7] * 32),
      ],
      i * 4,
    );
    for (let e = 0; e < 2; e++) {
      const c = s[o + 8 + e];
      C.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, (i * 37) & 255], i * 8 + e * 4);
    }
    bb.expandByPoint(v.set(s[o], s[o + 1], s[o + 2]));
  }
  bb.expandByScalar(45);
  const ib = new THREE.InstancedInterleavedBuffer(C, 8);
  return {
    m,
    bb,
    at: {
      aA: new THREE.InstancedBufferAttribute(A, 4),
      aB: new THREE.InstancedBufferAttribute(B, 4, true),
      aC: new THREE.InterleavedBufferAttribute(ib, 4, 0, true),
      aR: new THREE.InterleavedBufferAttribute(ib, 4, 4, true),
    },
  };
}

export function makeTown(app, grid, height, ways) {
  const root = new THREE.Group(),
    cut = { uCut: { value: new THREE.Vector3(1, 1, 1) } },
    M = {
      near: mat(TOWN_V, TOWN_F, {}, cut),
      far: mat(TOWN_V, TOWN_F, { side: THREE.DoubleSide, defines: { BOX: 1 } }, cut),
      tree: mat(TREE_V, TREE_F, {}, cut),
    },
    base = { near: house(), far: box(), tree0: tree(1), tree1: tree(0) };
  root.name = 'backdrop:settlements';
  const mesh = (p, b, m, name) => {
    const g = new THREE.InstancedBufferGeometry();
    for (const k in b) if (k !== 'index') g.setAttribute(k, b[k]);
    if (b.index) g.setIndex(b.index);
    for (const k in p.at) g.setAttribute(k, p.at[k]);
    g.boundingBox = p.bb;
    g.boundingSphere = p.bb.getBoundingSphere(new THREE.Sphere());
    g.instanceCount = p.m;
    const o = new THREE.Mesh(g, m);
    o.name = 'backdrop:' + name;
    o.matrixAutoUpdate = false;
    o.visible = false;
    o.userData.c = new THREE.Vector3(1, 1, 1);
    o.onBeforeRender = () => {
      cut.uCut.value.copy(o.userData.c);
      m.uniformsNeedUpdate = true;
    };
    root.add(o);
    return o;
  };
  const G2 = NC / 2,
    groups = [];
  for (let j = 0; j < G2; j++)
    for (let i = 0; i < G2; i++) {
      const x = (2 * i + 1 - NC / 2) * CELL,
        z = (2 * j + 1 - NC / 2) * CELL;
      if (Math.max(Math.abs(x), Math.abs(z)) < HALF - 1.6 * CELL) continue;
      groups.push({ i, j, x, z, state: 0 });
    }
  /** Work of one group, interrupted after every row of blocks. */
  function* build(g) {
    const big = [],
      small = [],
      trees = [],
      q = [0, 0, 0],
      nb = { id: 0, d: 0 },
      F = [0, 0, 0, 0],
      put = (l, r, x, z, y, yaw, w, h, d, ridge, c, rc) => l.push(x, y, z, yaw, w, h, d, ridge, c, rc);
    for (let b = 0; b < 4; b++) {
      const ci = g.i * 2 + (b & 1),
        cj = g.j * 2 + (b >> 1),
        C = grid.cell(cj * NC + ci),
        R = CELL * 1.25;
      if (Math.max(Math.abs(C.x), Math.abs(C.z)) < HALF - R) continue;
      for (let tj = -Math.ceil(R / C.Q); tj <= R / C.Q; tj++)
        for (let ti = -Math.ceil(R / C.Q); ti <= R / C.Q; ti++) {
          const sw = C.swap(ti, tj),
            BV = C.Q / 4;
          for (let k8 = 0; k8 < 8; k8++) {
            const iv = k8 >> 1,
              iu = k8 & 1,
              sp = C.split(ti, tj, iv),
              u0 = iu ? sp : 0,
              BU = iu ? C.Q - sp : sp,
              v0 = iv * BV;
            C.to(ti, tj, sw, u0 + BU / 2, v0 + BV / 2, q);
            const cx = q[0],
              cz = q[1];
            if (Math.max(Math.abs(cx), Math.abs(cz)) < HALF - 60) continue;
            grid.near(cx, cz, nb);
            const inner = nb.id === C.id && nb.d > 75;
            if (nb.id !== C.id && nb.d > 75) continue;
            const o = grid.texel(cx, cz);
            if (!grid.T[o + 3] || grid.T[o + 2] > 115) continue;
            for (let k = 0; k < 4; k++) {
              C.to(ti, tj, sw, u0 + (k & 1) * BU, v0 + (k >> 1) * BV, q);
              F[k] = height(q[0], q[1]);
            }
            const lo = Math.min(...F),
              hi = Math.max(...F);
            if (lo < 1.6 || hi - lo > 17) continue;
            const kind = grid.kind(ti, tj, iu, iv, C.id, cx, cz),
              r = new Rng(hashN(4409, ti * 2 + iu, tj * 4 + iv, C.id));
            /** World position of a place in the block, null on roads and outside. */
            const at = (pu, pv, rad) => {
                C.to(ti, tj, sw, u0 + pu, v0 + pv, q);
                if (Math.max(Math.abs(q[0]), Math.abs(q[1])) < HALF + 6 + rad) return false;
                if (!inner) {
                  grid.near(q[0], q[1], nb);
                  if (nb.id !== C.id || nb.d < LANE + 2 + rad) return false;
                }
                return !ways.hit(q[0], q[1], rad + 1);
              },
              yAt = (pu, pv) => {
                const a = pu / BU,
                  c = pv / BV;
                return (F[0] * (1 - a) + F[1] * a) * (1 - c) + (F[2] * (1 - a) + F[3] * a) * c;
              };
            const plant = (pu, pv, w, pink) => {
              if (at(pu, pv, w * 0.4))
                put(
                  trees,
                  r,
                  q[0],
                  q[1],
                  yAt(pu, pv),
                  r.f(0, 6.28),
                  w,
                  w * r.f(0.95, 1.3),
                  w * r.f(0.88, 1.1),
                  0,
                  0x8f6a4a,
                  pink ? 0xf7c6d6 : r.pick(LEAF),
                );
            };
            const home = (pu, pv, lot, dep) => {
              const w = Math.min(lot - 1.7, r.f(8.4, 12.4)),
                d = r.f(8.4, dep),
                turn = r.chance(0.35),
                y = yAt(pu, pv),
                sh1 = r.chance(0.3);
              if (!at(pu, pv, Math.max(w, d) / 2)) return;
              const shop = !inner && nb.d < 48 && sh1;
              if (shop || r.chance(0.07))
                put(small, r, q[0], q[1], y, -q[2], w, r.f(5.8, shop ? 11 : 7), d, 0, r.pick(WALLS), r.pick(FLAT));
              else
                put(
                  small,
                  r,
                  q[0],
                  q[1],
                  y,
                  -q[2] + (turn ? Math.PI / 2 : 0),
                  turn ? d : w,
                  r.f(5.2, 6.6),
                  turn ? w : d,
                  r.f(1.6, 2.8),
                  r.pick(WALLS),
                  r.pick(ROOFS),
                );
            };
            if (kind === HOUSES) {
              const n = Math.max(1, Math.floor((BU - 9) / C.lot)),
                lot = (BU - 9) / n,
                dep = Math.min(12, BV / 2 - 9.5);
              for (let row = 0; row < 2; row++)
                for (let k = 0; k < n; k++) {
                  if (r.chance(0.04)) continue;
                  const pu = 4.5 + (k + 0.5) * lot,
                    gap = r.f(5.6, 7.5) + dep / 2;
                  home(pu + r.f(-0.5, 0.5), row ? BV - gap : gap, lot, dep);
                  if (r.chance(0.72)) plant(pu + r.f(-4, 4), BV / 2 + (row ? 1.6 : -1.6), r.f(3.4, 5.2));
                }
            } else if (kind === PARK) {
              for (let k = r.i(13, 20); k > 0; k--) {
                const e = r.chance(0.7),
                  w = r.f(5.5, 8.5);
                if (e && r.chance(0.6)) plant(r.f(9, BU - 9), r.chance(0.5) ? 9.5 : BV - 9.5, w, r.chance(0.12));
                else plant(r.f(9, BU - 9), r.f(10, BV - 10), w, r.chance(0.1));
              }
            } else if (kind === FLATS) {
              const L = BU / 2 - 12,
                h = r.i(4, 9) * 2.9,
                c = r.pick(WALLS);
              for (let k = 0; k < 4; k++) {
                const pu = BU * (k & 1 ? 0.74 : 0.26),
                  pv = BV * (k > 1 ? 0.73 : 0.27);
                if (at(pu, pv, L / 2))
                  put(big, r, q[0], q[1], yAt(pu, pv), -q[2], L, h + r.i(-1, 1) * 2.9, 10.5, 0, c, r.pick(FLAT));
              }
              for (let k = 0; k < 7; k++) plant(r.f(8, BU - 8), BV * 0.5, r.f(4.5, 6.5));
            } else if (kind === SHEDS) {
              const n = r.i(1, 3),
                L = (BU - 12) / n;
              for (let k = 0; k < n; k++) {
                const w = Math.min(50, L - r.f(5, 16)),
                  d = r.f(18, BV - 16),
                  pu = 6 + (k + 0.5) * L,
                  pv = BV / 2;
                if (at(pu, pv, w * 0.55))
                  put(
                    big,
                    r,
                    q[0],
                    q[1],
                    yAt(pu, pv),
                    -q[2],
                    w,
                    r.f(6.5, 12),
                    d,
                    r.chance(0.35) ? r.f(1.5, 3) : 0,
                    r.pick(WALLS),
                    r.chance(0.2) ? 0x8a94a3 : r.pick(FLAT),
                  );
              }
              for (let k = r.i(1, 6); k > 0; k--) plant(r.f(8, BU - 8), r.chance(0.5) ? 7 : BV - 7, r.f(4, 6));
            } else if (kind === OPEN) {
              // farmland: a farm here and there, groves, rows of trees along the lanes
              const e = r.next();
              if (e < 0.05) {
                home(BU * 0.3, 14, 16, 12);
                if (r.chance(0.6)) home(BU * 0.3 + 17, 15, 14, 10);
                for (let k = 0; k < 6; k++) plant(BU * 0.3 + r.f(-22, 30), 27 + r.f(-2, 5), r.f(5, 8));
              } else if (e < 0.13) {
                const w = r.f(12, 32);
                for (let k = r.i(9, 20); k > 0; k--)
                  plant(BU / 2 + r.f(-w, w), BV / 2 + r.f(-15, 15), r.f(5.5, 9), r.chance(0.04));
              } else if (e < 0.24)
                for (let k = r.i(4, 11), s = r.f(6, 40); k > 0; k--) plant(s + k * r.f(6.5, 9), 4, r.f(4.5, 7));
              else if (e < 0.34) plant(r.f(6, BU - 6), r.f(5, BV - 5), r.f(5.5, 8.5));
            }
          }
          yield;
        }
    }
    if (big.length + small.length) {
      const p = pack([...big, ...small], big.length / 10);
      g.head = big.length / 10;
      g.n = p.m;
      g.near = mesh(p, base.near, M.near, 'town');
      g.far = mesh(p, base.far, M.far, 'town-far');
    }
    yield;
    if (trees.length) {
      const p = pack(trees, 0);
      g.nt = p.m;
      g.t0 = mesh(p, base.tree0, M.tree, 'trees');
      g.t1 = mesh(p, base.tree1, M.tree, 'trees-far');
    }
  }
  let job = null,
    open = 0;
  const last = new THREE.Vector3(1e9, 0, 0);
  let sig = '';
  /** Takes away what stands on a road that became known later. */
  const clear = (lane) => {
    for (const g of groups)
      for (const o of [g.near, g.t0]) {
        if (!o) continue;
        const b = o.geometry.boundingBox,
          a = o.geometry.getAttribute('aA'),
          r = o === g.t0 ? 3 : 6;
        if (lane.box[0] > b.max.x || lane.box[2] < b.min.x || lane.box[1] > b.max.z || lane.box[3] < b.min.z) continue;
        let hit = false;
        for (let k = 0; k < a.count; k++)
          if (a.array[k * 4 + 1] > -800 && lane.hit(a.array[k * 4], a.array[k * 4 + 2], r)) {
            a.array[k * 4 + 1] = -900;
            hit = true;
          }
        if (hit) a.needsUpdate = true;
      }
  };
  const stats = { groups: groups.length, houses: 0, trees: 0 };
  function update(ms) {
    const c = app.camera,
      p = c.position;
    open = 0;
    let best = null,
      bd = 1e9;
    for (const g of groups)
      if (g.state < 2) {
        const d = Math.hypot(g.x - p.x, g.z - p.z, p.y);
        if (d < REACH + 1500) {
          open++;
          if (d < bd) {
            bd = d;
            best = g;
          }
        }
      }
    let made = false;
    if (best || job) {
      const t0 = performance.now();
      if (!job) {
        job = { g: best, it: build(best) };
        best.state = 1;
      }
      while (performance.now() - t0 < ms)
        if (job.it.next().done) {
          job.g.state = 2;
          stats.houses += job.g.n || 0;
          stats.trees += job.g.nt || 0;
          job = null;
          made = true;
          break;
        }
    }
    const k = `${c.fov} ${app.pipe?.h} ${app.settings?.far}`;
    if (!made && k === sig && last.distanceToSquared(p) < 25) return;
    sig = k;
    last.copy(p);
    const pix = (2 * Math.tan((c.fov * Math.PI) / 360)) / Math.max(1, app.pipe?.h || 900),
      least = 0.8 / Math.max(0.1, app.settings?.far || 1),
      set = (o, n, all, w) => {
        o.visible = n > 0;
        o.geometry.instanceCount = n;
        o.userData.c.set(n >= all ? 1e9 : n, Math.max(8, n * 0.08), w);
      };
    for (const g of groups) {
      if (g.state !== 2) continue;
      const b = (g.near || g.t0)?.geometry.boundingBox;
      if (!b) continue;
      const d = Math.max(1, b.distanceToPoint(p));
      if (g.near) {
        const need = least * (d * pix) ** 2,
          f = d > REACH ? 0 : clamp(1.15 - need / 210, 0.12, 1),
          n = f ? Math.min(g.n, Math.ceil(g.head * (d > 11000 ? 0.7 : 1) + (g.n - g.head) * f)) : 0,
          w = Math.min(1.5, 1 / Math.sqrt(f || 1)),
          near = d < 1800;
        set(near ? g.near : g.far, n, g.n, w);
        (near ? g.far : g.near).visible = false;
      }
      if (g.t0) {
        const f = smooth(TREES, 1300, d),
          n = Math.ceil(g.nt * f),
          near = d < 420;
        set(near ? g.t0 : g.t1, n, g.nt, 1);
        (near ? g.t1 : g.t0).visible = false;
      }
    }
  }
  return { root, update, clear, stats, pending: () => open + (job ? 1 : 0) };
}
