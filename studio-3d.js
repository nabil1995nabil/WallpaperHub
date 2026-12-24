import * as THREE from 'three';
/* WallpaperHub Studio — procedural 3D wallpaper maker.
   The user builds a wallpaper from code: shape, colours, density,
   twist, glow, snow/stars, motion and growth, then exports a real
   1080x1920 (or 1440x2560) PNG or uses it as the theme background. */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
let seed = 20261224;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const rr = (a, b) => a + rnd() * (b - a);

const state = {
  shape: 'tree', bg: '#06231f', main: '#1d7a3a', accent: '#ffd34d', accent2: '#e63946',
  density: 70, size: 100, twist: 65, glow: 70, snow: 60, speed: 35, zoom: 100,
  motion: true, growth: 1, growing: false
};
const PRESETS = {
  tree:   { bg: '#06231f', main: '#1d7a3a', accent: '#ffd34d', accent2: '#e63946' },
  galaxy: { bg: '#070418', main: '#7c3aed', accent: '#38bdf8', accent2: '#f472b6' },
  planet: { bg: '#0a1026', main: '#5d35b6', accent: '#f2c14e', accent2: '#38bdf8' },
  crystal:{ bg: '#0b1220', main: '#22d3ee', accent: '#a78bfa', accent2: '#f472b6' },
  waves:  { bg: '#04121f', main: '#0ea5e9', accent: '#22d3ee', accent2: '#a78bfa' }
};

let renderer, scene, camera, group, snowPts, garland, foliage, star, waveMesh, ringMesh;
let raf = 0, lastT = 0, rotY = 0.4, rotX = 0.08, dragging = false, px = 0, py = 0, built = false;
const clock = { t: 0 };

function spriteTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
let sprite;
function bgTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 1024;
  const x = c.getContext('2d');
  const top = new THREE.Color(state.bg);
  const mid = top.clone().lerp(new THREE.Color(state.main), 0.28);
  const bot = top.clone().lerp(new THREE.Color('#ffffff'), 0.10);
  const g = x.createLinearGradient(0, 0, 0, 1024);
  g.addColorStop(0, '#' + top.clone().multiplyScalar(0.55).getHexString());
  g.addColorStop(0.45, '#' + mid.getHexString());
  g.addColorStop(0.78, '#' + top.getHexString());
  g.addColorStop(1, '#' + bot.getHexString());
  x.fillStyle = g; x.fillRect(0, 0, 512, 1024);
  const rg = x.createRadialGradient(256, 430, 40, 256, 430, 520);
  const glowC = new THREE.Color(state.accent);
  rg.addColorStop(0, `rgba(${Math.round(glowC.r*255)},${Math.round(glowC.g*255)},${Math.round(glowC.b*255)},${0.10 + state.glow / 500})`);
  rg.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = rg; x.fillRect(0, 0, 512, 1024);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
function points(positions, colors, size, additive = false, opacity = 1) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({ size, map: sprite, vertexColors: true, transparent: true, opacity, depthWrite: false, sizeAttenuation: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  const p = new THREE.Points(geo, mat); p.userData.total = positions.length / 3; return p;
}
function ground(color, y = -2.85, radius = 4.6) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); const g = x.createRadialGradient(128, 128, 10, 128, 128, 128);
  const col = new THREE.Color(color);
  g.addColorStop(0, `rgba(${Math.round(col.r*255)},${Math.round(col.g*255)},${Math.round(col.b*255)},.95)`);
  g.addColorStop(0.65, `rgba(${Math.round(col.r*255)},${Math.round(col.g*255)},${Math.round(col.b*255)},.55)`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 48),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = y; return m;
}
function starMesh(color) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.16 : 0.38, a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const X = Math.cos(a) * r, Y = Math.sin(a) * r;
    i ? shape.lineTo(X, Y) : shape.moveTo(X, Y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03 });
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.4 }));
}
const radiusAt = p => 2.05 * Math.pow(1 - p, 0.92) + 0.07;

function buildTree(g) {
  const n = Math.round(2500 + state.density * 95);
  const pos = [], col = [], main = new THREE.Color(state.main);
  const rows = [];
  for (let i = 0; i < n; i++) {
    const p = Math.pow(rnd(), 0.82), a = rnd() * Math.PI * 2;
    const r = radiusAt(p) * (0.55 + 0.45 * Math.sqrt(rnd()));
    rows.push({ p, x: r * Math.sin(a), y: -2.75 + 5.85 * p + rr(-0.06, 0.06), z: r * Math.cos(a) });
  }
  rows.sort((a, b) => a.p - b.p); // growth rises bottom -> top, like the video
  rows.forEach(o => {
    pos.push(o.x, o.y, o.z);
    const c = main.clone(); c.offsetHSL(rr(-0.02, 0.02), rr(-0.08, 0.12), rr(-0.09, 0.13) + o.p * 0.04);
    col.push(c.r, c.g, c.b);
  });
  foliage = points(pos, col, 0.085); g.add(foliage);
  // Garland spiral (the video's garlandPoint)
  const turns = 2 + state.twist / 10, gp = [], gc = [], acc = new THREE.Color(state.accent);
  const gn = Math.round(500 + state.density * 9);
  for (let i = 0; i < gn; i++) {
    const p = i / (gn - 1), r = radiusAt(p) + 0.13, a = 2 * Math.PI * turns * p;
    gp.push(r * Math.sin(a), -2.75 + 5.85 * p, r * Math.cos(a));
    const c = acc.clone(); c.offsetHSL(0, 0, rr(-0.08, 0.12)); gc.push(c.r, c.g, c.b);
  }
  garland = points(gp, gc, 0.11, true, 0.95); g.add(garland);
  // Ornaments
  const ornN = Math.round(40 + state.density * 0.9);
  const orn = new THREE.InstancedMesh(new THREE.SphereGeometry(0.105, 18, 14),
    new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.55 }), ornN);
  const m4 = new THREE.Matrix4(), palette = [state.accent2, state.accent, '#f8fafc', state.accent2, '#f8fafc'];
  const ornData = [];
  for (let i = 0; i < ornN; i++) {
    const p = Math.pow(rnd(), 0.9), r = radiusAt(p) + 0.10, a = rnd() * Math.PI * 2;
    ornData.push({ p, x: r * Math.sin(a), y: -2.75 + 5.85 * p, z: r * Math.cos(a), s: rr(0.75, 1.25) });
    orn.setColorAt(i, new THREE.Color(palette[i % palette.length]));
  }
  orn.userData.items = ornData; orn.name = 'ornaments'; g.add(orn);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.7, 12),
    new THREE.MeshStandardMaterial({ color: '#5b3a22', roughness: 0.9 }));
  trunk.position.y = -3.0; g.add(trunk);
  star = starMesh(state.accent); star.position.y = 3.35; g.add(star);
  g.add(ground('#e8f4f8'));
}
function buildGalaxy(g) {
  const n = Math.round(3000 + state.density * 110), pos = [], col = [];
  const arms = 3, twist = 1.2 + state.twist / 28;
  const cA = new THREE.Color(state.main), cB = new THREE.Color(state.accent), cC = new THREE.Color(state.accent2);
  const rows = [];
  for (let i = 0; i < n; i++) {
    const r = Math.pow(rnd(), 0.62) * 3.4, arm = Math.floor(rnd() * arms);
    const a = (arm / arms) * Math.PI * 2 + r * twist + rr(-0.24, 0.24) * (0.4 + r * 0.35);
    rows.push({ r, x: Math.cos(a) * r, y: rr(-1, 1) * 0.34 * Math.exp(-r * 0.55), z: Math.sin(a) * r });
  }
  rows.sort((a, b) => a.r - b.r);
  rows.forEach(o => {
    pos.push(o.x, o.y, o.z);
    const t = clamp(o.r / 3.4, 0, 1);
    const c = cB.clone().lerp(cA, clamp(t * 1.6, 0, 1)).lerp(cC, clamp((t - 0.55) * 1.4, 0, 0.75));
    c.offsetHSL(0, 0, rr(-0.05, 0.14)); col.push(c.r, c.g, c.b);
  });
  foliage = points(pos, col, 0.075, true, 0.95); foliage.rotation.x = 0.62; g.add(foliage);
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite, color: state.accent, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
  core.scale.setScalar(2.6); core.name = 'core'; g.add(core);
  star = starMesh(state.accent); star.scale.setScalar(0.7); star.position.set(0, 0, 0.2); g.add(star);
}
function buildPlanet(g) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d'); const cols = [state.main, state.accent2, state.main, state.accent, state.main, state.accent2];
  cols.forEach((col, i) => { x.fillStyle = col; x.fillRect(0, i * 256 / cols.length, 512, 256 / cols.length + 2); });
  x.globalAlpha = 0.16; x.fillStyle = '#fff';
  for (let i = 0; i < 46; i++) { x.beginPath(); x.ellipse(rnd() * 512, rnd() * 256, rr(18, 80), rr(3, 9), 0, 0, 7); x.fill(); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const planet = new THREE.Mesh(new THREE.SphereGeometry(1.65, 56, 40),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.08 }));
  planet.name = 'planet'; g.add(planet); foliage = planet;
  ringMesh = new THREE.Mesh(new THREE.RingGeometry(2.15, 3.25, 96),
    new THREE.MeshBasicMaterial({ color: state.accent, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
  ringMesh.rotation.x = -Math.PI / 2 + 0.42; ringMesh.rotation.y = 0.25; g.add(ringMesh);
  const ring2 = ringMesh.clone(); ring2.scale.setScalar(1.14);
  ring2.material = ringMesh.material.clone(); ring2.material.color = new THREE.Color(state.accent2); ring2.material.opacity = 0.30; g.add(ring2);
  for (let i = 0; i < 3; i++) {
    const moon = new THREE.Mesh(new THREE.SphereGeometry(0.16 + i * 0.07, 20, 16),
      new THREE.MeshStandardMaterial({ color: [state.accent, '#e2e8f0', state.accent2][i], roughness: 0.4 }));
    moon.position.set(-2.7 + i * 2.6, 1.9 - i * 0.85, -0.6 + i * 0.5); moon.name = 'moon' + i; g.add(moon);
  }
  const n = Math.round(500 + state.density * 22), pos = [], col = [], acc = new THREE.Color(state.accent);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, r = rr(2.2, 3.6), p = rnd();
    pos.push(Math.cos(a) * r, Math.sin(a) * r * 0.32 + rr(-0.1, 0.1), Math.sin(a) * r * 0.55);
    const cc = acc.clone(); cc.offsetHSL(0, 0, rr(-0.1, 0.2)); col.push(cc.r, cc.g, cc.b);
  }
  garland = points(pos, col, 0.07, true, 0.9); garland.rotation.x = 0.42; g.add(garland);
  star = starMesh(state.accent); star.scale.setScalar(0.8); star.position.set(2.45, 2.65, 0); g.add(star);
}
function buildCrystal(g) {
  const count = Math.round(7 + state.density / 9);
  const cols = [state.main, state.accent, state.accent2];
  for (let i = 0; i < count; i++) {
    const h = rr(0.9, 3.4) * (i === 0 ? 1.35 : 1);
    const geo = new THREE.ConeGeometry(rr(0.32, 0.62), h, 6);
    const mat = new THREE.MeshStandardMaterial({ color: cols[i % 3], roughness: 0.16, metalness: 0.25, flatShading: true, emissive: cols[i % 3], emissiveIntensity: 0.16, transparent: true, opacity: 0.94 });
    const m = new THREE.Mesh(geo, mat);
    const a = (i / count) * Math.PI * 2 + rr(-0.3, 0.3), r = i === 0 ? 0 : rr(0.7, 2.1);
    m.position.set(Math.cos(a) * r, -2.8 + h / 2, Math.sin(a) * r * 0.8);
    m.rotation.set(rr(-0.16, 0.16), rnd() * 3, rr(-0.20, 0.20));
    m.name = 'crystal'; m.userData.h = h; g.add(m);
  }
  const n = Math.round(600 + state.density * 26), pos = [], col = [], acc = new THREE.Color(state.accent);
  for (let i = 0; i < n; i++) {
    pos.push(rr(-3.2, 3.2), rr(-2.8, 2.8), rr(-1.6, 1.6));
    const c = acc.clone(); c.offsetHSL(rr(-0.06, 0.06), 0, rr(-0.05, 0.25)); col.push(c.r, c.g, c.b);
  }
  foliage = points(pos, col, 0.07, true, 0.9); g.add(foliage);
  star = starMesh(state.accent); star.position.y = 3.15; g.add(star);
  g.add(ground(state.main, -2.85, 4.2));
}
function buildWaves(g) {
  const segX = 72, segY = 108;
  const geo = new THREE.PlaneGeometry(7.4, 10.5, segX, segY);
  const posA = geo.attributes.position, colors = [];
  const cA = new THREE.Color(state.main), cB = new THREE.Color(state.accent), cC = new THREE.Color(state.accent2);
  for (let i = 0; i < posA.count; i++) {
    const t = clamp((posA.getY(i) + 5.25) / 10.5, 0, 1);
    const c = cA.clone().lerp(cB, clamp(t * 1.5, 0, 1)).lerp(cC, clamp((t - 0.6) * 1.6, 0, 0.8));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  waveMesh = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.075, map: sprite, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
  waveMesh.rotation.x = -0.52; waveMesh.position.y = -0.7; waveMesh.userData.total = posA.count;
  foliage = waveMesh; g.add(waveMesh);
  star = starMesh(state.accent); star.position.set(0, 3.1, -1); g.add(star);
}
function buildSnow() {
  if (snowPts) { scene.remove(snowPts); snowPts.geometry.dispose(); snowPts.material.dispose(); }
  const n = Math.round(state.snow * 14), pos = [], col = [];
  for (let i = 0; i < n; i++) { pos.push(rr(-4.4, 4.4), rr(-4.6, 4.8), rr(-2.4, 2.2)); col.push(1, 1, 1); }
  snowPts = points(pos, col, 0.055, false, 0.9); scene.add(snowPts);
}
function disposeGroup() {
  if (!group) return;
  group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map && m.map !== sprite) m.map.dispose(); m.dispose(); }); });
  scene.remove(group);
}
function rebuild() {
  if (!scene) return;
  seed = 20261224 + state.shape.length * 977;
  disposeGroup();
  group = new THREE.Group(); scene.add(group);
  garland = null; star = null; waveMesh = null; ringMesh = null;
  ({ tree: buildTree, galaxy: buildGalaxy, planet: buildPlanet, crystal: buildCrystal, waves: buildWaves })[state.shape](group);
  if (scene.background) scene.background.dispose();
  scene.background = bgTexture();
  buildSnow(); applyGrowth(); applyScale();
}
function applyScale() { if (group) group.scale.setScalar(state.size / 100); if (camera) { camera.position.z = 11.5 - (state.zoom - 100) * 0.045; } }
function applyGrowth() {
  const p = clamp(state.growth, 0.001, 1);
  [foliage, garland].forEach(o => { if (o && o.geometry && o.userData.total) o.geometry.setDrawRange(0, Math.floor(o.userData.total * p)); });
  if (group) group.children.forEach(o => {
    if (o.name === 'ornaments') {
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
      o.userData.items.forEach((it, i) => {
        const sc = it.s * clamp((p - it.p * 0.92) * 9, 0, 1);
        v.set(it.x, it.y, it.z); s.setScalar(Math.max(sc, 0.0001));
        m4.compose(v, q, s); o.setMatrixAt(i, m4);
      });
      o.instanceMatrix.needsUpdate = true;
    }
    if (o.name === 'crystal') { const sc = clamp(p * 1.15, 0.001, 1); o.scale.set(1, sc, 1); o.position.y = -2.8 + (o.userData.h / 2) * sc; }
    if (o.name === 'planet') o.scale.setScalar(clamp(p, 0.001, 1));
  });
  if (star) { const sc = clamp((p - 0.86) * 7, 0, 1); star.visible = sc > 0.01; if (state.shape !== 'galaxy' && state.shape !== 'planet') star.scale.setScalar(Math.max(sc, 0.001)); }
}
function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016); lastT = now;
  const pane = document.querySelector('[data-pane="maker3d"]');
  if (!pane || pane.hidden || !renderer) return;
  if (state.motion) clock.t += dt;
  if (state.growing) {
    state.growth = clamp(state.growth + dt / 3.6, 0, 1); applyGrowth();
    const gr = $('#m3Growth'); if (gr) gr.value = Math.round(state.growth * 100);
    if (state.growth >= 1) state.growing = false;
  }
  if (!dragging && state.motion) rotY += dt * (state.speed / 100) * 0.85;
  if (group) {
    group.rotation.y = rotY; group.rotation.x = rotX;
    group.position.y = state.motion ? Math.sin(clock.t * 0.9) * 0.07 : 0;
  }
  if (snowPts && state.motion) {
    const a = snowPts.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) { let y = a.getY(i) - dt * (0.35 + (i % 7) * 0.05); if (y < -4.8) y = 4.8; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(clock.t * 1.4 + i) * dt * 0.08); }
    a.needsUpdate = true;
  }
  if (garland && garland.material) garland.material.size = 0.10 + Math.sin(clock.t * 3.2) * 0.018 * (state.glow / 70);
  if (waveMesh && state.motion) {
    const a = waveMesh.geometry.attributes.position, amp = 0.35 + state.twist / 90;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i), y = a.getY(i);
      a.setZ(i, Math.sin(x * 1.25 + clock.t * 1.7) * amp + Math.cos(y * 0.85 + clock.t * 1.15) * amp * 0.8);
    }
    a.needsUpdate = true;
  }
  renderer.render(scene, camera);
}
function init() {
  if (built) return; built = true;
  const canvas = $('#m3Canvas'); if (!canvas) return;
  sprite = spriteTexture();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(360, 640, false);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(46, 9 / 16, 0.1, 60); camera.position.set(0, 0.25, 11.5);
  scene.add(new THREE.AmbientLight(0xffffff, 0.85));
  const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(4, 6, 7); scene.add(key);
  const rim = new THREE.PointLight(new THREE.Color(state.accent), 26, 30); rim.position.set(-5, 3, 4); rim.name = 'rim'; scene.add(rim);
  rebuild();
  canvas.addEventListener('pointerdown', e => { dragging = true; px = e.clientX; py = e.clientY; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!dragging) return; rotY += (e.clientX - px) * 0.012; rotX = clamp(rotX + (e.clientY - py) * 0.006, -0.55, 0.65); px = e.clientX; py = e.clientY; });
  ['pointerup', 'pointercancel'].forEach(ev => canvas.addEventListener(ev, () => dragging = false));
  raf = requestAnimationFrame(frame);
}
function toast(msg) { const t = $('#studioToast'); if (t) { t.textContent = msg; t.classList.add('is-on'); setTimeout(() => t.classList.remove('is-on'), 2600); } }
function renderBlob(w, h) {
  return new Promise(res => {
    const prevPR = renderer.getPixelRatio();
    renderer.setPixelRatio(1); renderer.setSize(w, h, false);
    renderer.render(scene, camera);
    renderer.domElement.toBlob(b => {
      renderer.setPixelRatio(prevPR); renderer.setSize(360, 640, false);
      res(b);
    }, 'image/png');
  });
}
async function exportPNG() {
  init();
  const sel = $('#m3ExportSize'); const w = sel ? Number(sel.value) : 1080, h = Math.round(w * 16 / 9);
  const blob = await renderBlob(w, h); if (!blob) return toast('تعذر التصدير، جرّب مرة أخرى');
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `wallpaperhub-3d-${state.shape}-${w}x${h}.png`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(`تم تنزيل خلفيتك ${w}×${h}`);
}
async function useAsBackground() {
  init();
  const blob = await renderBlob(1080, 1920); if (!blob) return toast('تعذر إنشاء الخلفية');
  const file = new File([blob], `wallpaperhub-3d-${state.shape}.png`, { type: 'image/png' });
  const input = $('#backgroundImageInput');
  try {
    const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    toast('أصبحت خلفيتك البرمجية خلفية الثيم — عدّل الساعة والأيقونات فوقها');
  } catch (_e) { toast('تعذر تطبيقها على الثيم، نزّلها كصورة بدل ذلك'); }
}
function syncControls() {
  const set = (id, v) => { const n = $('#' + id); if (n) n.value = v; };
  set('m3Bg', state.bg); set('m3Main', state.main); set('m3Accent', state.accent); set('m3Accent2', state.accent2);
  $$('#m3Shapes button').forEach(b => { const on = b.dataset.shape === state.shape; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
}
let rebuildTimer = 0;
const queueRebuild = () => { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuild, 140); };
function bind() {
  $$('#m3Shapes button').forEach(b => b.addEventListener('click', () => {
    state.shape = b.dataset.shape;
    Object.assign(state, PRESETS[state.shape]); state.growth = 0; state.growing = true;
    syncControls(); init(); rebuild();
  }));
  [['m3Bg', 'bg'], ['m3Main', 'main'], ['m3Accent', 'accent'], ['m3Accent2', 'accent2']].forEach(([id, key]) => {
    const n = $('#' + id); if (n) n.addEventListener('input', () => { state[key] = n.value; init(); queueRebuild(); });
  });
  [['m3Density', 'density', true], ['m3Twist', 'twist', true], ['m3Snow', 'snow', true],
   ['m3Size', 'size', false], ['m3Zoom', 'zoom', false], ['m3Speed', 'speed', false], ['m3Glow', 'glow', true]
  ].forEach(([id, key, rebuilds]) => {
    const n = $('#' + id); if (!n) return;
    n.addEventListener('input', () => {
      state[key] = Number(n.value);
      const out = $('#' + id + 'Value'); if (out) out.textContent = n.value + '%';
      init(); if (rebuilds) queueRebuild(); else applyScale();
    });
  });
  const gr = $('#m3Growth');
  if (gr) gr.addEventListener('input', () => { state.growing = false; state.growth = Number(gr.value) / 100; init(); applyGrowth(); });
  const replay = $('#m3Replay'); if (replay) replay.addEventListener('click', () => { init(); state.growth = 0; state.growing = true; applyGrowth(); });
  const motion = $('#m3Motion');
  if (motion) motion.addEventListener('click', () => { state.motion = !state.motion; motion.textContent = state.motion ? 'إيقاف الحركة' : 'تشغيل الحركة'; motion.setAttribute('aria-pressed', String(state.motion)); });
  const random = $('#m3Random');
  if (random) random.addEventListener('click', () => {
    const hue = Math.random();
    const hex = (h, s, l) => '#' + new THREE.Color().setHSL((h + 1) % 1, s, l).getHexString();
    state.bg = hex(hue, 0.65, 0.07); state.main = hex(hue + rr(-0.05, 0.12), 0.72, 0.42);
    state.accent = hex(hue + 0.42, 0.95, 0.62); state.accent2 = hex(hue + 0.78, 0.85, 0.58);
    syncControls(); init(); rebuild(); toast('مزيج ألوان جديد — اضغط مرة أخرى لمزيج آخر');
  });
  const exp = $('#m3Export'); if (exp) exp.addEventListener('click', exportPNG);
  const use = $('#m3UseBg'); if (use) use.addEventListener('click', useAsBackground);
  const rail = document.querySelector('#toolRail button[data-tab="maker3d"]');
  if (rail) rail.addEventListener('click', () => setTimeout(init, 30));
  const starter = $('#startMaker3d');
  if (starter) starter.addEventListener('click', () => { if (window.WHStudio) window.WHStudio.openEditor('maker3d'); setTimeout(init, 60); });
}
bind(); syncControls();
