// One way to move the camera for all interface parts: app.controls.flyTo when it exists, otherwise a small flight of our own.
import { running } from './dom.js';
const cur = new WeakMap(),
  wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
export function flyTo(app, v, seconds) {
  if (running(app.tour) !== false) app.tour?.stop?.();
  if (running(app.walk) !== false) app.walk?.leave?.({ fly: false });
  app.trains?.follow?.(null);
  app.traffic?.follow?.(null);
  const c = app.camera,
    d = Math.hypot(v.x - c.position.x, v.y - c.position.y, v.z - c.position.z),
    T = seconds ?? Math.min(4.5, 1.2 + Math.sqrt(d) / 45);
  if (app.controls?.flyTo) {
    cur.delete(app);
    app.controls.flyTo(v, T);
    return;
  }
  cur.set(app, {
    v,
    T,
    t0: performance.now(),
    a: {
      x: c.position.x,
      y: c.position.y,
      z: c.position.z,
      yaw: (-c.rotation.y * 180) / Math.PI,
      pitch: (c.rotation.x * 180) / Math.PI,
      fov: c.fov,
    },
    lift: Math.min(1800, d * 0.14),
  });
}
export const flying = (app) => cur.has(app);
export const stopFly = (app) => cur.delete(app);
export function flyStep(app) {
  const f = cur.get(app);
  if (!f) return;
  const t = Math.min(1, (performance.now() - f.t0) / 1000 / f.T),
    e = t * t * t * (t * (t * 6 - 15) + 10),
    m = (k) => f.a[k] + (f.v[k] - f.a[k]) * e,
    x = m('x'),
    z = m('z');
  app.setView({
    x,
    z,
    y: Math.max(m('y') + Math.sin(Math.PI * e) * f.lift, Math.max(0, app.ground(x, z) || 0) + 8),
    yaw: f.a.yaw + wrap(f.v.yaw - f.a.yaw) * e,
    pitch: m('pitch'),
    fov: f.v.fov ? m('fov') : undefined,
  });
  if (t >= 1) cur.delete(app);
}
/** View that keeps height and heading and looks at the ground point (x, z): for clicks on a map. */
export function overview(app, x, z) {
  const c = app.camera,
    g = Math.max(0, app.ground(x, z) || 0),
    here = Math.max(0, app.ground(c.position.x, c.position.z) || 0),
    up = Math.min(2600, Math.max(220, c.position.y - here)),
    pitch = Math.max(-60, Math.min(-14, (c.rotation.x * 180) / Math.PI)),
    dist = up / Math.tan((-pitch * Math.PI) / 180),
    a = -c.rotation.y;
  return {
    x: x - Math.sin(a) * dist,
    y: g + up,
    z: z + Math.cos(a) * dist,
    yaw: (a * 180) / Math.PI,
    pitch,
    fov: c.fov,
  };
}
