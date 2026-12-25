// Shaders of the x-ray view: tunnels, solid models, far markers and the final composite.
// The metro scene is drawn into its own target (premultiplied colour + normal/line id) and laid over a blueprint version of the city.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { M } from '../../core/matids.js';
export const MAXST = 128; // stations with their own cut-out switch
/** Uniforms shared by all materials of the metro scene. */
export const X = {
  uPx: { value: 0.001 },
  uSt: { value: new Float32Array(MAXST) },
  uCamPos: G.uCamPos,
  uTime: G.uTime,
  uNight: G.uNight,
  uEye: { value: new THREE.Matrix3() },
};
const LIGHT = /* glsl */ `
vec3 lin(vec3 c){ return c*(c*(c*0.305306011+0.682171111)+0.012522878); }
vec3 cel(vec3 a,vec3 n){ float d=dot(n,normalize(vec3(-.42,.80,.43))); float l=smoothstep(-.03,.05,d); return a*mix(vec3(.60,.69,.92),vec3(1.05,1.03,.99),l)*mix(1.,.82,uNight); }
`;
const HEAD = /* glsl */ `precision highp float; precision highp int; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; uniform float uTime,uNight;${LIGHT}
float bay(vec2 p){ ivec2 q=ivec2(p)&3; int i=q.x+q.y*4; float m[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.); return (m[i]+.5)/16.; }`;

/** Tunnel: a full pipe seen from far (never thinner than uMin pixels), an open trough from close by. */
export function tubeMaterial({ color, r, cy, min, trough }) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    uniforms: {
      ...X,
      uCol: { value: new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace) },
      uR: { value: r },
      uCy: { value: cy },
      uMin: { value: min },
      uTrough: { value: trough ? 1 : 0 },
      uOn: { value: 1 },
    },
    vertexShader: /* glsl */ `in vec4 aQ; in vec3 aW; uniform float uPx,uR,uCy,uMin,uTrough,uSt[${MAXST}]; uniform vec3 uCamPos; out vec3 vN,vV; out vec2 vS; out float vO; flat out float vIn;
    void main(){ int k=int(aW.z+.5); if(k>0&&uSt[k-1]>.5){ gl_Position=vec4(2.,2.,2.,1.); vN=vV=vec3(0.); vS=vec2(0.); vO=0.; vIn=0.; return; }
      float d=distance(position,uCamPos), r=max(uR,uMin*uPx*d), g=r/uR, o=uTrough*(1.-smoothstep(480.,860.,d))*(1.-smoothstep(1.02,1.5,g)), half_=mix(3.14159265,1.20,o), a=aQ.z*half_, rw=r+max(0.,aW.x-uR);
      vec3 side=vec3(aQ.x,0.,aQ.y), c=position+vec3(0.,uCy,0.)+side*aQ.w*2.12*(r-uR); vec3 n=side*sin(a)+vec3(0.,-cos(a),0.); vec3 p=c+side*sin(a)*rw-vec3(0.,cos(a)*r,0.);
      vN=n; vV=p-uCamPos; vS=vec2(aW.y,aQ.z); vO=o; vIn=0.; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader:
      HEAD +
      /* glsl */ `uniform vec3 uCol; uniform float uOn; in vec3 vN,vV; in vec2 vS; in float vO; flat in float vIn;
    void main(){ vec3 n=normalize(vN), v=normalize(vV); bool in_=dot(n,v)>0.; if(in_) n=-n; vec3 c=lin(uCol);
      float f=fwidth(vS.x)/8.; float ring=smoothstep(.5-.06-f,.5-.06+f,abs(fract(vS.x/8.)-.5))*(1.-smoothstep(.10,.5,f)); // segment joints
      float w=fwidth(vS.x)/60., q=fract((vS.x-uTime*26.)/60.), dash=(smoothstep(0.,w+.02,q)-smoothstep(.34,.36+w,q))*(1.-smoothstep(.08,.4,w));
      vec3 e=c*mix(1.,1.18,smoothstep(.2,.9,n.y)); e=mix(e,vec3(1.),dash*.22*(1.-vO));
      if(in_) e=mix(mix(vec3(.84,.89,.95),c,.72),e,1.-vO);
      e*=1.-ring*.14*(in_?1.:.7); e=cel(e,n)+c*mix(.10,.42,uNight);
      float rim=pow(1.-abs(dot(n,v)),3.); e=mix(e,e*1.25+.08,rim*(1.-vO)); float a=mix(.26,1.,uOn); e=mix(vec3(dot(e,vec3(.3,.55,.15)))*.8+vec3(.06,.10,.16),e,uOn);
      oC=vec4(e*a,a); oN=vec4(n*.5+.5,.55); }`,
  });
}
/** Vertex-coloured models (MeshBuilder geometry, also instanced). aMat.y = 1: tinted by the instance colour / line colour. */
export function solidMaterial({ tint = 0xffffff, name = null } = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      ...X,
      uTint: { value: new THREE.Color().setHex(tint, THREE.LinearSRGBColorSpace) },
      uFade: { value: 1 },
      uOn: { value: 1 },
      tName: { value: name },
    },
    vertexShader: /* glsl */ `in vec4 aCol,aMat; uniform vec3 uCamPos,uTint; out vec3 vN,vC,vW; out vec2 vUv; flat out float vM;
    void main(){ vec4 p=vec4(position,1.); vec3 n=normal, t=uTint;
    #ifdef USE_INSTANCING
      p=instanceMatrix*p; n=mat3(instanceMatrix)*n;
    #endif
    #ifdef USE_INSTANCING_COLOR
      t=instanceColor;
    #endif
      vec4 w=modelMatrix*p; vW=w.xyz; vN=normalize(mat3(modelMatrix)*n); vC=aMat.y>.5?aCol.rgb*t:aCol.rgb; vM=aMat.x; vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*p; }`,
    fragmentShader:
      HEAD +
      /* glsl */ `uniform float uFade,uOn; uniform vec3 uCamPos; uniform sampler2D tName; in vec3 vN,vC,vW; in vec2 vUv; flat in float vM;
    float grid(vec2 u,float s,float g){ vec2 p=u/s,w=fwidth(p); vec2 l=smoothstep(.5-g-w,.5-g+w,abs(fract(p)-.5)); return max(l.x,l.y)*(1.-smoothstep(.15,.5,max(w.x,w.y))); }
    void main(){ if(uFade<.999&&bay(gl_FragCoord.xy)>uFade) discard; vec3 n=normalize(vN), c=lin(vC), v=normalize(vW-uCamPos); int m=int(vM+.5); float id=.75; vec3 e;
      if(m==${M.ROADSIGN}){ c=texture(tName,vUv).rgb; c=lin(c); e=c*mix(1.,.95,uNight); }
      else if(m==${M.EMISSIVE}) e=c*1.12+.04;
      else { if(m==${M.TILE_SMALL}) c*=1.-.10*grid(vUv,.6,.02); else if(m==${M.PAVING}) c*=1.-.08*grid(vUv,1.2,.012);
        e=cel(c,n); if(m==${M.GLASS}){ float t=fract((vUv.x+vUv.y)*.35); float w=fwidth((vUv.x+vUv.y)*.35); e=mix(e,vec3(.93,.98,1.),(smoothstep(.12,.12+w,t)-smoothstep(.3,.3+w,t))*.55*(1.-smoothstep(.1,.4,w))); id=.4; } }
      float a=mix(.3,1.,uOn); oC=vec4(e*a,a); oN=vec4(n*.5+.5,id); }`,
  });
}
/** Far station markers: boxes that keep a minimum size on screen, plus their halo. */
export function markerMaterial(halo) {
  const inst = /* glsl */ `in vec4 aP,aE; in vec4 aT; uniform float uPx; uniform vec3 uCamPos; uniform mat3 uEye;`;
  return halo
    ? new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        uniforms: { ...X },
        vertexShader:
          inst +
          /* glsl */ `out vec2 vP; out vec4 vT; void main(){ float d=distance(aP.xyz,uCamPos), r=max(aE.z*1.7,15.*uPx*d)*aE.w; vP=position.xy*2.; vT=aT; vec3 w=aP.xyz+uEye*vec3(position.xy*2.*r,0.); w+=normalize(uCamPos-w)*min(aE.z,d*.2); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
        fragmentShader:
          HEAD +
          /* glsl */ `in vec2 vP; in vec4 vT; void main(){ float r=length(vP); if(r>1.) discard; float a=pow(1.-r,1.8)*mix(.42,.75,uNight)*vT.a; vec3 c=mix(lin(vT.rgb),vec3(1.),.35); oC=vec4(c*a,a); oN=vec4(0.); }`,
      })
    : new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: { ...X },
        vertexShader:
          inst +
          /* glsl */ `out vec3 vN,vL,vH; flat out vec4 vT; flat out float vK; void main(){ float d=distance(aP.xyz,uCamPos), m=uPx*d; vec3 h=max(aE.xyz,vec3(4.2,3.6,5.6)*m)*aE.w; float c=cos(aP.w),s=sin(aP.w); vec3 q=position*2.*h; vL=position*2.; vH=h/m; vec3 w=aP.xyz+vec3(q.x*c+q.z*s,q.y,-q.x*s+q.z*c); vN=vec3(normal.x*c+normal.z*s,normal.y,-normal.x*s+normal.z*c); vT=aT; vK=aE.w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
        fragmentShader:
          HEAD +
          /* glsl */ `in vec3 vN,vL,vH; flat in vec4 vT; flat in float vK; void main(){ if(vK<.999&&bay(gl_FragCoord.xy)>vK) discard; vec3 n=normalize(vN), c=lin(vT.rgb); vec3 q=(1.-abs(vL))*vH; // pixels to each face edge
        float e=abs(n.y)>.5?min(q.x,q.z):abs(vL.x)>.999?min(q.y,q.z):min(q.x,q.y); float k=smoothstep(1.1,2.1,e); vec3 a=mix(c,vec3(.97,.98,1.),k); a=cel(a,n)+mix(.06,.22,uNight); float o=mix(.35,1.,vT.a); oC=vec4(a*o,o); oN=vec4(n*.5+.5,.95); }`,
      });
}
/** City to blueprint, metro on top, city lines faintly over it. Output alpha = transition. */
export function compositeMaterial() {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tC: { value: null },
      tN: { value: null },
      tD: { value: null },
      tM: { value: null },
      tMN: { value: null },
      tMD: { value: null },
      tInk: { value: null },
      uInk: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uK: { value: 0 },
      uNear: { value: 1 },
      uFar: { value: 1 },
      uRev: { value: 1 },
      uCity: { value: 1 },
      uInv: { value: new THREE.Matrix3() },
      uTan: { value: new THREE.Vector2(1, 1) },
      uCam: G.uCamPos,
      uNight: G.uNight,
    },
    vertexShader: 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: /* glsl */ `precision highp float; layout(location=0) out vec4 oC; in vec2 vUv; uniform sampler2D tC,tN,tD,tM,tMN,tMD,tInk; uniform float uInk; uniform vec2 uRes,uTan; uniform float uK,uNear,uFar,uRev,uCity,uNight; uniform mat3 uInv; uniform vec3 uCam;
    float iz(float d){ return uRev>.5? d+uNear/(uFar-uNear) : 1.-d+uNear/(uFar-uNear); } // proportional to 1/z
    float zOf(float d){ return uNear*uFar/((uFar-uNear)*iz(d)); }
    vec3 toS(vec3 c){ c=max(c,0.); return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); }
    float ink(sampler2D D,sampler2D N,vec2 px,float t0,float t1){ float d0=texture(D,vUv).r; float e=max(abs(texture(D,vUv-vec2(px.x,0)).r+texture(D,vUv+vec2(px.x,0)).r-2.*d0),abs(texture(D,vUv-vec2(0,px.y)).r+texture(D,vUv+vec2(0,px.y)).r-2.*d0))/max(iz(d0),1e-9);
      vec4 n0=texture(N,vUv),n1=texture(N,vUv+vec2(px.x,0)),n2=texture(N,vUv+vec2(0,px.y)); float ne=max(length(n0.xyz-n1.xyz),length(n0.xyz-n2.xyz)),ie=max(abs(n0.w-n1.w),abs(n0.w-n2.w)); return max(smoothstep(t0,t1,e),max(smoothstep(.16,.42,ne)*.8,smoothstep(.04,.16,ie)*.6)); }
    void main(){ vec2 px=1./uRes; vec3 day=vec3(.925,.962,.992), ngt=vec3(.070,.125,.250); vec3 paper=mix(day,ngt,uNight), inkc=mix(vec3(.30,.49,.72),vec3(.46,.70,.96),uNight); vec3 bp=paper; float line=0., zc=1e9;
      vec3 ray=normalize(uInv*vec3((vUv*2.-1.)*uTan,-1.));
      if(uCity>.5){ float d0=texture(tD,vUv).r; zc=zOf(d0); vec3 col=toS(texture(tC,vUv).rgb); float lum=dot(col,vec3(.3,.55,.15)); bool sky=zc>uFar*.5;
        if(sky) bp=mix(paper,mix(vec3(.80,.89,.97),vec3(.05,.09,.19),uNight),smoothstep(-.02,.5,ray.y));
        else { vec3 n=normalize(uInv*(texture(tN,vUv).xyz*2.-1.)+1e-5); float up=smoothstep(.35,.8,n.y), s=.5+.5*dot(n,normalize(vec3(-.7,0.,.7)));
          vec3 wall=mix(vec3(.735,.835,.935),vec3(.865,.925,.978),s), wn=mix(vec3(.085,.155,.315),vec3(.120,.205,.390),s); wall=mix(wall,wn,uNight); bp=mix(wall,paper,up);
          bp*=mix(vec3(1.),clamp(col*1.15+.12,0.,1.),mix(.46,.0,uNight)); bp=mix(bp,bp*.8+vec3(.0,.03,.10),uNight*smoothstep(.02,.14,col.b-col.r)); float cz=zc*2.*uTan.y/uRes.y; vec3 w=uCam+ray*zc/max(.05,dot(ray,uInv*vec3(0.,0.,-1.)));
          float g=0.; if(up>.5&&w.y<260.){ float fw=max(.12,cz/max(.06,-ray.y)*.45); vec2 q=abs(fract(w.xz/500.+.5)-.5)*500.; g=(1.-smoothstep(fw*.6,fw*1.4,min(q.x,q.y)))*(1.-smoothstep(6.,30.,fw)); }
          line=uInk>0.? min(1.,textureLod(tInk,vUv,0.).r/uInk) : ink(tD,tN,px,.02,.06)*mix(1.,.16,smoothstep(250.,5000.,zc)); /* the anti-aliased ink of the main view when it is on */ bp=mix(bp,inkc,max(line*.62,g*.26)); bp=mix(bp,paper,.75*(1.-exp(-zc/26000.))); } }
      vec4 m=texture(tM,vUv); float zm=zOf(texture(tMD,vUv).r); vec3 c=bp;
      if(m.a>.002){ float a=min(1.,m.a); vec3 mc=m.rgb/max(m.a,1e-3); float ml=ink(tMD,tMN,px,.03,.09)*mix(1.,.0,smoothstep(120.,900.,zm)); mc=toS(mc); mc=mix(mc,mc*vec3(.42,.50,.70),ml*.6);
        float front=step(zc,zm); mc=mix(mc,bp,front*.10); mc=mix(mc,inkc,front*line*mix(.12,.24,smoothstep(150.,900.,zm))); c=mix(bp,mc,a); }
      oC=vec4(c,uK); }`,
  });
}
/** Render target of the metro scene (float depth: reversed z like the main view). */
export function makeTarget(w, h, samples) {
  const t = new THREE.WebGLRenderTarget(w, h, {
    count: 2,
    samples,
    type: THREE.HalfFloatType,
    depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType),
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
  });
  t.textures[1].type = THREE.UnsignedByteType;
  return t;
}
