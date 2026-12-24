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
  shape: null, bg: '#000000', main: '#1d7a3a', accent: '#ffd34d', accent2: '#e63946',
  density: 70, size: 100, twist: 65, glow: 70, snow: 60, speed: 35, zoom: 100,
  motion: true, growth: 1, growing: false
};
const PRESETS = {
  tree:   { bg: '#06231f', main: '#1d7a3a', accent: '#ffd34d', accent2: '#e63946' },
  galaxy: { bg: '#070418', main: '#7c3aed', accent: '#38bdf8', accent2: '#f472b6' },
  planet: { bg: '#0a1026', main: '#5d35b6', accent: '#f2c14e', accent2: '#38bdf8' },
  crystal:{ bg: '#0b1220', main: '#22d3ee', accent: '#a78bfa', accent2: '#f472b6' },
  waves:  { bg: '#04121f', main: '#0ea5e9', accent: '#22d3ee', accent2: '#a78bfa' },
  aurora: { bg: '#03140f', main: '#10b981', accent: '#6ee7b7', accent2: '#818cf8' },
  mountains:{ bg: '#101a33', main: '#334155', accent: '#fbbf24', accent2: '#e2e8f0' },
  ocean:  { bg: '#082f49', main: '#0284c7', accent: '#fbbf24', accent2: '#fb7185' },
  city:   { bg: '#0b0620', main: '#312e81', accent: '#22d3ee', accent2: '#f472b6' },
  heart:  { bg: '#1f0714', main: '#e11d48', accent: '#fb7185', accent2: '#fbbf24' },
  flower: { bg: '#160a24', main: '#c026d3', accent: '#f9a8d4', accent2: '#fde68a' },
  mandala:{ bg: '#170b2e', main: '#7c3aed', accent: '#f59e0b', accent2: '#ec4899' },
  tunnel: { bg: '#050510', main: '#4338ca', accent: '#22d3ee', accent2: '#e879f9' },
  helix:  { bg: '#04141f', main: '#0891b2', accent: '#34d399', accent2: '#f472b6' },
  nebula: { bg: '#0a0618', main: '#6d28d9', accent: '#38bdf8', accent2: '#fb7185' },
  dunes:  { bg: '#2a1408', main: '#d97706', accent: '#fde68a', accent2: '#ea580c' },
  forest: { bg: '#071a12', main: '#166534', accent: '#fef3c7', accent2: '#4ade80' },
  islamic:{ bg: '#06231f', main: '#0f766e', accent: '#d4af37', accent2: '#f5e6b8' },
  bubbles:{ bg: '#082f3a', main: '#22d3ee', accent: '#a5f3fc', accent2: '#f0abfc' },
  lightning:{ bg: '#0a0f24', main: '#475569', accent: '#fde047', accent2: '#93c5fd' },
  torus:  { bg: '#12071f', main: '#9333ea', accent: '#f0abfc', accent2: '#38bdf8' },
  volcano:{ bg: '#1c0a06', main: '#57534e', accent: '#f97316', accent2: '#fbbf24' },
  butterfly:{ bg: '#10102e', main: '#7c3aed', accent: '#f472b6', accent2: '#38bdf8' }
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

/* ---- extra wallpaper types: every kind the user can build ---- */
const C = h => new THREE.Color(h);
function scatter(rows, size, additive = true, opacity = 0.95) {
  const pos = [], col = [];
  const cA = C(state.main), cB = C(state.accent), cC = C(state.accent2);
  rows.forEach(r => { pos.push(r[0], r[1], r[2]); const t = clamp(r[3] ?? 0.5, 0, 1);
    const c = cA.clone().lerp(cB, clamp(t * 1.5, 0, 1)).lerp(cC, clamp((t - 0.62) * 1.7, 0, 0.8));
    c.offsetHSL(0, 0, rr(-0.04, 0.10)); col.push(c.r, c.g, c.b); });
  return points(pos, col, size, additive, opacity);
}
function glowDisc(color, scale, x, y, z = -1.2, opacity = 0.95) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(scale); s.position.set(x, y, z); s.userData.grow = true; return s;
}
function solid(geo, color, x = 0, y = 0, z = 0, opts = {}) {
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.12, flatShading: !!opts.flat, emissive: opts.emissive || '#000000', emissiveIntensity: opts.ei || 0, transparent: !!opts.alpha, opacity: opts.alpha ?? 1 }));
  m.position.set(x, y, z); if (opts.rx) m.rotation.x = opts.rx; if (opts.ry) m.rotation.y = opts.ry; if (opts.rz) m.rotation.z = opts.rz;
  m.userData.grow = true; return m;
}
const N = k => Math.round(900 + state.density * k);
function buildAurora(g) {
  const rows = [], bands = 4;
  for (let i = 0; i < N(55); i++) { const b = i % bands, x = rr(-3.8, 3.8);
    const y = 2.9 - b * 0.75 + Math.sin(x * 1.1 + b * 1.7 + state.twist / 18) * 0.55 + rr(-0.5, 0.15);
    rows.push([x, y, -1 + b * 0.35, b / bands]); }
  foliage = scatter(rows, 0.085); g.add(foliage);
  for (let i = 0; i < 7; i++) g.add(solid(new THREE.ConeGeometry(rr(1.1, 1.9), rr(1.6, 2.9), 5), C(state.bg).lerp(C('#000'), 0.25).getHex(), -3.4 + i * 1.15, -3.1, rr(-0.6, 0.4), { flat: true }));
  g.add(glowDisc(state.accent, 1.6, 2.3, 3.4)); star = starMesh(state.accent); star.position.set(-2.5, 3.5, 0); g.add(star);
}
function ridge(g, yBase, h, color, z) {
  const shape = new THREE.Shape(); shape.moveTo(-4.4, -4.6);
  for (let x = -4.4; x <= 4.4; x += 0.55) shape.lineTo(x, yBase + Math.abs(Math.sin(x * 1.7 + z * 3)) * h + rr(0, 0.35));
  shape.lineTo(4.4, -4.6); shape.closePath();
  const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color }));
  m.position.z = z; m.userData.grow = true; g.add(m);
}
function buildMountains(g) {
  g.add(glowDisc(state.accent, 2.5, 1.7, 2.7));
  const moon = solid(new THREE.CircleGeometry(0.62, 40), state.accent, 1.7, 2.7, -0.9, { emissive: state.accent, ei: 0.7 }); g.add(moon);
  ridge(g, -0.4, 2.1, C(state.main).lerp(C(state.bg), 0.45).getHex(), -1.4);
  ridge(g, -1.7, 1.9, C(state.main).lerp(C('#000'), 0.25).getHex(), -0.5);
  ridge(g, -3.0, 1.6, C(state.main).lerp(C('#000'), 0.55).getHex(), 0.4);
  const rows = []; for (let i = 0; i < N(16); i++) { const x = rr(-3.8, 3.8); rows.push([x, -1.6 + Math.abs(Math.sin(x * 1.7 - 1.5)) * 1.9 + rr(-0.15, 0.2), -0.3, 1]); }
  foliage = scatter(rows, 0.07); g.add(foliage);
  star = starMesh(state.accent2); star.position.set(-2.6, 3.4, 0); g.add(star);
}
function buildOcean(g) {
  g.add(glowDisc(state.accent, 3.2, 0, 1.5));
  g.add(solid(new THREE.CircleGeometry(0.95, 48), state.accent, 0, 1.5, -1.1, { emissive: state.accent, ei: 0.8 }));
  const rows = [];
  for (let i = 0; i < N(60); i++) { const x = rr(-3.9, 3.9), y = rr(-4.4, 0.4);
    rows.push([x, y, Math.sin(x * 2 + y * 3 + state.twist / 15) * 0.22, clamp((y + 4.4) / 4.8, 0, 1)]); }
  for (let i = 0; i < N(14); i++) rows.push([rr(-0.55, 0.55), rr(-4.2, 0.3), 0.35, 1]); // sun reflection
  foliage = scatter(rows, 0.08); g.add(foliage);
  star = starMesh(state.accent2); star.position.set(2.7, 3.5, 0); g.add(star);
}
function buildCity(g) {
  g.add(glowDisc(state.accent2, 2.2, -2.2, 3.2));
  const wins = [];
  for (let i = 0; i < 46; i++) { const w = rr(0.42, 0.85), h = rr(1.2, 5.6), x = rr(-3.7, 3.7), z = rr(-1.3, 0.7);
    g.add(solid(new THREE.BoxGeometry(w, h, w), C(state.main).offsetHSL(0, 0, rr(-0.06, 0.1)).getHex(), x, -3.4 + h / 2, z));
    const wn = Math.round(h * state.density / 16);
    for (let j = 0; j < wn; j++) wins.push([x + rr(-w / 3, w / 3), rr(-3.2, -3.4 + h - 0.2), z + w / 2 + 0.03, rnd()]); }
  foliage = scatter(wins, 0.065); g.add(foliage);
  star = starMesh(state.accent); star.position.set(2.6, 3.6, 0); g.add(star);
}
function buildHeart(g) {
  const rows = [];
  for (let i = 0; i < N(70); i++) { const t = rnd() * Math.PI * 2, fill = Math.sqrt(rnd());
    const hx = 16 * Math.pow(Math.sin(t), 3), hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    rows.push([hx * 0.185 * fill, hy * 0.185 * fill + 0.25, rr(-0.55, 0.55) * (1 - fill * 0.6), fill]); }
  foliage = scatter(rows, 0.085); g.add(foliage);
  const ring = []; for (let i = 0; i < N(10); i++) { const a = rnd() * Math.PI * 2; ring.push([Math.cos(a) * 3.1, Math.sin(a) * 3.6, -0.8, rnd()]); }
  garland = scatter(ring, 0.07); g.add(garland);
  star = starMesh(state.accent2); star.position.set(0, 3.55, 0); g.add(star);
}
function buildFlower(g) {
  const rows = [], petals = 5 + Math.round(state.twist / 22);
  for (let i = 0; i < N(65); i++) { const a = rnd() * Math.PI * 2, r = Math.pow(rnd(), 0.6) * 2.9 * (0.45 + 0.55 * Math.abs(Math.sin(a * petals / 2)));
    rows.push([Math.cos(a) * r, Math.sin(a) * r + 0.35, rr(-0.4, 0.4), r / 2.9]); }
  foliage = scatter(rows, 0.085); g.add(foliage);
  g.add(glowDisc(state.accent2, 1.7, 0, 0.35, 0.3));
  g.add(solid(new THREE.SphereGeometry(0.42, 24, 18), state.accent2, 0, 0.35, 0.25, { emissive: state.accent2, ei: 0.45 }));
  g.add(solid(new THREE.CylinderGeometry(0.07, 0.1, 3.4, 8), '#2f7a3d', 0, -2.6, -0.4, { rz: 0.08 }));
  star = starMesh(state.accent); star.position.set(2.6, 3.5, 0); g.add(star);
}
function buildMandala(g) {
  const rows = [], sym = 8 + Math.round(state.twist / 14);
  for (let i = 0; i < N(60); i++) { const ring = Math.floor(rnd() * 7), r = 0.45 + ring * 0.46;
    const a = (Math.floor(rnd() * sym * (ring + 2)) / (sym * (ring + 2))) * Math.PI * 2 + ring * 0.22;
    rows.push([Math.cos(a) * r, Math.sin(a) * r + 0.2, rr(-0.25, 0.25), ring / 6]); }
  foliage = scatter(rows, 0.08); g.add(foliage);
  g.add(glowDisc(state.accent, 1.5, 0, 0.2, 0.2));
  star = starMesh(state.accent); star.position.set(0, 0.2, 0.4); star.scale.setScalar(1.15); g.add(star);
}
function buildTunnel(g) {
  const rows = [], rings = 26;
  for (let i = 0; i < N(60); i++) { const k = Math.floor(rnd() * rings), t = k / rings;
    const a = rnd() * Math.PI * 2, r = 0.35 + t * 3.1;
    rows.push([Math.cos(a) * r, Math.sin(a) * r * 1.25, -3.4 + t * 4.6, t]); }
  foliage = scatter(rows, 0.08); g.add(foliage);
  g.add(glowDisc(state.accent, 1.9, 0, 0, -3.2));
  star = starMesh(state.accent2); star.position.set(0, 0, -2.9); g.add(star);
}
function buildHelix(g) {
  const rows = [], turns = 2 + state.twist / 16;
  for (let i = 0; i < N(55); i++) { const t = rnd(), a = t * Math.PI * 2 * turns, y = -3.6 + t * 7.2;
    const s = i % 2 ? 1 : -1; rows.push([Math.cos(a) * 1.35 * s, y, Math.sin(a) * 1.35 * s, t]);
    if (i % 9 === 0) { const u = rnd() * 2 - 1; rows.push([Math.cos(a) * 1.35 * u, y, Math.sin(a) * 1.35 * u, 0.55]); } }
  foliage = scatter(rows, 0.09); g.add(foliage);
  star = starMesh(state.accent); star.position.set(0, 4.05, 0); g.add(star);
}
function buildNebula(g) {
  const rows = [], centers = Array.from({ length: 7 }, () => [rr(-2.6, 2.6), rr(-3.2, 3.4), rr(-1, 0.4)]);
  for (let i = 0; i < N(70); i++) { const c = centers[i % centers.length], spread = Math.pow(rnd(), 1.6) * 1.7;
    rows.push([c[0] + rr(-1, 1) * spread, c[1] + rr(-1, 1) * spread, c[2] + rr(-0.4, 0.4), rnd()]); }
  foliage = scatter(rows, 0.11, true, 0.8); g.add(foliage);
  centers.forEach((c, i) => g.add(glowDisc([state.main, state.accent, state.accent2][i % 3], rr(1.6, 2.8), c[0], c[1], c[2] - 0.3, 0.55)));
  star = starMesh(state.accent); star.position.set(2.5, 3.6, 0); g.add(star);
}
function buildDunes(g) {
  g.add(glowDisc(state.accent, 3.0, -1.6, 2.4));
  g.add(solid(new THREE.CircleGeometry(0.8, 44), state.accent, -1.6, 2.4, -1.1, { emissive: state.accent, ei: 0.75 }));
  const rows = [];
  for (let i = 0; i < N(60); i++) { const x = rr(-4, 4), y = rr(-4.5, 0.6);
    rows.push([x, y + Math.sin(x * 0.9 + y * 1.6 + state.twist / 20) * 0.38, rr(-0.5, 0.6), clamp((y + 4.5) / 5.1, 0, 1)]); }
  foliage = scatter(rows, 0.085, false, 0.96); g.add(foliage);
  star = starMesh(state.accent2); star.position.set(2.7, 3.6, 0); g.add(star);
}
function buildForest(g) {
  g.add(glowDisc(state.accent, 2.4, 1.9, 3.0));
  g.add(solid(new THREE.CircleGeometry(0.58, 40), state.accent, 1.9, 3.0, -1.0, { emissive: state.accent, ei: 0.7 }));
  const tips = [];
  for (let i = 0; i < 30; i++) { const x = rr(-3.9, 3.9), h = rr(1.4, 3.6), z = rr(-1.2, 0.9);
    g.add(solid(new THREE.ConeGeometry(h * 0.30, h, 8), C(state.main).offsetHSL(0, 0, rr(-0.07, 0.09)).getHex(), x, -3.7 + h / 2, z, { flat: true }));
    g.add(solid(new THREE.CylinderGeometry(0.06, 0.09, 0.5, 6), '#4a3220', x, -3.85, z));
    tips.push([x, -3.7 + h + 0.08, z, rnd()]); }
  const rows = tips.concat(Array.from({ length: N(12) }, () => [rr(-3.9, 3.9), rr(-4.4, -3.2), rr(-0.5, 1), rnd()]));
  foliage = scatter(rows, 0.075); g.add(foliage); g.add(ground(C(state.main).lerp(C('#fff'), 0.35).getHex(), -4.05, 4.4));
  star = starMesh(state.accent); star.position.set(-2.7, 3.6, 0); g.add(star);
}
function buildIslamic(g) {
  const rows = [], step = 0.62;
  for (let gx = -3.4; gx <= 3.4; gx += step) for (let gy = -4.3; gy <= 4.3; gy += step) {
    const d = Math.hypot(gx, gy - 0.1);
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + (Math.round((gx + gy) / step) % 2) * Math.PI / 8;
      rows.push([gx + Math.cos(a) * 0.20, gy + Math.sin(a) * 0.20, rr(-0.15, 0.15), clamp(d / 4.6, 0, 1)]); }
    rows.push([gx, gy, 0.1, 0.85]);
  }
  foliage = scatter(rows.slice(0, N(90)), 0.075); g.add(foliage);
  g.add(glowDisc(state.accent, 2.0, 0, 0.1, 0.1, 0.8));
  star = starMesh(state.accent); star.scale.setScalar(1.5); star.position.set(0, 0.1, 0.45); g.add(star);
}
function buildBubbles(g) {
  const rows = [];
  for (let i = 0; i < 42; i++) { const r = rr(0.16, 0.72), x = rr(-3.4, 3.4), y = rr(-4.1, 4.1), z = rr(-1.1, 0.9);
    g.add(solid(new THREE.SphereGeometry(r, 26, 20), [state.main, state.accent, state.accent2][i % 3], x, y, z, { alpha: 0.34, emissive: state.main, ei: 0.25 }));
    rows.push([x - r * 0.35, y + r * 0.4, z + r * 0.8, rnd()]); }
  for (let i = 0; i < N(18); i++) rows.push([rr(-3.8, 3.8), rr(-4.4, 4.4), rr(-1, 1), rnd()]);
  foliage = scatter(rows, 0.07); g.add(foliage);
  star = starMesh(state.accent); star.position.set(2.6, 3.7, 0); g.add(star);
}
function buildLightning(g) {
  for (let i = 0; i < 9; i++) g.add(solid(new THREE.SphereGeometry(rr(0.7, 1.25), 20, 14), C(state.main).offsetHSL(0, 0, rr(-0.05, 0.08)).getHex(), -3.4 + i * 0.85, 3.55 + rr(-0.25, 0.35), rr(-0.7, 0.2)));
  const rows = []; let x = rr(-0.6, 0.6);
  for (let y = 3.3; y > -3.4; y -= 0.16) { x += rr(-0.34, 0.34) + (0 - x) * 0.05;
    for (let j = 0; j < 26; j++) rows.push([x + rr(-0.09, 0.09), y + rr(-0.08, 0.08), rr(-0.1, 0.25), 0.95]);
    if (rnd() < 0.16) { let bx = x, by = y; const dir = rnd() < 0.5 ? -1 : 1;
      for (let k = 0; k < 9; k++) { bx += dir * rr(0.12, 0.3); by -= rr(0.1, 0.26); rows.push([bx, by, 0.1, 0.8]); } } }
  foliage = scatter(rows, 0.085); g.add(foliage);
  const rain = Array.from({ length: N(20) }, () => [rr(-3.9, 3.9), rr(-4.4, 3.2), rr(-0.8, 0.8), 0.35]);
  garland = scatter(rain, 0.055, true, 0.75); g.add(garland);
  g.add(glowDisc(state.accent, 2.6, 0, 0.4, -0.7, 0.65));
  star = starMesh(state.accent); star.position.set(2.8, 2.2, 0); g.add(star);
}
function buildTorus(g) {
  const knot = solid(new THREE.TorusKnotGeometry(1.55, 0.46, 180, 28, 2, 3), state.main, 0, 0.25, 0, { emissive: state.main, ei: 0.30 });
  knot.material.metalness = 0.45; knot.material.roughness = 0.28; g.add(knot); foliage = knot;
  const rows = Array.from({ length: N(22) }, () => { const a = rnd() * Math.PI * 2, r = rr(2.3, 3.4);
    return [Math.cos(a) * r, Math.sin(a) * r * 1.2 + 0.25, rr(-0.9, 0.9), rnd()]; });
  garland = scatter(rows, 0.075); g.add(garland);
  star = starMesh(state.accent); star.position.set(0, 3.75, 0); g.add(star);
}
function buildVolcano(g) {
  g.add(solid(new THREE.ConeGeometry(2.7, 3.9, 9), state.main, 0, -2.15, -0.3, { flat: true }));
  g.add(solid(new THREE.CylinderGeometry(0.62, 0.95, 0.55, 9), state.accent, 0, -0.28, -0.3, { emissive: state.accent, ei: 0.85, flat: true }));
  const rows = [];
  for (let i = 0; i < N(55); i++) { const t = Math.pow(rnd(), 0.7), a = rnd() * Math.PI * 2, r = t * rr(0.4, 2.5);
    rows.push([Math.cos(a) * r, -0.1 + Math.sin(t * Math.PI) * rr(1.4, 3.3) - t * t * 2.6, Math.sin(a) * r * 0.6, 1 - t * 0.7]); }
  foliage = scatter(rows, 0.09); g.add(foliage);
  g.add(glowDisc(state.accent, 2.8, 0, 0.9, -0.6, 0.8)); g.add(ground('#3a2418', -4.05, 4.5));
  star = starMesh(state.accent2); star.position.set(2.7, 3.6, 0); g.add(star);
}
function buildButterfly(g) {
  const rows = [];
  for (let i = 0; i < N(65); i++) { const side = i % 2 ? 1 : -1, t = rnd() * Math.PI * 2, fill = Math.sqrt(rnd());
    const wing = Math.pow(Math.abs(Math.sin(t)), 0.7) * (1.15 + 0.75 * Math.cos(t));
    rows.push([side * (0.18 + fill * wing * 1.55), Math.sin(t) * fill * 2.15 + 0.45, rr(-0.35, 0.35), fill]); }
  foliage = scatter(rows, 0.085); g.add(foliage);
  g.add(solid(new THREE.CapsuleGeometry(0.16, 2.5, 6, 12), C(state.bg).lerp(C('#000'), 0.2).getHex(), 0, 0.35, 0.25));
  g.add(glowDisc(state.accent, 1.3, 0, 1.95, 0.2));
  star = starMesh(state.accent2); star.position.set(0, 3.7, 0); g.add(star);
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
  if (!scene || !state.shape) return;
  seed = 20261224 + [...state.shape].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7);
  disposeGroup();
  group = new THREE.Group(); scene.add(group);
  garland = null; star = null; waveMesh = null; ringMesh = null;
  ({ tree: buildTree, galaxy: buildGalaxy, planet: buildPlanet, crystal: buildCrystal, waves: buildWaves, aurora: buildAurora, mountains: buildMountains, ocean: buildOcean, city: buildCity, heart: buildHeart, flower: buildFlower, mandala: buildMandala, tunnel: buildTunnel, helix: buildHelix, nebula: buildNebula, dunes: buildDunes, forest: buildForest, islamic: buildIslamic, bubbles: buildBubbles, lightning: buildLightning, torus: buildTorus, volcano: buildVolcano, butterfly: buildButterfly })[state.shape](group);
  if (scene.background && scene.background.isTexture) scene.background.dispose();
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
    if (o.userData.grow) { if (o.userData.baseScale === undefined) o.userData.baseScale = o.scale.x; o.scale.setScalar(Math.max(o.userData.baseScale * clamp(p * 1.12, 0.001, 1), 0.0001)); }
  });
  if (star) { const sc = clamp((p - 0.86) * 7, 0, 1); star.visible = sc > 0.01; if (state.shape !== 'galaxy' && state.shape !== 'planet') star.scale.setScalar(Math.max(sc, 0.001)); }
}
function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016); lastT = now;
  const pane = document.querySelector('[data-pane="maker3d"]');
  const previewCanvas = document.querySelector('canvas[data-maker-preview]');
  if (document.hidden || !renderer || makingThumbs) return;
  if (!previewCanvas && (!pane || pane.hidden)) return; // phone stays black while thumbnails render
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
  scene.background = new THREE.Color('#000000'); // black, empty: user fills it
  renderer.render(scene, camera);
  if ($$('#m3Shapes button').length) makeThumbs(); // standalone creation preview has no template grid
  canvas.addEventListener('pointerdown', e => { dragging = true; px = e.clientX; py = e.clientY; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!dragging) return; rotY += (e.clientX - px) * 0.012; rotX = clamp(rotX + (e.clientY - py) * 0.006, -0.55, 0.65); px = e.clientX; py = e.clientY; });
  ['pointerup', 'pointercancel'].forEach(ev => canvas.addEventListener(ev, () => dragging = false));
  raf = requestAnimationFrame(frame);
}
function showPhone(on) { const c = $('#m3Canvas'); if (c) c.hidden = !on; }
let thumbsDone = false, makingThumbs = false, userChose = false, chosenShape = null;
async function makeThumbs() {
  if (thumbsDone || !renderer) return; thumbsDone = true; makingThumbs = true;
  const keep = { ...state }, keepRotY = rotY, keepRotX = rotX;
  state.density = 34; state.growth = 1; state.growing = false; rotY = 0.4; rotX = 0.08;
  renderer.setPixelRatio(1); renderer.setSize(176, 176, false);
  camera.aspect = 1; camera.updateProjectionMatrix();
  try {
  for (const b of $$('#m3Shapes button')) {
    if (userChose) break;
    const preset = PRESETS[b.dataset.shape];
    if (preset) b.style.backgroundImage = `linear-gradient(160deg, ${preset.main}, ${preset.bg} 55%, ${preset.accent})`;
    try {
      state.shape = b.dataset.shape; Object.assign(state, preset);
      rebuild(); applyGrowth(); if (group) { group.rotation.y = rotY; group.rotation.x = rotX; }
      renderer.render(scene, camera);
      b.style.backgroundImage = `url(${renderer.domElement.toDataURL('image/jpeg', 0.72)})`;
    } catch (_e) { /* coloured gradient fallback stays, never black */ }
    await new Promise(r => requestAnimationFrame(r));
  }
  } finally { makingThumbs = false; }
  if (userChose && chosenShape) { // restore the user's pick, not the thumbnail state
    state.shape = chosenShape; Object.assign(state, PRESETS[chosenShape]);
    state.density = keep.density; state.growth = 0; state.growing = true; syncControls();
  } else Object.assign(state, keep);
  rotY = keepRotY; rotX = keepRotX;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(360, 640, false);
  camera.aspect = 9 / 16; camera.updateProjectionMatrix(); applyScale();
  if (state.shape) { rebuild(); }
  else { // back to black and empty until the user chooses
    disposeGroup(); group = null;
    if (snowPts) { scene.remove(snowPts); snowPts = null; }
    if (scene.background && scene.background.isTexture) scene.background.dispose();
    scene.background = new THREE.Color('#000000');
    renderer.render(scene, camera);
  }
}
function toast(msg) { const t = $('#studioToast'); if (!t) return; if (t) { t.textContent = msg; t.classList.add('is-on'); setTimeout(() => t.classList.remove('is-on'), 2600); } }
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
  if (!state.shape) return toast('اختر قالباً أولاً ليظهر في شاشة الهاتف');
  init();
  const sel = $('#m3ExportSize'); const w = sel ? Number(sel.value) : 1080, h = Math.round(w * 16 / 9);
  const blob = await renderBlob(w, h); if (!blob) return toast('تعذر التصدير، جرّب مرة أخرى');
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `wallpaperhub-3d-${state.shape}-${w}x${h}.png`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(`تم تنزيل خلفيتك ${w}×${h}`);
}
async function useAsBackground() {
  if (!state.shape) return toast('اختر قالباً أولاً ليظهر في شاشة الهاتف');
  init();
  const blob = await renderBlob(1080, 1920); if (!blob) return toast('تعذر إنشاء الخلفية');
  const file = new File([blob], `wallpaperhub-3d-${state.shape}.png`, { type: 'image/png' });
  try {
    let ok = false;
    if (window.WHStudio && window.WHStudio.setBackgroundFile) ok = await window.WHStudio.setBackgroundFile(file);
    else {
      const input = $('#backgroundImageInput');
      const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      ok = true;
    }
    if (!ok) { toast('تعذر تطبيقها على الثيم، نزّلها كصورة بدل ذلك'); return false; }
    toast('أصبحت خلفيتك البرمجية خلفية الثيم — عدّل الساعة والأيقونات فوقها');
    return true;
  } catch (_e) { toast('تعذر تطبيقها على الثيم، نزّلها كصورة بدل ذلك'); return false; }
}

/* ---- animated publish / live wallpaper ---- */
function getConfig() {
  if (!state.shape) return null;
  const { shape, bg, main, accent, accent2, density, size, twist, glow, snow, speed, zoom, motion } = state;
  return { format: 'wallpaperhub-maker3d', version: 1, shape, bg, main, accent, accent2, density, size, twist, glow, snow, speed, zoom, motion, rotY, rotX };
}
function applyConfig(cfg) {
  if (!cfg || !PRESETS[cfg.shape]) return false;
  init(); userChose = true; chosenShape = cfg.shape;
  Object.assign(state, PRESETS[cfg.shape], cfg, { growth: 0, growing: true, motion: cfg.motion !== false });
  if (Number.isFinite(cfg.rotY)) rotY = cfg.rotY;
  if (Number.isFinite(cfg.rotX)) rotX = cfg.rotX;
  syncControls();
  [['m3Density',state.density],['m3Twist',state.twist],['m3Glow',state.glow],['m3Snow',state.snow],['m3Size',state.size],['m3Zoom',state.zoom],['m3Speed',state.speed]].forEach(([id,v])=>{const n=$('#'+id);if(n)n.value=v;const o=$('#'+id+'Value');if(o)o.textContent=v+'%';});
  showPhone(true); rebuild();
  return true;
}
let recording = false;
async function recordVideo() {
  if (!state.shape) { toast('اختر قالباً أولاً ليظهر في شاشة الهاتف'); return null; }
  if (recording) { toast('جارٍ تسجيل الفيديو المتحرك…'); return null; }
  init();
  const canvas = renderer.domElement;
  if (!canvas.captureStream || typeof MediaRecorder === 'undefined') { toast('متصفحك لا يدعم تسجيل الفيديو، جرّب من التطبيق أو Chrome'); return null; }
  const mime = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => { try { return MediaRecorder.isTypeSupported(m); } catch (_e) { return false; } });
  if (!mime) { toast('متصفحك لا يدعم تسجيل الفيديو'); return null; }
  recording = true;
  const prevPR = renderer.getPixelRatio(), keepGrowth = state.growth, keepGrowing = state.growing, keepMotion = state.motion;
  state.growth = 0; state.growing = true; state.motion = true; applyGrowth();
  renderer.setPixelRatio(1); renderer.setSize(720, 1280, false);
  toast('جارٍ تسجيل خلفيتك المتحركة 6 ثوانٍ… لا تغلق الصفحة');
  try {
    const stream = canvas.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
    const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise(res => { rec.onstop = res; });
    rec.start(250);
    await new Promise(r => setTimeout(r, 6000));
    rec.stop(); await done;
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    return { blob: new Blob(chunks, { type: mime.split(';')[0] }), ext };
  } finally {
    recording = false;
    renderer.setPixelRatio(prevPR); renderer.setSize(360, 640, false);
    state.growth = keepGrowth; state.growing = keepGrowing; state.motion = keepMotion; applyGrowth();
  }
}
async function downloadVideo() {
  const out = await recordVideo(); if (!out) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(out.blob);
  a.download = `wallpaperhub-live-${state.shape}.${out.ext}`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('نُزّل الفيديو المتحرك — عيّنه كخلفية من المعرض إن دعم هاتفك خلفية الفيديو');
}
async function publishAnimated() {
  if (!state.shape) return toast('اختر قالباً أولاً ليظهر في شاشة الهاتف');
  const ok = await useAsBackground(); // resolves only after the background image really loaded into the theme
  if (!ok) return;
  if (window.WHStudio && window.WHStudio.openPublish) window.WHStudio.openPublish();
  else toast('استعملها كخلفية للثيم ثم اضغط نشر التصميم');
}
async function activateLive() {
  if (!state.shape) return toast('اختر قالباً أولاً ليظهر في شاشة الهاتف');
  const cfg = getConfig();
  const bridge = window.WallpaperHubAndroid;
  if (bridge && typeof bridge.setLiveWallpaper === 'function') {
    try { bridge.setLiveWallpaper(JSON.stringify(cfg)); toast('جارٍ تفعيل الخلفية الحية…'); return; } catch (_e) { /* fall through to video */ }
  }
  toast('الخلفية الحية داخل التطبيق تحتاج تحديثه — نُنزّل لك الفيديو المتحرك الآن');
  await downloadVideo();
}
window.WHMaker3D = { getConfig, applyConfig, recordVideo, hasDesign: () => !!state.shape };

function syncControls() {
  const set = (id, v) => { const n = $('#' + id); if (n) n.value = v; };
  set('m3Bg', state.bg); set('m3Main', state.main); set('m3Accent', state.accent); set('m3Accent2', state.accent2);
  $$('#m3Shapes button').forEach(b => { const on = b.dataset.shape === state.shape; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
}
let rebuildTimer = 0;
const queueRebuild = () => { if (!state.shape) return; clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuild, 140); };
function bind() {
  $$('#m3Shapes button').forEach(b => b.addEventListener('click', () => {
    state.shape = b.dataset.shape; userChose = true; chosenShape = state.shape;
    Object.assign(state, PRESETS[state.shape]); state.growth = 0; state.growing = true;
    syncControls(); init(); showPhone(true); rebuild();
    const phone = $('#phoneFrame'); if (phone) phone.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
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
  const replay = $('#m3Replay'); if (replay) replay.addEventListener('click', () => { if (!state.shape) return toast('اختر قالباً أولاً'); init(); state.growth = 0; state.growing = true; applyGrowth(); });
  const motion = $('#m3Motion');
  if (motion) motion.addEventListener('click', () => { state.motion = !state.motion; motion.textContent = state.motion ? 'إيقاف الحركة' : 'تشغيل الحركة'; motion.setAttribute('aria-pressed', String(state.motion)); });
  const random = $('#m3Random');
  if (random) random.addEventListener('click', () => {
    if (!state.shape) return toast('اختر قالباً أولاً ليظهر في شاشة الهاتف');
    const hue = Math.random();
    const hex = (h, s, l) => '#' + new THREE.Color().setHSL((h + 1) % 1, s, l).getHexString();
    state.bg = hex(hue, 0.65, 0.07); state.main = hex(hue + rr(-0.05, 0.12), 0.72, 0.42);
    state.accent = hex(hue + 0.42, 0.95, 0.62); state.accent2 = hex(hue + 0.78, 0.85, 0.58);
    syncControls(); init(); rebuild(); toast('مزيج ألوان جديد — اضغط مرة أخرى لمزيج آخر');
  });
  const exp = $('#m3Export'); if (exp) exp.addEventListener('click', exportPNG);
  const use = $('#m3UseBg'); if (use) use.addEventListener('click', useAsBackground);
  const pub = $('#m3Publish'); if (pub) pub.addEventListener('click', publishAnimated);
  const vid = $('#m3Video'); if (vid) vid.addEventListener('click', downloadVideo);
  const live = $('#m3Live'); if (live) live.addEventListener('click', activateLive);
  $$('#toolRail button').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.tab === 'maker3d') { showPhone(true); setTimeout(init, 30); }
    else showPhone(false);
  }));
  const starter = $('#startMaker3d');
  if (starter) starter.addEventListener('click', () => { if (window.WHStudio) window.WHStudio.openEditor('maker3d'); showPhone(true); setTimeout(init, 60); });
  $$('#m3Shapes button').forEach(b => { const pr = PRESETS[b.dataset.shape]; if (pr) b.style.backgroundImage = `linear-gradient(160deg, ${pr.main}, ${pr.bg} 55%, ${pr.accent})`; b.innerHTML = `<span>${b.textContent}</span>`; });
}
bind(); syncControls();
