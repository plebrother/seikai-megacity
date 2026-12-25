// 分区图: colours the finished picture by land use. A full-screen pass of its own: it reads the depth buffer, finds the map position of every
// pixel and looks the zone up in the raster, so ground, buildings and trees take the colour of the place they stand on and no geometry
// is added that could flicker. Borders are the smooth contours of a B-spline over the raster, about two pixels wide at any distance.
//   app.zones.warm()  builds the shader before the first use (called while the city loads)
//   app.zones.set(on, { instant })  toggle()  focus(zoneId | null)  at(x, z)  onChange(cb)  .on  .focused      Start with ?zones=1
// Off = the pass is not drawn and costs nothing.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { WORLD, ZONE_LIST, ZONES } from '../../core/constants.js';
import { zoneMap, hex } from '../ui/mapdata.js';
import { labels } from '../ui/labels.js';
import { places } from '../ui/places.js';
const IN = 1.3,
  OUT = 0.45,
  NZ = 32;
const FRAG = /* glsl */ `precision highp float; precision highp int; precision highp sampler2D;
layout(location=0) out vec4 oC; in vec2 vUv;
uniform sampler2D tDep,tCol,tZone,uTerrain; uniform float uNear,uFar,uRev,uNight,uOn,uWave,uFocus,uCell; uniform int uN; uniform vec2 uTan,uPx,uFrac,uCenter; uniform ivec2 uBase; uniform mat3 uRot; uniform vec3 uCam; uniform vec3 uCol[${NZ}];
float inv(vec2 p){ float d=textureLod(tDep,p,0.).r; return uRev>.5?(d*(uFar-uNear)+uNear)/(uNear*uFar):(uFar-d*(uFar-uNear))/(uNear*uFar); }
vec3 rel(vec2 p){ return uRot*(vec3((p*2.-1.)*uTan,-1.)/inv(p)); }
int zid(ivec2 q){ q+=uBase; return any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,ivec2(uN)))?0:int(texelFetch(tZone,q,0).r*255.+.5); }
vec4 paint(int z){ float w=z==0||z==${ZONES.WATER}?0.:1.; if(uFocus>=0.) w*=abs(float(z)-uFocus)<.5?1.18:.16; return vec4(uCol[z],1.)*w; } // premultiplied by its weight
void main(){
  float i0=inv(vUv),dist=1./i0; oC=vec4(0.,0.,0.,1.); if(dist>95000.) return;
  vec3 r=rel(vUv),w=r+uCam; if(max(abs(w.x),abs(w.z))>${WORLD.half}.) return;
  float up=w.y-textureLod(uTerrain,(w.xz+24025.)/48050.,0.).r,keep=1.-smoothstep(900.,1300.,up); if(keep<=0.) return; // clouds stay white
  // steps to the neighbour pixels on the same surface
  vec3 a=rel(vUv+vec2(uPx.x,0.))-r,b=r-rel(vUv-vec2(uPx.x,0.)),c=rel(vUv+vec2(0.,uPx.y))-r,d=r-rel(vUv-vec2(0.,uPx.y)),gx=dot(a,a)<dot(b,b)?a:b,gy=dot(c,c)<dot(d,d)?c:d; vec2 fx=gx.xz,fy=gy.xz;
  float flatness=smoothstep(.3,.55,abs(normalize(cross(gx,gy)).y)); // lines run over ground and roofs, not down the walls
  vec2 p=uFrac+r.xz/uCell,q=floor(p),f=p-q-.5; ivec2 k=ivec2(q); int z=zid(k); vec4 col=paint(z); float line=0.,edge=0.;
  int id[9]; bool same=true; for(int j=0;j<3;j++) for(int i=0;i<3;i++){ int n=zid(k+ivec2(i-1,j-1)); id[j*3+i]=n; same=same&&n==z; }
  if(!same){
    vec3 X=vec3(.5*(.5-f.x)*(.5-f.x),.75-f.x*f.x,.5*(.5+f.x)*(.5+f.x)),Y=vec3(.5*(.5-f.y)*(.5-f.y),.75-f.y*f.y,.5*(.5+f.y)*(.5+f.y)),dX=vec3(f.x-.5,-2.*f.x,f.x+.5),dY=vec3(f.y-.5,-2.*f.y,f.y+.5);
    vec3 s[9]; vec3 m1=vec3(0.),m2=vec3(0.); int z1=z,z2=-1;
    for(int i=0;i<9;i++){ s[i]=vec3(0.); bool first=true; for(int j=0;j<i;j++) if(id[j]==id[i]) first=false; if(!first) continue; for(int j=i;j<9;j++) if(id[j]==id[i]) s[i]+=vec3(X[j%3]*Y[j/3],dX[j%3]*Y[j/3],X[j%3]*dY[j/3]); if(s[i].x>m1.x){ m2=m1; z2=z1; m1=s[i]; z1=id[i]; } else if(s[i].x>m2.x){ m2=s[i]; z2=id[i]; } }
    vec2 g=(m1.yz-m2.yz)/uCell; float gl=max(length(g),1e-4),dd=(m1.x-m2.x)/gl; g/=gl; float fp=max(abs(dot(g,fx))+abs(dot(g,fy)),1e-3); z=z1; col=paint(z1);
    float hw=max(.55,fp*1.05); line=clamp((hw-dd)/fp+.5,0.,1.)*(1.-smoothstep(16.,44.,fp))*flatness; edge=1.-smoothstep(0.,16.,dd); if(z1==0||z2==0) line=0.;
    if(z1!=z2&&z2>=0) col=mix(col,paint(z2),clamp(.5-dd/fp,0.,.5)*(1.-line)); // anti-aliased where no line is drawn
  }
  float ft=length(fx)+length(fy); if(ft>uCell*.6){ vec2 M=dot(fx,fx)>dot(fy,fy)?fx:fy; vec4 t=vec4(0.); for(int i=0;i<6;i++) t+=paint(zid(ivec2(floor(uFrac+(r.xz+M*((float(i)+.5)/6.-.5))/uCell)))); col=mix(col,t/6.,smoothstep(uCell*.6,uCell*1.4,ft)); }
  float rd=distance(w.xz,uCenter),wave=1.-smoothstep(uWave*.82,uWave,rd),ring=smoothstep(uWave*.80,uWave*.95,rd)*wave*step(uWave,90000.);
  // colour of the zone in the light and shade of the scene
  vec3 h=textureLod(tCol,vUv,0.).rgb; float y=pow(clamp(dot(h,vec3(.25,.6,.15)),0.,1.3),.4545),light=mix(mix(.50,1.14,smoothstep(.12,1.02,y)),mix(.34,1.25,smoothstep(.0,.85,y)),uNight);
  float A=min(col.a,1.)*(.56+.16*edge+.18*ring)*wave*uOn*keep; vec3 C=col.a>0.?col.rgb/col.a:vec3(1.); C=C*light+.10*ring;
  float L=line*wave*uOn*keep*(uFocus>=0.?.55:1.)*.92; vec3 lc=mix(vec3(1.),vec3(.80,.90,1.),uNight);
  oC=vec4(mix(C*A,lc,L),(1.-A)*(1.-L));
}`;
export async function create(app) {
  let on = false,
    k = 0,
    wave = 0,
    last = 0,
    focus = null,
    mesh = null,
    map = null,
    loading = null,
    done = false;
  const cbs = [],
    tell = () => {
      for (const f of cbs)
        try {
          f(api);
        } catch (e) {
          console.error('[zones]', e);
        }
    },
    far = 1e5;
  const scene = new THREE.Scene(),
    cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    f = (v) => ({ value: v }),
    v2 = () => ({ value: new THREE.Vector2() }),
    rot = new THREE.Matrix3(),
    dir = new THREE.Vector3(),
    info = {};
  async function load() {
    map = await zoneMap(app);
    if (!map) return;
    const t = new THREE.DataTexture(map.ids, map.n, map.n, THREE.RedFormat, THREE.UnsignedByteType);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    const col = Array.from({ length: NZ }, () => new THREE.Vector3(1, 1, 1));
    for (const z of ZONE_LIST)
      col[z.id].set((z.color >> 16) / 255, ((z.color >> 8) & 255) / 255, (z.color & 255) / 255);
    const m = new THREE.ShaderMaterial({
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
      blendDstAlpha: THREE.OneFactor,
      uniforms: {
        tDep: f(null),
        tCol: f(null),
        tZone: f(t),
        uTerrain: G.uTerrain,
        uNight: G.uNight,
        uNear: f(1),
        uFar: f(1),
        uRev: f(1),
        uOn: f(1),
        uWave: f(0),
        uFocus: f(-1),
        uCell: f(WORLD.size / map.n),
        uN: f(map.n),
        uTan: v2(),
        uPx: v2(),
        uFrac: v2(),
        uCenter: v2(),
        uBase: f([0, 0]),
        uRot: f(rot),
        uCam: f(new THREE.Vector3()),
        uCol: f(col),
      },
    });
    mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const all = await places(app),
      lb = labels(app);
    lb.set(
      'districts',
      all
        .filter((p) => p.type === 'district')
        .map((p) => ({
          id: p.id,
          name: p.name,
          x: p.x,
          z: p.z,
          y:
            Math.max(0, app.coarse?.at(p.x, p.z) || 0) +
            (['CBD', 'RES_HIGH', 'VERTICAL'].some((q) => ZONES[q] === p.zone) ? 170 : 55),
          color: hex(ZONE_LIST[p.zone]?.color ?? 0x888888),
          near: 250,
          far: 26000,
          weight: 0.6 + p.r / 1800,
          style: 'area',
          data: p,
        })),
    );
    lb.toggle('districts', on);
  }
  function draw(c) {
    const p = app.pipe,
      rt = p.rt,
      u = mesh.material.uniforms,
      r = app.renderer,
      cell = u.uCell.value;
    if (!rt?.depthTexture) return;
    const tan = Math.tan((c.fov * Math.PI) / 360),
      px = (c.position.x + WORLD.half) / cell,
      pz = (c.position.z + WORLD.half) / cell;
    u.tDep.value = rt.depthTexture;
    u.tCol.value = rt.textures[0];
    u.uNear.value = c.near;
    u.uFar.value = c.far;
    u.uRev.value = p.rev === false ? 0 : 1;
    u.uTan.value.set(tan * c.aspect, tan);
    u.uPx.value.set(1 / rt.width, 1 / rt.height);
    u.uBase.value[0] = Math.floor(px);
    u.uBase.value[1] = Math.floor(pz);
    u.uFrac.value.set(px - Math.floor(px), pz - Math.floor(pz));
    u.uCam.value.copy(c.position);
    rot.setFromMatrix4(c.matrixWorld);
    u.uOn.value = k;
    u.uWave.value = wave;
    u.uFocus.value = focus ?? -1;
    const auto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(null);
    r.render(scene, cam);
    r.autoClear = auto;
  }
  const pipe = app.pipe,
    prev = pipe.render;
  pipe.render = function (s, c) {
    prev.call(this, s, c);
    if (k > 0 && mesh) draw(c);
  };
  /** Data and shader ahead of time: the pass is drawn once without effect, because the graphics driver finishes a program at its first draw only. */
  const get = () =>
    (loading ||= load()
      .catch((e) => {
        console.error('[zones]', e);
        map = null;
      })
      .finally(() => {
        done = true;
        tell();
      }));
  async function warm() {
    await get();
    if (!mesh || on) return;
    const r = app.renderer,
      t = r.getRenderTarget();
    r.setRenderTarget(null);
    r.compile(scene, cam);
    r.setRenderTarget(t);
    const p = r.properties.get(mesh.material).currentProgram;
    for (let i = 0; i < 1200 && p && !p.isReady(); i++) await new Promise((ok) => setTimeout(ok, 25));
    if (on || k > 0) return;
    k = 0;
    draw(app.camera);
  }
  const api = {
    warm,
    get on() {
      return on;
    },
    get focused() {
      return focus;
    },
    onChange(cb) {
      cbs.push(cb);
    },
    at: (x, z) => map?.at(x, z) ?? 0,
    get available() {
      return !done || !!map;
    },
    set(v, { instant = false } = {}) {
      v = !!v;
      if (v) get();
      if (v !== on) {
        on = v;
        if (v && k <= 0) {
          const c = app.camera;
          c.getWorldDirection(dir);
          const t = dir.y < -0.02 ? Math.min(12000, -c.position.y / dir.y) : 3000;
          info.x = c.position.x + dir.x * t;
          info.z = c.position.z + dir.z * t;
          wave = 0;
        }
        if (v && app.metro?.xray) app.metro.setXray(false);
        if (!v) focus = null;
        last = performance.now();
      }
      if (instant) {
        k = v ? 1 : 0;
        wave = far;
      }
      labels(app).toggle('districts', on);
      tell();
    },
    toggle() {
      api.set(!on);
    },
    focus(id) {
      focus = Number.isInteger(id) && id !== focus ? id : null;
      if (focus !== null && !on) api.set(true);
      tell();
      return focus;
    },
    pending: () => (on && (!done || (map && wave < far)) ? 1 : 0),
    update() {
      if (!on && k <= 0) return;
      const now = performance.now(),
        dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!mesh) return;
      mesh.material.uniforms.uCenter.value.set(info.x || 0, info.z || 0);
      if (on) {
        k = Math.min(1, k + dt * 5);
        if (wave < far) {
          info.t = wave === 0 ? 0 : info.t || 0;
          info.t += dt / IN;
          const q = info.t;
          wave = q >= 1 ? far : Math.max(1, 52000 * q * q * q + 5000 * q);
        }
      } else k = Math.max(0, k - dt / OUT);
    },
  };
  if (app.params.get('zones') === '1') api.set(true, { instant: true });
  return api;
}
