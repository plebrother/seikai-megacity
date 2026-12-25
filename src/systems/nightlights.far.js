// Street light beyond the streamed tiles: lamps along expressways and big bridges (majors.json), and the street grid of the whole city as sparks of
// light taken from the road glow in ground.png (alpha). A place is lit either by its tile (src/layers/night.js) or from here: uTileMask decides.
import { G } from '../engine/globals.js';
import { ROADS as R, TILES, tileOf } from '../../core/constants.js';
import { hash01 } from '../../core/rng.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { additive, quads, lightMesh, FRAG_HEAD, SPRITE, LAMPLIGHT } from './nightlights.glow.js';

const FRAG = /* glsl */ `${FRAG_HEAD} in vec2 vQ; in vec3 vC; in float vD; void main(){ float a=ball(vQ); if(a<=0.) discard; emit(vC*a,vD); }`;
/** Every lamp of the expressways as one instanced mesh. */
export function majorLamps(majors) {
  const P = [],
    T = [],
    list = Array.isArray(majors) ? majors : majors?.edges || [];
  for (const e of list) {
    if (
      !e ||
      e.st === 'T' ||
      !Array.isArray(e.p) ||
      e.p.length < 2 ||
      !e.p.every((q) => Array.isArray(q) && Number.isFinite(q[0] + q[1] + q[2]))
    )
      continue;
    const p = e.p,
      fast = e.cls <= R.RAMP,
      step = e.cls === R.RAMP ? 34 : fast ? 34 : 31,
      half = (e.w || 9.5) / 2,
      m = p.length === 2 ? [(p[0][0] + p[1][0]) / 2, 0, (p[0][2] + p[1][2]) / 2] : p[p.length >> 1],
      tx = tileOf(m[0]),
      tz = tileOf(m[2]);
    let L = 0;
    for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
    const n = Math.max(L > 9 ? 1 : 0, Math.round(L / step));
    let i = 1,
      acc = 0;
    for (let k = 0; k < n; k++) {
      const s = ((k + 0.5) * L) / n;
      let l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
      while (acc + l < s && i < p.length - 1) {
        acc += l;
        i++;
        l = Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
      }
      if (l < 1e-6) continue;
      const u = Math.min(1, (s - acc) / l),
        a = p[i - 1],
        b = p[i],
        dx = (b[0] - a[0]) / l,
        dz = (b[2] - a[2]) / l;
      for (const sd of fast ? [1] : [1, -1]) {
        const d = sd * (fast ? half - 2.4 : half - 1.6);
        P.push(
          a[0] + (b[0] - a[0]) * u + dz * d,
          a[1] + (b[1] - a[1]) * u + 10,
          a[2] + (b[2] - a[2]) * u - dx * d,
          hash01(e.id, k, sd + 2),
        );
        T.push(tx, tz, fast ? 1 : 0);
      }
    }
  }
  const n = P.length / 4;
  if (!n) return null;
  return lightMesh(
    'majors',
    quads({ aP: [new Float32Array(P), 4], aT: [new Float32Array(T), 3] }, n),
    additive(
      /* glsl */ `${UNIFORMS}${SPRITE}${LAMPLIGHT} uniform sampler2D uTileMask; in vec4 aP; in vec3 aT; out vec2 vQ; out vec3 vC; out float vD;
void main(){
  vQ=position.xy; vC=vec3(0.); vD=0.; gl_Position=vec4(2.,2.,2.,1.); if(texelFetch(uTileMask,ivec2(aT.xy+.5),0).r>.5) return; // the tile brings its own lamps
  vec3 c=mat3(viewMatrix)*(aP.xyz-uCamPos); vD=length(c); if(c.z>30.) return; float far=max(1.,vD/5000.),keep=smoothstep(-.12,.12,1./far-aP.w*.95); if(keep<=.01) return; // far away fewer lamps, each a little stronger
  int t=aT.z>.5?2:1; if(t==1) c+=viewMatrix[1].xyz*lampLift(vD); float k; gl_Position=sprite(c,vQ,LAMP_R[t],LAMP_PX[t],k); vC=lampHue(t,0.)*LAMP_S[t]*uLamp*lampKeep(k)*keep*sqrt(far);
}`,
      FRAG,
      { uTileMask: G.uTileMask },
    ),
  );
}
/** Grids of possible lamps that move with the camera in whole cells: a light belongs to its cell of the world, so nothing swims. One draw call per ring. */
export function streetSparks(
  rings = [
    [52, 236],
    [105, 260],
    [190, 290],
  ],
) {
  return rings.map(([cell, n], i) => {
    const o = lightMesh(
      'streets' + i,
      quads({}, n * n),
      additive(
        /* glsl */ `${UNIFORMS}${FUNCS}${SPRITE}${LAMPLIGHT} uniform sampler2D uTileMask,uGround; uniform vec3 uRing; out vec2 vQ; out vec3 vC; out float vD; // uRing: cell, cells per side, inner radius
void main(){
  vQ=position.xy; vC=vec3(0.); vD=0.; gl_Position=vec4(2.,2.,2.,1.); int n=int(uRing.y); float S=uRing.x; vec2 id=vec2(gl_InstanceID%n,gl_InstanceID/n)-float(n/2)+floor(uCamPos.xz/S),mid=(id+.5)*S;
  if(max(abs(mid.x),abs(mid.y))>23900.) return; ivec2 tile=ivec2(floor((mid+24000.)/500.)); vec3 v0=vec3(mid.x,0.,mid.y)-uCamPos; float D=length(v0.xz),out1=1.-smoothstep(.40,.495,D/(S*uRing.y)),in1=uRing.z>0.?smoothstep(uRing.z*.8,uRing.z,D):1.; if(out1*in1<=.01||(mat3(viewMatrix)*v0).z>S*1.5) return;
  vec2 best=mid; float g=0.; for(int k=0;k<4;k++){ vec2 h=vec2(h21(id+float(k)*17.3),h21(id.yx+float(k)*31.7)),q=(id+h)*S; float a=1.-textureLod(uGround,(q+24000.)/48000.,0.).a; if(a>g){ g=a; best=q; } } // four tries to hit a street
  if(g<.022) return; if(texelFetch(uTileMask,clamp(ivec2(floor((best+24000.)/500.)),ivec2(0),ivec2(${TILES - 1})),0).r>.5) return;
  float main1=smoothstep(.17,.22,g),r=h21(id+71.); vec3 w=vec3(best.x,skGround(best)+mix(6.,9.5,main1)+lampLift(D),best.y),c=mat3(viewMatrix)*(w-uCamPos); vD=length(c); if(c.z>10.) return;
  float k; gl_Position=sprite(c,vQ,mix(2.6,3.8,main1)*sqrt(S/52.),mix(2.1,2.5,main1),k);
  vC=lampHue(0,r)*lampKeep(k)*mix(LAMP_S.x,1.3,main1)*smoothstep(.02,.09,g)*uLamp*out1*in1;
}`,
        FRAG,
        {
          uTileMask: G.uTileMask,
          uGround: G.uGround,
          uRing: { value: [cell, n, i ? rings[i - 1][0] * rings[i - 1][1] * 0.45 : 0] },
        },
      ),
    );
    return o;
  });
}
