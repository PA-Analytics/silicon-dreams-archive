/**
 * Prints the island's human-scale measurements from the real GLB and the real collision code, before and after
 * the Phase A/B changes (old: eye 2.5 m, model as shipped; new: BODY.eye with the desk set re-proportioned).
 * Run from apps/web-three:  node --experimental-strip-types tests/helpers/measure-island.ts
 * Not a test (the runner only picks up tests/*.test.ts).
 */
import * as THREE from 'three/webgpu';
import { loadGlb, loadIslandGltf } from './island-glb.ts';
import { BODY, IslandPhysics } from '../../src/gardenos/island-physics.ts';
import { buildIslandCollider } from '../../src/explore.ts';
import { ISLAND_ARRIVAL, ISLAND_ARRIVAL_FALLBACK, islandFov } from '../../src/gardenos/island-view.ts';
import { reproportionDesk } from '../../src/gardenos/island-layout.ts';

const scene = (await loadIslandGltf()).scene;
scene.updateMatrixWorld(true);
const f = (n: number) => n.toFixed(2);
const deg = (r: number) => (r * 180) / Math.PI;
const boxOf = (name: string) => { const o = scene.getObjectByName(name); return o ? new THREE.Box3().setFromObject(o) : null; };
const ofMaterial = (name: string) => {
  const b = new THREE.Box3();
  scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material) && m.material.name === name) b.expandByObject(m); });
  return b.isEmpty() ? null : b;
};
const veraTall = new THREE.Box3().setFromObject((await loadGlb('public/models/characters/TelephoneOperator.glb')).scene).max.y * 1.52;
const VERA_LAMP = 1.88 * 1.52; // GLB_MAT_amber_light sits at 1.874..1.886 m in her file; VERA_SCALE 1.52

console.log('== Mesh bounds (world, m, as shipped)');
for (const n of ['ENV_Island_Top', 'ENV_Tower_Shell', 'ENV_Tower_Door', 'V2_Entrance_Tunnel', 'PRP_Desk', 'PRP_CRT', 'PRP_Chair', 'PRP_TV', 'PRP_TVCabinet', 'PRP_Boombox', 'VEG_Tree_Wood', 'VEG_Hydrangeas_Merged']) {
  const b = boxOf(n)!; const s = b.getSize(new THREE.Vector3());
  console.log(`${n.padEnd(22)} x ${f(b.min.x)}..${f(b.max.x)}  y ${f(b.min.y)}..${f(b.max.y)}  z ${f(b.min.z)}..${f(b.max.z)}  size ${f(s.x)} x ${f(s.y)} x ${f(s.z)}`);
}

function report(label: string, eye: number, height: number) {
  const physics = new IslandPhysics(scene);
  const collider = buildIslandCollider(scene);
  /** Ground under (x, z); inside the tunnel search from below its roof (the roof is walkable from above). */
  const g = (x: number, z: number) => physics.groundBelow(x, z, z < -1 && Math.abs(x) < 1.2 ? 1 : 4)!;
  const up = (ey: number, p: THREE.Vector3, x: number, z: number) => deg(Math.atan2(p.y - ey, Math.hypot(p.x - x, p.z - z)));
  const crt = ofMaterial('SD_Screen_CRT')!; const crtC = crt.getCenter(new THREE.Vector3());
  const tvC = ofMaterial('SD_Screen_TV')!.getCenter(new THREE.Vector3());
  const desk = boxOf('PRP_Desk')!;
  const front = { x: -7.6, z: desk.max.z + BODY.radius + 0.05 }; // closest a body gets to the CRT, at the desk edge
  const two = { x: -7.6, z: desk.max.z + 2.0 }; // a step back from the desk
  const line = (what: string, x: number, z: number, t: THREE.Vector3) => { const ey = g(x, z) + eye; return `${what}: eye ${f(ey)}, target ${f(t.y)} (${t.y - ey >= 0 ? '+' : ''}${f(t.y - ey)} m, ${up(ey, t, x, z).toFixed(1)} deg)`; };
  console.log(`\n== ${label}: eye ${eye}, body ${height}, triangles ${physics.triangleCount}`);
  console.log(`  desk top ${f(desk.max.y - g(front.x, front.z))} m above the lawn at its edge = ${f((desk.max.y - g(front.x, front.z)) / eye)} of eye height; CRT glass ${f(crt.getSize(new THREE.Vector3()).x)} x ${f(crt.getSize(new THREE.Vector3()).y)} m`);
  console.log('  ' + line('CRT glass from the desk edge', front.x, front.z, crtC));
  console.log('  ' + line('CRT glass from 2 m back', two.x, two.z, crtC));
  console.log('  ' + line('TV glass from 3.2 m', 5.51, 3.25, tvC));
  console.log('  ' + line("Vera's lamp from 2.5 m in the tunnel", 0, -2.6, new THREE.Vector3(0, -0.40 + VERA_LAMP, -5.15)));
  console.log(`  doorway clear 3.20 m -> headroom ${f(3.2 - height)} m; Vera ${f(veraTall)} m tall vs body ${height}`);
  for (const [name, a, fov] of [['arrival old', ISLAND_ARRIVAL_FALLBACK, 46], ['arrival new', ISLAND_ARRIVAL, islandFov(16 / 9)]] as const) {
    let rim = 6;
    outer: for (let r = 0.25; r < 6; r += 0.25) for (let k = 0; k < 16; k++) if (!collider.isWalkable(a.x + Math.cos((k / 16) * Math.PI * 2) * r, a.z + Math.sin((k / 16) * Math.PI * 2) * r)) { rim = r; break outer; }
    console.log(`  ${name}: (${a.x}, ${a.z}) eye ${f(g(a.x, a.z) + eye)} yaw ${a.yaw} pitch ${a.pitch} vfov ${fov.toFixed(0)}; facade ${f(a.z + 0.87)} m ahead; lawn edge >= ${rim} m`);
  }
}

report('BEFORE (as shipped)', 2.5, 2.66);
reproportionDesk(scene);
report('AFTER (desk set re-proportioned)', BODY.eye, BODY.height);
