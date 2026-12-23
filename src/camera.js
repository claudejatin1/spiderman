// Third-person camera with collision, speed-based FOV, auto-follow, shake and scripted shots.
import { V, clamp, damp, dampAng, angDiff } from './util.js';
import { G } from './game.js';
export class Cam {
  constructor(c) { this.c = c; this.yaw = 0; this.pitch = -0.12; this.dist = 6; this.look = V(); this.d = 6; this.fov = 62; this.shot = null; this.roll = 0; this.t = 0; }
  snap() { this.look.copy(G.player.center()); this.d = this.dist; }
  update(dt, I) {
    const P = G.player, c = this.c; this.t += dt;
    if (this.shot) { this.shot(dt, c); c.updateProjectionMatrix(); return; }
    this.yaw -= I.lx; this.pitch = clamp(this.pitch - I.ly, -1.25, 1.1); const sp = P.vel.length(), idle = G.real - I.lastLook, hs = Math.hypot(P.vel.x, P.vel.z), foc = G.bossFocus;
    if (foc?.alive && idle > 0.8 && P.pos.distanceTo(foc.pos) < 80) { const d = foc.center().sub(P.center()); this.yaw = dampAng(this.yaw, Math.atan2(d.x, d.z), I.touch ? 2.6 : 1.5, dt); this.pitch = damp(this.pitch, clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)) * 0.6 - 0.2, -0.7, 0.6), 1.5, dt); }
    else if (hs > 5 && idle > (I.touch ? 0.5 : 1.1) && P.state !== 'wall') { const a = angDiff(this.yaw, Math.atan2(P.vel.x, P.vel.z)); if (Math.abs(a) < 2.3) this.yaw += a * (1 - Math.exp(-(P.state === 'swing' ? 1.7 : 1.1) * (I.touch ? 1.5 : 1) * dt)); this.pitch = damp(this.pitch, clamp(P.state === 'ground' ? -0.14 : -0.1 + P.vel.y * 0.009, -0.55, 0.25), 1.1, dt); }
    const want = P.state === 'wall' ? 6.2 : 5.4 + clamp(sp / 45) * 3.4 + (foc?.alive ? foc.camD || 1.5 : 0); this.dist = damp(this.dist, want, 3, dt); const k = P.state === 'zip' ? 12 : 22; const tx = P.pos.x, ty = P.pos.y + 1.45, tz = P.pos.z; this.look.x = damp(this.look.x, tx, k, dt); this.look.y = damp(this.look.y, ty, k * 0.8, dt); this.look.z = damp(this.look.z, tz, k, dt); if (this.look.distanceTo(P.pos) > 14) this.look.set(tx, ty, tz);
    const cp = Math.cos(this.pitch), f = V(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp), back = f.clone().negate(); const right = V(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); const o = this.look.clone().addScaledVector(right, this.sh = damp(this.sh || 0.42, foc?.alive || G.combat?.engaged ? 1.15 : 0.42, 3, dt)).addScaledVector(V(0, 1, 0), 0.25);
    const h = G.world.ray(o, back, this.dist + 0.4, true), lim = h ? Math.max(0.9, h.t - 0.35) : this.dist; this.d = lim < this.d ? lim : damp(this.d, lim, 5, dt); c.position.copy(o).addScaledVector(back, this.d);
    const s = G.fx.shake * G.settings.shake; if (s > 0.01) { c.position.x += Math.sin(this.t * 71) * s * 0.35; c.position.y += Math.sin(this.t * 83) * s * 0.35; c.position.z += Math.cos(this.t * 67) * s * 0.35; }
    c.lookAt(V().copy(c.position).add(f)); this.roll = damp(this.roll, P.state === 'swing' ? clamp(-angDiff(this.yaw, Math.atan2(P.vel.x, P.vel.z)) * 0.18, -0.16, 0.16) : 0, 4, dt); c.rotateZ(this.roll);
    const portrait = c.aspect < 1 ? 12 : 0; this.fov = damp(this.fov, 62 + portrait + clamp((sp - 8) / 40) * 24, 4, dt); if (Math.abs(c.fov - this.fov) > 0.05) { c.fov = this.fov; c.updateProjectionMatrix(); }
  }
}
