// Boot, main loop, quality management and mode switching.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { G } from './game.js';
import { V, clamp, damp } from './util.js';
import { City } from './city.js';
import { Env } from './env.js';
import { FX } from './fx.js';
import { Input } from './input.js';
import { Player } from './player.js';
import { Cam } from './camera.js';
import { Traffic, Peds } from './traffic.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';
import { Save, loadSettings } from './save.js';
import { installGameplay } from './gameplay.js';

const canvas = document.getElementById('c');

function boot() {
  G.input = new Input(canvas); G.settings = loadSettings(G.input.touch); G.save = new Save(); G.audio = new Audio(); G.real = 0;
  let r; try { r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { document.querySelector('#load p').textContent = 'This browser could not start WebGL. Try updating it or turning on hardware acceleration.'; document.querySelector('#load .mark').remove(); return; }
  G.renderer = r; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.92; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
  const s = G.scene = new THREE.Scene(); G.camera = new THREE.PerspectiveCamera(62, 1, 0.12, 1700);
  G.city = new City(); G.world = G.city.world; s.add(G.city.group); G.env = new Env(s, r); G.env.hour = G.save.hour || 9.2; G.fx = new FX(s, G.city.glow); G.player = new Player(s); G.player.maxHp = 100 + G.save.level * 5; G.player.hp = G.player.maxHp; G.cam = new Cam(G.camera); G.traffic = new Traffic(s); G.peds = new Peds(s); G.ui = new UI();
  installGameplay(); G.applySettings(); addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 200)); resize(); if (G.settings.device) G.input.setTouch(G.settings.device === 'mobile'); G.toMenu(); G.ui.device();
  G.env.update(0.01, V(), V()); r.compile(s, G.camera); requestAnimationFrame((t) => { last = t; loop(t); const l = document.getElementById('load'); l.style.opacity = 0; setTimeout(() => l.remove(), 550); });
}
let composer = null, scale = 1, last = 0, acc = 0, frames = 0, bad = 0, good = 0;
const cap = () => ({ low: 1, medium: G.input.touch ? 1.4 : 1.35, high: 2 })[G.settings.gfx];
function resize() { const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, cap()) * scale; G.renderer.setPixelRatio(pr); G.renderer.setSize(w, h, false); if (composer) { composer.setPixelRatio(pr); composer.setSize(w, h); } G.camera.aspect = w / h; G.camera.updateProjectionMatrix(); G.viewH = h * pr * 0.9; }
G.applySettings = (light) => {
  G.audio.volumes(); if (light || G.settings.gfx === G.gfxNow) return; const q = G.gfxNow = G.settings.gfx; scale = 1; G.city.setQuality(q); G.env.setQuality(q); G.renderer.shadowMap.enabled = q !== 'low'; G.renderer.shadowMap.needsUpdate = true; G.fx.budget = { low: 0.45, medium: 0.8, high: 1 }[q]; G.traffic.setCount({ low: 26, medium: 44, high: 64 }[q]); G.peds.setCount({ low: 36, medium: 70, high: 110 }[q]);
  composer?.dispose?.(); composer = null; if (q === 'high') { composer = new EffectComposer(G.renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })); composer.addPass(new RenderPass(G.scene, G.camera)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 0.92)); composer.addPass(new OutputPass()); }
  G.scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); resize();
};
function adapt(ms) { // adaptive resolution: react to sustained frame times, never to single spikes
  if (!G.settings.adaptive || G.paused) return; if (ms > 21) { bad++; good = 0; } else if (ms < 17.5) { good++; bad = Math.max(0, bad - 1); } if (bad > 40 && scale > 0.55) { scale = Math.max(0.55, scale - 0.1); bad = 0; resize(); } if (good > 420 && scale < 1) { scale = Math.min(1, scale + 0.08); good = 0; resize(); }
}
/** Advances the simulation by dt seconds. Exposed for automated tests. */
G.tick = (raw) => {
  G.real += raw; const I = G.input; I.poll(); let dt = Math.min(raw, 0.05); if (G.hitstop > 0) { G.hitstop -= dt; dt *= 0.08; } if (G.slowT > 0) { G.slowT -= raw; dt *= G.slowmo; } if (G.paused) { I.endFrame(); return; }
  G.dt = dt; G.time += dt; if (G.mode !== 'menu') { G.player.update(dt, I); } else { menuCam(raw); G.player.animate(dt, I); } G.logic?.(dt); G.traffic.update(dt); G.peds.update(dt); G.fx.update(dt, G.viewH); if (G.mode !== 'menu' || G.cutscene) G.cam.update(Math.min(raw, 0.05), I);
  G.env.update(dt, G.player.pos, G.camera.position); G.city.update(dt, G.camera.position, G.env.night, G.env.wet, G.time); if (G.mode !== 'menu') { G.ui.update(raw); G.save.tick(raw); } I.endFrame();
};
let mt = 0;
function menuCam(dt) { mt += dt; const c = G.camera, a = 0.9 + Math.sin(mt * 0.06) * 0.5, P = G.player; const f = V(P.pos.x, P.pos.y + 0.8, P.pos.z); c.fov = 46; c.position.set(f.x + Math.sin(a) * 4.6, f.y + 0.1 + Math.sin(mt * 0.11) * 0.35, f.z + Math.cos(a) * 4.6); c.lookAt(f.x - Math.cos(a) * 1.5 , f.y + 0.1, f.z + Math.sin(a) * 1.5); c.updateProjectionMatrix(); }
G.render = () => { G.renderer.info.reset(); if (composer) composer.render(); else G.renderer.render(G.scene, G.camera); };
function loop(t) { requestAnimationFrame(loop); if (G.manual) return; const ms = t - last; last = t; acc += ms; frames++; if (acc > 500) { G.fps = frames * 1000 / acc; acc = frames = 0; } adapt(ms); G.tick(Math.min(ms / 1000, 0.1)); G.audio.update(ms / 1000); G.render(); }

G.toMenu = () => { G.reset?.(); G.save.flush(); G.mode = 'menu'; G.paused = false; G.cutscene = false; G.audio.mood = 'menu'; const c = G.city.roofs.filter((r) => r.kind === 'M' && r.y > 34 && r.y < 62 && r.w > 14).sort((a, b) => a.z - b.z)[2] || G.city.roofs[0]; const P = G.player; P.revive(); P.teleport(V(c.x + c.w / 2 - 0.8, c.y + 0.02, c.z + c.d / 2 - 0.8), 0.75); P.state = 'ground'; G.ui.cine(false); G.ui.fade(false); G.ui.main(); };
G.startFree = () => { G.reset?.(); G.ui.close(); G.mode = 'free'; G.paused = false; const P = G.player; P.revive(); const p = G.save.pos; P.teleport(p ? V(p[0], p[1] + 0.3, p[2]) : V(2, 0.3, 4), Math.PI); G.cam.yaw = Math.PI; G.cam.pitch = 0.05; G.cam.snap(); G.ui.show(true); G.audio.mood = 'roam'; G.enterFree?.(); if (!G.save.stats.toldSwing) { G.save.stats.toldSwing = 1; G.ui.hint(G.input.touch ? 'Hold LINE to swing. Let go as you rise.' : 'Hold left click to swing. Let go as you rise.', 6); } };
window.HALYARD = G;
setTimeout(boot, 30);
