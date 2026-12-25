// Progress of the loading screen: follows app.step (where the bar stands, where it goes and how long that usually takes), so it never stands still while
// something is under way. The bar slides on by itself (CSS transition) while the page is busy.
const boot = document.getElementById('boot'),
  msg = document.getElementById('bootmsg'),
  fill = document.getElementById('bootbar'),
  pc = document.getElementById('bootpc'),
  t0 = performance.now();
let shown = 0,
  text = msg?.textContent,
  stopped = false;
const fail = (t) => {
  stopped = true;
  boot?.classList.add('failed');
  if (t && msg) msg.textContent = t;
};
addEventListener('error', (e) => {
  if (!stopped && !window.__app && /webgl|context/i.test(e.message || ''))
    fail('此浏览器无法启动 WebGL 2，请更新浏览器或开启硬件加速');
});
let slide = 0;
/** A long piece of work begins: from here on the browser moves the bar alone, because the page may not come to it. */
const begin = () => {
  const s = window.__app?.step;
  if (!s || !fill || stopped || window.__READY || s.ms < 300 || s.to - s.from < 0.01) return;
  shown = Math.max(shown, s.from);
  slide = performance.now() + s.ms * 0.9;
  fill.style.transition = `transform ${Math.round(s.ms * 0.9)}ms linear`;
  fill.style.transform = `scaleX(${Math.min(0.99, s.from + (s.to - s.from) * 0.9).toFixed(3)})`;
  if (msg) msg.textContent = text = window.__app.stage;
};
const timer = setInterval(() => {
  if (!boot?.isConnected || stopped) {
    clearInterval(timer);
    return;
  }
  if (window.__FAILED) {
    fail('');
    clearInterval(timer);
    return;
  }
  const a = window.__app;
  if (a && !a.onProgress) {
    a.onProgress = begin;
    begin();
  }
  let goal = 0.02,
    t = '正在准备画面';
  if (window.__READY) {
    goal = 1;
    t = '欢迎来到霁海都';
  }
  if (a?.step && !window.__READY) {
    const s = a.step,
      u = (performance.now() - s.since) / s.ms,
      k = u < 0.9 ? u : 1 - 0.1 * Math.exp((0.9 - u) * 2);
    goal = s.now = s.from + (s.to - s.from) * k;
    t = a.stage || t;
  }
  shown += (goal - shown) * (window.__READY ? 0.6 : 0.4);
  if (window.__READY && shown > 0.985) shown = 1;
  if (fill && (window.__READY || performance.now() > slide)) {
    fill.style.transition = '';
    fill.style.transform = `scaleX(${Math.min(1, shown).toFixed(3)})`;
  }
  if (pc) pc.textContent = `${Math.round(Math.min(1, shown) * 100)}%`;
  boot.setAttribute('aria-valuenow', Math.round(Math.min(1, shown) * 100));
  if (t !== text && !(performance.now() - t0 < 300)) msg.textContent = text = t;
  if (window.__READY && shown === 1) clearInterval(timer);
}, 100);
