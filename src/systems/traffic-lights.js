// Lights of the simulated vehicles after dark: soft spots at head and tail lamps, a pool of light on the road in front, turn signals.
// One instanced draw call, additive, never written to depth. From some hundred metres on the spots stretch along the road into
// short streaks, the same look as the far traffic (traffic-far.js).
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';

/** Additive material for light: colour is added, the outline buffer stays untouched. */
export const glowMaterial = (vertexShader, fragmentShader, uniforms = {}) =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    uniforms: { ...G, ...uniforms },
    vertexShader,
    fragmentShader,
  });
/** Screen-space ribbon from view point a to b, at least px pixels wide, r metres of radius. q: corner in -1..1 (x along, y across). */
export const RIBBON = /* glsl */ `
vec4 ribbon(vec3 a,vec3 b,vec2 q,float r,float px,out float k){
  vec3 m=(a+b)*.5; float w=2.*max(-m.z,.1)/(projectionMatrix[1][1]*uRes.y),R=max(r,px*w); k=min(1.,r/(px*w)); vec2 d=b.xy/max(-b.z,.1)-a.xy/max(-a.z,.1); float l=length(d); d=l>1e-6?d/l:vec2(0.,1.);
  vec3 p=q.x>0.?b:a; p.xy+=d*q.x*R+vec2(-d.y,d.x)*q.y*R; p-=normalize(p)*min(.5,length(p)*.1); return projectionMatrix*vec4(p,1.);
}`;
const VERT = /* glsl */ `${UNIFORMS}${RIBBON}
in vec4 iPos, iDir, iHead, iTail; // centre + seed, forward + brake, head lamp + fade, tail lamp + turn signal
out vec2 vQ; out vec3 vC; out float vD; flat out float vKind;
void main(){
  float kind=position.z; vec2 q=position.xy; vec3 f=iDir.xyz,s=normalize(vec3(f.z,0.,-f.x)),u=cross(f,s); vKind=kind; vQ=q; vC=vec3(0.); vD=0.; gl_Position=vec4(2.,2.,2.,1.);
  vec3 cam=uCamPos-(modelMatrix*vec4(iPos.xyz,1.)).xyz; float d=length(cam),to=dot(f,cam)/d,fade=iHead.w*uLamp,k; vD=d; if(fade<.02) return;
  if(kind<3.5){ // lamps: 0 1 head, 2 3 tail
    bool head=kind<1.5; float side=mod(kind,2.)<.5?1.:-1.; vec3 L=head?iHead.xyz:iTail.xyz; if(L.x<.05&&side<0.) return;
    float see=smoothstep(-.30,.35,head?to:-to); if(see<=0.) return; vec3 p=iPos.xyz+s*L.x*side+u*L.y+f*L.z; float run=smoothstep(220.,800.,d)*4.5,br=head?0.:iDir.w;
    vec4 a=modelViewMatrix*vec4(p,1.),b=modelViewMatrix*vec4(p+f*(head?run:-run)+f*.01,1.); gl_Position=ribbon(a.xyz,b.xyz,q,head?.62:mix(.36,.52,br),head?2.1:1.8,k);
    vC=(head?vec3(1.,.90,.70)*1.15:vec3(1.,.09,.06)*mix(.75,1.5,br))*see*fade*mix(.55,1.,k);
  } else if(kind<4.5){ // light on the road
    if(d>420.) return; float x=q.x*.5+.5,h=mix(iTail.x+.35,iTail.x+2.9,x); vec3 p=iPos.xyz+f*(iHead.z+.25+x*17.)+s*q.y*h+vec3(0.,.11,0.); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); vC=vec3(1.,.90,.66)*.34*fade*(1.-smoothstep(260.,420.,d));
  } else { // turn signal, front and rear
    float on=abs(iTail.w)>.5&&fract(uTime*1.45+iPos.w*7.)<.55?1.:0.; if(on<.5||d>500.) return; bool front=kind<5.5; if((front?to:-to)<-.4) return; vec3 L=front?iHead.xyz:iTail.xyz; float side=iTail.w>1.5?1.:sign(iTail.w);
    vec4 a=modelViewMatrix*vec4(iPos.xyz+s*(L.x+.12)*side+u*L.y+f*L.z,1.); gl_Position=ribbon(a.xyz,a.xyz,q,.42,1.6,k); vC=vec3(1.,.52,.08)*fade*.9;
  }
}`;
const FRAG = /* glsl */ `precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal;
${UNIFORMS}${FUNCS} in vec2 vQ; in vec3 vC; in float vD; flat in float vKind;
void main(){
  float a; if(vKind>3.5&&vKind<4.5){ float x=vQ.x*.5+.5; a=smoothstep(0.,.10,x)*(1.-x)*(1.-x)*1.5*(1.-smoothstep(.25,1.,abs(vQ.y)+(1.-smoothstep(0.,.3,x))*.25)); }
  else { float d=length(vQ); if(d>1.) discard; a=pow(1.-d,2.4)*.85+smoothstep(.34,.10,d)*.75; }
  oColor=vec4(vC*a*exp(-vD/uHazeDist),0.); oNormal=vec4(0.);
}`;

export class CarLights {
  constructor(group, cap) {
    this.cap = cap;
    this.n = 0;
    const g = new THREE.InstancedBufferGeometry(),
      P = [],
      I = [];
    for (let k = 0; k < 7; k++) {
      const o = P.length / 3;
      P.push(-1, -1, k, 1, -1, k, 1, 1, k, -1, 1, k);
      I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setIndex(I);
    this.D = ['iPos', 'iDir', 'iHead', 'iTail'].map((n) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(n, a);
      return a;
    });
    const m = (this.mesh = new THREE.Mesh(g, glowMaterial(VERT, FRAG)));
    m.frustumCulled = false;
    m.visible = false;
    m.renderOrder = 5;
    m.name = 'traffic:lights';
    group.add(m);
    this.g = g;
  }
  /** L: lamp table (6 numbers per kind), o: offset of the kind in it. */
  put(x, y, z, fx, fy, fz, seed, fade, brake, blink, L, o) {
    if (this.n >= this.cap) return;
    const k = this.n++ * 4,
      [p, d, h, t] = this.D,
      P = p.array,
      D = d.array,
      H = h.array,
      T = t.array;
    P[k] = x;
    P[k + 1] = y;
    P[k + 2] = z;
    P[k + 3] = (seed & 255) / 256;
    D[k] = fx;
    D[k + 1] = fy;
    D[k + 2] = fz;
    D[k + 3] = brake;
    H[k] = L[o];
    H[k + 1] = L[o + 1];
    H[k + 2] = L[o + 2];
    H[k + 3] = fade;
    T[k] = L[o + 3];
    T[k + 1] = L[o + 4];
    T[k + 2] = L[o + 5];
    T[k + 3] = blink;
  }
  flush() {
    const n = this.n;
    this.mesh.visible = n > 0;
    this.g.instanceCount = n;
    if (n)
      for (let k = 0; k < 4; k++) {
        const a = this.D[k];
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * 4);
        a.needsUpdate = true;
      }
    this.n = 0;
  }
}
