// Drifting line-drawn mountain ridges, a nod to the old Canazei photo.
// Purely decorative: if WebGL or the CDN is unavailable, the page is complete without it.
import * as THREE from 'three';

const canvas = document.getElementById('terrain');
const wrap = canvas?.parentElement;

const ROWS = 44;       // ridge lines, front to back
const COLS = 140;      // points per line
const WIDTH = 44;      // world units across
const DEPTH = 30;      // world units deep
const SPEED = 0.6;     // world units per second

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const darkMode = matchMedia('(prefers-color-scheme: dark)');

function height(x, z) {
  // Ridged sine "noise": sharp crests, soft valleys.
  let y = 0;
  let amp = 1;
  let freq = 0.11;
  for (let i = 0; i < 4; i++) {
    const s = Math.sin(x * freq + i * 1.7) * Math.cos(z * freq * 0.83 + i * 2.9)
      + 0.5 * Math.sin((x + z) * freq * 0.61 + i);
    y += amp * (1 - Math.abs(s * 0.67));
    amp *= 0.48;
    freq *= 2.07;
  }
  // Keep a gentle valley through the centre so peaks frame the view.
  const valley = 0.3 + 0.7 * Math.min(1, Math.abs(x) / 9);
  return Math.pow(y, 2.2) * 0.55 * valley;
}

function cssColor(name) {
  return new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
}

function start() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    return; // no WebGL: leave the space empty
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 2.6, 9);
  camera.lookAt(0, 2.4, -12);

  const material = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.85 });
  scene.fog = new THREE.Fog(0xffffff, 8, DEPTH + 6);

  // Each ridge is a line plus a background-coloured fill beneath it, so nearer
  // ridges hide the ones behind them (like a pen drawing of a mountain range).
  const fillMaterial = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  const index = [];
  for (let c = 0; c < COLS - 1; c++) {
    const a = c * 2, b = a + 1, d = a + 2, e = a + 3;
    index.push(a, b, d, b, e, d);
  }

  const spacing = DEPTH / ROWS;
  const lines = [];
  const fills = [];
  for (let r = 0; r < ROWS; r++) {
    const positions = new Float32Array(COLS * 3);
    for (let c = 0; c < COLS; c++) positions[c * 3] = (c / (COLS - 1) - 0.5) * WIDTH;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const line = new THREE.Line(geometry, material);
    line.renderOrder = 1;
    scene.add(line);
    lines.push(line);

    const fillPos = new Float32Array(COLS * 2 * 3);
    for (let c = 0; c < COLS; c++) {
      fillPos[c * 6] = fillPos[c * 6 + 3] = positions[c * 3];
      fillPos[c * 6 + 4] = -4; // bottom edge
    }
    const fillGeo = new THREE.BufferGeometry();
    fillGeo.setAttribute('position', new THREE.BufferAttribute(fillPos, 3));
    fillGeo.setIndex(index);
    const fill = new THREE.Mesh(fillGeo, fillMaterial);
    scene.add(fill);
    fills.push(fill);
  }

  function applyColors() {
    material.color = cssColor('--accent');
    fillMaterial.color = cssColor('--bg');
    scene.fog.color = cssColor('--bg');
  }

  function update(t) {
    const travel = t * SPEED;
    const shift = travel % spacing;
    for (let r = 0; r < ROWS; r++) {
      const z = 6 - r * spacing + shift;            // screen-space position of this row
      const worldZ = z - travel;                    // position in the terrain
      // Peaks grow with distance: gentle foothills up front, a range at the back.
      const far = Math.min(1, Math.max(0, (6 - z) / DEPTH));
      const scale = 0.2 + 3.6 * Math.pow(far, 1.3);
      const pos = lines[r].geometry.attributes.position;
      const fill = fills[r].geometry.attributes.position;
      for (let c = 0; c < COLS; c++) {
        const x = pos.array[c * 3];
        const y = height(x, worldZ) * scale;
        pos.array[c * 3 + 1] = y;
        pos.array[c * 3 + 2] = z;
        fill.array[c * 6 + 1] = y;
        fill.array[c * 6 + 2] = fill.array[c * 6 + 5] = z;
      }
      pos.needsUpdate = true;
      fill.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = wrap;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  let visible = true;
  let frame = 0;
  let elapsed = 0;
  let last = 0;

  function loop(now) {
    elapsed += Math.min((now - last) / 1000, 0.1);
    last = now;
    update(elapsed);
    frame = requestAnimationFrame(loop);
  }

  function sync() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (visible && !document.hidden && !reduceMotion.matches) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    } else {
      update(elapsed); // single still frame
    }
  }

  new ResizeObserver(() => { resize(); if (!frame) update(elapsed); }).observe(wrap);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(wrap);
  document.addEventListener('visibilitychange', sync);
  reduceMotion.addEventListener('change', sync);
  const recolor = () => { applyColors(); if (!frame) update(elapsed); };
  darkMode.addEventListener('change', recolor);
  // The page's light/dark toggle sets data-theme on <html>.
  new MutationObserver(recolor).observe(document.documentElement, { attributeFilter: ['data-theme'] });

  applyColors();
  resize();
  sync();
  wrap.classList.add('ready');
}

if (canvas && wrap) start();
