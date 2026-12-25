// Proves the flicker lint itself: known bad meshes must be reported, known good ones must pass.
import { MeshBuilder } from '../core/meshbuilder.js';
import { coplanar } from '../core/lint.js';
const T = [],
  t = (name, want, f) => {
    const m = new MeshBuilder();
    f(m);
    const c = coplanar(m.finish());
    T.push([name, want, c.pairs > 0, c.area]);
  };
t('same plane, different colour', true, (m) => {
  m.use(0xff0000).box(0, 0, 0, 4, 1, 4, 'Y');
  m.use(0x00ff00).box(1, 0, 1, 2, 1, 2, 'Y');
});
t('5 mm apart', true, (m) => {
  m.use(0xff0000).box(0, 0, 0, 4, 1, 4, 'Y');
  m.use(0x00ff00).box(1, 0, 1, 2, 1.005, 2, 'Y');
});
t('20 mm apart', false, (m) => {
  m.use(0xff0000).box(0, 0, 0, 4, 1, 4, 'Y');
  m.use(0x00ff00).box(1, 0, 1, 2, 1.02, 2, 'Y');
});
t('side by side', false, (m) => {
  m.use(0xff0000).box(0, 0, 0, 4, 1, 4, 'Y');
  m.use(0x00ff00).box(4, 0, 0, 8, 1, 4, 'Y');
});
t('back to back walls', false, (m) => {
  m.use(0xff0000).box(0, 0, 0, 4, 3, 4);
  m.use(0x00ff00).box(4, 0, 0, 8, 3, 4);
});
t('rotated walls in one plane', true, (m) => {
  m.rotateY(0.7);
  m.use(0xff0000).box(0, 0, 0, 4, 3, 4);
  m.use(0x00ff00).box(1, 1, 1, 2, 2, 4.001);
});
t('huge plane over small one', true, (m) => {
  m.use(0xff0000).box(-500, 0, -500, 500, 1, 500, 'Y');
  m.use(0x00ff00).box(300.3, 0, 211.7, 300.9, 1.002, 212.2, 'Y');
});
t('slope 3 mm apart', true, (m) => {
  m.use(0xff0000).quad([0, 0, 0], [0, 0, 5], [5, 3, 5], [5, 3, 0]);
  m.use(0x0000ff).quad([1, 0.6035, 1], [1, 0.6035, 2], [3, 1.8035, 2], [3, 1.8035, 1]);
});
t('same look is benign', false, (m) => {
  m.use(0xff0000).box(0, 0, 0, 4, 1, 4, 'Y');
  m.box(1, 0, 1, 2, 1, 2, 'Y');
});
let bad = 0;
for (const [n, w, g, a] of T) {
  if (w !== g) bad++;
  console.log(w === g ? 'ok  ' : 'FAIL', n, 'expected', w, 'got', g, a);
}
console.log(bad ? 'LINT IS BROKEN' : 'lint verified');
process.exitCode = bad ? 1 : 0;
