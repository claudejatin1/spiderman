// Pooled visual effects: particles, lines, telegraph zones, shockwaves, beams, projectiles and floating debris.
import * as THREE from 'three';
import { V, clamp, rand, damp } from './util.js';
import { G } from './game.js';

const MAXP = 1400;
export class FX {
  constructor(scene, glow) {
    this.scene = scene; this.budget = 1; this.shake = 0;
    const mk = (blend) => {
      const g = new THREE.BufferGeometry(); const A = (n, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(MAXP * s), s).setUsage(THREE.DynamicDrawUsage)); A('position', 3); A('color', 4); A('size', 1);
      const m = new THREE.ShaderMaterial({ uniforms: { map: { value: glow }, scale: { value: 400 } }, vertexShader: 'attribute float size;attribute vec4 color;varying vec4 vC;uniform float scale;void main(){vC=color;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=min(size*scale/-p.z,220.);gl_Position=projectionMatrix*p;}', fragmentShader: 'uniform sampler2D map;varying vec4 vC;void main(){vec4 t=texture2D(map,gl_PointCoord);gl_FragColor=vec4(vC.rgb,vC.a*t.a);if(gl_FragColor.a<.01)discard;\n#include <colorspace_fragment>\n}', transparent: true, depthWrite: false, blending: blend });
      const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p); return { p, g, m, n: 0, d: Array.from({ length: MAXP }, () => ({ life: 0 })) };
    };
    this.add = mk(THREE.AdditiveBlending); this.mix = mk(THREE.NormalBlending); this.col = new THREE.Color();
    // telegraph discs and rings
    this.zones = []; this.rings = []; this.beams = []; this.shots = []; this.cracks = [];
    this.discG = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2); this.ringG = new THREE.RingGeometry(0.93, 1, 56).rotateX(-Math.PI / 2); this.waveG = new THREE.CylinderGeometry(1, 1, 1, 56, 1, true); this.beamG = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.shotG = { ball: new THREE.SphereGeometry(1, 16, 12), plate: new THREE.CylinderGeometry(1, 1, 0.16, 20), box: new THREE.BoxGeometry(1.4, 1, 1.7), ice: new THREE.IcosahedronGeometry(1, 0), note: new THREE.TorusGeometry(0.8, 0.28, 8, 16) };
  }
  part(o) { // {pos, vel, life, size, grow, color, alpha, grav, drag, mix}
    if (this.budget < 1 && Math.random() > this.budget) return;
    const s = o.mix ? this.mix : this.add, d = s.d[s.n]; s.n = (s.n + 1) % MAXP; this.col.set(o.color ?? 0xffffff);
    Object.assign(d, { x: o.pos.x, y: o.pos.y, z: o.pos.z, vx: o.vel?.x || 0, vy: o.vel?.y || 0, vz: o.vel?.z || 0, life: o.life || 0.5, max: o.life || 0.5, size: o.size || 0.3, grow: o.grow || 0, r: this.col.r, g: this.col.g, b: this.col.b, a: o.alpha ?? 1, grav: o.grav || 0, drag: o.drag || 0 });
  }
  burst(pos, n, o = {}) { const sp = o.speed || 6; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, u = o.flat ? rand(0, 0.35) : rand(-1, 1), k = Math.sqrt(1 - u * u), v = sp * rand(0.35, 1); this.part({ ...o, pos, vel: { x: Math.cos(a) * k * v + (o.dir?.x || 0), y: u * v + (o.up || 0) + (o.dir?.y || 0), z: Math.sin(a) * k * v + (o.dir?.z || 0) }, life: (o.life || 0.5) * rand(0.6, 1.2), size: (o.size || 0.25) * rand(0.6, 1.3) }); } }
  impact(pos, color = 0xffd9a0, k = 1) { this.burst(pos, 14 * k, { color, speed: 9 * k, size: 0.28, life: 0.3, drag: 3 }); this.part({ pos, size: 1.6 * k, grow: 9 * k, life: 0.14, color, alpha: 0.9 }); }
  dust(pos, n = 14, color = 0x9b968c, sp = 5) { this.burst(pos, n, { color, speed: sp, size: 0.9, grow: 2.4, life: 0.9, drag: 3, mix: true, alpha: 0.4, flat: true }); }
  explode(pos, r = 4, color = 0xff8a3c) { this.burst(pos, 26, { color, speed: r * 3.2, size: 0.9, life: 0.5, drag: 3 }); this.burst(pos, 16, { color: 0x3a3532, speed: r * 1.5, size: 1.6, grow: 3, life: 1.3, drag: 2, mix: true, alpha: 0.55, up: 2 }); this.part({ pos, size: r, grow: r * 7, life: 0.18, color: 0xfff0cf }); this.kick(0.5, pos); }
  kick(a, pos = null) { const d = pos ? pos.distanceTo(G.player.pos) : 0; this.shake = Math.min(1.2, Math.max(this.shake, a * clamp(1.3 - d / 45))); }
  crack(pos, r = 3) { const g = new THREE.Group(), m = this.crackMat ||= new THREE.MeshBasicMaterial({ color: 0x0c0c0e, transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -4 }); for (let i = 0; i < 9; i++) { const l = r * rand(0.5, 1), s = new THREE.Mesh(this.crackG ||= new THREE.PlaneGeometry(0.12, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), m); s.scale.set(rand(0.8, 2), 1, l); s.rotation.y = i / 9 * 6.28 + rand(-0.3, 0.3); g.add(s); } g.position.copy(pos); g.position.y += 0.03; this.scene.add(g); this.cracks.push({ g, t: 12 }); if (this.cracks.length > 12) this.scene.remove(this.cracks.shift().g); }
  /** Ground warning that fills, then fires cb. shape: {r} circle or {w,l,ry} lane. */
  zone(pos, r, time, cb, { color = 0xff3b30, w = 0, l = 0, ry = 0, y = null } = {}) {
    const mat = (o) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6 });
    const g = new THREE.Group(), lane = w > 0; const geo = lane ? (this.laneG ||= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5)) : this.discG;
    const base = new THREE.Mesh(geo, mat(0.2)), fill = new THREE.Mesh(geo, mat(0.36)); g.add(base, fill); if (lane) base.scale.set(w, 1, l); else { base.scale.setScalar(r); const e = new THREE.Mesh(this.ringG, mat(0.9)); e.scale.setScalar(r); g.add(e); }
    g.position.set(pos.x, (y ?? G.world.floorAt(pos.x, pos.z, pos.y + 1)) + 0.07, pos.z); g.rotation.y = ry; this.scene.add(g); const z = { g, fill, r, w, l, lane, t: 0, time, cb, pos: g.position }; this.zones.push(z); return z;
  }
  inZone(z, p, pad = 0.3) { if (!z.lane) return Math.hypot(p.x - z.pos.x, p.z - z.pos.z) < z.r + pad; const s = Math.sin(z.g.rotation.y), c = Math.cos(z.g.rotation.y), dx = p.x - z.pos.x, dz = p.z - z.pos.z, f = dx * s + dz * c, q = dx * c - dz * s; return f > -pad && f < z.l + pad && Math.abs(q) < z.w / 2 + pad; }
  /** Expanding ground wave; jump over it. */
  wave(pos, { speed = 16, max = 26, dmg = 12, h = 1.3, color = 0xffb84a, hit = true } = {}) { const m = new THREE.Mesh(this.waveG, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); m.position.copy(pos); m.position.y += h * 0.4; this.scene.add(m); this.rings.push({ m, r: 1, speed, max, dmg, h, y: pos.y, hit, done: false }); }
  beam(color = 0xfff2b0, w = 0.25) { const m = new THREE.Mesh(this.beamG, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending })); m.frustumCulled = false; const c = new THREE.Mesh(this.beamG, new THREE.MeshBasicMaterial({ color: 0xffffff })); c.scale.set(0.4, 0.4, 1); m.add(c); this.scene.add(m); const b = { m, w, set: (a, e, k = 1) => { m.position.copy(a); m.lookAt(e); m.scale.set(w * k, w * k, Math.max(0.01, a.distanceTo(e))); }, kill: () => this.scene.remove(m) }; return b; }
  /** Projectile with optional gravity and bounces. */
  shot(o) { // {pos, vel, r, dmg, geo, color, grav, life, bounce, onHit, owner, glow, splash, homing}
    const m = new THREE.Mesh(this.shotG[o.geo || 'ball'], new THREE.MeshStandardMaterial({ color: o.color ?? 0xffffff, emissive: o.color ?? 0xffffff, emissiveIntensity: o.glow ?? 0.8, roughness: 0.3 })); m.scale.setScalar(o.r); m.position.copy(o.pos); m.castShadow = true; this.scene.add(m);
    const s = { life: 4, grav: 0, bounce: 0, dmg: 10, splash: 0, ...o, m, pos: o.pos.clone(), vel: o.vel.clone(), t: 0, dead: false }; this.shots.push(s); return s;
  }
  clearHazards() { for (const z of this.zones) this.scene.remove(z.g); for (const r of this.rings) this.scene.remove(r.m); for (const s of this.shots) this.scene.remove(s.m); this.zones.length = this.rings.length = this.shots.length = 0; }
  update(dt, viewH) {
    const P = G.player;
    for (const s of [this.add, this.mix]) {
      const a = s.g.attributes, p = a.position.array, c = a.color.array, z = a.size.array; let n = 0;
      for (const d of s.d) { if (d.life <= 0) continue; d.life -= dt; if (d.life <= 0) continue; const k = Math.exp(-d.drag * dt); d.vx *= k; d.vy = d.vy * k - d.grav * dt; d.vz *= k; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.size += d.grow * dt; const f = d.life / d.max; p[n * 3] = d.x; p[n * 3 + 1] = d.y; p[n * 3 + 2] = d.z; c[n * 4] = d.r; c[n * 4 + 1] = d.g; c[n * 4 + 2] = d.b; c[n * 4 + 3] = d.a * Math.min(1, f * 1.6); z[n] = d.size; n++; }
      s.g.setDrawRange(0, n); for (const k of ['position', 'color', 'size']) { a[k].clearUpdateRanges(); a[k].addUpdateRange(0, n * a[k].itemSize); a[k].needsUpdate = true; } s.m.uniforms.scale.value = viewH;
    }
    for (let i = this.zones.length - 1; i >= 0; i--) { const z = this.zones[i]; z.t += dt; const f = clamp(z.t / z.time); z.lane ? z.fill.scale.set(z.w, 1, z.l * f) : z.fill.scale.setScalar(Math.max(0.01, z.r * f)); if (z.t >= z.time) { this.scene.remove(z.g); this.zones.splice(i, 1); z.cb?.(z); } }
    for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.r += r.speed * dt; r.m.scale.set(r.r, r.h, r.r); r.m.material.opacity = 0.75 * (1 - r.r / r.max); const d = Math.hypot(P.pos.x - r.m.position.x, P.pos.z - r.m.position.z); if (r.hit && !r.done && Math.abs(d - r.r) < 0.9 && P.pos.y < r.y + r.h && P.pos.y > r.y - 2) { r.done = P.hurt(r.dmg, V(P.pos.x - r.m.position.x, 0, P.pos.z - r.m.position.z).normalize(), { knock: 9 }) !== false; } if (r.r > r.max) { this.scene.remove(r.m); this.rings.splice(i, 1); } }
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]; s.t += dt; s.vel.y -= s.grav * dt; if (s.homing) { const d = P.center().sub(s.pos).normalize().multiplyScalar(s.vel.length()); s.vel.lerp(d, 1 - Math.exp(-s.homing * dt)); }
      const step = s.vel.length() * dt; if (step > 1e-4 && !s.ghost) { const dir = s.vel.clone().normalize(), h = G.world.ray(s.pos, dir, step + s.r); if (h) { if (s.bounce > 0) { s.bounce--; const k = 'xyz'[h.axis]; s.vel[k] = Math.abs(s.vel[k]) * h.sign * 0.98; s.onBounce?.(s); } else s.dead = true; } }
      s.pos.addScaledVector(s.vel, dt); s.step?.(s, dt); s.m.position.copy(s.pos); s.m.rotation.x += dt * 7; s.m.rotation.y += dt * 5;
      if (!s.friendly && s.pos.distanceTo(P.center()) < s.r + 0.75) { const r = P.hurt(s.dmg, s.vel.clone().setY(0).normalize(), { knock: 5, shot: s }); if (r !== false) s.dead = true; }
      if (s.friendly) for (const e of G.entities) if (e.alive && s.pos.distanceTo(e.center()) < s.r + e.r + 0.4) { s.onStrike ? s.onStrike(e, s) : e.hit(s.dmg, s.vel.clone().normalize(), { knock: 6 }); s.dead = true; break; }
      if (s.t > s.life || s.pos.y < -5) s.dead = true;
      if (s.dead) { if (s.splash) { this.explode(s.pos, s.splash, s.color); if (P.center().distanceTo(s.pos) < s.splash) P.hurt(s.dmg, P.center().sub(s.pos).setY(0).normalize(), { knock: 8 }); } else this.impact(s.pos, s.color, 0.6); s.onEnd?.(s); this.scene.remove(s.m); s.m.material.dispose(); this.shots.splice(i, 1); }
    }
    for (let i = this.cracks.length - 1; i >= 0; i--) if ((this.cracks[i].t -= dt) < 0) { this.scene.remove(this.cracks[i].g); this.cracks.splice(i, 1); }
    this.shake = damp(this.shake, 0, 6, dt);
  }
}

/** Visible braided line with launch travel, slack wobble and a hook head. */
export class Rope {
  constructor(scene) {
    this.n = 18; this.g = new THREE.BufferGeometry(); this.g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.n * 6), 3).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.n * 4), 2)); const I = []; for (let i = 0; i < this.n - 1; i++) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } this.g.setIndex(I);
    this.m = new THREE.Mesh(this.g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { op: { value: 1 } }, transparent: true, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float op;void main(){float b=step(.5,fract(u.y*2.2+u.x*.5));vec3 c=mix(vec3(.95,.55,.1),vec3(1.,.87,.62),b);c*=.75+.5*sin(u.x*3.14);gl_FragColor=vec4(c,op);\n#include <colorspace_fragment>\n}' })); this.m.frustumCulled = false; this.m.visible = false; scene.add(this.m);
    this.head = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.34, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xcfd6d8, metalness: 0.9, roughness: 0.3 })); this.head.visible = false; scene.add(this.head); this.t = 0; this.live = false; this.fade = 0; this.a = V(); this.b = V();
  }
  fire(target) { this.b.copy(target); this.t = 0; this.live = true; this.fade = 1; this.m.visible = this.head.visible = true; }
  release() { this.live = false; }
  update(dt, hand, cam) {
    if (!this.m.visible) return; this.t += dt; if (this.live) this.a.copy(hand); else { this.fade -= dt * 3.2; this.b.y -= dt * 9; if (this.fade <= 0) { this.m.visible = this.head.visible = false; return; } }
    const grow = clamp(this.t / 0.09), wob = Math.exp(-this.t * 7) * 1.1 + (this.live ? 0 : (1 - this.fade) * 1.6), p = this.g.attributes.position, u = this.g.attributes.uv, d = this.b.clone().sub(this.a), L = d.length() * grow, dir = d.clone().normalize(), q = V(), side = V(), view = V(), w1 = V().crossVectors(dir, V(0.3, 1, 0.2)).normalize(), w2 = V().crossVectors(dir, w1);
    for (let i = 0; i < this.n; i++) { const f = i / (this.n - 1), e = Math.sin(f * Math.PI); q.copy(this.a).addScaledVector(dir, L * f).addScaledVector(w1, Math.sin(f * 17 - this.t * 32) * wob * e).addScaledVector(w2, Math.cos(f * 13 - this.t * 27) * wob * e); view.copy(cam).sub(q); const w = clamp(view.length() * 0.0021, 0.022, 0.11); side.crossVectors(dir, view).normalize().multiplyScalar(w); p.setXYZ(i * 2, q.x - side.x, q.y - side.y, q.z - side.z); p.setXYZ(i * 2 + 1, q.x + side.x, q.y + side.y, q.z + side.z); u.setXY(i * 2, 0, f * L); u.setXY(i * 2 + 1, 1, f * L); }
    p.needsUpdate = u.needsUpdate = true; this.m.material.uniforms.op.value = this.fade; this.head.position.copy(q); this.head.lookAt(q.add(dir)); this.head.visible = this.head.position.distanceTo(cam) > 3;
  }
}
