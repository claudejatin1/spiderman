// Drives the built game with a manual clock, so tests do not depend on GPU speed.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
let chromium; try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { ({ chromium } = createRequire('/opt/')('playwright')); }
export async function launch({ touch = false, w = 1280, h = 720, gfx = 'medium', save = null } = {}) {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }); const p = await c.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message + '\n' + (e.stack || '').slice(0, 600))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 900)); });
  await p.addInitScript(([g, s]) => { if (!sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem('halyard.settings.v1', JSON.stringify({ gfx: g, adaptive: false, music: 0 })); if (s) localStorage.setItem('halyard.save.v1', JSON.stringify(s)); } }, [gfx, save]);
  await p.goto(pathToFileURL(resolve('index.html')).href + (touch ? '?touch' : '')); await p.waitForFunction(() => window.HALYARD?.ui && !document.getElementById('load'), null, { timeout: 120000 }).catch(() => {}); await p.evaluate(() => { HALYARD.manual = true; });
  await p.click(`[data-k=${touch ? 'mobile' : 'desktop'}]`);
  const run = (s, setup = '') => p.evaluate(([s, setup]) => { const G = HALYARD; if (setup) new Function('G', setup)(G); for (let t = 0; t < s; t += 1 / 60) G.tick(1 / 60); const q = G.player; return { state: q.state, pos: q.pos.toArray().map((v) => +v.toFixed(1)), speed: +q.vel.length().toFixed(1), hp: Math.round(q.hp) }; }, [s, setup]);
  const shot = async (n) => { const d = await p.evaluate(() => { HALYARD.render(); return document.getElementById('c').toDataURL('image/jpeg', 0.85); }); void d; await p.evaluate(() => HALYARD.render()); await p.screenshot({ path: `test/out/${n}.jpg`, type: 'jpeg', quality: 80 }); };
  return { b, p, errors, run, shot };
}
