// Static collision world: axis-aligned boxes in a uniform grid, plus moving boxes (vehicles, boss pillars).
import { V, clamp } from './util.js';

export const PITCH = 76, N = 8, HALF = PITCH * N / 2, EDGE = HALF + 13, WATER_Y = -4.2;
export const line = (i) => -HALF + PITCH * i;
export const BRIDGES = [1, 4, 7];
export const RIVER0 = line(4) + 9, RIVER1 = line(5) - 9;
const CELL = 38;

export class World {
  constructor() { this.cells = new Map(); this.boxes = []; this.dyn = []; this.points = []; this.stamp = 0; this.res = []; }
  add(x0, y0, z0, x1, y1, z1, o = {}) {
    const b = { x0, y0, z0, x1, y1, z1, anchor: true, climb: true, stamp: 0, vx: 0, vz: 0, ...o };
    this.boxes.push(b);
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const k = i * 1000 + j; let c = this.cells.get(k);
        if (!c) this.cells.set(k, c = []); c.push(b);
      }
    return b;
  }
  addPoint(x, y, z) { this.points.push(V(x, y, z)); }
  onBridge(x, z) {
    if (z < RIVER0 - 1 || z > RIVER1 + 1) return false;
    return BRIDGES.some((i) => Math.abs(x - line(i)) < 9);
  }
  isWater(x, z) {
    if (Math.abs(x) > EDGE || Math.abs(z) > EDGE) return true;
    return z > RIVER0 && z < RIVER1 && !this.onBridge(x, z);
  }
  isRoad(x, z) {
    const rx = Math.abs(((x + HALF + PITCH / 2) % PITCH + PITCH) % PITCH - PITCH / 2);
    const rz = Math.abs(((z + HALF + PITCH / 2) % PITCH + PITCH) % PITCH - PITCH / 2);
    return (rx < 6 && Math.abs(z) < HALF + 6) || (rz < 6 && Math.abs(x) < HALF + 6);
  }
  ground(x, z) { return this.isWater(x, z) ? WATER_Y : this.isRoad(x, z) ? 0 : 0.15; }
  query(x, z, r) {
    const out = this.res; out.length = 0; const s = ++this.stamp;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const c = this.cells.get(i * 1000 + j); if (!c) continue;
        for (const b of c) if (b.stamp !== s && b.x1 > x - r && b.x0 < x + r && b.z1 > z - r && b.z0 < z + r) { b.stamp = s; out.push(b); }
      }
    for (const b of this.dyn) if (b.x1 > x - r && b.x0 < x + r && b.z1 > z - r && b.z0 < z + r) out.push(b);
    return out;
  }
  /** Highest walkable surface at or below y. */
  floorAt(x, z, y = 1e4) {
    let h = this.ground(x, z);
    for (const b of this.query(x, z, 0.1)) if (b.y1 <= y + 0.3 && b.y1 > h && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) h = b.y1;
    return h;
  }
  /** Ray against boxes and ground. d must be unit length. */
  ray(o, d, max, ground = true) {
    let best = max, hit = null, ax = 0, sg = 0;
    let ci = Math.floor(o.x / CELL), cj = Math.floor(o.z / CELL);
    const si = d.x > 0 ? 1 : -1, sj = d.z > 0 ? 1 : -1;
    const dx = Math.abs(d.x) < 1e-9 ? 1e9 : Math.abs(CELL / d.x), dz = Math.abs(d.z) < 1e-9 ? 1e9 : Math.abs(CELL / d.z);
    let tx = Math.abs(d.x) < 1e-9 ? 1e9 : ((d.x > 0 ? (ci + 1) * CELL : ci * CELL) - o.x) / d.x;
    let tz = Math.abs(d.z) < 1e-9 ? 1e9 : ((d.z > 0 ? (cj + 1) * CELL : cj * CELL) - o.z) / d.z;
    const s = ++this.stamp;
    const test = (b) => {
      let t0 = 0, t1 = best, a = -1, g = 0;
      const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z], A = [b.x0, b.y0, b.z0], B = [b.x1, b.y1, b.z1];
      for (let k = 0; k < 3; k++) {
        if (Math.abs(D[k]) < 1e-9) { if (O[k] < A[k] || O[k] > B[k]) return; continue; }
        let n = (A[k] - O[k]) / D[k], f = (B[k] - O[k]) / D[k], q = -1;
        if (n > f) { const w = n; n = f; f = w; q = 1; }
        if (n > t0) { t0 = n; a = k; g = q; }
        if (f < t1) t1 = f;
        if (t0 > t1) return;
      }
      if (a >= 0 && t0 < best) { best = t0; hit = b; ax = a; sg = g; }
    };
    for (const b of this.dyn) test(b);
    let t = 0;
    for (let n = 0; n < 60 && t < best; n++) {
      const c = this.cells.get(ci * 1000 + cj);
      if (c) for (const b of c) if (b.stamp !== s) { b.stamp = s; test(b); }
      if (tx < tz) { t = tx; tx += dx; ci += si; } else { t = tz; tz += dz; cj += sj; }
    }
    if (ground && d.y < -1e-6) {
      const tg = (0.05 - o.y) / d.y;
      if (tg > 0 && tg < best) { best = tg; hit = null; ax = 1; sg = 1; return { t: tg, box: null, axis: 1, sign: 1, x: o.x + d.x * tg, y: 0.05, z: o.z + d.z * tg }; }
    }
    return hit ? { t: best, box: hit, axis: ax, sign: sg, x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best } : null;
  }
  clear(a, b) { // line of sight
    const d = V(b.x - a.x, b.y - a.y, b.z - a.z), l = d.length(); if (l < 0.01) return true;
    d.divideScalar(l); const h = this.ray(a, d, l - 0.4, false); return !h;
  }
  /** Integrates and resolves an upright body {pos, vel, r, h}. Returns contact info. */
  move(b, dt, out = {}) {
    out.ground = null; out.wall = null; out.ceil = false; out.water = false; out.fall = 0;
    const p = b.pos, v = b.vel;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    for (const q of this.query(p.x, p.z, b.r + 0.1)) {
      if (p.y >= q.y1 || p.y + b.h <= q.y0) continue;
      const l = p.x - (q.x0 - b.r), r = (q.x1 + b.r) - p.x, n = p.z - (q.z0 - b.r), f = (q.z1 + b.r) - p.z;
      if (l <= 0 || r <= 0 || n <= 0 || f <= 0) continue;
      const up = q.y1 - p.y, dn = p.y + b.h - q.y0;
      const side = Math.min(l, r, n, f);
      if (up < Math.max(0.55, -v.y * dt + 0.2) && v.y <= 0.5) {
        if (up > 0) { out.fall = Math.max(out.fall, -v.y); p.y = q.y1; if (v.y < 0) v.y = 0; out.ground = q; }
      } else if (dn < side && dn < Math.max(0.5, v.y * dt + 0.2)) {
        p.y = q.y0 - b.h; if (v.y > 0) v.y = 0; out.ceil = true;
      } else {
        let ax, sg;
        if (side === l) { p.x = q.x0 - b.r; ax = 0; sg = -1; } else if (side === r) { p.x = q.x1 + b.r; ax = 0; sg = 1; }
        else if (side === n) { p.z = q.z0 - b.r; ax = 2; sg = -1; } else { p.z = q.z1 + b.r; ax = 2; sg = 1; }
        const k = ax === 0 ? 'x' : 'z', into = -v[k] * sg;
        out.wall = { box: q, axis: ax, sign: sg, into };
        if (into > 0) v[k] = 0;
      }
    }
    const g = this.ground(p.x, p.z);
    if (p.y <= g) {
      if (g === WATER_Y) { out.water = true; }
      else if (p.y < -1) { // hit a quay wall from the water side: lift onto it
        p.y = g; v.y = Math.max(v.y, 0); out.ground = true;
      } else { out.fall = Math.max(out.fall, -v.y); p.y = g; if (v.y < 0) v.y = 0; out.ground = out.ground || true; }
    }
    const lim = EDGE + 90; p.x = clamp(p.x, -lim, lim); p.z = clamp(p.z, -lim, lim);
    return out;
  }
}
