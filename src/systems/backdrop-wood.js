// Closed forest outside the map: the same stands and colours as the forest inside, in 40 m patches. Near the camera a patch is 25 crowns of the size of
// the trees inside the map, then 9 wider ones, from 4.8 km on a dome like the far forest of foliage.js. Chunks of 2 km are made while the camera comes near.
import * as THREE from 'three';
import { HALF_MAP as HALF, mat, PROJ } from './backdrop-kit.js';
import { hash01 } from '../../core/rng.js';
import { clamp, smooth } from '../../core/noise.js';
const CH = 2000,
  S = 40,
  DEEP = 9000,
  REACH = 13400,
  N = Math.ceil((HALF + DEEP) / CH);

/** n x n crowns on a patch of 40 m. aCr: centre of the crown and its number. */
function patch(n, rings) {
  const P = [],
    M = [],
    C = [],
    T = [],
    I = [],
    w = S / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const h = (k) => hash01(i, j, n, k),
        cx = (i + 0.5 - n / 2 + (h(1) - 0.5) * 0.55) * w,
        cz = (j + 0.5 - n / 2 + (h(2) - 0.5) * 0.55) * w,
        r = w * (0.6 + 0.16 * h(3)),
        H = (n > 4 ? 8.6 : 9.4) + 3.6 * h(4),
        a0 = h(5) * 6.28,
        o = P.length / 3,
        id = i + j * n,
        seg = 5,
        V = (x, y, z, nx, ny, nz, t) => {
          P.push(x, y, z);
          M.push(nx, ny, nz);
          C.push(cx, cz, id);
          T.push(t);
        };
      const L =
        rings === 2
          ? [
              [1, 0.12, 0.35],
              [0.82, 0.68, 0.75],
            ]
          : [[1, 0.2, 0.5]];
      L.forEach(([q, y, ny], k) => {
        for (let s = 0; s < seg; s++) {
          const a = a0 + ((s + k * 0.5) / seg) * Math.PI * 2,
            e = q * r * (1 + 0.16 * (hash01(id, s, k, n) - 0.5));
          V(cx + Math.sin(a) * e, y * H, cz + Math.cos(a) * e, Math.sin(a) * 0.8, ny, Math.cos(a) * 0.8, y);
        }
      });
      V(cx, H, cz, 0, 1, 0, 1);
      const top = o + L.length * seg;
      for (let s = 0; s < seg; s++) {
        const e = (s + 1) % seg;
        if (rings === 2) {
          I.push(o + s, o + e, o + seg + s, o + e, o + seg + e, o + seg + s);
          I.push(o + seg + s, o + seg + e, top);
        } else I.push(o + s, o + e, top);
      }
    }
  return {
    position: new THREE.Float32BufferAttribute(P, 3),
    normal: new THREE.Float32BufferAttribute(M, 3),
    aCr: new THREE.Float32BufferAttribute(C, 3),
    aTop: new THREE.Float32BufferAttribute(T, 1),
    index: new THREE.BufferAttribute(new Uint16Array(I), 1),
  };
}
// aA: x, y, z, 1 broadleaf or 0 conifer. aT: tint, turn. aG: slope of the ground
const V0 = 'in vec4 aA,aT; in vec2 aG; uniform vec3 uCamPos; out vec3 vVP,vWP,vN,vC;';
const FINE_V = (
  shade,
) => `${V0} in vec3 aCr; in float aTop; float hv(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){ float t=floor(aT.a*255./64.)*1.5707963,c=floor(cos(t)+.5),s=floor(sin(t)+.5),h=hv(vec2(aCr.z*3.1+7.,fract(aA.x*.037+aA.z*.0113)*91.)),con=1.-aA.w; vec3 p=position; p.xz=aCr.xy+(p.xz-aCr.xy)*mix(1.,.80-.34*aTop,con); p.y*=mix(1.,1.32,con)*(.9+.2*h); p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);
  vec3 n=vec3(normal.x*c+normal.z*s,normal.y,-normal.x*s+normal.z*c); vec2 g=aG*2.; p.y+=dot(g,p.xz); vWP=aA.xyz+p; vN=n; vec3 a=mix(vec3(${shade}),vec3(1.),smoothstep(.0,.95,aTop)); vec3 k=aT.rgb*(.90+.20*fract(h*7.7)); if(aA.w>.5&&h>.974){ k=vec3(.97,.85,.89); a=mix(a,vec3(1.),.6); } vC=a*k; vec3 w=vWP; ${PROJ} }`;
const DOME_V = (coarse) =>
  `${V0} in vec4 aCol; void main(){ float a=aT.a*6.2831853,c=cos(a),s=sin(a); vec3 p=position; if(p.y<3.) p.y-=10.; p*=vec3(${coarse ? '4.9,1.9,4.9' : '2.5,1.35,2.5'}); p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);${coarse ? ' p.xz+=20.;' : ''} vN=vec3(normal.x*c+normal.z*s,normal.y,-normal.x*s+normal.z*c); vec2 g=aG*2.; p.y+=dot(g,p.xz); vN.xz-=g*vN.y; p.xz+=(fract(aA.xz*vec2(.137,.0913)+aA.zx*.071)-.5)*22.; vWP=aA.xyz+p; vec3 far=vWP-uCamPos; float k=smoothstep(10500.,13400.,length(far*vec3(1.,.6,1.))); vWP.y-=k*26.; vC=mix(aCol.rgb*aT.rgb,vec3(.385,.625,.40),k*.85); vec3 w=vWP; ${PROJ} }`;
const FRAG = /* glsl */ `in vec3 vVP,vWP,vN,vC; void main(){ vec3 n=normalize(vN),V=normalize(vWP-uCamPos),a=toLin(vC); float d=length(vVP),k=smoothstep(-.35,.65,dot(n,uSunDir)),pk=clamp((a.r-a.g)*4.,0.,1.); vec3 c=toonLight(a*mix(mix(vec3(.86,.98,1.02),vec3(1.12,.98,.88),pk),mix(vec3(1.05,1.04,.94),vec3(1.),pk),k),n,mat3(viewMatrix)*n,vVP)+a*mix(uSunCol,uShadeCol,.6)*(.08+.17*pk)*(1.-k); // light of the leaves, as in foliage.js
  vec3 q=normalize(mix(n,vec3(0.,1.,0.),.92*smoothstep(120.,520.,d))); oC=vec4(aerial(c,vVP,V),1.); oN=vec4((mat3(viewMatrix)*q)*.5+.5,.5); }`; // far crowns melt together, no thousands of ink lines

export async function makeWood(app, height, woodAt, ways) {
  const [{ standAt, forestTint }, { props }, { buildProp }, { toGeometry }] = await Promise.all([
    import('../layers/vegetation.js'),
    import('../props/trees.js'),
    import('../engine/props.js'),
    import('../materials/city.js'),
  ]);
  const d0 = toGeometry(buildProp(props.forest_tree, 'forest_tree', 2)),
    dome = {
      position: d0.getAttribute('position'),
      normal: d0.getAttribute('normal'),
      aCol: d0.getAttribute('aCol'),
      index: d0.index,
    },
    LV = [
      [patch(5, 2), mat(FINE_V('.40,.64,.55'), FRAG)],
      [patch(3, 1), mat(FINE_V('.68,.86,.78'), FRAG)],
      [dome, mat(DOME_V(false), FRAG)],
      [dome, mat(DOME_V(true), FRAG)],
    ],
    root = new THREE.Group(),
    chunks = [];
  root.name = 'backdrop:canopy';
  for (let j = -N; j < N; j++)
    for (let i = -N; i < N; i++)
      if (i < -HALF / CH || i >= HALF / CH || j < -HALF / CH || j >= HALF / CH)
        chunks.push({ i, j, x: (i + 0.5) * CH, z: (j + 0.5) * CH, state: 0 });
  function* build(c) {
    const A = [],
      B = [],
      k = CH / S;
    for (let v = 0; v < k; v++) {
      for (let u = 0; u < k; u++) {
        const gi = c.i * k + u,
          gj = c.j * k + v,
          x = (gi + 0.5) * S + (hash01(gi, gj, 1) - 0.5) * 6,
          z = (gj + 0.5) * S + (hash01(gi, gj, 2) - 0.5) * 6,
          d = Math.max(Math.abs(x), Math.abs(z)) - HALF;
        if (d < 14 || d > DEEP) continue;
        const w = woodAt(x, z) * smooth(DEEP, DEEP * 0.55, d);
        if (w < 0.3 + 0.4 * hash01(gi, gj, 7) || ways.hit(x, z, 17)) continue;
        const y = height(x, z);
        if (y < 2) continue;
        const s = standAt(x, z, y),
          t = forestTint(s, 0.03 + 0.95 * hash01(gi, gj, 3)),
          gr = (a) => Math.round(clamp(a / 80, -1, 1) * 127),
          gx = height(x + 20, z) - height(x - 20, z),
          gz = height(x, z + 20) - height(x, z - 20);
        ((gi | gj) & 1 ? B : A).push([
          x,
          y,
          z,
          s.kind === 'cedar' ? 0 : 1,
          (t >> 16) & 255,
          (t >> 8) & 255,
          t & 255,
          hash01(gi, gj, 6) * 255,
          gr(gx),
          gr(gz),
        ]);
      }
      yield;
    }
    const L = [...A, ...B],
      n = L.length;
    if (!n) return;
    const P = new Float32Array(n * 4),
      T = new Uint8Array(n * 4),
      Q = new Int8Array(n * 2),
      bb = new THREE.Box3(),
      p = new THREE.Vector3();
    L.forEach((e, i) => {
      P.set(e.slice(0, 4), i * 4);
      T.set(e.slice(4, 8), i * 4);
      Q.set(e.slice(8), i * 2);
      bb.expandByPoint(p.fromArray(e));
    });
    bb.expandByScalar(60);
    c.bb = bb;
    c.n = n;
    c.half = A.length;
    c.at = {
      aA: new THREE.InstancedBufferAttribute(P, 4),
      aT: new THREE.InstancedBufferAttribute(T, 4, true),
      aG: new THREE.InstancedBufferAttribute(Q, 2, true),
    };
    c.lv = [];
  }
  const level = (c, l) => {
    if (c.lv[l]) return c.lv[l];
    const g = new THREE.InstancedBufferGeometry(),
      [b, m] = LV[l];
    for (const k in b) if (k !== 'index') g.setAttribute(k, b[k]);
    g.setIndex(b.index);
    for (const k in c.at) g.setAttribute(k, c.at[k]);
    g.instanceCount = l === 3 ? c.half : c.n;
    g.boundingBox = c.bb;
    g.boundingSphere = c.bb.getBoundingSphere(new THREE.Sphere());
    const o = new THREE.Mesh(g, m);
    o.name = 'backdrop:canopy' + l;
    o.matrixAutoUpdate = false;
    root.add(o);
    return (c.lv[l] = o);
  };
  let job = null,
    open = 0;
  const last = new THREE.Vector3(1e9, 0, 0);
  function update(ms) {
    const p = app.camera.position;
    open = 0;
    let best = null,
      bd = 1e9;
    for (const c of chunks)
      if (!c.state) {
        const d = Math.hypot(c.x - p.x, c.z - p.z, p.y * 0.6);
        if (d < REACH + 1500) {
          open++;
          if (d < bd) {
            bd = d;
            best = c;
          }
        }
      }
    let made = false;
    if (best || job) {
      const t0 = performance.now();
      if (!job) {
        job = { c: best, it: build(best) };
        best.state = 1;
      }
      while (performance.now() - t0 < ms)
        if (job.it.next().done) {
          job = null;
          made = true;
          break;
        }
    }
    if (!made && last.distanceToSquared(p) < 100) return;
    last.copy(p);
    for (const c of chunks) {
      if (!c.lv) continue;
      const b = c.bb,
        d = Math.hypot(
          Math.max(b.min.x - p.x, 0, p.x - b.max.x),
          Math.max(b.min.z - p.z, 0, p.z - b.max.z),
          Math.max(0, p.y - b.max.y) * 0.6,
        ),
        l = d > REACH ? -1 : d < 1500 ? 0 : d < 4800 ? 1 : d < 6500 ? 2 : 3;
      if (l >= 0) level(c, l);
      c.lv.forEach((o, i) => {
        if (o) o.visible = i === l;
      });
    }
  }
  return { root, update, pending: () => open + (job ? 1 : 0) };
}
