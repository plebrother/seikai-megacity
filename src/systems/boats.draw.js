// Drawing of ships, piers and buoys: one InstancedMesh per prop and level of detail, names on the hulls, navigation lights.
// All positions are relative to an origin near the camera, so nothing trembles far from the middle of the map.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { buildProp } from '../engine/props.js';
import { toGeometry } from '../materials/city.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { additive, FRAG_HEAD, SPRITE, quads } from './nightlights.glow.js';

const NAMES = [
    '海晴丸 KAISEI',
    '青澜号 QINGLAN',
    '白鹭丸 SHIRASAGI',
    '远汐轮 YUANXI',
    '霁光丸 SEIKO',
    '星渚号 XINGZHU',
    '朝凪丸 ASANAGI',
    '云帆轮 YUNFAN',
    '汐见丸 SHIOMI',
    '虹之丸 NIJI',
  ],
  BRANDS = [
    '霁海汽船 SEIKAI',
    '蓝鲸航运 AOKUJIRA',
    '东浜海运 HIGASHI',
    '潮路 SHIOJI LINE',
    '澄海 SUMIUMI',
    '油津瓦斯 LNG',
  ],
  ROWS = NAMES.length + BRANDS.length;
const dyn = (a) => {
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  },
  push = (a, n) => {
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * a.itemSize);
    a.needsUpdate = true;
  };

function nameAtlas() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = ROWS * 128;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [...NAMES, ...BRANDS].forEach((t, i) => {
    g.font = `${i < NAMES.length ? 700 : 900} 104px "Noto Sans SC","Microsoft YaHei","PingFang SC",sans-serif`;
    g.fillText(t, 512, i * 128 + 69, 1000);
  });
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
/** Strips that follow the hull 0.2 m outside of it, for the plates of a prop (see boats.ships.js). */
function plateGeometry(def, m) {
  const pos = [],
    nor = [],
    uv = [],
    info = [],
    idx = [],
    P = m.pos,
    I = m.idx,
    L = def.size[2]; // info: 0 name / 1 brand, white or dark ink
  /** Outermost point of the hull on the line (y, z) on side s: [x, normal, tinted]. */
  const hull = (s, y, z) => {
    let best = 0,
      tri = -1;
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3,
        b = I[i + 1] * 3,
        c = I[i + 2] * 3,
        ay = P[a + 1] - y,
        by = P[b + 1] - y,
        cy = P[c + 1] - y;
      if ((ay > 0 && by > 0 && cy > 0) || (ay < 0 && by < 0 && cy < 0)) continue;
      const az = P[a + 2] - z,
        bz = P[b + 2] - z,
        cz = P[c + 2] - z,
        u = by * cz - bz * cy,
        v = cy * az - cz * ay,
        w = ay * bz - az * by,
        t = u + v + w;
      if (Math.abs(t) < 1e-9 || u / t < 0 || v / t < 0 || w / t < 0) continue;
      const x = (P[a] * u + P[b] * v + P[c] * w) / t;
      if (x * s > best) {
        best = x * s;
        tri = I[i];
      }
    }
    return tri < 0 ? null : [best * s, m.nor, tri];
  };
  const strip = (kind, row) => {
    // row(k, j): point on column k (left to right), j from 0 at the bottom to 1
    const base = pos.length / 3,
      n = row.n;
    for (let k = 0; k <= n; k++)
      for (let j = 0; j < 3; j++) {
        const q = row.at(k / n, j / 2);
        if (!q) {
          pos.length = nor.length = base * 3;
          uv.length = info.length = base * 2;
          return;
        }
        pos.push(...q.p);
        nor.push(...q.n);
        uv.push(0.5 + (k / n - 0.5) * (row.w / row.h / 8), j / 2);
        info.push(kind, q.ink);
      }
    for (let k = 0; k < n; k++)
      for (let j = 0; j < 2; j++) {
        const a = base + k * 3 + j;
        idx.push(a, a + 3, a + 4, a, a + 4, a + 1);
      }
  };
  for (const p of def.plates)
    for (const s of p[0] === 'bow' ? [1, -1] : [Math.sign(p[0])]) {
      const bow = p[0] === 'bow',
        [w, h] = bow ? [p[3], p[4]] : [p[4], p[5]],
        y0 = p[1],
        zc = bow ? L / 2 - p[2] - w / 2 : p[2];
      strip(bow ? 0 : 1, {
        n: bow ? 9 : 1,
        w,
        h,
        at: (u, j) => {
          const y = y0 + (j - 0.5) * h,
            z = zc + (0.5 - u) * w * s;
          const q = hull(s, y, z);
          if (!q) return null;
          const c = q[2] * 4,
            ink = m.col[c + 3] === 255 || m.col[c] + m.col[c + 1] + m.col[c + 2] < 480 ? 1 : 0;
          return { p: [(bow ? q[0] : p[0]) + s * (bow ? 0.2 : 0.1), y, z], n: [s, 0, 0], ink };
        },
      });
    }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry(),
    at = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  at('position', pos, 3);
  at('normal', nor, 3);
  at('uv', uv, 2);
  at('aInfo', info, 2);
  g.setIndex(idx);
  return g;
}
const plateMaterial = () =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...G, uNames: { value: nameAtlas() } },
    vertexShader: /* glsl */ `
in vec2 aInfo, aName; out vec3 vVP, vWP, vVN, vWN; out vec2 vUv; flat out vec3 vI;
void main(){
  vec4 lp=instanceMatrix*vec4(position,1.); vec3 ln=mat3(instanceMatrix)*normal; vec4 mv=modelViewMatrix*lp; vVP=mv.xyz; vWP=(modelMatrix*lp).xyz; vWN=normalize(ln); vVN=normalize(mat3(modelViewMatrix)*ln);
  float row=aInfo.x<.5?aName.x:aName.y; vUv=vec2(uv.x,1.-(row+1.-uv.y)/${ROWS}.); vI=vec3(aInfo.y,fract(length(instanceMatrix[0].xyz)*7.31+dot(instanceColor,vec3(3.1,5.3,7.7))),0.); gl_Position=projectionMatrix*mv;
}`,
    fragmentShader: /* glsl */ `precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; ${UNIFORMS}${FUNCS}
uniform sampler2D uNames; in vec3 vVP, vWP, vVN, vWN; in vec2 vUv; flat in vec3 vI;
void main(){ if(vUv.x<0.||vUv.x>1.||texture(uNames,vUv).r<.5) discard; vec3 n=normalize(vVN),a=toLin(vI.x>.5?vec3(.965,.957,.933):vec3(.29,.37,.55)); vec3 c=toonLight(a,normalize(vWN),n,vVP); c=aerial(c,vVP,normalize(vWP-uCamPos)); oColor=vec4(c,1.); oNormal=vec4(n*.5+.5,.35+.65*vI.y); }`,
  });

/** All instances of one prop at one level of detail. */
class Batch {
  constructor(pool, id, def, lod, cap) {
    const m = buildProp(def, id, lod);
    this.n = 0;
    this.ok = m.idx.length > 0;
    if (!this.ok) return;
    const o = (this.mesh = new THREE.InstancedMesh(toGeometry(m), pool.material, cap));
    this.X = dyn(o.instanceMatrix).array;
    o.instanceColor = dyn(new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3));
    this.C = o.instanceColor.array;
    o.name = `boats:${id}:${lod}`;
    o.frustumCulled = false;
    o.visible = false;
    if (lod === 0 || (lod === 1 && def.size[2] > 60)) o.layers.enable(1);
    pool.group.add(o);
    this.meshes = [o];
    if (lod === 0 && def.plates) {
      const g = plateGeometry(def, m);
      if (g) {
        const q = new THREE.InstancedMesh(g, (pool.plates ||= plateMaterial()), cap);
        q.instanceMatrix = o.instanceMatrix;
        q.instanceColor = o.instanceColor;
        g.setAttribute('aName', (this.names = dyn(new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2))));
        q.frustumCulled = false;
        q.name = 'boats:names';
        pool.group.add(q);
        this.meshes.push(q);
      }
    }
  }
  show() {
    for (const o of this.meshes) {
      o.count = this.n;
      o.visible = this.n > 0;
    }
    if (this.n) {
      push(this.mesh.instanceMatrix, this.n);
      push(this.mesh.instanceColor, this.n);
      if (this.names) push(this.names, this.n);
    }
  }
}
export class Fleet {
  constructor(scene, defs, material) {
    this.group = new THREE.Group();
    this.group.name = 'boats';
    scene.add(this.group);
    this.defs = defs;
    this.material = material;
    this.batches = new Map();
    this.caps = new Map();
    this.want = [];
  }
  /** Batch of a prop, or null while it waits to be built (then it is built by work()). */
  get(id, lod) {
    const k = id + lod,
      b = this.batches.get(k);
    if (b) return b.ok ? b : null;
    if (b === undefined) {
      this.batches.set(k, null);
      this.want.push([id, lod]);
    }
    return null;
  }
  work(ms) {
    const t = performance.now();
    while (this.want.length && performance.now() - t < ms) {
      const [id, lod] = this.want.shift();
      this.batches.set(id + lod, new Batch(this, id, this.defs.get(id), lod, this.caps.get(id) || 1));
    }
    return this.want.length;
  }
  clear() {
    for (const b of this.batches.values()) if (b?.ok) b.n = 0;
  }
  show() {
    for (const b of this.batches.values()) if (b?.ok) b.show();
  }
  /** Uploads the matrices again after some items moved. */
  move(live) {
    for (const it of live) it.b.dirty = true;
    for (const b of this.batches.values())
      if (b?.dirty) {
        b.dirty = false;
        push(b.mesh.instanceMatrix, b.n);
      }
  }
  static names(seed) {
    return [seed % NAMES.length, NAMES.length + ((seed >> 4) % 5)];
  }
  static get GAS() {
    return ROWS - 1;
  }
}
/**
 * Navigation lights: aPos = place, aDir = (sin, cos) of the heading, aKind = (kind, phase). Kinds: 0 masthead, 1 port, 2 starboard, 3 stern,
 * 4 white all round, 5 red, 6 green and 7 yellow flashing, 8 lanterns of a pleasure boat, 9 fishing lamps.
 */
export class Lights {
  constructor(group, cap) {
    this.cap = cap;
    this.n = 0;
    const at = (k) => new Float32Array(cap * k);
    this.g = quads({ aPos: [at(3), 3], aDir: [at(2), 2], aKind: [at(2), 2] }, 0);
    for (const k of ['aPos', 'aDir', 'aKind']) dyn(this.g.attributes[k]);
    this.mat = additive(
      /* glsl */ `${UNIFORMS}${SPRITE}
in vec3 aPos; in vec2 aDir, aKind; out vec2 vQ; out vec3 vC; out float vD;
void main(){
  int k=int(aKind.x+.5); vec3 e=uCamPos-(modelMatrix*vec4(aPos,1.)).xyz; float a=degrees(atan(dot(e.xz,vec2(aDir.y,-aDir.x)),dot(e.xz,aDir))),on=1.; // angle from the bow, to port positive
  if(k==0) on=1.-smoothstep(111.,115.,abs(a)); else if(k==1) on=step(-2.,a)*(1.-smoothstep(111.,115.,a)); else if(k==2) on=step(a,2.)*(1.-smoothstep(111.,115.,-a)); else if(k==3) on=smoothstep(111.,115.,abs(a));
  else if(k>=5&&k<=7){ float t=fract(uTime/4.+aKind.y); on=smoothstep(.0,.04,t)*(1.-smoothstep(.16,.24,t)); }
  vec3 c=k==1||k==5?vec3(1.,.13,.08):k==2||k==6?vec3(.08,1.,.42):k==7?vec3(1.,.72,.12):k==8?vec3(1.,.42,.16)*.3:k==9?vec3(.72,1.,.9)*.4:vec3(1.,.92,.74);
  float R=k==9?7.:k==8?5.5:k>=5?2.6:2.2,w; vec4 mv=modelViewMatrix*vec4(aPos,1.); vD=length(mv.xyz); gl_Position=on<.01?vec4(2.,2.,2.,1.):sprite(mv.xyz,position.xy,R,1.6,w); vQ=position.xy; vC=c*on*uLamp*max(w,.22)*1.5;
}`,
      `${FRAG_HEAD}
in vec2 vQ; in vec3 vC; in float vD; void main(){ emit(vC*ball(vQ),vD); }`,
    );
    const o = (this.mesh = new THREE.Mesh(this.g, this.mat));
    o.name = 'boats:lights';
    o.frustumCulled = false;
    o.renderOrder = 510;
    o.visible = false;
    group.add(o);
  }
  put(x, y, z, s, c, kind, phase) {
    const i = this.n;
    if (i >= this.cap) return;
    this.n++;
    const { aPos: P, aDir: D, aKind: K } = this.g.attributes;
    P.array[i * 3] = x;
    P.array[i * 3 + 1] = y;
    P.array[i * 3 + 2] = z;
    D.array[i * 2] = s;
    D.array[i * 2 + 1] = c;
    K.array[i * 2] = kind;
    K.array[i * 2 + 1] = phase;
  }
  show(on) {
    this.mesh.visible = on && this.n > 0;
    if (!this.mesh.visible) return;
    this.g.instanceCount = this.n;
    for (const k of ['aPos', 'aDir', 'aKind']) push(this.g.attributes[k], this.n);
  }
}
