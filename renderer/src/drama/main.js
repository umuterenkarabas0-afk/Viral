// Dram dizisi 3D render girişi. window.__DRAMA__ (çekim planı) okunur, window.renderFrame(t) dışa açılır.
// mode: 'lineup' → karakter tanıtım/test sahnesi; 'episode' → bölüm çekimleri.
import * as THREE from 'three';
import { Human, EXPR, CAST } from './human.js';

const W = 1080, H = 1920;

async function init() {
  const spec = window.__DRAMA__ || { mode: 'lineup' };
  const ro = window.__RENDER_OPTS__ || {};
  const canvas = document.getElementById('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  const scale = ro.scale || 1;
  renderer.setPixelRatio(1);
  renderer.setSize(W * scale, H * scale, false);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, W / H, 0.02, 200);

  if (spec.mode === 'lineup') {
    const mod = await import('./lineup.js');
    const L = mod.build(scene, camera, renderer, spec);
    window.renderFrame = (t) => { L.frame(t); renderer.render(scene, camera); return true; };
  } else {
    const mod = await import('./episode.js');
    const E = await mod.build(scene, camera, renderer, spec, ro);
    window.renderFrame = (t) => { E.frame(t); return true; };
  }
  window.__ready = true;
}

init().catch((e) => { window.__initError = String(e && e.stack ? e.stack : e); console.error(e); });
export { Human, EXPR, CAST };
