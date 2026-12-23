// Progress and settings in localStorage. Falls back to memory when storage is blocked.
import { G } from './game.js';
const KS = 'halyard.save.v1', KO = 'halyard.settings.v1';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export const ABILITIES = {
  sling: ['Slingshot', 'Press JUMP during a zip to launch far past the ledge.'],
  spool: ['Long Spool', 'Lines reach 25% further.'],
  burst: ['Spool Burst', 'With full focus, press R (BURST) to lash everything nearby.'],
  slam: ['Anchor Slam', 'ATTACK in high air with no target to crash down on the street.'],
  reflex: ['Reflex Tuning', 'Perfect dodges slow time for longer.'],
  after: ['Backlash', 'Perfect dodges strike everyone around you.'],
  drive: ['Overdrive Reel', 'Raises your top swing speed.'],
  bind: ['Double Hitch', 'Line shots tie enemies up twice as fast.'],
};
export const ACHIEVEMENTS = {
  first: ['First Line Out', 'Swing for the first time'], perfect: ['Clean Letting Go', 'Make 25 perfect releases', 25], speed: ['Terminal', 'Reach 170 km/h'], tricks: ['Showing Off', 'Land 30 air tricks', 30],
  roofs: ['Roof Inspector', 'Stand on 40 different rooftops', 40], knots: ['Knot Collector', 'Find all 24 brass knots', 24], ko: ['Crowd Control', 'Defeat 60 criminals', 60], chain: ['Unbroken', 'Reach a 20-hit chain'],
  counters: ['Read You', 'Land 15 counters', 15], crimes: ['Night Shift', 'Resolve 12 street crimes', 12], races: ['Line Runner', 'Earn gold in every line run', 4], bosses: ['Eight Down', 'Defeat all eight bosses', 8], story: ['Still Standing', 'Finish the story'],
};
const fresh = () => ({ mission: 0, done: {}, xp: 0, level: 0, abilities: {}, knots: [], stats: {}, ach: {}, races: {}, bosses: {}, roofs: [], pos: null, hour: 9.2 });
export class Save {
  constructor() { Object.assign(this, fresh(), read(KS) || {}); this.dirty = false; this.t = 0; }
  get exists() { return this.mission > 0 || this.xp > 0 || this.knots.length > 0; }
  flush() { this.dirty = false; const { dirty, t, ...d } = this; if (G.player && G.mode === 'free') d.pos = [G.player.pos.x, G.player.pos.y, G.player.pos.z].map((v) => +v.toFixed(1)); if (G.env) d.hour = +G.env.hour.toFixed(2); write(KS, d); }
  tick(dt) { if ((this.t += dt) > 8) { this.t = 0; if (this.dirty || G.mode !== 'menu') this.flush(); } }
  wipe() { Object.assign(this, fresh()); this.flush(); }
  bump(k, n = 1) { this.stats[k] = (this.stats[k] || 0) + n; this.dirty = true; const a = ACHIEVEMENTS[k]; if (a?.[2] && this.stats[k] >= a[2]) this.award(k); }
  best(k, v) { if (v > (this.stats[k] || 0)) this.stats[k] = v; if (k === 'chain' && v >= 20) this.award('chain'); }
  award(k) { if (this.ach[k]) return; this.ach[k] = 1; this.dirty = true; G.ui?.toast('ACHIEVEMENT', ACHIEVEMENTS[k][0]); G.audio?.sfx('award'); }
  gain(n) { this.xp += n; const l = Math.min(20, Math.floor(Math.sqrt(this.xp / 120))); G.ui?.pop(`+${n} XP`); if (l > this.level) { this.level = l; G.player.maxHp = 100 + l * 5; G.player.hp = G.player.maxHp; G.ui?.toast('LEVEL UP', `Level ${l + 1}: more health and damage`); G.audio?.sfx('award'); } this.dirty = true; }
  unlock(k) { if (this.abilities[k]) return false; this.abilities[k] = 1; this.dirty = true; return true; }
}
export const DEFAULTS = { gfx: 'medium', adaptive: true, sens: 1, invert: false, shake: 1, music: 0.6, sfx: 0.8, diff: 'normal', autorun: true, haptics: true, fps: false, device: null };
export function loadSettings(touch) { const low = touch && ((navigator.deviceMemory || 4) < 4 || (navigator.hardwareConcurrency || 4) < 6); return { ...DEFAULTS, gfx: touch ? (low ? 'low' : 'medium') : 'high', ...(read(KO) || {}) }; }
export const storeSettings = () => write(KO, G.settings);
