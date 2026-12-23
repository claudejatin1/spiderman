// Saltmere: procedural city generation. Geometry is merged per chunk and material to keep draw calls low.
import * as THREE from 'three';
import { rng, V, lerp } from './util.js';
import { World, PITCH, N, HALF, EDGE, WATER_Y, BRIDGES, RIVER0, RIVER1, line } from './world.js';
import * as T from './textures.js';

// D downtown, M midtown, O old town, P park, I industrial, C construction, L laboratory, H bell plaza, S theatre, K lighthouse dock, R casino, _ river
export const MAP = ['MMDDDMII', 'MDDHDDMI', 'ODDDRCML', 'OMMDMMII', '________', 'OOMMPPMO', 'OCOMPPSO', 'OOROMOOK'];
export const DISTRICTS = { D: 'The Spindles', R: 'The Spindles', H: 'Bellgate Plaza', M: 'Midbank', O: 'Cooper Row', P: 'Lantern Park', I: 'Tidewell Works', L: 'Tidewell Works', C: 'Surveyed Ground', S: 'Theatre Mile', K: 'Lighthouse Dock', _: 'River Sallow' };
export const blockAt = (x, z) => { const i = Math.floor((x + HALF) / PITCH), j = Math.floor((z + HALF) / PITCH); return i < 0 || j < 0 || i >= N || j >= N ? '_' : MAP[j][i]; };
export const blockCenter = (i, j) => V(line(i) + PITCH / 2, 0, line(j) + PITCH / 2);
export const findBlock = (k, n = 0) => { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (MAP[j][i] === k && n-- === 0) return blockCenter(i, j); return V(); };

const NCH = 4, CH = PITCH * N / NCH;
class Builder {
  constructor() { this.b = new Map(); }
  buf(key, x, z) {
    const cx = Math.min(NCH - 1, Math.max(0, Math.floor((x + HALF) / CH))), cz = Math.min(NCH - 1, Math.max(0, Math.floor((z + HALF) / CH)));
    const k = `${key}|${cx}|${cz}`; let b = this.b.get(k);
    if (!b) this.b.set(k, b = { key, cx, cz, p: [], n: [], u: [], c: [], i: [] }); return b;
  }
  quad(key, a, b, c, d, n, uv, col, col2 = col) {
    const q = this.buf(key, (a[0] + c[0]) / 2, (a[2] + c[2]) / 2), s = q.p.length / 3;
    q.p.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) q.n.push(...n);
    q.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
    q.c.push(...col, ...col, ...col2, ...col2); q.i.push(s, s + 1, s + 2, s, s + 2, s + 3);
  }
  /** uv: (width, height) => [u0, v0, u1, v1] for side faces. */
  box(key, x0, y0, z0, x1, y1, z1, { c = [1, 1, 1], c0 = c, uv = null, top = key, bottom = false, topC = c, topScale = 6 } = {}) {
    const f = uv || ((w, h) => [0, 0, w / 4, h / 4]), w = x1 - x0, d = z1 - z0, h = y1 - y0;
    this.quad(key, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], f(w, h, 0), c0, c);
    this.quad(key, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], f(w, h, 1), c0, c);
    this.quad(key, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], f(d, h, 2), c0, c);
    this.quad(key, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], f(d, h, 3), c0, c);
    if (top) this.quad(top, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [x0 / topScale, -z1 / topScale, x1 / topScale, -z0 / topScale], topC);
    if (bottom) this.quad(key, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [0, 0, w / 4, d / 4], c0);
  }
  geo(key, g, m, col) {
    const p = g.attributes.position, nn = g.attributes.normal, v = V(), nm = new THREE.Matrix3().getNormalMatrix(m);
    v.setFromMatrixPosition(m); const q = this.buf(key, v.x, v.z), s = q.p.length / 3;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); q.p.push(v.x, v.y, v.z); v.fromBufferAttribute(nn, i).applyMatrix3(nm).normalize(); q.n.push(v.x, v.y, v.z); q.u.push(0, 0); q.c.push(...col); }
    if (g.index) for (let i = 0; i < g.index.count; i++) q.i.push(s + g.index.getX(i)); else for (let i = 0; i < p.count; i++) q.i.push(s + i);
  }
}
const M4 = (x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));
const CYL = new THREE.CylinderGeometry(1, 1, 1, 10), CYL5 = new THREE.CylinderGeometry(1, 1, 1, 5), CONE = new THREE.ConeGeometry(1, 1, 10), PYR = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4), ICO = new THREE.IcosahedronGeometry(1, 1), SPH = new THREE.SphereGeometry(1, 14, 10);
const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const mul = (c, k) => c.map((v) => v * k);

export class City {
  constructor() {
    this.world = new World(); this.B = new Builder(); this.r = rng(20411); this.group = new THREE.Group();
    this.roofs = []; this.lamps = []; this.beacons = []; this.trees = []; this.hydrants = []; this.meshes = []; this.night = 0; this.arena = {};
    this.build(); this.makeMaterials(); this.bake();
  }
  build() {
    this.streets(); this.river();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = MAP[j][i]; if (k === '_') continue;
      const x = line(i) + 10, z = line(j) + 10; this['block' + k](x, z, 56, i, j);
    }
  }
  // ---------- ground ----------
  streets() {
    const B = this.B, w = [1, 1, 1];
    const flat = (key, x0, z0, x1, z1, y, uv, c = w) => B.quad(key, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], uv, c);
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const x = line(i), z = line(j); flat('asphalt', x - 6, z - 6, x + 6, z + 6, 0, [0, 0, 2, 2]);
      if (i < N) { // road along x, u across
        const a = x + 6, b = x + PITCH - 6;
        B.quad('road', [a + 3, 0, z + 6], [b - 3, 0, z + 6], [b - 3, 0, z - 6], [a + 3, 0, z - 6], [0, 1, 0], [0, 0, 1, 1], w);
        const q = B.buf('road', (a + b) / 2, z); q.u.splice(-8, 8, 0, 0, 0, 5, 1, 5, 1, 0);
        for (const [s, e] of [[a, a + 3], [b - 3, b]]) { flat('cross', s, z - 6, e, z + 6, 0, [0, 0, 1, 1]); const c = B.buf('cross', (s + e) / 2, z); c.u.splice(-8, 8, 0, 0, 0, 1, 1, 1, 1, 0); }
      }
      if (j < N && (j !== 4 || BRIDGES.includes(i))) {
        const a = z + 6, b = z + PITCH - 6;
        flat('road', x - 6, a + 3, x + 6, b - 3, 0, [0, 0, 1, 5]);
        flat('cross', x - 6, a, x + 6, a + 3, 0, [0, 0, 1, 1]); flat('cross', x - 6, b - 3, x + 6, b, 0, [0, 0, 1, 1]);
      }
    }
    const curb = hex('#8f8d86');
    const slab = (x0, z0, x1, z1, key = 'pave') => { B.box('prop', x0, -5, z0, x1, 0.15, z1, { c: curb, c0: mul(curb, 0.5), top: null }); flat(key, x0, z0, x1, z1, 0.15, [x0 / 6, -z1 / 6, x1 / 6, -z0 / 6]); };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = line(i), z = line(j);
      if (MAP[j][i] === '_') { slab(x + 6, z + 6, x + 70, RIVER0); slab(x + 6, RIVER1, x + 70, z + 70); continue; }
      slab(x + 6, z + 6, x + 70, z + 70);
      this.lampsAround(x, z, i, j);
    }
    slab(-EDGE, -EDGE, EDGE, -HALF - 6); slab(-EDGE, HALF + 6, EDGE, EDGE);
    slab(-EDGE, -HALF - 6, -HALF - 6, HALF + 6); slab(HALF + 6, -HALF - 6, EDGE, HALF + 6);
    for (let i = 0; i <= N; i++) if (!BRIDGES.includes(i)) for (const [a, b] of [[line(4) + 6, RIVER0], [RIVER1, line(5) - 6]]) slab(line(i) - 6, a, line(i) + 6, b);
  }
  lampsAround(x, z, i, j) {
    const c = hex('#30363c');
    for (const [lx, lz, dx, dz] of [[x + 7.4, z + 24, -1, 0], [x + 7.4, z + 54, -1, 0], [x + 24, z + 7.4, 0, -1], [x + 54, z + 7.4, 0, -1], [x + 68.6, z + 38, 1, 0], [x + 38, z + 68.6, 0, 1]]) {
      this.B.geo('detail', CYL5, M4(lx, 3.7, lz, 0.09, 7.4, 0.09), c);
      this.B.geo('detail', CYL5, M4(lx + dx * 0.9, 7.35, lz + dz * 0.9, 0.05, 1.9, 0.05, 0, dz * 1.5, -dx * 1.5), c);
      this.B.geo('lamp', SPH, M4(lx + dx * 1.7, 7.25, lz + dz * 1.7, 0.3, 0.13, 0.3), [1, 0.82, 0.55]);
      this.lamps.push([lx + dx * 1.7, 7.2, lz + dz * 1.7]);
    }
    // traffic light on one corner
    const tx = x + 7, tz = z + 7; this.B.geo('detail', CYL5, M4(tx, 2.6, tz, 0.08, 5.2, 0.08), c); this.B.geo('detail', CYL5, M4(tx - 1.6, 5.1, tz - 1.6, 0.05, 4.4, 0.05, 0, 0, 0).multiply(M4(0, 0, 0, 1, 1, 1, Math.PI / 4, 0, Math.PI / 2)), c);
    this.B.box('detail', tx - 3.4, 4.5, tz - 3.4, tx - 3.05, 5.4, tz - 3.05, { c: hex('#1a1c1e') });
    if (this.r() < 0.7) { const hx = x + 7.6, hz = z + 32 + this.r() * 10; this.B.geo('detail', CYL, M4(hx, 0.55, hz, 0.17, 0.8, 0.17), hex('#b8341f')); this.hydrants.push(V(hx, 0.15, hz)); }
  }
  river() {
    const st = hex('#6e4636'), ce = hex('#9b968c'), B = this.B, W = this.world;
    for (const i of BRIDGES) {
      const x = line(i); B.box('prop', x - 9, -1.2, RIVER0 - 1, x + 9, -0.02, RIVER1 + 1, { c: ce, c0: mul(ce, 0.4), bottom: true });
      for (const s of [-1, 1]) { const a = Math.min(x + s * 6, x + s * 9), b = Math.max(x + s * 6, x + s * 9); B.box('pave', a, -0.02, RIVER0 - 3, b, 0.15, RIVER1 + 3); B.box('detail', x + s * 8.8 - 0.1, 0.1, RIVER0, x + s * 8.8 + 0.1, 1.2, RIVER1, { c: st }); }
      if (i === 4) {
        for (const z of [RIVER0 + 10, RIVER1 - 10]) for (const s of [-1, 1]) {
          B.box('prop', x + s * 9 - 1.4, -6, z - 1.4, x + s * 9 + 1.4, 52, z + 1.4, { c: st, c0: mul(st, 0.7) }); W.add(x + s * 9 - 1.4, -6, z - 1.4, x + s * 9 + 1.4, 52, z + 1.4);
          B.geo('lamp', SPH, M4(x + s * 9, 52.6, z, 0.6), [1, 0.25, 0.2]); this.beacons.push([x + s * 9, 52.8, z]);
        }
        for (const z of [RIVER0 + 10, RIVER1 - 10]) for (const y of [22, 40, 50]) { B.box('prop', x - 8, y, z - 1, x + 8, y + 2, z + 1, { c: st, bottom: true }); W.add(x - 8, y, z - 1, x + 8, y + 2, z + 1); }
        const cable = (x0, y0, z0, x1, y1, z1, r) => { const d = V(x1 - x0, y1 - y0, z1 - z0), l = d.length(); const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()); B.geo('prop', CYL5, new THREE.Matrix4().compose(V((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), q, V(r, l, r)), hex('#46342c')); };
        for (const s of [-1, 1]) { const cx = x + s * 9, za = RIVER0 + 10, zb = RIVER1 - 10, f = (t) => 14 + 37 * (2 * t - 1) ** 2;
          for (let k = 0; k < 10; k++) { const t0 = k / 10, t1 = (k + 1) / 10; cable(cx, f(t0), lerp(za, zb, t0), cx, f(t1), lerp(za, zb, t1), 0.22); if (k) cable(cx, f(t0), lerp(za, zb, t0), cx, 0.2, lerp(za, zb, t0), 0.06); }
          cable(cx, 51, za, cx, 0.5, RIVER0 - 12, 0.22); cable(cx, 51, zb, cx, 0.5, RIVER1 + 12, 0.22); }
      } else {
        for (const s of [-1, 1]) { B.box('prop', x + s * 9 - 0.4, 11, RIVER0, x + s * 9 + 0.4, 12, RIVER1, { c: st, bottom: true }); W.add(x + s * 9 - 0.4, 11, RIVER0, x + s * 9 + 0.4, 12, RIVER1); }
        for (let z = RIVER0; z <= RIVER1 + 1; z += (RIVER1 - RIVER0) / 6) { for (const s of [-1, 1]) B.box('prop', x + s * 9 - 0.35, -5, z - 0.35, x + s * 9 + 0.35, 11, z + 0.35, { c: st }); B.box('prop', x - 9, 11.2, z - 0.3, x + 9, 11.8, z + 0.3, { c: st, bottom: true }); W.add(x - 9, 11.2, z - 0.3, x + 9, 11.8, z + 0.3); }
      }
    }
  }
  // ---------- building parts ----------
  facade(style, x0, y0, z0, x1, y1, z1, tint, roof = true) {
    const cw = [3.2, 3.4, 3.6, 3.2, 5][style], fh = style === 4 ? 4 : 3.5, ou = Math.floor(this.r() * 8) / 8, ov = Math.floor(this.r() * 8) / 8;
    this.B.box('fac' + style, x0, y0, z0, x1, y1, z1, { c: tint, c0: mul(tint, y0 < 1 ? 0.62 : 0.85), top: roof ? 'roof' : null, topC: [1, 1, 1], uv: (w, h, f) => { const u = Math.max(1, Math.round(w / cw)) / 8, v = Math.max(1, Math.round(h / fh)) / 8; return [ou + f * 0.25, ov, ou + f * 0.25 + u, ov + v]; } });
    this.world.add(x0, y0, z0, x1, y1, z1, { building: true });
  }
  parapet(x0, z0, x1, z1, y, c, h = 0.5) {
    const t = 0.45, k = 0.3, o = { c, bottom: true };
    this.B.box('prop', x0 - k, y - 0.5, z0 - k, x1 + k, y + h, z0 + t, o); this.B.box('prop', x0 - k, y - 0.5, z1 - t, x1 + k, y + h, z1 + k, o);
    this.B.box('prop', x0 - k, y - 0.5, z0 + t, x0 + t, y + h, z1 - t, o); this.B.box('prop', x1 - t, y - 0.5, z0 + t, x1 + k, y + h, z1 - t, o);
  }
  roofJunk(x0, z0, x1, z1, y, kind) {
    const r = this.r, B = this.B, W = this.world, w = x1 - x0, d = z1 - z0; if (w < 9 || d < 9) return;
    const g = hex('#8b9094');
    const n = 1 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) { const a = 1.5 + r() * 2.2, b = 1.5 + r() * 2.2, h = 1.2 + r() * 1.3, x = x0 + 2 + r() * (w - 4 - a), z = z0 + 2 + r() * (d - 4 - b); B.box('detail', x, y, z, x + a, y + h, z + b, { c: g, c0: mul(g, 0.6) }); B.geo('detail', CYL, M4(x + a / 2, y + h + 0.1, z + b / 2, Math.min(a, b) * 0.35, 0.2, Math.min(a, b) * 0.35), hex('#33383c')); W.add(x, y, z, x + a, y + h, z + b, { anchor: false, climb: false }); }
    if (kind === 'O' ? r() < 0.55 : r() < 0.22) { // water tower
      const x = x0 + w * (0.3 + r() * 0.4), z = z0 + d * (0.3 + r() * 0.4), c = hex('#6f4d34');
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.geo('detail', CYL5, M4(x + a * 1.2, y + 1.6, z + b * 1.2, 0.12, 3.2, 0.12), hex('#3c3a37'));
      B.geo('prop', CYL, M4(x, y + 5, z, 1.9, 3.8, 1.9), c); B.geo('prop', CONE, M4(x, y + 7.6, z, 2.15, 1.5, 2.15), mul(c, 0.6)); W.add(x - 1.7, y + 3.1, z - 1.7, x + 1.7, y + 7, z + 1.7);
    }
    if (kind === 'O' ? r() < 0.6 : r() < 0.35) { const x = x0 + 2.5, z = z1 - 2.5, h = kind === 'O' ? 12 + r() * 6 : 8 + r() * 6; B.geo('prop', CYL5, M4(x, y + h / 2, z, 0.13, h, 0.13), hex('#5a6167')); for (let k = 1; k < 4; k++) B.geo('detail', CYL5, M4(x, y + h * (0.5 + k * 0.13), z, 0.05, 1.8 - k * 0.3, 0.05, 0, 0, Math.PI / 2), hex('#5a6167')); W.addPoint(x, y + h - 0.3, z); B.geo('lamp', SPH, M4(x, y + h, z, 0.16), [1, 0.2, 0.15]); this.beacons.push([x, y + h, z]); }
  }
  billboard(x, y, z, w, h, ry) { const n = Math.floor(this.r() * 4); const g = new THREE.PlaneGeometry(w, h); this.B.geo('ad', g, M4(x, y, z, 1, 1, 1, ry), [1, 1, 1]); const q = this.B.buf('ad', x, z); q.u.splice(-8, 8, n / 4, 1, (n + 1) / 4, 1, n / 4, 0, (n + 1) / 4, 0); this.B.geo('detail', new THREE.BoxGeometry(w + 0.4, h + 0.4, 0.3), M4(x - Math.sin(ry) * 0.2, y, z - Math.cos(ry) * 0.2, 1, 1, 1, ry), hex('#25292d')); }
  shops(x0, z0, x1, z1) {
    const n = Math.floor(this.r() * 8); this.B.box('shop', x0 - 0.12, 0.15, z0 - 0.12, x1 + 0.12, 4.6, z1 + 0.12, { top: 'prop', topC: hex('#55504a'), uv: (w, h, f) => { const k = Math.max(1, Math.round(w / 6)); return [(n + f * 3) / 8, 0, (n + f * 3 + k) / 8, 1]; } });
    const c = hex(['#8d2f2a', '#23566b', '#c98a2b', '#3f6142'][Math.floor(this.r() * 4)]);
    if (this.r() < 0.6) this.B.geo('detail', new THREE.BoxGeometry(x1 - x0 - 2, 0.12, 1.5), M4((x0 + x1) / 2, 3.35, z0 - 0.75, 1, 1, 1, 0, -0.35), c);
    if (this.r() < 0.6) this.B.geo('detail', new THREE.BoxGeometry(1.5, 0.12, z1 - z0 - 2), M4(x1 + 0.75, 3.35, (z0 + z1) / 2, 1, 1, 1, 0, 0, -0.35), c);
  }
  tower(x0, z0, x1, z1, h, style, kind, { shop = true, tiers = 1, tint } = {}) {
    const r = this.r; tint = tint || hex(style === 2 ? ['#a8543c', '#8c4a3a', '#b8795a', '#9a8a7c', '#7a5148'][Math.floor(r() * 5)] : style === 0 ? ['#dfe9f2', '#b7cfe0', '#c8e2dc', '#d8d2e6'][Math.floor(r() * 4)] : ['#fff4e2', '#e6e2da', '#d9cbb7', '#cfd6da', '#e9d5c5'][Math.floor(r() * 5)]);
    const trim = style === 0 ? hex('#6c7a86') : mul(tint, 0.8);
    let a0 = x0, b0 = z0, a1 = x1, b1 = z1, y = 0; if (shop) this.shops(x0, z0, x1, z1);
    for (let t = 0; t < tiers; t++) {
      const top = t === tiers - 1 ? h : h * (tiers === 2 ? 0.62 : [0.42, 0.76][t]);
      this.facade(style, a0, y, b0, a1, top, b1, tint); this.parapet(a0, b0, a1, b1, top, trim);
      if (t < tiers - 1) { const w = a1 - a0, d = b1 - b0, k = Math.min(w, d) * 0.13; a0 += k; a1 -= k; b0 += k; b1 -= k; } y = top;
    }
    this.roofs.push({ x: (a0 + a1) / 2, z: (b0 + b1) / 2, w: a1 - a0, d: b1 - b0, y: h, kind });
    if (h > 95 && r() < 0.6) { const cx = (a0 + a1) / 2, cz = (b0 + b1) / 2, s = Math.min(a1 - a0, b1 - b0) * 0.5; if (r() < 0.5) { this.B.geo('prop', PYR, M4(cx, h + s * 0.6, cz, s * 1.5, s * 1.2, s * 1.5), mul(trim, 0.8)); this.world.add(cx - s * 0.4, h, cz - s * 0.4, cx + s * 0.4, h + s * 0.7, cz + s * 0.4); } const sh = s * 1.2 + 14; this.B.geo('prop', CYL5, M4(cx, h + sh / 2, cz, 0.35, sh, 0.35), hex('#9aa3ab')); this.B.geo('lamp', SPH, M4(cx, h + sh, cz, 0.45), [1, 0.2, 0.15]); this.beacons.push([cx, h + sh, cz]); this.world.addPoint(cx, h + sh - 1, cz); }
    else if (kind !== 'R') this.roofJunk(a0, b0, a1, b1, h, kind); // the card-house roof stays clear for its duel
  }
  // ---------- blocks ----------
  blockD(x, z, s) {
    const r = this.r, st = () => [0, 0, 3, 1][Math.floor(r() * 4)];
    if (r() < 0.45) { this.tower(x + 6, z + 6, x + s - 6, z + s - 6, 105 + r() * 65, st(), 'D', { tiers: 3 }); this.planters(x, z, s); }
    else if (r() < 0.5) { this.tower(x + 1, z + 1, x + 25, z + s - 1, 70 + r() * 60, st(), 'D', { tiers: 2 }); this.tower(x + 33, z + 1, x + s - 1, z + 25, 60 + r() * 50, st(), 'D', { tiers: 2 }); this.tower(x + 33, z + 32, x + s - 1, z + s - 1, 85 + r() * 60, st(), 'D', { tiers: 2 }); }
    else for (const [a, b] of [[0, 0], [30, 0], [0, 30], [30, 30]]) this.tower(x + a + 1, z + b + 1, x + a + 25, z + b + 25, 55 + r() * 80, st(), 'D', { tiers: r() < 0.5 ? 2 : 1 });
  }
  blockM(x, z, s) {
    const r = this.r; for (const [a, b] of [[0, 0], [30, 0], [0, 30], [30, 30]]) this.tower(x + a + 1, z + b + 1, x + a + 25, z + b + 25, 26 + r() * 42, [1, 3, 2, 1, 0][Math.floor(r() * 5)], 'M', { tiers: r() < 0.35 ? 2 : 1 });
    if (r() < 0.6) this.billboard(x + 13, 14 + r() * 6, z + 0.55, 14, 7, Math.PI);
  }
  blockO(x, z, s) {
    const r = this.r; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const x0 = x + i * 19 + 0.5, z0 = z + j * 31 + 0.5; this.tower(x0, z0, x0 + 17, z0 + 24, 12 + Math.floor(r() * 5) * 3.5, 2, 'O'); if (r() < 0.8) this.fireEscape(x0 + 3, z0 + (j ? 24 : 0), j ? 1 : -1); }
    for (let i = 0; i < 3; i++) this.tree(x + 6 + i * 20, z + 28, 0.7);
  }
  fireEscape(x, z, s) { const c = hex('#2b2e30'); for (let y = 6; y < 13; y += 3.5) { this.B.box('detail', x, y, Math.min(z, z + s * 1.2), x + 5, y + 0.1, Math.max(z, z + s * 1.2), { c, bottom: true }); this.B.box('detail', x, y + 0.9, z + s * 1.2 - 0.03, x + 5, y + 1, z + s * 1.2 + 0.03, { c }); this.B.geo('detail', new THREE.BoxGeometry(0.5, 0.08, 4.2), M4(x + 2.5, y + 1.8, z + s * 0.7, 1, 1, 1, Math.PI / 2, 0.95), c); } }
  planters(x, z, s) { for (const [a, b] of [[2.5, 2.5], [s - 2.5, 2.5], [2.5, s - 2.5], [s - 2.5, s - 2.5]]) { this.B.box('detail', x + a - 1.4, 0.15, z + b - 1.4, x + a + 1.4, 0.8, z + b + 1.4, { c: hex('#6b665e') }); this.tree(x + a, z + b, 0.65); } }
  tree(x, z, k = 1) {
    const r = this.r, h = (4 + r() * 2) * k, c = hex(['#3f6b2e', '#4f7a34', '#5d7f2f', '#8a7a2c'][Math.floor(r() * 4)]);
    this.B.geo('prop', CYL5, M4(x, h / 2, z, 0.22 * k, h, 0.22 * k), hex('#4a3626'));
    for (let i = 0; i < 4; i++) this.B.geo('prop', ICO, M4(x + (r() - 0.5) * 2.6 * k, h + (r() * 2.2) * k, z + (r() - 0.5) * 2.6 * k, (1.5 + r()) * k, (1.2 + r() * 0.8) * k, (1.5 + r()) * k, r() * 6), mul(c, 0.75 + r() * 0.5));
    this.trees.push([x, z]); if (k >= 1) this.world.addPoint(x, h + 1.5 * k, z);
  }
  blockP(x, z, s, i, j) {
    const r = this.r, B = this.B; const g0x = i % 2 === 0 ? x - 4 : x - 4, y = 0.17;
    B.quad('grass', [g0x, y, z + s + 4], [x + s + 4, y, z + s + 4], [x + s + 4, y, z - 4], [g0x, y, z - 4], [0, 1, 0], [0, 0, 9, 9], [1, 1, 1]);
    for (const a of [0, 1]) { const p = [[x + 25, z - 4, x + 31, z + s + 4], [x - 4, z + 25, x + s + 4, z + 31]][a]; B.quad('pave', [p[0], y + 0.015, p[3]], [p[2], y + 0.015, p[3]], [p[2], y + 0.015, p[1]], [p[0], y + 0.015, p[1]], [0, 1, 0], [0, 0, (p[2] - p[0]) / 6, (p[3] - p[1]) / 6], [1, 0.95, 0.85]); }
    for (let k = 0; k < 15; k++) { const a = r() * s, b = r() * s; if (Math.abs(a - 28) < 6 || Math.abs(b - 28) < 6 || Math.hypot(a - 28, b - 28) < 15) continue; this.tree(x + a, z + b, 1 + r() * 0.7); }
    const st = hex('#b9b2a2'); // floodlit lantern masts double as line anchors
    for (const [a, b] of [[8, 8], [48, 8], [8, 48], [48, 48]]) { B.geo('prop', CYL, M4(x + a, 13, z + b, 0.35, 26, 0.35), hex('#33403f')); B.geo('lamp', ICO, M4(x + a, 26.6, z + b, 1.1, 1.5, 1.1), [1, 0.75, 0.4]); this.world.addPoint(x + a, 25.5, z + b); this.world.add(x + a - 0.35, 0, z + b - 0.35, x + a + 0.35, 26, z + b + 0.35, { anchor: false, climb: false }); this.lamps.push([x + a, 8, z + b]); this.beacons.push([x + a, 26.6, z + b, 1]); }
    if (i === 4 && j === 5) { for (const [rr, hh] of [[7, 0.9], [2.6, 1.8], [1, 3.6]]) B.geo('prop', CYL, M4(x + 28, hh / 2 + 0.1, z + 28, rr, hh, rr), mul(st, rr > 5 ? 0.9 : 1)); B.geo('prop', CYL, M4(x + 28, 0.98, z + 28, 6.4, 0.1, 6.4), hex('#3d7f91')); this.world.add(x + 22.6, 0, z + 22.6, x + 33.4, 1, z + 33.4, { climb: false, anchor: false }); }
    for (let k = 0; k < 6; k++) { const bx = x + 8 + k * 8, bz = z + 23.6; B.box('detail', bx, 0.5, bz, bx + 1.8, 0.6, bz + 0.5, { c: hex('#7a5533'), bottom: true }); B.box('detail', bx, 0.6, bz, bx + 1.8, 1.05, bz + 0.08, { c: hex('#7a5533') }); }
  }
  blockI(x, z, s) {
    const r = this.r, B = this.B; this.facade(4, x + 1, 0, z + 1, x + 34, 11 + r() * 5, z + 32, hex(['#c7d2d6', '#d8b89a', '#a9c0b4'][Math.floor(r() * 3)])); this.facade(4, x + 1, 0, z + 38, x + 24, 9 + r() * 6, z + s - 1, hex('#c9c2b4'));
    this.roofs.push({ x: x + 17, z: z + 16, w: 30, d: 28, y: this.world.boxes[this.world.boxes.length - 2].y1, kind: 'I' });
    const c = hex('#d6d0c2'); for (const [a, b, rr, h] of [[44, 10, 6, 13], [44, 25, 6, 17]]) { B.geo('prop', CYL, M4(x + a, h / 2, z + b, rr, h, rr), c); B.geo('prop', SPH, M4(x + a, h, z + b, rr, 1.6, rr), mul(c, 0.8)); this.world.add(x + a - rr * 0.86, 0, z + b - rr * 0.86, x + a + rr * 0.86, h + 0.8, z + b + rr * 0.86); }
    const ch = 38 + r() * 14; B.geo('prop', CYL, M4(x + 32, ch / 2, z + 46, 1.7, ch, 1.7), hex('#9c5a44')); B.geo('prop', CYL, M4(x + 32, ch - 3, z + 46, 1.78, 2, 1.78), hex('#e8e2d6')); this.world.add(x + 30.5, 0, z + 44.5, x + 33.5, ch, z + 47.5); this.beacons.push([x + 32, ch + 0.4, z + 46]);
    const cc = ['#a5442e', '#2d6a78', '#c28a2a', '#566b3b']; for (let k = 0; k < 5; k++) { const cx = x + 40 + (k % 2) * 3.4, cz = z + 38 + Math.floor(k / 2) * 6.4 * 0 + (k % 3) * 6, y = 0; const h = 2.6; B.box('detail', cx, y, cz, cx + 2.6, h, cz + 5.6, { c: hex(cc[k % 4]), c0: mul(hex(cc[k % 4]), 0.6) }); this.world.add(cx, y, cz, cx + 2.6, h, cz + 5.6, { anchor: false }); }
  }
  blockL(x, z, s) { // Tidewell laboratory
    const w = hex('#eef2f2'); this.facade(0, x + 4, 0, z + 14, x + s - 4, 18, z + s - 4, w); this.facade(1, x + 14, 18, z + 24, x + s - 14, 30, z + s - 12, w); this.parapet(x + 4, z + 14, x + s - 4, z + s - 4, 18, w);
    this.B.geo('prop', SPH, M4(x + 28, 30, z + 34, 8, 7, 8), hex('#d5dcdd')); this.world.add(x + 23, 30, z + 29, x + 33, 36, z + 39); this.world.addPoint(x + 28, 37, z + 34);
    this.arena.lab = V(x + 28, 0.15, z + 5); this.roofs.push({ x: x + 9, z: z + 34, w: 9, d: 30, y: 18, kind: 'L' });
  }
  blockC(x, z, s, i) { // steel frame plus tower crane
    const c = hex('#a4502c'), B = this.B, W = this.world, H = i === 5 ? 38 : 24, y0 = z + (i === 5 ? 28 : 8);
    for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) { const px = x + 6 + a * 10, pz = y0 + b * 11; B.box('prop', px - 0.35, 0, pz - 0.35, px + 0.35, H, pz + 0.35, { c }); W.add(px - 0.35, 0, pz - 0.35, px + 0.35, H, pz + 0.35, { climb: false }); }
    for (let y = 8; y <= H; y += 7.5) { for (let b = 0; b < 3; b++) { const pz = y0 + b * 11; B.box('prop', x + 6, y - 0.4, pz - 0.3, x + 36, y, pz + 0.3, { c, bottom: true }); W.add(x + 6, y - 0.4, pz - 0.3, x + 36, y, pz + 0.3); } for (let a = 0; a < 4; a++) { const px = x + 6 + a * 10; B.box('prop', px - 0.3, y - 0.4, y0, px + 0.3, y, y0 + 22, { c, bottom: true }); W.add(px - 0.3, y - 0.4, y0, px + 0.3, y, y0 + 22); } if (y < H - 8) { const g = hex('#8f8b84'); B.box('prop', x + 6, y, y0, x + 26, y + 0.25, y0 + 11, { c: g, bottom: true }); W.add(x + 6, y, y0, x + 26, y + 0.25, y0 + 11); } }
    const q = hex('#e0a21c'), cx = x + 47, cz = z + 44, h = H + 34; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box('prop', cx + a - 0.15, 0, cz + b - 0.15, cx + a + 0.15, h, cz + b + 0.15, { c: q });
    for (let y = 2; y < h; y += 4) { B.box('prop', cx - 1, y, cz - 1.05, cx + 1, y + 0.18, cz + 1.05, { c: q, bottom: true }); } W.add(cx - 1.1, 0, cz - 1.1, cx + 1.1, h, cz + 1.1);
    B.box('prop', cx - 42, h, cz - 0.8, cx + 14, h + 1.5, cz + 0.8, { c: q, bottom: true }); W.add(cx - 42, h, cz - 0.8, cx + 14, h + 1.5, cz + 0.8); B.box('prop', cx + 9, h - 3, cz - 1.4, cx + 13, h, cz + 1.4, { c: hex('#777'), bottom: true }); this.beacons.push([cx - 41, h + 2, cz], [cx, h + 2, cz]);
    if (i === 5) this.arena.survey = V(x + 22, 0.15, z + 13); this.roofs.push({ x: cx - 20, z: cz, w: 30, d: 1.4, y: h + 1.5, kind: 'C' });
    for (let k = 0; k < 9; k++) B.box('detail', x + k * 6.2, 0.15, z - 0.6, x + k * 6.2 + 5.4, 1.2, z - 0.4, { c: k % 2 ? q : hex('#eee') });
  }
  blockH(x, z) { // Bellgate plaza with an old bell tower
    const c = hex('#c9bda4'), cx = x + 28, cz = z + 46; this.facade(3, cx - 6, 0, cz - 6, cx + 6, 44, cz + 6, c); this.parapet(cx - 6, cz - 6, cx + 6, cz + 6, 44, c, 0.6);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { this.B.box('prop', cx + a * 5 - 0.8, 44, cz + b * 5 - 0.8, cx + a * 5 + 0.8, 52, cz + b * 5 + 0.8, { c }); this.world.add(cx + a * 5 - 0.8, 44, cz + b * 5 - 0.8, cx + a * 5 + 0.8, 52, cz + b * 5 + 0.8); }
    this.B.box('prop', cx - 6, 52, cz - 6, cx + 6, 53, cz + 6, { c, bottom: true }); this.world.add(cx - 6, 52, cz - 6, cx + 6, 53, cz + 6); this.B.geo('prop', PYR, M4(cx, 60, cz, 12, 14, 12), hex('#3f7a6c')); this.world.addPoint(cx, 66, cz);
    this.B.geo('prop', CYL, M4(x + 28, 0.35, z + 16, 9, 0.5, 9), hex('#a39a88')); this.arena.plaza = V(x + 28, 0.15, z + 18); this.roofs.push({ x: cx, z: cz, w: 7, d: 7, y: 44, kind: 'H' });
    for (const a of [4, 52]) for (const b of [4, 20, 36, 52]) this.tree(x + a, z + b, 0.8);
  }
  blockS(x, z, s) { // theatre and square
    this.tower(x + 1, z + 28, x + s - 1, z + s - 1, 24, 3, 'S', { tint: hex('#e2c9a4'), shop: true }); this.B.box('ad', x + 14, 6, z + 25.5, x + 42, 11, z + 28, { uv: () => [0.5, 0, 0.75, 1], top: 'prop', bottom: true }); this.world.add(x + 14, 6, z + 25.5, x + 42, 11, z + 28);
    this.B.geo('prop', CYL, M4(x + 28, 0.2, z + 11, 10, 0.12, 10), hex('#7c2f35')); this.arena.theatre = V(x + 28, 0.15, z + 11); this.tree(x + 4, z + 6, 0.8); this.tree(x + s - 4, z + 6, 0.8);
  }
  blockR(x, z, s, i, j) { // the Six Pockets card house: broad roof for a rooftop duel
    if (j < 4) { this.tower(x + 4, z + 4, x + s - 4, z + s - 4, 46, 0, 'R', { tint: hex('#e7c7a0') }); const g = hex('#2d6b52'); this.B.box('prop', x + 9, 46, z + 9, x + s - 9, 46.12, z + s - 9, { c: g }); this.arena.casino = V(x + 28, 46.12, z + 28); }
    else this.blockO(x, z, s);
  }
  blockK(x, z, s) { // lighthouse
    const c = hex('#efeae0'), cx = x + 40, cz = z + 42; this.B.geo('prop', new THREE.CylinderGeometry(3.2, 5, 34, 16), M4(cx, 17, cz), c); for (const y of [9, 22]) this.B.geo('prop', CYL, M4(cx, y, cz, 4.65 - y * 0.05, 4, 4.65 - y * 0.05), hex('#1e4d5a')); this.world.add(cx - 3.4, 0, cz - 3.4, cx + 3.4, 34, cz + 3.4);
    this.B.geo('prop', CYL, M4(cx, 34.4, cz, 4.6, 0.8, 4.6), hex('#2b2f33')); this.world.add(cx - 3.8, 34, cz - 3.8, cx + 3.8, 34.8, cz + 3.8); this.B.geo('lamp', CYL, M4(cx, 36.6, cz, 2, 3.6, 2), [1, 0.9, 0.65]); this.B.geo('prop', CONE, M4(cx, 39.8, cz, 2.8, 2.8, 2.8), hex('#1e4d5a')); this.world.add(cx - 2, 34.8, cz - 2, cx + 2, 40, cz + 2); this.beacons.push([cx, 36.6, cz, 2]);
    this.facade(4, x + 1, 0, z + 1, x + 16, 9, z + 24, hex('#c0ccd0')); this.arena.dock = V(x + 30, 0.15, z + 20); this.roofs.push({ x: x + 8, z: z + 12, w: 12, d: 20, y: 9, kind: 'K' });
  }
  // ---------- materials ----------
  makeMaterials() {
    this.tex = { fac: [0, 1, 2, 3, 4].map(T.facadeSet), shop: T.shopSet(), ad: T.adTex(), road: T.roadTex(), asphalt: T.asphaltTex(), cross: T.crossTex(), pave: T.paveTex(), grass: T.grassTex(), roof: T.roofTex(), water: T.waterNormal() };
    this.mats = {}; this.lowMats = {};
    const mk = (k, o, std = {}) => { this.mats[k] = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...o, ...std }); this.lowMats[k] = new THREE.MeshLambertMaterial({ vertexColors: true, ...o }); };
    this.tex.fac.forEach((f, i) => mk('fac' + i, { map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 0 }, { roughnessMap: f.rough, metalnessMap: f.rough, roughness: 1, metalness: 1 }));
    mk('shop', { map: this.tex.shop.map, emissiveMap: this.tex.shop.emissive, emissive: 0xffffff, emissiveIntensity: 0 }, { roughness: 0.55 });
    mk('ad', { map: this.tex.ad, emissiveMap: this.tex.ad, emissive: 0xffffff, emissiveIntensity: 0 });
    for (const k of ['road', 'asphalt', 'cross', 'pave', 'grass', 'roof']) mk(k, { map: this.tex[k] });
    mk('prop', {}, { roughness: 0.75 }); mk('detail', {}, { roughness: 0.7 });
    this.lampMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.tex.water.repeat.set(70, 70);
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x24464f, roughness: 0.16, metalness: 0.35, normalMap: this.tex.water, normalScale: new THREE.Vector2(0.55, 0.55) }));
    this.water.position.y = WATER_Y + 0.6; this.group.add(this.water);
  }
  bake() {
    for (const q of this.B.b.values()) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(q.c, 3));
      g.setIndex(q.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(q.i, 1) : new THREE.Uint16BufferAttribute(q.i, 1)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, q.key === 'lamp' ? this.lampMat : this.mats[q.key]); m.userData = { key: q.key, cx: -HALF + (q.cx + 0.5) * CH, cz: -HALF + (q.cz + 0.5) * CH }; m.matrixAutoUpdate = false;
      const flat = ['road', 'asphalt', 'cross', 'pave', 'grass', 'roof', 'shop', 'ad', 'lamp']; m.castShadow = !flat.includes(q.key); m.receiveShadow = q.key !== 'lamp'; this.meshes.push(m); this.group.add(m);
    }
    this.B = null; const gl = T.glowTex(); this.glow = gl;
    const pts = (list, size, color) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((l) => l.slice(0, 3)), 3)); const p = new THREE.Points(g, new THREE.PointsMaterial({ map: gl, size, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true })); this.group.add(p); return p; };
    this.lampGlow = pts(this.lamps, 5, 0xffc27a); this.beaconGlow = pts(this.beacons, 7, 0xff5540);
    const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: gl, color: 0xffb566, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 }), this.lamps.length);
    this.lamps.forEach((l, i) => pool.setMatrixAt(i, new THREE.Matrix4().makeTranslation(l[0], 0.2, l[2]))); pool.frustumCulled = false; this.lampPool = pool; this.group.add(pool);
  }
  setQuality(q) { const src = q === 'low' ? this.lowMats : this.mats; for (const m of this.meshes) if (m.userData.key !== 'lamp') m.material = src[m.userData.key]; this.detailDist = { low: 170, medium: 260, high: 420 }[q]; }
  update(dt, cam, night, wet, time) {
    for (const m of this.meshes) if (m.userData.key === 'detail') m.visible = Math.hypot(m.userData.cx - cam.x, m.userData.cz - cam.z) < this.detailDist + CH * 0.5;
    for (const set of [this.mats, this.lowMats]) { for (let i = 0; i < 5; i++) set['fac' + i].emissiveIntensity = night * 1.15; set.shop.emissiveIntensity = 0.12 + night * 1.5; set.ad.emissiveIntensity = night * 0.75; for (const k of ['road', 'asphalt', 'cross', 'pave', 'roof']) { const m = set[k]; m.color.setScalar(1 - wet * 0.42); if (m.isMeshStandardMaterial) { m.roughness = 0.92 - wet * 0.68; m.metalness = wet * 0.18; } } }
    this.lampMat.color.setScalar(0.45 + night * 1.6); this.lampGlow.material.opacity = night * 0.8; this.lampPool.material.opacity = night * 0.42; this.lampPool.visible = this.lampGlow.visible = night > 0.03;
    this.beaconGlow.material.opacity = (0.25 + night * 0.75) * (0.6 + 0.4 * Math.sin(time * 2.4));
    this.tex.water.offset.set(time * 0.006, time * 0.004);
  }
}
