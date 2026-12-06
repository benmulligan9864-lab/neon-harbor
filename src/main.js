import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { OrganicGrid, mulberry32 } from './grid.js';
import { City, LEVEL_H, BASE_Y, MAX_LEVEL } from './builder.js';
import { THEME_KEYS } from './themes.js';
import { AudioFX } from './audio.js';
import { createWater, createSky, createRain, Steam, Traffic, TIME_PRESETS } from './atmosphere.js';

// ------------------------------------------------------------- renderer
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x07060f, 0.017);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(neonEnvironment(), 0.02).texture;

// A dark 'city at night' environment: black-blue dome with a few neon panels,
// so glass and metal pick up coloured streaks instead of a bright studio.
function neonEnvironment() {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 8),
    new THREE.MeshBasicMaterial({ color: 0x06070d, side: THREE.BackSide })));
  const panels = [
    [0xff2fa8, 3, [-30, 6, -20], [14, 3]], [0x00e5ff, 3, [28, 10, 18], [10, 4]],
    [0xffb347, 2, [10, 4, -32], [18, 2]], [0x4a6aff, 1.2, [0, 40, 0], [40, 40]],
    [0xff3b3b, 2, [-24, 14, 26], [6, 10]],
  ];
  for (const [c, i, p, sz] of panels) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sz[0], sz[1]),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
    m.position.set(...p);
    m.lookAt(0, 0, 0);
    env.add(m);
  }
  return env;
}

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 900);
camera.position.set(34, 26, 40);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 3, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 6;
controls.maxDistance = 110;
controls.maxPolarAngle = Math.PI * 0.49;
controls.screenSpacePanning = false;
controls.zoomSpeed = 0.8;

// ---------------------------------------------------------------- light
const hemi = new THREE.HemisphereLight(0x3a3a7a, 0x0a0a10, 0.55);
const sun = new THREE.DirectionalLight(0x6a7aff, 0.35);
sun.position.set(-20, 40, -10);
scene.add(hemi, sun);
// coloured fill lights near the water to tint the wet surroundings
const fillA = new THREE.PointLight(0xff2fa8, 14, 40, 2);
fillA.position.set(-10, 4, 8);
const fillB = new THREE.PointLight(0x00e5ff, 14, 40, 2);
fillB.position.set(12, 5, -8);
scene.add(fillA, fillB);

// ----------------------------------------------------------- world
const grid = new OrganicGrid({ radius: 7, spacing: 4.2, seed: 2077 });
const sky = createSky(scene);
const water = createWater(scene);
const rain = createRain(scene);
const steam = new Steam(scene);
const traffic = new Traffic(scene);
const city = new City(scene, grid);
const audio = new AudioFX();

// faint grid lines on the water
{
  const pts = [];
  for (const [a, b] of grid.edges()) pts.push(a[0], 0.03, a[1], b[0], 0.03, b[1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({
    color: 0x00e5ff, transparent: true, opacity: 0.07, depthWrite: false,
  }));
  scene.add(lines);
}

// hover preview + placement pulse
function makePrism(color, opacity) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24 * 3), 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({
    color, transparent: true, opacity, depthTest: false, toneMapped: false,
  }));
  m.renderOrder = 10;
  m.frustumCulled = false;
  m.visible = false;
  scene.add(m);
  return m;
}
const hover = makePrism(new THREE.Color(0x00e5ff).multiplyScalar(2.2), 0.95);
const pulse = makePrism(new THREE.Color(0xffffff).multiplyScalar(2.5), 1);
let pulseT = 1;

function setPrism(obj, cell, level, grow = 0) {
  const c = grid.cells[cell];
  const y0 = level === 0 ? 0.02 : BASE_Y + level * LEVEL_H;
  const y1 = BASE_Y + (level + 1) * LEVEL_H;
  const P = c.poly.map((p) => [c.cx + (p[0] - c.cx) * (1 + grow), c.cz + (p[1] - c.cz) * (1 + grow)]);
  const arr = obj.geometry.attributes.position.array;
  let i = 0;
  const put = (x, y, z) => { arr[i++] = x; arr[i++] = y; arr[i++] = z; };
  for (let k = 0; k < 4; k++) {
    const a = P[k], b = P[(k + 1) % 4];
    put(a[0], y0, a[1]); put(b[0], y0, b[1]);
    put(a[0], y1, a[1]); put(b[0], y1, b[1]);
    put(a[0], y0, a[1]); put(a[0], y1, a[1]);
  }
  obj.geometry.attributes.position.needsUpdate = true;
  obj.visible = true;
}

// -------------------------------------------------------- post process
const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.9, 0.4, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ------------------------------------------------------- time of day
const live = {}; // current interpolated values
let target = TIME_PRESETS.midnight;
let currentTime = 'midnight';
const COLOR_KEYS = ['fog', 'skyTop', 'skyHorizon', 'sun', 'hemiSky', 'hemiGround', 'dirColor', 'waterTint'];
const NUM_KEYS = ['fogDensity', 'hemiI', 'dirI', 'exposure', 'bloom', 'glow', 'rain', 'reflect'];
function initLive(p) {
  for (const k of COLOR_KEYS) live[k] = new THREE.Color(p[k]);
  for (const k of NUM_KEYS) live[k] = p[k];
  live.sunDir = new THREE.Vector3(...p.sunDir).normalize();
  live.dirPos = new THREE.Vector3(...p.dirPos);
}
initLive(target);
const _c = new THREE.Color();
function stepTime(dt) {
  const k = 1 - Math.exp(-dt * 2.2);
  for (const key of COLOR_KEYS) live[key].lerp(_c.setHex(target[key]), k);
  for (const key of NUM_KEYS) live[key] += (target[key] - live[key]) * k;
  live.sunDir.lerp(new THREE.Vector3(...target.sunDir).normalize(), k);
  live.dirPos.lerp(new THREE.Vector3(...target.dirPos), k);

  scene.fog.color.copy(live.fog);
  scene.fog.density = live.fogDensity;
  sky.material.uniforms.top.value.copy(live.skyTop);
  sky.material.uniforms.horizon.value.copy(live.skyHorizon);
  sky.material.uniforms.sunColor.value.copy(live.sun);
  sky.material.uniforms.sunDir.value.copy(live.sunDir);
  hemi.color.copy(live.hemiSky);
  hemi.groundColor.copy(live.hemiGround);
  hemi.intensity = live.hemiI;
  sun.color.copy(live.dirColor);
  sun.intensity = live.dirI;
  sun.position.copy(live.dirPos);
  renderer.toneMappingExposure = live.exposure;
  bloom.strength = live.bloom;
  city.materials.glow.color.setScalar(live.glow);
  city.materials.signs.color.setScalar(live.glow);
  rain.material.uniforms.opacity.value = live.rain;
  rain.visible = live.rain > 0.01;
  const wu = water.material.uniforms;
  wu.tint.value.copy(live.waterTint);
  wu.reflectivity.value = live.reflect;
  wu.fogColor.value.copy(live.fog);
  wu.fogDensity.value = live.fogDensity;
  const night = Math.max(0, live.glow - 0.5) * 2;
  fillA.intensity = fillB.intensity = 14 * night;
  city.materials.metal.envMapIntensity = 1.0 + (1 - night) * 2.5;
  city.materials.rough.envMapIntensity = 0.6 + (1 - night) * 2.0;
}

function setTime(name) {
  if (!TIME_PRESETS[name]) return;
  currentTime = name;
  target = TIME_PRESETS[name];
  audio.setRainLevel(target.rain / 0.28);
  document.querySelectorAll('#time-buttons button').forEach((b) => b.classList.toggle('active', b.dataset.time === name));
}

// ---------------------------------------------------------- city state
let theme = 'kabuki';
const statBlocks = document.getElementById('stat-blocks');
const SAVE_KEY = 'neon-harbor-city-v1';

function commit() {
  city.rebuild();
  steam.setVents(city.vents);
  statBlocks.textContent = city.count;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(city.serialize())); } catch (e) { /* storage unavailable */ }
}

function generateCity(seed = Date.now()) {
  city.clear();
  const rnd = mulberry32(seed);
  const s1 = rnd() * 10, s2 = rnd() * 10, s3 = rnd() * 10;
  const ext = grid.extent;
  const heights = new Map();
  const rot = rnd() * Math.PI * 2;
  for (const c of grid.cells) {
    const d = Math.hypot(c.cx, c.cz);
    if (d > ext * 0.78) continue;
    const occ = Math.sin(c.cx * 0.23 + s1) * Math.sin(c.cz * 0.21 + s2) + Math.sin((c.cx + c.cz) * 0.11 + s3) * 0.6;
    if (occ < -0.25 - (1 - d / ext) * 0.6 || rnd() < 0.08) continue;
    let ang = Math.atan2(c.cz, c.cx) + rot;
    ang = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let th;
    if (d < 8 + rnd() * 2) th = 'corpo';
    else th = ['kabuki', 'japantown', 'industrial'][Math.floor(ang / (Math.PI * 2 / 3))];
    const falloff = Math.max(0, 1 - d / (ext * 0.85));
    let hgt;
    if (th === 'corpo') hgt = 3 + Math.floor(rnd() * 7 * falloff + falloff * 5);
    else if (th === 'kabuki') hgt = 1 + Math.floor(rnd() * 5 * (0.4 + falloff));
    else if (th === 'japantown') hgt = 1 + Math.floor(rnd() * 3 * (0.5 + falloff));
    else hgt = 1 + Math.floor(rnd() * 3);
    hgt = Math.min(hgt, MAX_LEVEL);
    heights.set(c.id, hgt);
    for (let l = 0; l < hgt; l++) city.add(c.id, l, th);
  }
  // skybridges: fill empty columns between tall neighbours
  for (const c of grid.cells) {
    if (heights.has(c.id)) continue;
    const tall = c.neighbors.filter((n) => n >= 0 && (heights.get(n) || 0) >= 4);
    if (tall.length >= 2 && rnd() < 0.6) {
      const lvl = 2 + Math.floor(rnd() * (Math.min(...tall.map((n) => heights.get(n))) - 2));
      const nb = city.get(tall[0], 0);
      city.add(c.id, lvl, nb ? nb.theme : 'corpo');
    }
  }
  commit();
}

// ------------------------------------------------------------- input
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let lastPick = null;
let pointerDirty = false;
let pointerInside = false;
let down = null;

function updatePick() {
  raycaster.setFromCamera(ndc, camera);
  lastPick = city.pick(raycaster);
  if (lastPick && city.canPlace(lastPick.place)) setPrism(hover, lastPick.place.cell, lastPick.place.level);
  else hover.visible = false;
}

canvas.addEventListener('pointermove', (e) => {
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  pointerDirty = true;
  pointerInside = true;
});
canvas.addEventListener('pointerleave', () => { pointerInside = false; hover.visible = false; });
canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, t: performance.now(), b: e.button };
});
canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const quick = performance.now() - down.t < 450;
  const btn = down.b;
  down = null;
  if (moved > 6 || !quick) return;
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  updatePick();
  if (!lastPick) return;
  if (btn === 0) {
    const t = lastPick.place;
    if (city.canPlace(t) && city.add(t.cell, t.level, theme)) {
      commit();
      audio.place(t.level);
      setPrism(pulse, t.cell, t.level, 0.02);
      pulseT = 0;
    }
  } else if (btn === 2) {
    const r = lastPick.remove;
    if (r && city.remove(r.cell, r.level)) {
      commit();
      audio.remove();
      setPrism(pulse, r.cell, r.level, 0.02);
      pulseT = 0;
    }
  }
  pointerDirty = true;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// --------------------------------------------------------------- HUD
const hud = document.getElementById('hud');
const btnShow = document.getElementById('btn-show');
const btnAudio = document.getElementById('btn-audio');

function setTheme(t) {
  theme = t;
  document.querySelectorAll('#palette button').forEach((b) => b.classList.toggle('active', b.dataset.theme === t));
}
function toggleHud(force) {
  const hide = force ?? !hud.classList.contains('hidden');
  hud.classList.toggle('hidden', hide);
  btnShow.hidden = !hide;
}
function toggleAudio() {
  const on = audio.toggleAmbient();
  audio.setRainLevel(target.rain / 0.28);
  btnAudio.textContent = on ? '♪ Audio: on' : '♪ Audio: off';
  btnAudio.classList.toggle('active', on);
}

document.querySelectorAll('#palette button').forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.theme)));
document.querySelectorAll('#time-buttons button').forEach((b) => b.addEventListener('click', () => setTime(b.dataset.time)));
btnAudio.addEventListener('click', toggleAudio);
document.getElementById('btn-hide').addEventListener('click', () => toggleHud(true));
btnShow.addEventListener('click', () => toggleHud(false));
document.getElementById('btn-random').addEventListener('click', () => { generateCity(); audio.place(4); });
document.getElementById('btn-clear').addEventListener('click', () => { city.clear(); commit(); audio.remove(); });

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k >= '1' && k <= '4') setTheme(THEME_KEYS[Number(k) - 1]);
  else if (k === 'h') toggleHud();
  else if (k === 'm') toggleAudio();
  else if (k === 't') {
    const names = Object.keys(TIME_PRESETS);
    setTime(names[(names.indexOf(currentTime) + 1) % names.length]);
  }
});

window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  water.getRenderTarget().setSize(Math.floor(w * 0.5), Math.floor(h * 0.5));
});

// --------------------------------------------------------------- boot
let restored = false;
try {
  const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
  if (Array.isArray(saved) && saved.length) { city.load(saved); commit(); restored = true; }
} catch (e) { /* ignore */ }
if (!restored) generateCity(2077);

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
const fpsEl = document.getElementById('stat-fps');
let frames = 0, fpsTime = 0;

function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);
  const t = clock.elapsedTime;

  controls.update();
  stepTime(dt);
  if (pointerDirty && pointerInside && !down) { updatePick(); pointerDirty = false; }

  rain.material.uniforms.time.value = t;
  rain.material.uniforms.center.value.copy(controls.target);
  steam.mat.uniforms.time.value = t;
  steam.mat.uniforms.scale.value = window.innerHeight * 0.5;
  water.material.uniforms.time.value = t;
  traffic.update(t);
  city.materials.holo.opacity = 0.3 + Math.sin(t * 3.1) * 0.05 + (Math.random() < 0.02 ? -0.3 : 0);

  if (pulseT < 1) {
    pulseT = Math.min(1, pulseT + dt * 2.5);
    pulse.material.opacity = 1 - pulseT;
    pulse.visible = pulseT < 1;
  }

  composer.render();

  frames++; fpsTime += dt;
  if (fpsTime > 0.5) { fpsEl.textContent = Math.round(frames / fpsTime); frames = 0; fpsTime = 0; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
const bootEl = document.getElementById('boot');
bootEl.classList.add('done');
setTimeout(() => bootEl.remove(), 800);

// debugging handle
window.__neon = { city, grid, camera, controls, scene, renderer, bloom };
