// WallpaperHub Museum — a real 3D hall you walk through.
// Framed wallpapers hang on both walls under spotlights; drag to look,
// walk with buttons/keys/wheel, tap a painting to open it.
import * as THREE from "three";

const canvas = document.getElementById("museumCanvas");
const loadingEl = document.getElementById("museumLoading");
const loadingText = document.getElementById("museumLoadingText");
const progressBar = document.getElementById("museumProgressBar");
const hintEl = document.getElementById("museumHint");
const cardEl = document.getElementById("artworkCard");
const cardTitle = document.getElementById("artworkTitle");
const cardCategory = document.getElementById("artworkCategory");
const cardOpen = document.getElementById("artworkOpen");

const CATEGORY_LABELS = {
  nature:"الطبيعة",cars:"السيارات",games:"الألعاب",space:"الفضاء",anime:"الأنمي",
  ai:"الذكاء الاصطناعي",amoled:"AMOLED",animals:"الحيوانات",religious:"الخلفيات الدينية",
  city:"المدن",dark:"داكنة",sports:"الرياضة",minimal:"Minimal",ocean:"البحر",
  mountains:"الجبال",sunset:"الغروب",flowers:"الزهور",abstract:"تجريدية",
  cyberpunk:"سايبربانك",aurora:"الشفق القطبي",snow:"الثلج والشتاء"
};

const isSmallScreen = Math.min(window.innerWidth, window.innerHeight) < 820;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isSmallScreen, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSmallScreen ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d0f14);
scene.fog = new THREE.Fog(0x0d0f14, 26, 70);

const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 120);
const EYE = 1.7;
camera.position.set(0, EYE, 3);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

/* ---------- procedural textures (floor, walls, plaque, sign) ---------- */
function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}
const floorTex = canvasTexture(512, 512, (g, w, h) => {
  g.fillStyle = "#191b21"; g.fillRect(0, 0, w, h);
  const tile = w / 2;
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
    g.fillStyle = (x + y) % 2 ? "#1e2028" : "#171920";
    g.fillRect(x * tile, y * tile, tile, tile);
    g.strokeStyle = "rgba(255,255,255,.07)"; g.lineWidth = 2;
    g.strokeRect(x * tile + 1, y * tile + 1, tile - 2, tile - 2);
  }
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1.4, 1.4);
  }
});
floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
const wallTex = canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = "#23242c"; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1800; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1.3, 1.3);
  }
});
wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;

function plaqueTexture(title, category) {
  return canvasTexture(512, 128, (g, w, h) => {
    g.fillStyle = "#101218"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(196,181,253,.5)"; g.lineWidth = 3;
    g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = "#c4b5fd"; g.font = "700 30px system-ui"; g.textAlign = "center";
    g.fillText(category || "WallpaperHub", w / 2, 48, w - 40);
    g.fillStyle = "#f2f3f8"; g.font = "800 36px system-ui";
    g.fillText(title || "خلفية", w / 2, 98, w - 40);
  });
}
function signTexture() {
  return canvasTexture(1024, 384, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#2a1650"); grad.addColorStop(0.6, "#4c1d95"); grad.addColorStop(1, "#831843");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 4; g.strokeRect(14, 14, w - 28, h - 28);
    g.textAlign = "center"; g.fillStyle = "#ffffff";
    g.font = "900 92px system-ui"; g.fillText("متحف WallpaperHub", w / 2, 168);
    g.fillStyle = "#e9d5ff"; g.font = "700 44px system-ui";
    g.fillText("قاعة الخلفيات المختارة", w / 2, 252);
    g.fillStyle = "rgba(255,255,255,.75)"; g.font = "600 34px system-ui";
    g.fillText("WALLPAPERHUB MUSEUM · EST. 2026", w / 2, 322);
  });
}

/* ---------- build the hall ---------- */
const paintings = []; // {mesh, item}
let hallLength = 60;

function buildHall(count) {
  const perSide = Math.ceil(count / 2);
  const spacing = 5.2;
  hallLength = perSide * spacing + 16;
  const W = 14, H = 6.4, L = hallLength;

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, L),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.32, metalness: 0.25 })
  );
  floorTex.repeat.set(3.5, L / 4);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -L / 2 + 6);
  scene.add(floor);

  // red carpet runner
  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, L - 6),
    new THREE.MeshStandardMaterial({ color: 0x6d1226, roughness: 0.95 })
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.012, -L / 2 + 6);
  scene.add(carpet);
  const carpetTrim = new THREE.Mesh(
    new THREE.PlaneGeometry(3.7, L - 6),
    new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.6, metalness: 0.4 })
  );
  carpetTrim.rotation.x = -Math.PI / 2;
  carpetTrim.position.set(0, 0.006, -L / 2 + 6);
  scene.add(carpetTrim);

  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92 });
  wallTex.repeat.set(L / 4, 1.6);
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(L, H), wallMat);
    wall.position.set(side * W / 2, H / 2, -L / 2 + 6);
    wall.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(wall);
    // skirting + cornice
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.28, L),
      new THREE.MeshStandardMaterial({ color: 0x101218, roughness: 0.5 })
    );
    skirt.position.set(side * (W / 2 - 0.06), 0.14, -L / 2 + 6);
    scene.add(skirt);
    const cornice = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.22, L),
      new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.45, metalness: 0.55 })
    );
    cornice.position.set(side * (W / 2 - 0.09), H - 0.35, -L / 2 + 6);
    scene.add(cornice);
    // columns between paintings
    const colMat = new THREE.MeshStandardMaterial({ color: 0x2c2e38, roughness: 0.7 });
    for (let i = 0; i <= perSide; i++) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, H, 0.55), colMat);
      col.position.set(side * (W / 2 - 0.28), H / 2, 2.6 - i * spacing);
      scene.add(col);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.22, 0.75),
        new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.45, metalness: 0.55 }));
      cap.position.set(side * (W / 2 - 0.28), H - 0.75, 2.6 - i * spacing);
      scene.add(cap);
    }
  }

  // end wall with museum sign
  const endWall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallMat.clone());
  endWall.position.set(0, H / 2, -L + 6);
  scene.add(endWall);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.6, 3.2),
    new THREE.MeshBasicMaterial({ map: signTexture() })
  );
  sign.position.set(0, 3.4, -L + 6.06);
  scene.add(sign);

  // ceiling + light strips
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(W, L),
    new THREE.MeshStandardMaterial({ color: 0x14151c, roughness: 0.95 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, H, -L / 2 + 6);
  scene.add(ceiling);
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xfff2d9 });
  for (let z = 2; z > -L + 8; z -= spacing) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.06, 0.32), stripMat);
    strip.position.set(0, H - 0.05, z);
    scene.add(strip);
  }

  // benches down the middle
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.65 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x14151c, roughness: 0.4, metalness: 0.6 });
  for (let z = -6; z > -L + 12; z -= spacing * 2) {
    const bench = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.85), benchMat);
    seat.position.y = 0.52; bench.add(seat);
    for (const dx of [-1.05, 1.05]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.7), legMat);
      leg.position.set(dx, 0.26, 0); bench.add(leg);
    }
    bench.position.set(0, 0, z);
    scene.add(bench);
  }

  // lights
  scene.add(new THREE.AmbientLight(0xbfc8e8, 0.95));
  const hemi = new THREE.HemisphereLight(0xfff4e0, 0x1a1c26, 0.85);
  scene.add(hemi);
  // No per-painting spot/point lights: dozens of dynamic lights make
  // phone GPUs stutter. Ambient + hemisphere + emissive-looking basic
  // materials (light bars, strips, paintings) keep the same mood.
  return { perSide, spacing, W, H, L };
}

function hangPainting(item, side, index, spacing, W) {
  const group = new THREE.Group();
  const pw = 2.15, ph = 2.9; // portrait painting
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(pw + 0.24, ph + 0.24, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x8a6a1f, roughness: 0.38, metalness: 0.65 })
  );
  group.add(frame);
  const mat = new THREE.Mesh(
    new THREE.PlaneGeometry(pw + 0.1, ph + 0.1),
    new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.9 })
  );
  mat.position.z = 0.055;
  group.add(mat);

  const artMat = new THREE.MeshBasicMaterial({ color: 0x2a2d38 });
  const art = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), artMat);
  art.position.z = 0.065;
  art.userData.item = item;
  group.add(art);
  paintings.push(art);

  const title = String(item.title || "خلفية").trim();
  const category = CATEGORY_LABELS[String(item.category || "").toLowerCase()] || item.category || "مختارات";
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.42),
    new THREE.MeshBasicMaterial({ map: plaqueTexture(title, category) })
  );
  plaque.position.set(0, -ph / 2 - 0.42, 0.06);
  group.add(plaque);

  // picture light bar above the frame
  const bar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, pw * 0.8, 10),
    new THREE.MeshBasicMaterial({ color: 0xffe9bd })
  );
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, ph / 2 + 0.34, 0.22);
  group.add(bar);

  const z = 0 - index * spacing;
  group.position.set(side * (W / 2 - 0.12), 2.55, z);
  group.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
  scene.add(group);


  return artMat;
}

/* ---------- load artworks ---------- */
async function fetchArtworks() {
  // Ask for extra candidates so a wallpaper whose file disappeared
  // can be skipped instead of hanging as a blank painting.
  const res = await fetch("/api/wallpapers?limit=60&offset=0&sort=downloads",
    { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("api " + res.status);
  const data = await res.json();
  return Array.isArray(data) ? data.filter(w => w && w.id) : [];
}

function thumbLoads(item) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = `/api/museum-thumb?id=${encodeURIComponent(item.id)}`;
  });
}

async function pickWorkingArtworks(candidates, wanted = 28) {
  const picked = [];
  for (let i = 0; i < candidates.length && picked.length < wanted; i += 7) {
    const batch = candidates.slice(i, i + 7);
    const ok = await Promise.all(batch.map(thumbLoads));
    batch.forEach((item, j) => {
      if (ok[j] && picked.length < wanted) picked.push(item);
    });
  }
  return picked;
}

async function init() {
  let items = [];
  try {
    items = await pickWorkingArtworks(await fetchArtworks());
  } catch (e) {
    loadingText.textContent = "تعذر تحميل اللوحات. تحقق من الاتصال وأعد التحميل.";
    return;
  }
  if (!items.length) {
    loadingText.textContent = "المتحف فارغ حالياً. عد قريباً.";
    return;
  }
  const { spacing, W } = buildHall(items.length);
  const loader = new THREE.TextureLoader();
  let loaded = 0;
  await Promise.all(items.map((item, i) => new Promise(resolve => {
    const side = i % 2 === 0 ? -1 : 1;
    const index = Math.floor(i / 2);
    const artMat = hangPainting(item, side, index, spacing, W);
    loader.load(`/api/museum-thumb?id=${encodeURIComponent(item.id)}`, tex => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 2;
      artMat.map = tex;
      artMat.color.set(0xffffff);
      artMat.needsUpdate = true;
      loaded++;
      progressBar.style.width = Math.round(loaded / items.length * 100) + "%";
      resolve();
    }, undefined, () => { loaded++; resolve(); });
  })));
  loadingEl.hidden = true;
  hintEl.hidden = false;
  setTimeout(() => hintEl.classList.add("fade"), 6000);
}

/* ---------- controls: look + walk ---------- */
let yaw = 0, pitch = 0, targetYaw = 0, targetPitch = 0, smoothSpeed = 0;
let walkDir = 0; // -1 back, 1 forward (buttons/keys)
let touring = false;
const keys = new Set();

let dragging = false, dragMoved = 0, lastX = 0, lastY = 0;
canvas.addEventListener("pointerdown", e => {
  dragging = true; dragMoved = 0; lastX = e.clientX; lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", e => {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  dragMoved += Math.abs(dx) + Math.abs(dy);
  targetYaw -= dx * 0.0042;
  targetPitch = Math.max(-1.1, Math.min(1.1, targetPitch - dy * 0.0038));
});
canvas.addEventListener("pointerup", e => {
  dragging = false;
  if (dragMoved < 7) pickPainting(e.clientX, e.clientY);
});
canvas.addEventListener("wheel", e => {
  e.preventDefault();
  moveForward(e.deltaY < 0 ? 1.4 : -1.4);
}, { passive: false });

function bindHold(id, dir) {
  const btn = document.getElementById(id);
  const on = e => { e.preventDefault(); walkDir = dir; touring = false; syncTourBtn(); };
  const off = () => { if (walkDir === dir) walkDir = 0; };
  btn.addEventListener("pointerdown", on);
  btn.addEventListener("pointerup", off);
  btn.addEventListener("pointerleave", off);
  btn.addEventListener("pointercancel", off);
}
bindHold("walkForwardBtn", 1);
bindHold("walkBackBtn", -1);

const tourBtn = document.getElementById("tourBtn");
function syncTourBtn() {
  tourBtn.classList.toggle("playing", touring);
  tourBtn.querySelector(".material-icons").textContent = touring ? "pause" : "play_arrow";
}
tourBtn.addEventListener("click", () => { touring = !touring; syncTourBtn(); });

window.addEventListener("keydown", e => keys.add(e.key.toLowerCase()));
window.addEventListener("keyup", e => keys.delete(e.key.toLowerCase()));

function moveForward(dist) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  camera.position.x += -sin * dist;
  camera.position.z += -cos * dist;
  camera.position.x = Math.max(-5.4, Math.min(5.4, camera.position.x));
  camera.position.z = Math.max(-hallLength + 10.5, Math.min(4.6, camera.position.z));
}

/* ---------- picking ---------- */
const raycaster = new THREE.Raycaster();
function pickPainting(clientX, clientY) {
  const ndc = new THREE.Vector2(
    (clientX / window.innerWidth) * 2 - 1,
    -(clientY / window.innerHeight) * 2 + 1
  );
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObjects(paintings, false)[0];
  if (!hit) { cardEl.hidden = true; return; }
  const item = hit.object.userData.item;
  cardTitle.textContent = String(item.title || "خلفية");
  cardCategory.textContent =
    CATEGORY_LABELS[String(item.category || "").toLowerCase()] || item.category || "مختارات";
  cardOpen.href = "wallpaper.html?id=" + encodeURIComponent(item.id);
  cardOpen.onclick = () => {
    try { localStorage.setItem("selectedWallpaper", String(item.id)); } catch (_) {}
  };
  cardEl.hidden = false;
}
document.getElementById("artworkClose").addEventListener("click", () => { cardEl.hidden = true; });

/* ---------- render loop with gentle head-bob ---------- */
const clock = new THREE.Clock();
let bobPhase = 0;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  let speed = 0;
  if (walkDir) speed = walkDir * 3.4;
  if (keys.has("w") || keys.has("arrowup")) speed = 3.4;
  if (keys.has("s") || keys.has("arrowdown")) speed = -3.4;
  if (keys.has("a") || keys.has("arrowleft")) targetYaw += dt * 1.5;
  if (keys.has("d") || keys.has("arrowright")) targetYaw -= dt * 1.5;
  if (touring) {
    speed = 1.5;
    targetYaw += Math.sin(clock.elapsedTime * 0.35) * dt * 0.55; // look side to side
    if (camera.position.z <= -hallLength + 11) { touring = false; syncTourBtn(); }
  }
  // damped velocity + look for buttery movement
  smoothSpeed += (speed - smoothSpeed) * Math.min(1, dt * 7);
  if (Math.abs(smoothSpeed) > 0.01) {
    moveForward(smoothSpeed * dt);
    bobPhase += dt * Math.abs(smoothSpeed) * 2.1;
  }
  const lookBlend = Math.min(1, dt * 14);
  yaw += (targetYaw - yaw) * lookBlend;
  pitch += (targetPitch - pitch) * lookBlend;
  camera.position.y = EYE + (Math.abs(smoothSpeed) > 0.05 ? Math.sin(bobPhase) * 0.03 : 0);
  camera.rotation.order = "YXZ";
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
  renderer.render(scene, camera);
}
animate();
init();
