// Foliage: material with painted leaves and a gentle wind for all tree and plant props and the 'foliage' bucket, cheap shadow casters
// for instanced trees, and the far forest that keeps the mountains covered beyond the streamed tiles.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS, FADE } from '../materials/common.glsl.js';
import { toGeometry } from '../materials/city.js';
import { buildProp } from '../engine/props.js';
import { ZONES, ZONE_LIST } from '../../core/constants.js';
import { hash01 } from '../../core/rng.js';
import { LANDMARKS } from '../../plan/masterplan.js';
import { mixHex } from '../../core/plantkit.js';
import { props as TREES } from '../props/trees.js';
import { standAt, forestTint } from '../layers/vegetation.js';

const LEAF = /* glsl */ `
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vn3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 o=vec2(0.,1.);
  return mix(mix(mix(h31(i),h31(i+o.yxx),f.x),mix(h31(i+o.xyx),h31(i+o.yyx),f.x),f.y),mix(mix(h31(i+o.xxy),h31(i+o.yxy),f.x),mix(h31(i+o.xyy),h31(i+1.),f.x),f.y),f.z); }
// Painted leaves: three sizes of dabs, each fades to its average before it gets smaller than two pixels. Returns brightness, bends the normal.
float leaves(vec3 q,inout vec3 wn){
  float w=length(fwidth(q)),b=0.,k=0.; vec3 f=1.-smoothstep(vec3(.22),vec3(.6),w*vec3(6.5,2.2,.7));
  if(f.z>0.){ float n=vn3(q*.7); b+=(smoothstep(.42,.6,n)-.5)*.10*f.z; k+=(n-.5)*.45*f.z; }
  if(f.y>0.){ float n=vn3(q*2.2+7.3); b+=(smoothstep(.5,.62,n)-.45)*.15*f.y; k+=(n-.5)*.8*f.y; }
  if(f.x>0.){ float n=vn3(q*6.5+3.1); b+=(smoothstep(.55,.66,n)-.36)*.12*f.x; k+=(n-.5)*.55*f.x; }
  wn=normalize(wn+uSunDir*k); return 1.+b;
}
// Leaves let light through: shaded parts stay bright, green turns teal, blossom keeps its pink instead of going violet.
vec3 leafLight(vec3 alb,vec3 wn,vec3 vn,vec3 vp){ float k=smoothstep(-.35,.65,dot(wn,uSunDir)),pk=clamp((alb.r-alb.g)*4.,0.,1.); vec3 c=toonLight(alb*mix(mix(vec3(.86,.98,1.02),vec3(1.12,.98,.88),pk),mix(vec3(1.05,1.04,.94),vec3(1.),pk),k),wn,vn,vp); return c+alb*mix(uSunCol,uShadeCol,.6)*(.08+.17*pk)*(1.-k); }
// Crowns of a distant forest would draw thousands of tiny ink lines: their normals and ids melt together with distance.
vec4 leafNormal(vec3 vn,float id,float dist){ float k=smoothstep(120.,520.,dist); vec3 up=mat3(viewMatrix)*vec3(0.,1.,0.); return vec4(normalize(mix(vn,up,k*.92))*.5+.5,mix(id,.5,k)); }
`;
/** Vertex colour times tint. Pink tints (wild cherries among the forest trees) must not mix with the green shade of the shared crown: it is turned into a pale one. */
const TINT = /* glsl */ `vec3 leafTint(vec3 c,vec3 t){ if(t.r>t.g*1.04){ float d=max(0.,c.g-c.r); c=min((c+d*vec3(1.,0.,.4))*(1.+d*1.7),1.); } return c*t; }`;
export function makeFoliageMaterial() {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...G, uFade: { value: 1 } },
    vertexShader: /* glsl */ `${TINT}
in vec4 aCol; in vec4 aMat; uniform float uTime; uniform vec3 uCamPos;
out vec3 vVP,vWP,vVN,vWN,vQ,vCol; flat out vec2 vId;
void main(){
  mat4 im=mat4(1.);
  #ifdef USE_INSTANCING
  im=instanceMatrix;
  #endif
  vec4 lp=im*vec4(position,1.); vec3 ln=mat3(im)*normal; vQ=lp.xyz; vec4 w=modelMatrix*lp; vec3 sw=vec3(0.);
  float near=1.-smoothstep(90.,260.,distance(w.xyz,uCamPos)),k=aMat.y/255.; // wind: the whole tree leans, the outline trembles
  if(near*k>0.){ float t=uTime*6.2831853/60.,p=im[3].x*.071+im[3].z*.053; vec2 s=vec2(sin(t*17.+p)+.5*sin(t*31.+p*2.3),.6*sin(t*21.+p*1.7)); sw.xz=near*k*(s*.075+.03*vec2(sin(t*97.+vQ.y*2.1+vQ.x*1.3),sin(t*83.+vQ.x*1.9+vQ.z))); }
  vWP=w.xyz+sw; vec4 mv=modelViewMatrix*lp; mv.xyz+=mat3(viewMatrix)*sw; vVP=mv.xyz; /* not through world coordinates: they are only good to a millimetre far from the origin */ vWN=normalize(mat3(modelMatrix)*ln); vVN=normalize(mat3(viewMatrix)*vWN);
  vCol=aCol.rgb; vId=vec2(aMat.x,.35+.6*fract(aMat.w*.0137+im[3].x*.137+im[3].z*.311));
  #ifdef USE_INSTANCING_COLOR
  vCol=aMat.x>22.5&&aMat.x<23.5?leafTint(vCol,instanceColor):vCol*instanceColor;
  #endif
  gl_Position=projectionMatrix*mv;
}`,
    fragmentShader: /* glsl */ `
precision highp float; precision highp int;
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal;
${UNIFORMS}${FUNCS}${FADE}${LEAF}
in vec3 vVP,vWP,vVN,vWN,vQ,vCol; flat in vec2 vId;
void main(){
  fadeTest(); vec3 wn=normalize(vWN),vn=normalize(vVN),V=normalize(vWP-uCamPos),alb=toLin(vCol); int id=int(vId.x+.5); vec3 c;
  if(id==23){ alb*=leaves(vQ,wn); c=leafLight(alb,wn,vn,vVP); }
  else if(id==5){ vec2 u=vec2(vQ.x+vQ.z,vQ.y*.22)*7.; float f=1.-smoothstep(.22,.6,fwidth(u.x)+fwidth(u.y)); alb*=1.+(vnoise(u)-.5)*.3*f; c=toonLight(alb,wn,vn,vVP); }
  else c=toonLight(alb,wn,vn,vVP);
  oColor=vec4(aerial(c,vVP,V),1.); oNormal=leafNormal(vn,vId.y,length(vVP));
}`,
  });
}

// ---------------------------------------------------------------------------------------- far forest
const CH = 2000,
  NEAR = 5200,
  FAR = 12000,
  STEP = 40; // chunk size, range of the 40 m domes, range of the 80 m domes (to the edge of a chunk)
/** Forest and park cells of the 40 m zone map. The zone raster reaches the browser only as minimap.png in the colours of ZONE_LIST. */
async function zoneMap(app) {
  const im = await createImageBitmap(await (await app.file('minimap.png')).blob(), {
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
    }),
    n = im.width,
    cv = new OffscreenCanvas(n, im.height),
    cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(im, 0, 0);
  const d = cx.getImageData(0, 0, n, im.height).data,
    z = new Uint8Array(n * im.height),
    key = [ZONES.FOREST, ZONES.PARK].map((k) => [k, ZONE_LIST[k].color]);
  for (let i = 0; i < z.length; i++)
    for (const [k, c] of key)
      if (
        Math.abs(d[i * 4] - (c >> 16)) +
          Math.abs(d[i * 4 + 1] - ((c >> 8) & 255)) +
          Math.abs(d[i * 4 + 2] - (c & 255)) <
        10
      )
        z[i] = k;
  return {
    n,
    m: im.height,
    z,
    at: (x, y) =>
      z[
        Math.min(im.height - 1, Math.max(0, Math.floor(((y + 24000) / 48000) * im.height))) * n +
          Math.min(n - 1, Math.max(0, Math.floor(((x + 24000) / 48000) * n)))
      ],
  };
}
/** Rock faces and settlements inside the forest: mean colour of each 40 m cell of the ground map, little green in it = no trees there. */
async function bareMap(app, n) {
  try {
    const im = await createImageBitmap(await (await app.file('ground.png')).blob(), {
        colorSpaceConversion: 'none',
        premultiplyAlpha: 'none',
        resizeWidth: n,
        resizeHeight: n,
        resizeQuality: 'medium',
      }),
      cx = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true });
    cx.drawImage(im, 0, 0);
    im.close();
    const d = cx.getImageData(0, 0, n, n).data,
      bare = new Uint8Array(n * n);
    for (let i = 0; i < bare.length; i++) if (d[i * 4 + 1] - (d[i * 4] + d[i * 4 + 2]) / 2 < 27) bare[i] = 1;
    return bare;
  } catch {
    return null;
  }
}
/** A far patch stands for about ten trees: a whole patch in blossom would be a pink ball three times as wide as a cherry tree, so it is only partly pink. */
const quiet = (c) => (c >> 16 > ((c >> 8) & 255) * 1.04 ? mixHex(c, 0xb4dc96, 0.55) : c);
async function farForest(app) {
  const Z = await zoneMap(app),
    N = 48000 / STEP,
    bare = await bareMap(app, N),
    busy = new Uint8Array(N * N),
    mark = (x, z, r) => {
      for (let j = Math.floor((z - r + 24000) / STEP); j <= (z + r + 24000) / STEP; j++)
        for (let i = Math.floor((x - r + 24000) / STEP); i <= (x + r + 24000) / STEP; i++)
          if (i >= 0 && j >= 0 && i < N && j < N) busy[j * N + i] = 1;
    };
  for (const l of LANDMARKS)
    if (l.w)
      for (let u = -l.w / 2; u <= l.w / 2; u += 30)
        for (let v = -l.d / 2; v <= l.d / 2; v += 30)
          mark(
            l.x + u * Math.cos(l.yaw) + v * Math.sin(l.yaw),
            l.z - u * Math.sin(l.yaw) + v * Math.cos(l.yaw),
            l.id === 'observatory' ? 45 : 12,
          );
  try {
    for (const e of await app.json('majors.json'))
      if (e.st !== 'T' && e.p)
        for (let i = 1; i < e.p.length; i++) {
          const a = e.p[i - 1],
            b = e.p[i],
            L = Math.hypot(b[0] - a[0], b[2] - a[2]);
          for (let s = 0; s <= L; s += 25)
            mark(a[0] + ((b[0] - a[0]) * s) / (L || 1), a[2] + ((b[2] - a[2]) * s) / (L || 1), e.w / 2 + 4);
        }
  } catch {
    /* no road list: patches may cover a far road */
  }
  const base = toGeometry(buildProp(TREES.forest_tree, 'forest_tree', 2)),
    group = new THREE.Group(),
    chunks = [];
  group.name = 'farforest';
  const mat = (coarse) =>
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { ...G },
      vertexShader: /* glsl */ `${TINT}
in vec4 aCol,aP,aT; in vec2 aG; uniform sampler2D uTileMask; uniform vec3 uCamPos; out vec3 vVP,vWP,vWN,vCol;
void main(){ vec2 o=modelMatrix[3].xz+aP.xz; ivec2 t=clamp(ivec2(floor((o+24000.)/500.)),ivec2(0),ivec2(95)); if(texelFetch(uTileMask,t,0).r>.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float a=aT.a*6.2831853,c=cos(a),s=sin(a); vec3 p=position; if(p.y<3.) p.y-=10.; p*=vec3(${coarse ? '4.9,1.9,4.9' : '2.5,1.35,2.5'}); p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); vWN=vec3(normal.x*c+normal.z*s,normal.y,-normal.x*s+normal.z*c);
  vec2 g=aG*2.;${coarse ? ' p.xz+=20.;' : ''} p.y+=dot(g,p.xz); vWN.xz-=g*vWN.y; // the patch lies on the slope
  p*=1.-smoothstep(8000.,${FAR}.,length(vec3(o.x-uCamPos.x,uCamPos.y*.6,o.y-uCamPos.z))); // the last patches sink into the painted ground: no edge along the chunks
  vWP=vec3(o.x,aP.y,o.y)+p; vec4 v=vec4(mat3(viewMatrix)*(vWP-uCamPos),1.); vVP=v.xyz; vCol=leafTint(aCol.rgb,aT.rgb)*aP.w; gl_Position=projectionMatrix*v; }`,
      fragmentShader: /* glsl */ `
precision highp float; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; ${UNIFORMS}${FUNCS}${LEAF} in vec3 vVP,vWP,vWN,vCol;
void main(){ vec3 n=normalize(vWN),V=normalize(vWP-uCamPos); oC=vec4(aerial(leafLight(toLin(vCol),n,mat3(viewMatrix)*n,vVP),vVP,V),1.); oN=leafNormal(mat3(viewMatrix)*n,.5,1e4); }`,
    });
  const M = [mat(false), mat(true)],
    nc = 48000 / CH,
    k = CH / STEP;
  let count = 0;
  for (let cj = 0; cj < nc; cj++)
    for (let ci = 0; ci < nc; ci++) {
      const A = [],
        B = [];
      let y0 = 1e9,
        y1 = -1e9;
      for (let j = 0; j < k; j++)
        for (let i = 0; i < k; i++) {
          const gi = ci * k + i,
            gj = cj * k + j,
            lx = (i + 0.5) * STEP,
            lz = (j + 0.5) * STEP,
            x = ci * CH - 24000 + lx,
            z = cj * CH - 24000 + lz,
            q = Z.at(x, z);
          if (
            !q ||
            busy[gj * N + gi] ||
            (bare?.[gj * N + gi] && q === ZONES.FOREST) ||
            (q === ZONES.PARK && hash01(gi, gj, 5) < 0.6)
          )
            continue;
          const jx = (hash01(gi, gj, 1) - 0.5) * 28,
            jz = (hash01(gi, gj, 2) - 0.5) * 28,
            y = app.coarse.at(x + jx, z + jz);
          if (y < 0.8) continue;
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
          const s = standAt(x, z, y),
            c = forestTint(s, hash01(gi, gj, 3)),
            gr = (a) => Math.round(Math.max(-1, Math.min(1, a / 160)) * 127),
            H = (u, v) => app.coarse.at(x + jx + u, z + jz + v);
          const gx = H(40, 0) - H(-40, 0),
            gz = H(0, 40) - H(0, -40);
          if (Math.hypot(gx, gz) > 104) continue;
          /* rock face */ ((gi | gj) & 1 ? B : A).push([
            lx + jx,
            y,
            lz + jz,
            (s.kind === 'cedar' ? 0.8 : 0.94) + 0.1 * hash01(gi, gj, 4),
            quiet(c),
            Math.floor(hash01(gi, gj, 6) * 255),
            gr(gx),
            gr(gz),
          ]);
        }
      const L = [...A, ...B];
      if (!L.length) continue;
      const P = new Float32Array(L.length * 4),
        T = new Uint8Array(L.length * 4),
        S = new Int8Array(L.length * 2);
      L.forEach((e, i) => {
        P.set(e.slice(0, 4), i * 4);
        T.set([e[4] >> 16, (e[4] >> 8) & 255, e[4] & 255, e[5]], i * 4);
        S.set([e[6], e[7]], i * 2);
      });
      const g = new THREE.InstancedBufferGeometry();
      for (const n of ['position', 'normal', 'aCol']) g.setAttribute(n, base.getAttribute(n));
      g.setIndex(base.index);
      g.setAttribute('aP', new THREE.InstancedBufferAttribute(P, 4));
      g.setAttribute('aT', new THREE.InstancedBufferAttribute(T, 4, true));
      g.setAttribute('aG', new THREE.InstancedBufferAttribute(S, 2, true));
      g.instanceCount = L.length;
      g.boundingBox = new THREE.Box3(
        new THREE.Vector3(-30, y0 - 80, -30),
        new THREE.Vector3(CH + 70, y1 + 90, CH + 70),
      );
      g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
      const o = new THREE.Mesh(g, M[0]);
      o.position.set(ci * CH - 24000, 0, cj * CH - 24000);
      o.matrixAutoUpdate = false;
      o.updateMatrix();
      o.userData = { n: L.length, half: A.length };
      group.add(o);
      chunks.push(o);
      count += L.length;
    }
  if (!count) console.warn('[foliage] no forest found in minimap.png, far forest is off');
  const R2 = Math.hypot(CH, CH) / 2;
  const streamed = (o) => {
    const m = app.tiles?.maskData;
    if (!m) return false;
    const x = Math.round((o.position.x + 24000) / 500),
      z = Math.round((o.position.z + 24000) / 500);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (!m[(z + j) * 96 + x + i]) return false;
    return true;
  };
  return {
    group,
    count,
    update(c) {
      for (const o of chunks) {
        const d = Math.hypot(o.position.x + CH / 2 - c.x, o.position.z + CH / 2 - c.z, c.y * 0.6),
          near = d - R2 < NEAR;
        o.visible = d - R2 < FAR && !(d < 6000 && streamed(o));
        if (o.visible) {
          o.material = M[near ? 0 : 1];
          o.geometry.instanceCount = near ? o.userData.n : o.userData.half;
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------------------- system
export async function create(app) {
  const mat = (app.materials.foliage = makeFoliageMaterial()),
    casters = new Map(),
    ours = (id) => {
      const f = app.props?.defs.get(id)?.file;
      return f === 'trees' || f === 'plants';
    };
  /** Simple crown a little inside the visible one: a fraction of the triangles in four shadow maps, and never shades the crown it stands in for. */
  const caster = (id) => {
    let g = casters.get(id);
    if (g === undefined) {
      const d = app.props.defs.get(id),
        m = buildProp(d, id, d.shadowLod ?? 1);
      if (m)
        for (let i = 0; i < m.pos.length / 3; i++)
          if (m.mat[i * 4] === 23) for (let k = 0; k < 3; k++) m.pos[i * 3 + k] -= (m.nor[i * 4 + k] / 127) * 0.4;
      g = m ? toGeometry(m) : null;
      casters.set(id, g);
    }
    return g;
  };
  function dress(group, lod) {
    if (!group || group.userData.dressed) return;
    group.userData.dressed = true;
    for (const o of [...group.children]) {
      if (o.name === 'foliage') {
        o.material = mat;
        if (lod === 2) o.layers.disable(1);
        continue;
      }
      if (!o.isInstancedMesh || !o.name.startsWith('prop:')) continue;
      const id = o.name.slice(5);
      if (!ours(id)) continue;
      o.material = mat;
      const forest = id.startsWith('forest_');
      if (lod === 1 && forest) o.layers.disable(1);
      if (lod !== 0 || app.props.defs.get(id).file !== 'trees' || !o.layers.isEnabled(1)) continue;
      const g = caster(id);
      if (!g) continue;
      o.layers.disable(1);
      const s = new THREE.InstancedMesh(g, mat, o.count);
      s.instanceMatrix = o.instanceMatrix;
      s.name = 'shadow:' + id;
      s.layers.set(1);
      group.add(s);
    }
  }
  app.tiles?.onCell((ev, cell) => {
    if (ev === 'show') dress(cell.g, cell.lod);
  });
  let far = null;
  try {
    far = await farForest(app);
    app.scene.add(far.group);
  } catch (e) {
    console.warn('[foliage] far forest:', e.message);
  }
  let nl = -1;
  const marks = () => {
    const g = app.landmarks?.items;
    if (!g) return;
    let n = 0;
    for (const q of g) for (const o of q.lod) if (o) n++;
    if (n === nl) return;
    nl = n;
    for (const q of g) q.lod.forEach((o, i) => dress(o, i));
  };
  return {
    material: mat,
    far,
    update() {
      far?.update(app.camera.position);
      marks();
    },
  };
}
/** lab.html?module=/src/systems/foliage.js[&lod=1][&ids=tree_sakura,...]: the props with their tints in this material. */
export async function lab(app) {
  const { loadProps } = await import('../engine/props.js'),
    { defs } = await loadProps(),
    P = app.params,
    lod = +(P.get('lod') || 0),
    ids = P.get('ids')?.split(',') || Object.keys(TREES).filter((i) => i !== 'forest_clump'),
    mat = makeFoliageMaterial(),
    o = new THREE.Object3D(),
    c = new THREE.Color(),
    info = [];
  let x = 0;
  for (const id of ids) {
    const d = defs.get(id),
      m = buildProp(d, id, lod);
    if (!m) continue;
    const w = Math.max(m.box[3] - m.box[0], 1.5) * 1.12,
      I = new THREE.InstancedMesh(toGeometry(m), mat, 3);
    x += w / 2;
    for (let i = 0; i < 3; i++) {
      o.position.set(x, 0, -i * w * 1.05);
      o.rotation.y = i * 2.1;
      o.scale.setScalar([1, 0.86, 1.12][i]);
      o.updateMatrix();
      I.setMatrixAt(i, o.matrix);
      I.setColorAt(i, c.setHex((d.tint || [0xffffff])[(i * 4) % (d.tint?.length || 1)], THREE.LinearSRGBColorSpace));
    }
    I.layers.enable(1);
    app.scene.add(I);
    info.push(`${id} ${m.idx.length / 3}`);
    x += w / 2;
  }
  return { center: [x / 2, 4, -6], radius: x / 2, info };
}
