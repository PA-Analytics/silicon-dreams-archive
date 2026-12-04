import * as THREE from 'three/webgpu';
import { DESK_PIVOT, DESK_SCALE } from './island-view.ts';

/** Moves and scales with the desk as one rigid piece (things standing on it, braced to it or hanging from it). */
export const DESK_RIGID = ['PRP_Desk', 'V2_Desk_Crossbraces', 'PRP_CRT', 'PRP_DesktopCase', 'PRP_Keyboard', 'V2_Computer_Power_Cable'];
/** Stand on the lawn beside the desk: scaled about their own feet, drawn in toward the desk, then set back on the lawn. */
export const DESK_FLOOR = ['PRP_Chair', 'PRP_PCTower', 'PRP_Books'];

export interface DeskLayout {
  pivot: THREE.Vector3;
  scale: number;
  /** World bounds of the rigid set before it was scaled. */
  rigidBefore: THREE.Box3;
  /** Maps a world point attached to the rigid set to where it is now. */
  point(p: THREE.Vector3): THREE.Vector3;
}

/**
 * Re-proportions the PC desk set (see DESK_SCALE in island-view.ts). Call on the freshly loaded island model,
 * before the collider and physics index it and before upgradeSceneMaterials merges its meshes. Returns null and
 * changes nothing if the desk is missing. Only nodes that are direct children of `root` are moved, which is how the
 * shipped model is built; anything else is left exactly where it is.
 */
export function reproportionDesk(root: THREE.Object3D, scale = DESK_SCALE): DeskLayout | null {
  const desk = root.getObjectByName('PRP_Desk');
  if (!desk || desk.parent !== root || !(scale > 0)) return null;
  root.updateMatrixWorld(true);
  const pivot = desk.position.clone();
  if (!pivot.toArray().every(Number.isFinite)) pivot.set(...DESK_PIVOT);

  let lawn: THREE.Mesh | null = null;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!lawn && m.isMesh && (m.name + ' ' + (m.parent?.name ?? '')).includes('Island_Top') && !m.name.endsWith('_1')) lawn = m;
  });
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const lawnAt = (x: number, z: number): number | null => {
    if (!lawn) return null;
    ray.set(new THREE.Vector3(x, 30, z), down);
    const hit = ray.intersectObject(lawn, false)[0];
    return hit ? hit.point.y : null;
  };

  const rigidBefore = new THREE.Box3();
  for (const name of DESK_RIGID) {
    const o = root.getObjectByName(name);
    if (!o || o.parent !== root) continue;
    rigidBefore.expandByObject(o);
    o.position.sub(pivot).multiplyScalar(scale).add(pivot);
    o.scale.multiplyScalar(scale);
  }
  for (const name of DESK_FLOOR) {
    const o = root.getObjectByName(name);
    if (!o || o.parent !== root) continue;
    const g0 = lawnAt(o.position.x, o.position.z);
    const x = pivot.x + (o.position.x - pivot.x) * scale;
    const z = pivot.z + (o.position.z - pivot.z) * scale;
    const g1 = lawnAt(x, z);
    // Keep the piece's own offset from the lawn (feet slightly sunk into the turf stay sunk), scaled with it.
    const y = g0 !== null && g1 !== null ? g1 + (o.position.y - g0) * scale : o.position.y;
    o.position.set(x, y, z);
    o.scale.multiplyScalar(scale);
  }
  root.updateMatrixWorld(true);
  return {
    pivot, scale, rigidBefore,
    point: (p) => p.clone().sub(pivot).multiplyScalar(scale).add(pivot),
  };
}

/**
 * Keeps the re-proportioned desk off-limits from above, as it was at full size. Its top now stands ~1.4 m above
 * the lawn, which the unchanged jump (apex ~1.24 m, plus the 0.45 m step) would reach, and from the chair's seat
 * it is a short hop. Four invisible fences stand on the desk top's outline, from the top upward. Below the top
 * the desk's own sides already stop the body at the same line, so walking around the desk is unchanged.
 * Returns false if there is no desk.
 */
export function fenceDeskTop(root: THREE.Object3D, physics: { addFence(ax: number, az: number, bx: number, bz: number, y0: number, y1: number): void }, rise = 4, inset = 0.06): boolean {
  const desk = root.getObjectByName('PRP_Desk');
  if (!desk) return false;
  root.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(desk);
  if (b.isEmpty()) return false;
  const y0 = b.max.y - 0.02; const y1 = b.max.y + rise;
  // Set in a little: the thin top's edge only grazes the body's middle sphere, which stops it ~0.06 m closer than a full-height wall.
  const x0 = b.min.x + inset; const z0 = b.min.z + inset; const x1 = b.max.x - inset; const z1 = b.max.z - inset;
  physics.addFence(x0, z0, x1, z0, y0, y1);
  physics.addFence(x1, z0, x1, z1, y0, y1);
  physics.addFence(x1, z1, x0, z1, y0, y1);
  physics.addFence(x0, z1, x0, z0, y0, y1);
  return true;
}

/**
 * Lets the parts of a merged dressing mesh that hung on the desk (the night's cobweb between its back legs)
 * follow it: vertices inside the rigid set's old bounds get the same transform. Other vertices are untouched.
 * Returns how many vertices moved.
 */
export function followDesk(mesh: THREE.Mesh, layout: DeskLayout, margin = 0.05): number {
  const pos = mesh.geometry?.attributes?.position as THREE.BufferAttribute | undefined;
  if (!pos) return 0;
  mesh.updateMatrixWorld(true);
  const toWorld = mesh.matrixWorld; const toLocal = mesh.matrixWorld.clone().invert();
  const box = layout.rigidBefore.clone().expandByScalar(margin);
  const v = new THREE.Vector3();
  let moved = 0;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(toWorld);
    if (!box.containsPoint(v)) continue;
    v.copy(layout.point(v)).applyMatrix4(toLocal);
    pos.setXYZ(i, v.x, v.y, v.z);
    moved++;
  }
  if (moved) { pos.needsUpdate = true; mesh.geometry.computeBoundingBox(); mesh.geometry.computeBoundingSphere(); }
  return moved;
}
