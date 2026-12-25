// Uniforms shared by reference by every material. The time-of-day system (src/systems/tod.js) writes the light, sky, haze and
// lamp values every frame, before all other systems: a later system may scale them for the current frame. It never writes
// uTime, uHazeDist and uWet. Colours are linear.
import * as THREE from 'three';
const v3 = (r, g, b) => ({ value: new THREE.Vector3(r, g, b) }),
  f = (x) => ({ value: x }),
  m4 = () => new THREE.Matrix4();
const flat = new THREE.DataTexture(new Uint16Array(1), 1, 1, THREE.RedFormat, THREE.HalfFloatType);
flat.needsUpdate = true;
export const G = {
  uTime: f(0), // seconds, wraps at 3600
  uSunDir: v3(-0.21, 0.955, 0.21), // towards the light (sun by day, moon at night)
  uSunPos: v3(-0.21, 0.955, 0.21), // towards the real sun, also below the horizon: glow in sky and haze
  uSunCol: v3(1.05, 1.01, 0.94), // linear colour multiplier of lit surfaces
  uShadeCol: v3(0.45, 0.55, 0.85), // multiplier of surfaces facing away or in shadow
  uSkyUp: v3(0.12, 0.44, 0.88),
  uSkyLow: v3(0.7, 0.88, 0.98), // zenith / horizon
  uHaze: v3(0.63, 0.785, 0.885),
  uHazeSun: v3(1.0, 0.94, 0.84), // pale haze at the horizon and at the foot of mountains / glow towards the sun
  uAir: v3(0.36, 0.58, 0.82), // colour of the air itself: what distant things turn into before they reach the horizon
  uHazeDist: f(11000), // distance where haze reaches 63 % for a horizontal look at sea level
  uNight: f(0), // 0 day .. 1 night
  uLamp: f(0), // street lamps, signs, headlights 0..1
  uWindowLit: f(0), // share of lit windows 0..1
  uWet: f(0),
  uCamPos: v3(0, 0, 0),
  uRes: { value: new THREE.Vector2(1, 1) },
  uPix: f(0.001), // uPix: size of a pixel at 1 m distance
  uShadowMap: { value: null },
  uShadowMat: { value: [m4(), m4(), m4(), m4(), m4()] }, // VIEW space -> atlas texel + stored depth
  uShadowSplit: { value: [14, 55, 214, 828, 3200] },
  uShadowOn: f(1),
  uShadowRev: f(1), // uShadowOn: 0 off, 1 fast filter, 2 fine filter
  uTerrain: { value: flat }, // coarse terrain height of the whole map (961 x 961, half float), 1 x 1 zero in the lab
  uTown: { value: flat }, // density and mean height of the buildings (480 x 480), written by src/systems/farcity.js
  uRoofs: { value: flat }, // mean colour of the roofs, a = share of the ground below them (farcity.js)
  uCloudMap: { value: flat },
  uCloudXf: { value: new THREE.Vector4(1 / 14000, 0, 0, 0) }, // cloud shadows (scale, offset x, z, strength), written by src/systems/clouds.js
  uSigns: { value: null },
  uScreens: undefined,
  uRoadSigns: { value: null },
  uGround: { value: null },
  uTileMask: { value: null },
};
