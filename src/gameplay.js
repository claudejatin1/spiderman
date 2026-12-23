// Wires combat, missions and free-roam systems into the main loop.
import { G } from './game.js';
import { V } from './util.js';
import { Combat } from './enemies.js';
import { Missions, Dialogue } from './missions.js';
import { FreeRoam } from './freeroam.js';
import { BOSSES } from './bosses.js';

export function installGameplay() {
  G.BOSS = BOSSES; G.inter = []; G.combat = new Combat(); G.dialogue = new Dialogue(); G.missions = new Missions(); G.free = new FreeRoam();
  G.trafficN = () => ({ low: 26, medium: 44, high: 64 })[G.settings.gfx];
  /** Removes every enemy, hazard and prompt. */
  G.clear = () => { for (const e of G.entities.slice()) e.dispose?.(); G.entities.length = 0; G.fx.clearHazards(); G.inter.length = 0; G.combat.tok.clear(); G.bossFocus = null; G.reflect = null; const P = G.player; P.wind.set(0, 0, 0); P.grav = 1; for (const c of G.traffic.cars.filter((c) => c.special)) G.traffic.remove(c); G.world.dyn = G.world.dyn.filter((b) => G.traffic.cars.some((c) => c.box === b)); G.slowT = 0; G.hitstop = 0; G.cutscene = false; G.cam.shot = null; G.ui.cine(false); G.ui.card(); G.ui.timer(null); G.dialogue.clear(); };
  G.reset = () => { G.free.leave(); G.missions.stop(); G.clear(); G.ui.markers.length = 0; G.ui.prompt(null); G.traffic.setCount(G.trafficN()); };
  G.enterFree = () => G.free.enter();
  G.startStory = (i) => { G.reset(); G.ui.close(); G.mode = 'story'; G.paused = false; G.ui.show(true); G.audio.mood = 'roam'; G.missions.start(i); };
  G.onDeath = () => setTimeout(() => { if (G.mode === 'menu') return; const M = G.missions; if (M.active) G.ui.gameOver(() => M.retry()); else G.ui.gameOver(() => { G.free.end(); G.clear(); G.player.revive(); const p = G.player.lastGround || V(2, 0.3, 4); G.player.teleport(V(p.x, p.y + 0.3, p.z)); G.free.refresh(); G.ui.close(); G.paused = false; }); }, 1500);
  G.logic = (dt) => {
    if (G.mode === 'menu') return; const P = G.player; for (const e of G.entities.slice()) if (!e.gone) e.update(dt); for (let i = G.entities.length - 1; i >= 0; i--) if (G.entities[i].gone) G.entities.splice(i, 1); G.combat.update(dt); G.dialogue.update(dt);
    let best = null, bd = 1e9; for (const i of G.inter) { const d = i.pos.distanceTo(P.pos); if (d < i.r && d < bd) { bd = d; best = i; } } const s = G.free.on && G.free.near; if (!best && s) best = { label: s.prompt, fn: s.fn }; G.ui.prompt(best && !G.cutscene ? best.label : null); if (best && G.input.take('interact')) { best.fn(); return; }
    if (G.missions.active) G.missions.update(); else if (G.mode === 'free') { G.free.update(dt); G.audio.mood = G.bossFocus ? 'boss' : G.combat.engaged ? 'fight' : 'roam'; }
    if (P.stats.swings === 1) G.save.award('first'); if (P.vel.length() > 47.3) G.save.award('speed');
  };
}
