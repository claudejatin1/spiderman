// Headless smoke test: boot, swing, touch input, a fight, a boss mission and saving.
import assert from 'node:assert';
import { launch } from './lib.mjs';
const { b, p, errors, run } = await launch({ w: 640, h: 360, gfx: 'low' });
await p.evaluate(() => HALYARD.startFree());
assert.equal((await run(0.5)).state, 'ground');
await p.evaluate(() => { HALYARD.input.active = true; HALYARD.input.web = true; HALYARD.input.edge.add('web'); });
const swing = await run(1.4); assert.equal(swing.state, 'swing'); assert(swing.speed > 8, 'swing gathers speed');
await p.evaluate(() => { HALYARD.input.web = false; HALYARD.input.edge.add('webup'); }); assert.notEqual((await run(0.05)).state, 'swing');
const ko = await p.evaluate(() => { const G = HALYARD, P = G.player; G.free.t = 1e9; P.teleport({ x: 0, y: 0.2, z: -40 }); G.combat.group(P.pos.clone(), ['thug', 'runner'], { aware: true }); for (let i = 0; i < 1500 && G.entities.some((e) => e.alive); i++) { P.hp = 100; if (i % 12 === 0) G.input.edge.add('attack'); if (i % 60 === 0) { const e = G.entities.find((q) => q.alive); if (e) P.teleport({ x: e.pos.x + 1.2, y: e.pos.y + 0.1, z: e.pos.z }); } G.tick(1 / 60); } return G.entities.filter((e) => e.alive).length; });
assert.equal(ko, 0, 'enemies can be defeated');
const run1 = await p.evaluate(() => { const G = HALYARD, P = G.player; G.clear(); P.teleport({ x: -225, y: 0.3, z: 4 }); G.free.begin(G.free.run(1)); for (let i = 0; i < 1200 && G.free.ev; i++) { P.hp = 100; if (i % 60 === 0) { const m = G.free.ev.marks.at(-1); if (m) P.teleport({ x: m.pos.x, y: m.pos.y - 1, z: m.pos.z }); } G.tick(1 / 60); } return G.save.races[1]; }); assert(run1 > 1, 'line run records a time');
const cpu = await p.evaluate(() => { const t = performance.now(); for (let i = 0; i < 300; i++) HALYARD.tick(1 / 60); return (performance.now() - t) / 300; }); console.log(`simulation ${cpu.toFixed(2)} ms per frame`);
await p.evaluate(() => { HALYARD.render(); }); console.log('low quality:', await p.evaluate(() => { const i = HALYARD.renderer.info.render; return `${i.calls} draw calls, ${Math.round(i.triangles / 1000)}k triangles`; }));
const boss = await p.evaluate(() => { const G = HALYARD, P = G.player; G.startStory(4); for (let i = 0; i < 60 * 90 && !G.ui.scr; i++) { P.hp = 100; if (G.cutscene) G.skipAll = true; if (i % 60 === 0 && !G.cutscene) { const e = G.entities.find((q) => q.alive && q.foe), m = G.ui.markers.find((q) => !q.hidden), t = e || m; if (t && P.pos.distanceTo(t.pos) > 6) P.teleport({ x: t.pos.x + 1.5, y: t.pos.y + 0.2, z: t.pos.z }); } if (i % 12 === 0) G.input.edge.add('attack'); G.tick(1 / 60); } return [G.ui.scr, G.save.mission, !!G.save.bosses.bellwether]; });
assert.deepEqual(boss, ['done', 5, true]);
await p.reload(); await p.waitForFunction(() => window.HALYARD?.ui); assert.equal(await p.evaluate(() => HALYARD.save.mission), 5, 'progress persists');
assert.deepEqual(errors, []); console.log('ok'); await b.close();
