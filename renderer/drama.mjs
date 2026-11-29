#!/usr/bin/env node
// Dram dizisi 3D render sürücüsü (headless Chromium, deterministik).
//   node renderer/drama.mjs --spec spec.json --stills 0.5,2 --out-dir out/      (PNG kareler)
//   node renderer/drama.mjs --spec spec.json --frames out/frames --fps 30 [--workers 3] [--scale 0.75]
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function args() {
  const a = process.argv.slice(2), o = {};
  for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
  return o;
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
function serve(root) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = path.normalize(path.join(root, decodeURIComponent(req.url.split('?')[0])));
      if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(p).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}
async function openPage(port, spec, opts) {
  const flags = opts.gpu ? ['--ignore-gpu-blocklist'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const browser = await chromium.launch({ args: [...flags, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--force-color-profile=srgb'] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); if (process.env.RENDER_DEBUG) console.log('[page]', m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(([sp, ro]) => { window.__DRAMA__ = sp; window.__RENDER_OPTS__ = ro; }, [spec, opts]);
  await page.goto(`http://127.0.0.1:${port}/renderer/drama.html`);
  try { await page.waitForFunction('window.__ready === true || !!window.__initError', null, { timeout: 240000 }); }
  catch (e) { throw new Error('Sayfa hazır olmadı: ' + errors.join('\n')); }
  const err = await page.evaluate('window.__initError || null');
  if (err) throw new Error('init: ' + err + '\n' + errors.join('\n'));
  const cdp = await page.context().newCDPSession(page);
  return { browser, page, cdp, errors };
}
async function shot(cdp, fmt) {
  const r = await cdp.send('Page.captureScreenshot', fmt === 'png' ? { format: 'png' } : { format: 'jpeg', quality: 93 });
  return Buffer.from(r.data, 'base64');
}
async function main() {
  const o = args();
  const spec = JSON.parse(fs.readFileSync(o.spec, 'utf8'));
  const srv = await serve(ROOT); const port = srv.address().port;
  const opts = { scale: Number(o.scale || 1), gpu: !!o.gpu };
  if (o.stills) {
    const out = o['out-dir'] || '.'; fs.mkdirSync(out, { recursive: true });
    const { browser, page, cdp, errors } = await openPage(port, spec, opts);
    for (const ts of String(o.stills).split(',').map(Number)) {
      await page.evaluate((t) => window.renderFrame(t), ts);
      const f = path.join(out, `${o.prefix || 'still'}_${ts.toFixed(2)}.png`);
      fs.writeFileSync(f, await shot(cdp, 'png')); console.log(f);
    }
    if (errors.length) console.error(errors.slice(0, 8).join('\n'));
    await browser.close(); srv.close(); return;
  }
  const fps = Number(o.fps || 30);
  const total = Math.ceil(spec.duration * fps);
  const dir = o.frames; fs.mkdirSync(dir, { recursive: true });
  const workers = Math.max(1, Number(o.workers || Math.min(4, Math.max(1, os.cpus().length - 1))));
  const todo = [];
  for (let i = Number(o.start || 0); i < Math.min(total, Number(o.end || total)); i++) if (!fs.existsSync(path.join(dir, `${String(i).padStart(5, '0')}.jpg`))) todo.push(i);
  console.log(`kareler: ${total} (eksik ${todo.length}) · işçi ${workers}`);
  let done = 0; const t0 = Date.now();
  const tick = setInterval(() => { const r = done / Math.max(1, (Date.now() - t0) / 1000); console.log(`  ${done}/${todo.length} · ${r.toFixed(2)} kare/sn · kalan ~${Math.round((todo.length - done) / Math.max(r, 0.01))} sn`); }, 20000);
  // kareleri işçilere dağıt (sıralı bloklar: sahne kurulumu tekrar etmesin)
  const chunk = Math.ceil(todo.length / workers);
  await Promise.all(Array.from({ length: workers }, async (_, w) => {
    const mine = todo.slice(w * chunk, (w + 1) * chunk); if (!mine.length) return;
    const { browser, page, cdp, errors } = await openPage(port, spec, opts);
    for (const i of mine) {
      await page.evaluate((t) => window.renderFrame(t), i / fps);
      const f = path.join(dir, `${String(i).padStart(5, '0')}.jpg`);
      fs.writeFileSync(f + '.tmp', await shot(cdp, 'jpeg')); fs.renameSync(f + '.tmp', f); done++;
    }
    if (errors.length) console.error(`[işçi ${w}]`, errors.slice(0, 5).join('\n'));
    await browser.close();
  }));
  clearInterval(tick); srv.close();
  console.log(`bitti: ${todo.length} kare, ${((Date.now() - t0) / 1000).toFixed(0)} sn`);
}
main().catch((e) => { console.error(e); process.exit(1); });
