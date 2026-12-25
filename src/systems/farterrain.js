// Ground of the whole city outside the streamed tiles. One 500 m patch per tile, in three grids (25, 50, 100 m) chosen by how much
// detail the tile has and how far away it is. Colours come from ground.png (same paint as the near terrain), normals and the form
// of the land from relief.png (20 m). Both extras are optional: older data sets fall back to the 50 m grid and plain shading.
// src/systems/water.js reads tH, uCell and uMax of the first mesh of this group to know the drawn heights: keep these names.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { TILE, TILES } from '../../core/constants.js';

const SKIRT = 45,
  VERT = `in vec2 aT; uniform highp sampler2D tH; uniform sampler2D uTileMask; uniform vec3 uCamPos; uniform float uCell; uniform int uStep,uMax; out vec3 vVP,vWP,vN;
float H(ivec2 p){ return texelFetch(tH,clamp(p,ivec2(0),ivec2(uMax)),0).r; }
void main(){
  if(texelFetch(uTileMask,ivec2(aT),0).r>.5){ gl_Position=vec4(2.,2.,2.,1.); return; } // streamed: the near terrain is shown here
  ivec2 p=ivec2(aT)*(uMax/${TILES})+ivec2(position.xz)*uStep; float s=float(uStep);
  vN=vec3(H(p-ivec2(uStep,0))-H(p+ivec2(uStep,0)),2.*s*uCell,H(p-ivec2(0,uStep))-H(p+ivec2(0,uStep)));
  vec3 w=vec3(float(p.x)*uCell-24000.,H(p)-position.y*${SKIRT}.,float(p.y)*uCell-24000.); vWP=w; vec4 v=vec4(mat3(viewMatrix)*(w-uCamPos),1.); vVP=v.xyz; gl_Position=projectionMatrix*v; }`;
const FRAG = `precision highp float; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; ${UNIFORMS}${FUNCS}
uniform sampler2D uGround,uRelief,uRoofs; uniform float uHasRelief,uKeep; in vec3 vVP,vWP,vN;
void main(){
  vec2 uv=(vWP.xz+24000.)/48000.; vec4 t=texture(uGround,uv); vec3 a=toLin(t.rgb),V=normalize(vWP-uCamPos),n=normalize(vN); float d=length(vVP),k=0.;
  if(uHasRelief>.5){ vec3 r=texture(uRelief,uv).rgb*2.-254./255.; n=vec3(r.x,sqrt(max(.04,1.-dot(r.xy,r.xy))),r.y); k=r.z; }
  a*=mix(vec3(1.),vec3(.70,.74,.82),smoothstep(.12,.5,texture(uTown,uv).b)); // the gaps between houses get less sky
  // From great heights the small houses are not drawn any more: their roofs go into the ground between the streets, in the mean colour of the
  // district, and the main roads (alpha .76) become light lines
  float few=smoothstep(12.,110.,.8*d*d*uPix*uPix*uKeep);
  if(few>0.){ vec4 rf=texture(uRoofs,uv); vec3 c=toLin(rf.rgb); c=mix(vec3(dot(c,vec3(.3,.55,.15))),c,2.2)*1.42; float st=1.-t.a,cv=min(.62,rf.a*1.4)*(1.-smoothstep(.05,.15,st)); a=mix(a,max(c,0.),few*cv); a=mix(a,vec3(1.,.96,.86),few*smoothstep(.14,.20,st)*.9); }
  // painted form of the mountains. It grows with the distance and is zero where the near terrain takes over
  float f=smoothstep(4300.,9500.,d); vec2 sd=uSunDir.xz/max(length(uSunDir.xz),.2); float side=dot(n.xz,sd);
  float l=1.+f*(clamp(k,-.8,.8)*.30+clamp(side,-.7,.7)*.42); a*=mix(vec3(l),vec3(l*l,l*mix(1.,l,.5),l),step(l,1.));
  vec3 c=toonLight(a,n,mat3(viewMatrix)*n,vVP); c+=vec3(1.,.7,.35)*(1.-t.a)*uLamp*1.2; oC=vec4(aerial(c,vVP,V),1.); oN=vec4((mat3(viewMatrix)*n)*.5+.5,.35); }`; // .35 = outline id of the near ground

/** Grid of n x n quads with a skirt (y = 1 marks its lower edge). */
function patch(n) {
  const P = [],
    I = [],
    id = (i, j) => j * (n + 1) + i;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) P.push(i, 0, j);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      I.push(id(i, j), id(i + 1, j + 1), id(i + 1, j), id(i, j), id(i, j + 1), id(i + 1, j + 1));
  const ring = [];
  for (let i = 0; i < n; i++) ring.push([i, 0]);
  for (let j = 0; j < n; j++) ring.push([n, j]);
  for (let i = n; i > 0; i--) ring.push([i, n]);
  for (let j = n; j > 0; j--) ring.push([0, j]);
  const b = P.length / 3;
  for (const p of ring) P.push(p[0], 1, p[1]);
  ring.forEach((p, k) => {
    const e = (k + 1) % ring.length,
      q = ring[e];
    I.push(id(...p), id(...q), b + e, id(...p), b + e, b + k);
  });
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  const a = new THREE.InstancedBufferAttribute(new Float32Array(TILES * TILES * 2), 2);
  a.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aT', a);
  g.instanceCount = 0;
  return g;
}
/** Picture as raw values (no colour conversion, alpha kept separate). */
async function picture(app, name) {
  const b = await createImageBitmap(await (await app.file(name)).blob(), {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    }),
    t = new THREE.Texture(b);
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
const flat = (...c) => {
  const t = new THREE.DataTexture(new Uint8Array(c), 1, 1);
  t.needsUpdate = true;
  return t;
};

export async function create(app) {
  const [ground, relief, fine] = await Promise.all([
    picture(app, 'ground.png').catch((e) => {
      console.error('[farterrain] ground.png', e);
      return flat(0xa8, 0xcf, 0x7e, 255);
    }),
    picture(app, 'relief.png').catch(() => null),
    app.pack('height25.skt').catch(() => null),
  ]);
  let h = app.coarse.d,
    n = app.coarse.n,
    res = app.coarse.res;
  if (fine) {
    const { meta: m, arrays: A } = fine;
    h = new Float32Array(A.h.length);
    for (let i = 0; i < h.length; i++) h[i] = m.h0 + A.h[i] * m.hs;
    n = m.n;
    res = m.res;
  }
  const tH = new THREE.DataTexture(h, n, n, THREE.RedFormat, THREE.FloatType);
  tH.needsUpdate = true;
  G.uGround.value = ground;
  const per = TILE / res,
    top = fine ? 0 : 1,
    uni = {
      ...G,
      tH: { value: tH },
      uRelief: { value: relief || flat(127, 127, 127, 255) },
      uHasRelief: { value: relief ? 1 : 0 },
      uKeep: { value: 1 },
      uCell: { value: res },
      uMax: { value: n - 1 },
    },
    group = new THREE.Group();
  group.name = 'farterrain';
  const grid = [20, 10, 5].map((q, l) => {
    if (l < top) return null;
    const o = new THREE.Mesh(
      patch(q),
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: { ...uni, uRoofs: G.uRoofs, uStep: { value: per / q } },
        vertexShader: VERT,
        fragmentShader: FRAG,
      }),
    );
    o.frustumCulled = false;
    o.name = 'farterrain' + 500 / q;
    group.add(o);
    return o;
  });
  // per tile: height range and the error (m) of the 50 m and 100 m grids
  const nt = TILES * TILES,
    lo = new Float32Array(nt),
    hi = new Float32Array(nt),
    e50 = new Float32Array(nt),
    e100 = new Float32Array(nt),
    at = (i, j) => h[j * n + i];
  for (let tz = 0; tz < TILES; tz++)
    for (let tx = 0; tx < TILES; tx++) {
      const k = tz * TILES + tx,
        x = tx * per,
        z = tz * per;
      let a = 1e9,
        b = -1e9;
      for (let j = 0; j <= per; j++)
        for (let i = 0; i <= per; i++) {
          const y = at(x + i, z + j);
          if (y < a) a = y;
          if (y > b) b = y;
        }
      lo[k] = a;
      hi[k] = b;
      const err = (s) => {
        let e = 0;
        for (let j = 0; j <= per; j++)
          for (let i = 0; i <= per; i++) {
            const u = Math.min(per - s, i - (i % s)),
              v = Math.min(per - s, j - (j % s)),
              f = (i - u) / s,
              g = (j - v) / s,
              p = at(x + u, z + v),
              q = at(x + u + s, z + v),
              r = at(x + u, z + v + s),
              w = at(x + u + s, z + v + s);
            e = Math.max(
              e,
              Math.abs(at(x + i, z + j) - (f >= g ? p + (q - p) * f + (w - q) * g : p + (w - r) * f + (r - p) * g)),
            );
          }
        return e;
      };
      e50[k] = per > 10 ? err(per / 10) : 0;
      e100[k] = err(per / 5);
    }
  app.scene.add(group);
  const fr = new THREE.Frustum(),
    m = new THREE.Matrix4(),
    box = new THREE.Box3(),
    attr = grid.map((o) => o?.geometry.getAttribute('aT')),
    cnt = [0, 0, 0],
    last = new Float64Array(16);
  return {
    object: group,
    update() {
      const c = app.camera,
        p = c.position;
      uni.uKeep.value = 1 / Math.max(0.1, app.settings.far || 1);
      c.updateMatrixWorld();
      m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
      let same = true;
      for (let i = 0; i < 16; i++)
        if (last[i] !== m.elements[i]) {
          same = false;
          last[i] = m.elements[i];
        }
      if (same) return;
      fr.setFromProjectionMatrix(m, c.coordinateSystem, c.reversedDepth);
      const px = innerHeight / (2 * Math.tan((c.fov * Math.PI) / 360));
      cnt[0] = cnt[1] = cnt[2] = 0;
      for (let k = 0; k < nt; k++) {
        if (hi[k] < -2) continue;
        const tx = k % TILES,
          tz = (k / TILES) | 0,
          x = tx * TILE - 24000,
          z = tz * TILE - 24000,
          d = Math.max(
            400,
            Math.hypot(
              Math.max(x - p.x, 0, p.x - x - TILE),
              Math.max(z - p.z, 0, p.z - z - TILE),
              Math.max(0, p.y - hi[k]),
            ),
          ),
          g = 50 + d * 0.07; // margin: the camera may still move in this frame
        box.min.set(x - g, lo[k] - SKIRT - g, z - g);
        box.max.set(x + TILE + g, hi[k] + g, z + TILE + g);
        if (!fr.intersectsBox(box)) continue;
        const lim = (1.3 * d) / px,
          l = Math.max(top, e100[k] < lim ? 2 : e50[k] < lim ? 1 : 0),
          q = cnt[l]++;
        attr[l].array[q * 2] = tx;
        attr[l].array[q * 2 + 1] = tz;
      }
      grid.forEach((o, l) => {
        if (!o) return;
        o.geometry.instanceCount = cnt[l];
        o.visible = cnt[l] > 0;
        attr[l].clearUpdateRanges();
        attr[l].addUpdateRange(0, cnt[l] * 2);
        attr[l].needsUpdate = true;
      });
    },
  };
}
