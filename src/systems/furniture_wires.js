// Material of the overhead cables (mesh bucket 'wire' of the furniture layer). A cable is 2 to 6 cm thick, far less than a pixel at
// 100 m: the vertex shader keeps it about one pixel wide and lets it turn transparent instead, so it neither breaks up nor shimmers.
// It writes no depth and no normal, which keeps the ink outline pass from drawing two dark lines beside it.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { RANGE } from '../../core/constants.js';
export function makeWireMaterial() {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthWrite: false,
    uniforms: { ...G, uFar: { value: RANGE.lod0 } },
    vertexShader: /* glsl */ `
in vec4 aCol, aMat; out vec3 vVP, vWP; out vec4 vCol; uniform float uFar; uniform vec2 uRes;
void main(){ // aMat.y = radius in mm, normal = direction from the cable axis
  float r=aMat.y*.001; vec3 c=position-normal*r; float d=-(modelViewMatrix*vec4(c,1.)).z, px=2.*max(d,.1)/(projectionMatrix[1][1]*uRes.y), R=max(r,px*.8);
  vec4 p=vec4(c+normalize(normal)*R,1.), mv=modelViewMatrix*p; vVP=mv.xyz; vWP=(modelMatrix*p).xyz; vCol=vec4(aCol.rgb,pow(r/R,.65)*(1.-smoothstep(uFar*.6,uFar*.98,d))); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `
precision highp float; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; ${UNIFORMS}${FUNCS}
in vec3 vVP, vWP; in vec4 vCol;
void main(){ vec3 c=toLin(vCol.rgb)*mix(uShadeCol,uSunCol,.45); oColor=vec4(aerial(c,vVP,normalize(vWP-uCamPos)),vCol.a); oNormal=vec4(0.); }`,
  });
}
export async function create(app) {
  const m = (app.materials.wire = makeWireMaterial());
  app.tiles?.onCell((ev, cell) => {
    if (ev === 'show') for (const o of cell.g.children) if (o.name === 'wire') o.layers.disable(1);
  }); // cable shadows are thinner than a shadow texel
  return {
    update() {
      m.uniforms.uFar.value = RANGE.lod0 * (app.tiles?.scale || 1);
    },
  };
}
