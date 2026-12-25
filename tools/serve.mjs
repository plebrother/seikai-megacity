// Static file server. node tools/serve.mjs [port] [--open] (--open shows the page in the browser; a port that is taken is skipped). Also: import { serve } for ephemeral servers.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.skt': 'application/octet-stream',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};
/** map: { 'src/a.js': 'src/a.dev.js' } serves the second file under the first path (testing replacements of shared files). */
export function serve(port = 0, map = {}) {
  const s = http.createServer((q, r) => {
    let u;
    try {
      u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    } catch {
      r.writeHead(400).end();
      return;
    }
    if (u.endsWith('/')) u += 'index.html';
    u = map[u.slice(1)] ? '/' + map[u.slice(1)] : u;
    const f = path.join(ROOT, u);
    if (!f.startsWith(ROOT + path.sep)) {
      r.writeHead(403).end();
      return;
    }
    fs.stat(f, (e, st) => {
      if (e || !st.isFile()) {
        r.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
        return;
      }
      r.writeHead(200, {
        'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream',
        'content-length': st.size,
        'cache-control': u.startsWith('/node_modules/') ? 'max-age=86400' : 'no-cache',
      });
      if (q.method === 'HEAD') r.end();
      else fs.createReadStream(f).pipe(r);
    });
  });
  return new Promise((ok, no) => {
    s.on('error', no);
    s.listen(port, '127.0.0.1', () =>
      ok({
        server: s,
        port: s.address().port,
        close: () => {
          s.closeAllConnections?.();
          s.close();
        },
      }),
    );
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const first = +(process.argv[2] || 8660),
    url = (p) => `http://127.0.0.1:${p}/`,
    show = async (p) => {
      if (!process.argv.includes('--open')) return;
      const [cmd, ...a] = { win32: ['cmd', '/c', 'start', ''], darwin: ['open'] }[process.platform] || ['xdg-open'];
      (await import('node:child_process'))
        .spawn(cmd, [...a, url(p)], { stdio: 'ignore', detached: true })
        .on('error', () => {}) // no browser to be found: the address stands in the window
        .unref();
    };
  const me = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')),
    ours = async (p) => {
      try {
        const q = await (await fetch(url(p) + 'package.json', { signal: AbortSignal.timeout(2000) })).json();
        return q.name === me.name && q.version === me.version;
      } catch {
        return false;
      }
    }; // a packed version (tools/release.mjs) and the workshop can run side by side
  for (let p = first; ; p++)
    try {
      await serve(p);
      console.log(`霁海都 ${url(p)}\n关掉这个窗口即停止。`);
      await show(p);
      break;
    } catch (e) {
      if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e;
      if (await ours(p)) {
        console.log(`霁海都已经在运行：${url(p)}`);
        await show(p);
        break;
      }
      if (p > first + 20) throw e;
    }
}
