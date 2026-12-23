// Procedural skinned humanoids: lofted tubes weighted across joints, one draw call per body, driven by pose tables.
import * as THREE from 'three';
import { V, damp } from './util.js';

const ORDER = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR', legL: 'hips', shinL: 'legL', footL: 'shinL', legR: 'hips', shinR: 'legR', footR: 'shinR' };
const _e = new THREE.Euler(), _q = new THREE.Quaternion();

/**
 * o.bulk: limb and torso girth, o.shoulder: half shoulder width, o.color(part, t, angle) => hex
 * parts: torso, arm, fore, hand, leg, shin, foot, neck, head
 */
export function humanoid(o = {}) {
  const { bulk = 1, shoulder = 0.205, belly = 1, height = 1, color = () => '#888', head = 1, rough = 0.6, metal = 0.05 } = o;
  const J = { hips: [0, 0.96, 0], spine: [0, 1.08, 0], chest: [0, 1.25, 0], neck: [0, 1.5, 0], head: [0, 1.58, 0.01], armL: [shoulder, 1.44, 0], foreL: [shoulder + 0.02, 1.15, 0], handL: [shoulder + 0.02, 0.89, 0], legL: [0.095, 0.93, 0], shinL: [0.1, 0.5, 0], footL: [0.1, 0.08, 0] };
  for (const k of ['arm', 'fore', 'hand', 'leg', 'shin', 'foot']) J[k + 'R'] = [-J[k + 'L'][0], J[k + 'L'][1], 0];
  const P = [], C = [], SI = [], SW = [], I = [], col = new THREE.Color(), id = (n) => ORDER.indexOf(n), SEG = 12;
  // ring: [x, y, z, rx, rz, boneA, boneB, weightB]
  const tube = (rings, part, cap0 = true, cap1 = true) => {
    const base = P.length / 3;
    rings.forEach((r, k) => { for (let s = 0; s <= SEG; s++) { const a = s / SEG * Math.PI * 2; P.push(r[0] + Math.cos(a) * r[3], r[1], r[2] + Math.sin(a) * r[4]); col.set(color(part, k / (rings.length - 1), a, r[0])); C.push(col.r, col.g, col.b); SI.push(id(r[5]), id(r[6] || r[5]), 0, 0); const w = r[7] || 0; SW.push(1 - w, w, 0, 0); } });
    for (let k = 0; k < rings.length - 1; k++) for (let s = 0; s < SEG; s++) { const a = base + k * (SEG + 1) + s, b = a + SEG + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
    for (const [on, k, flip] of [[cap0, 0, false], [cap1, rings.length - 1, true]]) if (on) { const r = rings[k], c = P.length / 3; P.push(r[0], r[1], r[2]); const s0 = base + k * (SEG + 1); C.push(C[s0 * 3], C[s0 * 3 + 1], C[s0 * 3 + 2]); SI.push(id(r[5]), 0, 0, 0); SW.push(1, 0, 0, 0); for (let s = 0; s < SEG; s++) flip ? I.push(c, s0 + s + 1, s0 + s) : I.push(c, s0 + s, s0 + s + 1); }
  };
  const b = bulk, w = shoulder / 0.205;
  // torso, top to bottom so winding faces outward
  tube([[0, 1.53, 0, 0.06 * b, 0.06 * b, 'neck'], [0, 1.495, -0.005, 0.1 * w, 0.075 * b, 'chest'], [0, 1.46, 0, 0.185 * w, 0.095 * b, 'chest'], [0, 1.38, 0.008, 0.2 * w, 0.125 * b, 'chest'], [0, 1.28, 0.008, 0.18 * w, 0.122 * b, 'chest', 'spine', 0.2], [0, 1.18, 0.004, 0.15 * b * belly, 0.108 * b * belly, 'spine', 'chest', 0.35], [0, 1.09, 0, 0.138 * b * belly, 0.1 * b * belly, 'spine', 'hips', 0.4], [0, 1.0, 0, 0.158 * b, 0.112 * b, 'hips', 'spine', 0.2], [0, 0.92, 0, 0.162 * b, 0.115 * b, 'hips'], [0, 0.85, 0, 0.1 * b, 0.085 * b, 'hips']], 'torso');
  tube([[0, 1.62, 0.005, 0.054 * b, 0.056 * b, 'head'], [0, 1.55, 0, 0.055 * b, 0.057 * b, 'neck'], [0, 1.47, 0, 0.075 * b, 0.065 * b, 'chest']], 'neck');
  for (const s of ['L', 'R']) {
    const x = J['arm' + s][0], q = s === 'L' ? 1 : -1, xe = x + 0.02 * q;
    tube([[x - 0.015 * q, 1.5, 0, 0.035 * b, 0.045 * b, 'arm' + s], [x, 1.47, 0, 0.066 * b, 0.072 * b, 'arm' + s], [x + 0.006 * q, 1.41, 0, 0.07 * b, 0.076 * b, 'arm' + s], [x + 0.012 * q, 1.31, 0.004, 0.056 * b, 0.062 * b, 'arm' + s], [xe, 1.2, 0, 0.045 * b, 0.047 * b, 'arm' + s, 'fore' + s, 0.2], [xe, 1.15, 0, 0.043 * b, 0.045 * b, 'arm' + s, 'fore' + s, 0.5]], 'arm', true, false);
    tube([[xe, 1.15, 0, 0.043 * b, 0.045 * b, 'arm' + s, 'fore' + s, 0.5], [xe, 1.1, 0.002, 0.048 * b, 0.05 * b, 'fore' + s], [xe, 1.03, 0.002, 0.045 * b, 0.046 * b, 'fore' + s], [xe, 0.92, 0, 0.031 * b, 0.031 * b, 'fore' + s]], 'fore', false, true);
    tube([[xe, 0.925, 0, 0.026 * b, 0.03 * b, 'hand' + s], [xe, 0.88, 0.004, 0.026 * b, 0.045 * b, 'hand' + s], [xe, 0.83, 0.008, 0.024 * b, 0.043 * b, 'hand' + s], [xe, 0.78, 0.012, 0.017 * b, 0.03 * b, 'hand' + s]], 'hand');
    const h = J['leg' + s][0];
    tube([[h, 0.97, 0, 0.055 * b, 0.07 * b, 'hips', 'leg' + s, 0.4], [h, 0.9, 0, 0.088 * b, 0.1 * b, 'leg' + s, 'hips', 0.35], [h, 0.8, 0.004, 0.085 * b, 0.095 * b, 'leg' + s], [h, 0.68, 0.006, 0.072 * b, 0.08 * b, 'leg' + s], [h, 0.56, 0.004, 0.055 * b, 0.06 * b, 'leg' + s, 'shin' + s, 0.15], [h, 0.5, 0.004, 0.052 * b, 0.057 * b, 'leg' + s, 'shin' + s, 0.5]], 'leg', true, false);
    tube([[h, 0.5, 0.004, 0.052 * b, 0.057 * b, 'leg' + s, 'shin' + s, 0.5], [h, 0.44, -0.004, 0.052 * b, 0.057 * b, 'shin' + s], [h, 0.36, -0.012, 0.054 * b, 0.062 * b, 'shin' + s], [h, 0.24, -0.006, 0.043 * b, 0.046 * b, 'shin' + s], [h, 0.11, 0, 0.034 * b, 0.036 * b, 'shin' + s]], 'shin', false, true);
    tube([[h, 0.13, 0, 0.038 * b, 0.042 * b, 'foot' + s], [h, 0.08, 0.02, 0.044 * b, 0.08 * b, 'foot' + s], [h, 0.035, 0.05, 0.047 * b, 0.125 * b, 'foot' + s], [h, 0.0, 0.05, 0.045 * b, 0.122 * b, 'foot' + s]], 'foot');
  }
  if (head) { const n = 9, R = []; for (let k = 0; k <= n; k++) { const t = k / n * Math.PI, y = Math.cos(t), rr = Math.sin(t), jaw = y < 0 ? 1 + y * 0.18 : 1; R.push([0, 1.7 + y * 0.125 * head, 0.012 + (y < 0 ? 0.012 : 0), Math.max(0.002, rr * 0.088 * jaw * head), Math.max(0.002, rr * 0.106 * jaw * head), 'head']); } tube(R, 'head', false, false); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4)); g.setIndex(I); g.computeVertexNormals();
  weldSeams(g, SEG);
  const bones = {}, list = ORDER.map((n) => { const bn = new THREE.Bone(); bn.name = n; bones[n] = bn; return bn; });
  for (const n of ORDER) { const p = PARENT[n]; const a = J[n], q = p ? J[p] : [0, 0, 0]; bones[n].position.set(a[0] - q[0], a[1] - q[1], a[2] - q[2]); if (p) bones[p].add(bones[n]); }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal });
  const mesh = new THREE.SkinnedMesh(g, mat); mesh.add(bones.hips); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(list)); mesh.castShadow = true; mesh.frustumCulled = false;
  const root = new THREE.Group(), inner = new THREE.Group(); inner.add(mesh); root.add(inner); root.scale.setScalar(height);
  return new Rig(root, inner, mesh, bones, mat);
}
function weldSeams(g) { // average normals of coincident vertices for smooth tube seams and joints
  const p = g.attributes.position, n = g.attributes.normal, m = new Map();
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; let e = m.get(k); if (!e) m.set(k, e = [0, 0, 0, []]); e[0] += n.getX(i); e[1] += n.getY(i); e[2] += n.getZ(i); e[3].push(i); }
  for (const [x, y, z, l] of m.values()) { const q = Math.hypot(x, y, z) || 1; for (const i of l) n.setXYZ(i, x / q, y / q, z / q); }
}

export class Rig {
  constructor(root, inner, mesh, bones, mat) { this.root = root; this.inner = inner; this.mesh = mesh; this.bones = bones; this.mat = mat; this.dy = 0; this.flash = 0; this.hipY = bones.hips.position.y; this.baseEmissive = new THREE.Color(0); }
  /** Blend joints toward pose P: {joint:[x,y,z]}, optional P.y hip offset. Higher k is snappier. */
  pose(P, k, dt) {
    const a = 1 - Math.exp(-k * dt);
    for (const n of ORDER) { const t = P[n]; _q.setFromEuler(t ? _e.set(t[0], t[1] || 0, t[2] || 0) : _e.set(0, 0, 0)); this.bones[n].quaternion.slerp(_q, a); }
    this.dy = damp(this.dy, P.y || 0, k, dt); this.bones.hips.position.y = this.hipY + this.dy;
    this.flash = Math.max(0, this.flash - dt * 7); this.mat.emissive.copy(this.baseEmissive).addScalar(this.flash * 0.32);
  }
  /** Rigid attachment; coordinates are relative to the joint. */
  attach(bone, geo, color, x = 0, y = 0, z = 0, o = {}) {
    const m = new THREE.Mesh(geo, o.mat || new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.5, metalness: o.metal ?? 0.2, emissive: o.glow ? new THREE.Color(o.glow) : 0x000000, emissiveIntensity: o.glowI ?? 1.5, side: o.side ?? THREE.FrontSide }));
    m.position.set(x, y, z); if (o.rot) m.rotation.set(...o.rot); if (o.scale) m.scale.set(...o.scale); m.castShadow = !o.glow; this.bones[bone].add(m); return m;
  }
  worldPos(bone, out = V(), off = null) { const b = this.bones[bone]; b.updateWorldMatrix(true, false); return off ? out.copy(off).applyMatrix4(b.matrixWorld) : out.setFromMatrixPosition(b.matrixWorld); }
}

// ---------- shared pose library. negative x swings a limb forward; +z abducts left limbs ----------
const S = Math.sin, C = Math.cos;
export const POSES = {
  idle: (t) => ({ spine: [0.04 + S(t * 1.8) * 0.015, 0, 0], chest: [0.02 + S(t * 1.8) * 0.02], head: [-0.03, S(t * 0.5) * 0.15], armL: [0.05, 0, 0.16], armR: [0.05, 0, -0.16], foreL: [-0.28], foreR: [-0.28], legL: [-0.06, 0.1, 0.06], legR: [0.05, -0.1, -0.06], shinL: [0.08], shinR: [0.04], y: S(t * 1.8) * 0.004 - 0.005 }),
  walk: (p) => ({ spine: [0.05, S(p) * 0.08, 0], chest: [0.02, -S(p) * 0.16], head: [0, S(p) * 0.08], armL: [S(p) * 0.5, 0, 0.12], armR: [-S(p) * 0.5, 0, -0.12], foreL: [-0.3 - Math.max(0, -S(p)) * 0.3], foreR: [-0.3 - Math.max(0, S(p)) * 0.3], legL: [-S(p) * 0.5], legR: [S(p) * 0.5], shinL: [0.08 + Math.max(0, C(p)) * 0.75], shinR: [0.08 + Math.max(0, -C(p)) * 0.75], footL: [-0.1], footR: [-0.1], y: -0.02 + Math.abs(C(p)) * 0.025 }),
  run: (p) => ({ spine: [0.2, S(p) * 0.16, 0], chest: [0.14, -S(p) * 0.32], head: [-0.26, S(p) * 0.14], armL: [S(p) * 1.05 + 0.1, 0, 0.2], armR: [-S(p) * 1.05 + 0.1, 0, -0.2], foreL: [-1.45], foreR: [-1.45], legL: [-0.25 - S(p) * 1.0], legR: [-0.25 + S(p) * 1.0], shinL: [0.25 + Math.max(0, C(p + 0.3)) * 1.65], shinR: [0.25 + Math.max(0, -C(p + 0.3)) * 1.65], footL: [0.15], footR: [0.15], y: -0.05 + Math.abs(C(p)) * 0.07 }),
  jump: () => ({ spine: [-0.05], chest: [-0.1], head: [0.05], armL: [-2.3, 0, 0.5], armR: [-0.4, 0, -0.7], foreL: [-0.4], foreR: [-0.9], legL: [-1.15], shinL: [1.5], legR: [0.25], shinR: [0.5], footR: [0.6], footL: [0.5] }),
  fall: (t) => ({ spine: [0.12], chest: [-0.12], head: [0.18], armL: [-0.5, 0, 1.35 + S(t * 9) * 0.1], armR: [-0.4, 0, -1.4 - S(t * 8 + 1) * 0.1], foreL: [-0.6], foreR: [-0.55], legL: [-0.75, 0, 0.18], shinL: [1.0], legR: [-0.15, 0, -0.18], shinR: [0.8], footL: [0.5], footR: [0.5] }),
  dive: (t) => ({ spine: [0.02], chest: [-0.06], head: [-0.35], armL: [0.3, 0, 0.22 + S(t * 14) * 0.02], armR: [0.3, 0, -0.22], foreL: [-0.08], foreR: [-0.08], legL: [0.06, 0, 0.03], legR: [-0.03, 0, -0.03], shinL: [0.1], shinR: [0.22], footL: [0.9], footR: [0.9] }),
  // one hand on the line; s = +1 left hand, phase runs -1 (back swing) to 1 (forward swing)
  swing: (s, ph, t) => { const hi = [-3.0, 0, 0.12 * s], lo = [0.55 - ph * 0.5, 0, -0.75 * s], kick = Math.max(0, ph), tuck = Math.max(0, -ph); return { spine: [-0.1 - ph * 0.12, 0, 0.06 * s], chest: [-0.12, -0.22 * s, 0.12 * s], head: [0.16, 0.15 * s], armL: s > 0 ? hi : lo, armR: s > 0 ? lo.map((v, i) => i === 2 ? v : v) : hi, foreL: [s > 0 ? -0.12 : -0.7], foreR: [s > 0 ? -0.7 : -0.12], legL: [-0.35 - kick * 0.95 + tuck * 0.65, 0, 0.1], legR: [-0.1 - kick * 0.75 + tuck * 0.3, 0, -0.1], shinL: [0.4 + tuck * 0.9 + S(t * 3) * 0.05], shinR: [0.75 + tuck * 0.6 - kick * 0.4], footL: [0.7], footR: [0.7] }; },
  zip: () => ({ spine: [0.05], chest: [-0.1], head: [-0.5], armL: [-2.95, 0, 0.1], armR: [-2.95, 0, -0.1], foreL: [-0.1], foreR: [-0.1], legL: [0.2], legR: [-0.5], shinL: [0.5], shinR: [1.2], footL: [0.8], footR: [0.8] }),
  crawl: (p, m) => ({ spine: [-0.18, 0, S(p) * 0.12 * m], chest: [-0.2], head: [-0.45], armL: [-2.25 - S(p) * 0.45 * m, 0, 0.75], armR: [-2.25 + S(p) * 0.45 * m, 0, -0.75], foreL: [-1.05 + S(p) * 0.4 * m], foreR: [-1.05 - S(p) * 0.4 * m], legL: [-1.25 + S(p) * 0.45 * m, 0.7, 0.75], legR: [-1.25 - S(p) * 0.45 * m, -0.7, -0.75], shinL: [1.75 - S(p) * 0.4 * m], shinR: [1.75 + S(p) * 0.4 * m], footL: [0.5], footR: [0.5] }),
  land: () => ({ spine: [0.55], chest: [0.25], head: [-0.45], armL: [0.5, 0, 1.1], armR: [-0.75, 0, -0.15], foreL: [-0.3], foreR: [-0.15], legL: [-1.75, 0.35, 0.3], shinL: [2.25], legR: [-0.55, -0.3, -0.4], shinR: [1.95], footL: [-0.5], footR: [0.4], y: -0.5 }),
  tuck: () => ({ spine: [0.65], chest: [0.4], head: [0.35], armL: [-1.1, 0, 0.2], armR: [-1.1, 0, -0.2], foreL: [-1.6], foreR: [-1.6], legL: [-2.1], legR: [-2.1], shinL: [2.2], shinR: [2.2], footL: [0.5], footR: [0.5] }),
  star: () => ({ spine: [-0.3], chest: [-0.25], head: [-0.2], armL: [-0.2, 0, 1.75], armR: [-0.2, 0, -1.75], foreL: [-0.1], foreR: [-0.1], legL: [0.25, 0, 0.6], legR: [0.25, 0, -0.6], shinL: [0.3], shinR: [0.3], footL: [0.8], footR: [0.8] }),
  guard: (t) => ({ spine: [0.12, 0.35], chest: [0.1, 0.1], head: [-0.05, -0.4], armL: [-0.95, 0, 0.18], armR: [-0.7, 0, -0.25], foreL: [-1.6 + S(t * 5) * 0.05], foreR: [-1.85], legL: [-0.45, 0.2, 0.12], legR: [0.25, -0.35, -0.14], shinL: [0.55], shinR: [0.45], y: -0.06 + S(t * 5) * 0.012 }),
  punchL: () => ({ spine: [0.15, -0.55], chest: [0.12, -0.5], head: [0, 0.75], armL: [-1.6, 0, 0.05], foreL: [-0.05], armR: [-0.3, 0, -0.35], foreR: [-2.0], legL: [-0.75, 0.1, 0.1], shinL: [0.75], legR: [0.55, -0.3, -0.1], shinR: [0.25], y: -0.1 }),
  punchR: () => ({ spine: [0.15, 0.55], chest: [0.12, 0.55], head: [0, -0.8], armR: [-1.6, 0, -0.05], foreR: [-0.05], armL: [-0.3, 0, 0.35], foreL: [-2.0], legR: [-0.75, -0.1, -0.1], shinR: [0.75], legL: [0.55, 0.3, 0.1], shinL: [0.25], y: -0.1 }),
  kick: () => ({ spine: [-0.35, 0.35, 0.2], chest: [-0.1, 0.2], head: [0.2, -0.3], armL: [-0.7, 0, 0.7], armR: [0.4, 0, -0.9], foreL: [-1.3], foreR: [-0.6], legR: [-1.75, 0, -0.15], shinR: [0.05], footR: [-0.2], legL: [0.1, 0.4, 0.05], shinL: [0.22] }),
  upper: () => ({ spine: [-0.25, 0.4], chest: [-0.3, 0.3], head: [-0.2], armR: [-2.75, 0, -0.1], foreR: [-0.35], armL: [0.4, 0, 0.4], foreL: [-1.4], legL: [-0.2], legR: [0.45], shinL: [0.1], shinR: [0.6], footR: [0.6], y: 0.05 }),
  airkick: () => ({ spine: [-0.15], chest: [0.1], head: [-0.1], armL: [0.6, 0, 0.8], armR: [0.6, 0, -0.8], foreL: [-0.8], foreR: [-0.8], legL: [-1.45], shinL: [0.02], legR: [-1.2], shinR: [1.9], footL: [-0.2], footR: [0.4] }),
  slam: () => ({ spine: [0.4], chest: [0.3], head: [-0.4], armL: [-2.6, 0, 0.2], armR: [-2.6, 0, -0.2], foreL: [-0.6], foreR: [-0.6], legL: [-1.3], legR: [-1.3], shinL: [1.7], shinR: [1.7] }),
  throwL: () => ({ spine: [0.05, -0.35], chest: [0, -0.3], head: [0, 0.6], armL: [-1.6, 0, 0.0], foreL: [0], handL: [0.6], armR: [0.4, 0, -0.5], foreR: [-1.2], legL: [-0.4], shinL: [0.4], legR: [0.35], shinR: [0.2] }),
  dodge: () => ({ spine: [0.3, 0, 0.35], chest: [0.2, 0, 0.3], head: [-0.2], armL: [-0.7, 0, 0.6], armR: [-0.7, 0, -0.6], foreL: [-1.6], foreR: [-1.6], legL: [-1.0, 0, 0.35], legR: [-0.3, 0, -0.5], shinL: [1.5], shinR: [1.2], y: -0.3 }),
  hit: () => ({ spine: [-0.35, 0.3], chest: [-0.3, 0.2], head: [-0.4], armL: [-0.5, 0, 0.8], armR: [-0.4, 0, -0.8], foreL: [-0.9], foreR: [-0.9], legL: [-0.4], legR: [0.4], shinL: [0.6], shinR: [0.4], y: -0.08 }),
  down: () => ({ spine: [-0.05], chest: [-0.05], head: [-0.1, 0.4], armL: [0.2, 0, 1.1], armR: [0.1, 0, -0.9], foreL: [-0.5], foreR: [-0.3], legL: [-0.25, 0, 0.25], legR: [0.05, 0, -0.15], shinL: [0.5], shinR: [0.1] }),
  bound: (t) => ({ spine: [0.1, S(t * 11) * 0.12], chest: [0.1], head: [-0.1, S(t * 9) * 0.3], armL: [0.05, 0, -0.02], armR: [0.05, 0, 0.02], foreL: [-0.5, 0, -0.5], foreR: [-0.5, 0, 0.5], legL: [0, 0, -0.05], legR: [0, 0, 0.05], shinL: [0.15], shinR: [0.15] }),
  raise: () => ({ spine: [-0.15], chest: [-0.15], head: [-0.1], armL: [-2.7, 0, 0.35], armR: [-2.7, 0, -0.35], foreL: [-0.5], foreR: [-0.5], legL: [-0.2, 0, 0.12], legR: [0.15, 0, -0.12], shinL: [0.2], shinR: [0.1] }),
  aim: () => ({ spine: [0, 0.5], chest: [0, 0.3], head: [0, -0.75], armR: [-1.55, 0, -0.1], foreR: [0], armL: [-1.2, 0, 0.1], foreL: [-1.1], legL: [-0.3], legR: [0.3], shinL: [0.3], shinR: [0.1] }),
  cower: (t) => ({ spine: [0.6], chest: [0.4], head: [0.3], armL: [-2.3, 0, 0.2], armR: [-2.3, 0, -0.2], foreL: [-2.0], foreR: [-2.0], legL: [-1.4], legR: [-1.3], shinL: [2.0], shinR: [2.0], y: -0.38 + S(t * 16) * 0.008 }),
  wave: (t) => ({ spine: [0], armL: [-2.7, 0, 0.5 + S(t * 8) * 0.35], armR: [-2.7, 0, -0.5 - S(t * 8) * 0.35], foreL: [-0.2], foreR: [-0.2], legL: [0, 0, 0.1], legR: [0, 0, -0.1] }),
  brood: (t) => ({ spine: [0.08, 0.12], chest: [0.05 + S(t * 1.6) * 0.02], head: [0.1, -0.15], armL: [0.1, 0, 0.5], armR: [0.1, 0, -0.5], foreL: [-1.1, 0, -0.75], foreR: [-1.1, 0, 0.75], legL: [-0.05, 0, 0.14], legR: [-0.05, 0, -0.14], shinL: [0.05], shinR: [0.05] }),
};
