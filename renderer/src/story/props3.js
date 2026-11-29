// "Boş Masa" dizisi için ek modeller ve dokular: çaydanlık, askılı tepsi, kırık bardak, buhar,
// pencere, tezgâh, mektup destesi, mektup, fenerin seyir defteri.
import * as THREE from 'three';
import { mulberry32 } from '../util.js';
import { canvasTex, handText } from './textures.js';
import { M, glowTexture, makeTeaGlass } from './props.js';

const shadow = (o) => { o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };
const steel = () => M('#c9ced6', 0.22, 0.92);

// ------------------------------------------------------------------ dokular
function paperBg(g, w, h, base = '#f1e9d4', seed = 3, age = 0.3) {
  const r = mulberry32(seed);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(${120 + r() * 60},${100 + r() * 50},${60 + r() * 40},${0.02 + r() * 0.04})`;
    g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3);
  }
  const grd = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.75);
  grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, `rgba(120,80,30,${age})`);
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
}

// El yazısı mektup (Kemal'den Hamdi'ye)
export function letterTexture(lines, { date = '', sign = '— Kemal', seed = 41 } = {}) {
  return canvasTex(900, 1200, (g, w, h) => {
    paperBg(g, w, h, '#f3ecd8', seed, 0.22);
    g.strokeStyle = 'rgba(70,110,170,0.18)'; g.lineWidth = 2;
    for (let y = 230; y < h - 60; y += 118) { g.beginPath(); g.moveTo(40, y + 18); g.lineTo(w - 40, y + 18); g.stroke(); }
    // sağa yaslı satırlar kâğıttan taşmasın: genişliği ölç
    const rightX = (text, size) => { g.font = `600 ${size}px Caveat, cursive`; return w - 70 - g.measureText(text).width * 1.03; };
    if (date) handText(g, date, rightX(date, 64), 120, 64, '#2a3f7a', seed + 1, -0.02);
    lines.forEach((ln, i) => handText(g, ln, 70, 230 + i * 118, 104, '#1f3a8a', seed + 3 + i, -0.035));
    if (sign) handText(g, sign, rightX(sign, 96), 230 + lines.length * 118 + 40, 96, '#1f3a8a', seed + 30, -0.04);
    // katlama izleri
    g.fillStyle = 'rgba(90,60,20,0.10)'; g.fillRect(0, h / 3 - 2, w, 4); g.fillRect(0, (2 * h) / 3 - 2, w, 4);
  });
}

// Zarf: pul, damga, adres
export function envelopeTexture(seed = 1) {
  return canvasTex(512, 300, (g, w, h) => {
    const r = mulberry32(seed);
    paperBg(g, w, h, ['#efe4c8', '#f2ead6', '#e9dcc0'][seed % 3], seed, 0.25);
    g.fillStyle = ['#b23a2a', '#2a5a8a', '#3a7a4a'][seed % 3]; g.fillRect(w - 96, 22, 70, 84);
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.setLineDash([4, 4]); g.lineWidth = 3; g.strokeRect(w - 92, 26, 62, 76); g.setLineDash([]);
    g.strokeStyle = 'rgba(40,40,60,0.55)'; g.lineWidth = 3;
    g.beginPath(); g.arc(w - 120, 92, 42, 0, Math.PI * 2); g.stroke();
    g.font = '800 15px Montserrat'; g.fillStyle = 'rgba(40,40,60,0.6)'; g.textAlign = 'center'; g.fillText('İZMİR', w - 120, 90); g.fillText(String(1996 + Math.floor(r() * 30)), w - 120, 108);
    g.textAlign = 'left';
    handText(g, 'Hamdi Bey', 60, 170, 46, '#1f3a8a', seed + 2, -0.03);
    handText(g, 'Liman Kahvehanesi', 60, 222, 38, '#1f3a8a', seed + 3, -0.03);
    handText(g, 'Karadeniz', 60, 268, 38, '#1f3a8a', seed + 4, -0.03);
  });
}

// Fenerin seyir defteri: iki sayfa, saat sütunu, el yazısı kayıtlar
export function logbookTexture(rows, { title = 'FENER SEYİR DEFTERİ', page = '14 Kasım 1996', key = -1 } = {}) {
  return canvasTex(1600, 1100, (g, w, h) => {
    paperBg(g, w, h, '#ece2c6', 61, 0.32);
    g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(w / 2 - 4, 0, 8, h);
    const grd = g.createLinearGradient(w / 2 - 60, 0, w / 2 + 60, 0);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(0.5, 'rgba(60,40,10,0.25)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(w / 2 - 60, 0, 120, h);
    g.fillStyle = '#5a1a12'; g.font = '800 30px Montserrat'; g.fillText(title, 60, 70); g.fillText(page.toUpperCase(), w / 2 + 50, 70);
    g.strokeStyle = 'rgba(90,40,30,0.45)'; g.lineWidth = 2;
    for (const x0 of [0, w / 2]) {
      for (let y = 110; y < h; y += 82) { g.beginPath(); g.moveTo(x0 + 40, y); g.lineTo(x0 + w / 2 - 40, y); g.stroke(); }
      g.beginPath(); g.moveTo(x0 + 190, 100); g.lineTo(x0 + 190, h - 20); g.stroke();
    }
    rows.forEach(([time, text], i) => {
      const col = i < 6 ? 0 : w / 2, row = i % 6;
      const y = 175 + row * 164;
      const big = i === key;
      handText(g, time, col + 55, y, big ? 60 : 52, '#23305e', 70 + i, -0.01);
      const words = text.split(' ');
      let line = '', yy = y, lines = [];
      for (const wd of words) { if ((line + ' ' + wd).trim().length > 22) { lines.push(line.trim()); line = wd; } else line += ' ' + wd; }
      lines.push(line.trim());
      lines.slice(0, 2).forEach((ln, k) => handText(g, ln, col + 210, yy + k * 78, big ? 64 : 54, big ? '#141c3e' : '#23305e', 90 + i * 3 + k, -0.015));
    });
  });
}

// ------------------------------------------------------------------ modeller
// Çift katlı Türk çaydanlığı (altta su, üstte demlik), küçük ocağın üstünde
export function makeCaydanlik() {
  const g = new THREE.Group();
  const lathe = (pts, m, seg = 28) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), m);
  const st = steel();
  const low = lathe([[0, 0], [0.105, 0], [0.13, 0.03], [0.135, 0.1], [0.12, 0.17], [0.085, 0.2], [0.07, 0.205]], st); g.add(low);
  const upper = lathe([[0, 0.2], [0.06, 0.2], [0.085, 0.23], [0.09, 0.29], [0.07, 0.33], [0.045, 0.345], [0, 0.35]], st); g.add(upper);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 8), M('#1a1a1a', 0.4)); knob.position.y = 0.36; g.add(knob);
  for (const [y, r, rad] of [[0.2, 0.135, 0.11], [0.33, 0.09, 0.07]]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.008, 8, 24, Math.PI), M('#1a1a1a', 0.5)); h.position.set(0, y, 0); h.rotation.y = Math.PI / 2; g.add(h);
  }
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.016, 0.14, 10), st); spout.position.set(0.14, 0.1, 0); spout.rotation.z = -0.9; g.add(spout);
  const spout2 = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.012, 0.09, 10), st); spout2.position.set(0.1, 0.28, 0); spout2.rotation.z = -0.9; g.add(spout2);
  // ocak
  const stove = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.05, 24), M('#1d1d1f', 0.5, 0.6)); stove.position.y = -0.03; g.add(stove);
  const flame = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 6, 24), new THREE.MeshBasicMaterial({ color: '#5aa0ff', transparent: true, opacity: 0.85 }));
  flame.rotation.x = Math.PI / 2; flame.position.y = -0.002; g.add(flame);
  g.userData.flame = flame;
  return shadow(g);
}

// Askılı çay tepsisi (n bardak)
export function makeTray(n = 1) {
  const g = new THREE.Group();
  const st = steel();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.165, 0.01, 36), st); g.add(plate);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.006, 6, 36), st); rim.rotation.x = Math.PI / 2; rim.position.y = 0.006; g.add(rim);
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.006, 6, 24, Math.PI), st); arc.position.y = 0.0; g.add(arc);
  const grip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), st); grip.position.y = 0.15; g.add(grip);
  const pos = n === 1 ? [[0, 0.06]] : n === 2 ? [[-0.06, 0.05], [0.06, 0.05]] : [[-0.07, 0.05], [0.07, 0.05], [0, -0.08]];
  for (const [x, z] of pos.slice(0, n)) { const gl = makeTeaGlass(); gl.position.set(x, 0.006, z); g.add(gl); }
  g.userData.handleTop = 0.15;
  return shadow(g);
}

// Yere düşmüş tepsi: yan yatmış tepsi, kırık cam, dökülmüş çay
export function makeDroppedTray(seed = 7) {
  const r = mulberry32(seed);
  const g = new THREE.Group();
  const st = steel();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.165, 0.01, 36), st); plate.position.set(0.05, 0.03, 0); plate.rotation.set(0.2, 0, 0.15); g.add(plate);
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.006, 6, 24, Math.PI), st); arc.position.set(0.05, 0.03, 0); arc.rotation.set(Math.PI / 2 - 0.1, 0, 0.6); g.add(arc);
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.28, 32), new THREE.MeshStandardMaterial({ color: '#5a1a08', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 }));
  puddle.rotation.x = -Math.PI / 2; puddle.position.set(-0.1, 0.003, 0.1); puddle.scale.set(1.2, 0.8, 1); g.add(puddle);
  const glassM = new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.45, roughness: 0.05, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
  for (let i = 0; i < 16; i++) {
    const s = 0.012 + r() * 0.03;
    const tri = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(s, 0, s * 0.3), new THREE.Vector3(s * 0.4, 0, s)]), glassM);
    tri.geometry.setIndex([0, 1, 2]); tri.geometry.computeVertexNormals();
    const a = r() * Math.PI * 2, d = 0.08 + r() * 0.35;
    tri.position.set(Math.cos(a) * d - 0.05, 0.006 + r() * 0.01, Math.sin(a) * d + 0.05); tri.rotation.set((r() - 0.5) * 0.4, r() * 6, (r() - 0.5) * 0.4);
    g.add(tri);
  }
  const sauc = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.008, 20), M('#e8e8e8', 0.3)); sauc.position.set(-0.25, 0.012, -0.08); sauc.rotation.z = 0.25; g.add(sauc);
  return shadow(g);
}

// Bardaktan yükselen buhar (sprite'lar; animateSteam ile hareket eder)
export function makeSteam(n = 6, seed = 3) {
  const r = mulberry32(seed);
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
    s.userData.seed = [r(), r(), r()];
    g.add(s);
  }
  return g;
}

export function animateSteam(g, t, strength = 1) {
  if (!g.visible) return;
  g.children.forEach((s, i) => {
    const [a, b, c] = s.userData.seed;
    const life = (t * 0.32 + a + i / g.children.length) % 1;
    s.position.set(Math.sin(t * 1.3 + i * 2.1) * 0.012 * (1 + life * 3), 0.1 + life * 0.32, Math.cos(t * 1.1 + i) * 0.01 * (1 + life * 2));
    const sc = 0.035 + life * 0.11 * (0.7 + b * 0.6);
    s.scale.set(sc, sc * 1.4, 1);
    s.material.opacity = strength * 0.16 * Math.sin(life * Math.PI) * (0.6 + c * 0.4);
  });
}

// Pencere: çerçeve, kayıt, cam (rengi günün saatine göre değişir)
export function makeWindow(w = 1.3, h = 1.1) {
  const g = new THREE.Group();
  const fm = M('#5a3a24', 0.7);
  const glassM = new THREE.MeshBasicMaterial({ color: '#f0c9a0', toneMapped: false });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassM); g.add(glass);
  for (const [x, y, sw, sh] of [[0, h / 2, w + 0.12, 0.08], [0, -h / 2, w + 0.16, 0.1], [-w / 2, 0, 0.08, h + 0.08], [w / 2, 0, 0.08, h + 0.08], [0, 0, 0.05, h], [0, 0.05, w, 0.05]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, 0.08), fm); b.position.set(x, y, 0.02); g.add(b);
  }
  // pervaz (iç denizlik)
  const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.04, 0.22), fm); sill.position.set(0, -h / 2 - 0.06, 0.1); g.add(sill);
  g.userData.glassM = glassM;
  return shadow(g);
}

// Ocak başı tezgâh: çaydanlık, ters dizilmiş bardaklar, şekerlik
export function makeCounter(woodTex) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.98, 2.0), M('#ffffff', 0.7, 0, { map: woodTex })); body.position.y = 0.49; g.add(body);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.04, 2.1), M('#d9d4c8', 0.35, 0.1)); top.position.y = 1.0; g.add(top);
  const cay = makeCaydanlik(); cay.position.set(0, 1.05, -0.55); g.add(cay); g.userData.caydanlik = cay;
  for (let i = 0; i < 10; i++) { const gl = makeTeaGlass(); gl.children[1].visible = false; gl.position.set(-0.12 + (i % 2) * 0.12, 1.02, 0.1 + Math.floor(i / 2) * 0.12); g.add(gl); }
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.07, 18), M('#e9e4da', 0.3)); bowl.position.set(0.15, 1.055, 0.55); g.add(bowl);
  const tray = makeTray(0); tray.position.set(-0.05, 1.03, 0.72); g.add(tray);
  return shadow(g);
}

// Masadaki mektup destesi (otuz yıllık)
export function makeEnvelopePile(n = 16, seed = 5) {
  const r = mulberry32(seed);
  const g = new THREE.Group();
  const side = M('#e8dcc0', 0.9);
  for (let i = 0; i < n; i++) {
    const top = new THREE.MeshStandardMaterial({ map: envelopeTexture(seed + i), roughness: 0.85 });
    const e = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.004, 0.13), [side, side, top, side, side, side]);
    e.position.set((r() - 0.5) * 0.025, 0.002 + i * 0.0045, (r() - 0.5) * 0.02); e.rotation.y = (r() - 0.5) * 0.25;
    g.add(e);
  }
  // ip
  const strM = M('#8a5a2a', 0.9);
  const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.235, n * 0.0045 + 0.004, 0.006), strM); s1.position.y = n * 0.00225; g.add(s1);
  return shadow(g);
}

export function makeFlatPaper(tex, w, h) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide }));
  m.receiveShadow = true;
  return m;
}

// Açık defter: kalın kapak + iki sayfa
export function makeLedger(tex) {
  const g = new THREE.Group();
  const cover = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.02, 0.43), M('#3a1a12', 0.7)); cover.position.y = 0.01; g.add(cover);
  const pages = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.016, 0.4), M('#e9dfc2', 0.9)); pages.position.y = 0.025; g.add(pages);
  const sheet = makeFlatPaper(tex, 0.58, 0.4); sheet.rotation.x = -Math.PI / 2; sheet.position.y = 0.0335; g.add(sheet);
  g.userData.sheet = sheet;
  return shadow(g);
}
