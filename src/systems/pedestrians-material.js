// Material of the crowd: one float texture holds a row of four texels per person, the vertex shader poses the limbs (bones of src/props/people.js),
// the fragment shader draws the face. Same outputs as the city material.
//   T0 x y z (from uOrigin), yaw   T1 stride phase, stride angle, sitting 0..1 (umbrella: opening), pose   T2 hair, top, bottom, accent (24 bit colours)   T3 skin, scale, fade, seed
// The first row of a mesh comes in as the uniform scale of its matrixWorld (row + 1), so all meshes share one set of uniforms.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { SK, BONE as B, ARMS } from '../props/people.js';

/** Arm poses: upper arm left, right, elbow left, right (radians, forward), swing with the stride left, right, turned in left, right. */
export const POSE = {
  [ARMS.WALK]: [0, 0, 0.18, 0.18, 1, 1, 0, 0],
  [ARMS.PHONE]: [0, 0.5, 0.18, 1.5, 0.8, 0, 0, 0.45],
  [ARMS.UMBRELLA]: [0, 0.35, 0.18, 1.55, 0.8, 0, 0, 0],
  [ARMS.CAMERA]: [0.95, 0.95, 1.75, 1.75, 0, 0, 0.75, 0.75],
  [ARMS.PUSH]: [0.25, 0.25, 1.03, 1.03, 0, 0, 0, 0],
  [ARMS.BAG]: [-0.05, 0, 1.15, 0.18, 0.12, 0.9, 0, 0],
  [ARMS.TALK]: [0.05, 0.3, 0.3, 1.5, 0, 0, 0, 0.35],
  [ARMS.RUN]: [0, 0, 1.5, 1.5, 1.25, 1.25, 0.2, 0.2],
  [ARMS.CANE]: [0, 0.15, 0.2, 0.35, 0.8, 0.12, 0, 0],
  [ARMS.CARRY]: [0, 0, 0.06, 0.06, 0.4, 0.4, 0, 0],
  [ARMS.PULL]: [0, -0.55, 0.18, 0, 0.8, 0.04, 0, 0],
  [ARMS.LEASH]: [0, 0.2, 0.18, 0.86, 0.9, 0, 0, 0],
  [ARMS.FOLD]: [0.32, 0.22, 1.45, 1.5, 0, 0, 0.95, 0.95],
};
const N = Object.keys(ARMS).length,
  f = (v) => Number(v).toFixed(4),
  arr = Array.from({ length: N }, (_, i) => POSE[i]),
  bones = Object.entries(B)
    .map(([k, v]) => `#define B_${k} ${v}`)
    .join('\n');
export const TEX_W = 256,
  ROWS_PER_LINE = 64;

const VERT = /* glsl */ `
precision highp float; precision highp sampler2D;
uniform sampler2D uPeople; uniform vec3 uOrigin; uniform float uTime, uPix;
in vec4 aCol; in vec4 aMat;
out vec3 vVP, vWP, vVN, vWN, vCol; out vec3 vFace; flat out vec4 vPer;
${bones}
const vec4 PA[${N}]=vec4[${N}](${arr.map((p) => `vec4(${p.slice(0, 4).map(f)})`)});
const vec4 PB[${N}]=vec4[${N}](${arr.map((p) => `vec4(${p.slice(4).map(f)})`)});
vec3 rx(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(p.x,p.y*c+p.z*s,p.z*c-p.y*s); } // positive: what hangs down swings forward
vec3 ry(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s); }
vec3 rgb(float v){ return vec3(floor(v/65536.),mod(floor(v/256.),256.),mod(v,256.))/255.; }
void main(){
  int row=int(modelMatrix[0][0]+.5)-1+gl_InstanceID; ivec2 t=ivec2((row&${ROWS_PER_LINE - 1})*4,row>>6);
  vec4 T0=texelFetch(uPeople,t,0),T1=texelFetch(uPeople,t+ivec2(1,0),0),T2=texelFetch(uPeople,t+ivec2(2,0),0),T3=texelFetch(uPeople,t+ivec2(3,0),0);
  int bone=int(aMat.y+.5),mode=int(T1.w+.5); float K=max(aMat.z,1.)*.01,ph=T1.x,A=T1.y,sit=bone==B_UMBRELLA?0.:T1.z,seed=T3.w,idle=1.-min(A*5.,1.),run=mode==${ARMS.RUN}?min(A*3.,1.):0.;
  vec3 p=position/K,n=normal; float sn=sin(ph),cs=cos(ph),tm=uTime*(.8+.4*seed)+seed*40.;
  float side=(bone==B_THIGH_R||bone==B_SHIN_R||bone==B_UARM_R||bone==B_FARM_R||bone==B_HAND_R||bone==B_PHONE||bone==B_CANE)?-1.:1.,sw=A*sn;
  float dy=-.9*(1.-cos(sw))+run*.055*abs(cs); float hip=mix(0.,.52/(K*T3.y)-.9,sit); // stance leg stays on the ground, sitting: hip on the seat
  bool fixedToGround=bone==B_GROUND||bone==B_DOG||bone==B_DOG_A||bone==B_DOG_B;
  vec4 a=PA[mode],b=PB[mode];
  if(mode==${ARMS.TALK}){ a.y+=.22*sin(tm*1.9); a.w+=.35*sin(tm*2.7+1.); }
  a.xy=mix(a.xy+vec2(-sw,sw)*b.xy*.85,vec2(.32,mode==${ARMS.PHONE}?.45:.32),sit); a.zw=mix(a.zw+vec2(max(0.,-sw),max(0.,sw))*b.xy*.5,vec2(.95,mode==${ARMS.PHONE}?1.45:.95),sit); // left arm swings with the right leg
  if(bone==B_THIGH_L||bone==B_THIGH_R||bone==B_SHIN_L||bone==B_SHIN_R){
    float s=sw*side,c=cs*side,th=mix(s+A*.10+run*.18,1.45,sit),fl=mix(A*(.12+max(0.,c)*mix(1.25,2.6,run)),1.45,sit);
    if(bone==B_SHIN_L||bone==B_SHIN_R){ if(abs(aMat.w-90.)<.5){ float r=(fl-th)*.8; p=rx(p-vec3(0.,.08,0.),r)+vec3(0.,.08,0.); n=rx(n,r); } p=rx(p-vec3(0.,${f(SK.knee)},0.),-fl)+vec3(0.,${f(SK.knee)},0.); n=rx(n,-fl); }
    p=rx(p-vec3(0.,${f(SK.hip)},0.),th)+vec3(0.,${f(SK.hip)},0.); n=rx(n,th);
  } else if(bone==B_SKIRT){
    float w=clamp(p.x/.14,-1.,1.)*sw,q=sign(p.z)*abs(sw),th=mix(mix(w,q,.6)*.8,1.3,sit); p=rx(p-vec3(0.,.92,0.),th)+vec3(0.,.92,0.); n=rx(n,th); p.z+=.02*idle*sin(tm*1.3)*(1.-sit);
  } else if(bone==B_UARM_L||bone==B_UARM_R||bone==B_FARM_L||bone==B_FARM_R||bone==B_PHONE||bone==B_HAND_L||bone==B_HAND_R||bone==B_CANE){
    vec4 q=side>0.?vec4(a.x,a.z,b.z,0.):vec4(a.y,a.w,-b.w,0.); bool rigid=bone==B_HAND_L||bone==B_HAND_R||bone==B_CANE; vec3 h=vec3(side*.222,.8,0.),v=rigid?h:p,sh=vec3(side*${f(SK.sx)},${f(SK.shoulder)},0.); q.z*=1.-sit*.5; // things in the hand hang upright
    if(bone==B_PHONE&&mode!=${ARMS.PHONE}) v=vec3(h.x,.8,0.);
    if(rigid||bone==B_FARM_L||bone==B_FARM_R||bone==B_PHONE){ v=rx(v-vec3(0.,${f(SK.elbow)},0.),q.y)+vec3(0.,${f(SK.elbow)},0.); if(!rigid) n=rx(n,q.y); }
    v=ry(rx(v-sh,q.x),-q.z)+sh; if(rigid){ v=p+v-h; if(bone==B_CANE){ v.y=p.y; v.z=p.z+(v.z-p.z)*clamp(p.y/.8,0.,1.)+max(0.,sn)*A*.35*(1.-clamp(p.y/.8,0.,1.)); if(p.y<.05) v.y+=max(0.,cs)*A*.2; } } else n=ry(rx(n,q.x),-q.z);
    p=v;
  } else if(bone==B_HEAD){
    float yaw=idle*.55*sin(tm*.31)*smoothstep(.1,.6,sin(tm*.53+seed*9.))+.05*sn*min(A*4.,1.),nod=mode==${ARMS.PHONE}?-.34:mode==${ARMS.TALK}?.07*sin(tm*2.1):0.; p=rx(ry(p,yaw)-vec3(0.,1.45,0.),nod)+vec3(0.,1.45,0.); n=rx(ry(n,yaw),nod);
  } else if(bone==B_CAMERA){ if(mode==${ARMS.CAMERA}) p+=vec3(0.,.35,.03);
  } else if(bone==B_DOG){ p.y+=.012*A*3.*abs(sin(ph*2.)); p.x+=p.z<.68?.03*sin(tm*9.)*step(.36,p.y):0.;
  } else if(bone==B_DOG_A||bone==B_DOG_B){ p.z+=(.27-min(p.y,.27))*sin(ph*2.)*A*1.5*(bone==B_DOG_A?1.:-1.);
  } else if(bone==B_UMBRELLA){ float o=T1.z,g=mix(.09,1.,o*o*(3.-2.*o)); if(aMat.w>129.5&&aMat.w<137.5){ p.xz=vec2(-.11,.12)+(p.xz-vec2(-.11,.12))*g; p.y-=(1.-g)*length(position.xz-vec2(-.13,.12))*.7; } }
  if(!fixedToGround){ float up=(bone==B_THIGH_L||bone==B_THIGH_R||bone==B_SHIN_L||bone==B_SHIN_R||bone==B_SKIRT)?0.:1.; if(run>0.){ p=rx(p-vec3(0.,.9,0.),-.12*run*up)+vec3(0.,.9,0.); } if(bone!=B_CANE) p.y+=dy+hip+up*idle*.004*sin(tm*1.7); }
  p*=K*T3.y; float c=cos(T0.w),s=sin(T0.w); vec3 w=vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s)+T0.xyz+uOrigin; vWN=vec3(n.x*c+n.z*s,n.y,n.z*c-n.x*s);
  vec4 mv=viewMatrix*vec4(w,1.); vVP=mv.xyz; vWP=w; vVN=mat3(viewMatrix)*vWN;
  float code=255.-floor(aCol.a*255.+.5),slot=floor(code/8.),shade=code-slot*8.; vec3 col=slot<.5?aCol.rgb:rgb(slot<1.5?T3.x:slot<2.5?T2.x:slot<3.5?T2.y:slot<4.5?T2.z:slot<5.5?T2.w:T3.x);
  if(slot>.5) col*=shade<.5?1.:shade<1.5?.84:shade<2.5?.68:1.12; vCol=min(col,vec3(1.)); vFace=vec3(uv,slot>5.5?1.:0.);
  float far=smoothstep(28.,60.,-mv.z); vPer=vec4(T3.z,.35+.65*fract(mix(aMat.w*.0137,0.,step(.5,far))+seed*7.31),seed,far); // at a distance one line around the whole person
  gl_Position=projectionMatrix*mv; vec3 eye=T0.xyz+uOrigin+transpose(mat3(viewMatrix))*viewMatrix[3].xyz; if(dot(eye.xz,eye.xz)<.45&&eye.y>-2.1&&eye.y<.3) gl_Position=vec4(2.,2.,2.,1.); // whoever walks through the camera is not drawn: no view into a head
}`;
const FRAG = /* glsl */ `
precision highp float; precision highp int;
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal;
${UNIFORMS}${FUNCS}
in vec3 vVP, vWP, vVN, vWN, vCol; in vec3 vFace; flat in vec4 vPer;
float oval(vec2 p,vec2 r,float w){ float d=length(p/r); return 1.-smoothstep(1.-w/r.y,1.+w/r.y,d); }
// eyes, brows, mouth and a little blush, in head coordinates (metres)
vec3 face(vec3 c,vec2 q){
  float w=max(length(fwidth(q)),.0006),k=1.-smoothstep(.007,.02,w); if(k<=0.||q.y>2.) return c; float s=vPer.z; vec2 e=vec2(abs(q.x)-.040,q.y-1.533); float shut=step(.965,fract(uTime*.23+s*17.)); w*=.6;
  vec3 iris=mix(vec3(.23,.17,.19),s<.33?vec3(.24,.36,.52):s<.6?vec3(.42,.27,.20):vec3(.25,.36,.32),.55),f=c;
  f=mix(f,vec3(.98,.60,.55),.38*(1.-smoothstep(.3,1.,length((e-vec2(.013,-.036))/vec2(.020,.011)))));
  float open=1.-shut; f=mix(f,vec3(.99),open*oval(e,vec2(.0215,.0205),w)); f=mix(f,iris,open*oval(e+vec2(.002*sign(q.x),.001),vec2(.0145,.0205),w)); f=mix(f,iris*.45,open*oval(e+vec2(.002*sign(q.x),-.004),vec2(.009,.012),w));
  f=mix(f,vec3(1.),open*oval(vec2(q.x-sign(q.x)*.040,e.y)-vec2(.005,.009),vec2(.0048,.0056),w));
  float lid=e.y-mix(.0185,-.004,shut)+e.x*e.x*22.; f=mix(f,vec3(.27,.20,.24),(1.-smoothstep(.0028,.0028+w*1.6,abs(lid)))*(1.-smoothstep(.022,.026,abs(e.x))));
  float brow=e.y-.040+e.x*e.x*14.-e.x*.06; f=mix(f,vec3(.40,.30,.30),.8*(1.-smoothstep(.0022,.0022+w*1.6,abs(brow)))*(1.-smoothstep(.019,.024,abs(e.x))));
  float mouth=q.y-1.4705-q.x*q.x*26.; f=mix(f,vec3(.74,.33,.32),(1.-smoothstep(.0020,.0020+w*1.6,abs(mouth)))*(1.-smoothstep(.014,.018,abs(q.x))));
  return mix(c,f,k);
}
void main(){
  if(vPer.x<.999&&bayer(gl_FragCoord.xy)>vPer.x) discard;
  vec3 wn=normalize(vWN),vn=normalize(vVN),V=normalize(vWP-uCamPos),c=vCol; if(vFace.z>.99) c=face(c,vFace.xy);
  c=toLin(c); vec3 o=toonLight(c,wn,vn,vVP)+c*vec3(1.,.80,.56)*uLamp*(.10+.10*clamp(wn.y+.6,0.,1.)); // light of lamps and shop windows
  oColor=vec4(aerial(o,vVP,V),1.); oNormal=vec4(normalize(mix(vn,vec3(0.,0.,1.),vPer.w))*.5+.5,vPer.y);
}`;
export function makePeopleMaterial(texture) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { ...G, uPeople: { value: texture }, uOrigin: { value: new THREE.Vector3() } },
  });
}
