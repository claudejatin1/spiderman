// Keyboard, mouse and multi-touch input merged into one state object.
import { clamp } from './util.js';
import { G } from './game.js';

export const isTouch = () => /[?&]touch/.test(location.search) || (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0) || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export class Input {
  constructor(canvas) {
    this.c = canvas; this.k = {}; this.mx = this.my = 0; this.lx = this.ly = 0; this.run = false; this.web = false; this.edge = new Set(); this.locked = false; this.touch = isTouch(); this.joy = { x: 0, y: 0 }; this.lastLook = 0; this.tRun = false; this.active = false;
    const KEY = { Space: 'jump', KeyF: 'attack', KeyE: 'interact', KeyQ: 'dodge', KeyR: 'burst', KeyC: 'zip' };
    addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code) && this.active) e.preventDefault(); if (e.repeat) return; this.k[e.code] = true; if (e.code === 'Escape' || e.code === 'KeyP') G.ui?.escape(); if (KEY[e.code]) this.edge.add(KEY[e.code]); if (e.code === 'Space' || e.code === 'Enter') this.edge.add('skip'); });
    addEventListener('keyup', (e) => { this.k[e.code] = false; }); addEventListener('blur', () => { this.k = {}; this.web = false; });
    canvas.addEventListener('mousedown', (e) => { if (this.touch) return; this.edge.add('skip'); if (!this.active) return; if (!this.locked) { this.lock(); if (this.canLock !== false) return; } if (e.button === 0) { this.web = true; this.edge.add('web'); } if (e.button === 2) this.edge.add('zip'); });
    addEventListener('mouseup', (e) => { if (e.button === 0 && !this.touch) { if (this.web) this.edge.add('webup'); this.web = false; } });
    addEventListener('mousemove', (e) => { if (!this.active || this.touch || (!this.locked && this.canLock !== false)) return; this.look(clamp(e.movementX, -180, 180) * 0.0024, clamp(e.movementY, -180, 180) * 0.0024); });
    addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === canvas; if (this.locked) this.canLock = true; if (was && !this.locked && this.active) G.ui?.lostLock(); });
    document.addEventListener('pointerlockerror', () => { if (!this.canLock) this.canLock = false; });
    for (const t of ['touchmove', 'gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, (e) => { if (!e.target.closest?.('.scroll')) e.preventDefault(); }, { passive: false });
    this.bindTouch();
  }
  /** Switches between touch buttons and keyboard plus mouse. */
  setTouch(on) { this.reset(); this.unlock(); this.touch = on; this.tRun = false; document.querySelector('.tb.run').classList.remove('lit'); document.body.classList.toggle('touch', on); }
  lock() { if (this.touch || this.locked) return; try { const p = this.c.requestPointerLock?.(); p?.catch?.(() => { if (!this.canLock) this.canLock = false; }); if (!this.c.requestPointerLock) this.canLock = false; } catch { this.canLock = false; } }
  unlock() { if (this.locked) document.exitPointerLock(); }
  look(x, y) { const s = G.settings.sens * (this.touch ? 1.15 : 1); this.lx += x * s; this.ly += y * s * (G.settings.invert ? -1 : 1); this.lastLook = G.real || 0; }
  bindTouch() {
    const $ = (i) => document.getElementById(i), pad = $('joy'), nub = $('nub'), zone = $('joyzone'); let jid = null, jx = 0, jy = 0; const looks = new Map();
    const R = 58, setJoy = (x, y) => { const l = Math.hypot(x, y), k = l > R ? R / l : 1; nub.style.transform = `translate(${x * k}px,${y * k}px)`; const m = Math.min(1, l / R), dz = m < 0.14 ? 0 : (m - 0.14) / 0.86; this.joy.x = l ? x / l * dz : 0; this.joy.y = l ? -y / l * dz : 0; };
    zone.addEventListener('pointerdown', (e) => { if (jid !== null) return; jid = e.pointerId; zone.setPointerCapture?.(jid); const r = pad.getBoundingClientRect(); jx = r.left + r.width / 2; jy = r.top + r.height / 2; if (Math.hypot(e.clientX - jx, e.clientY - jy) > 95) { jx = e.clientX; jy = e.clientY; pad.style.transform = `translate(${jx - r.left - r.width / 2}px,${jy - r.top - r.height / 2}px)`; } pad.classList.add('on'); setJoy(e.clientX - jx, e.clientY - jy); });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === jid) setJoy(e.clientX - jx, e.clientY - jy); });
    const jend = (e) => { if (e.pointerId !== jid) return; jid = null; pad.classList.remove('on'); pad.style.transform = ''; setJoy(0, 0); }; zone.addEventListener('pointerup', jend); zone.addEventListener('pointercancel', jend);
    const drag = (el) => { el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && !this.touch) return; looks.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture?.(e.pointerId); this.edge.add('skip'); }); el.addEventListener('pointermove', (e) => { const l = looks.get(e.pointerId); if (!l) return; this.look((e.clientX - l[0]) * 0.0062, (e.clientY - l[1]) * 0.0052); l[0] = e.clientX; l[1] = e.clientY; }); const end = (e) => looks.delete(e.pointerId); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); };
    drag($('lookzone')); drag(this.c);
    for (const b of document.querySelectorAll('.tb')) { const a = b.dataset.a; // buttons also steer the camera while held, so one thumb can hold LINE and look
      drag(b); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('on'); if (navigator.vibrate && G.settings.haptics) navigator.vibrate(8); if (a === 'web') { this.web = true; this.edge.add('web'); } else if (a === 'run') { this.tRun = !this.tRun; b.classList.toggle('lit', this.tRun); } else this.edge.add(a); });
      const up = () => { b.classList.remove('on'); if (a === 'web' && this.web) { this.web = false; this.edge.add('webup'); } }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); }
  }
  poll() { const k = this.k; let x = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), y = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } if (this.joy.x || this.joy.y) { x = this.joy.x; y = this.joy.y; } this.mx = x; this.my = y; this.run = !!(k.ShiftLeft || k.ShiftRight || this.tRun); }
  hit(a) { return this.edge.has(a); }
  take(a) { return this.edge.delete(a); }
  endFrame() { this.edge.clear(); this.lx = this.ly = 0; }
  reset() { this.k = {}; this.web = false; this.edge.clear(); }
}
