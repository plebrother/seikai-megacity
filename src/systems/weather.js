// Weather and the small living things in the air: petals, leaves, golden dust, fireflies, rain, snow, wet ground, snow cover.
//   app.weather.set(name, seconds = 7)   'clear' | 'petals' (default: fair, blossom in the air) | 'cloudy' | 'rain' | 'snow'; 0 = at once
//   app.weather.state  .states  .names (zh)  .onChange(cb)     .rain .snow .cloud .petals .wet .cover: current amounts 0..1     ?weather=rain
// Particles live in the vertex shader: every particle has a fixed place in a box that repeats through the world and moves with the wind, the camera
// sees the copy around itself. They shrink to nothing at the borders of the box, so nothing pops. An amount of 0 hides the mesh: no cost.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { ZONES as Z } from '../../core/constants.js';
import { zoneMap } from '../ui/mapdata.js';
import { WeatherGround, RoofMap } from './weather.ground.js';
const { min, max, abs, hypot, floor, sin, cos } = Math,
  clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v),
  mod = (a, b) => a - b * floor(a / b),
  step = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
const STATES = {
    clear: {},
    petals: { petals: 1 },
    cloudy: { cloud: 1, petals: 0.4 },
    rain: { cloud: 1, rain: 1 },
    snow: { cloud: 0.85, snow: 1 },
  },
  NAMES = { clear: '晴', petals: '花吹雪', cloudy: '阴', rain: '雨', snow: '雪' },
  KEYS = ['cloud', 'rain', 'snow', 'petals'];
const PETALS = 520,
  LEAVES = 160,
  MOTES = 420,
  TREES = 90,
  PER = 40,
  REACH = 78;

const HEAD = /* glsl */ `${UNIFORMS}
vec4 h4(float n){ vec4 p=fract(vec4(n)*vec4(.1031,.1030,.0973,.1099)); p+=dot(p,p.wzxy+33.33); return fract((p.xxyz+p.yzzw)*p.zywx); }
`;
// a small flat thing turning in the wind: its quad, seen from every side, at least 1.4 pixels wide
const FLUTTER = /* glsl */ `
vec3 axis(vec4 h){ float z=h.x*2.-1.,a=h.y*6.2832,r=sqrt(1.-z*z); return vec3(r*cos(a),z,r*sin(a)); }
vec3 flutter(vec2 q,vec4 h,float t,out vec3 n){
  vec3 k=axis(h),u=normalize(cross(k,abs(k.y)<.8?vec3(0.,1.,0.):vec3(1.,0.,0.))),v=cross(k,u); float a=h.z*6.2832+t*(1.2+2.6*h.w),c=cos(a),s=sin(a);
  vec3 x=u*c+v*s,y=k*.8+(v*c-u*s)*.6; n=normalize(cross(x,y)); return x*q.x+y*q.y;
}
vec3 light(vec3 n){ return mix(uShadeCol,uSunCol,.45+.5*abs(dot(n,uSunDir))); }
`;
const FRAG = /* glsl */ `precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; in vec2 vQ; in vec4 vC; flat in float vK;
void main(){
  vec2 q=vQ; float a;
  if(vK<.5){ float x=q.x*(1.22-.34*q.y),d=1.-sqrt(x*x+q.y*q.y)-.42*max(0.,.34-abs(q.x))*smoothstep(.45,1.,q.y); a=clamp(d/max(fwidth(d),1e-4)+.5,0.,1.); }   // petal with its notch
  else if(vK<1.5){ float d=.46*(1.-q.y*q.y)-abs(q.x); a=clamp(d/max(fwidth(d),1e-4)+.5,0.,1.); }                                                              // leaf
  else { float d=length(q); a=d>=1.?0.:pow(1.-d,2.2); oColor=vec4(vC.rgb*vC.a*a,0.); oNormal=vec4(0.); return; }                                              // light
  a*=vC.a; if(a<.004) discard; oColor=vec4(vC.rgb*a,a); oNormal=vec4(0.);
}`;
const AIR = /* glsl */ `${HEAD}${FLUTTER}
uniform vec3 uBox,uOff,uMid; uniform vec4 uMix; out vec2 vQ; out vec4 vC; flat out float vK;
void main(){
  float id=float(gl_InstanceID); vec4 h=h4(id+3.),g=h4(id+517.); vK=gl_InstanceID<${PETALS}?0.:gl_InstanceID<${PETALS + LEAVES}?1.:2.; float amt=vK<.5?uMix.x:vK<1.5?uMix.y:uMix.z; vQ=position.xy;
  float s=smoothstep(g.w,g.w+.12,amt*1.12); if(s<=0.){ gl_Position=vec4(2.,2.,2.,1.); vC=vec4(0.); return; }
  vec3 sway=vec3(sin(uTime*(.4+.7*g.x)+g.y*6.28),.45*sin(uTime*(.6+.6*g.z)+g.x*6.28),cos(uTime*(.35+.6*g.y)+g.z*6.28))*(vK>1.5?.5:.9);
  vec3 r=mod(h.xyz*uBox+uOff+sway-uMid+uBox*.5,uBox)-uBox*.5,e=abs(r)/(uBox*.5); r+=uMid; float d=length(r); s*=1.-smoothstep(.78,.98,max(e.x,max(e.y,e.z))); vec3 c;
  if(vK>1.5){ // golden dust in the evening light, fireflies at night
    float f=uMix.w,b=mix(.45+.55*sin(uTime*(.5+g.x)+g.y*6.28),pow(max(0.,sin(uTime*(.6+.5*g.x)+g.y*6.28)),3.),f),R=max(mix(.042,.055,f)*(.6+.8*g.z),1.3*uPix*d); vC=vec4(mix(uHazeSun*vec3(1.25,.98,.60),vec3(.62,.85,.20),f)*max(b,0.),s*smoothstep(.8,2.5,d)*min(1.,.05/(uPix*d*1.3)));
    gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*r+vec3(position.xy*R*s,0.),1.); return; }
  float R=(vK<.5?.046:.06)*(.75+.5*g.z),w=max(R,.8*uPix*d); vec3 n,o=flutter(position.xy*w*s,vec4(g.xyz,h.w),uTime,n);
  c=vK<.5?mix(vec3(.90,.42,.56),vec3(1.,.80,.86),g.x):mix(vec3(.34,.52,.12),vec3(.75,.60,.14),g.x*g.x); vC=vec4(c*light(n),s*(R/w)*smoothstep(.5,1.8,d)); gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(r+o),1.);
}`;
// petals that leave a real tree: they come out of the crown, sail with the wind and rest for a while where they land
const FALL = /* glsl */ `${HEAD}${FLUTTER}
in vec4 aTree; uniform vec3 uRel,uWind; uniform float uAmt,uReach; out vec2 vQ; out vec4 vC; flat out float vK;
void main(){
  float id=float(gl_InstanceID%${PER}); vec4 T=vec4(fract(aTree.xz*.137),fract(aTree.y*.31),0.),h=h4(id*7.+T.x*991.+T.y*613.+5.),g=h4(id*3.+T.y*877.+T.x*331.+61.); vK=0.; vQ=position.xy;
  vec3 b=aTree.xyz-uRel; float far=length(b),s=(1.-smoothstep(uReach*.6,uReach,far))*smoothstep(h.w,h.w+.1,uAmt*1.1); if(s<=0.){ gl_Position=vec4(2.,2.,2.,1.); vC=vec4(0.); return; }
  float N=floor(3600./(13.+9.*g.x)),f=fract(uTime*N/3600.+g.y),t=f*3600./N,a=h.x*6.2832,k=aTree.w,y0=(2.6+3.2*h.z)*k,v=.55+.35*g.z,tl=y0/v,u=min(t,tl);
  vec3 r=b+vec3(cos(a),0.,sin(a))*(sqrt(h.y)*2.9*k)+vec3(0.,y0-v*u+.025,0.)+uWind*(u*(.6+.5*g.w))+vec3(sin(u*1.7+a),0.,cos(u*1.4+a*2.))*min(u*.3,.55)*min(1.,(tl-u)*.8+.25);
  s*=smoothstep(0.,.06,f)*(1.-smoothstep(.92,1.,f)); float d=length(r),R=.046*(.75+.5*g.z),w=max(R,.8*uPix*d); vec3 n,o; float fly=step(t,tl); o=flutter(position.xy*w*s,vec4(g.xyz,h.w),u,n);
  if(fly<.5){ o.y*=.15; n=vec3(0.,1.,0.); } vC=vec4(mix(vec3(.90,.42,.56),vec3(1.,.80,.86),g.x)*light(n),s*(R/w)*smoothstep(.5,1.8,d)); gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(r+o),1.);
}`;
// rain streaks, snow flakes and the rings where drops land. uRoof: height of the topmost surface around the camera, so it stays dry below roofs and bridges
const ROOF = /* glsl */ `uniform highp sampler2D uRoof; uniform vec4 uRoofXf; float roof(vec2 r){ vec2 q=(r-uRoofXf.xy)*uRoofXf.z; return max(abs(q.x),abs(q.y))>.5?-1e5:textureLod(uRoof,vec2(q.x,-q.y)+.5,0.).r-uCamPos.y; }`;
const DROP = (snow) => /* glsl */ `${HEAD}${ROOF}
uniform vec3 uBox,uOff,uMid,uDir; uniform float uAmt; out vec2 vQ; out vec4 vC;
void main(){
  float id=float(gl_InstanceID); vec4 h=h4(id+9.),g=h4(id+771.); vQ=position.xy; float s=smoothstep(h.w,h.w+.08,uAmt*1.08); vec3 o=vec3(0.);
  ${snow ? 'o=vec3(sin(uTime*(.5+.6*g.x)+g.y*6.28),0.,cos(uTime*(.4+.6*g.y)+g.x*6.28))*.6;' : ''}
  vec3 r=mod(h.xyz*uBox+uOff+o-uMid+uBox*.5,uBox)-uBox*.5,e=abs(r)/(uBox*.5); r+=uMid; float d=length(r); s*=(1.-smoothstep(.7,.98,max(e.x,max(e.y,e.z))))*smoothstep(.7,2.2,d); if(s<=0.||r.y-.2<roof(r.xz)){ gl_Position=vec4(2.,2.,2.,1.); vC=vec4(0.); return; }
  ${
    snow
      ? 'float R=.018+.03*g.z*g.z,w=max(R,1.05*uPix*d); vC=vec4(uShadeCol*.35+uSunCol*.65+.03,s*min(1.,R/w+.25)); gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*r+vec3(position.xy*w,0.),1.);'
      : 'float R=.0055,w=max(R,.62*uPix*d),L=.20+.24*g.z; vec3 x=normalize(cross(uDir,r)); vC=vec4(mix(uSkyLow,vec3(1.),.45)*mix(1.,.8,uNight)+.05,s*mix(.42,.20,smoothstep(3.,20.,d))*min(1.,R/w+.35)); r+=x*position.x*w+uDir*position.y*L; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*r,1.);'
  }
}`;
const DROP_F = (
  snow,
) => /* glsl */ `precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; in vec2 vQ; in vec4 vC;
void main(){ float a=vC.a*${snow ? '(1.-smoothstep(.55,1.,length(vQ)))' : '(1.-vQ.y*vQ.y)*(1.-vQ.x*vQ.x*.6)'}; if(a<.004) discard; oColor=vec4(vC.rgb*a,a); oNormal=vec4(0.); }`;
const RING = /* glsl */ `${HEAD}${ROOF}
uniform vec2 uCell; uniform float uAmt,uWaterY; out vec2 vQ; out vec3 vS;
void main(){
  float id=float(gl_InstanceID); vec4 g=h4(id+41.); float N=floor(3600./(.45+.4*g.x)),t=uTime*N/3600.+g.y,k=floor(t),f=t-k; vec4 h=h4(id*1.7+mod(k,997.)*3.1); vec2 r=mod(h.xy*36.-uCell+18.,36.)-18.; vQ=position.xy; float d=length(r),y=roof(r),kind=step(.62,g.z);
  bool wet=y<uWaterY; if(wet) y=uWaterY; float s=step(g.w,uAmt)*(1.-smoothstep(9.,17.5,d)); if(!wet&&kind<.5){ float R=.13; if(abs(roof(r+vec2(R,0.))-y)+abs(roof(r-vec2(R,0.))-y)+abs(roof(r+vec2(0.,R))-y)+abs(roof(r-vec2(0.,R))-y)>.05) kind=1.; } // rings only on level ground
  if(s<=0.||y<-60.||y>-.25){ gl_Position=vec4(2.,2.,2.,1.); vS=vec3(0.); return; } vec3 p=vec3(r.x,y+.03,r.y);
  if(kind<.5) p.xz+=position.xy*(.03+(wet?.24:.13)*f); else { vec3 x=normalize(vec3(viewMatrix[0].x,0.,viewMatrix[2].x)); p+=x*position.x*.035*(.5+f)+vec3(0.,(position.y*.5+.5)*.09*sin(min(f*2.2,1.)*3.1416),0.); s*=step(f,.45); }
  vS=vec3(s*(1.-f)*.55,kind,f); gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*p,1.);
}`;
const RING_F = /* glsl */ `precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; ${UNIFORMS} in vec2 vQ; in vec3 vS;
void main(){ float d=length(vQ),w=max(fwidth(d),.14),a=vS.y<.5?max(0.,1.-abs(d-.80)/w):(1.-smoothstep(.1,.3,abs(abs(vQ.x)-.2-.5*(vQ.y*.5+.5))))*(1.-abs(vQ.y)); a*=vS.x; if(a<.004) discard; oColor=vec4((mix(uSkyLow,vec3(1.),.35)+.04)*a,a); oNormal=vec4(0.); }`;

const QUAD = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
/** n quads without own data: the shader makes everything from gl_InstanceID. Premultiplied blending: alpha 0 adds light, and leaves outlines alone. */
function swarm(app, name, n, vertexShader, fragmentShader, uniforms, attrs = {}) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(QUAD, 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = n;
  for (const [k, a] of Object.entries(attrs)) g.setAttribute(k, a);
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader,
    fragmentShader,
    uniforms: { ...G, ...uniforms },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const o = new THREE.Mesh(g, m);
  o.name = 'weather:' + name;
  o.frustumCulled = false;
  o.renderOrder = 30;
  o.visible = false;
  app.scene.add(o);
  return o;
}
const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) }),
  f1 = (value = 0) => ({ value });

export async function create(app) {
  const now = { cloud: 0, rain: 0, snow: 0, petals: 0 },
    from = { ...now },
    cbs = [],
    fwd = new THREE.Vector3(),
    drift = { x: 0, y: 0, z: 0 },
    fall = { x: 0, y: 0, z: 0 },
    flake = { x: 0, y: 0, z: 0 };
  let state = 'clear',
    t = 1,
    T = 1,
    wet = 0,
    cover = 0,
    blossom = 0,
    wood = 0,
    park = 0,
    timer = 0,
    haze = 0,
    zones = null,
    asked = false;
  const wind = { x: 0.92, z: 0.39 };
  // ---- particles
  const Bair = [56, 24, 56],
    Bfall = [40, 24, 40],
    air = swarm(app, 'air', PETALS + LEAVES + MOTES, AIR, FRAG, {
      uBox: v3(...Bair),
      uOff: v3(),
      uMid: v3(),
      uMix: { value: new THREE.Vector4() },
    }),
    U = air.material.uniforms;
  const slots = new THREE.InstancedBufferAttribute(new Float32Array(TREES * 4), 4, false, PER);
  slots.setUsage(THREE.DynamicDrawUsage);
  const tree = swarm(
      app,
      'trees',
      0,
      FALL,
      FRAG,
      { uRel: v3(), uWind: v3(wind.x * 0.75, 0, wind.z * 0.75), uAmt: f1(), uReach: f1(REACH) },
      { aTree: slots },
    ),
    V = tree.material.uniforms;
  const roof = new RoofMap(app),
    dir = new THREE.Vector3(wind.x * 1.7, -10.5, wind.z * 1.7),
    drop = (snow, n) =>
      swarm(app, snow ? 'snow' : 'rain', n, DROP(snow), DROP_F(snow), {
        ...roof.uniforms,
        uBox: v3(...Bfall),
        uOff: v3(),
        uMid: v3(),
        uDir: { value: dir.clone().normalize() },
        uAmt: f1(),
      }),
    rain = drop(false, 5200),
    snow = drop(true, 5200);
  const ring = swarm(app, 'rings', 1500, RING, RING_F, {
      ...roof.uniforms,
      uCell: { value: new THREE.Vector2() },
      uAmt: f1(),
      uWaterY: f1(-1e5),
    }),
    ground = new WeatherGround(app, roof);
  // ---- cherry trees of the streamed cells
  const cells = new Map(),
    org = { x: 0, z: 0 },
    last = { x: 1e9, z: 1e9 },
    near = [];
  let dirty = true,
    reach = REACH;
  app.tiles?.onCell((ev, c) => {
    roof.dirty = true;
    if (c.lod !== 0) return;
    if (ev === 'hide') {
      if (cells.delete(c)) dirty = true;
      return;
    }
    const P = [];
    for (const o of c.g?.children || [])
      if (o.isInstancedMesh && o.name.startsWith('prop:tree_sakura')) {
        const m = o.instanceMatrix.array,
          g = c.g.position;
        for (let i = 0; i < o.count; i++) {
          const k = i * 16;
          P.push(m[k + 12] + g.x, m[k + 13] + g.y, m[k + 14] + g.z, hypot(m[k], m[k + 1], m[k + 2]));
        }
      }
    if (P.length) {
      cells.set(c, P);
      dirty = true;
    }
  });
  function gather(c) {
    // the nearest cherry trees; more than there are slots: the reach shrinks
    let n = 0,
      around = 0;
    near.length = 0;
    for (const P of cells.values())
      for (let i = 0; i < P.length; i += 4) {
        const d = hypot(P[i] - c.x, P[i + 1] - c.y, P[i + 2] - c.z);
        if (d < 160) around += 1 - d / 160;
        if (d < REACH + 12) near.push([d, P[i], P[i + 1], P[i + 2], P[i + 3]]);
      }
    near.sort((a, b) => a[0] - b[0]);
    n = min(TREES, near.length);
    reach = near.length > TREES ? min(REACH, near[TREES][0] - 12) : REACH;
    org.x = Math.round(c.x / 64) * 64;
    org.z = Math.round(c.z / 64) * 64;
    for (let i = 0; i < n; i++) {
      const q = near[i];
      slots.array.set([q[1] - org.x, q[2], q[3] - org.z, q[4]], i * 4);
    }
    slots.needsUpdate = true;
    tree.geometry.instanceCount = n * PER;
    last.x = c.x;
    last.z = c.z;
    dirty = false;
    return clamp(around / 9);
  }
  // ---- light under clouds: the clock (tod) writes these uniforms every frame, this system bends them
  const tmp = new THREE.Vector3(),
    bend = (u, k, r, g, b) => {
      const v = u.value,
        l = v.x * 0.3 + v.y * 0.55 + v.z * 0.15;
      v.lerp(tmp.set(l * r, l * g, l * b), k);
    };
  function overcast(c, r) {
    if (haze && c + r <= 0) {
      G.uHazeDist.value = haze;
      haze = 0;
    }
    if (c <= 0 || !app.tod) return;
    haze ||= G.uHazeDist.value;
    G.uHazeDist.value = haze * (1 - 0.18 * c - 0.38 * max(r, now.snow * 0.9));
    const d = 1 - 0.12 * r,
      k = 0.8 * c;
    bend(G.uSunCol, k, 0.76 * d, 0.79 * d, 0.84 * d);
    bend(G.uShadeCol, k, 1.1 * d, 1.18 * d, 1.32 * d);
    bend(G.uSkyUp, k * 0.85, 1.12 * d, 1.42 * d, 1.75 * d);
    bend(G.uSkyLow, k, 0.86 * d, 0.92 * d, 0.99 * d);
    bend(G.uHaze, k, 0.86 * d, 0.95 * d, 1.05 * d);
    bend(G.uAir, k * 0.7, 0.86 * d, 1.02 * d, 1.22 * d);
    bend(G.uHazeSun, k, 0.84 * d, 0.89 * d, 0.95 * d);
  }
  const place = (o, B, c, off, ahead) => {
    const u = o.material.uniforms;
    u.uOff.value.set(mod(off.x - c.x, B[0]), mod(off.y - c.y, B[1]), mod(off.z - c.z, B[2]));
    u.uMid.value.set(fwd.x * B[0] * ahead, fwd.y * B[1] * ahead, fwd.z * B[2] * ahead);
  };
  const show = (o, on) => {
    if (o.visible !== on) o.visible = on;
  };
  const api = {
    states: Object.keys(STATES),
    names: NAMES,
    get state() {
      return state;
    },
    get rain() {
      return now.rain;
    },
    get snow() {
      return now.snow;
    },
    get cloud() {
      return now.cloud;
    },
    get petals() {
      return now.petals;
    },
    get wet() {
      return wet;
    },
    get cover() {
      return cover;
    },
    wind,
    onChange(cb) {
      cbs.push(cb);
    },
    set(name, seconds = 7) {
      if (!STATES[name]) return false;
      if (name !== state) {
        state = name;
        Object.assign(from, now);
        t = 0;
        T = max(0.01, +seconds || 0);
        for (const f of cbs)
          try {
            f(name);
          } catch (e) {
            console.error('[weather]', e);
          }
      }
      if (!(seconds > 0)) {
        const q = STATES[name];
        for (const k of KEYS) now[k] = q[k] || 0;
        t = 1;
        wet = now.rain;
        cover = now.snow;
      }
      return true;
    },
    update(dt) {
      const c = app.camera.position,
        time = G.uTime.value,
        q = STATES[state];
      if (t < 1) {
        t = min(1, t + dt / T);
        const e = t * t * (3 - 2 * t);
        for (const k of KEYS) now[k] = from[k] + ((q[k] || 0) - from[k]) * e;
      }
      if (dt) {
        wet = clamp(wet + (now.rain > 0.25 ? dt / 9 : -dt / (now.snow > 0 ? 12 : 28)));
        cover = clamp(cover + (now.snow > 0.3 ? dt / 30 : -dt / (now.rain > 0 ? 10 : 24)));
      }
      G.uWet.value = wet;
      if (app.clouds && 'amount' in app.clouds) {
        const a = 1 - 0.55 * max(now.rain, now.snow);
        if (abs(app.clouds.amount - a) > 1e-4) app.clouds.amount = a;
      }
      overcast(now.cloud, now.rain);
      const gust = 1 + 0.45 * sin(time * 0.21) * sin(time * 0.083 + 1);
      drift.x = mod(drift.x + wind.x * 1.15 * gust * dt, 56);
      drift.z = mod(drift.z + wind.z * 1.15 * gust * dt, 56);
      drift.y = mod(drift.y - 0.42 * dt, 24);
      const fair = now.petals,
        falling = now.rain > 0 || now.snow > 0,
        alt = c.y - max(0, app.ground(c.x, c.z));
      app.camera.getWorldDirection(fwd);
      if ((timer -= dt || 0.02) <= 0) {
        timer = 0.4;
        if (!asked && alt < 200) {
          asked = true;
          if (app.coarse)
            zoneMap(app)
              .then((m) => {
                zones = m;
              })
              .catch(() => {});
        }
        const z = zones?.at(c.x, c.z);
        wood +=
          ((z === Z.FOREST
            ? 1
            : z === Z.PARK || z === Z.HILLSIDE || z === Z.HERITAGE
              ? 0.55
              : z === Z.RIVERSIDE || z === Z.FARM
                ? 0.3
                : 0.06) -
            wood) *
          0.4;
        park += ((z === Z.FOREST || z === Z.PARK || z === Z.RIVERSIDE || z === Z.FARM ? 1 : 0) - park) * 0.4;
        if (fair > 0 && alt < 140 && (dirty || hypot(c.x - last.x, c.z - last.z) > 6)) api.blossom = gather(c);
        let y = null;
        if (now.rain > 0 && app.water?.level)
          try {
            y = app.water.level(c.x, c.z) ?? app.water.level(c.x + fwd.x * 14, c.z + fwd.z * 14);
          } catch {
            y = null;
          }
        ring.material.uniforms.uWaterY.value = (y ?? -1e5) - c.y;
      }
      const low = 1 - step(35, 110, alt);
      blossom += ((api.blossom || 0) - blossom) * min(1, (dt || 0.02) * 1.5);
      const Q = U.uMix.value,
        h = app.tod?.hour ?? 12.6,
        gold = min(step(16.6, 17.8, h), 1 - step(19, 19.8, h)),
        fly = min(step(19.4, 20.2, h) + (1 - step(1, 3, h)), 1);
      Q.set(
        fair * low * (0.04 + 0.8 * blossom),
        fair * low * wood * 0.8,
        fair * low * max(gold * 0.8, fly * park * 0.4),
        fly,
      );
      const on = max(Q.x, Q.y, Q.z) > 0.004;
      show(air, on);
      if (on) place(air, Bair, c, drift, 0.3);
      const trees = fair > 0.01 && alt < 140 && tree.geometry.instanceCount > 0;
      show(tree, trees);
      if (trees) {
        V.uRel.value.set(c.x - org.x, c.y, c.z - org.z);
        V.uAmt.value = fair * 0.85;
        V.uReach.value += (reach - V.uReach.value) * min(1, (dt || 0.02) * 3);
      }
      if (falling) roof.update(dt);
      const r = now.rain > 0.004,
        s = now.snow > 0.004;
      show(rain, r);
      show(snow, s);
      show(ring, r && alt < 60);
      if (r) {
        fall.x = mod(fall.x + dir.x * dt, 40);
        fall.y = mod(fall.y + dir.y * dt, 24);
        fall.z = mod(fall.z + dir.z * dt, 40);
        place(rain, Bfall, c, fall, 0.34);
        rain.material.uniforms.uAmt.value = now.rain;
        ring.material.uniforms.uAmt.value = now.rain;
        ring.material.uniforms.uCell.value.set(mod(c.x, 36), mod(c.z, 36));
      }
      if (s) {
        flake.x = mod(flake.x + wind.x * 0.9 * gust * dt, 40);
        flake.y = mod(flake.y - 1.35 * dt, 24);
        flake.z = mod(flake.z + wind.z * 0.9 * gust * dt, 40);
        place(snow, Bfall, c, flake, 0.34);
        snow.material.uniforms.uAmt.value = now.snow;
      }
      ground.wet = wet;
      ground.cover = cover;
      ground.rain = now.rain;
    },
  };
  api.blossom = 0;
  const start = app.params.get('weather');
  api.set(STATES[start] ? start : 'petals', 0);
  return api;
}
