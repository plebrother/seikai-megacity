// Frame pipeline: shadow atlas -> scene (HDR colour + view normal / outline id, reversed float depth, MSAA) -> ink and contact
// shade -> bloom (evening, night) -> grade -> edge anti-aliasing. pipe.setQuality({...}) is the interface of the quality system.
import * as THREE from 'three';
import { G } from './globals.js';
import { Shadows } from './pipeline-shadows.js';
const HEAD = 'precision highp float; precision highp sampler2D; layout(location=0) out vec4 oC; in vec2 vUv;\n';
// 1/z is affine in the depth buffer value, so second differences of it vanish on every plane.
const DEPTH = /* glsl */ `uniform sampler2D tDep; uniform float uNear,uFar,uRev;
float inv(vec2 p){ float d=textureLod(tDep,p,0.).r; return uRev>.5? (d*(uFar-uNear)+uNear)/(uNear*uFar) : (uFar-d*(uFar-uNear))/(uNear*uFar); }
`;
// Ink. Normal and id come from the MSAA resolve, so the difference of two neighbours divided by the full step across the edge is the
// exact coverage of a line of uW pixels: anti-aliased and never doubled. Where normal and id do not change, a depth jump draws a
// one-sided line on the nearer surface. A line between two surfaces that both go on for less than 3 pixels is weak: lattices, railings
// and window frames keep their own colour in the distance. Every weight is a smooth function of what is on screen, a hard decision
// anywhere would make edges flip under the smallest camera move.
// Out: r ink, g contact shade, b weight of the final AA, a silhouettes and creases without id lines (for src/engine/flicker.js).
const INK =
  HEAD +
  DEPTH +
  /* glsl */ `
uniform sampler2D tNor; uniform vec2 uRes,uTan; uniform float uW,uPix,uAO,uOutline,uThin; uniform vec2 uInkFade;
vec4 N(vec2 p){ vec4 t=textureLod(tNor,p,0.); return vec4(t.xyz*2.-1.,t.w*3.); }
float line(vec4 n0,vec2 ax,out float F){
  vec4 n1=N(vUv+ax*uW),a=N(vUv-ax),b=N(vUv+ax*(uW+1.)); float D=length(n1-n0); F=max(D*.5,length(b-a));
  float th=min(length(N(vUv+ax*uW*3.6)-n0),length(N(vUv-ax*uW*2.6)-n1))/max(D,.08);
  return D/max(D+length(n0-a)+length(b-n1),1e-3)*mix(uThin,1.,smoothstep(.15,.75,th));
}
vec3 P(vec2 p){ return vec3((p*2.-1.)*uTan,-1.)/inv(p); }
void main(){
  vec2 px=1./uRes,X=vec2(px.x,0.),Y=vec2(0.,px.y); float iw=floor(uW+.5); vec4 n0=N(vUv); float i0=inv(vUv);
  float l=inv(vUv-X*iw),r=inv(vUv+X*iw),u=inv(vUv+Y*iw),d=inv(vUv-Y*iw),im=max(i0,max(max(l,r),max(u,d))),z=1./im;
  float Fx,Fy,kx=line(n0,X,Fx),ky=line(n0,Y,Fy),gx=smoothstep(.30,.62,Fx),gy=smoothstep(.30,.62,Fy),F=max(Fx,Fy);
  vec2 e=vec2(2.*i0-l-r,2.*i0-u-d)/im; float t0=max(.008,uPix*9.); vec2 A=i0-vec2(l,u),B=i0-vec2(r,d),thin=min(A,B)/max(max(A,B),1e-9);
  vec2 kd=smoothstep(vec2(t0),vec2(t0*2.2),e),wt=1.-smoothstep(vec2(.4),vec2(.8),thin)*kd; kd*=wt.x*wt.y; // wires and poles of one pixel get no ink, not even at the ends of a run
  float k=min(1.,max(kx*gx,ky*gy)+max(kd.x,kd.y)*(1.-max(gx,gy))),fade=1.-smoothstep(uInkFade.x,uInkFade.y,z);
  float dk=smoothstep(t0,t0*2.,max(abs(e.x),abs(e.y))),edge=smoothstep(.02,.35,max(k,max(smoothstep(.12,.5,F),dk)));
  vec3 cx=N(vUv+X).xyz-N(vUv-X).xyz,cy=N(vUv+Y).xyz-N(vUv-Y).xyz; float sil=max(dk,smoothstep(.02,.2,max(dot(cx,cx),dot(cy,cy))));
  float ao=0.;
  if(uAO>0.&&i0*uFar>1.5){
    float z0=1./i0,rp=.030*uRes.y,R=rp*uPix*z0; vec3 p=P(vUv),n=normalize(n0.xyz); ivec2 q=ivec2(gl_FragCoord.xy)&3; float a=float((q.x*7+q.y*5+(q.x^q.y)*3)&15)*.3926991,s=0.;
    for(int i=0;i<8;i++){ float f=(float(i)+.5+.5*fract(a*.731))/8.,th=a+float(i)*2.399963; vec3 v=P(vUv+vec2(cos(th),sin(th))*f*rp*px)-p; float q2=dot(v,v),c=max(0.,dot(v,n)-.0012*z0-.02*R); s+=c*R/(q2+.02*R*R)*max(0.,1.-q2/(R*R*1.6)); }
    ao=clamp(s/8.*1.5,0.,1.)*uAO*exp(-z0/8000.);
  }
  oC=vec4(k*fade*uOutline,ao,edge,sil);
}`;
// Bloom: dual filter (Kawase). Only what is brighter than a lit wall can be passes the first step.
const DOWN =
  HEAD +
  /* glsl */ `uniform sampler2D tA; uniform vec2 uP; uniform float uThr;
vec3 S(vec2 p){ vec3 c=min(textureLod(tA,p,0.).rgb,vec3(4.)); if(uThr>0.){ float m=max(c.r,max(c.g,c.b)); c*=smoothstep(uThr,uThr*1.5,m)*(m-uThr*.8)/max(m,1e-3); } return c; }
void main(){ oC=vec4((S(vUv)*4.+S(vUv+uP)+S(vUv-uP)+S(vUv+vec2(uP.x,-uP.y))+S(vUv+vec2(-uP.x,uP.y)))/8.,1.); }`;
const UP =
  HEAD +
  /* glsl */ `uniform sampler2D tA,tB; uniform vec2 uP; uniform float uK;
vec3 S(vec2 o){ return textureLod(tA,vUv+o*uP,0.).rgb; }
void main(){ vec3 c=S(vec2(-2,0))+S(vec2(2,0))+S(vec2(0,2))+S(vec2(0,-2))+2.*(S(vec2(1,1))+S(vec2(-1,1))+S(vec2(1,-1))+S(vec2(-1,-1))); oC=vec4(textureLod(tB,vUv,0.).rgb+c/12.*uK,1.); }`;
const GRADE =
  HEAD +
  /* glsl */ `uniform sampler2D tCol,tInk,tBloom; uniform vec2 uRes; uniform float uBloom,uNight,uAO;
vec3 toS(vec3 c){ return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)); }
void main(){
  vec2 px=1./uRes; vec3 c=textureLod(tCol,vUv,0.).rgb,k=textureLod(tInk,vUv,0.).rgb;
  if(uAO>0.){ float a=textureLod(tInk,vUv+px*vec2(-1.5,-.5),0.).g+textureLod(tInk,vUv+px*vec2(.5,-1.5),0.).g+textureLod(tInk,vUv+px*vec2(1.5,.5),0.).g+textureLod(tInk,vUv+px*vec2(-.5,1.5),0.).g; a*=.25; c*=mix(vec3(1.),vec3(.50,.58,.76),a); }
  c*=mix(vec3(1.),vec3(.22,.28,.46),k.r*.80);
  if(uBloom>0.) c+=textureLod(tBloom,vUv,0.).rgb*uBloom;
  float y=dot(c,vec3(.2126,.7152,.0722)); c=max(mix(vec3(y),c,mix(1.13,1.32,uNight)),0.);          // clean saturation
  c=mix(c,y*vec3(.50,.82,2.25),uNight*.50*(1.-smoothstep(.10,.42,y))*(1.-smoothstep(.85,1.35,c.r/max(c.b,1e-3)))); // night: what no lamp reaches turns blue, warm light stays warm
  float m=max(c.r,max(c.g,c.b)); if(m>.80){ float t=.80+.20*(1.-exp(-(m-.80)*3.2)); c=mix(c*(t/m),vec3(t),.22*smoothstep(1.1,3.2,m)); } // soft shoulder that keeps the hue of lights
  vec3 s=clamp(toS(c),0.,1.); s=clamp(s+s*s*(s-.92)*mix(.28,.12,uNight),0.,1.);                              // deeper middle tones, clean whites
  s+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;
  oC=vec4(s,k.b);
}`;
// Edge anti-aliasing after the ink (FXAA style search along the edge), only where geometry has an edge: textures stay crisp.
const AA =
  HEAD +
  /* glsl */ `uniform sampler2D tA; uniform vec2 uRes;
float L(vec2 p){ return dot(textureLod(tA,p,0.).rgb,vec3(.299,.587,.114)); }
void main(){
  vec2 p=1./uRes; vec4 c=textureLod(tA,vUv,0.); oC=vec4(c.rgb,1.);
  float g=max(c.a,max(max(textureLod(tA,vUv+p,0.).a,textureLod(tA,vUv-p,0.).a),max(textureLod(tA,vUv+vec2(p.x,-p.y),0.).a,textureLod(tA,vUv+vec2(-p.x,p.y),0.).a))); if(g<.01) return;
  float m=dot(c.rgb,vec3(.299,.587,.114)),n=L(vUv+vec2(0,p.y)),s=L(vUv-vec2(0,p.y)),e=L(vUv+vec2(p.x,0)),w=L(vUv-vec2(p.x,0)),hi=max(m,max(max(n,s),max(e,w))),lo=min(m,min(min(n,s),min(e,w))),rg=hi-lo;
  g*=smoothstep(.6,1.6,rg/max(.05,hi*.11)); if(g<.01) return;
  float ne=L(vUv+p),sw=L(vUv-p),se=L(vUv+vec2(p.x,-p.y)),nw=L(vUv+vec2(-p.x,p.y));
  float eh=abs(nw+sw-2.*w)+2.*abs(n+s-2.*m)+abs(ne+se-2.*e),ev=abs(nw+ne-2.*n)+2.*abs(w+e-2.*m)+abs(sw+se-2.*s); bool H=eh>=ev;
  float a=H?s:w,b=H?n:e,ga=abs(a-m),gb=abs(b-m); vec2 st=H?vec2(0,p.y):vec2(p.x,0); bool A=ga>=gb; float gs=.25*max(ga,gb),la=.5*((A?a:b)+m); if(A) st=-st;
  vec2 q=vUv+st*.5,dx=H?vec2(p.x,0):vec2(0,p.y),q1=q-dx,q2=q+dx; float l1=L(q1)-la,l2=L(q2)-la; bool r1=abs(l1)>=gs,r2=abs(l2)>=gs;
  const float Q[8]=float[8](1.,1.,1.,1.5,2.,2.,4.,8.);
  for(int i=0;i<8&&!(r1&&r2);i++){ if(!r1){ q1-=dx*Q[i]; l1=L(q1)-la; r1=abs(l1)>=gs; } if(!r2){ q2+=dx*Q[i]; l2=L(q2)-la; r2=abs(l2)>=gs; } }
  float d1=H?vUv.x-q1.x:vUv.y-q1.y,d2=H?q2.x-vUv.x:q2.y-vUv.y,o=.5-min(d1,d2)/(d1+d2); bool ok=((d1<d2?l1:l2)<0.)!=(m<la); o=ok?o:0.;
  float av=(2.*(n+s+e+w)+ne+nw+se+sw)/12.,sp=clamp(abs(av-m)/rg,0.,1.); sp=sp*sp*(3.-2.*sp); o=max(o,sp*sp*.45);
  oC.rgb=textureLod(tA,vUv+st*o*g,0.).rgb;
}`;
const VERT = 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const num = (v) => (v === true ? 1 : v === false ? 0 : +v);

/** Section timer on EXT_disjoint_timer_query_webgl2. pipe.gpu = { shadow, scene, post } in ms (smoothed) while pipe.timing is on. */
class GpuTimer {
  constructor(gl) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.free = [];
    this.wait = [];
    this.ms = {};
  }
  begin(k) {
    if (!this.ext || this.cur || this.wait.length > 24) return;
    const q = this.free.pop() || this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.cur = [k, q];
  }
  end() {
    if (!this.cur) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.wait.push(this.cur);
    this.cur = null;
  }
  poll() {
    const gl = this.gl;
    if (!this.wait.length) return;
    const bad = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.wait.length && gl.getQueryParameter(this.wait[0][1], gl.QUERY_RESULT_AVAILABLE)) {
      const [k, q] = this.wait.shift(),
        t = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      if (!bad) this.ms[k] = this.ms[k] === undefined ? t : this.ms[k] * 0.9 + t * 0.1;
      this.free.push(q);
    }
  }
}

export class Pipeline {
  constructor(renderer) {
    this.r = renderer;
    this.rev = renderer.state.buffers.depth.getReversed();
    this.shadows = true;
    this.timing = false;
    this.timer = new GpuTimer(renderer.getContext());
    this.gpu = this.timer.ms;
    this.sh = new Shadows(renderer, this.rev);
    this.quality = { samples: 4, shadowSize: 2048, shadowDistance: 3200, bloom: 1, ao: 1, aa: 1, outline: 1 };
    const tex = () => ({ value: null }),
      f = (x) => ({ value: x }),
      v2 = () => ({ value: new THREE.Vector2() });
    const mk = (fragmentShader, uniforms) =>
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
        vertexShader: VERT,
        fragmentShader,
        uniforms,
      });
    this.m = {
      ink: mk(INK, {
        tNor: tex(),
        tDep: tex(),
        uRes: G.uRes,
        uTan: v2(),
        uNear: f(1),
        uFar: f(1),
        uRev: f(this.rev ? 1 : 0),
        uW: f(1),
        uPix: G.uPix,
        uAO: f(1),
        uOutline: f(1),
        uThin: f(0.4),
        uInkFade: { value: new THREE.Vector2(1500, 6000) },
      }),
      down: mk(DOWN, { tA: tex(), uP: v2(), uThr: f(0) }),
      up: mk(UP, { tA: tex(), tB: tex(), uP: v2(), uK: f(1) }),
      grade: mk(GRADE, {
        tCol: tex(),
        tInk: tex(),
        tBloom: tex(),
        uRes: G.uRes,
        uBloom: f(0),
        uNight: G.uNight,
        uAO: f(1),
      }),
      aa: mk(AA, { tA: tex(), uRes: G.uRes }),
    };
    this.fs = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.m.grade);
    this.quad.frustumCulled = false;
    this.fs.add(this.quad);
    this.fc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.sh.resize(this.quality.shadowSize, this.quality.shadowDistance);
  }
  get samples() {
    return this.quality.samples;
  }
  /** All keys optional: samples 0|2|4|8, shadowSize per cascade, shadowDistance in m (0 = off), bloom, ao, outline 0..1, aa 0|1. */
  setQuality(q = {}) {
    const o = this.quality,
      n = { ...o };
    for (const k of Object.keys(o)) if (q[k] !== undefined && Number.isFinite(num(q[k]))) n[k] = num(q[k]);
    n.samples = Math.max(0, Math.min(this.r.capabilities.maxSamples || 4, Math.round(n.samples)));
    n.shadowSize = Math.max(
      256,
      Math.min((this.r.capabilities.maxTextureSize || 8192) / 3, 2 ** Math.round(Math.log2(Math.max(1, n.shadowSize)))),
    );
    this.quality = n;
    if (n.shadowSize !== o.shadowSize || n.shadowDistance !== o.shadowDistance)
      this.sh.resize(n.shadowSize, n.shadowDistance);
    if (this.w && n.samples !== o.samples) this.setSize(this.w, this.h);
    return n;
  }
  setSize(w, h) {
    this.w = w;
    this.h = h;
    G.uRes.value.set(w, h);
    for (const t of [this.rt, this.ink, this.ldr, ...(this.bl || []).flatMap((b) => [b, b.up])]) {
      t?.depthTexture?.dispose();
      t?.dispose();
    }
    const dt = new THREE.DepthTexture(w, h, THREE.FloatType),
      N = THREE.NearestFilter,
      L = THREE.LinearFilter; // 32 bit float: with reversed z this is what removes z fighting
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      count: 2,
      samples: this.quality.samples,
      type: THREE.HalfFloatType,
      depthTexture: dt,
      minFilter: N,
      magFilter: N,
      generateMipmaps: false,
    });
    this.rt.textures[1].type = THREE.UnsignedByteType;
    this.rt.textures[1].minFilter = this.rt.textures[1].magFilter = L; // filtered: outlines of fractional width
    const mk = (a, b, type) =>
      new THREE.WebGLRenderTarget(Math.max(1, a), Math.max(1, b), {
        type,
        depthBuffer: false,
        minFilter: L,
        magFilter: L,
        generateMipmaps: false,
      });
    this.ink = mk(w, h, THREE.UnsignedByteType);
    this.ldr = mk(w, h, THREE.UnsignedByteType);
    this.bl = null;
    const m = this.m;
    m.ink.uniforms.tNor.value = this.rt.textures[1];
    m.ink.uniforms.tDep.value = dt;
    m.grade.uniforms.tCol.value = this.rt.textures[0];
    m.grade.uniforms.tInk.value = this.ink.texture;
    m.aa.uniforms.tA.value = this.ldr.texture;
  }
  pass(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.fs, this.fc);
  }
  bloom(k) {
    const m = this.m,
      D = m.down.uniforms,
      U = m.up.uniforms;
    if (!this.bl) {
      this.bl = [];
      let w = this.w,
        h = this.h;
      for (let i = 0; i < 5; i++) {
        w = Math.max(2, w >> 1);
        h = Math.max(2, h >> 1);
        this.bl.push(
          new THREE.WebGLRenderTarget(w, h, {
            type: THREE.HalfFloatType,
            depthBuffer: false,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            generateMipmaps: false,
          }),
        );
        if (i && i < 4) this.bl[i].up = this.bl[i].clone();
      }
    }
    const b = this.bl;
    let src = this.rt.textures[0],
      sw = this.w,
      sh = this.h;
    D.uThr.value = 1.15 - 0.35 * G.uNight.value;
    for (const t of b) {
      D.tA.value = src;
      D.uP.value.set(1 / sw, 1 / sh);
      this.pass(m.down, t);
      D.uThr.value = 0;
      src = t.texture;
      sw = t.width;
      sh = t.height;
    }
    let up = b[4];
    for (let i = 3; i > 0; i--) {
      U.tA.value = up.texture;
      U.tB.value = b[i].texture;
      U.uP.value.set(0.5 / up.width, 0.5 / up.height);
      U.uK.value = 0.9;
      this.pass(m.up, b[i].up);
      up = b[i].up;
    }
    m.grade.uniforms.tBloom.value = up.texture;
    m.grade.uniforms.uBloom.value = k;
  }
  render(scene, cam) {
    const r = this.r,
      q = this.quality,
      m = this.m,
      T = this.timing ? this.timer : null,
      auto = r.autoClear,
      tan = Math.tan((cam.fov * Math.PI) / 360);
    r.autoClear = false;
    const au = scene.matrixWorldAutoUpdate;
    if (au) scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;
    cam.updateMatrixWorld();
    G.uCamPos.value.copy(cam.position);
    G.uPix.value = (2 * tan) / this.h;
    const sh = this.shadows && q.shadowDistance > 0;
    G.uShadowOn.value = sh ? (q.shadowSize > 1500 ? 2 : 1) : 0;
    if (sh) {
      T?.begin('shadow');
      this.sh.update(scene, cam);
      T?.end();
    }
    T?.begin('scene');
    r.setRenderTarget(this.rt);
    r.clear(true, true, false);
    r.render(scene, cam);
    T?.end();
    scene.matrixWorldAutoUpdate = au;
    T?.begin('post');
    const u = m.ink.uniforms,
      ow = this.h / 1080;
    u.uNear.value = cam.near;
    u.uFar.value = cam.far;
    u.uTan.value.set(tan * cam.aspect, tan);
    u.uW.value = Math.max(1, Math.min(3, ow));
    u.uOutline.value = q.outline * Math.min(1, 0.4 + 0.6 * ow);
    u.uAO.value = m.grade.uniforms.uAO.value = q.ao;
    this.pass(m.ink, this.ink);
    const glow = q.bloom * Math.min(1, G.uLamp.value * 1.5);
    if (glow > 0.01) this.bloom(glow * 0.36);
    else m.grade.uniforms.uBloom.value = 0;
    this.pass(m.grade, q.aa ? this.ldr : null);
    if (q.aa) this.pass(m.aa, null);
    T?.end();
    T?.poll();
    r.setRenderTarget(null);
    r.autoClear = auto;
  }
}
