import * as THREE from 'three';
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const dampAng = (a, b, k, dt) => a + angDiff(a, b) * (1 - Math.exp(-k * dt));
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
export const rand = (a, b, r = Math.random) => a + (b - a) * r();
export const fmtTime = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function canvasTex(w, h, draw, { srgb = true, repeat = true, aniso = 4 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso; return t;
}
/** Orientation from a facing (+Z) and an approximate up (+Y) direction. */
const _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4();
export function basisQuat(out, fwd, up) {
  _y.copy(up).normalize(); _x.crossVectors(_y, fwd);
  if (_x.lengthSq() < 1e-6) _x.crossVectors(_y, _z.set(0.3, 0.1, 1));
  _x.normalize(); _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
