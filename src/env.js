// Sky, sun and moon, day/night cycle, weather and shadows.
import * as THREE from 'three';
import { V, clamp, damp, lerp, smooth, rand } from './util.js';
import { G } from './game.js';

const C = (h) => new THREE.Color(h);
const K = [ // hour, zenith, horizon, sun, sunI, hemiI, exposure
  [0, '#050a18', '#131d33', '#7f9fe0', 0.55, 0.55], [4.8, '#0a1226', '#2a2c46', '#7f9fe0', 0.45, 0.55], [6.3, '#35578c', '#f0a276', '#ffb27a', 1.7, 0.95], [8.5, '#3d7fc4', '#bcd6e6', '#ffe9c8', 3.1, 1.25],
  [13, '#2f74c0', '#b4d3e8', '#fff5e2', 3.5, 1.35], [17, '#3a6fae', '#e4c9a0', '#ffd49a', 3.0, 1.2], [18.9, '#2f3f74', '#f08152', '#ff9054', 1.9, 0.9], [20.2, '#101a38', '#4a3a5c', '#8fa4dc', 0.5, 0.6], [24, '#050a18', '#131d33', '#7f9fe0', 0.55, 0.55],
].map((k) => [k[0], C(k[1]), C(k[2]), C(k[3]), k[4], k[5]]);
const W = { clear: { cloud: 0.32, fog: 1, rain: 0, dim: 1 }, overcast: { cloud: 0.85, fog: 1.5, rain: 0, dim: 0.5 }, rain: { cloud: 0.95, fog: 2.1, rain: 0.65, dim: 0.36 }, storm: { cloud: 1, fog: 2.6, rain: 1, dim: 0.25 }, fog: { cloud: 0.6, fog: 5, rain: 0, dim: 0.5 } };

export class Env {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer; this.hour = 9.2; this.speed = 24 / 840; this.weather = 'clear'; this.next = 150; this.cur = { ...W.clear }; this.wet = 0; this.night = 0; this.flash = 0; this.boltT = 5;
    this.zen = C(0); this.hor = C(0); this.sunC = C(0); scene.fog = new THREE.FogExp2(0xffffff, 0.0016);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.35; scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x6b6458, 1); scene.add(this.hemi); this.dir = V(0, 1, 0);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { zen: { value: this.zen }, hor: { value: this.hor }, sun: { value: V() }, moon: { value: V() }, sunC: { value: this.sunC }, night: { value: 0 }, cloud: { value: 0.3 }, t: { value: 0 }, flash: { value: 0 }, lite: { value: 0 } },
      vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: `varying vec3 d;uniform vec3 zen,hor,sun,moon,sunC;uniform float night,cloud,t,flash,lite;
      float h(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;if(lite>.5&&i>1)break;}return s;}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(hor,zen,pow(smoothstep(0.,.75,y),.55));
      float s=max(dot(v,sun),0.);c+=sunC*(pow(s,900.)*6.+pow(s,24.)*.28+pow(s,5.)*.12)*(1.-night)*(1.-cloud*.8);
      float m=max(dot(v,moon),0.);c+=vec3(.75,.82,1.)*(smoothstep(.9993,.9996,m)*1.1+pow(m,160.)*.12)*night;
      if(night>.05&&v.y>0.){vec2 q=v.xz/(v.y+.25)*90.;vec2 id=floor(q);float r=h(id);float st=step(.985,r)*smoothstep(.32,.0,length(fract(q)-.5));c+=st*night*(.5+.5*sin(t*2.+r*600.))*(1.-cloud)*smoothstep(0.,.25,v.y);}
      if(v.y>.015){vec2 q=v.xz/(v.y+.12)*1.5+t*.006;float f=fbm(q);float k=smoothstep(1.-cloud*.95,1.25-cloud*.6,f+.34);vec3 cc=mix(hor*1.12+.05,mix(hor,zen,.45)*.75,smoothstep(.4,.95,f)*cloud);cc+=sunC*pow(s,6.)*.35*(1.-night);c=mix(c,cc,k*.88*smoothstep(.015,.16,v.y));}
      c+=flash*vec3(.5,.55,.7);gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); this.sky.frustumCulled = false; this.sky.renderOrder = -10; scene.add(this.sky);
    // rain streaks wrap around the camera
    const n = 1500, p = new Float32Array(n * 6), e = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = rand(0, 60), y = rand(0, 40), z = rand(0, 60); p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 1)); this.rainN = n;
    this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, cam: { value: V() }, a: { value: 0 } }, vertexShader: 'attribute float e;uniform float t;uniform vec3 cam;varying float f;void main(){vec3 b=vec3(60.,40.,60.);vec3 p=position;p.y-=t*46.;p.x+=t*4.;p=mod(p-cam,b)-b*.5;p+=cam;p.y+=e*1.1;p.x-=e*.09;f=1.-smoothstep(14.,30.,length(p-cam));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}', fragmentShader: 'uniform float a;varying float f;void main(){gl_FragColor=vec4(.72,.8,.9,a*f*.34);}' })); this.rain.frustumCulled = false; this.rain.visible = false; scene.add(this.rain);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envT = 0;
  }
  setQuality(q) { const s = this.sun.shadow, on = q !== 'low'; this.q = q; this.sun.castShadow = on; const r = q === 'high' ? 95 : 62, m = q === 'high' ? 2048 : 1024; if (s.mapSize.x !== m) { s.map?.dispose(); s.map = null; s.mapSize.set(m, m); } Object.assign(s.camera, { left: -r, right: r, top: r, bottom: -r, near: 10, far: 520 }); s.camera.updateProjectionMatrix(); this.texel = r * 2 / m; this.sky.material.uniforms.lite.value = q === 'low' ? 1 : 0; this.rain.geometry.setDrawRange(0, { low: 700, medium: 1700, high: 3000 }[q]); this.envT = 0; if (!on) this.scene.environment = null; }
  set(w) { if (W[w]) { this.weather = w; this.next = rand(120, 240); } }
  bakeEnv() { // refreshes reflections as the sky changes
    if (this.q === 'low') return; const s = new THREE.Scene(); s.add(this.sky); const f = this.sky.material.uniforms.flash.value; this.sky.material.uniforms.flash.value = 0; const rt = this.pmrem.fromScene(s, 0.02, 1, 2000); this.sky.material.uniforms.flash.value = f; this.scene.add(this.sky); this.scene.environment = rt.texture; this.envRT?.dispose(); this.envRT = rt;
  }
  update(dt, focus, cam) {
    if (!this.freeze) this.hour = (this.hour + dt * this.speed) % 24; const h = this.hour; let i = 0; while (K[i + 1][0] < h) i++; const a = K[i], b = K[i + 1], f = (h - a[0]) / (b[0] - a[0]);
    if ((this.next -= dt) < 0) this.set(['clear', 'clear', 'clear', 'overcast', 'rain', 'storm', 'fog'][Math.floor(Math.random() * 7)]);
    const w = W[this.weather]; for (const k in this.cur) this.cur[k] = damp(this.cur[k], w[k], 0.25, dt); const c = this.cur; this.wet = damp(this.wet, c.rain > 0.2 ? 1 : 0, c.rain > 0.2 ? 0.15 : 0.04, dt);
    this.zen.copy(a[1]).lerp(b[1], f); this.hor.copy(a[2]).lerp(b[2], f); this.sunC.copy(a[3]).lerp(b[3], f); const day = smooth(4.8, 7, h) * (1 - smooth(18.6, 20.4, h)); this.night = 1 - day; const grey = (c.cloud - 0.3) * 0.75; const l = this.hor.r * 0.3 + this.hor.g * 0.5 + this.hor.b * 0.2; this.zen.lerp(_g.setRGB(l * 0.55, l * 0.6, l * 0.68), clamp(grey)); this.hor.lerp(_g.setRGB(l * 0.8, l * 0.84, l * 0.9), clamp(grey));
    const ang = (h - 6) / 12.8 * Math.PI, sunV = _s.set(Math.cos(ang) * 0.85, Math.sin(ang), 0.42).normalize(), na = ((h + 24 - 19.2) % 24) / 11 * Math.PI, moon = _m.set(Math.cos(na) * 0.7, Math.sin(na) * 0.8 + 0.25, -0.5).normalize(); const u = this.sky.material.uniforms; u.sun.value.copy(sunV); u.moon.value.copy(moon); u.night.value = this.night; u.cloud.value = c.cloud; u.t.value = G.time;
    this.dir.copy(day > 0.12 ? sunV : moon); this.dir.y = Math.max(this.dir.y, 0.22); this.dir.normalize(); const dipping = day > 0.12 ? 1 : 0.9;
    if (this.weather === 'storm' && (this.boltT -= dt) < 0) { this.boltT = rand(4, 13); this.flash = 1; G.audio?.thunder(rand(0.3, 2)); } this.flash = Math.max(0, this.flash - dt * 3.5); const fl = this.flash * (0.6 + 0.4 * Math.sin(G.time * 60)); u.flash.value = fl;
    this.sun.color.copy(this.sunC); this.sun.intensity = lerp(a[4], b[4], f) * c.dim * dipping; this.hemi.color.copy(this.hor).lerp(_g.set(0xffffff), 0.35); this.hemi.groundColor.set(0x6b6458).multiplyScalar(0.35 + day * 0.65); this.hemi.intensity = lerp(a[5], b[5], f) * lerp(1, 0.85, grey) * (this.q === 'low' ? 1.35 : 0.8) + fl * 1.5; this.scene.environmentIntensity = 0.55 + day * 0.2;
    this.scene.fog.color.copy(this.hor); this.scene.fog.density = 0.00135 * c.fog;
    // snap the shadow frustum to texels so shadows stay stable
    const t = this.sun.target.position, s = (this.texel || 0.1) * 4; t.set(Math.round(focus.x / s) * s, Math.round(focus.y / s) * s, Math.round(focus.z / s) * s); this.sun.position.copy(t).addScaledVector(this.dir, 260); this.sky.position.copy(cam);
    this.rain.visible = c.rain > 0.05; if (this.rain.visible) { const r = this.rain.material.uniforms; r.a.value = c.rain; r.t.value = G.time % 1000; r.cam.value.copy(cam); }
    if ((this.envT -= dt) < 0) { this.envT = 9; this.bakeEnv(); }
  }
}
const _g = new THREE.Color(), _s = V(), _m = V();
