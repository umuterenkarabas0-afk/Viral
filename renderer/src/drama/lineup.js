// Karakter tanıtım sahnesi: tüm kadro yan yana (tam boy) ya da tek karakter yakın plan.
import * as THREE from 'three';
import { Human, EXPR } from './human.js';

export function build(scene, camera, renderer, spec) {
  scene.background = new THREE.Color('#1b2230');
  scene.fog = new THREE.Fog('#1b2230', 8, 20);
  const hemi = new THREE.HemisphereLight('#cfe0ff', '#3a2e28', 0.55); scene.add(hemi);
  const key = new THREE.DirectionalLight('#ffe8cf', 2.6); key.position.set(spec.keyX ?? 3.5, 3.2, 3.2); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = -4; key.shadow.camera.right = 4; key.shadow.camera.top = 4; key.shadow.camera.bottom = -1; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#8fb6ff', 1.6); rim.position.set(-3, 3, -3); scene.add(rim);
  const fill = new THREE.DirectionalLight('#ffd7b0', 0.5); fill.position.set(-3, 1.5, 3); scene.add(fill);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.MeshStandardMaterial({ color: '#2a2f38', roughness: 0.9 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  const ids = spec.ids || ['murat', 'murat_tiras', 'kerem', 'zeynep', 'defne', 'rustem', 'tayfun', 'ayla'];
  const people = ids.map((id, i) => {
    const [cid, wear] = id.split(':');
    const h = new Human(cid, wear || null, i + 1);
    const x = (i - (ids.length - 1) / 2) * (spec.gap || 0.72);
    h.group.position.set(x, 0, 0);
    scene.add(h.group);
    return h;
  });
  const expr = spec.expr || 'neutral';
  const pose = spec.pose || 'stand';
  return {
    frame(t) {
      people.forEach((h, i) => h.update(t, Array.isArray(pose) ? pose[i] : pose, EXPR[Array.isArray(expr) ? expr[i] : expr] || {}));
      if (spec.close != null) {
        const h = people[spec.close];
        const f = h.anchor('face');
        camera.fov = 18; camera.updateProjectionMatrix();
        camera.position.set(f.x + (spec.camX || 0.12), f.y + 0.02, f.z + 0.9);
        camera.lookAt(f.x, f.y - 0.02, f.z);
      } else {
        const span = ids.length * (spec.gap || 0.72);
        camera.fov = spec.fov || 30; camera.updateProjectionMatrix();
        camera.position.set(0, spec.camY ?? 1.1, spec.camZ ?? (span * 1.55 + 1.5));
        camera.lookAt(0, spec.lookY ?? 0.95, 0);
      }
    },
  };
}
