// All textures are drawn at load time, so the game ships no image files.
import { canvasTex, rng } from './util.js';

const S = 512, C = 8, U = S / C;
const noise = (g, w, h, n, a, r, light = true) => {
  for (let i = 0; i < n; i++) { g.fillStyle = light && r() > 0.5 ? `rgba(255,255,255,${a * r()})` : `rgba(0,0,0,${a * r()})`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); }
};
// Each facade style returns the window rectangle inside its 64px cell and paints the wall behind it.
const STYLES = [
  { // glass curtain wall
    wall: (g) => { g.fillStyle = '#5d6f80'; g.fillRect(0, 0, S, S); }, win: [3, 3, 58, 58], glass: ['#29465f', '#31536e', '#25405a', '#3a607c'], lit: 0.3,
    over: (g, x, y) => { g.fillStyle = '#7d8c9a'; g.fillRect(x + 31, y, 2, U); g.fillStyle = '#1d2c3a'; g.fillRect(x, y + 48, U, 5); },
  },
  { // concrete office
    wall: (g, r) => { g.fillStyle = '#b9b3a8'; g.fillRect(0, 0, S, S); noise(g, S, S, 2600, 0.07, r); g.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 0; i < C; i++) g.fillRect(0, i * U, S, 3); },
    win: [9, 13, 46, 38], glass: ['#2b3a47', '#33454f', '#26323e'], lit: 0.35,
    over: (g, x, y) => { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 7, y + 51, 50, 4); g.fillStyle = '#6a655c'; g.fillRect(x + 31, y + 13, 2, 38); },
  },
  { // brick
    wall: (g, r) => {
      g.fillStyle = '#c9b8ac'; g.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 8) for (let x = -(y / 8 % 2) * 8; x < S; x += 16) { const l = 150 + r() * 70; g.fillStyle = `rgb(${l},${l * 0.86},${l * 0.8})`; g.fillRect(x + 1, y + 1, 14, 6); }
    },
    win: [16, 12, 32, 42], glass: ['#2a3138', '#343d44', '#20262c'], lit: 0.4,
    over: (g, x, y) => { g.fillStyle = '#efe7da'; g.fillRect(x + 12, y + 54, 40, 4); g.fillRect(x + 14, y + 7, 36, 5); g.fillRect(x + 16, y + 32, 32, 2); g.fillRect(x + 31, y + 12, 2, 42); },
  },
  { // vertical deco piers
    wall: (g, r) => { g.fillStyle = '#cfc4ae'; g.fillRect(0, 0, S, S); noise(g, S, S, 1800, 0.06, r); for (let i = 0; i < C; i++) { g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(i * U, 0, 5, S); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(i * U + 11, 0, 4, S); } },
    win: [18, 5, 32, 46], glass: ['#3b332c', '#2d3640', '#453a30'], lit: 0.42,
    over: (g, x, y) => { g.fillStyle = '#8b7a5c'; g.fillRect(x + 18, y + 51, 32, 10); g.fillStyle = '#b39a6b'; g.fillRect(x + 26, y + 53, 16, 6); },
  },
  { // corrugated industrial
    wall: (g, r) => { for (let x = 0; x < S; x += 8) { g.fillStyle = x / 8 % 2 ? '#a7adb0' : '#8d9497'; g.fillRect(x, 0, 8, S); } noise(g, S, S, 900, 0.18, r); for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(120,66,34,${r() * 0.25})`; g.fillRect(r() * S, r() * S, 3 + r() * 6, 30 + r() * 90); } },
    win: null, glass: ['#39454d'], lit: 0.3, over: () => {},
  },
];

export function facadeSet(i) {
  const st = STYLES[i], r = rng(77 + i), cells = [];
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) cells.push({ x: x * U, y: y * U, lit: r() < st.lit, g: st.glass[Math.floor(r() * st.glass.length)], warm: r(), blind: r() });
  const win = (c) => st.win || (Math.floor(c.y / U) % 4 === 1 ? [6, 18, 52, 26] : null);
  const map = canvasTex(S, S, (g) => {
    st.wall(g, r);
    for (const c of cells) {
      const w = win(c); if (!w) continue; const [a, b, cw, ch] = w;
      g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(c.x + a - 2, c.y + b - 2, cw + 4, ch + 4);
      const gr = g.createLinearGradient(0, c.y + b, 0, c.y + b + ch); gr.addColorStop(0, c.g); gr.addColorStop(1, '#5c7384'); g.fillStyle = gr; g.fillRect(c.x + a, c.y + b, cw, ch);
      if (c.blind > 0.55) { g.fillStyle = 'rgba(225,220,205,.42)'; g.fillRect(c.x + a, c.y + b, cw, ch * (c.blind - 0.5) * 1.5); }
      st.over(g, c.x, c.y);
    }
  });
  const emissive = canvasTex(S, S, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    for (const c of cells) {
      const w = win(c); if (!w || !c.lit) continue; const [a, b, cw, ch] = w;
      g.fillStyle = c.warm > 0.35 ? `hsl(${34 + c.warm * 12},85%,${46 + c.warm * 18}%)` : '#bcd8ee'; g.fillRect(c.x + a, c.y + b, cw, ch);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(c.x + a, c.y + b + ch * 0.62, cw, ch * 0.38);
      if (c.blind > 0.7) g.fillRect(c.x + a + cw * 0.3, c.y + b + ch * 0.4, cw * 0.18, ch * 0.6);
    }
  });
  const rough = canvasTex(S, S, (g) => { // G = roughness, B = metalness
    g.fillStyle = 'rgb(0,225,0)'; g.fillRect(0, 0, S, S);
    for (const c of cells) { const w = win(c); if (!w) continue; g.fillStyle = i === 0 ? 'rgb(0,38,190)' : 'rgb(0,60,120)'; g.fillRect(c.x + w[0], c.y + w[1], w[2], w[3]); }
  }, { srgb: false });
  return { map, emissive, rough };
}

export const SHOPS = [['BRINE & BARLEY', '#1f4f58', '#f5e6c0'], ['Ottoline Books', '#5a2430', '#ffd9a0'], ['KNOT HARDWARE', '#c9871c', '#1c1408'], ['tidepool cafe', '#e8dfcc', '#1d5560'], ['LUMEN LAUNDRY', '#2a3a8c', '#d9ecff'], ['Marrow Deli', '#33502c', '#fff2c4'], ['PAWN  *  LOANS', '#701d1d', '#ffe27a'], ['Halfpenny Toys', '#74459a', '#ffe9ff']];
export function shopSet() {
  const W = 1024, H = 256, w = 128, paint = (g, em) => {
    g.fillStyle = em ? '#000' : '#3a3734'; g.fillRect(0, 0, W, H);
    SHOPS.forEach(([name, bg, fg], i) => {
      const x = i * w; if (!em) { g.fillStyle = bg; g.fillRect(x + 3, 0, w - 6, H); }
      const gr = g.createLinearGradient(0, 90, 0, 220); gr.addColorStop(0, em ? '#c99a55' : '#5b6f78'); gr.addColorStop(1, em ? '#4a3417' : '#27333a');
      g.fillStyle = gr; g.fillRect(x + 10, 88, 66, 128); g.fillRect(x + 84, 88, 34, 160);
      g.fillStyle = em ? '#1a1208' : 'rgba(0,0,0,.45)'; for (let k = 0; k < 5; k++) g.fillRect(x + 14 + k * 12, 170 - (k * 37 % 30), 8, 46 + (k * 37 % 30));
      if (!em) { g.fillStyle = '#d8d3c6'; g.fillRect(x + 100, 160, 3, 26); }
      g.fillStyle = em ? '#0b0b0b' : 'rgba(0,0,0,.3)'; g.fillRect(x + 6, 24, w - 12, 44);
      g.fillStyle = fg; g.font = '700 17px "Saira Condensed",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, x + w / 2, 47, w - 18);
    });
  };
  return { map: canvasTex(W, H, (g) => paint(g, false)), emissive: canvasTex(W, H, (g) => paint(g, true)) };
}
export const ADS = [['DRIFT', 'sparkling mineral', '#0f7c8a', '#f3fbff'], ['SALTMERE FERRIES', 'the slow way is the way', '#e2a22b', '#1b1b1b'], ['OSPREY RADIO 88.8', 'all night, every night', '#23233f', '#ff7f6b'], ['KEEP LOOKING UP', 'city roofing union', '#efe9dc', '#a83224']];
export const adTex = () => canvasTex(1024, 256, (g) => ADS.forEach(([a, b, bg, fg], i) => {
  const x = i * 256; g.fillStyle = bg; g.fillRect(x, 0, 256, 256); g.fillStyle = fg; g.globalAlpha = 0.18; g.beginPath(); g.arc(x + 200, 70, 90, 0, 7); g.fill(); g.globalAlpha = 1;
  g.textAlign = 'center'; g.font = '800 46px "Saira Condensed",sans-serif'; g.fillText(a, x + 128, 130, 236); g.font = '500 25px "Saira Condensed",sans-serif'; g.fillText(b, x + 128, 172, 230);
}));
export function roadTex() {
  const r = rng(5);
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#3b3d41'; g.fillRect(0, 0, 256, 256); noise(g, 256, 256, 5200, 0.16, r);
    g.strokeStyle = 'rgba(15,15,18,.5)'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { g.beginPath(); let x = r() * 256, y = 0; g.moveTo(x, y); while (y < 256) { x += r() * 24 - 12; y += 20; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = '#d9a93a'; g.fillRect(124, 0, 3, 256); g.fillRect(130, 0, 3, 256);
    g.fillStyle = '#c9c9c4'; g.fillRect(8, 0, 4, 256); g.fillRect(244, 0, 4, 256);
  }, { aniso: 8 });
}
export const asphaltTex = () => canvasTex(128, 128, (g) => { g.fillStyle = '#3b3d41'; g.fillRect(0, 0, 128, 128); noise(g, 128, 128, 1500, 0.16, rng(8)); });
export const crossTex = () => canvasTex(128, 32, (g) => { g.fillStyle = '#3b3d41'; g.fillRect(0, 0, 128, 32); g.fillStyle = '#d3d3cd'; for (let i = 0; i < 8; i++) g.fillRect(i * 16 + 3, 1, 9, 30); noise(g, 128, 32, 260, 0.2, rng(9)); });
export const paveTex = () => canvasTex(256, 256, (g) => {
  const r = rng(12); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const l = 138 + r() * 22; g.fillStyle = `rgb(${l},${l - 2},${l - 8})`; g.fillRect(x * 64, y * 64, 64, 64); }
  noise(g, 256, 256, 2600, 0.09, r); g.fillStyle = 'rgba(0,0,0,.3)'; for (let i = 0; i < 4; i++) { g.fillRect(i * 64, 0, 2, 256); g.fillRect(0, i * 64, 256, 2); }
}, { aniso: 8 });
export const grassTex = () => canvasTex(256, 256, (g) => { const r = rng(3); g.fillStyle = '#4d6b34'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 9000; i++) { g.fillStyle = `hsl(${78 + r() * 30},${30 + r() * 22}%,${18 + r() * 22}%)`; g.fillRect(r() * 256, r() * 256, 1, 2 + r() * 4); } });
export const roofTex = () => canvasTex(256, 256, (g) => { const r = rng(4); g.fillStyle = '#77736c'; g.fillRect(0, 0, 256, 256); noise(g, 256, 256, 6000, 0.17, r); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, 0, 256, 2); g.fillRect(0, 128, 256, 2); g.fillRect(100, 0, 2, 256); for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(20,20,22,.18)'; g.beginPath(); g.ellipse(r() * 256, r() * 256, 12 + r() * 26, 8 + r() * 16, r(), 0, 7); g.fill(); } });
/** Tiling water normals from summed sines. */
export function waterNormal() {
  const n = 128, w = []; const r = rng(21); for (let i = 0; i < 14; i++) w.push([Math.round(r() * 8 - 4), Math.round(r() * 8 - 4), r() * 6.28, 0.4 + r() * 0.6]);
  return canvasTex(n, n, (g) => {
    const d = g.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let nx = 0, ny = 0; for (const [a, b, p, m] of w) { const c = Math.cos((a * x + b * y) / n * 6.283 + p) * m; nx += a * c; ny += b * c; } const i = (y * n + x) * 4; d.data[i] = 128 + nx * 7; d.data[i + 1] = 128 + ny * 7; d.data[i + 2] = 255; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
  }, { srgb: false });
}
export const glowTex = () => canvasTex(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.35, 'rgba(255,255,255,.38)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }, { repeat: false });
