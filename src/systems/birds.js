// Birds: gulls over harbour, beaches and behind ferries, pigeons that take off when somebody comes, crows going home in the evening, black kites circling
// over the western hills, swallows in old streets. By day and in the evening only, fewer in the rain.
//   app.birds.count   birds in the air now      app.birds.near(x, z, r) -> [{ kind, x, y, z, d, n }] (the soundscape asks)      app.birds.enabled
// A flock is a slow point on the main thread, the birds are pure functions of the time in the vertex shader (path, bank, wing beat, folded wings on the
// ground). All flocks are one draw call; positions are relative to the camera, so nothing trembles far from the middle of the map.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { ZONES as Z, ROADS as R, LAYER, TILE } from '../../core/constants.js';
import { hashN, hash01 } from '../../core/rng.js';
import { zoneMap } from '../ui/mapdata.js';
const { min, max, abs, hypot, floor, sin, cos, atan2, PI } = Math,
  clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v),
  ramp = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  day = (h, a, b, c, d) => ramp(a, b, h) * (1 - ramp(c, d, h));
const SLOTS = 14,
  PER = 16,
  GULL = 0,
  FERRY = 1,
  PIGEON = 2,
  CROW = 3,
  KITE = 4,
  SWALLOW = 5,
  CELL = 240,
  FLY = 15,
  PLAZAS = new Set([
    'unkenji',
    'jingu_shrine',
    'central_station',
    'museum_quarter',
    'ferris_park',
    'diet',
    'clock_street',
    'campus_clock',
    'mountain_temple',
    'castle',
  ]);
// span (m), reach (m), birds [min, max], flocks at the same time, hours
const KIND = [
  { name: 'gull', span: 1.45, reach: 620, n: [5, 13], max: 4, when: (h) => day(h, 4.6, 5.4, 18.6, 19.3) },
  { name: 'ferry', span: 1.45, reach: 700, n: [7, 12], max: 2, when: (h) => day(h, 5, 6, 18.4, 19) },
  { name: 'pigeon', span: 0.62, reach: 130, n: [7, 16], max: 3, when: (h) => day(h, 5.2, 6, 18, 18.8) },
  {
    name: 'crow',
    span: 1.05,
    reach: 560,
    n: [5, 14],
    max: 2,
    when: (h) => max(day(h, 16.4, 17.2, 19, 19.5), 0.8 * day(h, 4.6, 5, 6, 6.8)),
  },
  { name: 'kite', span: 1.9, reach: 900, n: [1, 3], max: 3, when: (h) => day(h, 7, 8, 17.4, 18.3) },
  { name: 'swallow', span: 0.42, reach: 150, n: [3, 6], max: 2, when: (h) => day(h, 4.8, 5.6, 18.6, 19.2) },
];
/** One bird of span 2, beak towards +z, wings along x. Attribute aPart: x = distance along the wing 0..1 (sign = side), y = part (0 back, 1 belly, 2 beak and feet, 3 head), z = tail 0..1. */
function shape() {
  const P = [],
    A = [],
    N = [],
    I = [],
    v = (x, y, z, w, part, tail, n) => {
      P.push(x, y, z);
      A.push(w, part, tail);
      N.push(...n);
      return P.length / 3 - 1;
    },
    tri = (...i) => I.push(...i);
  const ring = [
      [0.4, 0.055, 0.02],
      [0.2, 0.115, 0],
      [-0.12, 0.1, 0],
      [-0.36, 0.045, 0.01],
    ],
    rows = ring.map(([z, r, dy], k) =>
      [0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * 2 * PI + PI / 2,
          c = cos(a),
          s = sin(a);
        return v(c * r, dy + s * r * 0.9, z, 0, k === 0 ? 3 : s < -0.1 ? 1 : 0, 0, [c, s, 0]);
      }),
    ); // body
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < 6; i++) {
      const a = rows[k][i],
        b = rows[k][(i + 1) % 6],
        c = rows[k + 1][i],
        d = rows[k + 1][(i + 1) % 6];
      tri(a, b, d, a, d, c);
    }
  const tip = v(0, 0.0, 0.6, 0, 2, 0, [0, 0, 1]),
    hd = [0, 1, 2, 3, 4, 5].map((i) => {
      const a = (i / 6) * 2 * PI + PI / 2;
      return v(cos(a) * 0.058, 0.035 + sin(a) * 0.06, 0.47, 0, 3, 0, [cos(a), sin(a), 0.4]);
    });
  for (let i = 0; i < 6; i++) {
    tri(rows[0][i], rows[0][(i + 1) % 6], hd[(i + 1) % 6]);
    tri(rows[0][i], hd[(i + 1) % 6], hd[i]);
    tri(hd[i], hd[(i + 1) % 6], tip);
  }
  {
    const a = v(-0.035, 0.02, -0.34, 0, 0, 0, [0, 1, 0]),
      b = v(0.035, 0.02, -0.34, 0, 0, 0, [0, 1, 0]),
      c = v(-0.15, 0.02, -0.66, 0, 0, 1, [0, 1, 0]),
      d = v(0.15, 0.02, -0.66, 0, 0, 1, [0, 1, 0]),
      m = v(0, 0.02, -0.62, 0, 0, 0.5, [0, 1, 0]);
    tri(a, m, c, a, b, m, b, d, m);
  } // tail, forked in the shader
  for (const s of [-1, 1]) {
    const W = [
      [0.05, 0.2, -0.14],
      [0.24, 0.23, -0.14],
      [0.48, 0.21, -0.12],
      [0.74, 0.11, -0.13],
      [1.0, -0.07, -0.13],
    ].map(([x, f, b]) => [v(s * x, 0.05, f, s * x, 0, 0, [0, 1, 0]), v(s * x, 0.05, b, s * x, 0, 0, [0, 1, 0])]);
    for (let k = 0; k < 4; k++) {
      const [a, b] = W[k],
        [c, d] = W[k + 1];
      tri(a, c, d, a, d, b);
    }
  } // wings
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(A, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setIndex(I);
  return g;
}
const VERT = /* glsl */ `${UNIFORMS}
in vec3 aPart; in vec2 aBird; uniform vec4 uC[${SLOTS}],uA[${SLOTS}],uB[${SLOTS}],uD[${SLOTS}]; // centre + amount | kind, cos, sin, size | half length, half width, speed, seed | time since take-off, slope, spread, night colour
out vec3 vVP,vWN,vCol; flat out float vId;
vec4 h4(float n){ vec4 p=fract(vec4(n)*vec4(.1031,.1030,.0973,.1099)); p+=dot(p,p.wzxy+33.33); return fract((p.xxyz+p.yzzw)*p.zywx); }
const float TAU=6.2831853;
float rate(float w){ return max(1.,floor(w*3600./TAU+.5))*TAU/3600.; } // whole turns per hour: uTime wraps without a jump
// place of bird i of a flock, relative to its centre, x along the axis of the flock
vec3 path(float t,int k,vec4 B,vec4 D,vec4 h,vec4 g){
  if(k==1){ float a=rate(.10+.12*h.x),b=rate(.17+.1*h.y); return vec3(-9.-17.*g.x+4.*sin(t*a+h.z*TAU),2.*sin(t*b+g.y*TAU)+(g.z-.5)*7.,(h.w-.5)*17.+4.5*sin(t*rate(.13+.08*g.w)+h.x*TAU)); }
  if(k==3) return vec3((h.x-.5)*46.+3.*sin(t*rate(.2+.1*g.x)+h.y*TAU),(h.y-.5)*13.+1.5*sin(t*rate(.3+.2*g.y)+h.z*TAU),(h.z-.5)*30.+3.*sin(t*rate(.17+.1*g.z)+g.w*TAU));
  float sg=k==5?1.:k==4?(D.w>.5?1.:-1.):1.,s=.62+.76*h.x,w=rate(B.z*(.85+.3*h.y)/max(.5*(B.x+B.y)*s,1.))*sg,a=t*w+h.z*TAU; // ellipse
  vec3 p=vec3(cos(a)*B.x*s,0.,sin(a)*B.y*s);
  if(k==5){ p.x=B.x*sin(a)*s; p.z=B.y*(sin(a*2.+g.x*TAU)*.55+(g.y-.5)*.9); p.y=1.9*sin(t*rate(.9+.5*g.z)+g.w*TAU)+1.3*sin(t*rate(.37)+h.w*TAU); return p; }
  float wob=k==4?.35:1.; p+=wob*vec3(6.*sin(t*rate(.09+.06*g.x)+g.y*TAU),2.6*sin(t*rate(.12+.1*g.z)+g.w*TAU)+(h.w-.5)*(k==4?16.:14.),6.*sin(t*rate(.08+.06*g.y)+h.w*TAU)); return p;
}
void main(){
  int f=int(aBird.x); vec4 C=uC[f],A=uA[f],B=uB[f],D=uD[f]; int k=int(A.x+.5); vec4 h=h4(aBird.y*3.7+B.w*131.+1.),g=h4(aBird.y*5.3+B.w*77.+9.); float amt=C.w,s=A.w*(.9+.2*g.w),t=uTime; vec3 p,v,ac; float ground=0.,flap,glide=0.,bank=0.,peck=0.,fold=0.;
  if(k==2){ // pigeons: walk about on the pavement; D.x = seconds since take-off, 0 = on the ground
    float T=D.x-.45*h.w,step1=rate(.13+.1*g.x); vec3 q=vec3((h.x-.5)*B.x*2.,0.,(h.y-.5)*B.y*2.); float yaw=h.z*TAU+1.3*sin(t*step1+g.y*TAU); vec3 walk=vec3(.35*sin(t*step1+g.z*TAU),0.,.25*cos(t*step1*.5*2.+g.w*TAU)); q+=walk; q.y=q.x*D.y;
    float up=smoothstep(0.,2.4,T)*(1.-smoothstep(${(FLY - 4.6).toFixed(1)},${(FLY - 1).toFixed(1)},T)); ground=1.-step(.001,T)*step(T,${(FLY - 1).toFixed(1)}); float a=h.z*TAU+max(T,0.)*(.72+.16*g.x),r=(13.+6.*h.x);
    vec3 c=vec3(cos(a)*r,9.+5.*h.y+1.5*sin(a*1.7),sin(a)*r)-vec3(cos(h.z*TAU),0.,sin(h.z*TAU))*r*.2; p=mix(q,c,up); vec3 tn=vec3(-sin(a),0.,cos(a)); v=ground>.5?vec3(cos(yaw),0.,sin(yaw)):normalize(mix(vec3(cos(yaw),.7,sin(yaw)),tn,smoothstep(.2,2.,T))); bank=ground>.5?0.:-.5*up;
    flap=t*TAU*rate(6.*TAU)/TAU; peck=ground*smoothstep(.45,.85,sin(t*rate(1.1+g.x)+h.y*TAU)); fold=ground; ac=vec3(0.);
  } else {
    const float e=.12; p=path(t,k,B,D,h,g); vec3 p1=path(t+e,k,B,D,h,g),p0=path(t-e,k,B,D,h,g); v=(p1-p0)/(2.*e); ac=(p1+p0-2.*p)/(e*e); if(k==1||k==3) v+=vec3(B.z,0.,0.); // the flock itself moves
    float sp=max(length(v),.5); vec3 lf=normalize(cross(vec3(0.,1.,0.),v)); bank=clamp(-dot(ac,lf)/9.81,-1.,1.); v/=sp;
    float w=k==3?3.1:k==4?1.6:k==5?7.5:2.7; flap=t*rate(w*TAU*(.92+.16*g.x))+g.y*TAU; float cyc=sin(t*rate(.35+.3*g.z)+g.w*TAU); glide=k==4?smoothstep(-.96,-.80,cyc):k==5?smoothstep(.1,.3,cyc):k==3?smoothstep(.86,.97,cyc):smoothstep(-.1,.25,cyc+(k==1?.15:0.))*.95;
  }
  vec3 X=vec3(A.y,0.,A.z),Zz=vec3(-A.z,0.,A.y); vec3 P=C.xyz+X*p.x+vec3(0.,p.y,0.)+Zz*p.z,F=normalize(X*v.x+vec3(0.,v.y,0.)+Zz*v.z); // flock axes to world
  float show=smoothstep(aBird.y/${PER}.,aBird.y/${PER}.+.12,amt*1.12); if(show<=0.){ gl_Position=vec4(2.,2.,2.,1.); vVP=vWN=vCol=vec3(0.); vId=0.; return; }
  vec3 L=normalize(cross(vec3(0.,1.,0.),F)),U=cross(F,L); vec3 L2=L*cos(bank)+U*sin(bank); U=cross(F,L2); L=L2; // bank into the turn
  vec3 q=position,n=normal; float wx=abs(aPart.x),sd=sign(aPart.x),part=aPart.y;
  if(wx>.04){ // wing: beats from the shoulder, the tip follows; on the ground it lies on the back
    float beat=sin(flap)*(1.-glide),tipb=sin(flap-.9)*(1.-glide),dih=(k==4?.10:.16)*glide,a1=beat*.62+dih,a2=tipb*.45-(k==0||k==1?.22:.05)*glide; float in1=min(wx,.48),out1=max(wx-.48,0.); float nar=k==5?.62:k==2?1.05:k==4?1.25:k==3?1.15:.86; q.z=q.z*nar+(k==4?.02:0.)-(k==5?wx*wx*.42:0.);
    vec2 w=vec2(cos(a1),sin(a1))*in1+vec2(cos(a1+a2),sin(a1+a2))*out1; vec2 nn=vec2(-sin(a1+a2*step(.48,wx)),cos(a1+a2*step(.48,wx))); q.x=sd*w.x; q.y=.05+w.y; n=vec3(sd*nn.x,nn.y,0.);
    if(fold>.5){ q=vec3(sd*(.095+.02*(1.-wx)),.075-.03*wx,position.z*.45+.10-wx*.5); n=vec3(sd*.8,.6,0.); }
  }
  if(aPart.z>.7) q.z-=(k==5?.34:k==4?.10:0.)*1.; if(aPart.z>.4&&aPart.z<.6) q.z+=k==5?.10:k==4?.05:-.06;
  if(k==2) q.z*=.92; if(peck>0.&&part>1.5){ q.y-=peck*.34; q.z-=peck*.06; } if(fold>.5) q.y+=.17-.10*q.z*0.; // stands on its feet
  float dist=length(P),px=uPix*dist; s*=show*max(1.,1.15*px/(s*.5+1e-4)); // never thinner than about two pixels, the reach ends before that matters
  vec3 W=P+(L*q.x+U*q.y+F*q.z)*s*.5; vWN=normalize(L*n.x+U*n.y+F*n.z); vVP=mat3(viewMatrix)*W; gl_Position=projectionMatrix*vec4(vVP,1.); vId=fract(aBird.y*.137+B.w)*.6+.3;
  vec3 back,belly,tipc,head,beak=vec3(.80,.42,.08);
  if(k<2){ back=vec3(.58,.66,.76); belly=head=vec3(.93,.94,.95); tipc=vec3(.10,.12,.17); }
  else if(k==2){ float m=h.w; back=m<.7?vec3(.36,.42,.52):vec3(.70,.68,.66); belly=vec3(.42,.46,.56); head=m<.7?vec3(.14,.24,.30):vec3(.62,.60,.60); tipc=vec3(.16,.18,.26); beak=vec3(.35,.33,.35); }
  else if(k==3){ back=belly=head=vec3(.055,.065,.11); tipc=vec3(.045,.05,.085); beak=vec3(.06); }
  else if(k==4){ back=vec3(.25,.16,.10); belly=vec3(.36,.24,.15); head=vec3(.40,.29,.19); tipc=vec3(.10,.075,.07); beak=vec3(.14,.13,.13); }
  else { back=vec3(.05,.09,.24); belly=vec3(.90,.88,.84); tipc=vec3(.05,.06,.14); head=vec3(.42,.14,.09); beak=vec3(.06); }
  vCol=part>2.5?head:part>1.5?beak:part>.5?belly:back; if(wx>.04) vCol=mix(back,tipc,smoothstep(k<2?.76:.55,k<2?.86:.9,wx)); if(k==0&&aPart.z>.3) vCol=belly;
}`;
const FRAG = /* glsl */ `precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; ${UNIFORMS}${FUNCS} in vec3 vVP,vWN,vCol; flat in float vId;
void main(){ vec3 n=normalize(vWN); if(!gl_FrontFacing&&dot(n,vVP*mat3(viewMatrix))>0.) n=-n; float l=smoothstep(-.05,.18,dot(n,uSunDir)); vec3 c=mix(vCol*mix(uShadeCol,uSunCol,.30)*(1.08+.15*n.y),vCol*uSunCol,l); float d=length(vVP); c=aerial(c,vVP,(vVP*mat3(viewMatrix))/max(d,.001)); oColor=vec4(c,1.); vec3 v=normalize(mat3(viewMatrix)*n); oNormal=vec4(v*.5+.5,vId); }`;

export async function create(app) {
  const geo = shape(),
    bird = new Float32Array(SLOTS * PER * 2),
    attr = new THREE.InstancedBufferAttribute(bird, 2);
  attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aBird', attr);
  geo.instanceCount = 0;
  const vec = () => ({ value: Array.from({ length: SLOTS }, () => new THREE.Vector4()) }),
    U = { ...G, uC: vec(), uA: vec(), uB: vec(), uD: vec() };
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: U,
      side: THREE.DoubleSide,
    }),
  );
  mesh.name = 'birds';
  mesh.frustumCulled = false;
  mesh.visible = false;
  app.scene.add(mesh);
  const F = Array.from({ length: SLOTS }, () => ({
    on: false,
    kind: 0,
    key: 0,
    x: 0,
    y: 0,
    z: 0,
    a: 0,
    sp: 0,
    L: 0,
    W: 0,
    n: 0,
    amt: 0,
    want: 0,
    seed: 0,
    fly: 0,
    slope: 0,
    boat: null,
    size: 1,
    rest: 0,
  }));
  let zones = null,
    asked = false,
    timer = 0,
    turn = 0,
    lastCrow = -1e9;
  const cells = new Set(),
    ground = (x, z) => {
      const g = app.ground(x, z);
      return Number.isFinite(g) ? g : 0;
    },
    zone = (x, z) => zones?.at(x, z) ?? 0;
  app.tiles?.onCell((ev, c) => {
    if (c.lod !== 0) return;
    if (ev === 'show') cells.add(c);
    else cells.delete(c);
  });
  const level = (x, z) => {
    let w = null;
    try {
      w = app.water?.level?.(x, z) ?? null;
    } catch {
      w = null;
    }
    return max(ground(x, z), w ?? 0);
  };
  const marks = (app.landmarks?.list || []).map((o) => o.l || o).filter((l) => l && Number.isFinite(l.x)),
    hills = marks.filter((l) => l.id === 'peak_tower' || l.id === 'lighthouse');
  /** A new flock in a free slot. key tells the place, so that the same flock is not started twice. */
  function start(kind, key, o) {
    let used = 0,
      free = null;
    for (const f of F) {
      if (f.on && f.kind === kind) {
        if (f.key === key) return null;
        used++;
      }
      if (!f.on && !free) free = f;
    }
    if (!free || used >= KIND[kind].max) return null;
    const K = KIND[kind],
      u = hash01(key, kind, 3);
    Object.assign(
      free,
      {
        on: true,
        kind,
        key,
        a: 0,
        sp: 0,
        L: 30,
        W: 20,
        amt: 0,
        want: 1,
        fly: 0,
        slope: 0,
        boat: null,
        size: 1,
        rest: 0,
        seed: hash01(key, kind, 7),
        n: Math.round(K.n[0] + (K.n[1] - K.n[0]) * u),
      },
      o,
    );
    return free;
  }
  /** Looks for places in cells of a fixed grid around the camera: the same place always has the same flock. */
  function scan(c, h, alt) {
    const g = KIND[GULL].when(h),
      k = KIND[KITE].when(h),
      R0 = KIND[KITE].reach * 0.8,
      n = Math.ceil(R0 / CELL),
      ci = floor(c.x / CELL),
      cj = floor(c.z / CELL);
    if (!zones || (g <= 0 && k <= 0)) return;
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const I = ci + i,
          J = cj + j,
          x = (I + 0.2 + 0.6 * hash01(I, J, 1)) * CELL,
          z = (J + 0.2 + 0.6 * hash01(I, J, 2)) * CELL,
          d = hypot(x - c.x, z - c.z);
        if (d > R0) continue;
        const r = hash01(I, J, 4),
          q = zone(x, z),
          key = hashN(I, J, 5);
        if (g > 0 && d < KIND[GULL].reach * 0.8 && alt < 450) {
          // open water with land close by, harbours, beaches
          const wet = q === Z.WATER,
            shore =
              wet &&
              [
                [300, 0],
                [-300, 0],
                [0, 300],
                [0, -300],
              ].some(([a, b]) => {
                const s = zone(x + a, z + b);
                return s && s !== Z.WATER;
              }),
            p = shore
              ? level(x, z) < 1.5
                ? 0.55
                : 0.12
              : q === Z.PORT
                ? 0.35
                : q === Z.WATERFRONT || q === Z.RESORT
                  ? 0.14
                  : q === Z.RIVERSIDE
                    ? 0.1
                    : 0;
          if (r < p) {
            const y = level(x, z),
              top = q === Z.PORT ? 34 : 13 + 16 * hash01(I, J, 6);
            start(GULL, key, {
              x,
              y: y + top,
              z,
              a: hash01(I, J, 8) * PI,
              L: 26 + 26 * hash01(I, J, 9),
              W: 15 + 14 * hash01(I, J, 10),
              sp: 8.5,
            });
            continue;
          }
        }
        if (k > 0 && (q === Z.FOREST || q === Z.HILLSIDE || q === Z.PARK || q === Z.FARM || q === Z.VERTICAL)) {
          const cape = hills.some((l) => hypot(l.x - x, l.z - z) < 6500),
            p = cape ? 0.3 : q === Z.FOREST ? 0.05 : q === Z.VERTICAL ? 0 : 0.02,
            y = ground(x, z);
          if (hash01(I, J, 14) < p && (!cape || y > 25))
            start(KITE, key, {
              x,
              y: y + 60 + 45 * hash01(I, J, 11),
              z,
              L: 34 + 22 * hash01(I, J, 12),
              W: 34 + 22 * hash01(I, J, 12),
              sp: 9,
            });
        }
      }
  }
  /** Middle of an edge with direction, slope and the length that is straight there. */
  function middle(e, side, want) {
    const p = e.p;
    let L = 0;
    for (let i = 1; i < p.length; i++) L += hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    const at = (s) => {
      let i = 1;
      for (; i < p.length - 1; i++) {
        const d = hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
        if (s <= d) break;
        s -= d;
      }
      const a = p[i - 1],
        b = p[i],
        t = clamp(s / (hypot(b[0] - a[0], b[2] - a[2]) || 1));
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    };
    const len = min(want, L * 0.8),
      A = at((L - len) / 2),
      B = at((L + len) / 2),
      M = at(L / 2),
      d = hypot(B[0] - A[0], B[2] - A[2]) || 1,
      u = (B[0] - A[0]) / d,
      v = (B[2] - A[2]) / d,
      bow = abs((M[0] - A[0]) * v - (M[2] - A[2]) * u);
    return { x: M[0] + v * side, y: M[1], z: M[2] - u * side, a: atan2(v, u), slope: (B[1] - A[1]) / d, len, bow };
  }
  function street(c, h) {
    // one streamed cell per call: pigeons on wide pavements, swallows in old streets
    const P = KIND[PIGEON].when(h) > 0.3,
      S = KIND[SWALLOW].when(h) > 0.3;
    if ((!P && !S) || !cells.size) return;
    let i = turn++ % cells.size,
      cell = null;
    for (const q of cells)
      if (i-- === 0) {
        cell = q;
        break;
      }
    if (
      !cell ||
      hypot(cell.tx * TILE - 23875 + (cell.q & 1) * 250 - c.x, cell.tz * TILE - 23875 + (cell.q >> 1) * 250 - c.z) > 330
    )
      return;
    for (const e of cell.data?.net?.edges || []) {
      if (!e.p || e.p.length < 2 || (e.st && e.st !== 'G') || e.lvl) continue;
      const key = hashN(e.id, 77),
        r = hash01(e.id, 78),
        walk = e.cls === R.PEDESTRIAN,
        sw = max(e.swL || 0, e.swR || 0),
        kindOfStreet = e.kind ?? e.x?.kind;
      if (kindOfStreet === 'arcade' || kindOfStreet === 'market' || kindOfStreet === 'yokocho') continue;
      if (P && ((walk && r < 0.3) || (sw >= 3.4 && r < 0.13))) {
        const left = (e.swL || 0) >= (e.swR || 0),
          m = middle(e, walk ? 0 : (left ? 1 : -1) * ((e.w || 6) / 2 + sw * 0.5), 10);
        if (m.len > 9 && m.bow < 0.12 && abs(m.slope) < 0.08 && hypot(m.x - c.x, m.z - c.z) < 95)
          start(PIGEON, key, {
            ...m,
            y: m.y + (walk ? LAYER.ROAD : LAYER.SIDEWALK) + 0.01,
            L: min(3.2, m.len * 0.3),
            W: walk ? min(1.8, (e.w || 5) * 0.25) : sw * 0.2,
            sp: 0,
          });
      }
      if (S && (walk || e.cls === R.STREET || e.cls === R.LANE) && r > 0.3) {
        const m = middle(e, 0, 80);
        if (
          m.len > 17 &&
          m.bow < 1 &&
          hypot(m.x - c.x, m.z - c.z) < 110 &&
          (zone(m.x, m.z) === Z.OLDTOWN || zone(m.x, m.z) === Z.HERITAGE)
        )
          start(SWALLOW, key, {
            ...m,
            y: m.y + 6.4,
            L: min(44, m.len * 0.5 + 3),
            W: max(1.2, (e.w || 5) * 0.3),
            sp: 11,
          });
      }
    }
  }
  // Forecourts of the landmarks: twelve patches of 5 x 3.4 m are compared with the triangles of the landmark, a few thousand per frame, once per landmark.
  // Good are patches whose highest surface is one level floor at all test points: nothing stands or hangs there.
  const plaza = new Map(),
    PATCH = [
      [0, 0],
      [2.5, 1.7],
      [-2.5, 1.7],
      [2.5, -1.7],
      [-2.5, -1.7],
    ],
    NP = 12,
    CHUNK = 5000;
  let job = null;
  function forecourt(c, h) {
    if (job || KIND[PIGEON].when(h) < 0.3) return;
    for (const q of app.landmarks?.items || []) {
      const l = q.l,
        o = q.lod?.[0];
      if (!PLAZAS.has(l.id) || !o?.visible || hypot(l.x - c.x, l.z - c.z) > max(l.w, l.d) * 0.6 + 60) continue;
      const s = plaza.get(l.id);
      if (!s) {
        const P = new Float32Array(NP * 2);
        for (let i = 0; i < NP; i++) {
          const key = hashN(l.x, l.z, i, 31);
          P[i * 2] = (hash01(key, 1) - 0.5) * l.w * 0.7;
          P[i * 2 + 1] = (0.1 + 0.36 * hash01(key, 2)) * l.d;
        }
        plaza.set(l.id, []);
        job = {
          l,
          o,
          P,
          hi: new Float32Array(NP).fill(-1e9),
          y: new Float32Array(NP * 5).fill(-1e9),
          list: o.children.filter((m) => m.isMesh),
          m: 0,
          i: 0,
        };
        return;
      }
      for (let i = 0; i < s.length; i++)
        if (hypot(s[i].x - c.x, s[i].z - c.z) < 95) start(PIGEON, hashN(l.x, l.z, i), { ...s[i] });
    }
  }
  function examine() {
    const { l, o, P, hi, y, list } = job,
      m = list[job.m];
    if (o.parent === null) {
      plaza.delete(l.id);
      job = null;
      return;
    }
    if (!m) {
      // all seen
      const S = plaza.get(l.id),
        c = cos(l.yaw || 0),
        n = sin(l.yaw || 0);
      for (let p = 0; p < NP && S.length < 3; p++) {
        if (hi[p] < -0.3 || hi[p] > 1.6) continue;
        let ok = true;
        for (let k = 0; k < 5; k++) ok &&= abs(y[p * 5 + k] - hi[p]) < 0.03;
        const x = P[p * 2],
          z = P[p * 2 + 1];
        if (ok)
          S.push({
            x: l.x + x * c + z * n,
            y: l.y + hi[p] + 0.01,
            z: l.z - x * n + z * c,
            a: -(l.yaw || 0),
            L: 1.9,
            W: 1.2,
            sp: 0,
          });
      }
      job = null;
      return;
    }
    if (m.isInstancedMesh) {
      const a = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i++)
        for (let p = 0; p < NP; p++)
          if (hypot(a[i * 16 + 12] - P[p * 2], a[i * 16 + 14] - P[p * 2 + 1]) < 5) hi[p] = 1e9;
      job.m++;
      return;
    }
    const g = m.geometry,
      I = g?.index?.array,
      V = g?.attributes?.position?.array;
    if (!I || !V) {
      job.m++;
      return;
    }
    const end = min(I.length, job.i + CHUNK * 3);
    for (let i = job.i; i < end; i += 3) {
      const a = I[i] * 3,
        b = I[i + 1] * 3,
        d = I[i + 2] * 3,
        ax = V[a],
        az = V[a + 2],
        bx = V[b],
        bz = V[b + 2],
        dx = V[d],
        dz = V[d + 2],
        x0 = min(ax, bx, dx),
        x1 = max(ax, bx, dx),
        z0 = min(az, bz, dz),
        z1 = max(az, bz, dz);
      for (let p = 0; p < NP; p++) {
        const x = P[p * 2],
          z = P[p * 2 + 1];
        if (x0 > x + 3 || x1 < x - 3 || z0 > z + 2.2 || z1 < z - 2.2) continue;
        const top = max(V[a + 1], V[b + 1], V[d + 1]);
        const w = (bx - ax) * (dz - az) - (dx - ax) * (bz - az);
        if (abs(w) < 1e-9) {
          if (x1 - x0 < 8 && z1 - z0 < 8 && top > hi[p]) hi[p] = top;
          continue;
        }
        let hit = false;
        for (let k = 0; k < 5; k++) {
          const u = x + PATCH[k][0] - ax,
            v = z + PATCH[k][1] - az,
            s = (u * (dz - az) - (dx - ax) * v) / w,
            t = ((bx - ax) * v - u * (bz - az)) / w;
          if (s >= 0 && t >= 0 && s + t <= 1) {
            hit = true;
            const Y = V[a + 1] + s * (V[b + 1] - V[a + 1]) + t * (V[d + 1] - V[a + 1]);
            if (Y > y[p * 5 + k]) y[p * 5 + k] = Y;
            if (Y > hi[p]) hi[p] = Y;
          }
        }
        if (!hit && x1 - x0 < 8 && z1 - z0 < 8 && top > hi[p]) hi[p] = top;
      } // small things between the test points count as obstacles
    }
    job.i = end;
    if (end >= I.length) {
      job.m++;
      job.i = 0;
    }
  }
  function boats(c, h) {
    // gulls behind ferries and fishing boats
    const B = app.boats?.list;
    if (!Array.isArray(B) || KIND[FERRY].when(h) <= 0) return;
    for (let i = 0; i < B.length; i++) {
      const b = B[i],
        d = hypot(b.x - c.x, b.z - c.z);
      if (d < 640 && b.w > 2 && b.L > 11 && b.L < 95 && hash01(i, 5) < 0.7)
        start(FERRY, i + 1e6, { boat: b, x: b.x, y: 11 + (b.y || 0), z: b.z, a: PI / 2 - (b.h || 0), sp: b.w, L: b.L });
    }
  }
  function crows(c, h, time) {
    // a loose flock crosses the sky towards the hills in the north west (in the morning the other way)
    if (KIND[CROW].when(h) < 0.25 || time - lastCrow < 26) return;
    lastCrow = time;
    const key = floor(time / 26),
      home = h > 12,
      a = (home ? -2.45 : 0.65) + (hash01(key, 21) - 0.5) * 0.7,
      off = (hash01(key, 22) - 0.5) * 460,
      D = KIND[CROW].reach * 0.86,
      x = c.x - cos(a) * D - sin(a) * off,
      z = c.z - sin(a) * D + cos(a) * off,
      base = max(ground(c.x, c.z), ground(x, z), 0);
    if (c.y > base + 500) return;
    start(CROW, key, { x, y: max(base + 62 + 40 * hash01(key, 23), min(c.y + 12, base + 180)), z, a, sp: 10.5 });
  }
  const rec = [];
  const api = {
    enabled: true,
    count: 0,
    mesh,
    flocks: F,
    near(x, z, r = 200) {
      rec.length = 0;
      for (const f of F)
        if (f.on && f.amt > 0.2) {
          const d = hypot(f.x - x, f.z - z);
          if (d < r)
            rec.push({
              kind: KIND[f.kind].name,
              x: f.x,
              y: f.y,
              z: f.z,
              d,
              n: f.n,
              flying: f.kind !== PIGEON || f.fly > 0,
            });
        }
      return rec;
    },
    /** Startles pigeons within r metres. */
    scare(x, z, r = 6) {
      for (const f of F)
        if (f.on && f.kind === PIGEON && !f.fly && f.rest <= 0 && hypot(f.x - x, f.z - z) < r) f.fly = 0.001;
    },
    update(dt, time) {
      const c = app.camera.position,
        h = app.tod?.hour ?? 12.6,
        dry = 1 - 0.85 * max(app.weather?.rain || 0, 0.7 * (app.weather?.snow || 0)),
        alt = c.y - max(0, ground(c.x, c.z)),
        live = this.enabled && G.uNight.value < 0.9;
      if (!live && !this.count) {
        if (mesh.visible) mesh.visible = false;
        for (const f of F) f.on = false;
        return;
      }
      if (job) examine();
      if (live && (timer -= dt || 0.02) <= 0) {
        timer = 0.25;
        if (!asked && app.coarse && alt < 900) {
          asked = true;
          zoneMap(app)
            .then((m) => {
              zones = m;
            })
            .catch(() => {});
        }
        if (alt < 900) {
          const s = (this.tick = ((this.tick || 0) + 1) % 4);
          if (s === 0) scan(c, h, alt);
          else if (s === 2) {
            boats(c, h);
            crows(c, h, time);
          }
          if (alt < 90) (s & 1 ? street : forecourt)(c, h);
        }
      }
      let n = 0,
        fill = false;
      for (let i = 0; i < SLOTS; i++) {
        const f = F[i];
        if (!f.on) continue;
        const K = KIND[f.kind];
        if (f.kind === FERRY) {
          const b = f.boat;
          if (b && b.w > 1.2 && hypot(b.x - f.x, b.z - f.z) < 60) {
            const w = PI / 2 - (b.h || 0) - f.a;
            f.a += (w - 2 * PI * Math.round(w / (2 * PI))) * min(1, dt * 1.5);
            f.x = b.x;
            f.z = b.z;
            f.y = 11 + (b.y || 0);
            f.sp = b.w;
          } else f.want = 0;
        } // a boat that jumps or moors loses its gulls
        if (f.kind === CROW) {
          f.x += cos(f.a) * f.sp * dt;
          f.z += sin(f.a) * f.sp * dt;
        }
        const d = hypot(f.x - c.x, f.y - c.y, f.z - c.z);
        if (f.kind === PIGEON) {
          if (f.fly) {
            f.fly += dt;
            if (f.fly > FLY) {
              f.fly = 0;
              f.rest = 7;
            }
          } else if ((f.rest -= dt) <= 0 && ((d < 6.5 && alt < 12) || (time + f.seed * 90) % 90 < dt * 1.5))
            f.fly = 0.001;
        } // somebody walks into them, or for no reason at all
        const goal = live && f.want && d < K.reach ? K.when(h) * dry * (1 - ramp(K.reach * 0.72, K.reach, d)) : 0;
        f.amt +=
          clamp(abs(goal - f.amt) / max(1e-5, dt * 0.45)) >= 1 ? Math.sign(goal - f.amt) * dt * 0.45 : goal - f.amt;
        if (goal === 0 && f.amt < 0.01) {
          f.on = false;
          fill = true;
          continue;
        }
        U.uC.value[i].set(f.x - c.x, f.y - c.y, f.z - c.z, f.amt);
        U.uA.value[i].set(f.kind, cos(f.a), sin(f.a), K.span * 1.12);
        U.uB.value[i].set(f.L, f.W, f.sp, f.seed);
        U.uD.value[i].set(f.fly, f.slope, 0, f.seed);
        for (let k = 0; k < f.n; k++) {
          const o = (n + k) * 2;
          if (bird[o] !== i || bird[o + 1] !== k) {
            bird[o] = i;
            bird[o + 1] = k;
            fill = true;
          }
        }
        n += f.n;
      }
      if (fill) attr.needsUpdate = true;
      geo.instanceCount = n;
      this.count = n;
      if (mesh.visible !== n > 0) mesh.visible = n > 0;
    },
  };
  return api;
}
