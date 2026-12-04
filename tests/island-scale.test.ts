import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { buildIslandCollider } from '../src/explore.ts';
import { BODY, IslandPhysics, type Body } from '../src/gardenos/island-physics.ts';
import { DESK_FLOOR, DESK_RIGID, fenceDeskTop, followDesk, reproportionDesk } from '../src/gardenos/island-layout.ts';
import { DESK_PIVOT, DESK_SCALE, deskPoint, ISLAND_ARRIVAL, ISLAND_ARRIVAL_FALLBACK, ISLAND_VFOV, ISLAND_VFOV_MAX, islandFov } from '../src/gardenos/island-view.ts';
import { loadIslandGltf } from './helpers/island-glb.ts';

// Measured on the shipped model (public/models/silicon-dreams-v1.glb), decoded in Node by tests/helpers/island-glb.ts.
// Each test that changes the model works on its own clone; geometry is shared, so only transforms may be edited.
const shipped = async () => (await loadIslandGltf()).scene;
const fresh = async () => { const s = (await shipped()).clone(true); s.updateMatrixWorld(true); return s; };
const box = (root: THREE.Object3D, name: string) => new THREE.Box3().setFromObject(root.getObjectByName(name)!);
const walk = (p: IslandPhysics, b: Body, vx: number, vz: number, seconds: number) => { for (let i = 0; i < seconds * 60; i++) p.step(b, vx / 60, vz / 60, 1 / 60); };
const settle = (p: IslandPhysics, b: Body, seconds: number) => walk(p, b, 0, 0, seconds);

/** World position of the CRT's glass (the material named like a screen), and its size. */
function crtGlass(root: THREE.Object3D): { centre: THREE.Vector3; size: THREE.Vector3 } {
  const b = new THREE.Box3();
  root.getObjectByName('PRP_CRT')!.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    if (mats.some((x) => /screen|glass/i.test(x?.name ?? ''))) b.expandByObject(m);
  });
  assert.ok(!b.isEmpty(), 'the CRT has a screen material');
  return { centre: b.getCenter(new THREE.Vector3()), size: b.getSize(new THREE.Vector3()) };
}

test('lens: 50Â° vertical on landscape, wider but capped on portrait', () => {
  assert.equal(ISLAND_VFOV, 50);
  assert.equal(islandFov(16 / 9), 50);
  assert.equal(islandFov(4 / 3), 50);
  const portrait = islandFov(9 / 19.5);
  assert.ok(portrait > 50 && portrait <= ISLAND_VFOV_MAX, `portrait ${portrait}`);
  assert.ok(islandFov(1) > 50 && islandFov(1) < islandFov(0.75), 'grows as the screen narrows');
});

test('body: taller, with the same radius, and clears the 3.20 m doorway by at least 0.2 m', async () => {
  assert.deepEqual(BODY, { radius: 0.5, height: 2.93, eye: 2.75 });
  const s = await shipped();
  // The doorway's clear opening, read from the model: floor at the threshold, underside of the lintel above it.
  const p = new IslandPhysics(s);
  const floorY = p.groundBelow(0, -1.3, 0.5)!;
  const ray = new THREE.Raycaster(new THREE.Vector3(0, floorY + 0.3, -1.3), new THREE.Vector3(0, 1, 0));
  const lintel = ray.intersectObject(s, true).find((h) => /Door|Tower|Tunnel/.test(h.object.name + (h.object.parent?.name ?? '')));
  assert.ok(lintel, 'a lintel above the threshold');
  const clear = lintel.point.y - floorY;
  assert.ok(clear > 3.1 && clear < 3.3, `doorway clear ${clear.toFixed(2)} m`);
  assert.ok(clear - BODY.height >= 0.2, `headroom ${(clear - BODY.height).toFixed(2)} m`);
});

test('body: walks from the lawn through the doorway and down the tunnel', async () => {
  const p = new IslandPhysics(await shipped());
  const b = p.spawn(0, 3);
  settle(p, b, 0.5);
  walk(p, b, 0, -3, 3);
  assert.ok(b.z < -4, `stopped at z ${b.z.toFixed(2)}: the lintel or tunnel ceiling blocked the body`);
  assert.ok(b.grounded && b.y < 0.5, `feet at ${b.y.toFixed(2)}`);
});

test('arrival: on open lawn with room to step back, farther from the facade than before', async () => {
  const s = await shipped();
  const collider = buildIslandCollider(s);
  const here = collider.isWalkable(ISLAND_ARRIVAL.x, ISLAND_ARRIVAL.z);
  assert.ok(here, 'the arrival spot is walkable');
  for (let a = 0; a < 8; a++) {
    const x = ISLAND_ARRIVAL.x + Math.cos((a * Math.PI) / 4) * 1.5;
    const z = ISLAND_ARRIVAL.z + Math.sin((a * Math.PI) / 4) * 1.5;
    const hit = collider.isWalkable(x, z, here.y);
    assert.ok(hit && Math.abs(hit.y - here.y) < 0.5, `lawn 1.5 m away at (${x.toFixed(2)}, ${z.toFixed(2)})`);
  }
  assert.ok(collider.isWalkable(ISLAND_ARRIVAL_FALLBACK.x, ISLAND_ARRIVAL_FALLBACK.z), 'the fallback is walkable too');
  const facadeZ = box(s, 'ENV_Tower_Shell').max.z;
  assert.ok(ISLAND_ARRIVAL.z - facadeZ > ISLAND_ARRIVAL_FALLBACK.z - facadeZ + 1, 'at least 1 m more distance to the facade');
  // The first look is turned toward the desk (left of the door, -x) and slightly up, never down at the grass.
  assert.ok(-Math.sin(ISLAND_ARRIVAL.yaw) < 0 && ISLAND_ARRIVAL.pitch > 0);
});

test('desk set: deskPoint is the transform reproportionDesk applies', async () => {
  const s = await fresh();
  const before = box(s, 'PRP_Desk');
  const layout = reproportionDesk(s);
  assert.ok(layout);
  assert.equal(layout.scale, DESK_SCALE);
  assert.ok(layout.pivot.distanceTo(new THREE.Vector3(...DESK_PIVOT)) < 1e-3, `pivot ${layout.pivot.toArray()}`);
  const after = box(s, 'PRP_Desk');
  for (const [b, a] of [[before.min, after.min], [before.max, after.max]] as const) {
    const expected = new THREE.Vector3(...deskPoint(b.toArray() as [number, number, number]));
    assert.ok(expected.distanceTo(a) < 1e-3, `${a.toArray()} vs ${expected.toArray()}`);
  }
  assert.ok(layout.point(before.max).distanceTo(after.max) < 1e-3);
});

test('desk set: CRT glass at eye level from the desk edge, desk top below the eye, nothing else resized', async () => {
  const s = await fresh();
  const shippedSizes = new Map<string, THREE.Vector3>();
  s.children.forEach((c) => shippedSizes.set(c.name, new THREE.Box3().setFromObject(c).getSize(new THREE.Vector3())));
  const glassBefore = crtGlass(s);
  reproportionDesk(s);
  const p = new IslandPhysics(s);
  const glass = crtGlass(s);
  assert.ok(Math.abs(glass.size.x / glassBefore.size.x - DESK_SCALE) < 0.01);
  const desk = box(s, 'PRP_Desk');
  const lawn = p.groundBelow(desk.getCenter(new THREE.Vector3()).x, desk.max.z + 0.6, 1)!;
  const eye = lawn + BODY.eye;
  assert.ok(Math.abs(glass.centre.y - eye) < 0.25, `glass centre ${glass.centre.y.toFixed(2)} vs eye ${eye.toFixed(2)}`);
  const top = desk.max.y - lawn;
  assert.ok(top / BODY.eye > 0.5 && top / BODY.eye < 0.75, `desk top ${top.toFixed(2)} m = ${(top / BODY.eye).toFixed(2)} of eye`);
  for (const c of s.children) {
    if ([...DESK_RIGID, ...DESK_FLOOR].includes(c.name)) continue;
    const size = new THREE.Box3().setFromObject(c).getSize(new THREE.Vector3());
    assert.ok(size.distanceTo(shippedSizes.get(c.name)!) < 1e-4, `${c.name} changed size`);
  }
});

test('desk set: chair, PC tower and books stay seated on the lawn', async () => {
  const s = await fresh();
  // Ignore the piece itself when finding the lawn under it: probe a copy without the floor pieces.
  const bare = s.clone(true); DESK_FLOOR.forEach((n) => bare.getObjectByName(n)!.removeFromParent());
  const offsets = new Map(DESK_FLOOR.map((n) => { const b = box(s, n); const g = new IslandPhysics(bare).groundBelow(b.getCenter(new THREE.Vector3()).x, b.getCenter(new THREE.Vector3()).z, 2)!; return [n, b.min.y - g]; }));
  reproportionDesk(s);
  const bareAfter = s.clone(true); DESK_FLOOR.forEach((n) => bareAfter.getObjectByName(n)!.removeFromParent());
  for (const n of DESK_FLOOR) {
    const b = box(s, n); const c = b.getCenter(new THREE.Vector3());
    const g = new IslandPhysics(bareAfter).groundBelow(c.x, c.z, 2);
    assert.ok(g !== null, `${n} still stands over the lawn`);
    const off = b.min.y - g;
    assert.ok(Math.abs(off) < 0.25 && Math.abs(off - offsets.get(n)! * DESK_SCALE) < 0.15, `${n} feet ${off.toFixed(2)} m from the lawn (was ${offsets.get(n)!.toFixed(2)})`);
  }
});

test('desk set: walked around as before, and never stood on, from any side or from the chair', async () => {
  const s = await fresh();
  reproportionDesk(s);
  const open = new IslandPhysics(s);
  const fenced = new IslandPhysics(s);
  assert.ok(fenceDeskTop(s, fenced));
  const desk = box(s, 'PRP_Desk');
  const c = desk.getCenter(new THREE.Vector3());
  const top = desk.max.y;
  // Without the fence the unchanged jump reaches the smaller desk's top: that is what the fence is for.
  const onTop = (p: IslandPhysics, x: number, z: number, vx: number, vz: number, jump: boolean) => {
    const b = p.spawn(x, z); settle(p, b, 0.3);
    if (jump) assert.ok(p.jump(b));
    let stood = false;
    for (let i = 0; i < 90; i++) { p.step(b, vx / 60, vz / 60, 1 / 60); if (b.grounded && b.y > top - 0.1) stood = true; }
    return { stood, b };
  };
  assert.ok(onTop(open, desk.max.x + 1.2, c.z, -3, 0, true).stood, 'the open desk can be jumped onto (if this fails, the fence may no longer be needed)');
  const approaches: Array<[number, number, number, number]> = [
    [desk.max.x + 1.2, c.z, -3, 0], [desk.min.x - 1.2, c.z, 3, 0], [c.x - 0.6, desk.min.z - 1.2, 0, 3], [c.x + 0.6, desk.max.z + 1.4, 0, -3],
  ];
  for (const [x, z, vx, vz] of approaches) {
    if (!fenced.groundBelow(x, z, 1)) continue; // the back of the desk faces the tree; skip spots with no lawn
    assert.equal(onTop(fenced, x, z, vx, vz, true).stood, false, `jumped onto the desk from (${x.toFixed(1)}, ${z.toFixed(1)})`);
    const a = onTop(open, x, z, vx, vz, false).b; const b = onTop(fenced, x, z, vx, vz, false).b;
    // Along the approach, within 0.15 m. Where the open desk's thin top only grazes the body (at its corners and under
    // the chair-side edge) the body creeps up to ~0.13 m further in, or slides sideways; the fence holds it at the outline.
    const along = ((a.x - b.x) * vx + (a.z - b.z) * vz) / Math.hypot(vx, vz);
    assert.ok(Math.abs(along) < 0.15, `walking stops ${along.toFixed(2)} m differently with the fence`);
  }
  // From the chair's seat, the highest step beside the desk.
  const chair = box(s, 'PRP_Chair'); const cc = chair.getCenter(new THREE.Vector3());
  const seat = fenced.spawn(cc.x, cc.z, chair.max.y);
  settle(fenced, seat, 0.3);
  fenced.jump(seat);
  let stood = false;
  for (let i = 0; i < 90; i++) { fenced.step(seat, (c.x - cc.x) / 1.5 / 60, (c.z - cc.z) / 1.5 / 60, 1 / 60); if (seat.grounded && seat.y > top - 0.1) stood = true; }
  assert.equal(stood, false, 'hopped from the chair onto the desk');
});

test('desk set: the CRT screen light, POI and debug anchor move with the monitor', async () => {
  const { readFileSync } = await import('node:fs');
  const s = await fresh();
  const glass0 = crtGlass(s).centre;
  const layout = reproportionDesk(s)!;
  const glass = crtGlass(s).centre;
  for (const file of ['public/scene-meta.json', 'public/night-meta.json']) {
    const meta = JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')) as { lights: Array<{ name: string; position: [number, number, number] }> };
    const light = meta.lights.find((l) => l.name === 'LGT_Screen_CRT')!;
    const moved = new THREE.Vector3(...deskPoint(light.position));
    assert.ok(moved.distanceTo(layout.point(new THREE.Vector3(...light.position))) < 1e-3, 'deskPoint (debug CRT anchor, CRT POI) and the runtime layout (screen light) agree within 1 mm');
    const d0 = new THREE.Vector3(...light.position).distanceTo(glass0);
    assert.ok(Math.abs(moved.distanceTo(glass) - d0 * DESK_SCALE) < 1e-3, `${file}: light keeps its place in front of the glass`);
  }
});

test('followDesk moves only vertices inside the desk set\'s old bounds', async () => {
  const s = await fresh();
  const layout = reproportionDesk(s)!;
  const inside = layout.rigidBefore.getCenter(new THREE.Vector3());
  const outside = layout.rigidBefore.max.clone().add(new THREE.Vector3(2, 0, 2));
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...inside.toArray(), ...outside.toArray()], 3));
  const mesh = new THREE.Mesh(geo);
  assert.equal(followDesk(mesh, layout), 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  assert.ok(new THREE.Vector3().fromBufferAttribute(pos, 0).distanceTo(layout.point(inside)) < 1e-4);
  assert.ok(new THREE.Vector3().fromBufferAttribute(pos, 1).distanceTo(outside) < 1e-6);
});

test('reproportionDesk leaves a model without the desk untouched', () => {
  const root = new THREE.Group();
  const chair = new THREE.Mesh(new THREE.BoxGeometry()); chair.name = 'PRP_Chair'; root.add(chair);
  assert.equal(reproportionDesk(root), null);
  assert.deepEqual(chair.scale.toArray(), [1, 1, 1]);
});
