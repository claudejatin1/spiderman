// Criminals: shared entity behaviour, four archetypes and the attack-turn director.
import * as THREE from 'three';
import { V, clamp, damp, dampAng, hdist, rand, pick } from './util.js';
import { G } from './game.js';
import { humanoid, POSES } from './rig.js';

export class Entity {
  constructor(o) { this.pos = V(); this.vel = V(); this.r = 0.45; this.h = 1.8; this.yaw = 0; this.alive = true; this.foe = true; this.maxHp = this.hp = 50; this.alert = 0; this.contact = {}; this.t = Math.random() * 10; Object.assign(this, o); }
  center() { return V(this.pos.x, this.pos.y + this.h * 0.55, this.pos.z); }
  face(p, k, dt) { this.yaw = dampAng(this.yaw, Math.atan2(p.x - this.pos.x, p.z - this.pos.z), k, dt); }
  dir() { return V(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  dispose() { this.gone = true; if (this.rig) { G.scene.remove(this.rig.root); this.rig.root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach((m) => m.dispose()); } }); this.rig.mesh.skeleton.dispose(); } this.onDispose?.(); }
}

const TYPES = {
  thug: { hp: 46, bulk: 1.05, sh: 0.215, sp: 4.6, dmg: 9, range: 1.9, wind: 0.62, cols: [['#5b3a34', '#2d2f36'], ['#43523f', '#27292e'], ['#4b4f63', '#33302c'], ['#6d5a36', '#262a31']], xp: 8 },
  bruiser: { hp: 120, bulk: 1.55, sh: 0.29, sp: 3.2, dmg: 18, range: 2.5, wind: 0.95, cols: [['#7a4a2a', '#2a2622'], ['#46525c', '#1f2226']], xp: 18, height: 1.18, armor: true },
  runner: { hp: 38, bulk: 0.92, sh: 0.19, sp: 7.4, dmg: 8, range: 2.1, wind: 0.45, cols: [['#23262b', '#a8322c'], ['#1f2a2e', '#c7862a']], xp: 11, height: 0.97 },
  slinger: { hp: 40, bulk: 1, sh: 0.205, sp: 4, dmg: 9, range: 24, wind: 0.95, cols: [['#4d4636', '#3a3a3a'], ['#38465a', '#2a2a2e']], xp: 12, ranged: true },
};
const geoBox = (a, b, c) => new THREE.BoxGeometry(a, b, c);
export class Goon extends Entity {
  constructor(type, pos, o = {}) {
    const T = TYPES[type]; super({ type, T, hp: T.hp, maxHp: T.hp, ...o }); this.pos.copy(pos); const c = pick(T.cols), skin = pick(['#d9a27c', '#a8714d', '#6d4530', '#e6bf9d']), hair = pick(['#2a1d15', '#51351f', '#171717', '#8a6a3c']), mask = pick(['#7d2a2a', '#28414c', '#37332f']);
    const rig = this.rig = humanoid({ bulk: T.bulk, shoulder: T.sh, height: (T.height || 1) * rand(0.97, 1.03), belly: type === 'bruiser' ? 1.12 : 1, rough: 0.8, color: (p, t, a) => { const f = Math.sin(a); if (p === 'head') return t < 0.34 ? hair : t > 0.6 && f > -0.2 ? mask : skin; if (p === 'hand') return type === 'bruiser' ? '#23211f' : skin; if (p === 'neck') return skin; if (p === 'fore') return type === 'thug' && t > 0.3 ? skin : c[0]; if (p === 'torso') return t > 0.76 ? c[1] : f > 0.9 && type !== 'runner' ? '#cfc8ba' : c[0]; if (p === 'arm') return c[0]; if (p === 'foot') return '#17181a'; return c[1]; } }); G.scene.add(rig.root);
    if (type === 'thug') rig.attach('handR', new THREE.CylinderGeometry(0.03, 0.022, 0.75, 8).rotateX(Math.PI / 2), '#8a8d90', 0, -0.07, 0.24, { metal: 0.8 });
    if (type === 'bruiser') { rig.attach('chest', geoBox(0.62, 0.5, 0.1), '#5e666b', 0, 0.06, 0.2, { metal: 0.6, rot: [-0.1, 0, 0] }); rig.attach('foreL', geoBox(0.1, 0.95, 0.7), '#6b7479', 0.16, -0.08, 0.02, { metal: 0.6 }); rig.attach('head', new THREE.SphereGeometry(0.125, 14, 8, 0, 6.3, 0, 1.6), '#c98a24', 0, 0.13, 0, { scale: [1, 1.05, 1.15] }); }
    if (type === 'runner') { rig.attach('head', new THREE.TorusGeometry(0.075, 0.03, 8, 14), '#c7d6da', 0, 0.12, 0.07, { metal: 0.5 }); rig.attach('handR', geoBox(0.02, 0.05, 0.34), '#cfd6d8', 0, -0.07, 0.15, { metal: 0.9, rough: 0.2 }); }
    if (type === 'slinger') { const g = geoBox(0.05, 0.09, 0.5); rig.attach('handR', g, '#2a2c2e', 0, -0.1, 0.06, { rot: [Math.PI / 2, 0, 0], metal: 0.6 }); rig.attach('chest', geoBox(0.3, 0.26, 0.14), '#4b4233', 0, 0, -0.17); rig.attach('head', new THREE.CylinderGeometry(0.09, 0.15, 0.09, 12), '#3b3f36', 0, 0.22, -0.01); }
    // coil shown when tied
    this.coil = new THREE.Group(); for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.TorusGeometry(0.27 * T.bulk, 0.022, 6, 20).rotateX(Math.PI / 2), COILM); m.position.y = -0.18 + i * 0.09; m.rotation.z = Math.sin(i * 2) * 0.2; this.coil.add(m); } this.coil.visible = false; rig.bones.chest.add(this.coil);
    this.state = 'idle'; this.st = 0; this.wrap = 0; this.cd = rand(0.4, 2); this.orbit = rand(-1, 1); this.phase = rand(0, 6); this.yaw = rand(0, 6); this.fallA = 0;
  }
  set(s, d = 0) { this.state = s; this.st = d; if (s !== 'wind') { this.alert = 0; } }
  interrupt() { if (this.state === 'wind') { this.set('stag', 0.5); this.cd = 2; } }
  lineHit() { // tying up is a finisher on weakened targets
    if (!this.alive) return; const k = G.player.has('bind') ? 2 : 1; const weak = this.hp / this.maxHp < 0.35; this.wrap = Math.min(100, this.wrap + (this.type === 'bruiser' ? 17 : 34) * k * (weak ? 2 : 1)); this.hit(4, this.center().sub(G.player.center()).setY(0).normalize(), { knock: 1.5, line: true }); G.audio.sfx('bind'); if (this.alive && this.wrap >= 100) this.tie();
  }
  tie() { this.coil.visible = true; this.state = 'bound'; this.die(true); }
  hit(d, dir, o = {}) {
    if (!this.alive) return; const shielded = this.T.armor && !o.heavy && !o.air && !o.line && this.state !== 'stag' && this.state !== 'down' && this.dir().dot(dir) < -0.3; if (shielded) { d *= 0.15; G.audio.sfx('clack'); if (!this.told) { this.told = 1; G.ui.hint('Shield! Dodge behind, strike from the air, or finish a combo.'); } }
    this.hp -= d; this.rig.flash = 1; if (o.wrap) this.wrap = Math.min(100, this.wrap + o.wrap); if (this.hp <= 0) { this.vel.set(dir.x * ((o.knock || 4) + 4), 5, dir.z * ((o.knock || 4) + 4)); this.die(false); return; }
    if (shielded) return; const kb = (o.knock || 3) / (this.T.armor ? 2 : 1); this.vel.x = dir.x * kb; this.vel.z = dir.z * kb; if (o.launch) this.vel.y = o.launch / (this.T.armor ? 2 : 1); else if (o.air && this.pos.y > G.world.floorAt(this.pos.x, this.pos.z, this.pos.y + 0.3) + 0.6) this.vel.y = 6.5; if (o.counter || (o.knock || 0) > 10) this.set('down', rand(0.9, 1.4)); else if (!o.line || Math.random() < 0.6) this.set('stag', o.line ? 0.55 : 0.42);
  }
  die(tied) { this.alive = false; this.alert = 0; this.deadT = 0; this.tied = tied; G.audio.sfx('ko', 1, this.pos); if (!this.quiet) { G.save.bump('ko'); G.save.gain(this.T.xp); } this.onDown?.(this); if (G.player.nearTarget(20) === null) { G.slowmo = 0.3; G.slowT = 0.5; } }
  update(dt) {
    this.t += dt; this.st -= dt; this.cd -= dt; const P = G.player, W = G.world, p = this.pos; let pose, k = 11; const floor = W.floorAt(p.x, p.z, p.y + 0.4), airb = p.y > floor + 0.08; this.wrap = Math.max(0, this.wrap - dt * 6);
    if (!this.alive) { this.deadT += dt; this.vel.x = damp(this.vel.x, 0, airb ? 0.6 : 5, dt); this.vel.z = damp(this.vel.z, 0, airb ? 0.6 : 5, dt); this.fallA = damp(this.fallA, this.tied && !airb && this.deadT < 0.5 ? 0.2 : 1, 7, dt); pose = this.tied ? POSES.bound(this.deadT < 6 ? this.t : 0) : POSES.down(); if (this.deadT > 14 || (this.deadT > 5 && hdist(p, P.pos) > 60)) { this.dispose(); return; } }
    else {
      const d = hdist(p, P.pos), T = this.T, dy = Math.abs(P.pos.y - p.y), aware = this.aware || (d < 17 && dy < 9) || this.hp < this.maxHp; if (aware && !this.aware) { this.aware = true; for (const e of G.entities) if (e.T && hdist(e.pos, p) < 16) e.aware = true; } if (this.aware && d > 75) this.aware = false;
      let mx = 0, mz = 0, sp = 0; const busy = this.state === 'stag' || this.state === 'down';
      if (busy) { this.fallA = damp(this.fallA, this.state === 'down' ? 1 : 0, 8, dt); pose = this.state === 'down' ? POSES.down() : POSES.hit(); if (this.st <= 0 && !airb) this.set('fight'); }
      else if (this.fleeTo) { this.fallA = damp(this.fallA, 0, 8, dt); const q = this.fleeTo; const l = hdist(q, p); mx = (q.x - p.x) / l; mz = (q.z - p.z) / l; sp = T.sp * 1.5; this.face(q, 8, dt); if (l < 2) this.fled = true; }
      else if (!this.aware || !P.alive) { this.fallA = 0; pose = this.idlePose ? POSES[this.idlePose](this.t) : POSES.idle(this.t); if (this.lookAt) this.face(this.lookAt, 5, dt); }
      else if (this.state === 'wind') { this.face(P.pos, this.st > 0.18 ? 12 : 1, dt); pose = T.ranged ? POSES.aim() : this.type === 'bruiser' ? POSES.raise() : { ...POSES.punchL(), armR: [0.9, 0, -0.7], foreR: [-1.7] }; k = 9; this.alert = this.st < 0.3 && !T.ranged ? 1 : T.ranged ? 2 : 1; if (T.ranged && this.st > 0.25) this.aimP = P.center(); if (T.ranged) this.laser(true); if (this.st <= 0) this.strike(d, dy); }
      else if (this.state === 'swing') { pose = this.type === 'bruiser' ? POSES.slam() : POSES.punchR(); if (T.ranged) pose = POSES.aim(); k = 24; if (this.st <= 0) this.set('fight'); }
      else { this.fallA = damp(this.fallA, 0, 7, dt); this.face(P.pos, 8, dt); const ux = (P.pos.x - p.x) / (d || 1), uz = (P.pos.z - p.z) / (d || 1); const D = G.combat; if (T.ranged) { if (d < 8) { mx = -ux; mz = -uz; sp = T.sp; } else if (d > T.range * 0.8) { mx = ux; mz = uz; sp = T.sp; } else { mx = -uz * this.orbit; mz = ux * this.orbit; sp = 1.2; } if (this.cd <= 0 && d < T.range && D.take(this) && W.clear(this.center(), P.center())) this.windup(); }
        else if (dy > 5) { mx = -uz * this.orbit; mz = ux * this.orbit; sp = 1.5; } else if (D.has(this)) { mx = ux; mz = uz; sp = T.sp * 1.15; if (d < T.range) { sp = 0; if (this.cd <= 0) this.windup(); } } else { const ring = 4.2 + (this.type === 'bruiser' ? 0.8 : 0); if (d > ring + 1) { mx = ux; mz = uz; sp = T.sp; } else if (d < ring - 1) { mx = -ux; mz = -uz; sp = 2; } else { mx = -uz * Math.sign(this.orbit); mz = ux * Math.sign(this.orbit); sp = 1.6; if (Math.random() < dt * 0.3) this.orbit *= -1; } if (this.cd <= 0 && d < 9) D.take(this); }
        for (const e of G.entities) if (e !== this && e.alive && e.T) { const q = hdist(e.pos, p); if (q < 1.5 && q > 0.01) { mx += (p.x - e.pos.x) / q * 0.8; mz += (p.z - e.pos.z) / q * 0.8; sp = Math.max(sp, 1.5); } } }
      if (sp > 0 && !busy) { const l = Math.hypot(mx, mz) || 1; this.vel.x = damp(this.vel.x, mx / l * sp, 8, dt); this.vel.z = damp(this.vel.z, mz / l * sp, 8, dt); } else if (!airb) { this.vel.x = damp(this.vel.x, 0, 7, dt); this.vel.z = damp(this.vel.z, 0, 7, dt); }
      const hs = Math.hypot(this.vel.x, this.vel.z); if (!pose) { if (hs > 0.5) { this.phase += dt * (hs > 4 ? 3 + hs * 0.8 : 2 + hs * 1.4) * (this.dir().dot(_v.set(this.vel.x, 0, this.vel.z)) < 0 ? -1 : 1); pose = hs > 4 ? POSES.run(this.phase) : { ...POSES.walk(this.phase), armL: [-0.95, 0, 0.2], armR: [-0.75, 0, -0.25], foreL: [-1.5], foreR: [-1.7] }; } else pose = POSES.guard(this.t); }
    }
    if (this.state !== 'wind' && this.las) this.laser(false); this.vel.y -= 22 * dt; const c = W.move(this, dt, this.contact); if (c.water) { this.vel.set(0, 0, 0); if (this.alive) { this.hp = 0; this.die(false); } this.dispose(); G.audio.sfx('splash', 1, p); return; }
    this.rig.pose(pose, k, dt); const R = this.rig.root; R.position.copy(p); const f = this.fallA; R.rotation.set(-f * 1.5, this.yaw, 0, 'YXZ'); R.position.y += f * 0.16; R.visible = p.distanceTo(G.camera.position) < 170;
  }
  windup() { this.set('wind', this.T.wind * (G.settings.diff === 'hard' ? 0.82 : G.settings.diff === 'easy' ? 1.25 : 1)); this.alert = 1; G.audio.sfx('warn', 0.8, this.pos); }
  strike(d, dy) {
    const P = G.player, T = this.T; this.set('swing', 0.32); this.cd = rand(1.6, 3.4); G.combat.free(this);
    if (T.ranged) { const from = this.rig.worldPos('handR'), to = this.aimP || P.center(), v = to.clone().sub(from).normalize(); G.audio.sfx('shoot', 1, this.pos); G.fx.impact(from, 0xffd27a, 0.6); G.fx.shot({ pos: from, vel: v.multiplyScalar(46), r: 0.13, dmg: T.dmg, color: 0xffb347, glow: 3, life: 1.4 }); return; }
    G.audio.sfx('swish', 1, this.pos); const reach = T.range + 0.7; if (this.type === 'bruiser') { G.fx.dust(this.pos.clone().addScaledVector(this.dir(), 1.6), 12); G.audio.sfx('land', 1, this.pos); } else this.vel.addScaledVector(this.dir(), 4); if (d < reach && dy < 1.8 && this.dir().dot(_v.set(P.pos.x - this.pos.x, 0, P.pos.z - this.pos.z).normalize()) > 0.3) P.hurt(T.dmg, this.dir(), { knock: this.type === 'bruiser' ? 12 : 5 });
  }
  laser(on) { if (!on) { this.las?.kill(); this.las = null; return; } this.las ||= G.fx.beam(0xff4030, 0.03); this.las.set(this.rig.worldPos('handR'), this.aimP || G.player.center()); }
  dispose() { this.las?.kill(); super.dispose(); }
}
const COILM = new THREE.MeshStandardMaterial({ color: 0xf0a020, roughness: 0.6, emissive: 0x552f00 }), _v = V();

/** Decides whose turn it is to attack, so groups press the player without dogpiling. */
export class Combat {
  constructor() { this.tok = new Set(); }
  get max() { return G.settings.diff === 'easy' ? 1 : G.settings.diff === 'hard' ? 3 : 2; }
  has(e) { return this.tok.has(e); }
  take(e) { if (this.tok.has(e)) return true; if (this.tok.size >= this.max) return false; this.tok.add(e); return true; }
  free(e) { this.tok.delete(e); }
  threats() { const P = G.player.pos; return G.entities.filter((e) => e.alive && e.alert && e.st !== undefined && ((e.T?.ranged && e.st < 0.4) || hdist(e.pos, P) < (e.reach || e.T?.range || 3) + e.r + 2.2)); }
  perfectDodge() { return this.threats().some((e) => e.st < 0.5) || G.fx.zones.some((z) => z.time - z.t < 0.38 && G.fx.inZone(z, G.player.pos)) || G.fx.shots.some((s) => !s.friendly && s.pos.distanceTo(G.player.center()) < 5) || G.fx.rings.some((r) => r.hit && !r.done && Math.abs(Math.hypot(G.player.pos.x - r.m.position.x, G.player.pos.z - r.m.position.z) - r.r) < 3.5); }
  incoming() { return this.threats().find((e) => !e.T?.ranged && !e.noCounter && e.st < 0.32 && e.st > 0 && hdist(e.pos, G.player.pos) < (e.reach || e.T?.range || 3) + e.r + 1.6); }
  update(dt) { for (const e of this.tok) if (!e.alive || e.gone || e.state === 'down' || hdist(e.pos, G.player.pos) > 22 && !e.T.ranged) this.tok.delete(e); this.engaged = G.entities.some((e) => e.alive && e.foe && (e.aware || e.boss) && hdist(e.pos, G.player.pos) < 32); }
  spawn(type, pos, o) { const e = new Goon(type, pos, o); G.entities.push(e); return e; }
  /** Drops a group around a point on open ground. */
  group(center, types, o = {}) { return types.map((t, i) => { let p; for (let n = 0; n < 12; n++) { const a = i / types.length * 6.28 + rand(-0.4, 0.4) + n, r = (o.radius || 4) * rand(0.7, 1.15); p = V(center.x + Math.cos(a) * r, center.y + 0.3, center.z + Math.sin(a) * r); const f = G.world.floorAt(p.x, p.z, center.y + 1.5); if (Math.abs(f - center.y) < 1.2) { p.y = f + 0.05; break; } } return this.spawn(t, p, { lookAt: center, ...o }); }); }
}
