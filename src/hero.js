// Halyard's look: ink-teal rigger suit, bone-white shell hood, amber harness, split coat-tails and a long signal scarf.
import * as THREE from 'three';
import { humanoid } from './rig.js';
import { V, canvasTex, clamp } from './util.js';

const INK = '#12262d', INK2 = '#1c3b44', BONE = '#ece5d6', AMBER = '#f0a020', DARK = '#0b1417';
export function makeHero() {
  const rig = humanoid({
    bulk: 0.98, shoulder: 0.2, rough: 0.58, metal: 0.08,
    color(p, t, a) {
      const front = Math.sin(a), side = Math.abs(Math.cos(a));
      if (p === 'torso') { if (t > 0.72 && t < 0.8) return AMBER; if (t < 0.62 && t > 0.12 && side > 0.8) return BONE; return front > 0.6 && t < 0.6 ? INK2 : INK; }
      if (p === 'arm') return t < 0.45 ? BONE : INK;
      if (p === 'fore') return t > 0.7 ? AMBER : INK2;
      if (p === 'leg') return side > 0.92 ? INK2 : INK;
      if (p === 'shin') return t > 0.45 ? BONE : INK;
      if (p === 'foot') return t > 0.8 ? AMBER : DARK;
      if (p === 'hand') return DARK; return INK;
    },
  });
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  // shell hood with a single wedge visor and a swept keel fin
  const shell = new THREE.SphereGeometry(0.128, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.72);
  rig.attach('head', shell, BONE, 0, 0.125, 0.004, { scale: [0.93, 1.06, 1.08], rough: 0.32 });
  rig.attach('head', new THREE.SphereGeometry(0.125, 22, 8, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.4, Math.PI * 0.2), '#0a1b20', 0, 0.125, 0.014, { scale: [0.96, 1.05, 1.1], rough: 0.08, metal: 0.8 });
  rig.attach('head', new THREE.SphereGeometry(0.1275, 20, 2, Math.PI * 0.16, Math.PI * 0.68, Math.PI * 0.485, Math.PI * 0.022), '#5fe6ff', 0, 0.125, 0.014, { scale: [0.96, 1.05, 1.1], glow: '#46d9ff', glowI: 2.4 });
  const fin = new THREE.Shape(); fin.moveTo(0.1, 0.02); fin.quadraticCurveTo(0.02, 0.17, -0.2, 0.13); fin.quadraticCurveTo(-0.13, 0.04, -0.12, -0.06); fin.lineTo(0.1, 0.02);
  rig.attach('head', new THREE.ExtrudeGeometry(fin, { depth: 0.018, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(0.009, 0, 0), AMBER, 0, 0.17, 0.02, { rough: 0.4 });
  // harness, spool drums, hip reel
  for (const s of [-1, 1]) {
    rig.attach('chest', B(0.032, 0.36, 0.014), AMBER, s * 0.085, 0.09, 0.128, { rot: [-0.1, 0, s * 0.32], rough: 0.7 });
    rig.attach('chest', B(0.032, 0.36, 0.014), AMBER, s * 0.085, 0.09, -0.118, { rot: [0.12, 0, s * 0.32], rough: 0.7 });
    const side = s > 0 ? 'L' : 'R'; const fore = 'fore' + side;
    rig.attach(fore, new THREE.CylinderGeometry(0.044, 0.044, 0.05, 16).rotateZ(Math.PI / 2), '#39474c', s * 0.05, -0.12, 0, { metal: 0.8, rough: 0.35 });
    rig.attach(fore, new THREE.TorusGeometry(0.036, 0.009, 8, 18).rotateY(Math.PI / 2), AMBER, s * 0.078, -0.12, 0, { metal: 0.4 });
    rig.attach('shin' + side, new THREE.SphereGeometry(0.055, 12, 8), BONE, 0, -0.0, 0.03, { scale: [0.9, 1.1, 0.75], rough: 0.4 });
    rig.attach('arm' + side, new THREE.SphereGeometry(0.088, 14, 8, 0, 6.3, 0, 1.5), BONE, s * 0.012, -0.005, 0, { rot: [0, 0, -s * 0.5], rough: 0.4 });
  }
  rig.attach('hips', new THREE.CylinderGeometry(0.07, 0.07, 0.06, 18).rotateX(Math.PI / 2), '#39474c', 0, 0.06, -0.145, { metal: 0.8, rough: 0.35 });
  // figure-eight knot emblem
  const em = canvasTex(128, 128, (g) => { g.lineCap = 'round'; for (const [w, c] of [[17, AMBER], [5, INK]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(26, 116); for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 2 + Math.PI * 0.5; g.lineTo(64 + Math.sin(a * 2) * 26, 58 - Math.cos(a) * 40 + 4); } g.stroke(); } }, { repeat: false });
  rig.attach('chest', new THREE.PlaneGeometry(0.15, 0.15), 0, 0, 0.115, 0.141, { mat: new THREE.MeshStandardMaterial({ map: em, transparent: true, alphaTest: 0.3, roughness: 0.6 }), rot: [-0.08, 0, 0] });
  // split coat-tails swing with motion
  const tail = new THREE.PlaneGeometry(0.19, 0.56, 3, 5); { const p = tail.attributes.position; for (let i = 0; i < p.count; i++) { const v = (0.28 - p.getY(i)) / 0.56; p.setX(i, p.getX(i) * (0.75 + v * 0.55)); p.setZ(i, -Math.pow(Math.abs(p.getX(i)) * 3, 2) * 0.1); } tail.translate(0, -0.28, 0); tail.computeVertexNormals(); }
  rig.tails = [-1, 1].map((s) => { const h = new THREE.Group(); h.position.set(s * 0.085, 0.06, -0.115); const m = new THREE.Mesh(tail, new THREE.MeshStandardMaterial({ color: INK2, roughness: 0.8, side: THREE.DoubleSide })); m.castShadow = true; h.add(m); const hem = new THREE.Mesh(B(0.24, 0.03, 0.006), new THREE.MeshStandardMaterial({ color: AMBER })); hem.position.y = -0.55; h.add(hem); rig.bones.hips.add(h); h.userData.s = s; return h; });
  return rig;
}

/** Verlet ribbon used for the scarf. */
export class Scarf {
  constructor(scene, color = 0xf0a020, n = 11, seg = 0.135, width = 0.15) {
    this.n = n; this.seg = seg; this.w = width; this.p = Array.from({ length: n }, () => V()); this.o = this.p.map(() => V()); this.g = new THREE.BufferGeometry();
    this.g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage)); const I = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } this.g.setIndex(I);
    this.m = new THREE.Mesh(this.g, new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.75 })); this.m.frustumCulled = false; this.m.castShadow = true; scene.add(this.m); this.init = false;
  }
  update(dt, anchor, right, vel, t) {
    const p = this.p, o = this.o; if (!this.init || p[0].distanceTo(anchor) > 8) { p.forEach((q, i) => { q.copy(anchor); q.y -= i * 0.05; o[i].copy(q); }); this.init = true; }
    const h = Math.min(dt, 0.033);
    for (let i = 1; i < this.n; i++) { const q = p[i], w = o[i], vx = (q.x - w.x) * 0.93, vy = (q.y - w.y) * 0.93, vz = (q.z - w.z) * 0.93; w.copy(q); const f = i / this.n; q.x += vx + (Math.sin(t * 7 + i * 0.8) * 1.6 - vel.x * 0.12) * f * h * h * 9; q.y += vy - 7 * h * h + Math.sin(t * 9 + i) * f * h * h * 8; q.z += vz + (Math.cos(t * 6 + i * 0.7) * 1.6 - vel.z * 0.12) * f * h * h * 9; }
    p[0].copy(anchor); for (let k = 0; k < 4; k++) for (let i = 1; i < this.n; i++) { const a = p[i - 1], b = p[i], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz) || 1e-4, e = (l - this.seg) / l; if (i === 1) { b.x -= dx * e; b.y -= dy * e; b.z -= dz * e; } else { a.x += dx * e * 0.4; a.y += dy * e * 0.4; a.z += dz * e * 0.4; b.x -= dx * e * 0.6; b.y -= dy * e * 0.6; b.z -= dz * e * 0.6; } if (i === 1) p[0].copy(anchor); }
    const A = this.g.attributes.position; for (let i = 0; i < this.n; i++) { const w = this.w * (i === 0 ? 0.5 : i === this.n - 1 ? 0.75 : 1) * 0.5, tw = Math.sin(t * 4 + i * 0.6) * 0.35 * clamp(i / 4), q = p[i]; A.setXYZ(i * 2, q.x - right.x * w, q.y - tw * w, q.z - right.z * w); A.setXYZ(i * 2 + 1, q.x + right.x * w, q.y + tw * w, q.z + right.z * w); }
    A.needsUpdate = true; this.g.computeVertexNormals();
  }
}
