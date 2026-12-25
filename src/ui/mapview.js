// Draws the city map (zones, streets, main roads, rail, names) for a centre and a scale. Shared by the small and the large map.
import { WORLD, TILE, ZONES } from '../../core/constants.js';
import { hex } from './mapdata.js';
const H = WORLD.half,
  S = WORLD.size,
  FONT = '"Microsoft YaHei UI","PingFang SC","Noto Sans CJK SC",system-ui,sans-serif';
/**
 * m: { zones, streets, tiles, vec, places }, all optional. v: { W, H, cx, cz, k, dpr }: css size, centre in metres, css pixels per metre.
 * o: { small, names }
 */
export function paintMap(g, m, v, o = {}) {
  const { W, H: Ht, cx, cz, k, dpr } = v,
    ox = W / 2 - cx * k,
    oz = Ht / 2 - cz * k,
    world = () => g.setTransform(k * dpr, 0, 0, k * dpr, ox * dpr, oz * dpr),
    px = (w) => w / k;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#dbe7f2';
  g.fillRect(0, 0, W, Ht);
  world();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.lineJoin = g.lineCap = 'round';
  const zp = m.zones?.pic;
  if (zp) g.drawImage(zp, -H, -H, S, S);
  else {
    g.fillStyle = '#e8eef0';
    g.fillRect(-H, -H, S, S);
  }
  let near = m.tiles && k >= NEAR ? tilesIn(v) : null;
  if (near?.length > MOST) near = null;
  if (near) m.tiles.want(near.filter(([i, j]) => !m.tiles.get(i, j)));
  const vector = near && near.every(([i, j]) => m.tiles.get(i, j)); // all at once: no patchwork of two drawing styles
  if (m.streets && !vector) {
    g.globalAlpha = o.small ? 0.75 : 0.55 + 0.3 * Math.min(1, k / 0.05);
    g.drawImage(m.streets, -H, -H, S, S);
    g.globalAlpha = 1;
  }
  const V = m.vec;
  g.save();
  g.beginPath();
  g.rect(-H, -H, S, S);
  g.clip();
  if (V) {
    g.fillStyle = '#7ec2f0';
    g.fill(V.water, 'nonzero');
    const wide = Math.max(1, Math.min(3, Math.sqrt(k / 0.03)));
    if (vector)
      street(
        g,
        near.map(([i, j]) => m.tiles.get(i, j)),
        px,
      );
    const cased = (p, a, b, c, d) => {
      g.strokeStyle = a;
      g.lineWidth = px(b);
      g.stroke(p);
      g.strokeStyle = c;
      g.lineWidth = px(d);
      g.stroke(p);
    };
    if (k > 0.02 && !vector) cased(V.roads, 'rgba(110,130,160,.45)', 2.4 * wide, '#ffffff', 1.6 * wide);
    if (k > 0.02 && !vector) {
      g.strokeStyle = 'rgba(255,255,255,.8)';
      g.lineWidth = Math.max(px(o.small ? 0.8 : 1), 15);
      g.stroke(V.bridges);
    }
    g.strokeStyle = '#e9a13b';
    g.lineWidth = px(0.9 * wide);
    g.stroke(V.ramps);
    cased(V.express, '#c97f1c', (o.small ? 1.7 : 2.3) * wide, '#ffc35c', (o.small ? 1 : 1.4) * wide);
    for (const l of V.rail) {
      const under = l.kind === 'metro';
      if (o.small ? under : false) continue;
      if (o.small) {
        g.strokeStyle = 'rgba(38,54,88,.85)';
        g.lineWidth = px(1.3);
        g.stroke(l.path);
        g.setLineDash([px(3.2), px(3.2)]);
        g.strokeStyle = 'rgba(255,255,255,.9)';
        g.lineWidth = px(0.7);
        g.stroke(l.path);
        g.setLineDash([]);
      } else {
        if (under) g.setLineDash([px(6), px(4)]);
        cased(l.path, 'rgba(255,255,255,.85)', 3.6, l.color, under ? 1.7 : 2.2);
        g.setLineDash([]);
      }
    }
  }
  g.restore();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (o.names && m.places)
    names(g, m, v, ox, oz, vector && k > 0.24 ? near.map(([i, j]) => m.tiles.info(i, j)).filter(Boolean) : []);
}
/** From this scale (css pixels per metre) on streets are drawn as vectors. */
const NEAR = 0.12,
  MOST = 320,
  WIDE = [15, 8, 4.5],
  THIN = [2, 1.1, 0.7];
/** Tiles under a view, the middle ones first. */
function tilesIn({ W, H: Ht, cx, cz, k }) {
  const t = (v) => Math.floor((v + H) / TILE),
    n = S / TILE - 1,
    i0 = Math.max(0, t(cx - W / 2 / k)),
    i1 = Math.min(n, t(cx + W / 2 / k)),
    j0 = Math.max(0, t(cz - Ht / 2 / k)),
    j1 = Math.min(n, t(cz + Ht / 2 / k)),
    out = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) out.push([i, j]);
  const a = (cx + H) / TILE - 0.5,
    b = (cz + H) / TILE - 0.5;
  return out.sort((p, q) => Math.hypot(p[0] - a, p[1] - b) - Math.hypot(q[0] - a, q[1] - b));
}
function street(g, list, px) {
  // first every edge line, then every surface: junctions stay open
  for (let pass = 0; pass < 2; pass++)
    for (let c = 2; c >= 0; c--) {
      g.lineWidth = Math.max(WIDE[c], px(THIN[c])) + (pass ? 0 : px(c ? 1 : 1.4));
      g.strokeStyle = pass ? (c ? '#fbfcfd' : '#ffffff') : 'rgba(96,110,140,.42)';
      for (const t of list) if (t[c]) g.stroke(t[c]);
    }
}
const CHAR = {
  arcade: '#b8431c',
  mall: '#b8431c',
  market: '#b8431c',
  yokocho: '#a8324e',
  sando: '#855425',
  greenway: '#2b7541',
  promenade: '#2b7541',
};
function names(g, m, { W, H: Ht, k }, ox, oz, tiles) {
  const used = [],
    put = (x, y, text, size, color, weight, dy = 0) => {
      g.font = `${weight} ${size}px ${FONT}`;
      const w = g.measureText(text).width / 2 + 3,
        h = size * 0.62,
        yy = y + dy;
      for (const u of used) if (x - w < u[2] && x + w > u[0] && yy - h < u[3] && yy + h > u[1]) return false;
      used.push([x - w, yy - h, x + w, yy + h]);
      g.strokeStyle = 'rgba(255,255,255,.88)';
      g.lineWidth = 3.2;
      g.strokeText(text, x, yy);
      g.fillStyle = color;
      g.fillText(text, x, yy);
      return true;
    };
  const at = (p) => {
    const x = ox + p.x * k,
      y = oz + p.z * k;
    return x > -40 && y > -20 && x < W + 40 && y < Ht + 20 ? [x, y] : null;
  };
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  for (const p of m.places)
    if (p.type === 'landmark') {
      const q = at(p);
      if (!q) continue;
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(q[0], q[1], 5, 0, 7);
      g.fill();
      g.fillStyle = '#d9472b';
      g.beginPath();
      g.arc(q[0], q[1], 3.4, 0, 7);
      g.fill();
      used.push([q[0] - 6, q[1] - 6, q[0] + 6, q[1] + 6]);
    }
  if (k > 0.017)
    for (const p of m.places)
      if (p.type === 'district') {
        const q = at(p);
        if (q) put(q[0], q[1], p.name, k > 0.05 ? 16 : 13, '#24416b', 700);
      }
  if (k > 0.03)
    for (const p of m.places)
      if (p.type === 'landmark') {
        const q = at(p);
        if (q) put(q[0], q[1], p.name, 12, '#b0341c', 600, 14);
      }
  if (k > 0.026)
    for (const p of m.places)
      if (p.type === 'station') {
        const q = at(p);
        if (!q) continue;
        g.fillStyle = '#fff';
        g.strokeStyle = '#2b3d5e';
        g.lineWidth = 1.6;
        g.beginPath();
        g.arc(q[0], q[1], k > 0.06 ? 4 : 2.8, 0, 7);
        g.fill();
        g.stroke();
        if (k > 0.055) put(q[0], q[1], p.name, 11.5, '#2b3d5e', 600, -13);
      }
  if (!tiles.length) return;
  const done = new Map(); // streets along their course, a name again only after some distance; then schools, temples ...
  for (const q of tiles
    .flatMap((t) => t.names || [])
    .sort((a, b) => a.r - (a.kind ? 1.5 : 0) - (b.r - (b.kind ? 1.5 : 0)) || b.len - a.len)) {
    const x = ox + q.x * k,
      y = oz + q.z * k;
    if (x < 0 || y < 0 || x > W || y > Ht || (done.get(q.name) || []).some((d) => Math.hypot(d[0] - x, d[1] - y) < 300))
      continue;
    const size = q.r === 0 ? 12.5 : 11;
    g.font = `600 ${size}px ${FONT}`;
    const w = g.measureText(q.name).width;
    if (q.r && q.len * k < w * 0.75) continue;
    let a = q.a;
    if (a > Math.PI / 2) a -= Math.PI;
    if (a < -Math.PI / 2) a += Math.PI;
    const c = Math.abs(Math.cos(a)),
      s = Math.abs(Math.sin(a)),
      hw = (w * c + size * s) / 2 + 3,
      hh = (w * s + size * c) / 2 + 3;
    if (used.some((u) => x - hw < u[2] && x + hw > u[0] && y - hh < u[3] && y + hh > u[1])) continue;
    used.push([x - hw, y - hh, x + hw, y + hh]);
    done.set(q.name, [...(done.get(q.name) || []), [x, y]]);
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.strokeStyle = 'rgba(255,255,255,.92)';
    g.lineWidth = 3;
    g.strokeText(q.name, 0, 0);
    g.fillStyle = CHAR[q.kind] || (q.r === 0 ? '#3b5276' : '#55698a');
    g.fillText(q.name, 0, 0);
    g.restore();
  }
  if (k > 0.4)
    for (const q of tiles.flatMap((t) => t.spots || [])) {
      const x = ox + q.x * k,
        y = oz + q.z * k;
      if (x < 0 || y < 0 || x > W || y > Ht || !put(x, y, q.name, 11, '#5a4a9c', 600, -10)) continue;
      g.fillStyle = '#5a4a9c';
      g.beginPath();
      g.arc(x, y, 2.6, 0, 7);
      g.fill();
    }
}
/** View cone and position of the camera. */
export function paintCamera(g, app, v, size = 1) {
  const c = app.camera,
    x = v.W / 2 + (c.position.x - v.cx) * v.k,
    y = v.H / 2 + (c.position.z - v.cz) * v.k,
    a = -c.rotation.y - Math.PI / 2,
    half = Math.atan(Math.tan((c.fov * Math.PI) / 360) * c.aspect),
    R = 46 * size;
  g.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  const q = g.createRadialGradient(x, y, 2, x, y, R);
  q.addColorStop(0, 'rgba(22,82,190,.62)');
  q.addColorStop(1, 'rgba(22,82,190,.04)');
  g.fillStyle = q;
  g.beginPath();
  g.moveTo(x, y);
  g.arc(x, y, R, a - half, a + half);
  g.closePath();
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(x, y, 6.2 * size, 0, 7);
  g.fill();
  g.fillStyle = '#1d5fd0';
  g.beginPath();
  g.arc(x, y, 4.4 * size, 0, 7);
  g.fill();
}
export function paintPin(g, p, v) {
  const x = v.W / 2 + (p.x - v.cx) * v.k,
    y = v.H / 2 + (p.z - v.cz) * v.k;
  g.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  g.fillStyle = '#e4472b';
  g.strokeStyle = '#fff';
  g.lineWidth = 1.8;
  g.beginPath();
  g.arc(x, y - 13, 6.5, Math.PI * 0.86, Math.PI * 0.14);
  g.lineTo(x, y);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(x, y - 13, 2.4, 0, 7);
  g.fill();
}
/** Legend entries: [zone id, short name, colour]. */
export const LEGEND = [
  ['CBD', '商务'],
  ['COMMERCIAL', '商业'],
  ['MIXED', '混合'],
  ['RES_HIGH', '高层'],
  ['RES_MID', '住宅'],
  ['DANCHI', '团地'],
  ['OLDTOWN', '老城'],
  ['CIVIC', '政务'],
  ['INDUSTRIAL', '工业'],
  ['PORT', '港口'],
  ['AIRPORT', '机场'],
  ['PARK', '公园'],
].map(([k, t]) => [ZONES[k], t]);
export const swatch = (zone) => `background:${hex(zone.color)}`;
