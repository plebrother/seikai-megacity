// Clouds: painted cumulus on camera-facing cards plus a thin cirrus veil.
// The atlas is painted once on the GPU: every cloud is a pile of a few hundred puffs drawn as spheres with a depth test
// (surface direction in RG), then a second pass adds occlusion (B) and a soft foot (A). The light is applied live, so the same
// painting works at noon, in the evening and by moonlight. Cards sit at real places on rings around the city.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { SKY_GLSL } from './sky.js';
import { Rng, hashN } from '../../core/rng.js';
import { Noise } from '../../core/noise.js';

const COLS = 4,
  ROWS = 6,
  TW = 1024,
  TH = 512,
  SIDE = 18; // tiles 0..SIDE-1 seen from the side, the rest from below
const SEED = 7121;
const NOISE =
  'float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }';

/** Puffs of one cloud, in units of half the tile width: x -1..1, y 0..1. Returns flat [x,y,z,r,...]. */
function puffs(tile) {
  const r = new Rng(hashN(SEED, tile)),
    out = [],
    add = (x, y, z, q) => {
      const ok = Math.abs(x) + q < 0.965 && y + q < 0.965 && y - q > -0.4;
      if (ok) out.push(x, y, z, q);
      return ok;
    };
  const grow = (x, y, z, q, depth, out2) => {
    // cauliflower: small puffs on the upper outside of big ones
    const n = r.i(2, 4);
    for (let i = 0; i < n; i++) {
      const a = r.f(-0.3, Math.PI + 0.3),
        b = r.f(-0.35, 0.7),
        c = Math.cos(b),
        k = r.f(0.42, 0.66),
        qq = q * k,
        d = q * r.f(0.62, 0.86);
      const nx = x + Math.cos(a) * c * d * out2,
        ny = y + Math.sin(a) * c * d,
        nz = z + Math.sin(b) * d;
      const ok = add(nx, ny, nz, qq);
      if (depth > 0 && r.chance(0.7) && ok) grow(nx, ny, nz, qq, depth - 1, 1);
    }
  };
  if (tile < SIDE) {
    const kind = tile % 3,
      T = []; // 0 broad bank, 1 towering, 2 small and flat
    const n = kind === 0 ? r.i(4, 6) : kind === 1 ? r.i(2, 4) : r.i(2, 3),
      H = kind === 0 ? r.f(0.46, 0.62) : kind === 1 ? r.f(0.7, 0.84) : r.f(0.26, 0.4);
    const mx = r.f(-0.28, 0.28);
    T.push([mx, H, kind === 1 ? r.f(0.3, 0.42) : r.f(0.3, 0.4)]);
    for (let i = 1; i < n; i++) {
      const s = i % 2 ? 1 : -1,
        x = Math.max(-0.66, Math.min(0.66, mx + s * r.f(0.22, 0.34) * Math.ceil(i / 2) * (kind === 0 ? 1.15 : 1)));
      T.push([x, H * r.f(0.36, 0.8) * (1 - 0.35 * Math.abs(x - mx)), r.f(0.18, 0.32)]);
    }
    for (const [cx, h, w] of T)
      for (let y = 0.08; y < h * 0.86; y += 0.045) {
        const W = w * Math.sqrt(Math.max(0, 1 - Math.pow(y / h, 2.2))) * 0.9,
          q = Math.min(0.13, Math.max(0.05, h * 0.86 - y));
        for (let x = -W; x <= W; x += q * 0.8) add(cx + x, y, -0.12, q);
      } // solid core, so that no sky shows between the puffs
    for (const [cx, h, w] of T)
      for (let y = 0.09, row = 0; y < h; row++) {
        const t = y / h,
          q = (0.092 + 0.12 * (1 - t)) * r.f(0.72, 1.32) * (kind === 2 ? 0.68 : 1),
          W = w * Math.sqrt(Math.max(0.03, 1 - Math.pow(t, 2.4))) * (row ? 1 : 1.12),
          m = Math.max(1, Math.round((2 * W) / (q * 1.3)));
        for (let i = 0; i < m; i++) {
          const u = m > 1 ? (i / (m - 1)) * 2 - 1 : 0,
            x = cx + u * W + r.f(-0.3, 0.3) * q,
            z = Math.sqrt(Math.max(0, 1 - u * u)) * w * 0.55 + r.f(-0.06, 0.06),
            yy = y + r.f(-0.5, 0.5) * q,
            k = q * r.f(0.68, 1.36) * (1 - 0.25 * Math.abs(u));
          if (!add(x, yy, z, k)) continue;
          for (let e = r.i(4, 7); e > 0; e--) {
            const a = r.f(-0.5, Math.PI + 0.5),
              b = k * r.f(0.16, 0.34);
            add(x + Math.cos(a) * k * 0.9, yy + Math.sin(a) * k * 0.9, z - k * 0.12, b);
          }
          /* fine scallops on the outline */ grow(x, yy, z, k, t > 0.35 || Math.abs(u) > 0.7 ? 1 : 0, 1);
        }
        y += q * 0.95;
      }
    for (let i = r.i(2, 5); i > 0; i--) {
      const x = r.f(-0.8, 0.8),
        q = r.f(0.03, 0.06);
      for (let j = 0; j < 4; j++) add(x + (j - 1.5) * q * 1.2, 0.1 + r.f(0, 0.5) * q, -0.1, q * r.f(0.7, 1.1));
    } // torn scraps at the foot
  } else {
    // seen from below: loose heaps without a flat base
    const n = r.i(3, 6),
      tilt = r.f(-0.25, 0.25);
    for (let i = 0; i < n; i++) {
      const cx = r.f(-0.62, 0.62),
        cy = 0.5 + cx * tilt + r.f(-0.14, 0.14),
        R = r.f(0.1, 0.2) * (1 - 0.4 * Math.abs(cx));
      for (let j = r.i(8, 14); j > 0; j--) {
        const a = r.f(0, 6.283),
          d = Math.sqrt(r.next()) * R,
          q = r.f(0.06, 0.12) * (1.2 - (0.6 * d) / R),
          x = cx + Math.cos(a) * d * 1.7,
          y = cy + Math.sin(a) * d * 0.85;
        add(x, y, r.f(0, 0.1), q);
        for (let k = r.i(3, 5); k > 0; k--) {
          const b = r.f(0, 6.283);
          add(x + Math.cos(b) * q * 0.9, y + Math.sin(b) * q * 0.85, r.f(-0.02, 0.06), q * r.f(0.35, 0.6));
        }
      }
    }
  }
  return out;
}
/** Paints the atlas. Blocks for some milliseconds of GPU time, once. */
function paintAtlas(renderer) {
  const W = COLS * TW,
    H = ROWS * TH,
    P = [],
    T = [],
    rev = renderer.state.buffers.depth.getReversed();
  for (let t = 0; t < COLS * ROWS; t++) {
    const p = puffs(t);
    for (let i = 0; i < p.length; i++) P.push(p[i]);
    for (let i = 0; i < p.length / 4; i++) T.push(t);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4));
  g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(T), 1));
  g.instanceCount = T.length;
  const vs = `in vec4 aP; in float aT; out vec2 vL; flat out vec4 vS; flat out float vT; void main(){ vS=aP; vT=aT; vL=aP.xy+position.xy*aP.w*1.35; vec2 o=vec2(mod(aT,${COLS}.),floor(aT/${COLS}.)); vec2 p=(o+vec2(vL.x*.5+.5,clamp(vL.y,0.,1.)))/vec2(${COLS}.,${ROWS}.); vL.y=clamp(vL.y,0.,1.); gl_Position=vec4(p*2.-1.,0.,1.); }`;
  const m1 = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: vs,
    uniforms: { uRev: { value: rev ? 1 : 0 } },
    fragmentShader: `precision highp float; out vec4 o; in vec2 vL; flat in vec4 vS; flat in float vT; uniform float uRev; ${NOISE}
    void main(){ vec2 q=vL*vec2(1.,1.)+vT*17.3; vec2 w=(vec2(vnoise(q*7.),vnoise(q*7.+31.))-.5)*.050+(vec2(vnoise(q*19.),vnoise(q*19.+57.))-.5)*.020+(vec2(vnoise(q*47.),vnoise(q*47.+11.))-.5)*.0075; // one shared warp: outlines wobble like a brush, spheres stay joined
      float foot=.095+.030*(vnoise(vec2(q.x*5.,vT))-.5)+.014*(vnoise(vec2(q.x*17.,vT+3.))-.5); if(vT<${SIDE - 0.5}&&vL.y<foot) discard;
      vec2 d=(vL+w-vS.xy)/vS.w; float r2=dot(d,d); if(r2>1.) discard; float nz=sqrt(1.-r2),z=clamp(vS.z+nz*vS.w,-.45,.95)*.7+.32; gl_FragDepth=uRev>.5?z:1.-z; o=vec4(d*.5+.5,z,1.); }`,
  });
  const rt1 = new THREE.WebGLRenderTarget(W, H, { samples: 4, depthBuffer: true, generateMipmaps: false }),
    rt2 = new THREE.WebGLRenderTarget(W, H, {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      anisotropy: 4,
    });
  const m2 = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
    uniforms: { t: { value: rt1.texture } },
    vertexShader: 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `precision highp float; out vec4 o; in vec2 vUv; uniform sampler2D t; ${NOISE}
    void main(){ vec2 S=vec2(${COLS}.,${ROWS}.),g=vUv*S,i=floor(g),f=g-i; vec4 c=texture(t,vUv); if(c.a<.004){ o=vec4(.5,.5,.5,0.); return; } vec3 q=c.rgb/c.a; float T=i.x+i.y*S.x;
      float occ=0.,n=0.,above=0.; for(int k=0;k<40;k++){ float a=float(k)*2.39996,r=.012+.125*sqrt(float(k)/40.); vec2 p=clamp(f+vec2(cos(a)*.5,sin(a))*r,.004,.996); vec4 s=textureLod(t,(i+p)/S,0.); if(s.a>.5) occ+=clamp((s.b/s.a-q.z-.015)*7.,0.,1.); n+=1.; }
      vec3 bl=vec3(0.); for(int k=0;k<48;k++){ float a=float(k)*2.39996,r=.052*sqrt(float(k)/48.); vec4 s=textureLod(t,(i+clamp(f+vec2(cos(a)*.5,sin(a))*r,.004,.996))/S,0.); float w=s.a*(1.-float(k)/64.); bl+=vec3(s.rg/max(s.a,.01)*w,w); } q.xy=mix(q.xy,bl.xy/max(bl.z,.01),.70); // brush out the creases between puffs
      for(int k=1;k<=12;k++) above+=textureLod(t,(i+vec2(f.x,min(f.y+float(k)*.045,.996)))/S,0.).a/12.; occ/=n;
      float side=step(T,${SIDE - 0.5}), open=(1.-min(1.,occ*1.9))*.62+(1.-above*mix(.55,1.,side))*.38;
      float w=vnoise(vec2(f.x*9.+T*5.,f.y*13.))*.6+vnoise(vec2(f.x*23.,f.y*31.+T))*.4; float foot=mix(1.,smoothstep(.075,.165+.09*w,f.y),side); // the foot thins out in wisps
      o=vec4(q.xy,open,c.a*foot); }`,
  });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    s = new THREE.Scene(),
    a = new THREE.Mesh(g, m1),
    b = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m2);
  a.frustumCulled = b.frustumCulled = false;
  const old = renderer.getRenderTarget(),
    auto = renderer.autoClear,
    col = renderer.getClearColor(new THREE.Color()),
    al = renderer.getClearAlpha();
  renderer.autoClear = true;
  renderer.setClearColor(0, 0);
  s.add(a);
  renderer.setRenderTarget(rt1);
  renderer.render(s, cam);
  s.remove(a);
  s.add(b);
  renderer.setRenderTarget(rt2);
  renderer.render(s, cam);
  renderer.setRenderTarget(old);
  renderer.autoClear = auto;
  renderer.setClearColor(col, al);
  rt1.dispose();
  g.dispose();
  m1.dispose();
  m2.dispose();
  b.geometry.dispose();
  return rt2.texture;
}
/** Tiling 512 texture: R cirrus streaks, G cloud cover for shadows on the ground (about 14 km per repeat). */
function veilTexture() {
  const n = 512,
    d = new Uint8Array(n * n * 4),
    N = new Noise(hashN(SEED, 99)),
    v = new Float32Array(n * n),
    w = new Float32Array(n * n);
  // the torus is cut out of a 4D space by blending: two shifted copies cross-faded over the last quarter
  const f = (x, y) => {
      const q = N.fbm(x * 1.1, y * 1.6, 2) * 0.55;
      return N.ridged(x * 1.3 + q, y * 7 + q * 3.2, 5) * (0.55 + 0.45 * N.fbm(x * 1.7 + 9, y * 1.7, 3));
    },
    s = (x, y) => N.fbm(x * 3.1 + 40, y * 3.1, 5);
  const seam = (fn, x, y) => {
    const e = 0.25,
      a = Math.max(0, (x - 1 + e) / e),
      b = Math.max(0, (y - 1 + e) / e),
      A = a * a * (3 - 2 * a),
      B = b * b * (3 - 2 * b);
    let r = fn(x, y) * (1 - A) * (1 - B);
    if (A) r += fn(x - 1, y) * A * (1 - B);
    if (B) r += fn(x, y - 1) * (1 - A) * B;
    if (A && B) r += fn(x - 1, y - 1) * A * B;
    return r;
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      v[k] = seam(f, i / n, j / n);
      w[k] = seam(s, i / n, j / n);
    }
  const st = (a, lo, hi) => {
      const q = Float32Array.from(a).sort(),
        l = q[(q.length * lo) | 0],
        h = q[(q.length * hi) | 0];
      return (x) => Math.max(0, Math.min(1, (x - l) / (h - l)));
    },
    V = st(v, 0.45, 0.995),
    S = st(w, 0.62, 0.8); // by share of area
  for (let k = 0; k < n * n; k++) {
    const q = S(w[k]);
    d[k * 4] = V(v[k]) * 255;
    d[k * 4 + 1] = q * q * (3 - 2 * q) * 255;
    d[k * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
/** Every cloud: [azimuth, ring radius or 0 = on the sky dome, height of the foot in m (dome: elevation), speed], [half width, height, tile, shape seed (sign = mirrored)].
 *  Rings: far bank, middle, near. Widths and heights in metres, on the dome in radians. */
function layout() {
  const r = new Rng(hashN(SEED, 5)),
    A = [],
    B = [];
  let last = -1;
  const tile = (kinds) => {
    let t;
    do t = r.i(0, SIDE - 1);
    while (t === last || !kinds.includes(t % 3));
    last = t;
    return t;
  };
  const ring = (n, R, y, w, h, om, kinds, gap) => {
    for (let i = 0; i < n; i++) {
      const az = ((i + r.f(-0.38, 0.38)) / n) * 6.28318;
      if (r.chance(gap)) continue;
      const t = tile(kinds),
        k = r.f(w[0], w[1]) * (t % 3 === 2 ? 0.7 : 1);
      A.push(az, R * r.f(0.97, 1.03), r.f(y[0], y[1]), om);
      B.push(k, k * r.f(h[0], h[1]), t, r.f(1, 90) * r.sign());
    }
  };
  ring(26, 142000, [500, 1500], [19000, 32000], [0.74, 0.98], 0.9e-4, [0, 1, 0], 0.1);
  ring(17, 124000, [2200, 4600], [16000, 28000], [0.8, 1.02], 1.1e-4, [1, 0], 0.22);
  ring(14, 86000, [3600, 7000], [9000, 18000], [0.76, 1.0], 1.5e-4, [0, 2, 1], 0.24);
  for (let i = 0; i < 15; i++) {
    if (r.chance(0.12)) continue;
    const w = r.f(0.18, 0.38),
      t = tile([0, 2, 1]);
    A.push(((i + r.f(-0.35, 0.35)) / 15) * 6.28318, 0, r.f(0.21, 0.42), 2.1e-4);
    B.push(w, w * r.f(0.74, 0.98), t, r.f(1, 90) * r.sign());
  }
  for (let i = 0; i < 13; i++) {
    const w = r.f(0.22, 0.46);
    A.push(((i * 0.618 + r.f(-0.03, 0.03)) % 1) * 6.28318, 0, r.f(0.72, 1.32), 2.6e-4);
    B.push(w, w * r.f(0.7, 1), SIDE + (i % (COLS * ROWS - SIDE)), r.f(1, 90) * r.sign());
  }
  return { A: new Float32Array(A), B: new Float32Array(B), n: A.length / 4 };
}
const VERT = /* glsl */ `in vec4 aA,aB; uniform vec3 uCamPos,uSunDir; uniform float uDrift,uFar,uCloudAmount; out vec2 vT; out vec3 vD; flat out vec3 vL; flat out vec4 vI;
void main(){
  float az=aA.x+uDrift*aA.w; vec3 h=vec3(sin(az),0.,-cos(az)),P; float dome=step(aA.y,1.),side=step(aB.z,${SIDE - 0.5});
  if(dome>.5) P=vec3(h.x*cos(aA.z),sin(aA.z),h.z*cos(aA.z)); else P=h*aA.y+vec3(0.,aA.z,0.)-uCamPos;
  float D=length(P); vec3 f=P/D; vec3 r=normalize(vec3(-f.z,0.,f.x)),u=mix(cross(r,f),vec3(0.,1.,0.),side*(1.-dome));
  // coming close to a card would show that it is flat: it thins out; near the volcano the middle rings stay open
  float fade=dome>.5?1.:smoothstep(20000.,42000.,D); float w=abs(mod(az-5.105+9.42478,6.28318)-3.14159); if(dome<.5&&aA.y<100000.) fade*=smoothstep(.12,.34,w);
  // high clouds turn halfway towards the picture plane: their feet would lean too much near the edge of a wide view. The light keeps the old axes
  vec3 L=vec3(dot(uSunDir,r)*sign(aB.w),dot(uSunDir,u),-dot(uSunDir,f)); if(dome*side>.5){ vec3 cr=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x); r=normalize(mix(r,cr,.62*smoothstep(.15,.75,dot(r,cr)))); u=normalize(cross(r,f)); }
  vec3 q=P+r*position.x*aB.x+u*position.y*aB.y; float k=min(1.,uFar*.92/max(D,1.)); if(dome>.5) k=uFar*.5; // beyond the far plane: same picture, pulled in
  vD=q; vT=vec2(position.x*sign(aB.w),position.y); vL=L; vI=vec4(aB.z,abs(aB.w),fade,dome>.5?0.:aA.y);
  gl_Position=fade*uCloudAmount<.004?vec4(2.,2.,2.,1.):projectionMatrix*vec4(mat3(viewMatrix)*(q*k),1.);
}`;
const FRAG = /* glsl */ `precision highp float; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; ${UNIFORMS}${FUNCS}${SKY_GLSL}
uniform sampler2D uAtlas; uniform float uDrift,uCloudAmount; in vec2 vT; in vec3 vD; flat in vec3 vL; flat in vec4 vI;
void main(){
  // every card bends its painting a little differently, so the same tile is never recognised; the bend creeps, the cloud lives
  vec2 s=vec2(vT.x*.5+.5,vT.y); vec2 q=s*vec2(1.7,1.1)+vI.y; vec2 b=(vec2(vnoise(q+uDrift*.004),vnoise(q+37.-uDrift*.003))-.5)*vec2(.10,.075)*smoothstep(.0,.16,s.x)*smoothstep(1.,.84,s.x)*smoothstep(.0,.3,s.y)*smoothstep(1.,.8,s.y);
  vec2 uv=clamp(s+b,.003,.997),dx=dFdx(s),dy=dFdy(s),S=vec2(${COLS}.,${ROWS}.),o=vec2(mod(vI.x,S.x),floor(vI.x/S.x));
  vec4 t=textureGrad(uAtlas,(o+uv)/S,dx/S,dy/S); float a=t.a; if(a<.01) discard;
  vec3 d=normalize(vD),n; n.xy=t.xy*2.-1.; n.z=sqrt(max(0.,1.-dot(n.xy,n.xy))); float side=step(vI.x,${SIDE - 0.5});
  vec3 L=vL+mix(vec3(0.,.10,.10),vec3(0.,.38,.55),side); L.z=min(L.z,.55); L=normalize(L); /* the front never gets the full light, or clouds opposite the sun would lose their form */ float back=clamp(-vL.z,0.,1.),nl=dot(n,L);
  float v=nl*.66+(t.b-.66)*.92+.42*(s.y-.40)*side, lit=smoothstep(.02,.32,v),hi=smoothstep(.36,.64,v),deep=smoothstep(.02,-.36,v);
  float e=duskAmount(); vec3 white=uSunCol*mix(vec3(.97,.985,1.03),vec3(1.05,1.,.98),e), cool=mix(uShadeCol*1.02,uSkyLow,mix(.46,.30,e)); vec3 under=mix(uShadeCol*.90,uSkyUp,.16);
  white=mix(white,uShadeCol*2.1,uNight*.5); // moonlight is shy: clouds stay a quiet blue
  vec3 c=mix(cool,white*.93,lit); c=mix(c,white,hi*.8); c=mix(c,under,deep*mix(.6,.8,side)); c=mix(c,mix(cool,under,.4),smoothstep(.34,.08,s.y)*.55*side);
  float sd=max(0.,dot(d,uSunPos))*smoothstep(-.12,.02,uSunPos.y),md=max(0.,dot(d,uSunDir))*uNight; c+=uHazeSun*(pow(sd,10.)*.16*(1.-a*.4)+pow(sd,60.)*.35*(1.-t.b))*(1.-deep*.6)+uSunCol*(pow(md,24.)*.35+pow(md,160.)*.9*(1.-t.b)); // silver lining towards the sun or the moon
  float far=vI.w>1.?smoothstep(60000.,150000.,vI.w):0.; vec3 bg=skyBase(d); c=mix(c,bg,.10+.24*far+.30*far*smoothstep(.45,.02,s.y)+.35*smoothstep(.05,.0,d.y));
  a*=vI.z*uCloudAmount*mix(1.,smoothstep(.10,.42,s.y),far*.75); if(vI.w<1.) a*=mix(.94,1.,side);
  oC=vec4(min(c,vec3(1.35)),a); oN=vec4(0.); // alpha 0: outlines and normals behind stay as they are
}`;
const CIRRUS = /* glsl */ `precision highp float; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; ${UNIFORMS}${FUNCS}${SKY_GLSL}
uniform sampler2D uVeil; uniform float uDrift,uCloudAmount; in vec3 vD;
void main(){ vec3 d=normalize(vD); vec2 p=d.xz/(d.y+.10); vec2 q=vec2(p.x*.86+p.y*.5,-p.x*.5+p.y*.86); float t=uDrift*2.0e-5;
  q+=.55*(vec2(vnoise(q*.8+3.),vnoise(q*.8+17.))-.5)+.16*(vec2(vnoise(q*2.7+5.),vnoise(q*2.7+29.))-.5); // curls: straight streaks would look like light beams
  float a=texture(uVeil,q*vec2(.21,.19)+vec2(t,.13),2.6).r, b=texture(uVeil,vec2(-q.y*.8+q.x*.6,q.x*.8+q.y*.6)*vec2(.17,.15)+vec2(.4,-t*.7),2.6).r, m=smoothstep(.44,.74,vnoise(q*.62+11.)*.7+vnoise(q*1.7-uDrift*1e-4)*.3), m2=smoothstep(.52,.80,vnoise(q*.47+53.)*.7+vnoise(q*1.5+7.)*.3);
  a*=.72+.28*texture(uVeil,q*vec2(.62,.9),1.8).r; b*=.72+.28*texture(uVeil,q.yx*vec2(.55,.8),1.8).r; // brushed feathers instead of ribbons
  float k=(a*(.35+.65*a)*.62*m+b*b*.62*m2)*smoothstep(.10,.34,d.y)*uCloudAmount; float e=duskAmount();
  vec3 c=mix(mix(uSunCol,vec3(1.02),.4),uHazeSun*vec3(1.1,.94,1.),e*.75); c=mix(c,uShadeCol*1.6,uNight*.85); if(k<.004) discard; oC=vec4(c,k*mix(.66,.20,uNight)); oN=vec4(0.); }`;
export async function create(app) {
  const L = layout(),
    atlas = paintAtlas(app.renderer),
    veil = veilTexture(),
    U = {
      ...G,
      uAtlas: { value: atlas },
      uVeil: { value: veil },
      uDrift: { value: 0 },
      uFar: { value: app.camera.far },
      uCloudAmount: { value: 1 },
    },
    group = new THREE.Group();
  group.name = 'clouds';
  const cm = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: U,
    fragmentShader: CIRRUS,
    vertexShader:
      'out vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); }',
  });
  cm.depthTest = true;
  const cirrus = new THREE.Mesh(new THREE.SphereGeometry(app.camera.far * 0.9, 48, 12, 0, 6.28319, 0, 1.49), cm);
  cm.side = THREE.BackSide;
  cirrus.frustumCulled = false;
  cirrus.renderOrder = -60;
  group.add(cirrus);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(L.A, 4));
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(L.B, 4));
  g.instanceCount = L.n;
  const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: U,
      vertexShader: VERT,
      fragmentShader: FRAG,
    }),
    cards = new THREE.Mesh(g, m);
  cards.frustumCulled = false;
  cards.renderOrder = -50;
  group.add(cards);
  app.scene.add(group);
  // shadows on the ground, active as soon as common.glsl.js knows these uniforms
  if (G.uCloudMap) G.uCloudMap.value = veil;
  return {
    group,
    veil,
    get amount() {
      return U.uCloudAmount.value;
    },
    set amount(v) {
      U.uCloudAmount.value = Math.max(0, Math.min(1, v));
    }, // weather may thin the clouds
    update(dt, time) {
      U.uDrift.value = time;
      if (G.uCloudXf) {
        const s = 1 / 14000;
        G.uCloudXf.value.set(
          s,
          (time * 9 * s) % 1,
          (time * 3.5 * s) % 1,
          0.5 * U.uCloudAmount.value * (1 - Math.min(1, G.uNight.value * 1.6)),
        );
      }
    },
  };
}
