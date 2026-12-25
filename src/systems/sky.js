// Sky: painted gradient, evening colour bands, sun with glow, moon, stars. One dome drawn after all solid objects at the
// far plane, so it costs only the pixels that really show sky. SKY_GLSL is shared with clouds.js and backdrop.js.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';

export const SKY_GLSL = /* glsl */ `
// what aerial() converges to, seen along d
vec3 hazeColor(vec3 d){ return mix(uHaze,uHazeSun,skGlow(d)*.55); }
// share of dusk / dawn light, read from how warm the horizon is
float duskAmount(){ return clamp((uSkyLow.r-uSkyLow.b)*1.7,0.,1.)*(1.-uNight*.35); }
// skyColor() (used by reflections) plus everything that only matters near the horizon
vec3 skyBase(vec3 d){
  float y=d.y,e=duskAmount(); vec3 c=skyColor(d); vec2 h=normalize(d.xz+1e-5),s=normalize(uSunPos.xz+1e-5); float a=dot(h,s)*.5+.5;
  if(e>.001){
    vec3 rose=mix(uSkyLow,uShadeCol,.38)*vec3(1.02,.86,1.); c=mix(c,rose,e*.62*smoothstep(.02,.16,y)*smoothstep(.62,.2,y));
    vec3 gold=min(uHazeSun*vec3(1.08,1.02,.92),vec3(1.25)); c=mix(c,gold,e*.55*a*a*a*smoothstep(.30,.0,y));
    float b=1.-a; c=mix(c,mix(uShadeCol,uHaze,.35),e*.6*b*b*smoothstep(.12,.0,y)); // the shadow of the earth opposite the sun
  }
  return mix(c,hazeColor(d),smoothstep(.115,-.012,y)*.97);
}
`;
const FRAG = /* glsl */ `precision highp float; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN;
${UNIFORMS}${FUNCS}${SKY_GLSL}
in vec3 vD;
// one star per cell of a cube-map grid, measured as an angle, so stars are round everywhere; the radius never falls below about
// a pixel, faint ones get darker instead of smaller
vec3 stars(vec3 d,float n,float dens,float px){
  vec3 a=abs(d); vec3 q=a.x>a.y&&a.x>a.z?vec3(d.yz/a.x,d.x>0.?0.:1.):a.y>a.z?vec3(d.xz/a.y,d.y>0.?2.:3.):vec3(d.xy/a.z,d.z>0.?4.:5.);
  vec2 g=(q.xy*.5+.5)*n,i=floor(g),f=g-i; float h=h21(i+q.z*131.7+n); if(h>dens) return vec3(0.);
  float k=h/dens; vec2 c=(i+.12+.76*vec2(h21(i*1.7+7.3+q.z),h21(i*2.3+3.1-q.z)))/n*2.-1.;
  vec3 p=normalize(q.z<.5?vec3(1.,c):q.z<1.5?vec3(-1.,c):q.z<2.5?vec3(c.x,1.,c.y):q.z<3.5?vec3(c.x,-1.,c.y):q.z<4.5?vec3(c,1.):vec3(c,-1.));
  float mag=pow(k,9.),r=.00042+.00095*mag,w=px*.62,R=max(r,w); float s=smoothstep(R+w,R-w,length(d-p))*min(1.,r/w); s*=.86+.14*sin(uTime*(1.+2.*k)+k*90.);
  return mix(vec3(.72,.84,1.),vec3(1.,.90,.74),h21(i+.5))*s*(.30+1.3*mag);
}
void main(){
  vec3 d=normalize(vD); float px=length(fwidth(d)); vec3 c=skyBase(d); float ang=acos(clamp(dot(d,uSunPos),-1.,1.)),e=duskAmount();
  // broad brush strokes, barely visible, so that the gradient looks painted and not computed (seam-free: noise on the direction itself)
  c*=1.+.022*(vnoise(vec2(d.x*2.6+d.z*1.3,d.y*9.))+.5*vnoise(vec2(d.z*6.-d.x*3.,d.y*24.+5.))-.75)*smoothstep(.02,.2,d.y);
  float day=smoothstep(-.09,.0,uSunPos.y),moon=smoothstep(.86,1.,uNight)*(1.-smoothstep(.8,.95,dot(uSunPos,uSunDir))); // uSunDir points to the moon at night
  if(day>0.){
    float r=.0125+.006*e; vec3 sc=mix(vec3(1.5,1.44,1.3),vec3(1.32,1.06,.70),e);
    c+=sc*day*(.30*exp(-ang*ang*420.)+.15*exp(-ang*8.)*(1.+e)); c=mix(c,sc,day*smoothstep(r+px*1.4,r-px*1.4,ang)*smoothstep(-.012,.004,d.y));
  }
  if(uNight>.4){
    float up=smoothstep(.02,.30,d.y)*smoothstep(.45,1.,uNight); vec3 st=stars(d,30.,.36,px)*1.2+stars(d.zxy,96.,.22,px)*.55;
    vec3 ax=normalize(vec3(.62,.48,-.62)); float m=dot(d,ax),q=vnoise(d.xz*5.+d.y*3.)*.6+vnoise(d.zy*13.)*.4; // the milky way: a faint tilted band
    st+=vec3(.045,.062,.11)*exp(-m*m*26.)*(.35+1.1*q*q);
    if(moon>0.){ ang=acos(clamp(dot(d,uSunDir),-1.,1.));
      vec3 rx=normalize(cross(vec3(0.,1.,0.),uSunDir)),ry=cross(uSunDir,rx); vec2 u=vec2(dot(d,rx),dot(d,ry)); const float R=.0150;
      float disc=smoothstep(R+px*1.2,R-px*1.2,ang); vec2 v=u/R; float sea=smoothstep(.42,.72,vnoise(v*1.7+4.3)*.65+vnoise(v*3.6)*.35);
      vec3 mc=mix(vec3(1.02,1.02,.95),vec3(.74,.80,.92),sea*.65)*(1.-.22*dot(v,v)*smoothstep(-1.2,.8,v.x+v.y));
      st*=1.-disc; c+=vec3(.42,.55,.85)*moon*(.42*exp(-ang*ang*700.)+.16*exp(-ang*9.)); c=mix(c,mc,disc*moon*smoothstep(-.01,.01,d.y));
    }
    c+=st*up;
  }
  c+=(h21(gl_FragCoord.xy)-.5)*.0045*(.3+c); // hides banding of the 8 bit output
  oC=vec4(min(c,vec3(1.8)),1.); oN=vec4(.5,.5,1.,0.);
}`;
export async function create(app) {
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { ...G },
    fragmentShader: FRAG,
    vertexShader:
      'uniform float uShadowRev; out vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position.z=uShadowRev>.5?0.:gl_Position.w; }',
  });
  const o = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 32), m);
  o.frustumCulled = false;
  o.renderOrder = 1000;
  o.name = 'sky';
  app.scene.add(o);
  return { object: o };
}
