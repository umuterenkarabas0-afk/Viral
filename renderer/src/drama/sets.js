// Dram dizisi mekânları. Her mekân: { group, spots{ad:{pos,rot}}, anchors{ad:Vector3}, mood, update(t), exterior }.
// Odalar "film seti" gibi kurulur: duvarlar içe bakan tek yüzlü düzlemler (kamera duvarın arkasından da çekebilir).
import * as THREE from 'three';
import { Reflector } from '/node_modules/three/examples/jsm/objects/Reflector.js';

const C = (c) => new THREE.Color(c);
const M = (c, r = 0.8, m = 0, x = {}) => new THREE.MeshStandardMaterial({ color: C(c), roughness: r, metalness: m, ...x });
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function box(w, h, d, mat, x = 0, y = 0, z = 0, parent = null, cast = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true;
  if (parent) parent.add(m); return m;
}
function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, parent = null, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m); return m;
}
function canvasTex(w, h, draw, repeat = null) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ------------------------------------------------------------------ dokular
const TEX = {};
function tiles(color, grout, n = 8, key = '') {
  const k = 'tiles' + color + grout + n + key; if (TEX[k]) return TEX[k];
  return (TEX[k] = canvasTex(512, 512, (x, w, h) => {
    const r = rng(7); x.fillStyle = grout; x.fillRect(0, 0, w, h);
    const s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const c = C(color).multiplyScalar(0.93 + r() * 0.12); x.fillStyle = '#' + c.getHexString(); x.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
  }, [1, 1]));
}
function wood(color, key = '') {
  const k = 'wood' + color + key; if (TEX[k]) return TEX[k];
  return (TEX[k] = canvasTex(512, 512, (x, w, h) => {
    const r = rng(3); const base = C(color);
    for (let i = 0; i < 8; i++) {
      const c = base.clone().multiplyScalar(0.85 + r() * 0.25); x.fillStyle = '#' + c.getHexString(); x.fillRect(0, i * h / 8, w, h / 8 - 2);
      x.strokeStyle = 'rgba(0,0,0,0.12)'; for (let k2 = 0; k2 < 6; k2++) { x.beginPath(); const y = i * h / 8 + r() * h / 8; x.moveTo(0, y); x.bezierCurveTo(w * 0.3, y + 4, w * 0.6, y - 4, w, y + 2); x.stroke(); }
    }
  }, [1, 1]));
}
function plaster(color, key = '') {
  const k = 'pl' + color + key; if (TEX[k]) return TEX[k];
  return (TEX[k] = canvasTex(256, 256, (x, w, h) => {
    const r = rng(11); x.fillStyle = color; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) { x.fillStyle = `rgba(${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},0.025)`; x.fillRect(r() * w, r() * h, 2, 2); }
  }, [3, 3]));
}
function asphalt(key = '') {
  const k = 'asph' + key; if (TEX[k]) return TEX[k];
  return (TEX[k] = canvasTex(512, 512, (x, w, h) => {
    const r = rng(5); x.fillStyle = '#1b1d21'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const g = 20 + r() * 40; x.fillStyle = `rgb(${g},${g},${g + 4})`; x.fillRect(r() * w, r() * h, 1.5, 1.5); }
  }, [6, 6]));
}

// ------------------------------------------------------------------ oda kiti
function room(g, { w = 4, d = 4, h = 2.7, wall = '#9fb3ad', floor = null, floorMat = null, ceil = '#d9d9d4', wallMat = null, back = true, left = true, right = true, front = false }) {
  const wm = wallMat || M(wall, 0.92, 0, { map: plaster(wall) });
  const add = (geo, mat, pos, rotY = 0, rotX = 0) => { const m = new THREE.Mesh(geo, mat); m.position.copy(pos); m.rotation.set(rotX, rotY, 0); m.receiveShadow = true; g.add(m); return m; };
  const fm = floorMat || M(floor || '#7a7f80', 0.75);
  add(new THREE.PlaneGeometry(w, d), fm, V(0, 0, 0), 0, -Math.PI / 2);
  if (ceil) add(new THREE.PlaneGeometry(w, d), M(ceil, 0.95), V(0, h, 0), 0, Math.PI / 2);
  if (back) add(new THREE.PlaneGeometry(w, h), wm, V(0, h / 2, -d / 2));
  if (front) add(new THREE.PlaneGeometry(w, h), wm, V(0, h / 2, d / 2), Math.PI);
  if (left) add(new THREE.PlaneGeometry(d, h), wm, V(-w / 2, h / 2, 0), Math.PI / 2);
  if (right) add(new THREE.PlaneGeometry(d, h), wm, V(w / 2, h / 2, 0), -Math.PI / 2);
  return { w, d, h, wm };
}

function door(g, { x = 0, z = 0, rotY = 0, w = 0.9, h = 2.05, color = '#d8d2c6', open = 0.0 }) {
  const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = rotY; g.add(grp);
  const fr = M('#cfc8bb', 0.6);
  box(0.06, h + 0.06, 0.12, fr, -w / 2 - 0.03, h / 2, 0, grp); box(0.06, h + 0.06, 0.12, fr, w / 2 + 0.03, h / 2, 0, grp); box(w + 0.12, 0.06, 0.12, fr, 0, h + 0.03, 0, grp);
  const hinge = new THREE.Group(); hinge.position.set(-w / 2, 0, 0); grp.add(hinge);
  const panel = box(w, h, 0.04, M(color, 0.55), w / 2, h / 2, 0, hinge);
  box(0.12, 0.025, 0.04, M('#b9b3a8', 0.3, 0.8), w - 0.1, 1.02, 0.04, hinge);
  hinge.rotation.y = -open * 1.4;
  // aralıktan sızan koridor ışığı
  return { grp, hinge, setOpen: (o) => { hinge.rotation.y = -o * 1.4; } };
}

// ------------------------------------------------------------------ dekor
function mirrorProp(g, { x = 0, y = 1.45, z = 0, w = 0.62, h = 0.82, fog = 0.85, wipe = true }) {
  const grp = new THREE.Group(); grp.position.set(x, y, z); g.add(grp);
  const fm = M('#d9d7d2', 0.4, 0.3);
  box(w + 0.06, 0.03, 0.03, fm, 0, h / 2 + 0.015, 0, grp, false); box(w + 0.06, 0.03, 0.03, fm, 0, -h / 2 - 0.015, 0, grp, false);
  box(0.03, h, 0.03, fm, -w / 2 - 0.015, 0, 0, grp, false); box(0.03, h, 0.03, fm, w / 2 + 0.015, 0, 0, grp, false);
  const mir = new Reflector(new THREE.PlaneGeometry(w, h), { textureWidth: 640, textureHeight: 840, color: 0xb9c3c4, clipBias: 0.003 });
  mir.position.z = 0.002; grp.add(mir);
  // buğu: elle silinmiş eğik bir şerit dışında yarı saydam (alfa piksel piksel hesaplanır)
  const fogT = canvasTex(256, 340, (cx, W, H) => {
    const r = rng(13);
    const im = cx.createImageData(W, H);
    for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
      const u = (xx - W / 2) / (W * 0.5), v = (yy - H * 0.44) / (H * 0.075);
      const ru = u, rv = v - u * 1.1;
      const d = Math.sqrt(ru * ru * 0.95 + rv * rv);
      const wiped = wipe ? Math.min(1, Math.max(0, (Math.abs(rv) - 0.75) / 0.5 + Math.max(0, Math.abs(ru) - 0.85) * 3)) : 1;
      const n = r() * 0.08;
      const a = (fog + n) * wiped;
      const i = (yy * W + xx) * 4;
      im.data[i] = 212; im.data[i + 1] = 222; im.data[i + 2] = 224; im.data[i + 3] = Math.round(255 * Math.min(1, a));
    }
    cx.putImageData(im, 0, 0);
    for (let i = 0; i < 18; i++) { cx.strokeStyle = 'rgba(200,212,214,0.55)'; cx.lineWidth = 1.5; cx.beginPath(); const xx = W * 0.1 + r() * W * 0.8; const y0 = H * (0.56 + r() * 0.05); cx.moveTo(xx, y0); cx.lineTo(xx + (r() - 0.5) * 5, y0 + H * (0.05 + r() * 0.2)); cx.stroke(); }
  });
  const fp = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: fogT, transparent: true, roughness: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  fp.position.z = 0.006; grp.add(fp);
  return { grp, mirror: mir };
}
function sinkProp(g, { x = 0, z = 0 }) {
  const grp = new THREE.Group(); grp.position.set(x, 0, z); g.add(grp);
  const por = M('#f1f0ec', 0.18, 0.05);
  box(0.6, 0.16, 0.42, por, 0, 0.84, 0, grp); cyl(0.07, 0.09, 0.7, por, 0, 0.42, -0.06, grp);
  const tap = M('#cfd3d6', 0.2, 1.0); cyl(0.015, 0.015, 0.14, tap, 0, 1.0, -0.16, grp); box(0.03, 0.03, 0.12, tap, 0, 1.06, -0.1, grp);
  return grp;
}
function bedProp(g, { x = 0, z = 0, rotY = 0 }) {
  const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = rotY; g.add(grp);
  const metal = M('#c9ced2', 0.35, 0.7);
  box(0.95, 0.06, 2.0, metal, 0, 0.55, 0, grp);
  for (const sx of [-0.45, 0.45]) for (const sz of [-0.95, 0.95]) cyl(0.02, 0.02, 0.55, metal, sx, 0.27, sz, grp, 8);
  box(0.92, 0.16, 1.95, M('#e9ecec', 0.9), 0, 0.66, 0, grp);
  box(0.92, 0.6, 0.04, metal, 0, 0.9, -1.0, grp);
  const blanket = box(0.96, 0.05, 1.2, M('#9fc0c6', 0.95), 0, 0.76, 0.35, grp);
  const pillow = box(0.6, 0.07, 0.38, M('#f4f4f2', 0.95), 0, 0.775, -0.74, grp);
  return { grp, top: 0.74 };
}
function ecgTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const draw = (time, flat = false) => {
    const x = c.getContext('2d'); x.fillStyle = '#04130c'; x.fillRect(0, 0, 256, 160);
    x.strokeStyle = 'rgba(40,120,70,0.25)'; for (let i = 0; i < 256; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 160); x.stroke(); }
    x.strokeStyle = '#3dff7a'; x.lineWidth = 3; x.shadowColor = '#3dff7a'; x.shadowBlur = 8; x.beginPath();
    for (let i = 0; i <= 256; i += 2) {
      const ph = ((i / 256) * 2.2 + time * 1.1) % 1;
      let y = 0;
      if (!flat) { if (ph > 0.4 && ph < 0.44) y = -48 * Math.sin((ph - 0.4) / 0.04 * Math.PI); else if (ph > 0.44 && ph < 0.47) y = 18 * Math.sin((ph - 0.44) / 0.03 * Math.PI); else if (ph > 0.6 && ph < 0.7) y = -8 * Math.sin((ph - 0.6) / 0.1 * Math.PI); }
      const yy = 90 + y; if (i === 0) x.moveTo(i, yy); else x.lineTo(i, yy);
    }
    x.stroke(); x.shadowBlur = 0;
    x.fillStyle = '#3dff7a'; x.font = 'bold 30px monospace'; x.fillText(flat ? '0' : '72', 196, 36);
    t.needsUpdate = true;
  };
  draw(0);
  return { tex: t, draw };
}
function monitorProp(g, { x = 0, y = 1.5, z = 0, rotY = 0 }) {
  const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = rotY; g.add(grp);
  box(0.42, 0.3, 0.14, M('#d4d6d6', 0.5), 0, 0, 0, grp);
  const ecg = ecgTexture();
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.23), new THREE.MeshBasicMaterial({ map: ecg.tex, toneMapped: false }));
  scr.position.z = 0.071; grp.add(scr);
  const glow = new THREE.PointLight('#3dff7a', 0.35, 1.6, 2); glow.position.set(0, 0, 0.25); grp.add(glow);
  cyl(0.015, 0.015, 1.2, M('#bfc3c6', 0.3, 0.8), 0, -0.75, -0.05, grp, 8);
  return { grp, ecg, flat: false };
}
function tvProp(g, { x = 0, y = 2.0, z = 0, rotY = 0, w = 0.9 }, imageTex) {
  const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = rotY; g.add(grp);
  box(w + 0.04, w * 0.58 + 0.04, 0.05, M('#0d0d0f', 0.3, 0.4), 0, 0, 0, grp);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.56), new THREE.MeshBasicMaterial({ map: imageTex, toneMapped: false }));
  scr.position.z = 0.027; grp.add(scr);
  const glow = new THREE.RectAreaLight ? new THREE.PointLight('#9cc0ff', 0.9, 4, 2) : null; if (glow) { glow.position.set(0, -0.2, 0.6); grp.add(glow); }
  return { grp, screen: scr };
}
function newsTexture(portraitCanvas) {
  return canvasTex(640, 360, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#0c2a55'); gr.addColorStop(1, '#071731'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    if (portraitCanvas) x.drawImage(portraitCanvas, w * 0.52, h * 0.08, h * 0.62, h * 0.74);
    x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(w * 0.05, h * 0.2, w * 0.4, h * 0.05); x.fillRect(w * 0.05, h * 0.3, w * 0.32, h * 0.05);
    x.fillStyle = '#c8102e'; x.fillRect(0, h * 0.78, w, h * 0.12); x.fillStyle = '#ffffff'; x.fillRect(0, h * 0.9, w, h * 0.1);
    x.fillStyle = 'rgba(255,255,255,0.85)'; for (let i = 0; i < 9; i++) x.fillRect(w * 0.04 + i * w * 0.1, h * 0.82, w * 0.07, h * 0.04);
    x.fillStyle = 'rgba(20,20,20,0.6)'; for (let i = 0; i < 12; i++) x.fillRect(w * 0.03 + i * w * 0.08, h * 0.93, w * 0.06, h * 0.035);
  });
}
function chairRow(g, { x = 0, z = 0, rotY = 0, n = 3 }) {
  const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = rotY; g.add(grp);
  const pm = M('#2d6aa3', 0.5);
  for (let i = 0; i < n; i++) { const cx = (i - (n - 1) / 2) * 0.55; box(0.46, 0.05, 0.44, pm, cx, 0.45, 0, grp); box(0.46, 0.42, 0.05, pm, cx, 0.7, -0.2, grp); }
  box(n * 0.55, 0.04, 0.06, M('#888', 0.4, 0.8), 0, 0.3, 0, grp);
  return grp;
}
function taxi(g, { x = 0, z = 0, rotY = 0, lightsOn = true }) {
  const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = rotY; g.add(grp);
  const paint = M('#f2c200', 0.35, 0.3), glass = M('#1b2430', 0.1, 0.6), black = M('#111', 0.6), chrome = M('#cfcfcf', 0.2, 1);
  box(1.8, 0.62, 4.4, paint, 0, 0.62, 0, grp); box(1.62, 0.5, 2.3, paint, 0, 1.18, -0.15, grp);
  box(1.64, 0.42, 2.0, glass, 0, 1.18, -0.15, grp);
  box(0.5, 0.16, 0.24, M('#fff7d6', 0.3, 0, { emissive: C('#fff1b5'), emissiveIntensity: 1.2 }), 0, 1.5, 0, grp);
  for (const sx of [-0.78, 0.78]) for (const sz of [-1.35, 1.35]) { const wh = cyl(0.33, 0.33, 0.22, black, sx, 0.33, sz, grp, 20); wh.rotation.z = Math.PI / 2; }
  box(1.7, 0.12, 0.08, chrome, 0, 0.5, 2.21, grp);
  const lamps = [];
  for (const sx of [-0.6, 0.6]) {
    const l = box(0.34, 0.14, 0.05, new THREE.MeshBasicMaterial({ color: C('#fffbe8'), toneMapped: false }), sx, 0.75, 2.21, grp, false);
    lamps.push(l);
    if (lightsOn) {
      const sp = new THREE.SpotLight('#fff3d6', 60, 40, 0.42, 0.5, 1.5); sp.position.set(sx, 0.75, 2.3); sp.target.position.set(sx * 0.5, 0.0, 12); grp.add(sp); grp.add(sp.target);
    }
  }
  return grp;
}
function streetLamp(g, { x, z, color = '#ffb35c', on = true, h = 4.6 }) {
  const grp = new THREE.Group(); grp.position.set(x, 0, z); g.add(grp);
  cyl(0.06, 0.08, h, M('#2a2c30', 0.5, 0.6), 0, h / 2, 0, grp, 10);
  box(0.6, 0.06, 0.12, M('#2a2c30', 0.5, 0.6), 0.28, h, 0, grp);
  box(0.36, 0.08, 0.18, new THREE.MeshBasicMaterial({ color: C(color), toneMapped: false }), 0.5, h - 0.06, 0, grp, false);
  if (on) { const pl = new THREE.PointLight(color, 9, 14, 1.6); pl.position.set(0.5, h - 0.25, 0); grp.add(pl); }
  return grp;
}
function trafficLight(g, { x, z, rotY = 0 }) {
  const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = rotY; g.add(grp);
  cyl(0.06, 0.07, 3.2, M('#2a2c30', 0.5, 0.6), 0, 1.6, 0, grp, 10);
  box(0.3, 0.86, 0.26, M('#1a1a1c', 0.6), 0, 3.4, 0, grp);
  const red = new THREE.MeshBasicMaterial({ color: C('#ff2a1a'), toneMapped: false });
  const off = M('#2a1c1a', 0.4);
  const r = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20), red); r.position.set(0, 3.66, 0.135); grp.add(r);
  for (const yy of [3.4, 3.14]) { const o = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20), off); o.position.set(0, yy, 0.135); grp.add(o); }
  const pl = new THREE.PointLight('#ff3a22', 4, 9, 1.8); pl.position.set(0, 3.66, 0.5); grp.add(pl);
  return grp;
}
function buildingRow(g, { x0, x1, z, depth = 8, seed = 1, side = 1 }) {
  const r = rng(seed);
  let x = x0;
  while (x < x1) {
    const w = 5 + r() * 6, h = 9 + r() * 14;
    const col = C('#3c3f46').multiplyScalar(0.7 + r() * 0.5);
    const b = box(w, h, depth, M('#' + col.getHexString(), 0.9), x + w / 2, h / 2, z + side * depth / 2, g, false);
    // pencereler
    const win = new THREE.MeshBasicMaterial({ color: C('#ffcf86'), toneMapped: false });
    const dark = M('#14161a', 0.5);
    for (let fy = 2.5; fy < h - 1; fy += 3) for (let fx = x + 1; fx < x + w - 1; fx += 1.8) {
      const lit = r() < 0.28;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.3), lit ? win : dark);
      p.position.set(fx + 0.4, fy, z - side * 0.01); p.rotation.y = side > 0 ? Math.PI : 0; g.add(p);
    }
    x += w + 0.2;
  }
}
function rain(g, { area = 14, count = 1400, h = 9, seed = 4 }) {
  const r = rng(seed);
  const pos = new Float32Array(count * 6);
  const base = [];
  for (let i = 0; i < count; i++) { base.push([(r() - 0.5) * area, r() * h, (r() - 0.5) * area, 0.6 + r() * 0.5]); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: C('#9fb4c8'), transparent: true, opacity: 0.35 }));
  lines.frustumCulled = false; g.add(lines);
  return {
    update(t) {
      for (let i = 0; i < count; i++) {
        const [x, y0, z, sp] = base[i];
        const y = ((y0 - t * 9 * sp) % h + h) % h;
        pos.set([x, y, z, x - 0.02, y - 0.32, z], i * 6);
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ portre (TV / telefon / dosya fotoğrafı)
export function renderPortrait(renderer, Human, EXPR, id, expr = 'soft_smile', bg = '#2c4a73', size = 384) {
  const sc = new THREE.Scene(); sc.background = C(bg);
  sc.add(new THREE.HemisphereLight('#ffffff', '#445566', 1.0));
  const k = new THREE.DirectionalLight('#fff1e0', 2.2); k.position.set(1.5, 2, 3); sc.add(k);
  const h = new Human(id, null, 3); sc.add(h.group); h.update(1.0, 'stand', EXPR[expr] || {});
  const f = h.anchor('face');
  const cam = new THREE.PerspectiveCamera(20, 0.84, 0.05, 20); cam.position.set(f.x + 0.12, f.y + 0.03, f.z + 1.35); cam.lookAt(f.x, f.y - 0.06, f.z);
  const rt = new THREE.WebGLRenderTarget(Math.round(size * 0.84), size, { colorSpace: THREE.SRGBColorSpace });
  const prevT = renderer.getRenderTarget(), tm = renderer.toneMapping;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setRenderTarget(rt); renderer.render(sc, cam);
  const px = new Uint8Array(rt.width * rt.height * 4); renderer.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, px);
  renderer.setRenderTarget(prevT); renderer.toneMapping = tm;
  const c = document.createElement('canvas'); c.width = rt.width; c.height = rt.height; const x = c.getContext('2d');
  const im = x.createImageData(rt.width, rt.height);
  for (let yy = 0; yy < rt.height; yy++) im.data.set(px.subarray((rt.height - 1 - yy) * rt.width * 4, (rt.height - yy) * rt.width * 4), yy * rt.width * 4);
  x.putImageData(im, 0, 0);
  return c;
}

// ------------------------------------------------------------------ mekânlar
export function buildLocation(name, ctx) {
  const g = new THREE.Group(); g.visible = false;
  const S = { name, group: g, spots: {}, anchors: {}, exterior: false, mood: {}, updates: [], props: {} };
  const spot = (n, x, z, rot = 0, y = 0) => { S.spots[n] = { pos: V(x, y, z), rot }; };
  const light = (L, x, y, z, target = null) => { L.position.set(x, y, z); g.add(L); if (target && L.target) { L.target.position.copy(target); g.add(L.target); } return L; };
  const shadowed = (L, size = 1024) => { L.castShadow = true; L.shadow.mapSize.set(size, size); L.shadow.bias = -0.0005; L.shadow.normalBias = 0.02; return L; };

  switch (name) {
    case 'hastane_banyo': {
      room(g, { w: 2.4, d: 2.2, h: 2.5, wallMat: M('#cfe0d8', 0.35, 0, { map: tiles('#cfe0d8', '#9fb2aa', 10) }), floorMat: M('#7d8a88', 0.6, 0, { map: tiles('#8e9b98', '#5f6a68', 6, 'f') }), ceil: '#e3e6e4' });
      const mir = mirrorProp(g, { x: 0, y: 1.62, z: -1.085, fog: 0.72 });
      sinkProp(g, { x: 0, z: -0.88 });
      S.props.mirror = mir;
      S.anchors.mirror = V(0, 1.66, -1.08);
      spot('mirror', 0, -0.42, Math.PI);
      spot('center', 0.2, 0.1, Math.PI * 0.85);
      // soğuk floresan + monitör yeşili
      const fl = shadowed(light(new THREE.SpotLight('#dff2ff', 14, 6, 0.9, 0.6, 1.2), 0.1, 2.45, -0.2, V(0, 0, -0.3)));
      light(new THREE.PointLight('#bfe0ff', 2.5, 5, 1.5), -0.6, 2.2, 0.7);
      light(new THREE.PointLight('#3dff7a', 1.6, 3.5, 1.6), 1.0, 1.2, 0.9);
      S.mood = { exposure: 1.3, tint: [0.94, 1.02, 1.05], sat: 0.92, contrast: 1.1, bloom: 0.7, hemi: 0.35, key: 16, keyColor: '#e6f2ff', fill: 2.2, rim: 8, rimColor: '#8cffb0' };
      S.flicker = fl;
      break;
    }
    case 'hastane_oda': {
      room(g, { w: 4.6, d: 4.4, h: 2.7, wall: '#a9c2b6', floorMat: M('#8f9a94', 0.55, 0, { map: tiles('#9aa59f', '#7c8781', 5, 'lin') }), ceil: '#dadedb' });
      const bed = bedProp(g, { x: -0.5, z: -0.6 });
      S.props.bed = bed;
      const mon = monitorProp(g, { x: -1.4, y: 1.45, z: -1.5, rotY: 0.5 });
      S.props.monitor = mon;
      const d = door(g, { x: 1.6, z: 2.19, rotY: Math.PI, open: 0.35 });
      S.props.door = d;
      // pencere + panjur (gece mavi)
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.2), new THREE.MeshBasicMaterial({ color: C('#1d3a66'), toneMapped: false })); win.position.set(0.8, 1.6, -2.19); g.add(win);
      for (let i = 0; i < 12; i++) box(1.42, 0.03, 0.02, M('#c8ccce', 0.5), 0.8, 1.05 + i * 0.1, -2.17, g, false);
      spot('bed_edge', -0.02, -0.4, 0.62);
      spot('bed_lie', -0.5, -0.55, 0, 0.78);
      spot('bed_side', 0.2, -0.95, -2.1);
      spot('foot', 0.35, 1.25, Math.PI + 0.35);
      spot('door', 1.45, 1.75, Math.PI + 0.59);
      spot('door_in', 1.05, 1.15, Math.PI + 0.65);
      spot('mid', 0.6, 0.6, Math.PI * 0.85);
      spot('mid2', 0.95, 0.85, Math.PI * 0.9);
      S.anchors.monitor = V(-1.4, 1.45, -1.5); S.anchors.monitor_dir = 0.5;
      shadowed(light(new THREE.SpotLight('#ffe2c0', 18, 8, 0.85, 0.7, 1.4), -0.4, 2.65, -0.3, V(-0.4, 0, -0.4)));
      light(new THREE.PointLight('#7fa7ff', 3.0, 6, 1.6), 0.8, 1.6, -1.6);
      light(new THREE.PointLight('#ffd8a0', 6, 6, 1.6), 1.6, 1.8, 2.6); // koridor ışığı kapıdan
      light(new THREE.PointLight('#3dff7a', 1.0, 3, 1.6), -1.3, 1.4, -1.1);
      S.mood = { exposure: 1.3, tint: [1.0, 0.99, 1.03], sat: 0.95, contrast: 1.08, bloom: 0.75, hemi: 0.4, key: 15, keyColor: '#ffe2c4', fill: 2.4, rim: 9, rimColor: '#8fb2ff' };
      break;
    }
    case 'hastane_koridor': {
      room(g, { w: 2.6, d: 12, h: 2.8, wall: '#bcc8bf', floorMat: M('#a4aaa5', 0.35, 0.05, { map: tiles('#a9afaa', '#8a908b', 4, 'cor') }), ceil: '#d0d4d1' });
      const portrait = renderPortrait(ctx.renderer, ctx.Human, ctx.EXPR, 'kerem', 'soft_smile');
      const tv = tvProp(g, { x: 1.27, y: 2.05, z: -1.2, rotY: -Math.PI / 2, w: 0.95 }, newsTexture(portrait));
      S.props.tv = tv;
      S.anchors.tv = V(1.24, 2.05, -1.2); S.anchors.tv_dir = -Math.PI / 2;
      chairRow(g, { x: -1.0, z: -0.8, rotY: Math.PI / 2, n: 3 });
      for (let i = 0; i < 4; i++) {
        const z = -5 + i * 3;
        box(0.9, 0.03, 0.4, new THREE.MeshBasicMaterial({ color: C('#eef6ff'), toneMapped: false }), 0, 2.79, z, g, false);
        light(new THREE.PointLight('#dbe8ff', i === 1 ? 4 : 2.2, 6, 1.7), 0, 2.6, z);
      }
      spot('under_tv', 0.55, -0.6, -Math.PI / 2 + 0.35);
      spot('under_tv_back', 0.35, 0.3, -Math.PI / 2 - 0.2);
      spot('mid', 0, 1.5, Math.PI);
      light(new THREE.PointLight('#8fb4ff', 3.5, 4, 1.4), 0.95, 1.8, -1.2);
      S.mood = { exposure: 1.25, tint: [0.92, 1.0, 1.08], sat: 0.88, contrast: 1.1, bloom: 0.8, hemi: 0.35, key: 13, keyColor: '#b8d0ff', keySide: -1, fill: 2.0, rim: 9, rimColor: '#dfe9ff' };
      break;
    }
    case 'kavsak_gece': {
      S.exterior = true;
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), M('#ffffff', 0.18, 0.2, { map: asphalt() }));
      ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
      for (let i = -6; i <= 6; i++) box(0.4, 0.005, 2.2, M('#d9d6c8', 0.6), -1.8 + 0, 0.003, i * 4.5, g, false);
      box(5.0, 0.006, 0.4, M('#e7e4d6', 0.6), 0, 0.004, 6, g, false);
      trafficLight(g, { x: 3.6, z: 5.2, rotY: Math.PI });
      taxi(g, { x: -0.2, z: -6.5, rotY: 0 });
      streetLamp(g, { x: -4.5, z: -2 }); streetLamp(g, { x: 4.8, z: -12, color: '#ffc47a' });
      buildingRow(g, { x0: -30, x1: 30, z: -24, seed: 4, side: -1 });
      buildingRow(g, { x0: -30, x1: -6, z: 10, seed: 9, side: 1 });
      const rn = rain(g, { area: 16, count: 1300 }); S.updates.push((t) => rn.update(t));
      light(new THREE.HemisphereLight('#2c3f66', '#0b0c10', 0.35), 0, 10, 0);
      S.anchors.headlights = V(-0.2, 0.75, -4.2); S.anchors.headlights_dir = 0;
      spot('road', 0, 4, Math.PI);
      S.mood = { exposure: 1.4, tint: [0.92, 0.98, 1.1], sat: 1.05, contrast: 1.12, bloom: 1.2, hemi: 0.25, fog: ['#0d1420', 8, 45], key: 6, rim: 4 };
      break;
    }
    // ---------------------------------------------------------------- Murat'ın evi
    case 'ev_salon': {
      room(g, { w: 4.8, d: 4.4, h: 2.65, wall: '#8a7a64', floorMat: M('#ffffff', 0.7, 0, { map: wood('#5a3f2a') }), ceil: '#cfc6b8' });
      const sofaM = M('#5d4a3e', 0.95);
      box(2.1, 0.42, 0.85, sofaM, -0.6, 0.21, -1.6, g); box(2.1, 0.5, 0.2, sofaM, -0.6, 0.62, -1.98, g);
      box(0.22, 0.55, 0.85, sofaM, -1.72, 0.32, -1.6, g); box(0.22, 0.55, 0.85, sofaM, 0.52, 0.32, -1.6, g);
      const blanket = box(1.5, 0.04, 0.7, M('#7a6b5a', 1), -0.6, 0.44, -1.55, g); S.props.blanket = blanket;
      box(1.1, 0.06, 0.55, M('#6b4a30', 0.6), -0.6, 0.42, -0.55, g); for (const [x, z] of [[-1.1, -0.8], [-0.1, -0.8], [-1.1, -0.3], [-0.1, -0.3]]) box(0.05, 0.4, 0.05, M('#4a3322', 0.6), x, 0.2, z, g);
      const glassM = M('#3b6b44', 0.05, 0.3, { transparent: true, opacity: 0.7 });
      for (let i = 0; i < 5; i++) { const b = cyl(0.035, 0.035, 0.28, glassM, -0.95 + i * 0.16, 0.6, -0.62 + (i % 2) * 0.12, g, 10); if (i === 3) { b.rotation.z = Math.PI / 2; b.position.y = 0.49; } }
      for (let i = 0; i < 6; i++) { const sl = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.14), M('#f3efe2', 0.9)); sl.rotation.set(-Math.PI / 2, 0, i * 0.7); sl.position.set(-0.4 + (i % 3) * 0.12, 0.452, -0.5 + Math.floor(i / 3) * 0.1); g.add(sl); }
      // duvarda yumruk izi
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12), M('#3a2e24', 1)); hole.position.set(1.2, 1.35, -2.19); g.add(hole);
      for (let i = 0; i < 8; i++) { const cr = box(0.18, 0.006, 0.004, M('#4a3c30', 1), 1.2 + Math.cos(i) * 0.14, 1.35 + Math.sin(i * 1.7) * 0.12, -2.195, g, false); cr.rotation.z = i * 0.8; }
      const lamp = cyl(0.18, 0.24, 0.3, new THREE.MeshBasicMaterial({ color: C('#ffd59a'), toneMapped: false }), 1.8, 1.55, -1.8, g); cyl(0.02, 0.02, 1.4, M('#333', 0.4, 0.6), 1.8, 0.7, -1.8, g, 8);
      light(new THREE.PointLight('#ffb66b', 8, 7, 1.6), 1.8, 1.5, -1.6);
      const tvw = box(1.0, 0.6, 0.06, M('#111', 0.3), -0.6, 1.4, 2.0, g); tvw.visible = false;
      spot('center', 0.3, 0.5, 0.15); spot('door', 2.0, 1.2, -0.6); spot('door_in', 1.6, 0.9, -0.4); spot('sofa_sit', -0.6, -1.45, 0, 0);
      spot('sofa_lie', -0.5, -1.58, Math.PI / 2, 0.36); spot('mid', -0.3, 0.3, 0.25); spot('mid2', 0.9, 0.4, -0.35); spot('foot', 0.6, 0.9, -0.2);
      S.anchors.hole = V(1.2, 1.35, -2.18); S.anchors.hole_dir = 0;
      S.anchors.table = V(-0.6, 0.5, -0.55); S.anchors.table_dir = 0.2;
      S.mood = { exposure: 1.3, tint: [1.06, 0.98, 0.9], sat: 0.95, contrast: 1.1, bloom: 0.8, hemi: 0.35, key: 13, keyColor: '#ffc690', fill: 1.8, fillColor: '#8fa6d8', rim: 6, rimColor: '#7f9cff' };
      break;
    }
    case 'ev_mutfak': case 'ev_banyo': {
      const kitchen = name === 'ev_mutfak';
      room(g, { w: 3.4, d: 3.4, h: 2.6, wallMat: kitchen ? M('#b8ad8e', 0.85, 0, { map: plaster('#b8ad8e') }) : M('#c9d3cf', 0.4, 0, { map: tiles('#c9d3cf', '#8f9b97', 9, 'eb') }),
        floorMat: M('#ffffff', 0.6, 0, { map: tiles('#8a7d6a', '#5d5345', 5, 'k') }), ceil: '#d6d0c4' });
      const counter = M('#d8d2c4', 0.5);
      box(2.2, 0.9, 0.6, M('#6e5a44', 0.7), -0.4, 0.45, -1.4, g); box(2.24, 0.04, 0.64, counter, -0.4, 0.92, -1.4, g);
      const sink = box(0.55, 0.05, 0.4, M('#bfc4c8', 0.2, 0.9), -0.6, 0.935, -1.4, g, false);
      cyl(0.015, 0.015, 0.3, M('#cfd3d6', 0.2, 1), -0.6, 1.08, -1.62, g, 8);
      // buzdolabı + çizimler
      const fr = box(0.7, 1.75, 0.65, M('#e8e6e0', 0.35, 0.1), 1.2, 0.875, -1.35, g);
      const drawT = canvasTex(256, 320, (x, w, h) => {
        x.fillStyle = '#fbf8ef'; x.fillRect(0, 0, w, h);
        const fig = (cx, cy, s, col, face) => { x.strokeStyle = col; x.lineWidth = 5; x.beginPath(); x.arc(cx, cy, 22 * s, 0, 7); x.stroke(); x.beginPath(); x.moveTo(cx, cy + 22 * s); x.lineTo(cx, cy + 90 * s); x.moveTo(cx - 30 * s, cy + 50 * s); x.lineTo(cx + 30 * s, cy + 50 * s); x.moveTo(cx, cy + 90 * s); x.lineTo(cx - 22 * s, cy + 130 * s); x.moveTo(cx, cy + 90 * s); x.lineTo(cx + 22 * s, cy + 130 * s); x.stroke(); if (face === 'scribble') { x.fillStyle = '#111'; for (let i = 0; i < 30; i++) { x.beginPath(); x.arc(cx + (Math.sin(i * 3) * 18) * s, cy + Math.cos(i * 2) * 18 * s, 7 * s, 0, 7); x.fill(); } } else if (face === 'smile') { x.beginPath(); x.arc(cx, cy + 4 * s, 10 * s, 0.2, Math.PI - 0.2); x.stroke(); } };
        fig(60, 80, 1, '#d64a7a', 'smile'); fig(130, 120, 0.7, '#e8b400', 'smile'); fig(200, 70, 1.1, '#2b4e9a', S.newDrawing ? 'smile' : 'scribble');
        x.fillStyle = '#7ac943'; x.fillRect(0, 290, w, 30); x.fillStyle = '#ffcf33'; x.beginPath(); x.arc(225, 25, 18, 0, 7); x.fill();
      });
      const dr = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.38), M('#ffffff', 0.9, 0, { map: drawT })); dr.position.set(1.15, 1.25, -1.02); dr.rotation.z = 0.04; g.add(dr);
      S.anchors.drawing = V(1.15, 1.25, -1.0); S.anchors.drawing_dir = 0;
      const nd = canvasTex(256, 320, (x, w, h) => {
        x.fillStyle = '#fffdf2'; x.fillRect(0, 0, w, h); x.lineWidth = 5;
        x.strokeStyle = '#2b4e9a'; x.beginPath(); x.arc(70, 90, 24, 0, 7); x.stroke(); x.beginPath(); x.arc(70, 96, 11, 0.2, Math.PI - 0.2); x.stroke();
        x.beginPath(); x.moveTo(70, 114); x.lineTo(70, 190); x.moveTo(40, 150); x.lineTo(100, 140); x.moveTo(70, 190); x.lineTo(50, 240); x.moveTo(70, 190); x.lineTo(90, 240); x.stroke();
        x.strokeStyle = '#e8b400'; x.beginPath(); x.arc(170, 150, 18, 0, 7); x.stroke(); x.beginPath(); x.moveTo(170, 168); x.lineTo(170, 215); x.stroke();
        x.strokeStyle = '#f28bb5'; x.beginPath(); x.arc(140, 255, 26, 0, 7); x.stroke(); x.beginPath(); x.arc(205, 255, 26, 0, 7); x.stroke(); x.beginPath(); x.moveTo(140, 255); x.lineTo(172, 215); x.lineTo(205, 255); x.stroke();
        x.fillStyle = '#ffcf33'; x.beginPath(); x.arc(225, 30, 18, 0, 7); x.fill();
      });
      const ndm = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.35), M('#ffffff', 0.9, 0, { map: nd })); ndm.position.set(1.42, 1.18, -1.02); ndm.rotation.z = -0.05; ndm.visible = false; g.add(ndm);
      S.props.newDrawing = ndm;
      // çamaşır makinesi (banyo/mutfak nişi)
      const wm = new THREE.Group(); wm.position.set(-1.35, 0, -0.2); g.add(wm);
      box(0.6, 0.85, 0.6, M('#eeeeea', 0.35), 0, 0.425, 0, wm); const door2 = cyl(0.2, 0.2, 0.03, M('#9fb3c0', 0.1, 0.5), 0.0, 0.42, 0.31, wm, 24); door2.rotation.x = Math.PI / 2;
      const bt = cyl(0.04, 0.04, 0.3, M('#3b6b44', 0.05, 0.3, { transparent: true, opacity: 0.75 }), 0, 0.5, -0.36, wm, 10); bt.rotation.z = Math.PI / 2;
      S.anchors.bottle_back = V(-1.35, 0.5, -0.55); S.anchors.bottle_back_dir = Math.PI / 2;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: C('#ffe2a8'), toneMapped: false })); bulb.position.set(0, 2.35, -0.3); g.add(bulb);
      shadowed(light(new THREE.PointLight('#ffcf8a', 9, 6, 1.6), 0, 2.25, -0.3));
      light(new THREE.PointLight('#5b74b8', 2.5, 5, 1.5), 1.6, 1.5, 1.4);
      spot('center', 0.2, 0.1, 0.1); spot('sink', -0.6, -0.9, Math.PI); spot('door', 1.3, 1.2, -0.4); spot('door_in', 1.2, 1.0, -0.5); spot('floor', -0.2, -0.4, 0.3);
      spot('mid', -0.3, 0.0, 0.25); spot('mid2', 0.8, 0.4, -0.35); spot('foot', 0.6, 0.9, -0.2); spot('machine', -1.0, -0.15, -Math.PI / 2 + 0.2);
      S.anchors.sink = V(-0.6, 0.95, -1.4); S.anchors.sink_dir = 0;
      S.mood = { exposure: 1.25, tint: [1.05, 0.98, 0.9], sat: 0.92, contrast: 1.12, bloom: 0.8, hemi: 0.3, key: 12, keyColor: '#ffd29a', fill: 1.6, fillColor: '#7f93c8', rim: 7 };
      break;
    }
    case 'defne_oda': {
      room(g, { w: 3.2, d: 3.4, h: 2.6, wall: '#c9b8d9', floorMat: M('#ffffff', 0.7, 0, { map: wood('#8a6a4a', 'd') }), ceil: '#e2dbe6' });
      box(0.95, 0.35, 1.8, M('#f2e4ee', 0.9), -0.9, 0.3, -0.6, g); box(0.95, 0.06, 1.8, M('#ffb7c9', 0.95), -0.9, 0.49, -0.5, g); box(0.6, 0.1, 0.32, M('#ffffff', 0.95), -0.9, 0.53, -1.3, g);
      for (let i = 0; i < 6; i++) { const t = canvasTex(64, 80, (x, w, h) => { x.fillStyle = '#fffdf6'; x.fillRect(0, 0, w, h); x.strokeStyle = ['#e84a5f', '#2a9d8f', '#f4a261', '#457b9d'][i % 4]; x.lineWidth = 4; x.beginPath(); x.arc(32, 34, 16, 0, 7); x.stroke(); x.beginPath(); x.moveTo(8, 70); x.lineTo(56, 64); x.stroke(); }); const pp = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.3), M('#fff', 0.9, 0, { map: t })); pp.position.set(-1.2 + i * 0.4, 1.45 + (i % 2) * 0.25, -1.69); pp.rotation.z = (i % 3 - 1) * 0.06; g.add(pp); }
      const nl = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: C('#ffd27a'), toneMapped: false })); nl.position.set(-0.3, 0.35, -1.6); g.add(nl);
      light(new THREE.PointLight('#ffbe6a', 4, 4, 1.6), -0.3, 0.45, -1.4);
      const d = door(g, { x: 1.2, z: 1.69, rotY: Math.PI, open: 0.25 });
      light(new THREE.SpotLight('#ffd9a0', 22, 7, 0.3, 0.7, 1.4), 1.2, 1.8, 2.6, V(0.6, 0.3, 0));
      spot('bed_sit', -0.9, -0.5, 0.35, 0.18); spot('door', 1.15, 1.45, Math.PI); spot('center', 0.2, 0.2, 0.3); spot('mid', 0.4, 0.5, 0); spot('door_in', 1.0, 1.2, -0.4);
      S.mood = { exposure: 1.2, tint: [0.98, 0.95, 1.06], sat: 0.95, contrast: 1.1, bloom: 0.9, hemi: 0.22, key: 9, keyColor: '#ffcf96', fill: 1.4, fillColor: '#6b7fd0', rim: 8, rimColor: '#ffcf96' };
      break;
    }
    case 'ev_koridor': case 'ev_kapi': case 'apartman_merdiven': {
      const stair = name === 'apartman_merdiven';
      room(g, { w: 2.2, d: 6, h: 2.7, wall: stair ? '#a39b8a' : '#9c8c74', floorMat: M('#ffffff', 0.45, 0, { map: stair ? tiles('#cfc9bd', '#9e978a', 3, 'mr') : wood('#5f452f', 'k') }), ceil: '#cfc8ba' });
      door(g, { x: -1.08, z: -1.2, rotY: Math.PI / 2, open: 0 }); const front = door(g, { x: 0, z: -2.98, rotY: 0, open: name === 'ev_kapi' ? 0.55 : 0 }); S.props.door = front;
      door(g, { x: 1.08, z: 0.6, rotY: -Math.PI / 2, open: 0.15 });
      if (stair) {
        const st = M('#d8d2c6', 0.4);
        for (let i = 0; i < 9; i++) box(1.2, 0.17, 0.3, st, 0.45, 0.085 + i * 0.17, 1.9 - i * 0.3, g);
        for (let i = 0; i < 9; i++) cyl(0.012, 0.012, 0.9, M('#222', 0.4, 0.8), -0.12, 0.6 + i * 0.17, 1.9 - i * 0.3, g, 6);
        const rail = box(0.04, 0.04, 2.9, M('#2a2a2a', 0.4, 0.8), -0.12, 1.4, 0.7, g); rail.rotation.x = -0.52;
        const meter = box(0.4, 0.55, 0.12, M('#8b8f8c', 0.5, 0.5), 1.04, 1.5, -1.8, g); S.anchors.meter = V(0.98, 1.5, -1.8); S.anchors.meter_dir = -Math.PI / 2;
      }
      light(new THREE.PointLight('#ffd39a', 7, 6, 1.6), 0, 2.4, -0.8);
      light(new THREE.PointLight('#ffb070', 3, 4, 1.6), 0, 2.3, 1.8);
      spot('center', 0, 0, 0); spot('door_out', 0, -2.4, 0); spot('door_in', 0.1, -2.0, Math.PI); spot('mid', 0.2, -0.6, 0.1); spot('mid2', -0.3, 0.4, 0.2);
      spot('top_step', 0.45, 0.1, Math.PI, 0); spot('far', 0, -1.6, 0); spot('foot', 0.3, 1.0, Math.PI);
      S.anchors.door = V(0, 1.2, -2.95); S.anchors.door_dir = 0;
      S.mood = { exposure: 1.25, tint: [1.05, 0.98, 0.9], sat: 0.92, contrast: 1.1, bloom: 0.8, hemi: 0.28, key: 12, keyColor: '#ffcf96', fill: 1.6, fillColor: '#8094c8', rim: 7 };
      break;
    }
    // ---------------------------------------------------------------- dış mekânlar
    case 'sokak': case 'emniyet_onu': case 'okul': case 'trafik': case 'cezaevi_cikis': {
      S.exterior = true;
      const night = false;
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), M('#ffffff', name === 'sokak' ? 0.35 : 0.6, 0.05, { map: asphalt(name) })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
      box(90, 0.14, 2.6, M('#8d8a84', 0.85), 0, 0.07, -4.3, g); box(90, 0.14, 2.6, M('#8d8a84', 0.85), 0, 0.07, 6.3, g);
      buildingRow(g, { x0: -40, x1: 40, z: -5.6, seed: name.length * 3, side: -1 });
      if (name === 'emniyet_onu') { box(14, 5, 0.3, M('#3d5a80', 0.5), 0, 2.5, -5.7, g); const sign = box(4, 0.6, 0.1, M('#1d3557', 0.4), 0, 4.2, -5.5, g); }
      if (name === 'cezaevi_cikis') { box(60, 6, 0.6, M('#b9b2a4', 0.95), 0, 3, -5.8, g); box(4, 4.2, 0.4, M('#4a4f55', 0.5, 0.6), 2, 2.1, -5.5, g); }
      if (name === 'okul') { box(30, 1.2, 0.15, M('#5a6b4f', 0.6), 0, 0.6, -5.2, g); box(1.4, 2.3, 1.4, M('#e8e3d3', 0.6), -3, 1.15, -4.6, g); box(18, 7, 6, M('#d9b98a', 0.85), 6, 3.5, -12, g); }
      const cars = name === 'trafik' ? 18 : 4;
      const r = rng(name.length);
      for (let i = 0; i < cars; i++) {
        const tx = name === 'trafik' ? taxi(g, { x: (i % 3) * 2.4 - 2.4, z: -i * 2.2 + 8, rotY: 0, lightsOn: false }) : taxi(g, { x: -6 + i * 4.5, z: -2.4, rotY: Math.PI / 2, lightsOn: false });
        if (name !== 'trafik' && i % 2) tx.children[0].material = M('#2c2f36', 0.35, 0.4);
      }
      const sun = shadowed(light(new THREE.DirectionalLight('#ffe9cf', name === 'cezaevi_cikis' || name === 'okul' ? 3.2 : 1.8), 6, 12, 8, V(0, 0, 0)), 2048);
      sun.shadow.camera.left = -12; sun.shadow.camera.right = 12; sun.shadow.camera.top = 12; sun.shadow.camera.bottom = -12;
      light(new THREE.HemisphereLight('#bcd2f0', '#4a4238', 0.9), 0, 10, 0);
      spot('center', 0, 1.0, 0.1); spot('mid', -0.6, 1.4, 0.3); spot('mid2', 0.9, 1.2, -0.3); spot('door_in', 0.3, 0.6, 0); spot('foot', 0.6, 2.0, -0.2);
      spot('sidewalk', 1.0, -3.8, 0.2, 0.14); spot('lamp', -1.5, -3.6, 0.4, 0.14);
      const grey = name === 'sokak';
      S.mood = { exposure: grey ? 1.15 : 1.1, tint: grey ? [0.95, 0.99, 1.05] : [1.04, 1.0, 0.95], sat: grey ? 0.8 : 1.0, contrast: 1.08, bloom: 0.55, hemi: 0.6,
        fog: grey ? ['#9aa6b2', 18, 70] : ['#b9c9d8', 30, 90], key: 10, keyColor: '#fff0dc', fill: 2.5, rim: 7 };
      break;
    }
    case 'araba_ici': case 'ayla_araba': {
      const night = name === 'ayla_araba';
      const seat = M(night ? '#2a2c31' : '#1c1a19', 0.55);
      box(1.6, 0.45, 0.6, seat, 0, 0.45, 0.0, g); box(1.6, 0.7, 0.18, seat, 0, 0.95, -0.3, g);
      if (night) { box(0.7, 0.45, 0.6, seat, -0.42, 0.45, 1.3, g); box(0.7, 0.7, 0.18, seat, -0.42, 0.95, 1.0, g); box(0.7, 0.45, 0.6, seat, 0.42, 0.45, 1.3, g); box(0.7, 0.7, 0.18, seat, 0.42, 0.95, 1.0, g); }
      box(1.7, 0.08, 3.2, M('#121212', 0.8), 0, 1.55, 0.6, g); box(0.05, 1.2, 3.2, M('#151515', 0.7), -0.85, 0.95, 0.6, g); box(0.05, 1.2, 3.2, M('#151515', 0.7), 0.85, 0.95, 0.6, g);
      const winM = new THREE.MeshBasicMaterial({ color: C(night ? '#18233a' : '#8b97a6'), toneMapped: false, transparent: true, opacity: 0.9 });
      for (const sx of [-0.84, 0.84]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.45), winM); w.position.set(sx, 1.25, 0.6); w.rotation.y = -Math.sign(sx) * Math.PI / 2; g.add(w); }
      const ws = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.6), winM); ws.position.set(0, 1.25, 2.15); ws.rotation.y = Math.PI; g.add(ws);
      box(1.6, 0.25, 0.4, M('#0d0d0d', 0.5), 0, 0.95, 2.0, g);
      if (night) { const dash = new THREE.PointLight('#5f8cff', 2.5, 2, 1.6); dash.position.set(0, 1.0, 1.8); g.add(dash); const rn = rain(g, { area: 4, count: 200, h: 3 }); S.updates.push((t) => rn.update(t)); }
      light(new THREE.PointLight(night ? '#ffb46b' : '#cfd8e6', night ? 3 : 7, 4, 1.6), 0.6, 1.4, 0.4);
      spot('rear_l', -0.45, 0.12, 0.12, 0.16); spot('rear_r', 0.45, 0.12, -0.12, 0.16); spot('rear_m', 0.0, 0.12, 0, 0.16); spot('front_l', -0.42, 1.42, 0, 0.16); spot('front_r', 0.42, 1.42, 0, 0.16);
      spot('center', -0.45, 0.12, 0, 0.16); spot('mid', 0.45, 0.12, -0.2, 0.16); spot('mid2', 0.0, 0.12, 0.2, 0.16);
      S.mood = { exposure: 1.25, tint: night ? [0.9, 0.98, 1.1] : [0.96, 0.98, 1.02], sat: 0.85, contrast: 1.12, bloom: 0.7, hemi: 0.18, key: 10, keyColor: night ? '#9fb8ff' : '#e8eef8', fill: 1.4, rim: 7, rimColor: night ? '#ffb46b' : '#cfd8e6' };
      break;
    }
    case 'sorgu_odasi': {
      room(g, { w: 4, d: 4, h: 2.8, wall: '#6f7472', floorMat: M('#ffffff', 0.7, 0, { map: tiles('#55595a', '#3f4243', 4, 'so') }), ceil: '#4c4f50' });
      box(1.6, 0.05, 0.9, M('#9da3a6', 0.3, 0.8), 0, 0.76, -0.2, g); for (const [x, z] of [[-0.75, -0.6], [0.75, -0.6], [-0.75, 0.2], [0.75, 0.2]]) cyl(0.02, 0.02, 0.76, M('#777', 0.4, 0.8), x, 0.38, z, g, 8);
      for (const z of [-1.0, 0.65]) { box(0.45, 0.05, 0.45, M('#3d3f42', 0.5, 0.6), 0, 0.46, z, g); box(0.45, 0.5, 0.04, M('#3d3f42', 0.5, 0.6), 0, 0.72, z + (z < 0 ? -0.22 : 0.22), g); }
      const mirrorW = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.0), M('#1a1f24', 0.05, 0.9)); mirrorW.position.set(-1.99, 1.55, -0.2); mirrorW.rotation.y = Math.PI / 2; g.add(mirrorW);
      const fileP = box(0.24, 0.02, 0.32, M('#c9a86b', 0.8), 0.15, 0.79, -0.15, g); S.anchors.file = V(0.15, 0.8, -0.15); S.anchors.file_dir = Math.PI / 2;
      const lampC = cyl(0.22, 0.12, 0.2, M('#2a2a2a', 0.5, 0.6), 0, 2.35, -0.2, g, 16);
      const spt = shadowed(light(new THREE.SpotLight('#fff1d6', 34, 6, 0.7, 0.5, 1.3), 0, 2.3, -0.2, V(0, 0.7, -0.2)));
      spot('suspect', 0, 0.65, Math.PI, 0.0); spot('interrogator', 0, -1.0, 0, 0.0); spot('stand_i', 0.2, -1.1, 0.1); spot('center', 0, 0.65, Math.PI); spot('mid', 0.3, -1.1, 0.0); spot('mid2', 0.7, -0.6, -0.3);
      S.mood = { exposure: 1.25, tint: [0.96, 1.0, 1.02], sat: 0.8, contrast: 1.18, bloom: 0.7, hemi: 0.12, key: 15, keyColor: '#fff1d6', fill: 1.2, rim: 8, rimColor: '#9fb8d0' };
      break;
    }
    case 'hastane_merdiven': {
      room(g, { w: 3, d: 5, h: 5.5, wall: '#8e958f', floorMat: M('#7b7f7c', 0.7), ceil: '#5f6360' });
      const st = M('#9a9e9a', 0.8);
      for (let i = 0; i < 10; i++) box(1.3, 0.17, 0.3, st, 0.6, 0.085 + i * 0.17, 1.8 - i * 0.3, g);
      box(1.3, 0.1, 1.5, st, 0.6, 1.7, -1.6, g);
      for (let i = 0; i < 10; i++) box(1.3, 0.17, 0.3, st, -0.7, 1.7 + 0.085 + i * 0.17, -1.6 + i * 0.3, g);
      const railM = M('#c33c2f', 0.5, 0.4);
      const r1 = box(0.04, 0.04, 3.4, railM, -0.05, 1.0, 0.45, g); r1.rotation.x = -0.52; const r2 = box(0.04, 0.04, 3.4, railM, -0.05, 2.7, -0.15, g); r2.rotation.x = 0.52;
      const em = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.06), new THREE.MeshBasicMaterial({ color: C('#ff3b2f'), toneMapped: false })); em.position.set(1.48, 2.4, -1.6); g.add(em);
      const red = light(new THREE.PointLight('#ff3b2f', 6, 6, 1.6), 1.2, 2.3, -1.5);
      const cold = light(new THREE.PointLight('#cfe0ff', 7, 7, 1.6), 0, 3.6, 0.5);
      S.updates.push((t) => { cold.intensity = 7 * (0.75 + 0.25 * (Math.sin(t * 23) > 0.85 ? 0.2 : 1)); });
      spot('landing', 0.4, -1.4, 0.4, 1.75); spot('landing2', 0.9, -1.0, -0.6, 1.75); spot('step_low', 0.6, 1.2, Math.PI, 0.34); spot('center', 0.5, -1.2, 0.3, 1.75);
      spot('mid', 0.9, -1.0, -0.4, 1.75); spot('mid2', 0.1, -1.5, 0.5, 1.75); spot('wall', 1.3, -1.7, -0.9, 1.75); spot('floor', 0.6, -1.3, 0.0, 1.78);
      S.mood = { exposure: 1.25, tint: [1.02, 0.97, 0.97], sat: 0.85, contrast: 1.15, bloom: 0.9, hemi: 0.15, key: 12, keyColor: '#ffd9cc', fill: 1.4, fillColor: '#ff6a5a', rim: 10, rimColor: '#ff5040' };
      break;
    }
    case 'park_yolu': {
      S.exterior = true;
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), M('#5d6b3a', 0.95)); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
      const path = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 80), M('#a08f74', 0.9)); path.rotation.x = -Math.PI / 2; path.position.y = 0.01; g.add(path);
      const r = rng(21);
      for (let i = 0; i < 26; i++) {
        const x = (r() < 0.5 ? -1 : 1) * (2.2 + r() * 6), z = -30 + r() * 40;
        cyl(0.12, 0.18, 3.2, M('#4a3a2a', 0.9), x, 1.6, z, g, 8);
        const crown = new THREE.Mesh(new THREE.SphereGeometry(1.4 + r() * 0.8, 12, 10), M(['#c8822c', '#b5651d', '#d9a441', '#8a9a3b'][i % 4], 0.95)); crown.position.set(x, 3.8, z); crown.castShadow = true; g.add(crown);
      }
      for (let i = 0; i < 160; i++) { const lf = new THREE.Mesh(new THREE.CircleGeometry(0.05, 5), M(['#c8822c', '#b5651d', '#d9a441'][i % 3], 0.9)); lf.rotation.x = -Math.PI / 2; lf.position.set((r() - 0.5) * 6, 0.015, -20 + r() * 26); g.add(lf); }
      const sun = shadowed(light(new THREE.DirectionalLight('#ffe2b5', 3.0), -6, 9, 6, V(0, 0, 0)), 2048);
      sun.shadow.camera.left = -10; sun.shadow.camera.right = 10; sun.shadow.camera.top = 10; sun.shadow.camera.bottom = -10;
      light(new THREE.HemisphereLight('#cfe0f5', '#5d4b2a', 0.9), 0, 10, 0);
      // pembe bisiklet (yerde)
      const bike = new THREE.Group(); bike.position.set(0.3, 0, -6); bike.rotation.set(0, 0.6, Math.PI / 2 - 0.08); g.add(bike);
      const bm = M('#f28bb5', 0.4, 0.3);
      for (const z of [-0.45, 0.45]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.025, 8, 24), M('#222', 0.6)); w.position.set(0, 0.3, z); w.rotation.y = Math.PI / 2; bike.add(w); S.props['wheel' + (z > 0 ? 'F' : 'B')] = w; }
      box(0.04, 0.04, 0.9, bm, 0, 0.45, 0, bike); box(0.04, 0.35, 0.04, bm, 0, 0.55, -0.2, bike); box(0.04, 0.3, 0.04, bm, 0, 0.55, 0.38, bike);
      S.anchors.bike = V(0.3, 0.25, -6); S.anchors.bike_dir = 0.3;
      S.updates.push((t) => { const w = S.props.wheelF; if (w) w.rotation.x = t * 4 * Math.exp(-0.0 * t); });
      spot('center', 0, 0, 0); spot('path', 0, -2, 0.1); spot('mid', -0.5, 0.5, 0.2); spot('mid2', 0.6, 0.2, -0.2); spot('far', 0.2, -12, 0);
      S.mood = { exposure: 1.1, tint: [1.06, 1.0, 0.92], sat: 1.05, contrast: 1.06, bloom: 0.6, hemi: 0.7, fog: ['#c9cfbf', 20, 70], key: 9, keyColor: '#ffe2b5', fill: 2.4, rim: 8, rimColor: '#ffd08a' };
      break;
    }
    case 'kerem_daire': {
      room(g, { w: 4.2, d: 4.2, h: 2.7, wall: '#7f8b92', floorMat: M('#ffffff', 0.6, 0, { map: wood('#3d342c', 'kd') }), ceil: '#c8ccce' });
      box(1.4, 0.05, 0.7, M('#2f2a26', 0.5), 1.1, 0.75, -1.6, g); for (let i = 0; i < 5; i++) box(0.24, 0.03, 0.32, M(['#c9a86b', '#e9e4d8'][i % 2], 0.8), 0.7 + i * 0.2, 0.79 + i * 0.01, -1.6, g);
      const mir = mirrorProp(g, { x: -1.0, y: 1.7, z: -2.085, fog: 0.72, wipe: true }); S.props.mirror = mir;
      S.anchors.mirror = V(-1.0, 1.62, -2.08); S.anchors.mirror_dir = 0;
      const nb = box(0.16, 0.22, 0.03, M('#141414', 0.6), -1.0, 1.55, -2.13, g); S.anchors.notebook = V(-1.0, 1.55, -2.0); S.anchors.notebook_dir = 0;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.4), new THREE.MeshBasicMaterial({ color: C('#1e2c4d'), toneMapped: false })); win.position.set(2.09, 1.5, -0.4); win.rotation.y = -Math.PI / 2; g.add(win);
      light(new THREE.PointLight('#ffd6a0', 6, 6, 1.6), 1.0, 2.2, -1.2);
      light(new THREE.PointLight('#6f8fd8', 3, 6, 1.6), 1.8, 1.6, -0.4);
      spot('mirror', -1.0, -1.42, Math.PI); spot('center', 0.0, 0.0, 0.2); spot('desk', 1.0, -1.1, Math.PI); spot('window', 1.5, -0.3, -0.8); spot('mid', 0.3, 0.3, 0.1); spot('mid2', -0.6, 0.5, 0.3); spot('door_in', 0.8, 1.2, -0.3);
      S.mood = { exposure: 1.25, tint: [0.98, 0.98, 1.04], sat: 0.9, contrast: 1.1, bloom: 0.7, hemi: 0.3, key: 12, keyColor: '#ffe0b8', fill: 1.8, rim: 7 };
      break;
    }
    case 'tersane': {
      S.exterior = true;
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), M('#ffffff', 0.15, 0.25, { map: asphalt('t') })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
      const r = rng(31);
      const contM = [M('#7a2e22', 0.8, 0.3), M('#2f4f6f', 0.8, 0.3), M('#5d6b3a', 0.8, 0.3)];
      for (let i = 0; i < 9; i++) { const c = box(2.5, 2.6, 6, contM[i % 3], -9 + (i % 5) * 4.5, 1.3 + Math.floor(i / 5) * 2.6, -9 - (i % 3) * 3, g); c.rotation.y = r() * 0.3; }
      for (let i = 0; i < 3; i++) { const cr = new THREE.Group(); cr.position.set(-14 + i * 14, 0, -22); g.add(cr); box(0.6, 18, 0.6, M('#a8492f', 0.7, 0.4), 0, 9, 0, cr); const arm = box(14, 0.6, 0.6, M('#a8492f', 0.7, 0.4), 5, 17.5, 0, cr); }
      for (const [x, z] of [[-5, -2], [5, -4], [0, 4]]) streetLamp(g, { x, z, color: '#ffa94d' });
      const car = taxi(g, { x: -3, z: -6, rotY: 0.35, lightsOn: true });
      car.traverse((o) => { if (o.isMesh && o.material && o.material.color && o.material.color.getHexString() === 'f2c200') o.material = M('#0e0f12', 0.25, 0.6); });
      S.anchors.car = V(-3, 0.8, -6); S.anchors.car_dir = 0.35;
      light(new THREE.HemisphereLight('#2b3a55', '#0b0b0d', 0.4), 0, 10, 0);
      spot('center', 0, 0, 0); spot('kerem', -0.7, 0.3, 0.25); spot('murat', 0.7, 0.3, -0.25); spot('rustem', 0, -2.2, 0); spot('tayfun', 1.0, -2.6, -0.2); spot('defne', 0.4, -2.9, -0.1);
      spot('mid', -0.5, 0.5, 0.2); spot('mid2', 0.8, 0.2, -0.2); spot('door_in', 0.2, -1.0, 0); spot('foot', 0.5, 1.5, 0); spot('ground', 0.2, 0.8, 0.2);
      S.mood = { exposure: 1.35, tint: [0.95, 0.98, 1.08], sat: 0.9, contrast: 1.15, bloom: 1.2, hemi: 0.25, fog: ['#1a2333', 5, 32], key: 11, keyColor: '#ffb46b', fill: 1.4, fillColor: '#6f8fd8', rim: 9, rimColor: '#8fb2ff' };
      break;
    }
    case 'acil': {
      room(g, { w: 5, d: 5, h: 2.8, wall: '#c2d1cc', floorMat: M('#a9b3af', 0.35, 0.05, { map: tiles('#b5beba', '#8f9894', 4, 'er') }), ceil: '#dfe4e2' });
      const b1 = bedProp(g, { x: -0.6, z: -0.6 }); const b2 = bedProp(g, { x: 0.6, z: -0.6 });
      const m1 = monitorProp(g, { x: -1.45, y: 1.5, z: -1.5, rotY: 0.4 }); const m2 = monitorProp(g, { x: 1.45, y: 1.5, z: -1.5, rotY: -0.4 });
      S.props.monitor = m1; S.props.monitor2 = m2;
      for (let i = 0; i < 3; i++) { box(1.0, 0.03, 0.4, new THREE.MeshBasicMaterial({ color: C('#f2f8ff'), toneMapped: false }), (i - 1) * 1.6, 2.79, 0, g, false); }
      shadowed(light(new THREE.SpotLight('#f2f6ff', 26, 8, 0.9, 0.6, 1.3), 0, 2.75, 0.2, V(0, 0, -0.5)));
      S.anchors.monitors = V(0, 1.5, -1.5); S.anchors.monitors_dir = 0; S.anchors.hands = V(0, 0.85, -0.4); S.anchors.hands_dir = 0.3;
      spot('lie1', -0.6, -0.55, 0, 0.78); spot('lie2', 0.6, -0.55, 0, 0.78); spot('doc1', -1.4, 0.4, 0.8); spot('doc2', 1.4, 0.5, -0.8); spot('center', 0, 0.9, 0); spot('mid', -1.2, 0.6, 0.6); spot('mid2', 1.2, 0.6, -0.6);
      S.mood = { exposure: 1.0, tint: [0.94, 1.0, 1.06], sat: 0.88, contrast: 1.15, bloom: 0.55, hemi: 0.35, key: 10, keyColor: '#eef4ff', fill: 2.2, rim: 8 };
      break;
    }
    case 'beyaz_koridor': {
      room(g, { w: 3, d: 30, h: 3.2, wall: '#f4f6f8', floor: '#eef1f4', ceil: '#ffffff' });
      light(new THREE.HemisphereLight('#ffffff', '#e8eef5', 2.4), 0, 3, 0);
      for (let i = 0; i < 6; i++) light(new THREE.PointLight('#ffffff', 4, 8, 1.4), 0, 3.0, -12 + i * 5);
      spot('a', -0.45, 0, Math.PI / 2 - 0.2); spot('b', 0.45, 0, -Math.PI / 2 + 0.2); spot('center', 0, 0, 0); spot('mid', -0.5, 0.2, 0.3); spot('mid2', 0.5, 0.2, -0.3);
      S.mood = { exposure: 1.15, tint: [1.0, 1.0, 1.04], sat: 0.6, contrast: 0.95, bloom: 1.6, hemi: 1.2, fog: ['#f4f7fb', 3, 22], key: 6, fill: 3, rim: 10, rimColor: '#ffffff' };
      break;
    }
    case 'cezaevi_gorus': {
      room(g, { w: 4, d: 4, h: 2.6, wall: '#7d9b86', floorMat: M('#8f8f88', 0.7), ceil: '#c9cfc9' });
      box(4, 0.9, 0.5, M('#6c7a70', 0.6), 0, 0.45, 0, g); box(4, 0.04, 0.6, M('#9aa69e', 0.4), 0, 0.92, 0, g);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.6), new THREE.MeshPhysicalMaterial({ color: C('#d8e6e6'), roughness: 0.05, transmission: 0.0, transparent: true, opacity: 0.16 }));
      glass.position.set(0, 1.75, 0); g.add(glass);
      for (const x of [-1.2, 0, 1.2]) box(0.05, 1.6, 0.08, M('#4d5a52', 0.5, 0.5), x + 0.6, 1.75, 0, g);
      for (const z of [-0.35, 0.35]) { const ph = box(0.07, 0.22, 0.06, M('#1c1c1c', 0.5), 0.45, 1.4, z, g); }
      light(new THREE.PointLight('#e8f0e4', 8, 6, 1.6), 0, 2.4, 0.8); light(new THREE.PointLight('#e8f0e4', 6, 6, 1.6), 0, 2.4, -0.8);
      S.anchors.glass = V(0.0, 1.3, 0.0); S.anchors.glass_dir = 0;
      spot('visitor', 0.0, 0.75, Math.PI, 0); spot('visitor2', 0.55, 0.85, Math.PI - 0.2, 0); spot('inmate', 0.1, -0.75, 0, 0); spot('center', 0.0, 0.75, Math.PI); spot('mid', 0.55, 0.85, Math.PI - 0.2); spot('mid2', 0.1, -0.75, 0);
      S.mood = { exposure: 1.2, tint: [0.98, 1.02, 0.98], sat: 0.88, contrast: 1.08, bloom: 0.7, hemi: 0.4, key: 12, keyColor: '#f4f0e4', fill: 2, rim: 7 };
      break;
    }
    default: {
      // tanımsız mekân: nötr karanlık stüdyo (geliştirme sırasında görünür uyarı)
      room(g, { w: 6, d: 6, h: 3, wall: '#30343c', floor: '#22252b', ceil: '#202226' });
      light(new THREE.PointLight('#ffffff', 10, 10, 1.5), 1, 2.5, 2);
      spot('center', 0, 0, Math.PI);
      S.mood = { exposure: 1.0, tint: [1, 1, 1], sat: 1, contrast: 1.05, bloom: 0.6, hemi: 0.3 };
    }
  }
  if (!S.spots.center) spot('center', 0, 0, Math.PI);
  return S;
}
