// Dram dizileri için düzgün oranlı, stilize-gerçekçi 3D insan karakteri.
// Kafa tek parça şekillendirilmiş bir mesh'tir (çene, elmacık, göz çukuru, kaş kemiği); burun, dudaklar, göz kapakları,
// kaşlar, kulaklar ayrı parçalardır. Saç/sakal/kıyafet karaktere özeldir. Poz + yüz ifadesi parametrelerle verilir
// ve her şey yalnızca t'nin fonksiyonudur (deterministik render).
// Koordinatlar: metre, ayaklar y=0, karakter +Z'ye bakar.
import * as THREE from 'three';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, k) => a + (b - a) * k;
const C = (c) => new THREE.Color(c);

function M(color, rough = 0.7, metal = 0, extra = {}) {
  return new THREE.MeshStandardMaterial({ color: C(color), roughness: rough, metalness: metal, ...extra });
}

function mesh(geo, mat, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast; m.receiveShadow = true;
  return m;
}

function hashNoise(x, y, z) {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

// ------------------------------------------------------------------ geometri yardımcıları
// Uzuv: tepede (y=0) r0, aşağıda (y=-len) r1 yarıçaplı, yuvarlak uçlu konik silindir
function limb(r0, r1, len, mat, seg = 18) {
  const g = new THREE.Group();
  const cyl = mesh(new THREE.CylinderGeometry(r0, r1, len, seg, 1, true), mat);
  cyl.position.y = -len / 2; g.add(cyl);
  const top = mesh(new THREE.SphereGeometry(r0, seg, 10), mat); g.add(top);
  const bot = mesh(new THREE.SphereGeometry(r1, seg, 10), mat); bot.position.y = -len; g.add(bot);
  return g;
}

// Lathe profili → gövde/etek gibi dönel parçalar; sx/sz ile elipsleştirilir
function latheShell(profile, mat, sx = 1, sz = 1, seg = 32, phiStart = 0, phiLen = Math.PI * 2) {
  const pts = profile.map(([y, r]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, seg, phiStart, phiLen);
  const m = mesh(g, mat);
  m.scale.set(sx, 1, sz);
  return m;
}

// Profilden (y → r) doğrusal ara değer
function profR(prof, y) {
  if (y <= prof[0][0]) return prof[0][1];
  for (let i = 1; i < prof.length; i++) if (y <= prof[i][0]) { const [y0, r0] = prof[i - 1], [y1, r1] = prof[i]; return lerp(r0, r1, (y - y0) / (y1 - y0)); }
  return prof[prof.length - 1][1];
}
// Gövdenin önüne oturan eğri yama (V yaka iç katmanı, önlük...). halfW(y): yarım açı (radyan)
function frontPatch(prof, sx, sz, y0, y1, halfW, grow, mat, nY = 18, nP = 16) {
  const pos = [], idx = [];
  for (let iy = 0; iy <= nY; iy++) {
    const y = lerp(y0, y1, iy / nY), r = profR(prof, y) * grow, hw = halfW(y);
    for (let ip = 0; ip <= nP; ip++) { const ph = lerp(-hw, hw, ip / nP); pos.push(Math.sin(ph) * r * sx, y, Math.cos(ph) * r * sz); }
  }
  for (let iy = 0; iy < nY; iy++) for (let ip = 0; ip < nP; ip++) {
    const a = iy * (nP + 1) + ip, b = a + 1, c = a + nP + 1, d = c + 1; idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return mesh(g, mat);
}

// ------------------------------------------------------------------ kafa şekli
function sculptHead(prm) {
  const g = new THREE.SphereGeometry(1, prm.hi ? 110 : 72, prm.hi ? 84 : 54);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const cols = [];
  if (prm.tone) prm._base = new THREE.Color(prm.skin);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let { x, y, z } = v;
    const ax = Math.abs(x);
    // çene: aşağı indikçe daralır, çene ucu öne çıkar
    // çene hattı: hafif daralma + çene köşesinde genişlik (erkekte köşeli), çene ucu yuvarlak
    const below = sm(-0.15, -1.0, y);
    x *= 1 - prm.jaw * 0.55 * Math.pow(below, 1.3);
    x *= 1 + prm.square * Math.exp(-((y + 0.62) ** 2) / 0.025) * sm(-0.3, 0.5, z);
    z *= 1 - 0.18 * Math.pow(below, 2) * sm(-0.2, -1, z);
    if (y < -0.45) z += 0.10 * prm.chin * sm(-0.45, -0.98, y) * sm(-0.2, 0.9, z);
    // yüz önü hafif düz
    if (z > 0) z *= 1 - 0.10 * sm(0.3, 1, z) * (1 - ax * 0.8);
    // kafatası arkası dolgun
    if (z < 0 && y > -0.35) { z *= 1 + 0.07 * sm(-0.35, 0.5, y); y += 0.04 * sm(-0.2, 0.7, y) * sm(0.0, -1.0, z); }
    // elmacık kemikleri
    const cb = Math.exp(-(((ax - 0.6) ** 2) / 0.025 + ((y + 0.06) ** 2) / 0.03)) * sm(0.0, 0.7, z);
    x += Math.sign(x) * 0.05 * cb * prm.cheek;
    z += 0.025 * cb;
    // göz çukurları
    const es = Math.exp(-(((ax - 0.36) ** 2) / 0.02 + ((y - 0.1) ** 2) / 0.014)) * sm(0.45, 0.95, z);
    z -= 0.085 * es;
    // kaş kemiği
    const br = Math.exp(-((y - 0.3) ** 2) / 0.008) * sm(0.45, 0.95, z) * (1 - 0.45 * ax);
    z += 0.045 * br * prm.brow;
    // ağız çevresi hafif çıkıntı
    const mz = Math.exp(-((x * x) / 0.09 + ((y + 0.45) ** 2) / 0.04)) * sm(0.5, 0.95, z);
    z += 0.035 * mz;
    // burun: kemer + uç + kanatlar (yüzle bütünleşik, yumuşak)
    if (prm.nose > 0) {
      const front = sm(0.72, 0.98, z);
      const rise = sm(0.24, -0.2, y) * sm(-0.36, -0.22, y);
      const w = lerp(0.006, 0.03, sm(0.12, -0.22, y));
      z += prm.nose * 0.2 * rise * Math.exp(-(x * x) / w) * front;
      const wing = Math.exp(-(((ax - 0.13) ** 2) / 0.004 + ((y + 0.26) ** 2) / 0.003)) * front;
      z += prm.nose * 0.05 * wing;
      // burun altı (filtrum) hafif girinti
      z -= 0.012 * Math.exp(-((x * x) / 0.004 + ((y + 0.35) ** 2) / 0.003)) * front;
    }
    // kulak hizasında hafif düzlük (kulak takılır)
    p.setXYZ(i, x * prm.sx, y * prm.sy, z * prm.sz);
    if (prm.tone) {
      // yanak/burun/dudak çevresi hafif kızıl, kaş altı ve çene altı hafif koyu
      const blush = Math.exp(-(((Math.abs(x) - 0.5) ** 2) / 0.05 + ((y + 0.2) ** 2) / 0.04)) * sm(0.3, 0.9, z) * 0.55
        + Math.exp(-((x * x) / 0.01 + ((y + 0.18) ** 2) / 0.03)) * sm(0.8, 1, z) * 0.35;
      const shade = Math.exp(-(((Math.abs(x) - 0.35) ** 2) / 0.03 + ((y - 0.2) ** 2) / 0.006)) * 0.25 + sm(-0.75, -1.0, y) * 0.2;
      const c = _skinC.copy(prm._base).lerp(_blushC, blush * 0.35).multiplyScalar(1 - shade * 0.35);
      cols.push(c.r, c.g, c.b);
    }
  }
  if (prm.tone) g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}
const _skinC = new THREE.Color(), _blushC = new THREE.Color('#c0554a');

// Göz bebeği dokusu (iris halkası, göz bebeği, ince limbus)
const _irisCache = {};
function irisTexture(color) {
  if (_irisCache[color]) return _irisCache[color];
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#f3efe8'; x.fillRect(0, 0, 128, 128);
  const g = x.createRadialGradient(64, 64, 6, 64, 64, 46);
  const base = C(color);
  const dark = base.clone().multiplyScalar(0.45), light = base.clone().lerp(C('#ffffff'), 0.25);
  g.addColorStop(0, '#' + light.getHexString()); g.addColorStop(0.55, '#' + base.getHexString()); g.addColorStop(1, '#' + dark.getHexString());
  x.fillStyle = g; x.beginPath(); x.arc(64, 64, 46, 0, Math.PI * 2); x.fill();
  x.strokeStyle = 'rgba(20,12,8,0.85)'; x.lineWidth = 5; x.beginPath(); x.arc(64, 64, 45, 0, Math.PI * 2); x.stroke();
  for (let k = 0; k < 40; k++) { const a = k / 40 * Math.PI * 2; x.strokeStyle = 'rgba(0,0,0,0.12)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(64 + Math.cos(a) * 16, 64 + Math.sin(a) * 16); x.lineTo(64 + Math.cos(a) * 42, 64 + Math.sin(a) * 42); x.stroke(); }
  x.fillStyle = '#0b0705'; x.beginPath(); x.arc(64, 64, 17, 0, Math.PI * 2); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  _irisCache[color] = t;
  return t;
}

// ------------------------------------------------------------------ karakter tanımları
export const CAST = {
  murat: { height: 1.78, build: 1.16, belly: 0.06, skin: '#c99273', hair: '#1b1512', hairStyle: 'messy', beard: 'messy', eye: '#3a2618', darkCircles: 0.55,
    outfit: 'jacket_hoodie', jacket: '#3e4632', inner: '#6b6e72', pants: '#2a2c31', shoes: '#1a1715', ring: true, jaw: 0.38, cheek: 1.0, brow: 1.1, male: true },
  murat_tiras: { height: 1.78, build: 1.14, belly: 0.04, skin: '#c99273', hair: '#1b1512', hairStyle: 'neat', beard: 'none', stubble: 0.25, eye: '#3a2618', darkCircles: 0.15,
    outfit: 'jacket_shirt', jacket: '#3e4632', inner: '#2c3d5a', pants: '#2a2c31', shoes: '#1a1715', ring: true, jaw: 0.38, cheek: 1.0, brow: 1.1, male: true },
  kerem: { height: 1.84, build: 0.98, skin: '#c48c6c', hair: '#221a16', grey: 0.55, hairStyle: 'neat', beard: 'trim', eye: '#2c1d14',
    outfit: 'jacket_sweater', jacket: '#1d2b46', inner: '#2b2b30', pants: '#23262e', shoes: '#151515', jaw: 0.42, cheek: 1.1, brow: 1.2, male: true },
  zeynep: { height: 1.64, build: 0.9, female: true, skin: '#d3a183', hair: '#2a1a14', hairStyle: 'bun', eye: '#4a2c1a', lips: '#a85b52',
    outfit: 'apron', jacket: '#6e5a73', inner: '#6e5a73', apron: '#efe9df', pants: '#2e2a33', shoes: '#2a2422', jaw: 0.5, cheek: 0.9, brow: 0.6 },
  defne: { height: 1.28, build: 0.72, child: true, female: true, skin: '#dcac8c', hair: '#2b1a12', hairStyle: 'braids', eye: '#4b2e1b', lips: '#c0706a',
    outfit: 'raincoat', jacket: '#f2c418', inner: '#e7e2d8', pants: '#3b4a66', shoes: '#c43d4f', jaw: 0.52, cheek: 0.8, brow: 0.4 },
  rustem: { height: 1.75, build: 1.08, belly: 0.09, skin: '#c49478', hair: '#d7d3cc', hairStyle: 'slick', beard: 'short_white', eye: '#2a2a2a',
    outfit: 'suit', jacket: '#7b7f86', inner: '#e9e7e1', pants: '#6f737a', shoes: '#1c1a19', beads: true, jaw: 0.4, cheek: 1.0, brow: 1.0, male: true },
  tayfun: { height: 1.94, build: 1.32, skin: '#bf8a6a', hair: '#141110', hairStyle: 'bald', beard: 'stubble', eye: '#231811',
    outfit: 'leather', jacket: '#161616', inner: '#2a2a2a', pants: '#1d1f24', shoes: '#111', neck: 1.35, jaw: 0.3, cheek: 1.0, brow: 1.4, male: true },
  ayla: { height: 1.69, build: 0.92, female: true, skin: '#cf9b7b', hair: '#121010', hairStyle: 'bob', eye: '#2a1a12', lips: '#9c4e4a',
    outfit: 'leather_shirt', jacket: '#1a1a1c', inner: '#eeeae4', pants: '#24252b', shoes: '#151515', badge: true, jaw: 0.48, cheek: 1.0, brow: 0.7 },
  nurse: { height: 1.66, build: 0.9, female: true, skin: '#d6a585', hair: '#3b261a', hairStyle: 'bun', eye: '#4a2c1a', lips: '#b06560',
    outfit: 'scrubs', jacket: '#7fb3c9', inner: '#7fb3c9', pants: '#7fb3c9', shoes: '#e9e9e9', jaw: 0.5, cheek: 0.9, brow: 0.6 },
  doctor: { height: 1.8, build: 1.0, skin: '#c99a7c', hair: '#2a211b', hairStyle: 'neat', beard: 'none', eye: '#2b1d14',
    outfit: 'scrubs', jacket: '#5f8c84', inner: '#5f8c84', pants: '#5f8c84', shoes: '#e9e9e9', jaw: 0.4, cheek: 1.0, brow: 1.0, male: true },
  officer: { height: 1.8, build: 1.02, skin: '#c7916f', hair: '#1a1512', hairStyle: 'neat', beard: 'none', eye: '#2b1d14',
    outfit: 'police', jacket: '#20304f', inner: '#2c3e63', pants: '#1c2638', shoes: '#111', jaw: 0.4, cheek: 1.0, brow: 1.0, male: true },
};

// Kıyafet varyantları (sahneye göre): hastane önlüğü, cezaevi, beyaz, pijama, ceket+önlük
const WEAR = {
  gown: { outfit: 'gown', jacket: '#a9c7c3', inner: '#a9c7c3', pants: '#a9c7c3', shoes: '#d9d9d6', wristband: true },
  coat_gown: { outfit: 'coat_over', jacket: '#2b2d33', inner: '#a9c7c3', pants: '#a9c7c3', wristband: true },
  prison: { outfit: 'jumpsuit', jacket: '#7d8079', inner: '#7d8079', pants: '#7d8079' },
  white: { outfit: 'jumpsuit', jacket: '#f2f2ef', inner: '#f2f2ef', pants: '#f2f2ef', shoes: '#f2f2ef' },
  pajamas: { outfit: 'pajamas', jacket: '#9fb6dc', inner: '#9fb6dc', pants: '#9fb6dc', shoes: '#e6c1c8' },
  shirt_open: { outfit: 'shirt', jacket: '#e8e4dc', inner: '#e8e4dc' },
};

// ------------------------------------------------------------------ karakter
export class Human {
  constructor(id, wear = null, seed = 1) {
    const base = CAST[id];
    if (!base) throw new Error('bilinmeyen karakter: ' + id);
    this.id = id;
    this.p = { ...base, ...(wear && WEAR[wear] ? WEAR[wear] : {}) };
    this.seed = seed;
    const p = this.p;
    this.group = new THREE.Group();
    this.j = {};
    const s = p.height / 1.78;               // boy ölçeği
    const hs = p.child ? 1.42 : 1.0;          // çocukta kafa oranı büyük
    this.s = s;
    this.mats = {
      skin: M(p.skin, 0.52, 0, { }),
      skinDark: M(C(p.skin).multiplyScalar(0.82).getStyle(), 0.6),
      lip: M(p.lips || C(p.skin).lerp(C('#8a4a40'), 0.45).getStyle(), 0.42),
      hair: M(p.hair, 0.62),
      jacket: M(p.jacket, p.outfit && p.outfit.startsWith('leather') ? 0.38 : 0.82, 0),
      inner: M(p.inner, 0.85),
      pants: M(p.pants, 0.85),
      shoes: M(p.shoes || '#1a1a1a', 0.35),
      white: M('#f4f1ea', 0.2),
      mouth: M('#3a1714', 0.8),
      teeth: M('#eae4da', 0.35),
    };
    this._buildSkeleton();
    this._buildBody();
    this._buildHead(hs);
    this.group.traverse((o) => { if (o.isMesh) { o.castShadow = o.castShadow !== false; o.receiveShadow = true; } });
    this.props = {};
  }

  _j(name, parent, x = 0, y = 0, z = 0) {
    const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); this.j[name] = o; return o;
  }

  _buildSkeleton() {
    const p = this.p, s = this.s;
    const sw = (p.female ? 0.175 : 0.2) * (0.85 + 0.15 * p.build) * s * (p.id === 'tayfun' ? 1.1 : 1);
    this.dims = {
      hipY: 0.98 * s, chest: 0.36 * s, neck: 0.095 * s, sw,
      upper: 0.29 * s, fore: 0.26 * s, thigh: 0.45 * s, shin: 0.43 * s, hipW: (p.female ? 0.1 : 0.095) * s,
    };
    const d = this.dims;
    const root = this._j('root', this.group);
    const hips = this._j('hips', root, 0, d.hipY, 0);
    const spine = this._j('spine', hips, 0, 0.08 * s, 0);
    const chest = this._j('chest', spine, 0, d.chest * 0.55, 0);
    const neck = this._j('neck', chest, 0, d.chest * 0.55, 0.0);
    this._j('head', neck, 0, d.neck, 0.01 * s);
    for (const side of [1, -1]) {
      const n = side > 0 ? 'L' : 'R';
      const sh = this._j('sh' + n, chest, d.sw * side, d.chest * 0.38, -0.01 * s);
      const el = this._j('el' + n, sh, 0, -d.upper, 0);
      this._j('wr' + n, el, 0, -d.fore, 0);
      const hp = this._j('hip' + n, hips, d.hipW * side, -0.04 * s, 0);
      const kn = this._j('kn' + n, hp, 0, -d.thigh, 0);
      this._j('an' + n, kn, 0, -d.shin, 0);
    }
  }

  _buildBody() {
    const p = this.p, s = this.s, d = this.dims, J = this.j, Mt = this.mats;
    const b = p.build, bel = p.belly || 0;
    const fem = !!p.female;
    const outfit = p.outfit;
    // --- gövde (göğüs + bel + kalça), kıyafet rengi
    const torsoMat = ['gown', 'jumpsuit', 'scrubs', 'pajamas', 'shirt', 'police', 'raincoat'].includes(outfit) ? Mt.jacket
      : (outfit === 'apron' ? Mt.inner : Mt.inner);
    const tw = (fem ? 0.155 : 0.17) * s * (0.8 + 0.2 * b);
    const prof = [
      [-0.12, 0.88 + bel * 0.4], [0.0, 0.92 + bel * 0.8], [0.12, (fem ? 0.82 : 0.9) + bel], [0.24, fem ? 0.86 : 0.97], [0.34, 1.02], [0.44, 1.01],
      [0.52, 0.9], [0.575, 0.6], [0.605, 0.3], [0.62, 0.0],
    ].map(([y, r]) => [y * s * 1.0, r * tw]);
    const torso = latheShell(prof, torsoMat, 1.12 * (0.9 + 0.1 * b), 0.72 + bel * 0.6, 36);
    torso.position.y = -0.1 * s; J.spine.add(torso);
    this.torso = torso;
    // kalça/pelvis (pantolon)
    const pelvis = latheShell([[-0.14, 0.0], [-0.12, 0.6], [-0.06, 0.9], [0.0, 0.88], [0.06, 0.8]].map(([y, r]) => [y * s, r * tw * (fem ? 1.0 : 0.95)]),
      Mt.pants, 1.08, 0.72, 28);
    J.hips.add(pelvis);
    // boyun
    const nk = mesh(new THREE.CylinderGeometry(0.05 * s * (p.neck || 1), 0.062 * s * (p.neck || 1), d.neck * 1.6, 18), Mt.skin);
    nk.position.y = d.neck * 0.35; J.neck.add(nk);
    // omuz kubbeleri (kıyafet)
    const outerMat = ['jacket_hoodie', 'jacket_shirt', 'jacket_sweater', 'suit', 'leather', 'leather_shirt', 'coat_over', 'raincoat', 'apron'].includes(outfit) ? Mt.jacket : torsoMat;
    {
      const r = 0.058 * s * (0.85 + 0.2 * b);
      const bar = mesh(new THREE.CapsuleGeometry(r, d.sw * 2 - r * 1.2, 8, 20), outerMat);
      bar.rotation.z = Math.PI / 2; bar.scale.set(0.82, 1, 0.78); bar.position.set(0, d.chest * 0.38 - 0.012 * s, -0.012 * s); J.chest.add(bar);
      // trapez: boyuna doğru yükselen yumuşak kas hattı
      const trap = mesh(new THREE.SphereGeometry(1, 24, 14), outerMat);
      trap.scale.set(d.sw * 0.95, 0.07 * s, 0.075 * s); trap.position.set(0, d.chest * 0.42, -0.015 * s); J.chest.add(trap);
    }
    for (const side of [1, -1]) {
      const n = side > 0 ? 'L' : 'R';
      const cap = mesh(new THREE.SphereGeometry(0.056 * s * (0.85 + 0.2 * b), 20, 14), outerMat);
      cap.scale.set(1.0, 0.85, 0.9); cap.position.x = -0.012 * s * side; J['sh' + n].add(cap);
    }
    // --- dış katman (ceket / yağmurluk / takım): gövdeyi saran kabuk + önde V yaka (iç katman görünür) + yaka kenarları
    const sxT = 1.12 * (0.9 + 0.1 * b), szT = 0.72 + bel * 0.6;
    if (['jacket_hoodie', 'jacket_shirt', 'jacket_sweater', 'suit', 'leather', 'leather_shirt', 'coat_over', 'raincoat'].includes(outfit)) {
      const long = outfit === 'raincoat' || outfit === 'coat_over';
      const jprof = [
        [long ? -0.46 : -0.17, (long ? 1.1 : 0.96) + bel], [-0.05, 0.97 + bel * 0.8], [0.12, (fem ? 0.87 : 0.94) + bel], [0.24, fem ? 0.91 : 1.0],
        [0.34, 1.05], [0.44, 1.04], [0.52, 0.92], [0.575, 0.62], [0.6, 0.44],
      ].map(([y, r]) => [y * s, r * tw * 1.05]);
      const shell = latheShell(jprof, Mt.jacket, sxT, szT * 1.04, 44);
      shell.position.y = -0.1 * s; J.spine.add(shell);
      this.jacketProf = jprof;
      const vDepth = outfit === 'raincoat' ? 0.5 : (outfit === 'suit' || outfit === 'jacket_sweater' ? 0.24 : 0.3);
      const v = frontPatch(jprof, sxT, szT * 1.04, vDepth * s, 0.595 * s, (y) => lerp(0.02, 0.42, sm(vDepth * s, 0.59 * s, y)), 1.012,
        outfit === 'raincoat' ? Mt.inner : Mt.inner);
      v.position.y = -0.1 * s; J.spine.add(v);
      // yaka kenarları (koyu ince şerit)
      const edgeM = M(C(p.jacket).multiplyScalar(0.62).getStyle(), 0.6);
      for (const sd of [1, -1]) {
        const pts = [];
        for (let k = 0; k <= 10; k++) {
          const y = lerp(vDepth * s, 0.59 * s, k / 10), hw = lerp(0.02, 0.42, sm(vDepth * s, 0.59 * s, y)), r = profR(jprof, y) * 1.02;
          pts.push(new THREE.Vector3(Math.sin(hw * sd) * r * sxT, y - 0.1 * s, Math.cos(hw * sd) * r * szT * 1.04));
        }
        J.spine.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.006 * s, 6, false), edgeM, false));
      }
      if (outfit === 'raincoat') {
        const hood = mesh(new THREE.TorusGeometry(0.07 * s, 0.035 * s, 10, 24, Math.PI * 1.4), Mt.jacket);
        hood.rotation.set(Math.PI / 2 + 0.3, 0, Math.PI * 0.8); hood.position.set(0, 0.5 * s, -0.04 * s); J.spine.add(hood);
        for (let k = 0; k < 4; k++) {
          const tg = mesh(new THREE.CylinderGeometry(0.008 * s, 0.008 * s, 0.035 * s, 8), M('#6b4b2a', 0.6));
          const y = (0.22 - k * 0.15) * s; tg.rotation.z = Math.PI / 2; tg.position.set(0, y - 0.1 * s, profR(jprof, y) * szT * 1.06); J.spine.add(tg);
        }
      }
      if (outfit === 'jacket_hoodie') {
        const hood = mesh(new THREE.TorusGeometry(0.075 * s, 0.03 * s, 10, 24), Mt.inner);
        hood.rotation.x = Math.PI / 2 - 0.25; hood.position.set(0, 0.47 * s, -0.035 * s); J.spine.add(hood);
      }
      if (outfit === 'leather' || outfit === 'leather_shirt') {
        const zip = mesh(new THREE.BoxGeometry(0.005 * s, 0.32 * s, 0.005 * s), M('#9a9a9a', 0.3, 0.8));
        zip.position.set(0.045 * s, 0.05 * s, profR(jprof, 0.15 * s) * szT * 1.06); J.spine.add(zip);
      }
    }
    if (outfit === 'apron') {
      const aprof = prof.concat([]).map(([y, r]) => [y, r]);
      aprof.unshift([-0.62 * s, 1.08 * tw], [-0.2 * s, 1.0 * tw]);
      const apM = M(p.apron, 0.92);
      const ap = frontPatch(aprof, 1.12 * (0.9 + 0.1 * b), (0.72 + bel * 0.6), -0.6 * s, 0.42 * s, (y) => (y > 0.2 * s ? 0.32 : 0.62), 1.03, apM, 24, 18);
      ap.position.y = -0.1 * s; J.spine.add(ap);
      for (let k = 0; k < 7; k++) {
        const fl = mesh(new THREE.CircleGeometry(0.011 * s * (0.6 + hashNoise(k, 1, 2)), 10), M('#fbfaf7', 1.0), false);
        const a = (hashNoise(k, 2, 3) - 0.5) * 0.9, yy = (hashNoise(k, 5, 1) - 0.55) * 0.6 * s;
        const r = profR(aprof, yy + 0.1 * s) * 1.045;
        fl.position.set(Math.sin(a) * r * 1.12 * (0.9 + 0.1 * b), yy, Math.cos(a) * r * (0.72 + bel * 0.6)); fl.rotation.y = a;
        J.spine.add(fl);
      }
      const strap = mesh(new THREE.TorusGeometry(0.065 * s, 0.005 * s, 6, 24, Math.PI), apM);
      strap.position.set(0, 0.46 * s, 0.0); strap.rotation.x = -0.25; J.spine.add(strap);
    }
    if (outfit === 'gown') {
      // hastane önlüğü: kısa kollu, dizlere inen elbise
      const skirt = latheShell([[-0.55, 1.08], [-0.3, 1.05], [-0.1, 1.0], [0.05, 0.95]].map(([y, r]) => [y * s, r * tw * 1.05]), Mt.jacket, 1.12, 0.78, 32);
      skirt.position.y = -0.1 * s; J.spine.add(skirt);
      const tie = mesh(new THREE.TorusGeometry(0.06 * s, 0.004 * s, 6, 20, Math.PI), M('#86a6a2', 0.8));
      tie.position.set(0, 0.47 * s, -0.04 * s); J.spine.add(tie);
    }
    if (p.badge) {
      const bd = mesh(new THREE.CylinderGeometry(0.022 * s, 0.022 * s, 0.006 * s, 14), M('#d2b45a', 0.3, 0.9));
      bd.rotation.x = Math.PI / 2; bd.position.set(0.09 * s, 0.04 * s, tw * 0.82); J.hips.add(bd);
    }
    // --- kollar
    const sleeveMat = ['gown', 'pajamas'].includes(outfit) ? null : outerMat;
    this.hands = {};
    for (const side of [1, -1]) {
      const n = side > 0 ? 'L' : 'R';
      const ua = limb(0.05 * s * (0.8 + 0.25 * b), 0.042 * s * (0.8 + 0.25 * b), d.upper, sleeveMat || Mt.skin);
      J['sh' + n].add(ua);
      if (outfit === 'gown') { const sl = limb(0.06 * s, 0.056 * s, d.upper * 0.45, Mt.jacket); J['sh' + n].add(sl); }
      const fa = limb(0.042 * s * (0.8 + 0.2 * b), 0.032 * s, d.fore, sleeveMat || Mt.skin);
      J['el' + n].add(fa);
      if (sleeveMat) {
        const cuff = mesh(new THREE.CylinderGeometry(0.038 * s, 0.038 * s, 0.03 * s, 16), sleeveMat);
        cuff.position.y = -d.fore + 0.03 * s; J['el' + n].add(cuff);
      }
      if (p.wristband && side < 0) {
        const wb = mesh(new THREE.TorusGeometry(0.031 * s, 0.006 * s, 6, 18), M('#f5f5f0', 0.5));
        wb.rotation.x = Math.PI / 2; wb.position.y = -d.fore + 0.045 * s; J['el' + n].add(wb);
      }
      this.hands[n] = this._buildHand(J['wr' + n], side, p.ring && side > 0);
      // bacaklar
      const legMat = outfit === 'gown' ? Mt.skin : Mt.pants;
      const th = limb(0.07 * s * (0.85 + 0.2 * b), 0.052 * s, d.thigh, legMat); J['hip' + n].add(th);
      const sh = limb(0.05 * s, 0.038 * s, d.shin, outfit === 'gown' ? Mt.skin : Mt.pants); J['kn' + n].add(sh);
      // ayakkabı
      const shoe = mesh(new THREE.CapsuleGeometry(0.045 * s, 0.13 * s, 6, 14), Mt.shoes);
      shoe.rotation.x = Math.PI / 2; shoe.scale.set(1.0, 1.0, 0.62); shoe.position.set(0, -0.035 * s, 0.05 * s);
      J['an' + n].add(shoe);
    }
    if (p.beads) {
      // kehribar tespih (sağ elde)
      const g = new THREE.Group();
      const bm = M('#c2741c', 0.25, 0.05, { emissive: C('#3a1a00'), emissiveIntensity: 0.3 });
      for (let k = 0; k < 22; k++) {
        const a = k / 22 * Math.PI * 2;
        const bead = mesh(new THREE.SphereGeometry(0.009 * s, 10, 8), bm, false);
        bead.position.set(Math.sin(a) * 0.035 * s, -0.06 * s - Math.cos(a) * 0.07 * s, 0.02 * s); g.add(bead);
      }
      const tassel = mesh(new THREE.ConeGeometry(0.01 * s, 0.04 * s, 8), M('#2d1a10', 0.8), false); tassel.position.set(0, -0.17 * s, 0.02 * s); tassel.rotation.x = Math.PI; g.add(tassel);
      J.wrR.add(g); this.beads = g;
    }
  }

  _buildHand(wrist, side, ring) {
    const s = this.s, Mt = this.mats;
    const h = new THREE.Group(); wrist.add(h); h.rotation.y = side * Math.PI / 2 * 0.85; h.scale.setScalar(0.84);
    const palm = mesh(new THREE.BoxGeometry(0.075 * s, 0.085 * s, 0.03 * s, 2, 2, 2), Mt.skin);
    // köşeleri yuvarlat
    const pa = palm.geometry.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); v.multiply(new THREE.Vector3(1 - 0.12 * Math.abs(v.y) / (0.0425 * s), 1, 1)); pa.setXYZ(i, v.x, v.y, v.z); }
    palm.geometry.computeVertexNormals();
    palm.position.y = -0.05 * s; h.add(palm);
    const fingers = [];
    for (let k = 0; k < 4; k++) {
      const f = new THREE.Object3D(); f.position.set((0.027 - k * 0.018) * s * side, -0.092 * s, 0); h.add(f);
      const len = [0.042, 0.048, 0.045, 0.036][k] * s;
      const a = limb(0.0085 * s, 0.0078 * s, len, Mt.skin, 10); f.add(a);
      const j2 = new THREE.Object3D(); j2.position.y = -len; f.add(j2);
      const b2 = limb(0.0078 * s, 0.007 * s, len * 0.8, Mt.skin, 10); j2.add(b2);
      if (ring && k === 2) {
        const r = mesh(new THREE.TorusGeometry(0.0095 * s, 0.0025 * s, 8, 16), M('#d9b44a', 0.2, 1.0), false);
        r.rotation.x = Math.PI / 2; r.position.y = -len * 0.55; f.add(r);
      }
      fingers.push([f, j2]);
    }
    const th = new THREE.Object3D(); th.position.set(0.04 * s * side, -0.035 * s, 0.01 * s); th.rotation.z = 0.7 * side; h.add(th);
    th.add(limb(0.011 * s, 0.009 * s, 0.045 * s, Mt.skin, 10));
    return { root: h, fingers, thumb: th, side };
  }

  _buildHead(hs) {
    const p = this.p, s = this.s, J = this.j, Mt = this.mats;
    const hsc = s * hs;
    this.hsc = hsc;
    const head = new THREE.Group(); head.position.set(0, 0.085 * hsc, 0.008 * hsc); J.head.add(head); this.headG = head;
    const fem = !!p.female;
    const prm = { jaw: p.jaw * (p.child ? 0.25 : (fem ? 0.75 : 0.9)), square: p.child ? 0.0 : (fem ? 0.03 : 0.11), nose: (p.child ? 0.6 : (fem ? 0.9 : 1.05)) * (p.noseK || 1),
      chin: fem ? 0.5 : 1.0, cheek: p.cheek, brow: p.brow,
      sx: (p.child ? 0.076 : (fem ? 0.071 : 0.075)) * hsc * (p.id === 'tayfun' ? 1.08 : 1),
      sy: (p.child ? 0.094 : (fem ? 0.101 : 0.107)) * hsc, sz: (p.child ? 0.088 : (fem ? 0.089 : 0.095)) * hsc, skin: p.skin, tone: true };
    const skull = mesh(sculptHead(prm), M('#ffffff', 0.5, 0, { vertexColors: true }));
    head.add(skull);
    this.skull = skull; this.prm = prm;
    const fx = (u) => u * prm.sx, fy = (u) => u * prm.sy, fz = (u) => u * prm.sz;
    // --- kulaklar
    for (const sd of [1, -1]) {
      const ear = mesh(new THREE.SphereGeometry(0.019 * hsc, 14, 12), Mt.skin);
      ear.scale.set(0.45, 1.25, 0.85); ear.position.set(fx(0.97) * sd, fy(0.02), fz(-0.05)); ear.rotation.y = 0.35 * sd; head.add(ear);
      const inner = mesh(new THREE.SphereGeometry(0.012 * hsc, 10, 8), Mt.skinDark, false);
      inner.scale.set(0.3, 1.1, 0.6); inner.position.set(fx(1.01) * sd, fy(0.02), fz(-0.02)); head.add(inner);
    }
    // --- gözler
    this.eyes = []; this.upper = []; this.lower = []; this.browCtl = [];
    const er = 0.0118 * hsc * (p.child ? 1.1 : 1);
    for (const sd of [1, -1]) {
      const eg = new THREE.Group(); eg.position.set(fx(0.35) * sd, fy(0.09), fz(0.755)); head.add(eg);
      const ball = mesh(new THREE.SphereGeometry(er, 24, 18), new THREE.MeshStandardMaterial({ map: irisTexture(p.eye), roughness: 0.18 }), false);
      ball.rotation.y = -Math.PI / 2; // doku merkezi +Z'ye
      const pivot = new THREE.Group(); pivot.add(ball); eg.add(pivot);
      // UV merkezini öne getir: küre dokusu u=0.75 → +Z; doku dikişini döndürerek ortala
      ball.rotation.y = Math.PI;
      // kapaklar: üst ve alt, gözden biraz büyük yarım küreler
      const lidG = new THREE.SphereGeometry(er * 1.12, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      const up = mesh(lidG, Mt.skin, false); eg.add(up);
      const lo = mesh(lidG, Mt.skin, false); lo.rotation.x = Math.PI; eg.add(lo);
      if (fem) {
        const lash = mesh(new THREE.TorusGeometry(er * 1.12, er * 0.09, 4, 20, Math.PI), M('#140c08', 0.6), false);
        lash.rotation.set(0, 0, 0); up.add(lash);
        this._lash = true;
      }
      if (p.darkCircles) {
        const dc = mesh(new THREE.SphereGeometry(er * 1.18, 20, 8, -Math.PI * 0.35, Math.PI * 0.7, Math.PI * 0.6, Math.PI * 0.2),
          M(C(p.skin).lerp(C('#6b4552'), p.darkCircles * 0.5).getStyle(), 0.75), false);
        dc.rotation.y = 0; eg.add(dc);
      }
      this.eyes.push(pivot); this.upper.push(up); this.lower.push(lo);
      // kaş: kavisli tüp
      const browW = (fem ? 0.024 : 0.027) * hsc, thick = (fem ? 0.0033 : (p.id === 'tayfun' ? 0.0062 : 0.0052)) * hsc;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-browW * 0.5 * sd, -0.002 * hsc, 0), new THREE.Vector3(0, 0.003 * hsc, 0.002 * hsc), new THREE.Vector3(browW * 0.55 * sd, -0.001 * hsc, -0.004 * hsc)]);
      const bm = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, thick, 6, false), p.grey ? M(C(p.hair).lerp(C('#9a948c'), 0.35).getStyle(), 0.7) : Mt.hair);
      const bg = new THREE.Group(); bg.position.set(fx(0.36) * sd, fy(0.29), fz(0.86)); bg.add(bm); head.add(bg);
      this.browCtl.push({ g: bg, sd, y0: fy(0.29) });
    }
    // --- ağız: üst/alt dudak + iç
    const mouth = new THREE.Group(); mouth.position.set(0, fy(-0.47), fz(0.86)); head.add(mouth); this.mouthG = mouth;
    const mw = (fem ? 0.019 : 0.021) * hsc;
    const inner = mesh(new THREE.SphereGeometry(1, 20, 12), Mt.mouth, false); inner.scale.set(mw * 0.9, 0.001, mw * 0.4); inner.position.z = -0.002 * hsc; mouth.add(inner);
    const teeth = mesh(new THREE.BoxGeometry(mw * 1.2, 0.004 * hsc, 0.004 * hsc), Mt.teeth, false); teeth.position.set(0, 0.0, -0.003 * hsc); teeth.visible = false; mouth.add(teeth);
    const lipCurve = (up) => new THREE.CatmullRomCurve3([
      new THREE.Vector3(-mw, 0, -0.004 * hsc), new THREE.Vector3(-mw * 0.5, (up ? 0.002 : -0.0015) * hsc, 0.0015 * hsc), new THREE.Vector3(0, (up ? 0.0012 : -0.0025) * hsc, 0.0025 * hsc),
      new THREE.Vector3(mw * 0.5, (up ? 0.002 : -0.0015) * hsc, 0.0015 * hsc), new THREE.Vector3(mw, 0, -0.004 * hsc)]);
    const lipT = (fem ? 0.0042 : 0.003) * hsc * (p.child ? 0.85 : 1);
    const ul = mesh(new THREE.TubeGeometry(lipCurve(true), 16, lipT, 8, false), Mt.lip, false); mouth.add(ul);
    const ll = mesh(new THREE.TubeGeometry(lipCurve(false), 16, lipT * 1.15, 8, false), Mt.lip, false); mouth.add(ll);
    this.mouth = { inner, teeth, ul, ll, mw };
    // gözyaşı ve ter damlası (ifadeye göre görünür)
    const tearM = new THREE.MeshStandardMaterial({ color: C('#cfe8ff'), roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 });
    this.tear = mesh(new THREE.SphereGeometry(0.0032 * hsc, 10, 8), tearM, false); this.tear.scale.set(1, 1.6, 0.6); head.add(this.tear); this.tear.visible = false;
    this.sweat = mesh(new THREE.SphereGeometry(0.0035 * hsc, 10, 8), tearM, false); this.sweat.scale.set(1, 1.5, 0.6); head.add(this.sweat); this.sweat.visible = false;
    this._buildHair(head, prm, hsc);
    this._buildBeard(head, prm, hsc);
  }

  _buildHair(head, prm, hsc) {
    const p = this.p, Mt = this.mats;
    const st = p.hairStyle;
    if (st === 'bald') {
      const sc = mesh(sculptHead({ ...prm, tone: false, sx: prm.sx * 1.006, sy: prm.sy * 1.006, sz: prm.sz * 1.006 }), M(C(p.skin).multiplyScalar(0.92).getStyle(), 0.35), false);
      sc.visible = false; head.add(sc);
      return;
    }
    // saç kabuğu: kafa şeklinin biraz büyütülmüş kopyası. Saç dışı bölgeler cildin İÇİNE gömülür → saç çizgisi
    // kesişimden yumuşak çıkar (üçgen kırpma basamağı yok).
    const mk = (scale, hairline, backLow, noise, sideLow = 0.0) => {
      const g = sculptHead({ ...prm, tone: false });
      const pa = g.attributes.position;
      const v = new THREE.Vector3();
      const col = [];
      const grey = p.grey || 0;
      for (let i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i);
        const ux = v.x / prm.sx, uy = v.y / prm.sy, uz = v.z / prm.sz;
        const front = sm(-0.1, 0.75, uz);
        const side = sm(0.0, 0.9, Math.abs(ux)) * (1 - sm(-0.55, -0.95, uz));
        let limit = lerp(lerp(backLow, sideLow, side), hairline, front);
        // şakaklarda hafif girinti (doğal saç çizgisi)
        limit += 0.08 * Math.exp(-((Math.abs(ux) - 0.55) ** 2) / 0.02) * front;
        const mask = sm(limit - 0.04, limit + 0.06, uy);
        let k = lerp(0.965, scale, mask);
        if (noise > 0 && mask > 0) {
          const n = Math.sin(ux * 7.1 + uz * 4.3) * Math.sin(uy * 6.7 + ux * 3.1) * 0.6 + Math.sin(uz * 11 + uy * 9) * 0.25;
          k += noise * n * mask * sm(limit, limit + 0.4, uy);
        }
        pa.setXYZ(i, v.x * k, v.y * (k > 1 ? lerp(1, k, 0.8) : k), v.z * k);
        const gw = grey * sm(0.45, 0.95, Math.abs(ux)) * sm(0.65, -0.1, uy);
        const c = C(p.hair).lerp(C('#a8a39b'), Math.min(1, gw * 1.5) + grey * 0.1);
        col.push(c.r, c.g, c.b);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      const m = mesh(g, M('#ffffff', st === 'slick' ? 0.34 : 0.62, 0, { vertexColors: true }));
      head.add(m);
      return m;
    };
    if (st === 'messy') mk(1.065, 0.42, -0.25, 0.045, 0.05);
    else if (st === 'neat') mk(1.05, 0.5, -0.3, 0.025, 0.1);
    else if (st === 'slick') { const h = mk(1.045, 0.62, -0.35, 0.0, 0.12); h.scale.set(1.0, 0.98, 1.02); }
    else if (st === 'bob') { mk(1.11, 0.22, -0.82, 0.0, -0.78); }
    else if (st === 'bun' || st === 'braids') {
      const cap = mk(1.05, 0.42, -0.5, 0.0, -0.05);
      if (st === 'bun') {
        const bun = mesh(new THREE.SphereGeometry(0.036 * hsc, 20, 14), M(p.hair, 0.6)); bun.scale.set(1.0, 0.9, 0.85);
        bun.position.set(0, prm.sy * 0.62, -prm.sz * 0.78); head.add(bun);
      }
      if (st === 'braids') {
        for (const sd of [1, -1]) {
          const g = new THREE.Group(); g.position.set(prm.sx * 0.86 * sd, -prm.sy * 0.32, -prm.sz * 0.45); head.add(g);
          for (let k = 0; k < 9; k++) {
            const b = mesh(new THREE.SphereGeometry(0.0105 * hsc * (1 - k * 0.035), 12, 10), M(p.hair, 0.6));
            b.scale.set(1, 1.45, 1); b.rotation.z = (k % 2 ? 0.35 : -0.35); b.position.set(0.003 * hsc * sd * (k % 2 ? 1 : -1), -k * 0.022 * hsc, 0.01 * hsc * k * 0.35); g.add(b);
          }
          const tieB = mesh(new THREE.TorusGeometry(0.01 * hsc, 0.004 * hsc, 6, 12), M('#e04f6a', 0.5)); tieB.rotation.x = Math.PI / 2; tieB.position.set(0, -8.6 * 0.022 * hsc, 0.03 * hsc); g.add(tieB);
          g.rotation.x = 0.35;
        }
      }
    }
  }

  _buildBeard(head, prm, hsc) {
    const p = this.p;
    const kind = p.beard || 'none';
    if (kind === 'none' && !p.stubble) return;
    const col = kind === 'short_white' ? '#d6d2cb' : p.hair;
    const shell = (scale, top, noise, color, rough) => {
      const g = sculptHead({ ...prm, tone: false, hi: true });
      const pa = g.attributes.position, v = new THREE.Vector3();
      const cols = [];
      for (let i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i);
        const ux = v.x / prm.sx, uy = v.y / prm.sy, uz = v.z / prm.sz;
        // yanaklar + çene; dudak çevresi açık; boyun altına kadar
        const lim = lerp(top, top - 0.22, sm(0.25, 0.95, Math.abs(ux)));
        let mask = sm(lim + 0.12, lim - 0.14, uy) * sm(-0.6, -0.15, uz);
        const lipHole = Math.exp(-((ux * ux) / 0.06 + ((uy + 0.47) ** 2) / 0.006)) * sm(0.55, 0.85, uz);
        mask *= 1 - Math.min(1, lipHole * 1.6);
        let k = lerp(0.97, scale, mask);
        if (noise) k += noise * sm(0.85, 1, mask) * (Math.sin(ux * 31 + uy * 17) * Math.sin(uz * 23 + uy * 29) * 0.6);
        pa.setXYZ(i, v.x * k, v.y * (uy < -0.9 ? lerp(1, k, 0.6) : 1), v.z * k);
        const c = C(color).lerp(C('#a39d94'), (p.grey || 0) * 0.5 * sm(-0.2, -0.9, uy) * (0.6 + 0.4 * Math.sin(ux * 9 + uy * 7)));
        cols.push(c.r, c.g, c.b);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      g.computeVertexNormals();
      const m = mesh(g, M('#ffffff', rough, 0, { vertexColors: true }), false);
      head.add(m); return m;
    };
    if (kind === 'messy') { shell(1.06, -0.22, 0.018, col, 0.9); }
    else if (kind === 'trim') { shell(1.03, -0.28, 0.004, col, 0.85); }
    else if (kind === 'short_white') { shell(1.028, -0.3, 0.003, col, 0.8); }
    else if (kind === 'stubble' || p.stubble) {
      // sakal gölgesi: cilt üstünde koyu tonlu ince kabuk
      const m = shell(1.004, -0.25, 0, C(p.skin).lerp(C(p.hair), 0.35).getStyle(), 0.9);
      m.material.transparent = true; m.material.opacity = 0.55 + (p.stubble || 0.2) * 0.3;
    }
    if (kind === 'messy' || kind === 'trim' || kind === 'short_white') {
      const mw = this.mouth.mw;
      const c = new THREE.CatmullRomCurve3([new THREE.Vector3(-mw * 1.25, -0.006 * hsc, -0.004 * hsc), new THREE.Vector3(0, 0.004 * hsc, 0.004 * hsc), new THREE.Vector3(mw * 1.25, -0.006 * hsc, -0.004 * hsc)]);
      const must = mesh(new THREE.TubeGeometry(c, 14, (kind === 'messy' ? 0.0052 : 0.0042) * hsc, 8, false), M(col, 0.85), false);
      must.position.set(0, prm.sy * -0.38, prm.sz * 0.9); head.add(must);
    }
  }

  // ------------------------------------------------------------------ ifade
  // e: { brow: -1(öfke)..1(şaşkın), sad: 0..1 (iç kaşlar yukarı), lid: 0.2..1.35 (göz açıklığı), look: [x,y],
  //      smile: -1..1, open: 0..1, wide: 0..1, tear: bool, sweat: bool }
  face(e, t) {
    const hsc = this.hsc;
    const blinkPh = (t + this.seed * 0.77) % 4.1;
    const blink = blinkPh < 0.13 ? Math.sin((blinkPh / 0.13) * Math.PI) : 0;
    const lid = Math.max(0.05, (e.lid ?? 1) * (1 - blink * 0.96));
    for (let i = 0; i < 2; i++) {
      // üst kapak: 0 rad = gözün üst yarısını örter (yarı kapalı), negatif → geriye katlanır (açık)
      const L = Math.min(1.45, lid);
      this.upper[i].rotation.x = L <= 1 ? lerp(0.06, -0.72, L) : lerp(-0.72, -1.1, (L - 1) / 0.45);
      this.upper[i].rotation.x += (e.sad || 0) * 0.12 * (i === 0 ? 1 : 1);
      // alt kapak: π = alt yarıyı örter, π+δ → aşağı iner
      this.lower[i].rotation.x = Math.PI + lerp(0.0, 0.62, Math.min(1, L)) - (e.smile > 0 ? e.smile * 0.22 : 0);
      const lx = (e.look ? e.look[0] : 0) + Math.sin(t * 0.7 + this.seed) * 0.04;
      const ly = (e.look ? e.look[1] : 0);
      this.eyes[i].rotation.set(-ly * 0.35, lx * 0.45, 0);
      const b = this.browCtl[i];
      const raise = (e.brow || 0) * 0.006 * hsc + (e.sad || 0) * 0.002 * hsc;
      b.g.position.y = b.y0 + raise;
      // iç uç: üzgün/korkulu → yukarı, öfke → aşağı
      const tilt = -(e.sad || 0) * 0.32 + (e.brow < 0 ? -e.brow * 0.38 : 0);
      b.g.rotation.z = tilt * b.sd;
    }
    const m = this.mouth;
    const open = e.open || 0, smile = e.smile || 0;
    m.inner.scale.set(m.mw * (0.75 + 0.3 * (e.wide || 0)), 0.0012 + open * 0.013 * hsc, m.mw * 0.45);
    m.inner.position.y = -open * 0.004 * hsc;
    m.teeth.visible = open > 0.25 && smile > 0.2;
    m.ul.position.y = open * 0.0012 * hsc + smile * 0.0012 * hsc;
    m.ll.position.y = -open * 0.011 * hsc + smile * 0.0012 * hsc;
    const curve = smile * 0.18;
    m.ul.rotation.x = 0; m.ul.scale.set(1 + 0.15 * (e.wide || 0) + Math.max(0, smile) * 0.1, 1 + curve, 1);
    m.ll.scale.set(1 + 0.15 * (e.wide || 0) + Math.max(0, smile) * 0.1, 1 - curve, 1);
    m.ul.position.x = m.ll.position.x = 0;
    this.mouthG.rotation.x = 0;
    // köşeler: gülümseme yukarı / üzüntü aşağı → dudak tüplerinin y ölçeği ile taklit
    this.mouthG.scale.y = 1;
    const prm = this.prm;
    this.tear.visible = !!e.tear;
    if (e.tear) { const k = (t * 0.35 + this.seed) % 1; this.tear.position.set(prm.sx * 0.42, prm.sy * (-0.02 - k * 0.45), prm.sz * 0.86); }
    this.sweat.visible = !!e.sweat;
    if (e.sweat) { const k = (t * 0.2 + this.seed * 0.3) % 1; this.sweat.position.set(-prm.sx * 0.55, prm.sy * (0.55 - k * 0.3), prm.sz * 0.72); }
  }

  // ------------------------------------------------------------------ poz
  // Açı konvansiyonu: sh.x < 0 kolu öne kaldırır, sh.z dışa açar; el.x < 0 dirseği büker; hip.x < 0 bacağı öne; kn.x > 0 büker.
  pose(name, t, k = 1, opts = {}) {
    const ph = t + this.seed * 1.7;
    const br = Math.sin(ph * 1.5) * 0.015;
    const P = { hipsY: 0, hipsX: 0, spine: [0.02 + br, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0],
      shL: [0.06, 0, 0.07], shR: [0.06, 0, 0.07], elL: -0.22, elR: -0.22, hipL: 0, hipR: 0, knL: 0.03, knR: 0.03, anL: 0, anR: 0,
      grip: 0.38, wrL: [0, 0, 0], wrR: [0, 0, 0] };
    const sway = Math.sin(ph * 0.6) * 0.02;
    switch (name) {
      case 'stand': P.head = [0.02, sway, 0]; break;
      case 'arms_crossed':
        P.shL = [-0.38, -0.95, -0.1]; P.shR = [-0.42, -0.95, -0.06]; P.elL = -1.72; P.elR = -1.8; P.wrL = [0, 0, 0]; P.wrR = [0, 0, 0];
        P.head = [-0.04, sway, 0]; P.spine = [-0.03, 0, 0]; P.grip = 0.6; break;
      case 'touch_face':
        P.shR = [-1.05, 0, -0.2]; P.elR = -2.25; P.wrR = [0.2, 0, -0.2]; P.head = [0.05, 0.08, 0]; P.grip = 0.15; break;
      case 'hand_mouth':
        P.shR = [-1.0, 0, -0.32]; P.elR = -2.35; P.wrR = [0.4, 0, 0]; P.head = [-0.05, 0, 0]; P.spine = [-0.06, 0, 0]; P.grip = 0.1; break;
      case 'hand_throat':
        P.shR = [-0.9, 0, -0.35]; P.elR = -2.2; P.wrR = [0.5, 0, 0]; P.head = [-0.08, 0, 0]; P.grip = 0.2; break;
      case 'look_hand':
        P.shL = [-0.85, 0, -0.15]; P.elL = -1.55; P.wrL = [-0.6, 0, 0]; P.head = [0.32, -0.12, 0]; P.grip = 0.05; break;
      case 'point':
        P.shR = [-1.45, 0.15, -0.05]; P.elR = -0.05; P.head = [0, 0.05, 0]; P.grip = 1.0; P.point = true; break;
      case 'phone':
        P.shR = [-0.8, 0, -0.32]; P.elR = -1.45; P.shL = [-0.5, 0, -0.18]; P.elL = -1.25; P.head = [0.38, 0.02, 0]; P.spine = [0.08, 0, 0]; P.grip = 0.7; break;
      case 'phone_up':
        P.shR = [-1.35, 0, -0.25]; P.elR = -1.25; P.head = [0.0, 0.0, 0]; P.grip = 0.7; break;
      case 'hold_out':
        P.shR = [-1.25, 0.1, -0.05]; P.elR = -0.35; P.grip = 0.7; P.head = [0.0, -0.1, 0]; break;
      case 'two_hand_gun':
        P.shR = [-1.5, -0.2, -0.05]; P.shL = [-1.5, 0.25, -0.15]; P.elR = -0.08; P.elL = -0.25; P.grip = 0.9; P.head = [0.05, 0, 0]; P.spine = [0.06, 0, 0]; break;
      case 'shock':
        P.shL = [-0.55, 0, 0.3]; P.shR = [-0.55, 0, 0.3]; P.elL = -1.4; P.elR = -1.4; P.spine = [-0.1, 0, 0]; P.head = [-0.1, 0, 0]; P.grip = 0.05; break;
      case 'plead':
        P.shL = [-1.0, 0, 0.1]; P.shR = [-1.0, 0, 0.1]; P.elL = -0.7; P.elR = -0.7; P.spine = [0.12, 0, 0]; P.grip = 0.15; break;
      case 'grab':
        P.shL = [-1.35, -0.15, -0.1]; P.shR = [-1.35, 0.15, -0.1]; P.elL = -0.55; P.elR = -0.55; P.spine = [0.18, 0, 0]; P.grip = 0.95; break;
      case 'knock':
        P.shR = [-1.2, 0.1, -0.1]; P.elR = -1.5 + 0.25 * Math.max(0, Math.sin(ph * 9)); P.grip = 1.0; P.head = [0.05, 0, 0]; break;
      case 'smoke':
        P.shR = [-0.95, 0, -0.25]; P.elR = -2.3; P.wrR = [0.3, 0, 0]; P.grip = 0.5; P.head = [0.05, 0.1, 0]; break;
      case 'lean_table':
        P.spine = [0.38, 0, 0]; P.shL = [-1.0, 0, 0.0]; P.shR = [-1.0, 0, 0.0]; P.elL = -0.25; P.elR = -0.25; P.head = [-0.3, 0, 0]; P.grip = 0.1; break;
      case 'whisper':
        P.spine = [0.3, 0, 0]; P.head = [-0.1, 0.25, 0.1]; P.shL = [-0.7, 0, -0.1]; P.elL = -1.2; break;
      case 'kneel':
        P.hipsY = -0.43; P.hipL = -1.45; P.knL = 1.55; P.hipR = -0.1; P.knR = 1.7; P.anR = 0.5; P.spine = [0.1, 0, 0]; break;
      case 'kneel_arms':
        P.hipsY = -0.43; P.hipL = -1.45; P.knL = 1.55; P.hipR = -0.1; P.knR = 1.7; P.anR = 0.5; P.spine = [0.05, 0, 0];
        P.shL = [-1.1, 0, 0.55]; P.shR = [-1.1, 0, 0.55]; P.elL = -0.3; P.elR = -0.3; break;
      case 'sit':
        P.hipsY = -0.46; P.hipL = -1.52; P.knL = 1.52; P.hipR = -1.52; P.knR = 1.52; P.shL = [-0.55, 0, -0.05]; P.shR = [-0.55, 0, -0.05]; P.elL = -0.8; P.elR = -0.8; P.spine = [0.06 + br, 0, 0]; break;
      case 'sit_slump':
        P.hipsY = -0.46; P.hipL = -1.52; P.knL = 1.52; P.hipR = -1.52; P.knR = 1.52; P.shL = [-0.3, 0, 0.05]; P.shR = [-0.3, 0, 0.05]; P.elL = -0.7; P.elR = -0.7; P.spine = [0.35, 0, 0]; P.head = [0.3, 0, 0]; break;
      case 'lie':
        P.hipsX = -Math.PI / 2; P.hipsY = -0.86; P.head = [-0.15, 0.2, 0]; P.shL = [0.2, 0, 0.15]; P.shR = [0.2, 0, 0.15]; break;
      case 'cower':
        P.hipsY = -0.2; P.knL = 0.6; P.knR = 0.6; P.hipL = -0.4; P.hipR = -0.4; P.spine = [0.35, 0, 0];
        P.shL = [-1.3, 0, -0.3]; P.shR = [-1.3, 0, -0.3]; P.elL = -1.8; P.elR = -1.8; P.head = [0.25, 0, 0]; break;
      case 'walk': case 'run': {
        const fast = name === 'run';
        const c = ph * 2 * Math.PI * (fast ? 1.45 : 0.9);
        const a = fast ? 0.75 : 0.42;
        P.hipsY = (fast ? -0.04 : -0.015) + (fast ? 0.05 : 0.025) * Math.abs(Math.sin(c));
        P.hipL = a * Math.sin(c); P.hipR = -a * Math.sin(c);
        P.knL = 0.1 + (fast ? 1.1 : 0.6) * Math.max(0, Math.sin(c - 1.2)); P.knR = 0.1 + (fast ? 1.1 : 0.6) * Math.max(0, Math.sin(c + Math.PI - 1.2));
        P.shL = [-a * 0.9 * Math.sin(c), 0, 0.1]; P.shR = [a * 0.9 * Math.sin(c), 0, 0.1]; P.elL = fast ? -1.5 : -0.35; P.elR = fast ? -1.5 : -0.35;
        P.spine = [fast ? 0.25 : 0.06, 0.05 * Math.sin(c), 0]; P.head = [fast ? -0.15 : 0, 0, 0]; P.grip = fast ? 0.8 : 0.3;
        break;
      }
      case 'fall':
        P.hipsY = -0.75; P.hipsX = -1.2; P.shL = [-0.4, 0, 0.6]; P.shR = [-2.4, 0, 0.4]; P.elR = -0.3; P.head = [-0.3, 0.3, 0]; break;
      case 'shield':
        P.shL = [-0.4, 0, 1.2]; P.shR = [-0.4, 0, 1.2]; P.elL = -0.2; P.elR = -0.2; P.spine = [0.1, 0, 0]; break;
      case 'carry_child_hand':
        P.shR = [-0.2, 0, 0.25]; P.elR = -0.15; P.grip = 0.6; break;
      default: break;
    }
    // ivedi ifade eşlemesi için baş eğimi ekleri
    if (opts.headTurn) P.head[1] += opts.headTurn;
    if (opts.headTilt) P.head[0] += opts.headTilt;
    return P;
  }

  apply(P, t) {
    const J = this.j;
    J.hips.position.y = this.dims.hipY + P.hipsY * this.s;
    J.hips.rotation.set(P.hipsX || 0, 0, 0);
    J.spine.rotation.set(...P.spine);
    J.chest.rotation.set(...P.chest);
    J.neck.rotation.set(P.neck[0] + P.head[0] * 0.35, P.neck[1] + P.head[1] * 0.4, 0);
    J.head.rotation.set(P.head[0] * 0.65, P.head[1] * 0.6, P.head[2]);
    for (const [n, sd] of [['L', 1], ['R', -1]]) {
      const sh = P['sh' + n];
      J['sh' + n].rotation.set(sh[0], sh[1] * sd, sh[2] * sd, 'XZY');
      J['el' + n].rotation.set(P['el' + n], 0, 0);
      J['wr' + n].rotation.set(...P['wr' + n]);
      J['hip' + n].rotation.set(P['hip' + n], 0, 0.03 * sd);
      J['kn' + n].rotation.set(P['kn' + n], 0, 0);
      J['an' + n].rotation.set(P['an' + n], 0, 0);
      const h = this.hands[n];
      for (let k = 0; k < 4; k++) {
        const g = (P.point && n === 'R' && k === 1) ? 0.0 : P.grip;
        h.fingers[k][0].rotation.x = g * 1.3 + 0.12;
        h.fingers[k][1].rotation.x = g * 1.4 + 0.1;
      }
      h.thumb.rotation.x = P.grip * 0.6;
    }
  }

  update(t, poseName = 'stand', expr = {}, k = 1, opts = {}) {
    const P = this.pose(poseName, t, k, opts);
    this.apply(P, t);
    this.face(expr, t);
  }

  // dünya koordinatında baş / göğüs noktası (kamera hedefi için)
  anchor(name = 'face') {
    this.group.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    if (name === 'face') return this.headG.localToWorld(v.set(0, 0.0, this.prm.sz * 0.6));
    if (name === 'eyes') return this.headG.localToWorld(v.set(0, this.prm.sy * 0.1, this.prm.sz * 0.8));
    if (name === 'chest') return this.j.chest.localToWorld(v.set(0, 0.05, 0.1));
    if (name === 'handR') return this.j.wrR.localToWorld(v.set(0, -0.06, 0.02));
    if (name === 'handL') return this.j.wrL.localToWorld(v.set(0, -0.06, 0.02));
    if (name === 'hips') return this.j.hips.localToWorld(v.set(0, 0, 0));
    return this.headG.localToWorld(v.set(0, 0, 0));
  }
}

// İfade ön ayarları
export const EXPR = {
  neutral: { lid: 1 },
  calm: { lid: 0.85, smile: 0.05 },
  shock: { lid: 1.35, brow: 1, open: 0.55, wide: 0.2 },
  terror: { lid: 1.4, brow: 1, sad: 0.6, open: 0.4, wide: 0.4, sweat: true },
  fear: { lid: 1.15, brow: 0.6, sad: 0.7, open: 0.12 },
  sad: { lid: 0.75, sad: 1, smile: -0.4, look: [0, -0.3] },
  cry: { lid: 0.7, sad: 1, smile: -0.6, open: 0.12, tear: true },
  angry: { lid: 0.8, brow: -1, smile: -0.4 },
  cold: { lid: 0.7, brow: -0.35, smile: 0.08 },
  determined: { lid: 0.85, brow: -0.5, smile: -0.1 },
  smile: { lid: 0.85, smile: 0.8, open: 0.15 },
  soft_smile: { lid: 0.9, smile: 0.45 },
  confused: { lid: 1.05, brow: 0.4, sad: 0.3, look: [0.25, 0] },
  guilty: { lid: 0.7, sad: 0.7, smile: -0.3, look: [-0.3, -0.35] },
  plead: { lid: 1.05, brow: 0.5, sad: 1, open: 0.2, tear: true },
  whisper: { lid: 0.8, brow: -0.2, open: 0.08 },
  speak: { lid: 1, open: 0.25 },
  exhausted: { lid: 0.6, sad: 0.5, open: 0.2, sweat: true },
  craving: { lid: 0.9, brow: -0.3, sad: 0.6, open: 0.08, sweat: true },
};
