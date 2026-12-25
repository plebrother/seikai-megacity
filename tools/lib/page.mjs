// Headless Chrome page on the real GPU, guarded by a machine-wide slot lock (several programs share one GPU).
import os from 'node:os';
try {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
} catch {
  /* keep the normal one */
}
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { serve } from '../serve.mjs';
import { slot } from './slots.mjs';
/** Opens `url` (path on our server), waits for window.__READY. Returns {page, logs, close}. */
export async function openPage(url, { w = 1600, h = 900, timeout = 90000, dpr = 1, map } = {}) {
  const city = !/lab\.html/.test(url),
    t0 = Date.now(),
    give = await slot(city ? 'city' : 'lab', city ? 3 : 5, { wait: 1500000 }),
    t1 = Date.now(),
    s = await serve(0, map),
    logs = [];
  const free = () => {
    give();
    try {
      fs.appendFileSync(
        'build/.locks/log.txt',
        `${new Date().toTimeString().slice(0, 8)} ${city ? 'city' : 'lab'} waited ${((t1 - t0) / 1000).toFixed(0)} s, used ${((Date.now() - t1) / 1000).toFixed(0)} s: ${process.argv
          .slice(1)
          .map((a) => path.basename(a))
          .join(' ')
          .slice(0, 160)}\n`,
      );
    } catch {
      /* only a note */
    }
  };
  const exe = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].find((p) => fs.existsSync(p));
  const args = [
      '--use-angle=d3d11',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--force_high_performance_gpu',
      '--disable-gpu-watchdog',
      '--hide-scrollbars',
      '--mute-audio',
      '--js-flags=--max-old-space-size=8000',
      '--gpu-program-cache-size-kb=131072',
      '--gpu-disk-cache-size-kb=524288',
      '--disk-cache-size=20000000',
    ],
    view = { viewport: { width: w, height: h }, deviceScaleFactor: dpr };
  // every slot keeps its browser profile: compiled shaders stay on the disk, which makes the start about ten times faster. A profile that is locked or broken: use a new one
  let b, page;
  try {
    b = await chromium.launchPersistentContext(path.resolve('build/.locks/profiles', give.id), {
      executablePath: exe,
      headless: true,
      args,
      timeout: 150000,
      ...view,
    });
    page = b.pages()[0] || (await b.newPage());
  } catch (e) {
    logs.push('[note] kept profile not usable: ' + e.message.split('\n')[0].slice(0, 160));
    await b?.close().catch(() => {});
    b = await chromium.launch({ executablePath: exe, headless: true, args });
    page = await b.newPage(view);
  }
  const close = async () => {
    await b.close().catch(() => {});
    s.close();
    free();
  };
  try {
    page.on('console', (m) => {
      const t = m.text();
      if (m.type() === 'error' || m.type() === 'warning') {
        if (!/404|Failed to load resource/.test(t)) logs.push(`[${m.type()}] ${t}`);
      }
    });
    page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
    const u = new URL(url.replace(/^\//, ''), `http://127.0.0.1:${s.port}/`);
    u.searchParams.set('shot', '1');
    if (!u.searchParams.has('pr')) u.searchParams.set('pr', '1');
    await page.goto(u.href, { timeout });
    await page.waitForFunction('window.__READY||window.__FAILED', null, { timeout });
    const f = await page.evaluate('window.__FAILED');
    if (f) {
      logs.push('[failed] ' + f);
    }
    return { page, logs, close, failed: f };
  } catch (e) {
    logs.push('[timeout/err] ' + e.message.split('\n')[0]);
    console.error(logs.slice(0, 20).join('\n'));
    await close();
    throw e;
  }
}
