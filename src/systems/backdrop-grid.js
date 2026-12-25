// Street pattern of the settlements outside the map, computed in the same way by the ground shader and by the code that puts houses on it.
// The land is divided into cells of about 1.1 km (Voronoi of a jittered grid): their borders are roads. Each cell has its own angle, is bent a little and
// consists of squares of 200 to 240 m with four rows of blocks, two blocks in a row, running one way or the other. A block is built when its hash stays below the town share at its
// centre. All parameters are read from two textures, blocks use integer hashes, so both sides always agree.
import * as THREE from 'three';
export const CELL = 1100,
  NC = 88,
  TR = 200,
  NT = 480,
  SPAN = 48000; // cells, texels of the town map (it covers +-SPAN)
const f32 = Math.fround;
/** Integer hash, the same as fh() of the shader. */
export const fh = (x, y, s) => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
export const f01 = (x, y, s) => fh(x, y, s) / 4294967296;
export const STREET = 3,
  LANE = 6; // half widths
export const HOUSES = 0,
  PARK = 1,
  FLATS = 2,
  SHEDS = 3,
  OPEN = -1;

/** angleAt(x, z) -> radians, townAt(x, z) -> [town 0..1, industry 0..1, wood 0..1] */
export function makeGrid(angleAt, townAt) {
  const S = new Float32Array(NC * NC * 3 * 4);
  for (let j = 0; j < NC; j++)
    for (let i = 0; i < NC; i++) {
      const r = (n) => f01(i, j, 300 + n),
        x = (i - NC / 2 + 0.5 + (r(0) - 0.5) * 0.62) * CELL,
        z = (j - NC / 2 + 0.5 + (r(1) - 0.5) * 0.62) * CELL,
        a = angleAt(x, z) + (r(2) - 0.5) * 0.24,
        o = (j * NC + i) * 4,
        k = NC * NC * 4;
      S.set([x, z, Math.cos(a), Math.sin(a)], o);
      S.set([196 + 42 * r(3), 0, r(5) < 0.35 ? 0 : 8 + 24 * r(6), 130 + 90 * r(7)], o + k);
      S.set([r(8) * 6.283, 12.2 + 2.6 * r(9), a, 0], o + 2 * k);
    }
  const T = new Uint8Array(NT * NT * 4);
  for (let j = 0; j < NT; j++)
    for (let i = 0; i < NT; i++) {
      const x = (i + 0.5) * TR - SPAN,
        z = (j + 0.5) * TR - SPAN;
      if (Math.max(Math.abs(x), Math.abs(z)) < 23400) continue;
      const t = townAt(x, z),
        o = (j * NT + i) * 4;
      T[o] = Math.round(t[0] * 255);
      T[o + 1] = Math.round(t[1] * 255);
      T[o + 2] = Math.round(t[2] * 255);
      T[o + 3] = 255;
    }
  const seed = new THREE.DataTexture(S, NC, NC * 3, THREE.RGBAFormat, THREE.FloatType),
    town = new THREE.DataTexture(T, NT, NT, THREE.RGBAFormat, THREE.UnsignedByteType);
  town.minFilter = town.magFilter = THREE.LinearFilter;
  seed.needsUpdate = town.needsUpdate = true;
  /** Texel of the town map: [town, industry, wood] as 0..255 at out[0..2] */
  const texel = (x, z) =>
    (Math.min(NT - 1, Math.max(0, Math.floor((z + SPAN) / TR))) * NT +
      Math.min(NT - 1, Math.max(0, Math.floor((x + SPAN) / TR)))) *
    4;
  /** Nearest cell and the distance to its border. */
  const near = (x, z, out) => {
    const bi = Math.floor(x / CELL) + NC / 2,
      bj = Math.floor(z / CELL) + NC / 2;
    let b = -1,
      bd = 1e18;
    for (let j = bj - 1; j <= bj + 1; j++)
      for (let i = bi - 1; i <= bi + 1; i++) {
        if (i < 0 || j < 0 || i >= NC || j >= NC) continue;
        const o = (j * NC + i) * 4,
          d = (x - S[o]) ** 2 + (z - S[o + 1]) ** 2;
        if (d < bd) {
          bd = d;
          b = j * NC + i;
        }
      }
    let e = 1e9;
    for (let j = bj - 1; j <= bj + 1; j++)
      for (let i = bi - 1; i <= bi + 1; i++) {
        if (i < 0 || j < 0 || i >= NC || j >= NC || j * NC + i === b) continue;
        const o = (j * NC + i) * 4,
          p = b * 4,
          ax = S[o] - S[p],
          az = S[o + 1] - S[p + 1],
          l = Math.hypot(ax, az);
        e = Math.min(e, l / 2 - ((x - S[p]) * ax + (z - S[p + 1]) * az) / l);
      }
    out.id = b;
    out.d = e;
    return out;
  };
  /** Parameters of a cell and the way from its street coordinates to the world. */
  const cell = (id) => {
    const o = id * 4,
      k = NC * NC * 4,
      [x, z, c, s] = S.subarray(o, o + 4),
      [Q, , A, L] = S.subarray(o + k, o + k + 4),
      [ph, lot, ang] = S.subarray(o + 2 * k, o + 2 * k + 3);
    return {
      id,
      x,
      z,
      Q,
      lot,
      swap: (ti, tj) => f01(ti, tj, id + 311) < 0.5,
      split: (ti, tj, iv) => f32(Q * (0.36 + 0.28 * f01(ti * 4 + iv, tj, id + 911))),
      /** From the coordinates in a square (a along the rows) to [x, z, direction of the rows] */
      to(ti, tj, sw, a, b, q) {
        const u = ti * Q + (sw ? b : a),
          v = tj * Q + (sw ? a : b),
          w = v - A * Math.sin(u / L + ph);
        q[0] = x + u * c - w * s;
        q[1] = z + u * s + w * c;
        q[2] = sw ? ang + Math.PI / 2 : ang + Math.atan((-A / L) * Math.cos(u / L + ph));
        return q;
      },
    };
  };
  const kind = (ti, tj, iu, iv, id, x, z) => {
    const X = ti * 2 + iu,
      Y = tj * 4 + iv;
    const o = texel(x, z);
    if (!(f01(X, Y, id) < (T[o] / 255) * 0.98)) return OPEN;
    const g = T[o + 1] / 255;
    let r = f01(X, Y, id + 7777);
    if (r < g) return SHEDS;
    const e = f01(ti, tj, id + 2222);
    if (e < 0.035) return PARK;
    if (e < 0.056) return FLATS;
    if (e < 0.076) return SHEDS;
    r = (r - g) / Math.max(1e-6, 1 - g);
    return r < 0.045 ? PARK : r < 0.085 ? FLATS : r < 0.115 ? SHEDS : HOUSES;
  };
  return { S, T, texel, near, cell, kind, uniforms: { uCells: { value: seed }, uSettle: { value: town } } };
}
/** Needs fh() of the field pattern before it. */
export const GRID_GLSL = /* glsl */ `
uniform highp sampler2D uCells; uniform sampler2D uSettle;
float f01(int x,int y,int s){ return float(fh(x,y,uint(s)))/4294967296.; }
vec4 townMap(vec2 p){ return texture(uSettle,(p+${SPAN}.)/${2 * SPAN}.); }
/** Paints streets and lots over the colour a. px: metres per pixel, dist: distance of the camera, open: 0 where nothing is built (steep, wood). */
vec3 settle(vec2 p,float px,float dist,vec3 a,float open,vec4 T0){
  if(max(abs(p.x),abs(p.y))>${SPAN - 1200}.||px>220.) return a;
  ivec2 b0=ivec2(floor(p/${CELL}.))+${NC / 2},bi=b0; vec4 s=vec4(0.); float bd=1e18,e=1e9; vec2 Q[9]; int n=0,m=0;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 c=b0+ivec2(i,j); vec4 t=texelFetch(uCells,c,0); vec2 q=p-t.xy; float d=dot(q,q); Q[n]=t.xy; if(d<bd){ bd=d; s=t; bi=c; m=n; } n++; }
  for(int i=0;i<9;i++){ if(i==m) continue; vec2 q=Q[i]-s.xy; float l=length(q); e=min(e,l*.5-dot(p-s.xy,q)/l); }
  vec4 B=texelFetch(uCells,bi+ivec2(0,${NC}),0),C=texelFetch(uCells,bi+ivec2(0,${2 * NC}),0); int id=bi.y*${NC}+bi.x; vec2 q=p-s.xy;
  float u=dot(q,s.zw),v=dot(q,vec2(-s.w,s.z))+B.z*sin(u/B.w+C.x); float S=B.x; int ti=int(floor(u/S)),tj=int(floor(v/S)); vec2 L=vec2(u,v)-vec2(float(ti),float(tj))*S; bool sw=f01(ti,tj,id+311)<.5; if(sw) L=L.yx;
  int iv=min(3,int(L.y/(S*.25))); float sp=S*(.36+.28*f01(ti*4+iv,tj,id+911)); int iu=L.x>sp?1:0; float x0=iu==1?sp:0.,pu=L.x-x0,pv=L.y-float(iv)*S*.25; B.xy=vec2(iu==1?S-sp:sp,S*.25);
  vec2 M=vec2(x0+B.x*.5,(float(iv)+.5)*B.y); if(sw) M=M.yx; float uc=float(ti)*S+M.x,vc=float(tj)*S+M.y-B.z*sin(uc/B.w+C.x); int bX=ti*2+iu,bY=tj*4+iv; vec2 w=s.xy+uc*s.zw+vc*vec2(-s.w,s.z); vec4 T=texelFetch(uSettle,clamp(ivec2(floor((w+${SPAN}.)/${TR}.)),ivec2(0),ivec2(${NT - 1})),0);
  float far=smoothstep(14.,34.,px),on=mix(step(f01(bX,bY,id),T.r*.98),T0.r,far)*open,ind=mix(T.g,T0.g,far); if(T.r<=0.&&far<.01) on=0.;
  const vec3 road=vec3(.285,.315,.375),walk=vec3(.56,.56,.54),green=vec3(.36,.56,.22),sand=vec3(.60,.57,.49),pave=vec3(.50,.52,.54),roofs=vec3(.40,.42,.47);
  vec3 mean=mix(mix(green,sand,.42),pave,.12+.6*ind); mean=mix(mean,road,.10); // a district from far away
  if(on>0.){
    float r=f01(bX,bY,id+7777),te=f01(ti,tj,id+2222); int kind=r<T.g?3:te<.035?1:te<.056?2:te<.076?3:0; if(kind==0){ r=(r-T.g)/max(1e-6,1.-T.g); kind=r<.045?1:r<.085?2:r<.115?3:0; }
    float ln=max(1.,floor((B.x-9.)/C.y)),row=step(B.y*.5,pv),h=f01(int(floor((pu-4.5)/((B.x-9.)/ln)))+bX*32,bY*2+int(row),id+55); vec3 lot=kind==1?green*vec3(.92,1.05,.9):kind==3?pave*mix(.95,1.12,h):kind==2?mix(green,pave,step(.62,fract(pv/B.y*2.))):h<.62?green*(.85+.3*fract(h*37.)):h<.84?sand:pave; lot=mix(lot,mean,smoothstep(3.5,9.,px));
    float d=min(min(pu,B.x-pu),min(pv,B.y-pv)),k=smoothstep(9.,3.5,px); lot=mix(lot,walk,(1.-smoothstep(4.4-px*.5,4.4+px*.5,d))*smoothstep(3.,1.,px)); lot=mix(lot,road,(1.-smoothstep(${STREET}.-px*.5-.05,${STREET}.+px*.5+.05,d))*k);
    vec3 c=mix(lot,mean,far); c=mix(c,roofs,.55*smoothstep(8000.,15000.,dist)); a=mix(a,c,on);
  }
  float hw=max(${LANE}.,px*.55),lane=(1.-smoothstep(hw-px*.5-.05,hw+px*.5+.05,e))*(${LANE}./hw)*smoothstep(60.,18.,px)*smoothstep(.2,.7,open); // the roads around the cells also link the villages
  a=mix(a,mix(walk,road,step(e,max(${LANE - 1.8},px*.55))),lane); return a;
}`;
