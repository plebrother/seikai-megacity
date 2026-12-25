// The uber material of the city. The patterns are in facades.glsl.js.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS, FADE } from './common.glsl.js';
import { FACADES, TABLE } from './facades.glsl.js';
import { makeScreenAtlas } from './signs.js';

const table = new THREE.DataTexture(TABLE.data, TABLE.w, TABLE.h, THREE.RGBAFormat, THREE.FloatType);
table.needsUpdate = true;
G.uMatTab = { value: table };
G.uMsaa = { value: 4 };

export const CITY_VERT = /* glsl */ `
in vec4 aCol; in vec4 aMat;
out vec3 vVP, vWP, vVN, vWN; out vec4 vCol; out vec2 vUv; flat out vec4 vMat; flat out float vIns;
void main(){
  mat4 im=mat4(1.);
  #ifdef USE_INSTANCING
  im=instanceMatrix;
  #endif
  vec4 lp=im*vec4(position,1.); vec3 ln=mat3(im)*normal;
  vec4 mv=modelViewMatrix*lp; vVP=mv.xyz; vWP=(modelMatrix*lp).xyz; vWN=normalize(mat3(modelMatrix)*ln); vVN=normalize(mat3(modelViewMatrix)*ln);
  vCol=aCol; vMat=aMat; vUv=uv; vIns=0.; vec3 ic=vec3(1.);
  #ifdef USE_INSTANCING_COLOR
  ic=instanceColor;
  #endif
  #ifdef USE_INSTANCING
  vIns=fract(length(instanceMatrix[0].xyz)*7.31+dot(ic,vec3(3.1,5.3,7.7))); // from size and tint, never from the position: it must not change while an object moves
  #endif
  #ifdef USE_INSTANCING_COLOR
  if(vCol.a>.998) vCol.rgb*=instanceColor; // vertex alpha 254 = keeps its own colour (glass, wheels, lamps of vehicles)
  #endif
  gl_Position=projectionMatrix*mv;
}`;
export const CITY_FRAG = /* glsl */ `
precision highp float; precision highp int;
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal;
${UNIFORMS}${FUNCS}${FADE}
uniform sampler2D uSigns, uRoadSigns; uniform float uMsaa;
in vec3 vVP, vWP, vVN, vWN; in vec4 vCol; in vec2 vUv; flat in vec4 vMat; flat in float vIns;
${FACADES}
void main(){
  fadeTest();
  vec3 wn=normalize(vWN), vn=normalize(vVN), V=normalize(vVP*mat3(viewMatrix)); // from the view position: exact far from the origin too
  Surf s; s.alb=toLin(vCol.rgb); s.emi=vec3(0.); s.refl=0.; s.line=1.;
  surface(s,int(vMat.x+.5),vUv,vMat.yzw+vec3(0.,0.,floor(vIns*64.)),wn,V);
  if(s.a<.04||(uMsaa<.5&&s.a<=bayer(gl_FragCoord.xy))) discard;
  vec3 c=toonLight(s.alb,wn,vn,vVP); c-=s.sh*max(c/max(s.alb,vec3(1e-3))-uShadeCol*.96,0.); // painted shadow turns light into shade, shade stays
  if(s.refl>.004) c+=mirror(reflect(V,s.rn))*s.refl;
  c+=s.emi; c=aerial(c,vVP,V);
  oColor=vec4(c,s.a); oNormal=vec4(vn*.5+.5,s.line*(.35+.65*fract(vMat.w*.0137+vIns)));
}`;
/**
 * The coverage of mesh and lattice goes to the MSAA samples, so fences turn translucent with distance instead of sparkling. Without
 * MSAA a fixed screen door takes over. All uniforms are in G: materials derived from this one only have to pass on `...G`.
 */
export function makeCityMaterial(extra = {}) {
  G.uScreens ??= { value: makeScreenAtlas() };
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: CITY_VERT,
    fragmentShader: CITY_FRAG,
    uniforms: { ...G, uFade: { value: 1 } },
    alphaToCoverage: true,
    ...extra,
  });
  m.onBeforeRender = (r) => {
    G.uMsaa.value = r.getRenderTarget()?.samples ?? 0;
  };
  return m;
}
/** BufferGeometry from MeshBuilder.finish() output. */
export function toGeometry(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 4, true));
  g.setAttribute('aCol', new THREE.BufferAttribute(m.col, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute('aMat', new THREE.BufferAttribute(m.mat, 4, false));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  const b = m.box;
  g.boundingBox = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return g;
}
