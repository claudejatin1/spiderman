// Halyard: movement, line physics, wall climbing and combat moves.
import * as THREE from 'three';
import { V, clamp, damp, dampAng, angDiff, lerp, basisQuat, hdist, rand } from './util.js';
import { G } from './game.js';
import { makeHero, Scarf } from './hero.js';
import { POSES } from './rig.js';
import { Rope } from './fx.js';
import { EDGE, line, RIVER0, RIVER1, WATER_Y } from './world.js';

const UP = V(0, 1, 0), GRAV = 24, RANGE = 70;
const t1 = V(), t2 = V(), t3 = V(), q1 = new THREE.Quaternion();

export class Player {
  constructor(scene) {
    this.rig = makeHero(); scene.add(this.rig.root); this.scarf = new Scarf(scene); this.ropes = [new Rope(scene), new Rope(scene), new Rope(scene), new Rope(scene)]; this.rn = 0;
    this.pos = V(0, 0.2, 0); this.vel = V(); this.r = 0.42; this.h = 1.75; this.yaw = 0; this.quat = new THREE.Quaternion(); this.up = V(0, 1, 0); this.fwd = V(0, 0, 1);
    this.state = 'ground'; this.maxHp = 100; this.hp = 100; this.focus = 0; this.phase = 0; this.t = 0; this.side = 1; this.rope = null; this.contact = {}; this.coyote = 0; this.alive = true;
    this.inv = 0; this.act = null; this.combo = 0; this.comboT = 0; this.chain = 0; this.chainT = 0; this.stun = 0; this.airHop = true; this.flip = 0; this.flipDir = 1; this.trick = 0; this.style = 0; this.calm = 0; this.webHeld = 0; this.grav = 1; this.wind = V(); this.trail = []; this.stats = { swings: 0, perfect: 0, top: 0, dist: 0 };
    const b = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })); scene.add(b); this.blob = b;
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.45, 4), new THREE.MeshBasicMaterial({ color: 0x5fe6ff, transparent: true, opacity: 0.85, depthTest: false })); this.marker.renderOrder = 5; scene.add(this.marker);
  }
  center() { return V(this.pos.x, this.pos.y + 1, this.pos.z); }
  has(id) { return !!G.save?.abilities[id]; }
  teleport(p, yaw = this.yaw) { this.pos.copy(p); this.vel.set(0, 0, 0); this.yaw = yaw; this.fwd.set(Math.sin(yaw), 0, Math.cos(yaw)); this.up.copy(UP); this.drop(); this.state = 'air'; this.wall = null; this.act = null; this.scarf.init = false; }
  revive() { this.hp = this.maxHp; this.alive = true; this.stun = 0; this.inv = 2; this.state = 'air'; this.act = null; this.drop(); }
  drop() { if (this.rope) { this.rope.vis.release(); this.rope = null; } if (this.state === 'swing' || this.state === 'zip') this.state = 'air'; }
  fireLine(p) { const r = this.ropes[this.rn = (this.rn + 1) % this.ropes.length]; r.fire(p); G.audio?.sfx('line'); G.fx.burst(p, 6, { color: 0xffc777, speed: 4, size: 0.18, life: 0.25 }); return r; }
  hand(s) { return this.rig.worldPos(s > 0 ? 'handL' : 'handR', V()); }

  // ---------- anchors ----------
  /** Finds a real surface or mast to swing from, preferring points ahead, above and to alternating sides. */
  findAnchor() {
    const W = G.world, c = this.center(), sp = Math.hypot(this.vel.x, this.vel.z), y = G.cam.yaw; const dir = t1.set(Math.sin(y), 0, Math.cos(y)); if (G.input.my < -0.3) dir.negate(); else if (sp > 6) dir.multiplyScalar(1.5).addScaledVector(t2.set(this.vel.x / sp, 0, this.vel.z / sp), 1).normalize();
    const range = RANGE * (this.has('spool') ? 1.25 : 1), ahead = 15 + sp * 0.42, rise = 28 + clamp(-this.vel.y, 0, 20) * 0.5; const rx = -dir.z * -1, rz = dir.x * -1; const best = [];
    const steer = -G.input.mx * 9; const wish = V(c.x + dir.x * ahead + rx * (this.side * 7 + steer), c.y + rise, c.z + dir.z * ahead + rz * (this.side * 7 + steer));
    const consider = (p, box) => { const d = p.distanceTo(c); if (d > range || d < 6 || p.y < c.y + 5) return; const f = (p.x - c.x) * dir.x + (p.z - c.z) * dir.z; let s = p.distanceTo(wish) + (f < 0 ? 45 - f : 0) + (p.y - c.y < 10 ? 14 : 0); const el = (p.y - c.y) / d; if (el < 0.4) s += (0.4 - el) * 60; best.push([s, p, box]); };
    for (const b of W.query(wish.x, wish.z, 46)) if (b.anchor && b.y1 > c.y + 6) { const p = V(clamp(wish.x, b.x0, b.x1), clamp(wish.y, Math.max(b.y0, c.y + 5), b.y1 - 0.3), clamp(wish.z, b.z0, b.z1)); if (wish.x > b.x0 && wish.x < b.x1 && wish.z > b.z0 && wish.z < b.z1) { const e = [wish.x - b.x0, b.x1 - wish.x, wish.z - b.z0, b.z1 - wish.z], m = e.indexOf(Math.min(...e)); if (m === 0) p.x = b.x0; if (m === 1) p.x = b.x1; if (m === 2) p.z = b.z0; if (m === 3) p.z = b.z1; } consider(p, b); }
    for (const p of W.points) if (Math.abs(p.x - c.x) < range && Math.abs(p.z - c.z) < range) consider(p.clone(), null);
    best.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < Math.min(7, best.length); i++) { const p = best[i][1], d = t3.copy(p).sub(c), l = d.length(); d.divideScalar(l); const h = W.ray(c, d, l + 0.3, false); if (!h) { if (!best[i][1]) continue; return p; } if (h.t > l - 0.6) return p; if (h.box.anchor && h.t > 7 && h.y > c.y + 6) return V(h.x, h.y, h.z); }
    return null;
  }
  startSwing() {
    const a = this.findAnchor(); if (!a) { if (this.t - (this.noA || -9) > 0.8) { this.noA = this.t; G.ui?.hint('No surface in range'); G.audio?.sfx('dry'); } return false; }
    // The line sticks to the wall, but the pivot sits most of the way back over the flight path so arcs follow the street.
    const c = this.center(), hv = Math.hypot(this.vel.x, this.vel.z), yaw = G.cam.yaw, tx = hv > 5 ? this.vel.x / hv : Math.sin(yaw), tz = hv > 5 ? this.vel.z / hv : Math.cos(yaw), lat = (a.x - c.x) * -tz + (a.z - c.z) * tx, hit = a.clone(); a.x += tz * lat * 0.82; a.z -= tx * lat * 0.82;
    const L = a.distanceTo(c); this.act = null; this.state = 'swing'; const vis = this.fireLine(hit); this.rope = { a, hit, L, vis, t: 0, side: this.side, minA: 0 }; this.stats.swings++;
    // convert existing motion into tangential speed so chained swings keep momentum
    const n = t1.copy(c).sub(a).divideScalar(L), sp = this.vel.length(), rad = this.vel.dot(n); if (rad > 0) { this.vel.addScaledVector(n, -rad); const m = this.vel.length(); if (m > 0.5) this.vel.multiplyScalar(lerp(1, Math.min(sp / m, 1.6), 0.85)); }
    if (sp < 14) this.vel.addScaledVector(t2.set(Math.sin(G.cam.yaw), 0, Math.cos(G.cam.yaw)), (14 - sp) * 0.75);
    this.side *= -1; this.trick = 0; this.airHop = true; return true;
  }
  endSwing() {
    if (!this.rope) return; const r = this.rope, c = this.center(), ang = Math.atan2(c.y - r.a.y, Math.hypot(c.x - r.a.x, c.z - r.a.z)); // -pi/2 at the bottom
    const rising = this.vel.y > 2, sp = this.vel.length(); this.drop(); this.state = 'air';
    if (r.t < 0.12) return;
    if (rising) { const good = ang > -1.2 && ang < -0.38 && sp > 17; this.vel.multiplyScalar(good ? 1.1 : 1.03); this.vel.y += good ? 6.5 : 3.5; if (good) { this.stats.perfect++; this.addFocus(3); this.flipOnce(this.stats.perfect % 3); G.ui?.pop('PERFECT RELEASE'); G.audio?.sfx('whoosh'); G.save && G.save.bump?.('perfect'); } }
  }
  startZip() {
    if (this.stun > 0 || this.state === 'zip') return; const W = G.world, o = G.camera.position.clone(), d = G.camera.getWorldDirection(V()), h = W.ray(o, d, 85, true); let p = null;
    if (h && h.t > 6) { p = V(h.x, h.y, h.z); if (h.box && h.axis !== 1 && h.box.y1 - h.y < 9 && h.box.climb) p.y = h.box.y1 + 0.3; else if (h.axis !== 1) p[h.axis === 0 ? 'x' : 'z'] += h.sign * 0.6; }
    if (!p) { let bs = 1e9; for (const r of G.city.roofs) { const q = V(clamp(this.pos.x, r.x - r.w / 2 + 1, r.x + r.w / 2 - 1), r.y + 0.3, clamp(this.pos.z, r.z - r.d / 2 + 1, r.z + r.d / 2 - 1)), l = q.distanceTo(this.pos); if (l < 10 || l > 80) continue; const s = q.clone().sub(o).normalize().dot(d); if (s > 0.86 && l * (2 - s) < bs) { bs = l * (2 - s); p = q; } } }
    if (!p || p.distanceTo(this.pos) > 90) { G.ui?.hint('No ledge in sight'); return; } this.drop(); this.act = null; this.wall = null; this.state = 'zip'; const vis = this.fireLine(p); this.rope = { a: p, vis, t: 0, zip: true, side: 1, from: this.pos.y }; this.vel.multiplyScalar(0.3);
  }
  addFocus(n) { this.focus = clamp(this.focus + n, 0, 100); }
  flipOnce(k = 0) { this.flip = 1; this.flipDir = k === 1 ? -1 : 1; this.flipKind = k; }

  // ---------- main update ----------
  update(dt, I) {
    this.t += dt; this.inv = Math.max(0, this.inv - dt); this.stun = Math.max(0, this.stun - dt); this.comboT -= dt; if (this.comboT < 0) this.combo = 0; if ((this.chainT -= dt) < 0) this.chain = 0; this.calm += dt; if (this.calm > 6 && this.alive) this.hp = Math.min(this.maxHp, this.hp + dt * 7);
    const can = this.alive && !G.cutscene; const mx = can ? I.mx : 0, my = can ? I.my : 0, cy = G.cam.yaw; const w = this.wish ||= V(); w.set(Math.sin(cy) * my - Math.cos(cy) * mx, 0, Math.cos(cy) * my + Math.sin(cy) * mx); this.wishL = Math.min(1, w.length());
    if (can && this.stun <= 0) this.actions(I);
    const n = Math.max(1, Math.ceil(dt / 0.011)), h = dt / n; const px = this.pos.x, pz = this.pos.z; for (let i = 0; i < n; i++) this.step(h, I, can);
    const sp = this.vel.length(); this.stats.top = Math.max(this.stats.top, sp); this.stats.dist += Math.hypot(this.pos.x - px, this.pos.z - pz);
    this.combatTick(dt); this.animate(dt, I); this.hist(dt);
  }
  hist(dt) { if ((this.ht = (this.ht || 0) - dt) < 0) { this.ht = 0.05; this.trail.push({ p: this.pos.clone(), yaw: this.yaw, t: G.time, s: this.state, a: this.act?.pose }); if (this.trail.length > 160) this.trail.shift(); } }
  actions(I) {
    if (I.web) this.webHeld += G.dt; else this.webHeld = 0;
    if (I.hit('web')) { this.webDown = this.t; this.webSwung = false; if (this.state === 'air' && this.pos.y - G.world.floorAt(this.pos.x, this.pos.z, this.pos.y) > 1.2 && !this.aimTarget(26, 0.93)) this.webSwung = this.startSwing(); }
    if (I.web && !this.webSwung && this.t - this.webDown > 0.17 && this.state !== 'swing' && this.state !== 'zip') {
      if (this.state === 'ground') { this.vel.y = 13.5; this.vel.x += Math.sin(G.cam.yaw) * 5; this.vel.z += Math.cos(G.cam.yaw) * 5; this.state = 'air'; this.act = null; this.webDown = this.t + 0.08; G.audio?.sfx('jump'); }
      else if (this.state === 'wall') { this.leaveWall(9, 7); this.webDown = this.t + 0.05; }
      else if (this.vel.y < 9 || this.pos.y > 25) this.webSwung = this.startSwing() || (this.webDown = this.t + 0.12, false);
    }
    if (I.hit('webup')) { if (this.state === 'swing') this.endSwing(); else if (!this.webSwung && this.t - this.webDown < 0.25) this.shootLine(); this.webSwung = true; }
    if (!I.web && this.state === 'swing') this.endSwing();
    if (I.hit('zip')) this.startZip();
    if (I.hit('jump')) this.jump();
    if (I.hit('dodge')) this.dodge();
    if (I.hit('attack')) this.attack();
    if (I.hit('burst')) this.burst();
  }
  jump() {
    if (this.state === 'swing') { this.endSwing(); this.vel.y += 2; return; }
    if (this.state === 'zip') { if (this.has('sling')) { const d = t1.copy(this.rope.a).sub(this.pos).normalize(); this.drop(); this.vel.copy(d).multiplyScalar(36); this.vel.y = Math.max(this.vel.y, 14); this.flipOnce(2); G.audio?.sfx('whoosh'); } return; }
    if (this.state === 'wall') { this.leaveWall(10, 11); this.flipOnce(1); G.audio?.sfx('jump'); return; }
    if (this.state === 'ground' || this.coyote > 0) { this.vel.y = this.sprinting ? 12.5 : 11; this.vel.addScaledVector(this.wish, 2.5); this.state = 'air'; this.coyote = 0; this.act = null; this.airHop = true; G.audio?.sfx('jump'); if (this.plat) { this.vel.x += this.plat.vx; this.vel.z += this.plat.vz; } return; }
    if (this.state === 'air') { if (this.airHop) { this.airHop = false; this.vel.y = Math.max(this.vel.y, 0) + 8.5; this.vel.addScaledVector(this.wish, 4); } const k = this.trick++ % 4; this.flipOnce(k); this.trickPose = k; this.trickT = 0.55; if (this.pos.y > 8) { this.addFocus(2); this.style += 10; G.ui?.pop(['FRONT TUCK', 'BACK LAYOUT', 'CORKSCREW', 'STARFALL'][k]); G.save?.bump?.('tricks'); } G.audio?.sfx('flip'); }
  }
  leaveWall(out, up) { const w = this.wall; if (!w) return; this.vel.set(0, up, 0); this.vel[w.axis === 0 ? 'x' : 'z'] = w.sign * out; this.vel.addScaledVector(this.wish, 3); this.pos[w.axis === 0 ? 'x' : 'z'] += w.sign * 0.1; this.wall = null; this.wallCool = 0.3; this.state = 'air'; }
  dodge() {
    if (this.dodgeCD > this.t) return; this.dodgeCD = this.t + 0.42; if (this.state === 'wall') { this.leaveWall(4, 0); return; } if (this.state === 'swing') this.endSwing(); if (this.state === 'zip') this.drop();
    const d = this.wishL > 0.1 ? this.wish.clone().normalize() : V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); const sp = this.state === 'air' ? 15 : 17; this.vel.x = d.x * sp; this.vel.z = d.z * sp; if (this.state === 'air') this.vel.y = Math.max(this.vel.y, 1.5); this.inv = Math.max(this.inv, 0.36); this.act = { pose: 'dodge', t: 0, d: 0.36, roll: true, dir: d }; G.audio?.sfx('dodge');
    if (G.combat?.perfectDodge()) { this.addFocus(18); G.slowT = this.has('reflex') ? 1.3 : 0.7; G.slowmo = 0.3; this.counterT = 1.6; this.inv = 0.8; G.ui?.pop('PERFECT DODGE', 1); G.audio?.sfx('slow'); if (this.has('after')) { G.fx.burst(this.center(), 30, { color: 0x5fe6ff, speed: 14, life: 0.35 }); for (const e of G.entities) if (e.alive && e.foe && e.pos.distanceTo(this.pos) < 6) e.hit(14, t1.copy(e.pos).sub(this.pos).setY(0).normalize().clone(), { knock: 10 }); } }
  }
  step(h, I, can) {
    const W = G.world, v = this.vel, p = this.pos; this.coyote -= h; this.wallCool = Math.max(0, (this.wallCool || 0) - h);
    const g = GRAV * this.grav;
    if (this.state === 'ground') {
      const slow = this.act ? (this.act.roll ? 1 : 0) : 1, wantRun = I.run || (G.input.touch && this.wishL > 0.97 && G.settings.autorun); const top = (wantRun ? 12 : 5.2) * this.wishL; this.sprinting = wantRun && this.wishL > 0.3;
      if (this.stun > 0 || this.landT > 0) { v.x = damp(v.x, 0, 7, h); v.z = damp(v.z, 0, 7, h); this.landT -= h; } else if (this.act?.roll) { v.x = damp(v.x, 0, 2.5, h); v.z = damp(v.z, 0, 2.5, h); } else if (this.act) { v.x = damp(v.x, 0, 8, h); v.z = damp(v.z, 0, 8, h); } else { const k = Math.hypot(v.x, v.z) > top + 1 ? 4 : 11; v.x = damp(v.x, this.wish.x * (wantRun ? 12 : 5.2), k, h); v.z = damp(v.z, this.wish.z * (wantRun ? 12 : 5.2), k, h); }
      if (slow && this.wishL > 0.08 && this.stun <= 0) this.yaw = dampAng(this.yaw, Math.atan2(this.wish.x, this.wish.z), 13, h);
      v.y -= g * h; if (this.plat) { p.x += this.plat.vx * h; p.z += this.plat.vz * h; }
    } else if (this.state === 'air') {
      const dive = can && I.run && v.y < 0 && !this.act; this.diving = dive; v.y -= g * (dive ? 1.35 : v.y < 0 ? 1.05 : 1) * h; const acc = this.stun > 0 ? 0 : 15; const hs = Math.hypot(v.x, v.z); v.x += this.wish.x * acc * h; v.z += this.wish.z * acc * h; const hs2 = Math.hypot(v.x, v.z), lim = Math.max(13, hs); if (hs2 > lim) { v.x *= lim / hs2; v.z *= lim / hs2; }
      v.multiplyScalar(1 - 0.035 * h); const term = dive ? 62 : 46; if (v.y < -term) v.y = -term; if (hs2 > 1.5 && !this.act) this.yaw = dampAng(this.yaw, Math.atan2(v.x, v.z), 6, h);
    } else if (this.state === 'swing') this.swingStep(h, g);
    else if (this.state === 'zip') { const r = this.rope; r.t += h; const d = t1.copy(r.a).sub(p), l = d.length(); d.divideScalar(l || 1); const sp = Math.min(16 + r.t * 90, 52); v.copy(d).multiplyScalar(sp); this.yaw = Math.atan2(d.x, d.z); if (l < sp * h + 1.1 || r.t > 3) { this.drop(); p.copy(r.a); v.set(d.x * 3, 1.5, d.z * 3); this.state = 'air'; this.airHop = true; } }
    else if (this.state === 'wall') { this.wallStep(h, I, can); return; }
    v.addScaledVector(this.wind, h);
    const before = v.y, sp0 = v.length(), c = W.move(this, h, this.contact);
    if (c.water && p.y <= WATER_Y + 0.9) { this.splash(); return; }
    if (c.ground) {
      this.plat = c.ground.moving ? c.ground : null;
      if (this.state !== 'ground' && v.y <= 0.1) { if (this.state === 'swing') { if (v.length() > 8) { v.y = 0.5; p.y += 0.02; return; } this.drop(); } if (this.state === 'zip') return; this.land(c.fall, sp0); }
      this.coyote = 0.12; this.lastGround = p.clone();
    } else { this.plat = null; if (this.state === 'ground' && (v.y < -1.5 || !this.nearFloor())) this.state = 'air'; }
    if (c.wall && c.wall.box.climb && c.wall.box.y1 - c.wall.box.y0 > 2.5 && this.wallCool <= 0 && !this.act && this.stun <= 0 && can) {
      const w = c.wall, k = w.axis === 0 ? 'x' : 'z', push = -this.wish[k] * w.sign; const go = this.state === 'air' ? (push > 0.35 || w.into > 9) : this.state === 'swing' ? w.into > 5 : this.state === 'zip' ? true : this.state === 'ground' && push > 0.6;
      if (go && p.y < w.box.y1 - 0.2 && p.y + 1 > w.box.y0) this.stick(w, before, sp0);
    } else if (c.wall && this.state === 'zip') this.drop();
  }
  nearFloor() { return this.pos.y - G.world.floorAt(this.pos.x, this.pos.z, this.pos.y + 0.2) < 0.3; }
  swingStep(h, g) {
    const r = this.rope, v = this.vel, p = this.pos; r.t += h; const c = t1.set(p.x, p.y + 1.25, p.z); v.y -= g * h;
    const n = t2.copy(c).sub(r.a); let d = n.length(); n.divideScalar(d); const low = -n.y; // 1 at the bottom of the arc
    // reel in to clear the street, which also feeds energy into the swing
    const floor = G.world.floorAt(p.x, p.z, p.y + 1), want = Math.max(7, r.a.y - floor - 5.6); if (r.L > want) r.L = Math.max(want, r.L - 15 * h); else r.L = Math.max(6, r.L - 1.6 * h);
    const sp = v.length(), cy = G.cam.yaw, fx = Math.sin(cy), fz = Math.cos(cy); const cap = this.has('drive') ? 52 : 44;
    if (sp < cap) { const push = 17 * clamp(low, 0, 1) * (v.y < 3 ? 1 : 0.45), f = Math.max(0.35, this.wishL); v.x += (this.wishL > 0.1 ? this.wish.x : fx) * push * f * h; v.z += (this.wishL > 0.1 ? this.wish.z : fz) * push * f * h; }
    const hs = Math.hypot(v.x, v.z); if (hs > 4) { const a = Math.atan2(v.x, v.z), b = angDiff(a, this.wishL > 0.1 ? Math.atan2(this.wish.x, this.wish.z) : cy), turn = clamp(b, -1.3, 1.3) * 1.15 * h, s = Math.sin(a + turn), co = Math.cos(a + turn); if (Math.abs(b) < 2.4) { v.x = s * hs; v.z = co * hs; } }
    v.multiplyScalar(1 - (sp > cap ? 0.4 : 0.03) * h);
    // rope constraint: project back onto the sphere and remove outward velocity
    const e = d - r.L; if (e > 0) { const k = Math.min(e, 22 * h); p.addScaledVector(n, -k); const rad = v.dot(n); if (rad > 0) v.addScaledVector(n, -rad); }
    if (hs > 1) this.yaw = dampAng(this.yaw, Math.atan2(v.x, v.z), 8, h);
    r.ph = clamp((v.y / Math.max(8, sp)) * 1.25, -1, 1); if (r.t > 0.4 && n.y > -0.12) { this.endSwing(); this.flipOnce(0); }
  }
  // ---------- walls ----------
  stick(w, vy, sp) { this.drop(); this.state = 'wall'; this.wall = { box: w.box, axis: w.axis, sign: w.sign }; this.wv = { u: w.axis === 0 ? this.vel.z : this.vel.x, y: clamp(Math.max(vy, sp * 0.45), -6, 22) }; if (sp < 7) this.wv.y = Math.max(vy, 1); this.vel.set(0, 0, 0); this.wdir = V(0, 1, 0); this.airHop = true; G.audio?.sfx('grab'); G.fx.dust(this.center(), 4, 0xaaaaaa, 2); this.act = null; }
  wallStep(h, I, can) {
    const w = this.wall, b = w.box, p = this.pos, run = I.run; const nx = w.axis === 0 ? w.sign : 0, nz = w.axis === 2 ? w.sign : 0; const ux = -nz, uz = nx; // horizontal tangent
    const cy = G.cam.yaw; let ih = 0, iv = 0; if (can) { const rx = -Math.cos(cy), rz = Math.sin(cy), s = rx * ux + rz * uz, facing = -(Math.sin(cy) * nx + Math.cos(cy) * nz); ih = G.input.mx * (Math.abs(s) > 0.15 ? Math.sign(s) : 1); iv = G.input.my; if (Math.abs(facing) < 0.5) { const fu = Math.sin(cy) * ux + Math.cos(cy) * uz; ih = ih * Math.abs(s) + G.input.my * fu; iv = G.input.my * 0.55; } }
    const top = run ? 14 : 5; const sgn = w.axis === 0 ? uz : ux; let tu = w.tu ?? this.wv.u * sgn; const k = Math.abs(tu) > top || Math.abs(this.wv.y) > top ? 2.2 : 9; tu = damp(tu, ih * top, k, h); this.wv.y = damp(this.wv.y, iv * top, k, h); w.tu = tu;
    p.x += ux * tu * h; p.z += uz * tu * h; p.y += this.wv.y * h; if (w.axis === 0) p.x = w.sign > 0 ? b.x1 + this.r : b.x0 - this.r; else p.z = w.sign > 0 ? b.z1 + this.r : b.z0 - this.r;
    if (b.moving) { p.x += b.vx * h; p.z += b.vz * h; } this.vel.set(ux * tu, this.wv.y, uz * tu); this.wm = Math.hypot(tu, this.wv.y);
    if (this.wm > 0.6) { this.wdir ||= V(0, 1, 0); this.wdir.lerp(t1.set(ux * tu, this.wv.y, uz * tu).normalize(), 1 - Math.exp(-9 * h)).normalize(); }
    if (p.y > b.y1 - 0.55 && this.wv.y > 0) { // mantle
      const q = V(p.x - nx * 1.15, b.y1 + 0.02, p.z - nz * 1.15), above = G.world.query(q.x, q.z, 0.3).find((o) => o !== b && o.y0 < b.y1 + 1.6 && o.y1 > b.y1 + 0.3 && o.climb); if (above) { w.box = above; return; }
      const boost = this.wv.y; p.copy(q); this.wall = null; this.state = 'air'; this.vel.set(-nx * 3, boost > 9 ? boost * 0.55 : 2.2, -nz * 3); this.wallCool = 0.25; this.yaw = Math.atan2(-nx, -nz); if (boost > 9) this.flipOnce(0); return;
    }
    if (p.y + 0.9 < b.y0) { this.wall = null; this.state = 'air'; return; } const g = G.world.floorAt(p.x, p.z, p.y + 0.4); if (p.y <= g + 0.03) { p.y = g; if (iv < 0.2) { this.wall = null; this.state = 'ground'; this.wallCool = 0.3; return; } }
    // wrap around corners
    const lo = w.axis === 0 ? b.z0 : b.x0, hi = w.axis === 0 ? b.z1 : b.x1, key = w.axis === 0 ? 'z' : 'x', c = p[key]; if (c < lo - 0.1 || c > hi + 0.1) { const s = c > hi ? 1 : -1, old = w.sign, ax = w.axis; this.wall = { box: b, axis: ax === 0 ? 2 : 0, sign: s }; const m = ax === 0 ? 'x' : 'z', edge = old > 0 ? (ax === 0 ? b.x1 : b.z1) : (ax === 0 ? b.x0 : b.z0); p[m] = edge - old * 0.05; const n2x = this.wall.axis === 0 ? s : 0, n2z = this.wall.axis === 2 ? s : 0, u2x = -n2z, u2z = n2x; this.wall.tu = Math.abs(tu) * Math.sign(ax === 0 ? u2x * -old : u2z * -old); }
    for (const o of G.world.query(p.x, p.z, this.r)) if (o !== b && o !== this.wall.box && p.y < o.y1 && p.y + 1.7 > o.y0 && p.x > o.x0 - this.r && p.x < o.x1 + this.r && p.z > o.z0 - this.r && p.z < o.z1 + this.r) { p.x -= ux * tu * h * 1.2; p.z -= uz * tu * h * 1.2; w.tu = 0; break; }
    if (g < -1 && p.y < g + 1) this.splash();
  }
  land(fall, sp) {
    this.state = 'ground'; this.airHop = true; this.trick = 0; this.flip = 0; const a = this.act; this.act = null; const hs = Math.hypot(this.vel.x, this.vel.z);
    if (a?.slam) { this.slamHit(fall); return; }
    if (fall > 7) { G.audio?.sfx('land', clamp(fall / 40)); G.fx.dust(this.pos, Math.min(24, fall | 0), 0x9b968c, fall * 0.22); }
    if (fall > 21) { if (hs > 9 && this.wishL > 0.3) { this.act = { pose: 'tuck', t: 0, d: 0.42, spin: 1, roll: true }; this.vel.x *= 0.85; this.vel.z *= 0.85; } else { this.act = { pose: 'land', t: 0, d: fall > 40 ? 0.62 : 0.38 }; this.landT = this.act.d * 0.7; this.vel.multiplyScalar(0.2); G.fx.kick(fall * 0.014); if (fall > 38) { G.fx.crack(this.pos, 3); G.audio?.sfx('slam'); } } }
    else if (fall > 9 && this.wishL < 0.2) { this.act = { pose: 'land', t: 0, d: 0.24 }; this.landT = 0.1; }
  }
  splash() { // quick recovery: hauls out to the nearest bank
    const p = this.pos; if (this.state === 'zip' && this.rope?.rescue) return; G.audio?.sfx('splash'); G.fx.burst(V(p.x, WATER_Y + 0.7, p.z), 40, { color: 0xbfe6f2, speed: 7, up: 7, grav: 16, life: 1, size: 0.5, mix: true, alpha: 0.7 }); let q;
    if (Math.abs(p.x) > EDGE || Math.abs(p.z) > EDGE) q = V(clamp(p.x, -EDGE + 5, EDGE - 5), 0.4, clamp(p.z, -EDGE + 5, EDGE - 5)); else q = V(p.x, 0.4, p.z < (RIVER0 + RIVER1) / 2 ? RIVER0 - 2.4 : RIVER1 + 2.4); if (G.world.isWater(q.x, q.z)) q.z = RIVER0 - 2.4;
    this.drop(); this.wall = null; p.y = Math.max(p.y, 1.6); this.state = 'zip'; this.act = null; this.rope = { a: q, vis: this.fireLine(q), t: 0.1, zip: true, rescue: true, side: 1 }; if (G.mode !== 'menu') this.hp = Math.max(1, this.hp - 4);
  }

  // ---------- combat ----------
  /** Best target within range near the camera or movement direction. */
  aimTarget(range = 30, cone = 0.8, dir = null) { const c = this.center(), d = dir || G.camera.getWorldDirection(t1).clone(); let best = null, bs = -1e9; for (const e of G.entities) { if (!e.alive || !e.foe || e.untargetable) continue; const q = e.center().sub(dir ? c : G.camera.position), l = q.length(), l2 = e.center().distanceTo(c) - e.r; if (l2 > range) continue; const a = q.divideScalar(l).dot(d); if (a < cone && l2 > 4) continue; const s = a * 30 - l2 - (e.immune ? 14 : 0); if (s > bs) { bs = s; best = e; } } return best; }
  shootLine() {
    if (this.shotCD > this.t) return; this.shotCD = this.t + 0.22; const e = this.aimTarget(38, 0.9) || this.nearTarget(16); const from = this.hand(1);
    if (e) { const p = e.linePoint ? e.linePoint() : e.center(); this.faceTo(p); if (!G.world.clear(this.center(), p)) { this.fireLine(p.clone().lerp(from, 0.4)).release(); return; } const r = this.fireLine(p); setTimeout(() => r.release(), 130); this.act = { pose: 'throwL', t: 0, d: 0.22 }; e.lineHit(this); return; }
    const o = G.camera.position, d = G.camera.getWorldDirection(V()), h = G.world.ray(o, d, 60); const p = h ? V(h.x, h.y, h.z) : o.clone().addScaledVector(d, 45); const r = this.fireLine(p); setTimeout(() => r.release(), 110); if (this.state === 'ground') this.yaw = Math.atan2(p.x - this.pos.x, p.z - this.pos.z); if (!this.act) this.act = { pose: 'throwL', t: 0, d: 0.22 }; G.onLine?.(p);
  }
  faceTo(p) { this.yaw = Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  nearTarget(range) { let b = null, bd = range; const fx = this.wishL > 0.2 ? this.wish : t2.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); for (const e of G.entities) { if (!e.alive || !e.foe || e.untargetable) continue; const q = e.center().sub(this.center()), d = q.length() - e.r; const a = (q.x * fx.x + q.z * fx.z) / (q.length() || 1); const s = d - a * 3.5 + (e.immune ? 7 : 0); if (d < range && s < bd) { bd = s; b = e; } } return b; }
  attack() {
    const a = this.act; if (a && a.dmgT !== undefined && a.t < a.d * 0.55) { this.queued = true; return; } if (a?.roll && a.t < 0.15) return; if (this.state === 'wall' || this.state === 'zip') return;
    const inc = G.combat?.incoming(); if (inc || this.counterT > 0) { const e = inc || this.nearTarget(9); if (e) { this.counterT = 0; return this.counter(e); } }
    const air = this.state === 'air' || this.state === 'swing'; if (this.state === 'swing') this.endSwing();
    const e = this.nearTarget(air ? 17 : 8.5); G.reflect?.(this);
    if (air) { if (!e && this.has('slam') && this.pos.y - G.world.floorAt(this.pos.x, this.pos.z, this.pos.y) > 5) { this.act = { pose: 'slam', t: 0, d: 3, slam: true }; this.vel.set(0, -34, 0); return; } this.act = { pose: 'airkick', t: 0, d: 0.42, dmgT: 0.05, reach: 2.4, dmg: 16, e, air: true, knock: 9 }; if (e) { const d = e.center().sub(this.center()), l = d.length(); this.faceTo(e.pos); this.vel.copy(d.divideScalar(l || 1).multiplyScalar(clamp(l * 5, 14, 34))); this.act.track = true; } else this.vel.y = Math.max(this.vel.y, 2); G.audio?.sfx('swish'); return; }
    this.combo = this.comboT > 0 ? this.combo % 4 + 1 : 1; this.comboT = 0.9; const k = this.combo; const M = [null, ['punchL', 0.27, 0.09, 9, 2.5], ['punchR', 0.27, 0.09, 10, 2.5], ['kick', 0.34, 0.13, 13, 5], ['upper', 0.44, 0.14, 19, 13]][k];
    this.act = { pose: M[0], t: 0, d: M[1], dmgT: M[2], dmg: M[3], knock: M[4], reach: 1.9, e, launch: k === 4 && I_jump() ? 11 : 0, fin: k === 4 }; if (e) { this.faceTo(e.pos); const d = Math.max(0, hdist(e.pos, this.pos) - e.r - 0.9); const s = Math.min(d / Math.max(0.07, M[2]), 42); this.vel.x = Math.sin(this.yaw) * s; this.vel.z = Math.cos(this.yaw) * s; this.act.lunge = true; } else { this.vel.x += Math.sin(this.yaw) * 4; this.vel.z += Math.cos(this.yaw) * 4; } G.audio?.sfx('swish');
  }
  counter(e) { this.faceTo(e.pos); const d = V(e.pos.x - this.pos.x, 0, e.pos.z - this.pos.z).normalize(); if (hdist(e.pos, this.pos) > e.r + 3) { this.pos.addScaledVector(d, hdist(e.pos, this.pos) - e.r - 1.4); } this.act = { pose: 'kick', t: 0, d: 0.4 }; this.inv = 0.7; e.interrupt?.(); e.hit(34, d, { knock: 16, counter: true, heavy: true }); this.scored(e, true); G.slowmo = 0.35; G.slowT = 0.35; G.ui?.pop('COUNTER', 1); G.audio?.sfx('counter'); G.fx.impact(e.center(), 0x7fe9ff, 1.6); this.addFocus(12); G.save?.bump?.('counters'); }
  slamHit(fall) { this.act = { pose: 'land', t: 0, d: 0.5 }; this.landT = 0.3; G.fx.crack(this.pos, 5); G.fx.dust(this.pos, 30, 0x9b968c, 12); G.fx.kick(0.7); G.audio?.sfx('slam'); G.fx.wave(this.pos.clone(), { speed: 26, max: 9, hit: false, color: 0x7fe9ff }); for (const e of G.entities) if (e.alive && e.foe && e.pos.distanceTo(this.pos) < 7.5 + e.r) { e.hit(30, t1.copy(e.pos).sub(this.pos).setY(0).normalize().clone(), { knock: 13, launch: 7, heavy: true }); this.scored(e); } }
  burst() { if (!this.has('burst')) { return; } if (this.focus < 100) { G.ui?.hint('Focus not full'); return; } this.focus = 0; this.act = { pose: 'star', t: 0, d: 0.7, spin: 2 }; this.vel.set(0, this.state === 'ground' ? 7 : 3, 0); this.state = 'air'; this.inv = 1; G.audio?.sfx('burst'); G.fx.kick(0.6); const c = this.center(); let n = 0; for (const e of G.entities) if (e.alive && e.foe && e.center().distanceTo(c) < 15 + e.r) { if (n < 4) { const r = this.fireLine(e.center()); setTimeout(() => r.release(), 300); n++; } e.hit(55, t1.copy(e.pos).sub(this.pos).setY(0).normalize().clone(), { knock: 14, heavy: true, wrap: 60 }); this.scored(e); } G.fx.wave(this.pos.clone(), { speed: 34, max: 16, hit: false, color: 0xffb347, h: 2.5 }); }
  scored(e, big) { this.chain++; this.chainT = 3.2; this.addFocus(big ? 8 : 4); G.ui?.chain(this.chain); G.save?.best?.('chain', this.chain); this.calm = 3; }
  combatTick(dt) {
    this.counterT = Math.max(0, (this.counterT || 0) - dt); const a = this.act; if (!a) return; a.t += dt;
    if (a.lunge && a.t < a.dmgT && a.e && hdist(a.e.pos, this.pos) < a.e.r + 1.2) { this.vel.x *= 0.2; this.vel.z *= 0.2; a.lunge = false; } if (a.track && a.e?.alive) { const d = a.e.center().sub(this.center()), l = d.length(); if (l > a.e.r + 1) this.vel.lerp(d.divideScalar(l).multiplyScalar(26), 0.3); }
    if (a.dmgT !== undefined && a.t >= a.dmgT && !a.done) { const c = this.center(), dir = V(Math.sin(this.yaw), 0, Math.cos(this.yaw)); let any = false; for (const e of G.entities) { if (!e.alive || !e.foe || e.untargetable) continue; const q = e.center().sub(c); if (e.big) q.y = clamp(q.y, -1, 1); const d = q.length() - e.r; if (d > a.reach || (e !== a.e && q.normalize().dot(dir) < 0.35)) continue; const m = 1 + (G.save?.level || 0) * 0.05; e.hit(a.dmg * m, dir.clone(), { knock: a.knock, launch: a.launch, heavy: a.fin, air: a.air }); this.scored(e); G.fx.impact(e.big ? c.clone().addScaledVector(dir, 1.2) : e.center().addScaledVector(dir, -e.r * 0.6), a.fin ? 0xffb04a : 0xffe6c0, a.fin ? 1.4 : 1); G.audio?.sfx(a.fin ? 'heavy' : 'punch'); G.fx.kick(a.fin ? 0.25 : 0.1); any = true; }
      if (any || !a.air || a.t > a.d * 0.85) a.done = true; if (any) { G.hitstop = a.fin ? 0.07 : 0.035; if (a.air) { this.vel.set(-dir.x * 3, 7.5, -dir.z * 3); this.airHop = true; a.track = false; a.d = a.t + 0.2; } else { this.vel.x *= 0.3; this.vel.z *= 0.3; } } }
    if (a.t >= a.d) { this.act = null; if (this.queued) { this.queued = false; this.attack(); } }
  }
  hurt(n, dir = V(), o = {}) { // returns false when avoided
    if (!this.alive || G.cutscene || this.inv > 0) return false; const m = G.settings.diff === 'easy' ? 0.55 : G.settings.diff === 'hard' ? 1.4 : 1; this.hp -= n * m; this.calm = 0; this.rig.flash = 1; this.inv = 0.45; this.drop(); if (this.state === 'wall') this.leaveWall(3, 2); this.vel.set(dir.x * (o.knock || 4), o.up ?? 3.5, dir.z * (o.knock || 4)); if (this.state === 'ground') this.state = 'air'; this.act = null; this.stun = Math.max(this.stun, o.stun ?? 0.28); this.chain = 0; G.audio?.sfx('hurt'); G.fx.kick(0.35); G.ui?.hurt(); G.fx.impact(this.center(), 0xff5a4a, 1);
    if (this.hp <= 0) { this.hp = 0; this.alive = false; this.stun = 99; G.slowmo = 0.25; G.slowT = 1.2; G.onDeath?.(); } return true;
  }

  // ---------- animation ----------
  animate(dt, I) {
    const v = this.vel, sp = Math.hypot(v.x, v.z), r = this.rig; let P, k = 12; const up = t1.set(0, 1, 0), fw = t2.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); let off = 0;
    if (!this.alive) { P = POSES.down(); up.set(-fw.x, 0.06, -fw.z); fw.set(0, 1, 0); off = -0.78; }
    else if (this.state === 'wall') { const w = this.wall || { axis: 0, sign: 1 }, m = clamp((this.wm || 0) / 3); this.phase += dt * (3 + (this.wm || 0) * 1.25) * m; const run = (this.wm || 0) > 9; P = run ? POSES.run(this.phase) : POSES.crawl(this.phase, m); fw.set(w.axis === 0 ? -w.sign : 0, 0, w.axis === 2 ? -w.sign : 0); up.copy(this.wdir || UP); if (run) { const n = V(-fw.x, 0, -fw.z); fw.copy(up); up.copy(n).multiplyScalar(1).addScaledVector(this.wdir, 0.35); } off = run ? 0.42 : -0.17; k = 14; }
    else if (this.state === 'swing') { const R = this.rope; P = POSES.swing(R.side, R.ph || 0, this.t); up.copy(R.hit).lerp(R.a, 0.5).sub(this.pos).normalize().lerp(UP, 0.12); const f = V(v.x, v.y * 0.6, v.z); if (f.lengthSq() > 4) fw.copy(f.normalize()); k = 9; }
    else if (this.state === 'zip') { P = POSES.zip(); up.copy(this.rope.a).sub(this.pos).normalize().lerp(UP, 0.15); }
    else if (this.stun > 0.05) P = POSES.hit();
    else if (this.act) { P = POSES[this.act.pose](this.t); k = this.act.dmgT !== undefined ? 26 : 18; }
    else if (this.state === 'air') { if (this.trickT > 0) { this.trickT -= dt; P = [POSES.tuck, POSES.star, POSES.tuck, POSES.star][this.trickPose](); k = 14; } else if (this.diving && v.y < -8) { P = POSES.dive(this.t); up.set(-v.x * 0.8, -v.y, -v.z * 0.8).normalize().negate(); up.set(v.x * 0.9, v.y, v.z * 0.9).normalize(); fw.set(Math.sin(this.yaw), 0.4, Math.cos(this.yaw)); k = 7; } else { P = v.y > 1 ? POSES.jump() : POSES.fall(this.t); k = 8; if (sp > 12) up.addScaledVector(fw, 0.35); } }
    else if (sp > 0.6) { this.phase += dt * (sp > 6.5 ? 3.4 + sp * 0.78 : 2.2 + sp * 1.45); P = sp > 6.5 ? POSES.run(this.phase) : POSES.walk(this.phase); const s = Math.sin(this.phase); if (Math.sign(s) !== this.footS) { this.footS = Math.sign(s); G.audio?.sfx('step', clamp(sp / 12)); } if (sp > 6.5) up.addScaledVector(fw, 0.1); k = 16; }
    else P = G.combat?.engaged ? POSES.guard(this.t) : POSES.idle(this.t);
    r.pose(P, k, dt);
    const s = 1 - Math.exp(-(this.state === 'swing' ? 9 : 14) * dt); basisQuat(q1, fw, up); this.quat.slerp(q1, s); r.root.quaternion.copy(this.quat);
    // flips spin the inner node about the hips
    let fx = 0, fy = 0, fz = 0; if (this.flip > 0) { this.flip = Math.max(0, this.flip - dt * 1.75); const e = 1 - this.flip, a = (e * e * (3 - 2 * e)) * Math.PI * 2; if (this.flipKind === 2) { fy = a; fz = Math.sin(a / 2) * 0.6; } else if (this.flipKind === 3) { fx = -a; fy = a; } else fx = a * this.flipDir; } if (this.act?.spin) { const a = this.act.t / this.act.d * Math.PI * 2 * this.act.spin; if (this.act.spin === 2) fy = a; else fx = a; } if (this.act?.roll && !this.act.spin) fx = this.act.t / this.act.d * Math.PI * 2 * (this.act.dir.x * Math.sin(this.yaw) + this.act.dir.z * Math.cos(this.yaw) < -0.3 ? -1 : 1);
    r.inner.rotation.set(fx, fy, fz); r.inner.position.set(0, -0.96, 0); this.off = damp(this.off || 0, off, 14, dt); r.root.position.set(this.pos.x, this.pos.y + 0.96, this.pos.z);
    if (this.state === 'wall' && this.wall) { const n = this.wall.axis === 0 ? 'x' : 'z'; r.root.position[n] += this.wall.sign * this.off; } else r.root.position.y += this.off;
    r.root.visible = !(this.inv > 0 && G.mode !== 'menu' && this.alive && this.calm < 0.5 && Math.floor(this.t * 22) % 2 === 0);
    const lv = V().copy(v).applyQuaternion(q1.copy(this.quat).invert()); for (const h of r.tails) { const a = clamp(-lv.z * 0.055 + Math.max(0, -lv.y) * -0.05, -1.7, 0.3); h.rotation.x = damp(h.rotation.x, -a + Math.sin(this.t * 13 + h.userData.s) * 0.05 * clamp(v.length() / 12) + 0.08, 8, dt); h.rotation.z = h.userData.s * (0.01 + clamp(v.length() / 60) * 0.3); }
    r.root.updateMatrixWorld(true); const nk = r.worldPos('neck', V(), t3.set(0, 0.03, -0.09)); this.scarf.update(dt, nk, V(1, 0, 0).applyQuaternion(this.quat), v, this.t);
    for (let i = 0; i < this.ropes.length; i++) { const rp = this.ropes[i]; const L = this.rope?.vis === rp ? this.rope.side : 1; rp.update(dt, this.hand(L), G.camera.position); }
    const f = G.world.floorAt(this.pos.x, this.pos.z, this.pos.y + 0.5), hgt = this.pos.y - f; this.blob.position.set(this.pos.x, f + 0.05, this.pos.z); this.blob.visible = hgt < 25 && f > -1 && this.state !== 'wall'; this.blob.material.opacity = (G.settings.gfx === 'low' ? 0.42 : 0.2) * (1 - hgt / 25);
    // anchor preview
    if ((this.pt = (this.pt || 0) - dt) < 0) { this.pt = 0.12; this.preview = this.state === 'air' || this.state === 'swing' ? this.findAnchor() : null; this.hgt = hgt; } const mk = this.marker; mk.visible = !!this.preview && this.state === 'air' && !G.cutscene && hgt > 1.5; if (mk.visible) { mk.position.copy(this.preview); mk.quaternion.copy(G.camera.quaternion); mk.scale.setScalar(mk.position.distanceTo(G.camera.position) * 0.035); mk.rotateZ(this.t * 2); }
  }
}
const I_jump = () => G.input.my > 0.5 || !!G.input.k.Space;
