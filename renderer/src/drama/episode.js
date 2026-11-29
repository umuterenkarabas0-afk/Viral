// Bölüm çalıştırıcısı: çekim planına göre mekân + oyuncu + kamera; her kare yalnızca t'nin fonksiyonu.
import * as THREE from 'three';
import { Human, EXPR } from './human.js';
import { buildLocation } from './sets.js';
import { Post } from '../post.js';

const W = 1080, H = 1920;
const ease = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const lerp = (a, b, k) => a + (b - a) * k;
function noise(t, s) { return Math.sin(t * 1.7 + s) * 0.5 + Math.sin(t * 2.9 + s * 1.3) * 0.3 + Math.sin(t * 5.3 + s * 2.1) * 0.2; }

const FRAMING = {
  close: { dist: 0.95, fov: 24, target: 'face', h: 0.0 },
  xclose: { dist: 0.5, fov: 22, target: 'eyes', h: 0.0 },
  medium: { dist: 1.75, fov: 30, target: 'chest', h: 0.12 },
  wide: { dist: 4.0, fov: 40, target: 'hips', h: 0.55 },
  full: { dist: 3.0, fov: 36, target: 'hips', h: 0.35 },
  low: { dist: 1.3, fov: 34, target: 'face', h: -0.55 },
  high: { dist: 1.6, fov: 32, target: 'face', h: 0.75 },
};

export async function build(scene, camera, renderer, spec, ro) {
  const scale = ro.scale ?? 0.75;
  renderer.setPixelRatio(scale); renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.NoToneMapping;
  const post = new Post(renderer, Math.round(W * scale), Math.round(H * scale), { msaa: ro.msaa ?? 0 });
  const hemi = new THREE.HemisphereLight('#c8d6ff', '#2a2420', 0.2); scene.add(hemi);
  scene.add(camera);
  // oyuncuyu izleyen üçlü ışık (ana / dolgu / kontra): yüzler her çekimde okunur
  const key = new THREE.SpotLight('#ffe6cc', 0, 9, 0.5, 0.65, 1.3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  const fill = new THREE.PointLight('#b9cdf5', 0, 7, 1.5);
  const rim = new THREE.SpotLight('#a8c6ff', 0, 9, 0.55, 0.6, 1.3);
  scene.add(key, key.target, fill, rim, rim.target);

  // mekânlar (kullanılanlar), birbirinden uzak
  const locs = {};
  const ctx = { renderer, Human, EXPR };
  let k = 0;
  for (const sh of spec.shots) {
    if (sh.loc && !locs[sh.loc]) {
      const L = buildLocation(sh.loc, ctx);
      L.offset = new THREE.Vector3(k * 200, 0, 0); k++;
      L.group.position.copy(L.offset); scene.add(L.group);
      locs[sh.loc] = L;
    }
  }
  // oyuncular
  const people = {};
  let seed = 1;
  for (const sh of spec.shots) for (const c of sh.cast || []) {
    const key = c.id + '|' + (c.wear || '');
    if (!people[key]) { const h = new Human(c.id, c.wear || null, seed++); h.group.visible = false; scene.add(h.group); people[key] = h; }
  }
  // elde tutulan objeler (sağ ele takılır, çekime göre görünür)
  const PM = (c, r = 0.5, m = 0, x = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: r, metalness: m, ...x });
  function makeProp(kind) {
    const g = new THREE.Group();
    const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
    if (kind === 'phone') {
      add(new THREE.BoxGeometry(0.07, 0.145, 0.009), PM('#101012', 0.25, 0.6), 0, -0.07, 0.03);
      add(new THREE.PlaneGeometry(0.064, 0.135), new THREE.MeshBasicMaterial({ color: new THREE.Color('#bcd8ff'), toneMapped: false }), 0, -0.07, 0.0356);
      const l = new THREE.PointLight('#bcd8ff', 0.8, 0.9, 1.6); l.position.set(0, -0.07, 0.15); g.add(l);
      g.rotation.set(-0.3, 0, 0);
    } else if (kind === 'bottle') {
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 12), PM('#3b6b44', 0.05, 0.3, { transparent: true, opacity: 0.8 }), 0, -0.1, 0.03);
      add(new THREE.CylinderGeometry(0.012, 0.02, 0.08, 10), PM('#3b6b44', 0.05, 0.3, { transparent: true, opacity: 0.8 }), 0, 0.04, 0.03);
    } else if (kind === 'pistol') {
      add(new THREE.BoxGeometry(0.03, 0.03, 0.17), PM('#1a1a1a', 0.35, 0.8), 0, -0.05, 0.1);
      add(new THREE.BoxGeometry(0.028, 0.1, 0.04), PM('#151515', 0.5, 0.5), 0, -0.1, 0.03, 0.2, 0, 0);
    } else if (kind === 'syringe') {
      add(new THREE.CylinderGeometry(0.01, 0.01, 0.12, 10), PM('#e8f2f4', 0.1, 0.1, { transparent: true, opacity: 0.8 }), 0, -0.07, 0.05, Math.PI / 2, 0, 0);
      add(new THREE.CylinderGeometry(0.0015, 0.0015, 0.06, 6), PM('#d8d8d8', 0.2, 1.0), 0, -0.07, 0.14, Math.PI / 2, 0, 0);
    } else if (kind === 'notebook' || kind === 'file') {
      add(new THREE.BoxGeometry(0.16, 0.22, 0.025), PM(kind === 'file' ? '#c9a86b' : '#141414', 0.6), 0, -0.1, 0.04);
    } else if (kind === 'cigarette') {
      add(new THREE.CylinderGeometry(0.004, 0.004, 0.08, 6), PM('#f2efe8', 0.8), 0.02, -0.11, 0.03, 0, 0, Math.PI / 2);
      add(new THREE.SphereGeometry(0.005, 6, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7a2a'), toneMapped: false }), 0.06, -0.11, 0.03);
    } else if (kind === 'lollipop') {
      add(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 6), PM('#ffffff', 0.6), 0, -0.02, 0.03);
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 20), PM('#ff4f8b', 0.3), 0, 0.05, 0.03, Math.PI / 2, 0, 0);
    } else if (kind === 'crayons') {
      for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(0.005, 0.005, 0.09, 6), PM(['#e63946', '#2a9d8f', '#f4a261', '#457b9d'][i], 0.6), -0.015 + i * 0.01, -0.08, 0.03);
    } else if (kind === 'key') {
      add(new THREE.BoxGeometry(0.012, 0.05, 0.003), PM('#c9b26b', 0.3, 0.9), 0, -0.08, 0.03);
    }
    g.visible = false;
    return g;
  }
  const propCache = new Map();
  function propFor(h, kind) {
    const k = h.seed + ':' + kind;
    if (!propCache.has(k)) { const g = makeProp(kind); h.j.wrR.add(g); propCache.set(k, g); }
    return propCache.get(k);
  }
  const speak = spec.speak || {};
  const fx = spec.fx || { shake: [], flash: [], beats: [] };

  function shotAt(t) {
    let i = 0;
    for (let j = 0; j < spec.shots.length; j++) if (spec.shots[j].t0 <= t + 1e-6) i = j;
    return i;
  }
  function speaking(id, t) {
    for (const [a, b] of speak[id] || []) if (t >= a && t <= b) return true;
    return false;
  }

  let lastLoc = null;
  return {
    frame(t) {
      const si = shotAt(t), sh = spec.shots[si];
      const u = (t - sh.t0) / Math.max(0.1, sh.t1 - sh.t0);
      const L = locs[sh.loc] || Object.values(locs)[0];
      if (lastLoc !== L) { for (const l of Object.values(locs)) l.group.visible = false; L.group.visible = true; lastLoc = L; }
      for (const fn of L.updates) fn(t);
      if (L.props.monitor) L.props.monitor.ecg.draw(t, !!sh.flatline);
      if (L.props.monitor2) L.props.monitor2.ecg.draw(t + 0.37, !!sh.flatline || !!sh.flatline2);
      if (L.props.newDrawing) L.props.newDrawing.visible = !!sh.newdrawing;
      // oyuncuları yerleştir
      for (const h of Object.values(people)) h.group.visible = false;
      const placed = {};
      for (const c of sh.cast || []) {
        const key = c.id + '|' + (c.wear || '');
        const h = people[key];
        const sp = (L.spots[c.spot] || L.spots.center);
        h.group.visible = !c.hidden;
        h.group.position.set(L.offset.x + sp.pos.x + (c.dx || 0), sp.pos.y + (c.dy || 0), L.offset.z + sp.pos.z + (c.dz || 0));
        h.group.rotation.y = (c.rot != null ? c.rot : sp.rot);
        placed[c.id] = { h, c, key };
      }
      for (const { h, c, key } of Object.values(placed)) {
        let headTurn = 0;
        if (c.lookAt && placed[c.lookAt]) {
          const o = placed[c.lookAt].h.group.position, p = h.group.position;
          const ang = Math.atan2(o.x - p.x, o.z - p.z) - h.group.rotation.y;
          headTurn = Math.max(-0.9, Math.min(0.9, Math.atan2(Math.sin(ang), Math.cos(ang))));
        }
        if (c.turn) headTurn += c.turn;
        const e = { ...(EXPR[c.expr] || EXPR.neutral) };
        if (speaking(c.id, t)) e.open = Math.max(e.open || 0, 0.12 + 0.38 * Math.abs(Math.sin(t * 17 + h.seed) * Math.sin(t * 7.3 + h.seed * 2)));
        if (c.look) e.look = c.look;
        h.update(t, c.pose || 'stand', e, 1, { headTurn, headTilt: c.tilt || 0 });
        for (const [k2, g2] of propCache) if (k2.startsWith(h.seed + ':')) g2.visible = false;
        if (c.prop) propFor(h, c.prop).visible = true;
        if (h.beads) h.beads.visible = !c.prop || c.prop === 'beads';
      }
      // ------------------------------------------------ kamera
      const cam = sh.cam || { type: 'wide' };
      const off = L.offset;
      let pos = new THREE.Vector3(), tgt = new THREE.Vector3(), fov = 30;
      const mv = sh.move || 'drift';
      let distK = 1, yawAdd = 0, tgtY = 0, fovK = 1;
      const camUp = new THREE.Vector3(0, 1, 0);
      const uu = ease(u);
      if (mv === 'push_in') distK = lerp(1.12, 0.9, uu);
      else if (mv === 'pull_out') distK = lerp(0.88, 1.12, uu);
      else if (mv === 'drift') { yawAdd = lerp(-0.07, 0.07, uu); distK = lerp(1.0, 0.95, uu); }
      else if (mv === 'pan_up') tgtY = lerp(-0.12, 0.08, uu);
      else if (mv === 'pan_down') tgtY = lerp(0.1, -0.1, uu);
      else if (mv === 'pan_left') yawAdd = lerp(0.12, -0.12, uu);
      else if (mv === 'pan_right') yawAdd = lerp(-0.12, 0.12, uu);
      else if (mv === 'crash_in') distK = lerp(1.35, 0.85, Math.pow(Math.min(1, u * 2.2), 0.6));
      else if (mv === 'hook') distK = lerp(1.35, 0.92, ease(Math.min(1, (t - sh.t0) / 2.0)));
      else if (mv === 'tight') distK = lerp(0.72, 0.66, uu);
      const P = (id) => placed[id] && placed[id].h;
      const subject = P(cam.target) || Object.values(placed)[0]?.h;
      if (cam.type === 'mirror' && subject) {
        // karakterin omzunun üstünden aynaya: yansımadaki yüz görünür
        const m = L.anchors.mirror.clone().add(off);
        const f = subject.anchor('face');
        const side = cam.side ?? 1;
        pos.set(f.x + 0.22 * side, f.y + 0.06, f.z + 0.5 * distK);
        tgt.set(m.x - 0.04 * side, f.y - 0.02 + tgtY, m.z);
        fov = 26 * fovK;
      } else if (cam.type === 'insert') {
        let a, dirY;
        if (cam.anchor && cam.anchor.includes(':')) { const [cid, an] = cam.anchor.split(':'); a = P(cid) ? P(cid).anchor(an) : off.clone(); dirY = P(cid) ? P(cid).group.rotation.y : 0; }
        else { a = (L.anchors[cam.anchor] || new THREE.Vector3()).clone().add(off); dirY = L.anchors[cam.anchor + '_dir'] ?? Math.PI; }
        if (cam.face != null) dirY = cam.face;
        const d = (cam.dist || 0.45) * distK, yaw = (cam.yaw ?? 0.25) + yawAdd, el = cam.elev ?? 0.15;
        pos.set(a.x + Math.sin(dirY + yaw) * d * Math.cos(el), a.y + Math.sin(el) * d, a.z + Math.cos(dirY + yaw) * d * Math.cos(el));
        tgt.copy(a); tgt.y += tgtY * 0.3;
        fov = cam.fov || 28;
      } else if (cam.type === 'ots' && subject && P(cam.over)) {
        const A = P(cam.over), fa = A.anchor('face'), fb = subject.anchor('face');
        const dir = new THREE.Vector3().subVectors(fa, fb).setY(0).normalize();
        const right = new THREE.Vector3(dir.z, 0, -dir.x);
        pos.copy(fa).addScaledVector(dir, 0.55 * distK).addScaledVector(right, 0.28 * (cam.side ?? 1)); pos.y += 0.06;
        tgt.copy(fb); tgt.y += tgtY;
        fov = cam.fov || 30;
      } else if (cam.type === 'two' && Object.keys(placed).length) {
        const ids = cam.ids || Object.keys(placed);
        const c = new THREE.Vector3(); let n = 0; for (const id of ids) if (P(id)) { c.add(P(id).anchor('chest')); n++; }
        c.multiplyScalar(1 / Math.max(1, n));
        const spread = ids.length > 1 && P(ids[0]) && P(ids[1]) ? P(ids[0]).group.position.distanceTo(P(ids[1]).group.position) : 1;
        const yaw = (cam.yaw ?? 0.0) + yawAdd;
        const base = (L.spots[cam.from] ? L.spots[cam.from].rot : 0);
        // yatan biri varsa: daha yakın ve yukarıdan bak (yatak/yer çizgisinin üstünden)
        const anyLie = ids.some((id) => placed[id] && placed[id].c.pose === 'lie');
        const d = (anyLie ? 1.5 + spread * 0.9 : 2.1 + spread * 1.3) * distK * (cam.distK || 1);
        const fwd = cam.dir != null ? cam.dir : base;
        pos.set(c.x + Math.sin(fwd + yaw) * d, c.y + (cam.h ?? (anyLie ? 1.05 : 0.15)), c.z + Math.cos(fwd + yaw) * d);
        tgt.copy(c); tgt.y += tgtY + 0.05;
        fov = cam.fov || 34;
      } else if (cam.type === 'free') {
        pos.set(...cam.pos).add(off); tgt.set(...cam.at).add(off);
        const dv = new THREE.Vector3().subVectors(pos, tgt).multiplyScalar(distK); pos.copy(tgt).add(dv); tgt.y += tgtY;
        fov = cam.fov || 40;
      } else if (subject) {
        const F = FRAMING[cam.type] || FRAMING.medium;
        const lying = Object.values(placed).some((o) => o.h === subject && o.c.pose === 'lie');
        const a = subject.anchor(lying && F.target === 'hips' ? 'chest' : F.target);
        const face = subject.group.rotation.y;
        const yaw = (cam.yaw ?? 0.32) + yawAdd;
        const d = F.dist * distK * (cam.distK || 1);
        if (lying) {
          // sırtüstü yatan: yüz yukarı bakar → kamerayı yatağın yanından, yüzün üstüne kaldır
          const el = 0.95, hd = face + Math.PI / 2 + yaw * 0.35;
          pos.set(a.x + Math.sin(hd) * d * Math.cos(el), a.y + Math.sin(el) * d * 1.05, a.z + Math.cos(hd) * d * Math.cos(el));
          camUp.set(-Math.sin(face), 0, -Math.cos(face)); // baş kadrajın üstünde kalsın
        } else pos.set(a.x + Math.sin(face + yaw) * d, a.y + F.h + (cam.h || 0), a.z + Math.cos(face + yaw) * d);
        tgt.copy(a); tgt.y += tgtY + (F.target === 'hips' ? 0.35 : 0);
        fov = (cam.fov || F.fov);
      } else {
        pos.set(off.x + 0, 1.6, off.z + 3); tgt.set(off.x, 1.2, off.z); fov = 40;
      }
      // ------------------------------------------------ ışık düzeni (konuya göre)
      {
        const md0 = L.mood || {};
        const f = (cam.type === 'insert' || cam.type === 'free') ? tgt.clone() : (subject ? subject.anchor('face') : tgt.clone());
        const d = new THREE.Vector3().subVectors(pos, f).setY(0); if (d.lengthSq() < 1e-6) d.set(0, 0, 1); d.normalize();
        const side = md0.keySide ?? 1;
        const ang = 0.75 * side;
        const kd = new THREE.Vector3(d.x * Math.cos(ang) - d.z * Math.sin(ang), 0, d.x * Math.sin(ang) + d.z * Math.cos(ang));
        const wide = cam.type === 'wide' || cam.type === 'free' || cam.type === 'two';
        key.position.copy(f).addScaledVector(kd, wide ? 3.2 : 1.6); key.position.y += wide ? 1.8 : 0.75;
        key.target.position.copy(f); key.angle = wide ? 0.75 : 0.42;
        key.color.set(md0.keyColor || '#ffe6cc'); key.intensity = (md0.key ?? 14) * (wide ? 2.2 : 1) * (sh.keyK || 1);
        const fd = new THREE.Vector3(d.x * Math.cos(-0.9 * side) - d.z * Math.sin(-0.9 * side), 0, d.x * Math.sin(-0.9 * side) + d.z * Math.cos(-0.9 * side));
        fill.position.copy(f).addScaledVector(fd, 1.4); fill.position.y += 0.2; fill.intensity = (md0.fill ?? 1.6) * (wide ? 2 : 1);
        fill.color.set(md0.fillColor || '#b9cdf5');
        rim.position.copy(f).addScaledVector(d, -1.6).addScaledVector(kd, -0.5); rim.position.y += 1.0; rim.target.position.copy(f);
        rim.intensity = (md0.rim ?? 9) * (wide ? 1.5 : 1); rim.color.set(md0.rimColor || '#a8c6ff');
      }
      // el kamerası + sarsıntı + kalp atışı nabzı
      let sk = 0;
      for (const [t0, a] of fx.shake || []) { const d = t - t0; if (d >= 0 && d < 0.6) sk += a * Math.exp(-d * 7); }
      let pulse = 0;
      for (const tb of fx.beats || []) for (const [o, a] of [[0, 1], [0.22, 0.6]]) { const d = t - tb - o; if (d > -0.05 && d < 0.3) pulse += a * Math.exp(-(((d - 0.03) / 0.07) ** 2)); }
      const hand = cam.type === 'wide' ? 0.004 : 0.0025;
      pos.x += noise(t * 0.6, 1) * hand + sk * 0.03 * noise(t * 31, 2);
      pos.y += noise(t * 0.55, 4) * hand + sk * 0.025 * noise(t * 29, 5);
      camera.fov = fov * (1 - pulse * 0.025);
      camera.near = 0.02; camera.far = 200;
      camera.position.copy(pos); camera.up.copy(camUp); camera.lookAt(tgt);
      camera.rotateZ(noise(t * 0.4, 9) * 0.004 + sk * 0.02 * noise(t * 23, 7) + (cam.roll || 0));
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      // ------------------------------------------------ son işlem / renk
      const md = L.mood || {};
      hemi.intensity = md.hemi ?? 0.2;
      if (md.fog) { scene.fog = scene.fog || new THREE.Fog(md.fog[0], md.fog[1], md.fog[2]); scene.fog.color.set(md.fog[0]); scene.fog.near = md.fog[1]; scene.fog.far = md.fog[2]; scene.background = new THREE.Color(md.fog[0]); }
      else { scene.fog = null; scene.background = new THREE.Color('#05070a'); }
      const pu = post.u;
      pu.uTime.value = t;
      pu.uExposure.value = (md.exposure ?? 1.05) * (sh.exposure || 1);
      pu.uTint.value.setRGB(...(sh.filter === 'flashback' ? [1.12, 1.0, 0.82] : (md.tint || [1, 1, 1])));
      pu.uSat.value = sh.filter === 'flashback' ? 0.35 : (md.sat ?? 1.0);
      pu.uContrast.value = md.contrast ?? 1.08;
      pu.uBloom.value = (md.bloom ?? 0.7) * 0.7;
      pu.uVig.value = 0.7 + pulse * 0.25;
      pu.uGrain.value = sh.filter === 'flashback' ? 0.08 : 0.04;
      pu.uCA.value = 0.0018 + sk * 0.006;
      let fl = 0;
      for (const [t0, a] of fx.flash || []) { const d = t - t0; if (d >= 0 && d < 0.4) fl = Math.max(fl, a * Math.exp(-d * 10)); }
      const cut = t - sh.t0;
      pu.uFlash.value = fl;
      pu.uBlur.value = 0; pu.uZoom.value = 0; pu.uDream.value = sh.filter === 'dream' ? 0.6 : 0; pu.uFade.value = 0; pu.uFish.value = 0;
      if (cut < 0.12 && si > 0 && sh.whip) { pu.uBlur.value = 0.12 * (1 - cut / 0.12); pu.uBlurDir.value.set(1, 0.05); }
      const focusD = subject ? camera.position.distanceTo(cam.type === 'insert' ? tgt : subject.anchor('face')) : 3;
      pu.uFocus.value = focusD; pu.uNear.value = camera.near; pu.uFar.value = camera.far;
      pu.uDof.value = cam.type === 'wide' ? 0.35 : (cam.type === 'insert' || cam.type === 'xclose' ? 1.4 : 1.0);
      post.render(scene, camera);
    },
  };
}
