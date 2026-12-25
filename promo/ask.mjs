// Runs a script inside the program and prints what it returns: node promo/ask.mjs <file.js> [query]   the file is the body of an async function with `app` and `arg`
import fs from 'node:fs';
import { openPage } from '../tools/lib/page.mjs';
const [file, arg = '', out = ''] = process.argv.slice(2),
  src = fs.readFileSync(file, 'utf8'),
  { page, close } = await openPage('index.html?data=data&q=low', { w: 320, h: 180, timeout: 100000 });
try {
  const r = await page.evaluate(
    async ({ src, arg }) => {
      const F = Object.getPrototypeOf(async function () {}).constructor;
      return new F('app', 'arg', src)(window.__app, arg);
    },
    { src, arg },
  );
  const s = typeof r === 'string' ? r : JSON.stringify(r);
  if (out) fs.writeFileSync(out, s);
  else console.log(s);
} finally {
  await close();
}
process.exit(0);
