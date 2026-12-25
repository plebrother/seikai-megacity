// What the weather does to the ground: a full-screen pass over the finished picture that darkens and mirrors wet paving and lays snow on everything that
// faces up. It adds no geometry, so nothing can flicker, and is not drawn at all when the ground is dry. RoofMap knows what is under a roof.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
const SIZE = 64,
  PX = 512;
/** Height of the topmost surface in a 64 m square around the camera, drawn from above when the camera has moved on. */
export class RoofMap {
  constructor(app) {
    this.app = app;
    this.dirty = true;
    this.age = 9;
    this.x = 1e9;
    this.z = 1e9;
    this.uniforms = { uRoof: { value: null }, uRoofXf: { value: new THREE.Vector4(0, 0, 1 / SIZE, 0) } };
  }
  init() {
    this.rt = new THREE.WebGLRenderTarget(PX, PX, {
      type: THREE.FloatType,
      format: THREE.RedFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
    });
    this.uniforms.uRoof.value = this.rt.texture;
    this.cam = new THREE.OrthographicCamera(-SIZE / 2, SIZE / 2, SIZE / 2, -SIZE / 2, 1, 2400);
    this.cam.up.set(0, 0, -1);
    this.cam.layers.set(1);
    this.black = new THREE.Color(0, 0, 0);
    this.old = new THREE.Color();
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      blending: THREE.NoBlending,
      vertexShader:
        'out float vY; void main(){ vec4 p=vec4(position,1.);\n#ifdef USE_INSTANCING\np=instanceMatrix*p;\n#endif\np=modelMatrix*p; vY=p.y; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader:
        'precision highp float; layout(location=0) out vec4 o; in float vY; void main(){ o=vec4(vY,0.,0.,1.); }',
    });
  }
  update(dt) {
    const c = this.app.camera.position,
      U = this.uniforms.uRoofXf.value;
    this.age += dt;
    const moved = Math.hypot(c.x - this.x, c.z - this.z);
    if (c.y - this.app.ground(c.x, c.z) < 160 && (moved > 7 || (this.age > 0.5 && this.dirty) || this.age > 3)) {
      if (!this.rt) this.init();
      const r = this.app.renderer,
        s = this.app.scene,
        k = this.cam,
        m = s.overrideMaterial,
        a = r.autoClear,
        t = r.getRenderTarget(),
        al = r.getClearAlpha();
      r.getClearColor(this.old);
      const q = PX / SIZE;
      this.x = Math.round(c.x * q) / q;
      this.z = Math.round(c.z * q) / q;
      this.age = 0;
      this.dirty = false;
      k.position.set(this.x, c.y + 1200, this.z);
      k.lookAt(this.x, c.y, this.z); // whole texels: the picture of a roof never crawls
      k.updateMatrixWorld();
      s.overrideMaterial = this.mat;
      r.autoClear = true;
      r.setClearColor(this.black, 0);
      r.setRenderTarget(this.rt);
      try {
        r.render(s, k);
      } finally {
        s.overrideMaterial = m;
        r.autoClear = a;
        r.setRenderTarget(t);
        r.setClearColor(this.old, al);
      }
    }
    U.x = this.x - c.x;
    U.y = this.z - c.z; // relative to the camera
  }
}
const FRAG = /* glsl */ `precision highp float; precision highp sampler2D; layout(location=0) out vec4 oC; in vec2 vUv; ${UNIFORMS}${FUNCS}
uniform sampler2D tDep,tCol,tNor,uRoof; uniform vec4 uRoofXf; uniform float uNear,uFar,uRev,uCover,uRain,uW; uniform vec2 uTan; uniform mat3 uRot;
float inv(vec2 p){ float d=textureLod(tDep,p,0.).r; return uRev>.5?(d*(uFar-uNear)+uNear)/(uNear*uFar):(uFar-d*(uFar-uNear))/(uNear*uFar); }
vec3 disp(vec3 c){ return pow(clamp(c,0.,1.),vec3(1./2.2)); }
// what the ground mirrors: a short walk through the depth buffer, otherwise sky
vec3 mirror(vec3 vp,vec3 vr,vec3 wr){
  vec3 c=skyColor(vec3(wr.x,max(wr.y,.02),wr.z)); float a=0.,s=.35; vec2 uv; if(vr.z<.9) for(int i=0;i<15;i++){
    float s0=s; s*=1.5; vec3 p=vp+vr*s; if(p.z>-.2) break; uv=p.xy/(-p.z*uTan)*.5+.5; if(uv.x<0.||uv.x>1.||uv.y>1.||uv.y<0.) break; float dz=-p.z*inv(uv)-1.;
    if(dz>0.){ float lo=s0,hi=s; for(int j=0;j<5;j++){ float m=(lo+hi)*.5; p=vp+vr*m; uv=p.xy/(-p.z*uTan)*.5+.5; if(-p.z*inv(uv)>1.) hi=m; else lo=m; } p=vp+vr*hi; uv=p.xy/(-p.z*uTan)*.5+.5; float t=-p.z-1./inv(uv); a=1.-smoothstep(.12,.5,t/hi); break; }
  }
  if(a>0.){ vec2 e=smoothstep(vec2(0.),vec2(.08),uv)*smoothstep(vec2(0.),vec2(.08),1.-uv); c=mix(c,textureLod(tCol,uv,0.).rgb,a*e.x*e.y); } return c;
}
void main(){
  oC=vec4(0.,0.,0.,1.); float dist=1./inv(vUv); if(dist>14000.) return; vec3 vn=textureLod(tNor,vUv,0.).xyz*2.-1.; float nl=length(vn); if(nl<.5) return; vn/=nl; vec3 wn=uRot*vn,vp=vec3((vUv*2.-1.)*uTan,-1.)*dist,r=uRot*vp,w=r+uCamPos;
  vec3 h=textureLod(tCol,vUv,0.).rgb/mix(vec3(1.),uShadeCol/max(uShadeCol.b,.01),uNight); float b=max(h.b,.001),water=max((1.-smoothstep(.10,.22,h.r/b))*smoothstep(.95,.99,wn.y),step(skGround(w.xz),-.6)*step(w.y,.8)*step(.9,wn.y));
  vec2 q=(r.xz-uRoofXf.xy)*uRoofXf.z; float e=max(abs(q.x),abs(q.y)),open=1.; if(e<.5&&uRoofXf.w>.5){ float t=0.; for(int j=0;j<2;j++) for(int i=0;i<2;i++) t+=step(textureLod(uRoof,vec2(q.x,-q.y)+.5+(vec2(i,j)-.5)*.012,0.).r,w.y+1.6)*.25; open=mix(t,1.,smoothstep(.38,.5,e)); } if(open*(1.-water)<=0.) return; open*=1.-water;
  vec3 V=normalize(r),A=vec3(0.); float M=1.;
  if(uW>0.){
    float up=smoothstep(.75,.95,wn.y)*open*uW*exp(-dist/3500.),paved=up*smoothstep(.62,.78,h.r/max(h.g,.001)); M*=1.-.09*up-.20*paved;
    float nr=1.-smoothstep(140.,420.,dist),pud=smoothstep(.50,.66,vnoise(w.xz*.23)*.8+vnoise(w.xz*.8)*.2)*nr; vec2 j=vec2(vnoise(w.xz*2.6+uTime*.9),vnoise(w.xz*2.6+vec2(37.,-uTime*.9)))-.5; vec3 n=normalize(vec3(0.,1.,0.)+vec3(j.x,0.,j.y)*(.018+.022*uRain)*(1.-smoothstep(8.,45.,dist)));
    float F=.05+.95*pow(1.-clamp(-dot(V,n),0.,1.),5.),k=paved*min(mix(.06+.44*F,.13+.62*F,pud),.60)*(.35+.65*nr); if(k>.004){ vec3 wr=reflect(V,n); A=disp(nr>0.?mirror(vp,wr*uRot,wr):skyColor(vec3(wr.x,max(wr.y,.02),wr.z)))*k; M*=1.-k; }
  }
  if(uCover>0.){
    float nz=vnoise(w.xz*.9)*.5+vnoise(w.xz*.13+9.)*.5; nz=mix(.5,nz,1.-smoothstep(300.,1500.,dist)); float a=smoothstep(.42,.72,wn.y)*open*smoothstep(1.-uCover*1.3,1.3-uCover*1.3,nz*.6+.2)*.84*exp(-dist/9000.),y=dot(disp(textureLod(tCol,vUv,0.).rgb),vec3(.3,.55,.15));
    vec3 c=disp(mix(uShadeCol*1.12,uSunCol*.78+uShadeCol*.34,smoothstep(.50,.78,y/max(dot(disp(uSunCol),vec3(.3,.55,.15)),.05)))*(.86+.10*nz)); A=mix(A,c,a); M*=1.-a;
  }
  oC=vec4(A,M);
}`;
export class WeatherGround {
  constructor(app, roof) {
    this.app = app;
    this.roof = roof;
    this.wet = this.cover = this.rain = 0;
    const pipe = app.pipe,
      me = this;
    if (!pipe) return;
    const prev = pipe.render;
    pipe.render = function (s, c) {
      prev.call(this, s, c);
      if (me.wet > 0.004 || me.cover > 0.004) me.draw(c);
    };
  }
  init() {
    const f = (value) => ({ value });
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.SrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor, // the canvas stays opaque
      uniforms: {
        ...G,
        ...this.roof.uniforms,
        tDep: f(null),
        tCol: f(null),
        tNor: f(null),
        uNear: f(1),
        uFar: f(1),
        uRev: f(1),
        uCover: f(0),
        uRain: f(0),
        uW: f(0),
        uTan: { value: new THREE.Vector2() },
        uRot: { value: new THREE.Matrix3() },
      },
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    q.frustumCulled = false;
    this.scene.add(q);
  }
  draw(c) {
    const p = this.app.pipe,
      rt = p.rt;
    if (!rt?.depthTexture) return;
    if (!this.mat) this.init();
    const u = this.mat.uniforms,
      r = this.app.renderer,
      tan = Math.tan((c.fov * Math.PI) / 360);
    u.tDep.value = rt.depthTexture;
    u.tCol.value = rt.textures[0];
    u.tNor.value = rt.textures[1];
    u.uNear.value = c.near;
    u.uFar.value = c.far;
    u.uRev.value = p.rev === false ? 0 : 1;
    u.uTan.value.set(tan * c.aspect, tan);
    u.uRot.value.setFromMatrix4(c.matrixWorld);
    u.uW.value = this.wet;
    u.uCover.value = this.cover;
    u.uRain.value = this.rain;
    const x = u.uRoofXf.value;
    x.w = this.roof.rt && this.rain + this.cover > 0.004 ? 1 : 0;
    const a = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(null);
    r.render(this.scene, this.cam);
    r.autoClear = a;
  }
}
