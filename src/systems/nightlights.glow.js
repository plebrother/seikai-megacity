// Shaders of everything that is light and not surface. All of it is additive, tested against depth but never written to it, and adds zero to the
// normal / outline target, so the ink lines below stay as they are.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { GLOW } from '../layers/night.kit.js';

export const additive = (vertexShader, fragmentShader, uniforms = {}) =>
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
export const FRAG_HEAD = /* glsl */ `precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; ${UNIFORMS}${FUNCS}
void emit(vec3 c,float d){ float y=max(uCamPos.y,0.),a=(40.-y)/1300.,m=exp(-y/1300.)*(abs(a)<.01?1.:(1.-exp(-a))/a); oColor=vec4(c*exp(-pow(d*m/uHazeDist,1.3)),0.); oNormal=vec4(0.); } // haze as in aerial(), for lights near the ground
// wide soft halo with a small bright heart; of a sprite of a few pixels only the light remains, as a round spot (bell curve) without a heart that could fall between two pixels
float ball(vec2 q){ float d=length(q),s=smoothstep(.12,.36,fwidth(q.x)); if(d>=1.) return 0.; return mix(pow(1.-d,2.6)*.75+smoothstep(.30,.04,d)*.8,(exp(-4.*d*d)-.0183)*.62,s); }
`;
/** Point of a camera-facing sprite: c view position, q corner -1..1, R radius in m, px smallest radius in pixels. k: how much of the light is left when it had to be widened. */
export const SPRITE = /* glsl */ `
vec4 sprite(vec3 c,vec2 q,float R,float px,out float k){
  float w=2.*max(-c.z,.1)/(projectionMatrix[1][1]*uRes.y)*px, r=max(R,w); k=pow(min(1.,R/w),1.15); float L=length(c);
  c-=c/max(L,.01)*min(R*.45+.12,L*.25); return projectionMatrix*vec4(c+vec3(q*r,0.),1.); // a little towards the eye: the lamp itself must not cut its own halo
}`;

/**
 * Street lamps from afar, one model for the lamps in the tiles and for those outside: radius (m), smallest radius (px), strength per kind (side street, main road,
 * expressway), colour from a random number, share of the light that stays when the point had to be widened, and the height by which a lamp is lifted
 * to the roof line, because low houses would hide nearly every street seen at a flat angle.
 */
export const LAMPLIGHT = /* glsl */ `
const vec3 LAMP_R=vec3(2.6,3.6,3.2),LAMP_PX=vec3(2.2,2.5,2.5),LAMP_S=vec3(2.6,3.3,3.0);
vec3 lampHue(int k,float r){ return k==2?vec3(1.,.50,.14):k==1?vec3(1.,.64,.28):r<.66?vec3(1.,.60,.22):r<.86?vec3(1.,.76,.42):r<.95?vec3(1.,.44,.14):vec3(.72,.86,1.); }
float lampKeep(float k){ return pow(k,.6); }
float lampLift(float D){ return 24.*smoothstep(900.,8000.,D); }
`;
/** Material of the mesh bucket 'glow', see src/layers/night.kit.js. */
export function makeGlowMaterial() {
  return additive(
    /* glsl */ `${UNIFORMS}${SPRITE}${LAMPLIGHT}
in vec4 aCol, aMat; out vec2 vQ; out vec4 vC; out float vD; flat out int vK;
vec3 lin(vec3 c){ return c*(c*(c*.305306011+.682171111)+.012522878); }
void main(){
  int kind=int(aMat.x+.5); vK=kind; vQ=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vD=length(mv.xyz); vC=vec4(lin(aCol.rgb)*uLamp*aMat.z/255.,aCol.a);
  if(kind==${GLOW.HALO}||kind==${GLOW.HALO_FAR}){ float k; gl_Position=sprite(mv.xyz,uv,aMat.y*.05,2.1,k); vC.rgb*=k*smoothstep(1.2,6.,vD)*(kind==${GLOW.HALO_FAR}?smoothstep(45.,110.,vD):1.); }
  else if(kind>=${GLOW.LAMP}){ // near: warm white halo of the lamp type. far: point of light, see LAMPLIGHT
    int t=kind==${GLOW.LAMP_FAR}?0:kind-${GLOW.LAMP}; float m=2.*vD/(projectionMatrix[1][1]*uRes.y),g=smoothstep(.30,1.15,m),k; vec3 id=floor((modelMatrix*vec4(position,1.)).xyz*2.); mv.xyz+=viewMatrix[1].xyz*(t==2?0.:lampLift(vD)*g);
    gl_Position=sprite(mv.xyz,uv,mix(aMat.y*.05,LAMP_R[t],g),mix(2.1,LAMP_PX[t],g),k); float r=fract(sin(dot(id.xz,vec2(12.9898,78.233)))*43758.5453);
    vC.rgb=mix(vC.rgb*k*smoothstep(1.2,6.,vD),lampHue(t,r)*uLamp*LAMP_S[t]*lampKeep(k)*aMat.z/140.,g); if(kind==${GLOW.LAMP_FAR}) vC.rgb*=smoothstep(45.,110.,vD); }
  else if(kind==${GLOW.BEACON}){ float k; gl_Position=sprite(mv.xyz,uv,3.,2.4,k); vC.rgb*=(aMat.y>254.5?.62:mix(.22,1.25,pow(.5+.5*sin((uTime/3.+aMat.y/250.)*6.2831853),2.)))*max(k,.30)*smoothstep(170.,420.,vD); }
  else { gl_Position=projectionMatrix*mv; vC.rgb*=mix(.30,1.,uNight); if(kind==${GLOW.POOL}) vC.rgb*=mix(vec3(1.),vec3(1.05,.72,.42),aMat.y>.5?smoothstep(500.,1300.,vD):0.); else if(kind==${GLOW.PLAIN}) vC.rgb*=mix(1.,aMat.z>75.?.85:.5,smoothstep(1800.,4200.,vD)); /* light on the roads: from afar as much as src/systems/farterrain.js shows */ } // at dusk the pavement is still bright: the pools grow with the darkness
}`,
    /* glsl */ `${FRAG_HEAD}
in vec2 vQ; in vec4 vC; in float vD; flat in int vK;
void main(){
  float a;
  if(vK==${GLOW.HALO}||vK>=${GLOW.HALO_FAR}) a=ball(vQ);
  else if(vK==${GLOW.POOL}){ float d=dot(vQ,vQ); a=max(0.,1.-d); a=a*a*.72+pow(a,7.)*.28; }
  else if(vK==${GLOW.SPILL}){ float y=clamp(vQ.y,0.,1.),x=abs(vQ.x); a=(1.-y)*(1.-y)*smoothstep(1.,.50-.2*y,x); }
  else a=1.;
  emit(vC.rgb*a*vC.a,vD);
}`,
  );
}
/** Instanced quad with corners in -1..1 and the given per-instance attributes { name: [Float32Array, size] }. */
export function quads(attrs, n) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [k, [a, s]] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, s));
  g.instanceCount = n;
  return g;
}
export function lightMesh(name, geo, mat, order = 6) {
  const o = new THREE.Mesh(geo, mat);
  o.name = 'night:' + name;
  o.frustumCulled = false;
  o.renderOrder = order;
  o.visible = false;
  return o;
}
