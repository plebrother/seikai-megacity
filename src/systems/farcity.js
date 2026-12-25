// Every building of the city as one to three boxes (data/far.skt, core/farpack.js), minus the streamed tiles.
//  - A box is three faces, turned towards the camera in the vertex shader: 6 triangles, none of them ever seen from behind.
//  - Boxes of a 2 km chunk are sorted by importance. A chunk draws as many as are larger than a fraction of a pixel; the last ones grow out of
//    the ground while the camera comes nearer, and small houses that stay get wider by what is left out, so the density of a district is kept.
//  - Tiles take over through tiles.farTex: 0 = drawn here, 255 = streamed, between = both share the pixels for a moment (see tiles.js).
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { ROOF_PAL } from '../../core/farpack.js';
const VERT = /* glsl */ `
in vec4 aP,aS,aC; in vec2 aT; uniform sampler2D uFarTex,uChunk,uPal; uniform vec3 uCamPos;
out vec3 vVP,vWP,vN; out vec2 vU,vR; flat out vec3 vC; flat out vec2 vL; flat out float vF,vS,vK;
void main(){
  gl_Position=vec4(2.,2.,2.,1.); ivec2 ch=ivec2(round((modelMatrix[3].xz+24000.)/2000.)); float f=texelFetch(uFarTex,ch*4+ivec2(round(aT*255.)),0).r*255.; if(f>254.5) return;
  vK=f<.5?1.:f<127.5?f/16.-1.:(f-128.)/16.; vec4 k=texelFetch(uChunk,ch,0); vec3 P=round(aP.xyz*65535.); float id=fract(P.x*.0137+P.y*.0071);
  float H=aP.w*655.35,a=aS.z*255./256.*6.2831853,c=cos(a),s=sin(a); vec2 wd=aS.xy*aS.xy*400.; wd*=mix(k.z,1.,smoothstep(9.,20.,H)); H+=(id-.5)*min(.6,H*.03); H*=clamp((k.x-float(gl_InstanceID))/k.y,0.,1.);
  vec3 o=vec3(modelMatrix[3].x+P.x/65535.*2000.,P.z*.05-100.,modelMatrix[3].z+P.y/65535.*2000.),e=uCamPos-o; vec2 l=vec2(e.x*c-e.z*s,e.x*s+e.z*c),g=vec2(l.x<0.?-1.:1.,l.y<0.?-1.:1.);
  if(normal.y>.5?e.y<=H:normal.x>.5?abs(l.x)<=wd.x*.5:abs(l.y)<=wd.y*.5) return; // looks away from the camera
  vec3 q=vec3(position.x*g.x*wd.x,position.y*H,position.z*g.y*wd.y),n=vec3(normal.x*g.x,normal.y,normal.z*g.y); vN=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c); vWP=o+vec3(q.x*c+q.z*s,q.y,-q.x*s+q.z*c);
  bool roof=normal.y>.5; float w=normal.x>.5?wd.y:wd.x,t=normal.x>.5?q.z:q.x; vR=roof?q.xz+wd*.5:vec2(t+w*.5,q.y); vL=roof?wd:vec2(w,H);
  vF=roof?-1.:mod(round(aS.w*255.),8.); vS=id; vec2 bay=vF>4.5&&vF<5.5?vec2(6.,7.):vF>2.5&&vF<3.5?vec2(2.6,3.9):vec2(3.3,3.2); vU=vec2(vR.x/w*max(1.,round(w/bay.x)),q.y/bay.y);
  vC=roof?texelFetch(uPal,ivec2(int(round(aC.a*255.)),0),0).rgb:aC.rgb; vec4 v=vec4(mat3(viewMatrix)*(vWP-uCamPos),1.); vVP=v.xyz;
  // walls of two boxes often share a plane (parts of one house, houses in a row): every box stands up to 0.012 % nearer than it is, so one of them always wins
  v.xyz*=1.-1.2e-4*fract(P.x*.618+P.y*.414+aS.x*97.4+aS.y*68.9+aP.w*111.4); gl_Position=projectionMatrix*v;
}`;
const FRAG = /* glsl */ `precision highp float; precision highp int; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; ${UNIFORMS}${FUNCS}
in vec3 vVP,vWP,vN; in vec2 vU,vR; flat in vec3 vC; flat in vec2 vL; flat in float vF,vS,vK;
float cover(float x,float a,float b,float w){ return mix(band(x,a,b,w),b-a,smoothstep(.35,.9,w)); } // a pattern turns into its average before it gets finer than the pixels
void main(){
  if(vK<.999){ float b=bayer(gl_FragCoord.xy); if(vK>=0.?b>vK:b<=1.+vK) discard; }
  vec3 n=normalize(vN),a=toLin(vC),V=normalize(vWP-uCamPos),e=vec3(0.); int F=int(vF+.5); vec2 px=max(fwidth(vR),1e-4);
  if(vF>.5){
    vec2 fw=max(fwidth(vU),1e-5); vec4 r=F==1?vec4(.24,.76,.28,.80):F==2?vec4(0.,1.,.32,.80):F==3?vec4(.05,.95,.10,.94):F==4?vec4(.10,.90,.34,.92):F==5?vec4(.12,.88,.58,.80):F==6?vec4(.28,.72,.34,.74):vec4(.30,.78,.06,.96);
    float x=F==2?1.:cover(vU.x,r.x,r.y,fw.x),y=cover(vU.y,r.z,r.w,fw.y),avg=smoothstep(.35,.9,max(fw.x,fw.y)),w=x*y*mix(step(vU.y,floor(vL.y*vU.y/max(vR.y,.01)+.02)),1.,avg); // no cut windows under the roof
    vec3 glass=F==3||F==7?mix(vec3(.17,.40,.62),vec3(.42,.68,.86),clamp(vR.y/max(vL.y,1.),0.,1.)):F==4?vec3(.30,.42,.54):vec3(.24,.42,.60); if(F==4) a*=mix(1.,1.10,1.-y);
    a=mix(a,glass,w*(F==3?.88:.74)); vec2 c=floor(vU); float h=h21(c+vS*91.),share=uWindowLit*(F==5?.4:1.),mood=h21(vec2(vS*977.,vS*331.)),on=mix(step(1.-share,h),share*(mix(.12,2.6,mood*mood*mood*mood)*(F==3?1.4:1.)),avg); vec3 warm=mix(vec3(1.,.72,.38),vec3(.80,.92,1.),F==3||F==2||F==7?step(.45,mix(fract(h*7.3+vS),fract(vS*613.),avg)):.12); e=warm*w*on*uNight*mix(.85,1.1,avg); a*=mix(1.,.78,uNight*avg);
  } else if(vF<0.) a*=1.+.10*(1.-smoothstep(.0,1.,min(min(vR.x,vL.x-vR.x)/max(px.x,.5),min(vR.y,vL.y-vR.y)/max(px.y,.5)))); // pale rim of the parapet
  skSeed=vS; vec3 vn=mat3(viewMatrix)*n,c=toonLight(a,n,vn,vVP); if(vF>-.5) c*=mix(vec3(1.),mix(vec3(.74,.83,.98),vec3(1.06),smoothstep(-.05,.25,dot(n,uSunDir))),smoothstep(24.,70.,vL.y)*smoothstep(4500.,7500.,length(vVP))*(1.-uNight)); // the two sides of a tower stay apart where they are a few pixels wide
  vec2 d=min(vR,vL-vR)/px,sz=vL/px; c*=1.-.30*(1.-smoothstep(.3,1.3,min(d.x,vF<0.?d.y:(vL.y-vR.y)/px.y)))*smoothstep(4.,12.,min(sz.x,sz.y)); // a breath of ink
  oC=vec4(aerial(c+e,vVP,V),1.); oN=vec4(vn*.5+.5,.2+.7*vS);
}`;
const imp = (A, i) => (A.p[i * 4 + 3] * 0.01 * A.s[i * 4] * A.s[i * 4 + 1] * 400) / 65025; // height * sqrt(w * d), the order of the file

/** Averages of the buildings per 100 m cell: G.uTown = wall area, mean height, share of the ground under roofs; G.uRoofs = mean colour of the roofs. */
const CELLS = 480,
  SIDE = Array.from({ length: 256 }, (_, v) => (v / 255) ** 2 * 400);
function town(S, ch, A, j, pal) {
  const x = Math.min(CELLS - 1, Math.floor(ch.cx * 20 + A.p[j] / 3276.75)),
    z = Math.min(CELLS - 1, Math.floor(ch.cz * 20 + A.p[j + 1] / 3276.75)),
    w = SIDE[A.s[j]],
    d = SIDE[A.s[j + 1]],
    h = A.p[j + 3] * 0.01,
    f = 0.64 * (w + d) * h,
    a = w * d,
    o = (z * CELLS + x) * 6,
    c = A.c[j + 3] * 4;
  S[o] += f;
  S[o + 1] += f * h;
  S[o + 2] += a;
  S[o + 3] += a * pal[c] ** 2;
  S[o + 4] += a * pal[c + 1] ** 2;
  S[o + 5] += a * pal[c + 2] ** 2;
}
function publish(S) {
  const n = CELLS * CELLS,
    T = new Uint8Array(n * 4),
    R = new Uint8Array(n * 4),
    b = (v) => Math.max(0, Math.min(255, Math.round(v))),
    tex = (a) => {
      const t = new THREE.DataTexture(a, CELLS, CELLS);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    };
  for (let i = 0; i < n; i++) {
    const o = i * 6,
      k = i * 4,
      a = S[o + 2];
    T[k] = b((S[o] / 1e4) * 100);
    T[k + 1] = b((S[o + 1] / Math.max(1, S[o]) / 128) * 255);
    T[k + 2] = b((a / 1e4) * 255);
    T[k + 3] = 255;
    for (let q = 0; q < 3; q++) R[k + q] = a ? Math.sqrt(S[o + 3 + q] / a) : 0;
    R[k + 3] = T[k + 2];
  }
  for (let i = 0; i < n; i++) {
    const k = i * 4;
    if (R[k + 3]) continue;
    let m = 0;
    const c = [0, 0, 0];
    for (const e of [-1, 1, -CELLS, CELLS]) {
      const g = (i + e) * 4;
      if (R[g + 3] > 0) {
        m++;
        for (let q = 0; q < 3; q++) c[q] += R[g + q];
      }
    }
    if (m) for (let q = 0; q < 3; q++) R[k + q] = c[q] / m;
  } // no black seam where the filter reaches into an empty cell
  G.uTown.value = tex(T);
  G.uRoofs.value = tex(R);
}
export async function create(app) {
  const { meta, arrays: A } = await app.pack('far.skt'),
    group = new THREE.Group();
  group.name = 'farcity';
  const pos = new THREE.Float32BufferAttribute(
      [
        0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, -0.5, 0.5, 1, 0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0.5, -0.5, 1, 0.5,
        -0.5, 1, 0.5, 0.5, 1, 0.5, 0.5, 1, -0.5, -0.5, 1, -0.5,
      ],
      3,
    ),
    nor = new THREE.Float32BufferAttribute(
      [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
      3,
    ),
    idx = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]), 1);
  const cut = new Float32Array(24 * 24 * 4),
    cutTex = new THREE.DataTexture(cut, 24, 24, THREE.RGBAFormat, THREE.FloatType);
  const cp = meta.pal || ROOF_PAL,
    pb = new Uint8Array(1024);
  for (let i = 0; i < 256; i++) {
    const h = cp[i] ?? 0;
    pb[i * 4] = h >> 16;
    pb[i * 4 + 1] = (h >> 8) & 255;
    pb[i * 4 + 2] = h & 255;
    pb[i * 4 + 3] = 255;
  }
  const pal = new THREE.DataTexture(pb, 256, 1);
  pal.needsUpdate = true;
  const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        ...G,
        uFarTex: { value: app.tiles?.farTex || G.uTileMask.value },
        uChunk: { value: cutTex },
        uPal: { value: pal },
      },
    }),
    sum = new Float32Array(CELLS * CELLS * 6);
  const chunks = meta.chunks.map((ch) => {
    const g = new THREE.InstancedBufferGeometry(),
      at = (a, k) => new THREE.InstancedBufferAttribute(a.subarray(ch.start * k, (ch.start + ch.n) * k), k, true);
    g.setAttribute('position', pos);
    g.setAttribute('normal', nor);
    g.setIndex(idx);
    g.setAttribute('aP', at(A.p, 4));
    g.setAttribute('aS', at(A.s, 4));
    g.setAttribute('aC', at(A.c, 4));
    g.setAttribute('aT', at(A.t, 2));
    g.instanceCount = ch.n;
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-50, ch.y0, -50), new THREE.Vector3(2050, ch.y1, 2050));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    const o = new THREE.Mesh(g, m);
    o.position.set(ch.cx * 2000 - 24000, 0, ch.cz * 2000 - 24000);
    o.matrixAutoUpdate = false;
    o.updateMatrix();
    group.add(o);
    const area = new Float32Array(33);
    let s = 0;
    for (let i = 0, k = 1; i < ch.n; i++) {
      const j = (ch.start + i) * 4;
      s += (A.s[j] * A.s[j + 1]) ** 2;
      town(sum, ch, A, j, pb);
      while (k <= 32 && i + 1 >= (ch.n * k) / 32) area[k++] = s;
    }
    return { ...ch, o, area };
  });
  publish(sum);
  app.scene.add(group);
  const last = new THREE.Vector3(1e9, 0, 0);
  let sig = '',
    stats = { boxes: 0 };
  /** Number of boxes of a chunk whose importance reaches `need` (square metres). */
  const reach = (ch, need) => {
    let a = 0,
      b = ch.n;
    while (a < b) {
      const c = (a + b) >> 1;
      if (imp(A, ch.start + c) >= need) a = c + 1;
      else b = c;
    }
    return a;
  };
  const streamed = (ch) => {
    const f = app.tiles?.farData;
    if (!f) return false;
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) if (f[(ch.cz * 4 + j) * 96 + ch.cx * 4 + i] !== 255) return false;
    return true;
  };
  function update() {
    for (const ch of chunks) ch.o.visible = !streamed(ch);
    const c = app.camera,
      k = `${c.fov} ${app.pipe.h} ${app.settings.far}`;
    if (k === sig && last.distanceToSquared(c.position) < 25) return;
    sig = k;
    last.copy(c.position);
    const tan = Math.tan((c.fov * Math.PI) / 360),
      pix =
        (2 * tan) / Math.max(1, Math.min(1080, app.pipe.h)) /* a sharper screen gets sharper boxes, not more of them */,
      tele =
        1 +
        0.6 *
          Math.max(
            0,
            Math.min(2.8, 0.4663 / tan - 1),
          ) /* through the telephoto lens the haze and the houses in front hide the smallest ones */,
      up = c.position.y - (app.ground?.(c.position.x, c.position.z) || 0),
      low = 1 + 2 * Math.max(0, Math.min(1, (90 - up) / 70)),
      least = (0.8 * low * tele) / Math.max(0.1, app.settings.far || 1);
    stats.boxes = 0; // from the street only what rises above the others is seen
    for (const ch of chunks) {
      const x = ch.cx * 2000 - 24000,
        z = ch.cz * 2000 - 24000,
        d = Math.hypot(
          Math.max(x - c.position.x, 0, c.position.x - x - 2000),
          Math.max(z - c.position.z, 0, c.position.z - z - 2000),
          Math.max(0, c.position.y - ch.y1),
        ),
        n = Math.max(Math.min(64, ch.n), reach(ch, least * (d * pix) ** 2)),
        all = n >= ch.n,
        grow = Math.max(8, n * 0.08),
        f = (n / ch.n) * 32,
        i = Math.min(31, Math.floor(f)),
        kept = ch.area[i] + (ch.area[i + 1] - ch.area[i]) * (f - i),
        q = (ch.cz * 24 + ch.cx) * 4;
      cut[q] = all ? 1e9 : n;
      cut[q + 1] = grow;
      cut[q + 2] = all
        ? 1
        : Math.min(
            1.7 - 0.6 * Math.max(0, Math.min(1, ((c.position.y - ch.y0) / Math.max(1, d) - 0.3) / 0.4)),
            Math.sqrt(ch.area[32] / Math.max(kept, 1)),
          );
      ch.o.geometry.instanceCount = n;
      stats.boxes += n;
    }
    cutTex.needsUpdate = true;
  }
  update();
  return { group, update, stats };
}
