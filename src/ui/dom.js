// Small DOM helpers and the icon set of the interface.
const P = {
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  help: '<path d="M9 9.2a3 3 0 1 1 4.2 2.7c-.8.4-1.2 1-1.2 2"/><path d="M12 17.4v.2"/>',
  tour: '<rect x="3" y="7" width="12" height="10" rx="2"/><path d="M15 11l6-3v8l-6-3"/>',
  walk: '<circle cx="13" cy="4.6" r="1.7"/><path d="M12.6 8l-1.4 5.4 3.2 3 .8 4M11.2 13.4L8.4 20M12.6 8l-3.6 2-.8 3M12.6 8l2.2 3 2.8.8"/>',
  zones: '<path d="M4 5l7-1.6v8L4 13zM11 3.4L20 6v6.4l-9-1M4 13l7-1.6V20l-7-1.6zM11 11.4l9 1V19l-9 1"/>',
  metro:
    '<rect x="6" y="3.5" width="12" height="13" rx="3"/><path d="M6 11h12M9 20l1.6-3.5M15 20l-1.6-3.5"/><path d="M9.3 13.9v.1M14.7 13.9v.1"/>',
  quality: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  label: '<path d="M4 6h9l6 6-6 6H4z"/><path d="M8.2 12v.1"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause: '<path d="M8.5 6v12M15.5 6v12"/>',
  expand: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15 9a4.2 4.2 0 0 1 0 6M17.6 6.4a8 8 0 0 1 0 11.2"/>',
  mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>',
  hide: '<path d="M3 12s3.4-6 9-6 9 6 9 6-3.4 6-9 6-9-6-9-6zM4 20L20 4"/>',
  fly: '<path d="M4 12l16-8-5 16-3.4-6.6z"/>',
  locate: '<circle cx="12" cy="12" r="6"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>',
};
export const icon = (n) =>
  `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[n] || ''}</svg>`;
/** h('button.cls', { attr, onclick, html, text }, ...children). false, null and undefined attributes are left out. */
export function h(tag, o = {}, ...kids) {
  const [t, ...cls] = tag.split('.'),
    e = document.createElement(t || 'div');
  if (cls.length) e.className = cls.join(' ');
  if (t === 'button') e.type = 'button';
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'html') e.innerHTML = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.filter(Boolean));
  return e;
}
/** Setters that touch the DOM only on change. */
export const setText = (e, t) => {
  if (e._t !== t) {
    e._t = t;
    e.textContent = t;
  }
};
export const setAttr = (e, k, v) => {
  const c = (e._a ||= {});
  if (c[k] !== v) {
    c[k] = v;
    if (v === null) e.removeAttribute(k);
    else e.setAttribute(k, v);
  }
};
export const store = {
  get(k, d) {
    try {
      return localStorage.getItem('seikai.' + k) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('seikai.' + k, v);
    } catch {
      /* private mode */
    }
  },
};
/** The interface layer. Pointer and wheel events on it must not reach the camera. */
export const root = () => document.getElementById('ui') || document.body.appendChild(h('div', { id: 'ui' }));
export function shield(e) {
  for (const t of ['pointerdown', 'dblclick', 'contextmenu', 'touchstart'])
    e.addEventListener(t, (q) => q.stopPropagation(), { passive: true });
  e.addEventListener('wheel', (q) => q.stopPropagation(), { passive: true });
  e.addEventListener('click', (q) => {
    if (q.detail) q.target.closest?.('button')?.blur();
  });
  return e;
} // a mouse click leaves no focus behind: Space and arrows belong to the camera again
/** Is a system (tour, walk ...) running? Reads the usual state names; undefined when it does not tell. */
export function running(s) {
  if (!s) return false;
  for (const k of ['active', 'running', 'playing', 'on']) {
    const v = s[k];
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v > 0;
  }
  return undefined;
}
/** False while ?shot screenshots are taken without ?ui=1: other people's pictures stay clean. */
export const visible = (app) => !app.params.has('shot') || app.params.get('ui') === '1';
