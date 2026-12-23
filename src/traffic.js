// Instanced traffic with lane following, signals and queuing; instanced pedestrians animated in the vertex shader.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V, rand, clamp, hdist, damp } from './util.js';
import { G } from './game.js';
import { PITCH, N, HALF, BRIDGES, line, RIVER0, RIVER1 } from './world.js';

const tint = (g, h) => { const c = new THREE.Color(h), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
const box = (w, h, d, x, y, z, c) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
function shell(pts, w, col, taper = 0) { // extruded side profile, front at +z
  const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1]))); const g = new THREE.ExtrudeGeometry(s, { depth: w - 0.16, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1 }); g.translate(0, 0, -(w - 0.16) / 2).rotateY(-Math.PI / 2);
  if (taper) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.95) p.setX(i, p.getX(i) * (1 - taper)); g.computeVertexNormals(); } return tint(g, col);
}
const wheels = (z0, z1, w, r = 0.33) => [z0, z1].flatMap((z) => [-1, 1].flatMap((s) => [tint(new THREE.CylinderGeometry(r, r, 0.22, 14).rotateZ(Math.PI / 2).translate(s * (w / 2 - 0.08), r, z), '#141516'), tint(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.24, 8).rotateZ(Math.PI / 2).translate(s * (w / 2 - 0.07), r, z), '#9a9ea2')]));
const lights = (z, w, y) => [box(0.34, 0.14, 0.06, -w / 2 + 0.28, y, z, '#fff6dc'), box(0.34, 0.14, 0.06, w / 2 - 0.28, y, z, '#fff6dc'), box(0.32, 0.13, 0.06, -w / 2 + 0.26, y + 0.05, -z, '#e01b16'), box(0.32, 0.13, 0.06, w / 2 - 0.26, y + 0.05, -z, '#e01b16')];
const KINDS = {
  sedan: { L: 4.4, W: 1.84, H: 1.42, body: () => [shell([[-2.1, 0.32], [2.1, 0.32], [2.16, 0.62], [2.05, 0.82], [0.95, 0.94], [-1.55, 0.98], [-2.12, 0.92]], 1.82, '#ffffff')], rest: () => [shell([[-1.5, 0.95], [1.0, 0.92], [0.3, 1.36], [-0.95, 1.38]], 1.62, '#141d24', 0.14), ...wheels(-1.35, 1.35, 1.84), ...lights(2.2, 1.7, 0.68)] },
  hatch: { L: 3.8, W: 1.76, H: 1.5, body: () => [shell([[-1.8, 0.32], [1.8, 0.32], [1.86, 0.65], [1.7, 0.86], [0.85, 0.98], [-1.75, 1.02], [-1.86, 0.8]], 1.74, '#ffffff'), box(1.36, 0.06, 1.7, 0, 1.5, -0.55, '#ffffff')], rest: () => [shell([[-1.72, 1.0], [0.95, 0.96], [0.25, 1.44], [-1.45, 1.46]], 1.56, '#141d24', 0.12), ...wheels(-1.15, 1.2, 1.76), ...lights(1.92, 1.62, 0.72)] },
  van: { L: 5.4, W: 2.1, H: 2.4, body: () => [shell([[-2.6, 0.4], [2.55, 0.4], [2.62, 0.9], [2.3, 1.25], [1.5, 2.3], [-2.6, 2.34]], 2.06, '#ffffff')], rest: () => [shell([[1.0, 1.35], [2.22, 1.32], [1.55, 2.12], [1.0, 2.14]], 2.12, '#141d24'), ...wheels(-1.65, 1.7, 2.1, 0.38), ...lights(2.68, 1.95, 0.75)] },
  police: { L: 4.5, W: 1.86, H: 1.6, body: () => [shell([[-2.15, 0.32], [2.15, 0.32], [2.2, 0.62], [2.08, 0.84], [0.95, 0.96], [-1.55, 1.0], [-2.17, 0.94]], 1.84, '#ffffff')], rest: () => [shell([[-1.5, 0.97], [1.0, 0.94], [0.3, 1.38], [-0.95, 1.4]], 1.64, '#141d24', 0.14), box(1.9, 0.36, 1.5, 0, 0.68, -0.1, '#16304f'), box(1.2, 0.12, 0.3, 0, 1.52, -0.3, '#22272b'), ...wheels(-1.4, 1.4, 1.86), ...lights(2.24, 1.72, 0.68)] },
};
const COLORS = ['#b9bec2', '#23282d', '#e9e7e1', '#7d2320', '#1f3d5c', '#5b6b5e', '#c49a2f', '#8a8f94', '#39433c', '#a55a32'];
const edgeOK = (a, b, c, d) => { if (c < 0 || d < 0 || c > N || d > N) return false; if (a === c && Math.min(b, d) === 4) return BRIDGES.includes(a); return true; };

export class Traffic {
  constructor(scene) {
    this.scene = scene; this.cars = []; this.inst = {}; this.sig = 0; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion();
    const mb = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.45 }), mr = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 }); const max = { sedan: 34, hatch: 26, van: 14, police: 8 };
    for (const k in KINDS) { const K = KINDS[k], b = new THREE.InstancedMesh(mergeGeometries(K.body().map((g) => { g.deleteAttribute('uv'); return g; })), mb, max[k]), r = new THREE.InstancedMesh(mergeGeometries(K.rest().map((g) => { g.deleteAttribute('uv'); return g; })), mr, max[k]); for (const m of [b, r]) { m.frustumCulled = false; m.castShadow = true; m.count = 0; scene.add(m); } b.setColorAt(0, new THREE.Color(1, 1, 1)); this.inst[k] = { b, r, max: max[k] }; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(90 * 4 * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(90 * 4 * 3), 3)); this.lp = new THREE.Points(g, new THREE.PointsMaterial({ map: G.city.glow, size: 2.2, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); this.lp.frustumCulled = false; scene.add(this.lp);
  }
  setCount(n) { while (this.cars.filter((c) => !c.special).length > n) { const i = this.cars.findIndex((c) => !c.special); this.remove(this.cars[i]); } let guard = 0; while (this.cars.filter((c) => !c.special).length < n && guard++ < 500) { const k = Math.random(); this.spawn(k < 0.42 ? 'sedan' : k < 0.75 ? 'hatch' : k < 0.93 ? 'van' : 'police'); } }
  spawn(kind, o = {}) {
    if (this.cars.filter((c) => c.kind === kind).length >= this.inst[kind].max) kind = 'sedan'; const K = KINDS[kind]; let a, b, c, d, n = 0; do { a = Math.floor(rand(0, N + 1)); b = Math.floor(rand(0, N + 1)); const k = Math.floor(rand(0, 4)); c = a + [1, -1, 0, 0][k]; d = b + [0, 0, 1, -1][k]; n++; } while ((!edgeOK(a, b, c, d) || (o.near && n < 400 && Math.abs(Math.hypot(line(a) - o.near.x, line(b) - o.near.z) - (o.dist || 60)) > 45)) && n < 900);
    const car = { kind, a, b, c, d, s: rand(8, 66), v: 8, max: rand(8, 11.5), pos: V(), yaw: 0, col: new THREE.Color(kind === 'police' ? '#eef1f3' : COLORS[Math.floor(Math.random() * COLORS.length)]), L: K.L, W: K.W, H: K.H, turn: null, box: { x0: 0, x1: 0, z0: 0, z1: 0, y0: 0, y1: K.H, anchor: false, climb: false, moving: true, vx: 0, vz: 0 }, hp: 3, tilt: 0, lift: 0, ...o };
    if (this.cars.some((q) => q.a === car.a && q.b === car.b && q.c === car.c && q.d === car.d && Math.abs(q.s - car.s) < 9) && !o.special) return null; this.cars.push(car); G.world.dyn.push(car.box); this.place(car); return car;
  }
  remove(c) { const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); const j = G.world.dyn.indexOf(c.box); if (j >= 0) G.world.dyn.splice(j, 1); }
  place(c) { const dx = c.c - c.a, dz = c.d - c.b; c.pos.set(line(c.a) + dx * c.s - dz * 2.9, 0, line(c.b) + dz * c.s + dx * 2.9); c.yaw = Math.atan2(dx, dz); }
  next(c) { const dx = c.c - c.a, dz = c.d - c.b, opts = []; for (const [ex, ez, w] of [[dx, dz, 3], [-dz, dx, 1.4], [dz, -dx, 1.1]]) if (edgeOK(c.c, c.d, c.c + ex, c.d + ez)) opts.push([ex, ez, w]); if (!opts.length) return [-dx, -dz]; if (c.flee) { opts.sort((p, q) => Math.hypot(line(c.c + q[0]) - G.player.pos.x, line(c.d + q[1]) - G.player.pos.z) - Math.hypot(line(c.c + p[0]) - G.player.pos.x, line(c.d + p[1]) - G.player.pos.z) + rand(-40, 40)); return opts[0]; } let r = Math.random() * opts.reduce((s, o) => s + o[2], 0); for (const o of opts) if ((r -= o[2]) <= 0) return o; return opts[0]; }
  update(dt) {
    this.sig += dt; const ph = this.sig % 18, ns = ph < 7.5, ew = ph > 9 && ph < 16.5, P = G.player.pos;
    for (const c of this.cars) {
      const ox = c.pos.x, oz = c.pos.z; if (c.stopped) { c.v = damp(c.v, 0, 4, dt); } else {
        const dx = c.c - c.a, dz = c.d - c.b; let want = c.max; const red = dx ? !ew : !ns;
        if (!c.turn) {
          if (red && !c.flee && !c.pursue) { const gap = PITCH - 9.5 - c.s - c.L / 2; if (gap > -0.8 && gap < 20) want = Math.min(want, Math.max(0, gap * 1.1)); }
          for (const o of this.cars) if (o !== c && !o.turn && o.a === c.a && o.b === c.b && o.c === c.c && o.d === c.d) { const g = o.s - c.s - (o.L + c.L) / 2; if (o.s > c.s && g < 16 && !c.flee) want = Math.min(want, Math.max(0, (g - 1.8) * 1.2)); }
          if (!c.flee && P.y < 2) { const f = (P.x - c.pos.x) * dx + (P.z - c.pos.z) * dz, l = Math.abs((P.x - c.pos.x) * dz + (P.z - c.pos.z) * dx); if (f > 0 && f < 14 && l < 1.9) { want = Math.min(want, Math.max(0, (f - 4.5) * 1.3)); if (want < 1 && Math.random() < dt * 0.4) G.audio?.sfx('horn', 1, c.pos); } }
          c.v = damp(c.v, want, want < c.v ? 5 : 1.2, dt); c.s += c.v * dt; this.place(c);
          if (c.s > PITCH - 6) { const [ex, ez] = this.next(c); const p0 = c.pos.clone(), n = { a: c.c, b: c.d, c: c.c + ex, d: c.d + ez }; const st = 6; const p2 = V(line(n.a) + ex * st - ez * 2.9, 0, line(n.b) + ez * st + ex * 2.9); const straight = ex === dx && ez === dz; const p1 = straight ? p0.clone().lerp(p2, 0.5) : V(dx ? p2.x : p0.x, 0, dx ? p0.z : p2.z); c.turn = { p0, p1, p2, t: 0, l: straight ? p0.distanceTo(p2) : (p0.distanceTo(p1) + p1.distanceTo(p2)) * 0.85, n, st }; }
        } else { const T = c.turn; c.v = damp(c.v, c.flee || c.pursue ? c.max * 0.8 : 7, 2, dt); T.t += c.v * dt / T.l; const t = Math.min(1, T.t), u = 1 - t; c.pos.set(u * u * T.p0.x + 2 * u * t * T.p1.x + t * t * T.p2.x, 0, u * u * T.p0.z + 2 * u * t * T.p1.z + t * t * T.p2.z); const tx = u * (T.p1.x - T.p0.x) + t * (T.p2.x - T.p1.x), tz = u * (T.p1.z - T.p0.z) + t * (T.p2.z - T.p1.z); if (Math.hypot(tx, tz) > 0.01) c.yaw = Math.atan2(tx, tz); if (t >= 1) { Object.assign(c, T.n); c.s = T.st; c.turn = null; this.place(c); } }
      }
      const s = Math.abs(Math.sin(c.yaw)), k = Math.abs(Math.cos(c.yaw)), hx = (s * c.L + k * c.W) / 2 * 0.96, hz = (k * c.L + s * c.W) / 2 * 0.96, b = c.box; b.x0 = c.pos.x - hx; b.x1 = c.pos.x + hx; b.z0 = c.pos.z - hz; b.z1 = c.pos.z + hz; b.vx = dt > 0 ? (c.pos.x - ox) / dt : 0; b.vz = dt > 0 ? (c.pos.z - oz) / dt : 0;
      if (c.v > 5 && P.y < 1 && P.x > b.x0 - 0.5 && P.x < b.x1 + 0.5 && P.z > b.z0 - 0.5 && P.z < b.z1 + 0.5 && G.player.state === 'ground') G.player.hurt(8, V(Math.sin(c.yaw), 0, Math.cos(c.yaw)), { knock: 9, up: 6 });
    }
    this.draw();
  }
  draw() {
    const n = {}; for (const k in this.inst) n[k] = 0; const A = this.lp.geometry.attributes, day = 1 - G.env.night; let L = 0; const far = G.settings.gfx === 'low' ? 200 : 380;
    for (const c of this.cars) { if (hdist(c.pos, G.camera.position) > far) continue; const I = this.inst[c.kind], i = n[c.kind]; if (i >= I.max) continue; n[c.kind]++; this.q.setFromEuler(_e.set(0, c.yaw, c.tilt)); this.m.compose(_v.set(c.pos.x, 0.02 + c.lift, c.pos.z), this.q, _one); I.b.setMatrixAt(i, this.m); I.r.setMatrixAt(i, this.m); I.b.setColorAt(i, c.col);
      if (L < 356) { const f = Math.sin(c.yaw), g = Math.cos(c.yaw); const put = (z, x, y, r, gg, b, k) => { A.position.setXYZ(L, c.pos.x + f * z + g * x, y + c.lift, c.pos.z + g * z - f * x); A.color.setXYZ(L++, r * k, gg * k, b * k); }; const e = c.L / 2 + 0.1, nk = G.env.night; put(e, 0.6, 0.7, 1, 0.92, 0.72, nk); put(e, -0.6, 0.7, 1, 0.92, 0.72, nk); put(-e, 0, 0.75, 1, 0.08, 0.05, nk * 0.7 + (c.v < 2 ? 0.3 : 0)); if (c.kind === 'police' && (c.pursue || c.siren)) { const o = Math.sin(G.time * 14 + c.L) > 0; put(-0.3, o ? 0.45 : -0.45, 1.7, o ? 1 : 0.1, 0.1, o ? 0.1 : 1, 1.6); } } }
    for (const k in this.inst) { const I = this.inst[k]; for (const m of [I.b, I.r]) { m.count = n[k]; m.instanceMatrix.needsUpdate = true; } if (I.b.instanceColor) I.b.instanceColor.needsUpdate = true; } this.lp.geometry.setDrawRange(0, L); A.position.needsUpdate = A.color.needsUpdate = true;
  }
}
const _e = new THREE.Euler(), _v = V(), _one = V(1, 1, 1);

export class Peds {
  constructor(scene, max = 110) {
    const part = (g, limb, piv, zone) => { const n = g.attributes.position.count; g = g.index ? g.toNonIndexed() : g; const m = g.attributes.position.count, a = new Float32Array(m * 3); for (let i = 0; i < m; i++) a.set([limb, piv, zone], i * 3); g.setAttribute('limb', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
    const cap = (r, l, x, y, z) => new THREE.CapsuleGeometry(r, l, 3, 7).translate(x, y, z); // zone: 0 top, 1 trousers, 2 skin, 3 hair
    const torso = new THREE.CapsuleGeometry(0.17, 0.36, 4, 9).scale(1.12, 1, 0.72).translate(0, 1.2, 0); const g = mergeGeometries([part(torso, 0, 0, 0), part(new THREE.SphereGeometry(0.115, 10, 8).scale(0.92, 1.12, 1).translate(0, 1.66, 0.01), 0, 0, 2), part(new THREE.SphereGeometry(0.125, 9, 6, 0, 6.3, 0, 1.6).translate(0, 1.69, -0.015), 0, 0, 3), part(cap(0.075, 0.62, 0.09, 0.45, 0), 1, 0.88, 1), part(cap(0.075, 0.62, -0.09, 0.45, 0), -1, 0.88, 1), part(new THREE.BoxGeometry(0.11, 0.08, 0.26).translate(0.09, 0.05, 0.05), 1, 0.88, 3), part(new THREE.BoxGeometry(0.11, 0.08, 0.26).translate(-0.09, 0.05, 0.05), -1, 0.88, 3), part(cap(0.05, 0.44, 0.245, 1.12, 0), -0.8, 1.42, 0), part(cap(0.05, 0.44, -0.245, 1.12, 0), 0.8, 1.42, 0)]);
    this.max = max; this.aA = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); this.aB = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.aC = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); g.setAttribute('ia', this.aA); g.setAttribute('ib', this.aB); g.setAttribute('ic', this.aC);
    const patch = (m, col) => { m.onBeforeCompile = (s) => { s.vertexShader = 'attribute vec3 limb;attribute vec4 ia;attribute vec3 ib,ic;varying vec3 vC2;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position;float an=sin(ia.x)*ia.y*limb.x;if(ia.z>.5){an=limb.y>1.?-2.6+sin(ia.x*1.7+limb.x)*.3:an*1.6;}if(limb.x!=0.){float c=cos(an),k=sin(an);vec3 q=transformed-vec3(0.,limb.y,0.);q=vec3(q.x,q.y*c-q.z*k,q.y*k+q.z*c);transformed=q+vec3(0.,limb.y,0.);}transformed.y+=abs(cos(ia.x))*ia.y*.06;vC2=limb.z<.5?ib:limb.z<1.5?ic:limb.z<2.5?mix(vec3(.87,.62,.46),vec3(.24,.13,.08),ia.w):vec3(.06,.045,.04);`); if (col) s.fragmentShader = 'varying vec3 vC2;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=vC2;'); }; return m; };
    this.mesh = new THREE.InstancedMesh(g, patch(new THREE.MeshLambertMaterial(), true), max); this.mesh.customDepthMaterial = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), false); this.mesh.frustumCulled = false; this.mesh.castShadow = true; scene.add(this.mesh); this.list = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion();
  }
  setCount(n) { n = Math.min(n, this.max); this.list.length = Math.min(this.list.length, n); while (this.list.length < n) { const p = { pos: V(), i: 0, j: 0, side: 0, t: 0, dir: 1, sp: rand(1.1, 1.9), ph: rand(0, 6), panic: 0, h: rand(0.9, 1.06), sk: Math.random(), yaw: 0 }; this.relocate(p, true); this.list.push(p); const k = this.list.length - 1, a = new THREE.Color().setHSL(Math.random(), rand(0.1, 0.6), rand(0.18, 0.62)), b = new THREE.Color().setHSL(rand(0.5, 0.72), rand(0.05, 0.35), rand(0.08, 0.3)); this.aB.setXYZ(k, a.r, a.g, a.b); this.aC.setXYZ(k, b.r, b.g, b.b); } this.aB.needsUpdate = this.aC.needsUpdate = true; }
  relocate(p, any) { const c = G.player?.pos || V(); for (let n = 0; n < 30; n++) { p.i = Math.floor(rand(0, N)); p.j = Math.floor(rand(0, N)); p.t = Math.random(); p.side = Math.floor(rand(0, 4)); p.dir = Math.random() < 0.5 ? 1 : -1; p.off = rand(7.6, 9.4); this.place(p); const d = hdist(p.pos, c); if (p.j !== 4 && (any || (d > 60 && d < 150))) break; } }
  place(p) { const x = line(p.i), z = line(p.j), o = p.off, L = PITCH - o * 2, u = o + p.t * L; [() => p.pos.set(x + u, 0.15, z + o), () => p.pos.set(x + PITCH - o, 0.15, z + u), () => p.pos.set(x + PITCH - u, 0.15, z + PITCH - o), () => p.pos.set(x + o, 0.15, z + PITCH - u)][p.side](); }
  scare(pos, r = 25) { for (const p of this.list) if (hdist(p.pos, pos) < r) p.panic = rand(4, 8); }
  update(dt) {
    let n = 0; const cam = G.camera.position; for (let k = 0; k < this.list.length; k++) { const p = this.list[k], d = hdist(p.pos, G.player.pos); if (d > 175) this.relocate(p); p.panic = Math.max(0, p.panic - dt); const s = p.panic ? 5.2 : p.sp; if (!p.hold) { p.t += p.dir * s * dt / (PITCH - p.off * 2); if (p.t > 1) { p.t = 0; p.side = (p.side + 1) % 4; } if (p.t < 0) { p.t = 1; p.side = (p.side + 3) % 4; } } const ox = p.pos.x, oz = p.pos.z; this.place(p); if (Math.hypot(p.pos.x - ox, p.pos.z - oz) > 1e-4) p.yaw = Math.atan2(p.pos.x - ox, p.pos.z - oz); p.ph += dt * s * 3.6; const vis = hdist(p.pos, cam) < 130 ? p.h : 0; this.q.setFromAxisAngle(_y, p.yaw); this.m.compose(p.pos, this.q, _v.set(vis, vis, vis)); this.mesh.setMatrixAt(k, this.m); this.aA.setXYZW(k, p.ph, p.panic ? 0.75 : 0.5, p.panic ? 1 : 0, p.sk); n++; }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.aA.needsUpdate = true;
  }
}
const _y = V(0, 1, 0);
