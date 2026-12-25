// What the parts of the land outside the map share: the border, the shader head and the camera-relative transform.
import * as THREE from 'three';
import { G } from '../engine/globals.js';
import { UNIFORMS, FUNCS } from '../materials/common.glsl.js';
import { SKY_GLSL } from './sky.js';
import { WORLD } from '../../core/constants.js';
export const HALF_MAP = WORLD.half;
const HEAD = `precision highp float; precision highp int; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN; ${UNIFORMS}${FUNCS}${SKY_GLSL}`;
/** Keeps full precision 100 km from the origin. */
export const PROJ =
  'vec3 rel=w-uCamPos; vec4 v=vec4(mat3(viewMatrix)*rel,1.); vVP=v.xyz; gl_Position=projectionMatrix*v;';
export const mat = (vertexShader, fragmentShader, extra = {}, uniforms = {}) =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader,
    fragmentShader: HEAD + fragmentShader,
    uniforms: { ...G, ...uniforms },
    ...extra,
  });
