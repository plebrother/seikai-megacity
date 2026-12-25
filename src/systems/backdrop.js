// What lies beyond the 48 km map. Everything starts exactly at the border and goes outwards, nothing overlaps the map:
//  land    a ring that continues the border heights and colours into hills, a plain in the east and a coast in the south
//  town    streets, houses and trees that go on from the districts at the border and thin out into villages (backdrop-grid.js, backdrop-town.js)
//  canopy  closed forest (backdrop-wood.js)
//  ways    expressways, railways and main roads that leave the map run on for some kilometres
//  sea     a fallback sheet 2.5 m below sea level, only outside the map (seen only if the real water ends earlier)
//  ranges  six flat mountain silhouettes, a snow-capped volcano 95 km to the west-north-west, a few islands in the south
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { mat, PROJ } from './backdrop-kit.js';
import { makeGrid, GRID_GLSL } from './backdrop-grid.js';
import { makeTown, Ways } from './backdrop-town.js';
import { makeWood } from './backdrop-wood.js';
import { WORLD, TILES, ZONE_LIST } from '../../core/constants.js';
import { DISTRICTS } from '../../plan/masterplan.js';
import { CROPS, LIMITS, kindOf } from '../../core/crops.js';
import { hashN } from '../../core/rng.js';
import { Noise, clamp, lerp, smooth } from '../../core/noise.js';
import { HeightField } from '../../core/heightfield.js';

const HALF = WORLD.half,
  SEED = 4409,
  N1 = new Noise(hashN(SEED, 1)),
  N2 = new Noise(hashN(SEED, 2));
const VOLCANO = { az: 292.5, dist: 95000, cz: 4000, h: 3700, r: 23000 };
const curve = (P, x) => {
  if (x <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++)
    if (x < P[i][0]) {
      const [a, u] = P[i - 1],
        [b, v] = P[i];
      return lerp(u, v, smooth(0, 1, (x - a) / (b - a)) * 0.5 + 0.5 * ((x - a) / (b - a)));
    }
  return P[P.length - 1][1];
};
// coast beyond the map: z of the shore over x, in km. Two long peninsulas frame the open ocean in the south
const SHORE = [
  [-190, 95],
  [-120, 92],
  [-98, 84],
  [-84, 66],
  [-72, 44],
  [-58, 25],
  [-46, 13],
  [-36, 7.5],
  [-29, 6.4],
  [-24, 7.3],
  [24, 20.5],
  [29, 21.3],
  [37, 23],
  [46, 29],
  [55, 40],
  [63, 56],
  [69, 63],
  [74, 55],
  [82, 40],
  [100, 33],
  [190, 36],
];

/** Height functions of the land outside the map. `H` is the border source (50 m grid of the city). */
function makeLand(H, rivers) {
  const B = HALF - 0.01,
    shore = (x) =>
      curve(SHORE, x / 1000) * 1000 + N1.fbm(x / 9000, 3.3, 4) * 1500 * smooth(HALF, HALF + 9000, Math.abs(x));
  const far = (x, z) => {
    // the wider landscape, valid everywhere outside
    const sh = shore(x),
      ld = (sh - z) * 0.8,
      d = Math.max(Math.abs(x), Math.abs(z)) - HALF;
    const plain = 5 + 16 * smooth(0, 26000, ld) + 9 * (N1.fbm(x / 5200, z / 5200, 3) + 0.5) * smooth(400, 5000, ld);
    const flat =
      Math.exp(-(((x - 58000) / 42000) ** 2) - ((z - 6000) / 27000) ** 2) +
      0.85 * Math.exp(-(((x - 9500) / 7500) ** 2) - ((z + 36000) / 17000) ** 2); // eastern plain and the valley the railways follow north
    const m = smooth(0.62, 0.12, flat) * smooth(150, 7000, ld),
      a =
        lerp(330, 1050, smooth(1500, 17000, d)) *
        lerp(1, 0.55, smooth(24000, 60000, d)) *
        (x > 30000 && z > -14000 ? 0.4 : 1);
    const r = N2.ridged(x / 14500 + 3, z / 14500, 5),
      hill = N2.fbm(x / 3800, z / 3800, 4);
    const h = plain + m * a * (0.12 + 0.95 * r * r + 0.16 * hill);
    return Math.max(-38, lerp(ld * 0.013, Math.max(1.6, h), smooth(250, 2400, ld))); // straight through zero: the shore line of the coarse mesh stays smooth
  };
  // border heights, smoothed along the border by a window that grows with the distance: hills do not run out as straight streaks
  const NB = 3840,
    sum = new Float64Array(NB + 1);
  for (let i = 0; i < NB; i++) {
    const b = borderPoint((i / NB) * 4);
    sum[i + 1] = sum[i] + H.at(clamp(b[0], -B, B), clamp(b[1], -B, B));
  }
  const acc = (t) => {
      const k = Math.floor(t / NB),
        f = t - k * NB,
        i = Math.min(NB - 1, Math.floor(f));
      return k * sum[NB] + sum[i] + (sum[i + 1] - sum[i]) * (f - i);
    },
    box = (t, w) => (acc(t + w) - acc(t - w)) / (2 * w);
  const water = [];
  for (const r of rivers || []) {
    if (!r?.pts?.length) continue;
    let last = null;
    for (const p of r.pts) {
      const c = Math.max(Math.abs(p.x), Math.abs(p.z));
      if (c > HALF - 1) {
        water.push([p.x, p.z, (p.w || 40) / 2, p.level ?? 0]);
        last = c;
      }
    }
    if (last > HALF + 50 && r.pts.length) {
      const e = [r.pts[0], r.pts[r.pts.length - 1]].reduce((a, b) =>
        Math.max(Math.abs(a.x), Math.abs(a.z)) > Math.max(Math.abs(b.x), Math.abs(b.z)) ? a : b,
      );
      water.push([e.x, e.z, -1, e.level ?? 0]);
    }
  }
  return (x, z) => {
    const c = Math.max(Math.abs(x), Math.abs(z)),
      d = c - HALF;
    if (d <= 0) return H.at(clamp(x, -B, B), clamp(z, -B, B));
    const s = HALF / c,
      bx = clamp(x * s, -B, B),
      bz = clamp(z * s, -B, B),
      t = (sideOf(x, z) / 4) * NB,
      win = (d * 0.9) / 50,
      h0 = H.at(bx, bz),
      hb =
        win < 0.6
          ? h0
          : lerp(h0, 0.5 * (box(t + win * 0.5 + 0.5, win) + box(t - win * 0.5 + 0.5, win)), smooth(30, 260, d)),
      q = 1 - 250 / HALF,
      slope = clamp((h0 - H.at(bx * q, bz * q)) / 250, -0.35, 0.35) * Math.exp(-d / 700);
    const near =
      hb < 0
        ? hb
        : Math.max(
            0.6,
            hb +
              slope * 500 * (1 - Math.exp(-d / 500)) +
              N1.fbm(x / 700, z / 700, 3) * Math.min(40, hb * 0.25) * smooth(0, 900, d),
          );
    let h = lerp(near, far(x, z), smooth(250, 4600, d));
    for (const [wx, wz, hw, lv] of water) {
      const e = Math.hypot(x - wx, z - wz);
      if (hw > 0) {
        const a = hw + lerp(16, 75, smooth(0, 700, d)),
          b = a + lerp(30, 340, smooth(0, 900, d));
        if (e < b) h = lerp(Math.min(h, lv - 1.4), h, smooth(a, b, e));
      } else if (e < 900 && c > Math.max(Math.abs(wx), Math.abs(wz)) + 40)
        h = Math.max(h, lerp(lv + 26, h, smooth(200, 900, e)));
    } // valley of a river that leaves the map; past its last point a hill closes the valley
    return h;
  };
}
/** Ring mesh: scaled copies of the border square. Ring 0 has the 50 m vertices of the city grid, so the seam is exact. */
const RINGS = [
  0, 45, 110, 200, 320, 480, 700, 1000, 1400, 1900, 2600, 3500, 4700, 6200, 8200, 10800, 14000, 18000, 23500, 31000,
  42000, 58000, 82000, 125000,
];
const COUNT = RINGS.map((d) => (d < 60 ? 3840 : d < 1100 ? 1920 : d < 19000 ? 960 : 480));
const borderPoint = (t) => {
  t = ((t % 4) + 4) % 4;
  const k = Math.floor(t),
    f = t - k,
    a = -HALF + f * 2 * HALF;
  return k === 0 ? [a, -HALF] : k === 1 ? [HALF, a] : k === 2 ? [-a, HALF] : [-HALF, -a];
};
/** Side parameter 0..4 of a point outside (north, east, south, west), inverse of borderPoint. */
const sideOf = (x, z) => {
  const c = Math.max(Math.abs(x), Math.abs(z)),
    u = x / c,
    v = z / c;
  return -z >= c - 1e-6
    ? (u + 1) / 2
    : x >= c - 1e-6
      ? 1 + (v + 1) / 2
      : z >= c - 1e-6
        ? 2 + (1 - u) / 2
        : 3 + (1 - v) / 2;
};

function buildLand(land, H, woodAt, farmAt) {
  const start = [],
    P = [],
    E = [],
    Y = [],
    F = [];
  let n = 0;
  RINGS.forEach((d, r) => {
    start.push(n);
    const c = COUNT[r],
      s = 1 + d / HALF;
    const y = new Float32Array(c + 1);
    for (let i = 0; i < c; i++) {
      const b = borderPoint((i / c) * 4),
        x = b[0] * s,
        z = b[1] * s,
        h = r ? land(x, z) : H.at(b[0], b[1]);
      y[i] = h;
      P.push(x, h, z);
      E.push(b[0], b[1], d, smooth(12, 110, h) * smooth(0, 90, d));
      F.push(woodAt(x, z), farmAt(x, z));
    }
    y[c] = y[0];
    Y.push(y);
    n += c;
  });
  const at = (r, i) => start[r] + (i % COUNT[r]),
    I = [[], [], [], []],
    put = (k, a, b, c) => {
      if (P[a * 3 + 1] > -5 || P[b * 3 + 1] > -5 || P[c * 3 + 1] > -5) I[k].push(a, b, c);
    }; // deep sea floor is never seen
  for (let r = 1; r < RINGS.length; r++) {
    const a = COUNT[r - 1],
      b = COUNT[r],
      q = a / b;
    for (let j = 0; j < b; j++) {
      const k = Math.floor((j / b) * 4);
      if (q === 1) {
        put(k, at(r - 1, j), at(r - 1, j + 1), at(r, j + 1));
        put(k, at(r - 1, j), at(r, j + 1), at(r, j));
      } else {
        put(k, at(r - 1, 2 * j), at(r - 1, 2 * j + 1), at(r, j));
        put(k, at(r - 1, 2 * j + 1), at(r, j + 1), at(r, j));
        put(k, at(r - 1, 2 * j + 1), at(r - 1, 2 * j + 2), at(r, j + 1));
      }
    }
  }
  // skirt under ring 0: closes the hairline between this 50 m edge and the finer edge of streamed tiles
  const c0 = COUNT[0],
    sk = n;
  for (let i = 0; i < c0; i++) {
    const b = borderPoint((i / c0) * 4);
    let lo = 1e9;
    for (let k = -2; k <= 2; k++) lo = Math.min(lo, P[((i + k + c0) % c0) * 3 + 1]);
    P.push(b[0], lo - 25, b[1]);
    /* below the foot of a cliff that the finer tiles cut more sharply */ E.push(b[0], b[1], 0, 0);
    F.push(F[i * 2], F[i * 2 + 1]);
  }
  for (let i = 0; i < c0; i++) {
    const j = (i + 1) % c0,
      k = Math.floor((i / c0) * 4);
    if (P[i * 3 + 1] > -4 || P[j * 3 + 1] > -4) I[k].push(i, sk + i, sk + j, i, sk + j, j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aE', new THREE.Float32BufferAttribute(E, 4));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 2));
  g.setIndex(I.flat());
  g.computeVertexNormals();
  const N = g.attributes.normal;
  for (let i = 0; i < c0; i++) {
    const b = borderPoint((i / c0) * 4),
      m = H.normal(b[0], b[1]);
    N.setXYZ(i, m[0], m[1], m[2]);
    N.setXYZ(sk + i, m[0], m[1], m[2]);
  }
  const parts = I.map((idx) => {
    const q = new THREE.BufferGeometry();
    for (const a of ['position', 'aE', 'aF', 'normal']) q.setAttribute(a, g.attributes[a]);
    q.setIndex(idx);
    const box = new THREE.Box3(),
      v = new THREE.Vector3();
    for (const i of idx) box.expandByPoint(v.fromArray(P, i * 3));
    q.boundingBox = box;
    q.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return q;
  });
  /** height of the drawn mesh at a point outside */
  const height = (x, z) => {
    const c = Math.max(Math.abs(x), Math.abs(z)),
      d = c - HALF;
    let r = 1;
    while (r < RINGS.length - 1 && RINGS[r] < d) r++;
    const v = clamp((d - RINGS[r - 1]) / (RINGS[r] - RINGS[r - 1]), 0, 1),
      t = sideOf(x, z) / 4,
      S = (k) => {
        const f = t * COUNT[k],
          i = Math.min(COUNT[k] - 1, Math.floor(f));
        return lerp(Y[k][i], Y[k][i + 1], f - i);
      };
    return lerp(S(r - 1), S(r), v);
  };
  return { parts, height };
}
// The parcels of farmland are the ones of fieldAt() in src/layers/terrain.paint.js, computed with the same integer hashes: a field
// that is cut by the border of the map goes on outside in its own colour.
const gl = (v) => v.toFixed(6),
  rgb = (h) => [h >> 16, (h >> 8) & 255, h & 255].map((v) => v / 255);
const FARMS = DISTRICTS.filter((d) => d.zone === 'FARM').map((d) => [
  d.x,
  d.z,
  Math.cos(((d.ang || 0) * Math.PI) / 180),
  Math.sin(((d.ang || 0) * Math.PI) / 180),
  kindOf(d),
]);
if (!FARMS.length) FARMS.push([0, 0, 1, 0, 0]);
const FIELDS = /* glsl */ `
uint fh(int x,int y,uint s){ uint h=uint(x)*0x27d4eb2du^uint(y)*0x165667b1u^s*0x9e3779b1u; h=(h^(h>>15))*0x85ebca6bu; h=(h^(h>>13))*0xc2b2ae35u; return h^(h>>16); }
vec3 crop(uint h,int kind){ float r=float(h)/4294967296.; vec3 c=vec3(${rgb(CROPS[0][1]).map(gl)}); ${LIMITS.map((l, k) => `if(kind==${k}){ ${l.map((w, i) => (w === (i ? l[i - 1] : 0) ? '' : `if(r<${gl(w)}) c=vec3(${rgb(CROPS[i][1]).map(gl)}); else`)).join(' ')} c=vec3(${rgb(CROPS[8][1]).map(gl)}); }`).join(' else ')} return c; }
// px: metres per pixel. Parcels melt into their block and blocks into the average before they get too small to draw
vec3 fields(vec2 p,float px){
  vec4 F[${FARMS.length}]=vec4[${FARMS.length}](${FARMS.map((q) => `vec4(${q.slice(0, 4).map(gl)})`).join(',')}); int K[${FARMS.length}]=int[${FARMS.length}](${FARMS.map((q) => q[4]).join(',')}); vec4 f=F[0]; int kind=K[0]; float bd=1e18; for(int i=0;i<${FARMS.length};i++){ vec2 e=p-F[i].xy; float d=dot(e,e); if(d<bd){ bd=d; f=F[i]; kind=K[i]; } }
  vec2 e=p-f.xy; float u=e.x*f.z+e.y*f.w,v=e.y*f.z-e.x*f.w; ivec2 b=ivec2(floor(vec2(u/200.,v/120.))); bool turn=float(fh(b.x,b.y,75u))/4294967296.<.4; float pu=u-float(b.x)*200.,pv=v-float(b.y)*120.;
  int i=turn?int(floor(pu/33.34)):int(floor(pu/100.)),j=turn?0:int(floor(pv/30.)); bool m=float(fh(b.x*7+(turn?i>>1:i),b.y*7+(j>>1),76u))/4294967296.<.3;
  float lane=min(min(pu,200.-pu),min(pv,120.-pv)),lk=(1.-smoothstep(1.7-px*.5,1.7+px*.5,lane))*smoothstep(7.,2.5,px); // farm lanes between the blocks
  uint id=fh(b.x*8+(m&&turn?i&~1:i),b.y*8+(m&&!turn?j&~1:j),77u),big=fh(b.x,b.y,78u); vec3 cb=crop(big,kind),c=crop((id&255u)<165u?big:id,kind)*(.965+float((id>>20)&31u)*.0022);
  const vec3 M[3]=vec3[3](${LIMITS.map((l) => `vec3(${[0, 1, 2].map((k) => gl(CROPS.reduce((s, c, i) => s + rgb(c[1])[k] * (l[i] - (i ? l[i - 1] : 0)), 0)))})`).join(',')}); vec3 mean=mix(M[kind],(M[0]+M[1]+M[2])/3.,smoothstep(8.,30.,px)); return mix(toLin(mix(mix(c,cb,smoothstep(6.,14.,px)),mean,smoothstep(20.,55.,px))),vec3(.52,.50,.42),lk*.8); }
`;
const LAND_V = `in vec4 aE; in vec2 aF; uniform vec3 uCamPos; out vec3 vVP,vWP,vN; out vec4 vE; out vec2 vF; void main(){ vF=aF; vec3 w=position; vWP=w; vN=normal; vE=aE; ${PROJ} }`;
const LAND_F = /* glsl */ `${FIELDS}${GRID_GLSL}uniform sampler2D uGround; uniform float uHasGround; in vec3 vVP,vWP,vN; in vec4 vE; in vec2 vF;
// value noise faded to its mean once a cell is smaller than about two pixels
float vn(vec2 p,float px){ return mix(vnoise(p),.5,smoothstep(.25,.7,px)); }
// ridges and gullies finer than the mesh. Height in metres, for the shading only
float ridge2(vec2 q){ return 1.-abs(2.*vnoise(q)-1.); }
float gFine=0.; // near the border the gullies are as close to each other as inside the map
float crag(vec2 p){ vec2 q=p+160.*vec2(vnoise(p/700.),vnoise(p/700.+31.)); mat2 r=mat2(.8,.6,-.6,.8); vec2 a=r*q,b=r*a; return 110.*ridge2(q/1500.)+95.*ridge2(a/760.+5.)+50.*ridge2(b/380.+11.)+(gFine>.01?gFine*60.*(ridge2(a/170.+17.)-.5):0.); }
void main(){
  vec3 n=normalize(vN),V=normalize(vWP-uCamPos); vec2 p=vWP.xz; float px=length(fwidth(p)),d=max(0.,vE.z),h=vWP.y,dist=length(vVP); vec4 T0=max(abs(p.x),abs(p.y))<47000.?townMap(p):vec4(0.);
  float slope=1.-n.y, nz=vn(p/140.,px/140.)-.5, inT=smoothstep(47000.,44000.,max(abs(p.x),abs(p.y))), wood=mix(smoothstep(.012,.05,slope+(vn(p/900.,px/900.)-.5)*.05+h*.00012),smoothstep(.36,.62,T0.b+nz*.25),inT), town=T0.r;
  gFine=smoothstep(7000.,300.,d)*smoothstep(110.,45.,px); float rough=vE.w*mix(.22,1.,wood); if(rough>.01){ float s=max(30.,px); vec2 g=vec2(crag(p+vec2(s,0.))-crag(p-vec2(s,0.)),crag(p+vec2(0.,s))-crag(p-vec2(0.,s)))/(2.*s)*rough*mix(1.7,2.2,smoothstep(4300.,9500.,dist))*smoothstep(260.,60.,px); n=normalize(n-vec3(g.x,0.,g.y)); }
  vec3 field=fields(p,px); float k=.5+nz;
  // woods from afar: stands of dark conifers between lighter broadleaf trees, crowns as soft dots
  float st=mix(vn(p/230.+.6*nz,px/230.),.47,.65*smoothstep(1500.,7000.,d)); vec3 leaf=mix(vec3(.080,.285,.110),mix(vec3(.115,.350,.125),vec3(.185,.440,.145),vn(p/95.+7.,px/95.)),smoothstep(.30,.46,st)); leaf*=.84+.32*vn(p/19.,px/19.); leaf*=1.+.25*smoothstep(.5,.15,-V.y); leaf*=mix(vec3(1.),vec3(.68,.82,.84),smoothstep(5000.,12000.,dist)*smoothstep(.3,.7,-V.y)); field*=mix(1.,.80+.40*vn(p/1500.,px/1500.)*(.6+.8*vn(p/420.,px/420.)),smoothstep(12.,40.,px)); // seen at a low angle the sunlit crowns fill the picture
  vec3 a=mix(field,leaf,wood); a=mix(a,vec3(.70,.64,.48),(1.-smoothstep(1.2,1.9,h+(vn(p/60.,px/60.)-.5)*.9))*smoothstep(.0,1.,d/300.));
  a=mix(a,vec3(.40,.44,.44),smoothstep(.22,.40,slope)*.6);
  // the first kilometre takes over the colours that the map has at its border
  float glow=0.; if(uHasGround>.5){ vec4 t=textureLod(uGround,(vE.xy*.9994+${HALF}.)/${2 * HALF}.,clamp(log2(1.+d/28.),0.,6.)); a=mix(toLin(t.rgb)*(.82+.36*k),a,max(smoothstep(20.,900.,d+nz*260.),max(wood,smoothstep(.35,.65,vF.y+nz*.2)))); glow=1.-t.a; }
  a=settle(p,px,dist,a,(1.-smoothstep(.40,.50,T0.b))*step(1.6,h)*smoothstep(0.,6.,d),T0);
  a=mix(a,vec3(dot(a,vec3(.28,.58,.14)))*vec3(.92,1.02,1.),.6*uNight*(1.-wood)); // yellow and pink fields lose their colour in the dark
  // painted form of the mountains from afar, as farterrain.js does it inside
  vec2 sd=uSunDir.xz/max(length(uSunDir.xz),.2); float l=1.+smoothstep(4300.,9500.,dist)*rough*(clamp(dot(n.xz,sd),-.7,.7)*.85+(crag(p)/255.-.52)*1.5*smoothstep(260.,60.,px)); a*=mix(vec3(l),vec3(l*l,l*mix(1.,l,.5),l),step(l,1.));
  vec3 o=toonLight(a,n,mat3(viewMatrix)*n,vVP);
  vec2 u=p/42.; // lamps of the streets as points of light, further away their mean
  float lp=smoothstep(.6,.2,px/42.),dot1=smoothstep(.10+px/42.,.02,length(fract(u)-.5-.7*(vec2(h21(floor(u)),h21(floor(u)+9.))-.5)))*step(.30,h21(floor(u)+2.)); glow=max(glow*smoothstep(900.,0.,d),town*mix(.13,dot1,lp)*smoothstep(250.,900.,dist)); o+=vec3(1.,.70,.36)*glow*uLamp*1.35;
  o=aerial(o,vVP,V); o=mix(o,mix(hazeColor(V),uAir,.16),smoothstep(9000.,42000.,d)*.90); // the outer land lies in mist even when seen from high above, the ranges rise out of it
  oC=vec4(o,1.); oN=vec4((mat3(viewMatrix)*n)*.5+.5,.35);
}`;

/** Lines that reach the border continue straight on: a deck with sides, on piers where it is a viaduct, into the hill where the land rises.
 *  One kit collects any number of ways; geometry() closes it. */
const raisedTo = (rail) => (rail ? 14.5 : 8); // railways and expressways cross on different levels
function wayKit(height) {
  const P = [],
    N = [],
    C = [],
    I = [],
    V = [],
    q = (a, b, c, d, n, k = 2, v = null) => {
      const o = P.length / 3;
      [a, b, c, d].forEach((p, i) => {
        P.push(...p);
        N.push(...n);
        C.push(k);
        V.push(...(v ? v[i] : [0, 0, 0]));
      });
      I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
  /** From the last point a, coming from b. Returns the centre line [x, z, ...] or null when the line does not leave the map here. */
  const run = (
    a,
    b,
    w,
    st,
    { rail = false, steps = 260, grade = 0.03, inner = 30, stop = null, low = 0.6, high = raisedTo(rail) } = {},
  ) => {
    const c = Math.max(Math.abs(a[0]), Math.abs(a[2]));
    if (!(c > HALF - inner && c < HALF + 1500) || st === 'T') return null;
    let dx = a[0] - b[0],
      dz = a[2] - b[2];
    const l = Math.hypot(dx, dz);
    if (!(l > 0.5)) return null;
    dx /= l;
    dz /= l;
    const out = Math.abs(a[0]) > Math.abs(a[2]) ? dx * Math.sign(a[0]) : dz * Math.sign(a[2]);
    if (out < 0.25) return null;
    const nx = dz * w * 0.5,
      nz = -dx * w * 0.5,
      raised = st === 'V' || st === 'B' || rail,
      bend = N1.s2(a[0] / 900, a[2] / 900) * 0.1,
      path = [],
      k = rail ? 1 : 0,
      th = raised ? 1.7 : 5,
      pr = raised ? -1 : 0,
      sx = nx / (w * 0.5),
      sz = nz / (w * 0.5);
    let x = a[0],
      z = a[2],
      y = a[1],
      prev = null,
      under = 0,
      ang = Math.atan2(dx, -dz),
      lift = Math.max(raised ? 6 : 0.8, a[1] - height(x + dx * 60, z + dz * 60));
    for (let i = 0; i < steps && under < 3; i++) {
      const L = [x + nx, y, z + nz],
        R = [x - nx, y, z - nz];
      ang = Math.atan2(dx, -dz) + bend * (i / 260);
      path.push(x, z);
      if (stop && i > 3 && stop(x, z)) under = 9;
      if (prev) {
        const [A, B] = prev,
          dn = (p, t) => [p[0], p[1] - t, p[2]],
          h = w * 0.5,
          s0 = (i - 1) * 45,
          s1 = i * 45;
        q(B, R, L, A, [0, 1, 0], k, [
          [-h, s0, h],
          [-h, s1, h],
          [h, s1, h],
          [h, s0, h],
        ]);
        q(dn(A, th), dn(A, pr), dn(L, pr), dn(L, th), [sx, 0, sz]);
        q(dn(R, pr), dn(B, pr), dn(B, th), dn(R, th), [-sx, 0, -sz]);
        if (raised) {
          q(L, dn(L, pr), dn(A, pr), A, [-sx, 0, -sz]);
          q(R, B, dn(B, pr), dn(R, pr), [sx, 0, sz]);
          q(dn(A, th), dn(L, th), dn(R, th), dn(B, th), [0, -1, 0]);
        }
        const g = height(x, z);
        if (raised && y - g > 4 && i % 2) {
          const e = 1.1,
            f = Math.min(h - 1, 3.5),
            t = y - th,
            ux = dx * e,
            uz = dz * e,
            vx = sx * f,
            vz = sz * f,
            K = [
              [-ux - vx, -uz - vz],
              [ux - vx, uz - vz],
              [ux + vx, uz + vz],
              [-ux + vx, -uz + vz],
            ];
          for (let m = 0; m < 4; m++) {
            const a1 = K[m],
              b1 = K[(m + 1) % 4],
              ex = b1[0] - a1[0],
              ez = b1[1] - a1[1],
              ll = Math.hypot(ex, ez),
              pt = (o, yy) => [x + o[0], yy, z + o[1]];
            q(pt(b1, g - 3), pt(a1, g - 3), pt(a1, t), pt(b1, t), [ez / ll, 0, -ex / ll]);
          }
        }
      }
      prev = [L, R];
      const s = 45;
      x += Math.sin(ang) * s;
      z -= Math.cos(ang) * s;
      const gr = height(x, z);
      y += clamp(gr + lift - y, -s * grade, s * grade);
      lift = lerp(lift, raised ? high : low + 0.3, raised ? 0.02 : 0.2);
      if (gr > y + 6) under++;
      else if (!raised) y = clamp(y, gr + low, gr + 3.5);
      if (gr < 0 && !raised) break;
    }
    return path;
  };
  const geometry = () => {
    if (!I.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('aK', new THREE.Float32BufferAttribute(C, 1));
    g.setAttribute('aV', new THREE.Float32BufferAttribute(V, 3));
    g.setIndex(I);
    g.computeBoundingSphere();
    return g;
  };
  return { run, geometry };
}
const WAY_V = `in float aK; in vec3 aV; uniform vec3 uCamPos; out vec3 vVP,vWP,vN,vV; flat out float vK; void main(){ vec3 w=position; vWP=w; vN=normal; vK=aK; vV=aV; ${PROJ} }`;
const WAY_F = /* glsl */ `in vec3 vVP,vWP,vN,vV; flat in float vK; void main(){ vec3 n=normalize(vN),V=normalize(vWP-uCamPos),a=vK<.5?vec3(.28,.31,.37):vK<1.5?vec3(.42,.40,.38):vec3(.60,.66,.71);
  if(vK<.5){ float f=max(fwidth(vV.x),.01),e=clamp((.075+f*.5-abs(abs(vV.x)-vV.z+.55))/f,0.,1.),m=clamp((.075+f*.5-abs(vV.x))/f,0.,1.)*band(vV.y/10.,0.,.5,fwidth(vV.y)/10.); a=mix(a,vec3(.88,.88,.84),max(e,m)*min(1.,.15/f+.1)); }
  vec3 c=toonLight(a,n,mat3(viewMatrix)*n,vVP); if(vK<.5) c+=vec3(1.,.62,.28)*uLamp*.16; oC=vec4(aerial(c,vVP,V),1.); oN=vec4((mat3(viewMatrix)*n)*.5+.5,.6); }`;

// ---------------------------------------------------------------- silhouettes
const wrap = (a) => ((a + 540) % 360) - 180;
/** [distance, height, from azimuth, to azimuth, tone 0 near .. 1 far, noise scale] */
const crest = (n) => 1 - Math.sqrt(n * n + 0.018); // a ridge with a rounded top
const RANGES = [
  [52000, 2700, 268, 415, 0.08, 9000],
  [64000, 3900, 262, 422, 0.24, 13000],
  [79000, 5100, 256, 408, 0.41, 17000],
  [97000, 6300, 312, 398, 0.57, 21000],
  [118000, 7600, 246, 404, 0.71, 25000],
  [143000, 9000, 240, 436, 0.84, 30000],
];
function buildRanges() {
  const P = [],
    A = [],
    I = [];
  RANGES.forEach(([R, H, a0, a1, tone, sc], k) => {
    const n = Math.round(((a1 - a0) * Math.PI * R) / 180 / Math.max(260, sc / 22)),
      N = new Noise(hashN(SEED, 40 + k)),
      o0 = P.length / 3;
    for (let i = 0; i <= n; i++) {
      const az = lerp(a0, a1, i / n),
        t = (az * Math.PI) / 180,
        s = (t * R) / sc,
        e = Math.pow(smooth(0, 0.2, i / n) * smooth(1, 0.72, i / n), 0.8),
        dip = 1 - (R < VOLCANO.dist ? 0.7 : 0.52) * Math.exp(-((wrap(az - VOLCANO.az) / (R < 70000 ? 21 : 14)) ** 2)),
        big = 0.5 + 0.5 * N.s2(s * 0.33, 1.7),
        pk = crest(N.s2(s * 0.42, 5.1)),
        p2 = crest(N.s2(s * 1.15, 8.4)),
        h = Math.max(
          -60,
          H *
            e *
            dip *
            (0.1 +
              0.32 * big +
              0.46 * pk * (0.45 + 0.55 * big) +
              0.2 * p2 * (0.5 + 0.5 * pk) +
              0.07 * N.fbm(s * 3.1, 2.2, 4)) -
            60 * (1 - e),
        ),
        hl = Math.max(h, H * 0.5); // long calm lines, few teeth; low saddles stay in the mist
      const r = R * (1 + 0.02 * N.s2(s * 0.2, 9)),
        x = Math.sin(t) * r,
        z = -Math.cos(t) * r;
      P.push(x, -80, z, x, h, z);
      A.push(tone, hl, s, e, tone, hl, s, e);
      if (i) {
        const o = o0 + i * 2;
        I.push(o - 2, o, o + 1, o - 2, o + 1, o - 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(A, 4));
  g.setIndex(I);
  return g;
}
const TONE = /* glsl */ `
// a silhouette: one flat blue, paler with distance (k), dissolving into the haze towards its foot
vec3 ridge(vec3 dir,float k,float light,float foot){ vec3 hz=hazeColor(dir),deep=vec3(.24,.43,.70)*mix(uShadeCol*1.18,uSunCol,.35+.25*light); deep=mix(deep,uAir,.30); vec3 c=mix(deep,hz,.22+.60*k); return mix(hz,c,foot); }`;
const RANGE_V = `in vec4 aS; uniform vec3 uCamPos; out vec3 vVP,vR; out vec4 vS; out float vY; void main(){ vec3 w=position; vS=aS; vY=w.y; ${PROJ} vR=rel; }`;
const RANGE_F = /* glsl */ `${TONE} in vec3 vVP,vR; in vec4 vS; in float vY; void main(){ vec3 d=normalize(vR); float y=vY/vS.y; vec2 q=vec2(vS.z*2.6+y*1.1,y*3.); float f=vnoise(q+vS.x*40.)*.6+vnoise(q*2.3+9.)*.4; float l=smoothstep(.42,.60,f)-.5; // big soft facets
  float ft=smoothstep(-.03,.58,y-.10*vnoise(vec2(vS.z*1.3,3.)))*smoothstep(.02,.45,vS.w); /* a range ends in the haze, not in a thin wedge */ ft*=1.-.88*smoothstep(-.065,-.17,d.y); vec3 c=ridge(d,vS.x,l*.5*(1.-vS.x),ft); /* from high above the flat strips sink into the mist */ oC=vec4(c,1.); oN=vec4(.5,.5,1.,.0); }`;
/** Body of revolution on a polar grid: volcano and islands. f(a, r01) -> height. */
function mound(cx, cz, R, na, nr, f) {
  const P = [],
    I = [],
    U = [];
  for (let j = 0; j <= nr; j++) {
    const t = Math.pow(j / nr, 1.35);
    for (let i = 0; i <= na; i++) {
      const a = (i / na) * Math.PI * 2;
      P.push(cx + Math.sin(a) * R * t, f(a, t), cz - Math.cos(a) * R * t);
      U.push(a, t);
      if (i && j) {
        const o = j * (na + 1) + i;
        I.push(o - na - 2, o, o - na - 1, o - na - 2, o - 1, o);
      }
    }
  }
  return { P, I, U };
}
function buildVolcano() {
  const V = VOLCANO,
    t = (V.az * Math.PI) / 180,
    N = new Noise(hashN(SEED, 60)),
    rim = 0.018;
  const g0 = mound(Math.sin(t) * V.dist, V.cz - Math.cos(t) * V.dist, V.r, 144, 44, (a, r) => {
    const c = Math.cos(a),
      s = Math.sin(a),
      gully = N.ridged(c * 3.2 + 5, s * 3.2 + r * 0.8, 3) - 0.5,
      q = Math.max(0, r - rim) / (1 - rim);
    const crater = r < rim ? -70 * (1 - r / rim) : 0;
    return (
      V.h * Math.pow(1 - q, 3.1) * (1 + 0.05 * gully * smooth(0.02, 0.2, r)) +
      120 * (1 - q) * N.s2(c * 1.6, s * 1.6) * smooth(0.15, 0.5, r) +
      (r < 0.05 ? 45 * N.s2(c * 2.1, s * 2.1 + 3) : 0) +
      crater -
      60
    );
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(g0.P, 3));
  g.setAttribute('aU', new THREE.Float32BufferAttribute(g0.U, 2));
  g.setIndex(g0.I);
  g.computeVertexNormals();
  return g;
}
const VOLC_V = `in vec2 aU; uniform vec3 uCamPos; out vec3 vVP,vR,vN; out vec2 vU; out float vY; void main(){ vec3 w=position; vU=aU; vY=w.y; vN=normal; ${PROJ} vR=rel; }`;
const VOLC_F = /* glsl */ `${TONE} in vec3 vVP,vR,vN; in vec2 vU; in float vY; void main(){ vec3 d=normalize(vR),n=normalize(vN); n*=n.y<0.?-1.:1.; float y=vY/${VOLCANO.h}.; vec2 c=vec2(cos(vU.x),sin(vU.x)); // noise around the cone without a seam
  float st=vnoise(c*8.+20.)*.5+vnoise(c*21.+40.)*.33+vnoise(c*47.+vU.y*6.+60.)*.17; float line=.60+(st-.5)*.62; float px=fwidth(y); float snow=smoothstep(line-.012-px,line+.012+px,y);
  float l=smoothstep(-.15,.35,dot(normalize(n*vec3(1.,.35,1.)),uSunDir)-.10+(st-.5)*.5); float ft=smoothstep(.03,.42,y); vec3 b=ridge(d,.20,l*.9-.25,ft); vec3 w=mix(mix(uShadeCol*1.15,uSunCol,.30),uSunCol*.99,l); w=mix(w,hazeColor(d),.12+.12*uNight); w=mix(w,uShadeCol*1.7,uNight*.6); oC=vec4(mix(b,w,snow),1.); oN=vec4(.5,.5,1.,0.); }`;
function buildIslands() {
  // [x km, z km, radius m, height m, sharpness]
  const L = [
      [-31, 71, 5200, 640, 2.2],
      [-22.5, 78, 2300, 190, 1.5],
      [6, 97, 6000, 1080, 2.8],
      [21, 62, 2900, 270, 1.6],
      [25.5, 66, 1500, 120, 1.4],
      [43, 90, 4600, 520, 1.9],
      [-7, 58, 1100, 96, 1.4],
    ],
    P = [],
    A = [],
    I = [];
  L.forEach(([x, z, R, H, k], i) => {
    const N = new Noise(hashN(SEED, 80 + i)),
      m = mound(x * 1000, z * 1000, R, 40, 12, (a, r) => {
        const c = Math.cos(a),
          s = Math.sin(a),
          e = r * (1 + 0.28 * N.fbm(c * 1.1, s * 1.1, 2));
        return (
          H * Math.pow(Math.max(0, 1 - e), k) * (1 + 0.45 * N.fbm(c * r * 3 + i, s * r * 3, 3)) +
          14 * smooth(1, 0.8, e) -
          9
        );
      }),
      o = P.length / 3;
    for (let q = 0; q < m.P.length; q += 3) {
      P.push(m.P[q], m.P[q + 1], m.P[q + 2]);
      A.push(clamp((Math.hypot(x, z) - 50) / 75, 0.05, 0.8), Math.max(H, 260), (m.P[q] + m.P[q + 2]) / 2600, 1);
    }
    for (const q of m.I) I.push(o + q);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(A, 4));
  g.setIndex(I);
  return g;
}
const SEA_F = /* glsl */ `in vec3 vVP,vWP,vN; in vec4 vE; in vec2 vF; void main(){ vec3 V=normalize(vWP-uCamPos); float f=pow(1.-max(0.,-V.y),4.); vec3 a=mix(vec3(.07,.36,.73)*mix(vec3(1.),uShadeCol*.7,uNight),skyColor(vec3(V.x,abs(V.y),V.z)),f*.7+.1); oC=vec4(aerial(a,vVP,V),1.); oN=vec4((mat3(viewMatrix)*vec3(0.,1.,0.))*.5+.5,0.); }`;

/** Share of a zone within about 60 m, from minimap.png, which shows the zone raster in the colours of ZONE_LIST. */
async function zoneMap(app) {
  const im = await createImageBitmap(await (await app.file('minimap.png')).blob(), {
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
    }),
    n = im.width,
    m = im.height,
    cx = new OffscreenCanvas(n, m).getContext('2d', { willReadFrequently: true });
  cx.drawImage(im, 0, 0);
  const d = cx.getImageData(0, 0, n, m).data,
    key = Object.fromEntries(ZONE_LIST.map((z) => [z.key, z.color]));
  const is = (c, x, z) => {
    const i = clamp(Math.floor(((x + HALF) / (2 * HALF)) * n), 0, n - 1),
      j = clamp(Math.floor(((z + HALF) / (2 * HALF)) * m), 0, m - 1),
      k = (j * n + i) * 4;
    return Math.abs(d[k] - (c >> 16)) + Math.abs(d[k + 1] - ((c >> 8) & 255)) + Math.abs(d[k + 2] - (c & 255)) < 10
      ? 1
      : 0;
  };
  return {
    at(x, z) {
      const i = clamp(Math.floor(((x + HALF) / (2 * HALF)) * n), 0, n - 1),
        j = clamp(Math.floor(((z + HALF) / (2 * HALF)) * m), 0, m - 1),
        k = (j * n + i) * 4;
      return (
        ZONE_LIST.find(
          (q) =>
            Math.abs(d[k] - (q.color >> 16)) +
              Math.abs(d[k + 1] - ((q.color >> 8) & 255)) +
              Math.abs(d[k + 2] - (q.color & 255)) <
            10,
        )?.key || 'NONE'
      );
    },
    share(name, x, z) {
      const c = key[name],
        r = 60;
      return (is(c, x, z) * 2 + is(c, x - r, z) + is(c, x + r, z) + is(c, x, z - r) + is(c, x, z + r)) / 6;
    },
  };
}
export async function create(app) {
  const t0 = performance.now();
  const get = (n) => app.json(n).catch(() => null),
    [rv, mj, rl, ds] = await Promise.all([
      get('rivers.json'),
      get('majors.json'),
      get('rail.json'),
      get('districts.json'),
    ]);
  const H = app.coarse?.at && app.coarse.normal ? app.coarse : new HeightField(new Float32Array(4), 2, 2 * HALF),
    group = new THREE.Group();
  group.name = 'backdrop';
  const add = (g, m, name, cull = true) => {
    const o = new THREE.Mesh(g, m);
    o.name = 'backdrop:' + name;
    o.frustumCulled = cull;
    o.matrixAutoUpdate = false;
    group.add(o);
    return o;
  };
  const land = makeLand(H, Array.isArray(rv?.rivers) ? rv.rivers : []);
  // what lies at the border inside the map, read from the zone colours of minimap.png: woods and farmland go on outside, then the land takes over
  const zones = await zoneMap(app).catch((e) => {
    console.warn('[backdrop] minimap.png:', e.message);
    return null;
  });
  const share = (key, x, z) => {
      if (!zones) return 0;
      const s = (HALF - 60) / Math.max(Math.abs(x), Math.abs(z));
      return zones.share(key, x * s, z * s);
    },
    off = (x, z) => Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - HALF);
  // how built-up the land is: the districts at the border go on for some kilometres, then come villages and small towns
  const DENS = {
      SUBURB: 1,
      RES_LOW: 1,
      RES_MID: 1,
      DANCHI: 1,
      OLDTOWN: 1,
      POOR: 1,
      COMMERCIAL: 1,
      MIXED: 1,
      CIVIC: 0.9,
      INDUSTRIAL: 0.95,
      PORT: 0.9,
      HILLSIDE: 0.55,
      PARK: 0.4,
      FARM: 0.1,
    },
    NP = 1920,
    U = new Float64Array(NP + 1),
    W = new Float64Array(NP + 1);
  for (let i = 0; i < NP; i++) {
    const b = borderPoint(((i + 0.5) / NP) * 4);
    let u = 0,
      w = 0;
    for (const e of [80, 260, 480]) {
      const s = 1 - e / HALF,
        k = zones ? zones.at(b[0] * s, b[1] * s) : 'NONE';
      u += (DENS[k] || 0) / 3;
      w += (k === 'INDUSTRIAL' || k === 'PORT') / 3;
    }
    U[i + 1] = U[i] + u;
    W[i + 1] = W[i] + w;
  }
  const mean = (A, t, w) => {
    const f = (v) => {
      const k = Math.floor(v / NP),
        q = v - k * NP,
        i = Math.min(NP - 1, Math.floor(q));
      return k * A[NP] + A[i] + (A[i + 1] - A[i]) * (q - i);
    };
    return (f(t + w) - f(t - w)) / (2 * w);
  };
  const wet = [];
  for (const r of rv?.rivers || [])
    for (const p of r.pts || [])
      if (Math.max(Math.abs(p.x), Math.abs(p.z)) > HALF - 400) wet.push([p.x, p.z, (p.w || 40) / 2 + 110]);
  const woodAt = (x, z) => {
    const d = off(x, z),
      e = 0.3 * d,
      w = share(
        'FOREST',
        x + 60 * N1.s2(x / 260, z / 260) + e * N2.s2(x / 1700, z / 1700),
        z + 60 * N1.s2(x / 260 + 9, z / 260) + e * N2.s2(x / 1700 + 5, z / 1700),
      );
    return (
      smooth(
        0.3,
        0.7,
        lerp(
          w,
          0.25 +
            0.5 * w +
            0.9 * lerp(N2.fbm(x / 1300, z / 1300, 3), 1.1 * N2.fbm(x / 6500, z / 6500, 2), smooth(900, 3200, d)),
          smooth(200, 3600, d),
        ),
      ) * Math.exp(-d / 40000)
    );
  };
  const farmAt = (x, z) => lerp(share('FARM', x, z), 1, smooth(500, 2600, off(x, z)));
  const { parts, height } = buildLand(land, H, woodAt, farmAt);
  /** [town, industry, wood] of a texel of the town map */
  const landUse = (x, z) => {
    const h = height(x, z);
    if (h < 1) return [0, 0, 0];
    const d = off(x, z),
      g = 90,
      slope = Math.hypot(height(x + g, z) - height(x - g, z), height(x, z + g) - height(x, z - g)) / (2 * g),
      wood = Math.max(
        woodAt(x, z),
        smooth(0.13, 0.24, slope + h * 0.00016 + 0.03 * N1.s2(x / 900, z / 900)) * smooth(200, 1500, d),
      );
    if (h < 2.2 || h > 280 || wood > 0.55) return [0, 0, wood];
    for (const [a, b, r] of wet) if (Math.abs(a - x) < r && Math.abs(b - z) < r) return [0, 0, wood];
    const t = (sideOf(x, z) / 4) * NP,
      w = 1.2 + (d * 0.5) / 100,
      e = Math.max(0, d - 700),
      n = 0.5 + 0.62 * lerp(N1.fbm(x / 1900 + 7, z / 1900, 3), N1.fbm(x / 4200, z / 4200, 3), smooth(3000, 9000, d)),
      dens = Math.max(mean(U, t, w) * 1.25 * Math.exp(-e / 5200), 0.3 - 0.05 * smooth(6000, 20000, d));
    return [
      smooth(-0.07, 0.07, dens - n) * smooth(0.12, 0.06, slope) * smooth(280, 170, h),
      clamp(mean(W, t, w) * 1.1, 0, 1) * Math.exp(-d / 4000),
      wood,
    ];
  };
  const near = (Array.isArray(ds) ? ds : []).filter(
      (d) => d.r > 0 && Math.max(Math.abs(d.x), Math.abs(d.z)) + d.r > HALF - 5000,
    ),
    angleAt = (x, z) => {
      let b = null,
        bd = 9000;
      for (const d of near) {
        const e = Math.hypot(d.x - x, d.z - z) - d.r;
        if (e < bd) {
          bd = e;
          b = d;
        }
      }
      return b ? ((b.ang || 0) * Math.PI) / 180 : N1.s2(x / 7000, z / 7000) * 0.7;
    };
  const grid = makeGrid(angleAt, landUse),
    landMat = mat(LAND_V, LAND_F, {}, { uHasGround: { value: 0 }, ...grid.uniforms });
  parts.forEach((g, i) => g.index.count && add(g, landMat, 'land' + i));
  const ways = new Ways(),
    town = makeTown(app, grid, height, ways),
    wood = await makeWood(
      app,
      height,
      (x, z) => (grid.T[grid.texel(x, z) + 2] / 255) * 0.5 + 0.5 * woodAt(x, z),
      ways,
    ).catch((e) => {
      console.warn('[backdrop] canopy:', e.message);
      return null;
    });
  group.add(town.root);
  if (wood) group.add(wood.root);
  // ways. No house and no tree stands on them
  const wayMat = mat(WAY_V, WAY_F),
    ends = [],
    known = (p) => {
      if (ends.some((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 5)) return true;
      ends.push(p);
      return false;
    },
    addWays = (kit) => {
      const g = kit.geometry();
      if (g) add(g, wayMat, 'ways').layers.enable(1);
    };
  const nb = { id: 0, d: 0 },
    crossing = (x, z) => grid.near(x, z, nb).d < 23; // a road ends on one of the roads around the cells
  {
    const kit = wayKit(height),
      both = (p, w, s0, s1, o) => {
        for (const [a, b, st] of [
          [p[0], p[1], s0],
          [p[p.length - 1], p[p.length - 2], s1],
        ]) {
          const path = kit.run(a, b, w, st, o);
          if (path) {
            known(a);
            ways.add(path, w / 2);
          }
        }
      };
    for (const e of Array.isArray(mj) ? mj : [])
      if (e.p?.length > 1) both(e.p, (e.w || 9) + 1, e.st, e.st, e.st === 'G' ? { grade: 0.08 } : { steps: 400 });
    // main roads end a little before the border
    const main = new Ways(),
      ends2 = new Map(),
      key = (p) => Math.round(p[0]) + ',' + Math.round(p[2]),
      mains = (Array.isArray(mj) ? mj : []).filter((e) => e.cls >= 2 && e.p?.length > 1 && e.st !== 'T');
    for (const e of mains)
      for (const p of [e.p[0], e.p[e.p.length - 1]]) ends2.set(key(p), (ends2.get(key(p)) || 0) + 1);
    for (const e of mains)
      for (const [a, b] of [
        [e.p[0], e.p[1]],
        [e.p[e.p.length - 1], e.p[e.p.length - 2]],
      ])
        if (ends2.get(key(a)) === 1 && Math.max(Math.abs(a[0]), Math.abs(a[2])) > HALF - 220) {
          const path = kit.run(a, b, (e.w || 12) + 1, 'G', {
            grade: 0.08,
            inner: 220,
            steps: 190,
            low: 1.1,
            stop: (x, z) => (off(x, z) > 4500 && crossing(x, z)) || main.hit(x, z, 3),
          });
          if (path) {
            known(a);
            for (const w of [ways, main]) w.add(path, (e.w || 12) / 2 + 1);
          }
        }
    for (const l of Array.isArray(rl?.lines) ? rl.lines : [])
      if (l.pts?.length > 1 && !l.closed) {
        const st = Array.isArray(l.st) || typeof l.st === 'string' ? l.st : '';
        both(l.pts, (l.tracks || 2) * 4 + 3, st[0], st[st.length - 1], { rail: true, steps: 400 });
      }
    addWays(kit);
  }
  // smaller streets are known only once their tile is streamed: they are continued then, one tile per frame
  const queue = [],
    seenTiles = new Set();
  app.tiles?.onCell((ev, c) => {
    if (
      ev !== 'show' ||
      !c.data?.net ||
      (c.tx > 0 && c.tz > 0 && c.tx < TILES - 1 && c.tz < TILES - 1) ||
      seenTiles.has(c.tz * TILES + c.tx)
    )
      return;
    seenTiles.add(c.tz * TILES + c.tx);
    queue.push(c.data.net);
  });
  const streets = (net) => {
    const kit = wayKit(height),
      lane = new Ways(),
      arms = new Map((net.nodes || []).map((n) => [n.id, n.arms?.length || 0]));
    for (const e of net.edges || []) {
      const p = e.p;
      if (!p || p.length < 2 || e.st === 'T') continue;
      for (const [a, b, id] of [
        [p[0], p[1], e.a],
        [p[p.length - 1], p[p.length - 2], e.b],
      ]) {
        if (Math.max(Math.abs(a[0]), Math.abs(a[2])) < HALF - 70 || (arms.get(id) || 0) > 1 || known(a)) continue;
        const c = Math.max(Math.abs(a[0]), Math.abs(a[2])),
          out = Math.abs(a[0]) > Math.abs(a[2]) ? (a[0] - b[0]) * Math.sign(a[0]) : (a[2] - b[2]) * Math.sign(a[2]);
        if (c < HALF && out <= 0) continue;
        lane.add(
          kit.run(a, b, e.w || 6, e.st, {
            steps: 40,
            grade: 0.1,
            inner: 70,
            stop: (x, z) => crossing(x, z) || ways.hit(x, z, 2) || lane.hit(x, z, 2),
          }),
          (e.w || 6) / 2,
        );
      }
    }
    addWays(kit);
    if (lane.m.size) {
      ways.merge(lane);
      town.clear(lane);
    }
  };
  const silh = mat(RANGE_V, RANGE_F, { side: THREE.DoubleSide });
  add(buildRanges(), silh, 'ranges', false);
  add(buildVolcano(), mat(VOLC_V, VOLC_F, { side: THREE.DoubleSide }), 'volcano', false);
  add(buildIslands(), mat(RANGE_V, RANGE_F), 'islands', false);
  {
    const s = HALF,
      o = 150000,
      P = [],
      I = [];
    for (const r of [s, 60000, o])
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ])
        P.push(a * r, -2.5, b * r);
    for (let r = 0; r < 2; r++)
      for (let i = 0; i < 4; i++) {
        const a = r * 4 + i,
          b = r * 4 + ((i + 1) % 4);
        I.push(a, b, b + 4, a, b + 4, a + 4);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        P.map((_, i) => +(i % 3 === 1)),
        3,
      ),
    );
    g.setAttribute('aE', new THREE.Float32BufferAttribute(new Float32Array((P.length / 3) * 4), 4));
    g.setAttribute('aF', new THREE.Float32BufferAttribute(new Float32Array((P.length / 3) * 2), 2));
    g.setIndex(I);
    add(g, mat(LAND_V, SEA_F, { side: THREE.DoubleSide }), 'sea', false);
  }
  app.scene.add(group);
  town.stats.start = Math.round(performance.now() - t0);
  return {
    group,
    height,
    town,
    wood,
    pending: () => queue.length + town.pending() + (wood ? wood.pending() : 0),
    update(dt) {
      if (queue.length) streets(queue.shift());
      landMat.uniforms.uHasGround.value = G.uGround.value ? 1 : 0;
      const ms = app.settling || !dt ? 24 : 1.6;
      town.update(ms);
      wood?.update(ms);
    },
  };
}
