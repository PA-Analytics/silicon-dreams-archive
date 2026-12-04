import * as THREE from 'three/webgpu';
import { abs, attribute, color, cos, dot, float, normalView, positionLocal, positionView, positionViewDirection, pow, sin, smoothstep, time, uniform, uv, vec3 } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import type { TSLNode } from '../shaders/noise.ts';
import { corridorMaterial } from './corridor-materials.ts';

interface CamMeta { position: [number, number, number]; quaternion: [number, number, number, number]; lensMm: number; sensorWidthMm: number }
interface LightMeta { name: string; type: string; position: [number, number, number]; color: [number, number, number]; energy: number }
interface DoorMeta { pivot: [number, number, number]; restRotY: number; openRotY: number }
interface ReceptionMeta {
  exposure: number;
  veraAnchor: { position: [number, number, number]; rotY: number };
  doors: Record<string, DoorMeta>;
  cameras: Record<string, CamMeta>;
  lights: LightMeta[];
}

export const RECEPTION_VIEWS: Array<[string, string]> = [
  ['CAM_RECEP_SPAWN', 'Entrada'], ['CAM_RECEP_PHONE_BACK', 'Tel\u00e9fono'], ['CAM_RECEP_VERA_104', 'Vera'], ['CAM_RECEP_STAIRS', 'Escaleras'], ['CAM_RECEP_VOID_DOOR', 'Puerta'],
];
/** Walkable box in three.js axes: the corridor is 2.4 m wide, runs from z=+0.6 to the last door at z=-23.4. */
export const WALK = { minX: -0.85, maxX: 0.85, minZ: -23.2, maxZ: 1.0 }; // invisible wall just behind the spawn, before the dark tail
/** Blender watts → three.js intensity. Higher than the room's 0.85: these walls now carry their real (dark) albedo. */
const LIGHT_GAIN = 1.5;
const HEMI = 0.6;
/** Where the visitor stands and which way they face along the corridor (-1 = toward the final door). */
export interface Viewer { x: number; z: number; dirZ: number }

/**
 * Vera's encounter, beat by beat (seconds from arrival). Director's cut:
 *   1. normality   - the corridor hums; the visitor gets their bearings.
 *   2. signal      - a telephone rings somewhere down the corridor (panned, filtered by distance), twice, three times.
 *   3. anticipation- the ring is cut mid-tone. Her door creaks. Under one stuttering tube far away, someone is standing.
 *                    Then the tubes die one by one, from the far end toward the visitor, and the hum goes with them.
 *   4. appearance  - total dark, total silence. The lights stutter back and she is at arm's length. A receiver click.
 *   5. normality   - she does not move for a moment, then bows a little, steps back to a polite distance and speaks.
 * Every beat fires once per visit; skip() jumps straight to the settled state; a revisit (met) skips the scare.
 */
export const ENCOUNTER = {
  full: { rings: [2.2, 3.7, 5.2], cut: 5.62, door: 6.0, sight: 6.7, cascade: 8.0, cascadeLen: 1.1, relight: 9.8, greet: 10.9 },
  demo: { rings: [1.2, 2.5], cut: 2.85, door: 3.1, sight: 3.5, cascade: 4.6, cascadeLen: 0.8, relight: 6.0, greet: 7.0 },
  /** A revisit: one ring, she is already there, no blackout. */
  met: { rings: [], cut: Infinity, door: Infinity, sight: Infinity, cascade: Infinity, cascadeLen: 1, relight: 0.05, greet: 1.9 },
} as const;
export type EncounterTimeline = { rings: readonly number[]; cut: number; door: number; sight: number; cascade: number; cascadeLen: number; relight: number; greet: number };
/** How far she stands at each beat (metres along the visitor's facing). */
export const VERA_DISTANCE = { sight: 7.4, hold: 1.25, rest: 2.3 } as const;
export type EncounterBeat = 'ring-cut' | 'door' | 'sight' | 'tube-off' | 'dark' | 'appear' | 'greet' | 'settle';

export interface Reception {
  scene: THREE.Scene;
  meta: ReceptionMeta;
  /** Restart the arrival: silence, phone, the sighting, the dark, Vera. `met` plays the short revisit instead. */
  begin(pace?: 'demo' | 'full', opts?: { met?: boolean }): void;
  update(dt: number, timeMs: number, viewer: Viewer): void;
  /** Open the final door (the island reveal comes later). */
  openExit(): void;
  /** Crack the final door a little, so daylight shows the way once Vera has spoken. */
  openHint(): void;
  /** Jump to the settled state: lights on, Vera at her polite distance, every beat consumed. False if already settled. */
  skip(): boolean;
  /** True once the encounter has played out (or was skipped): the visitor has full control and the lines may run. */
  readonly settled: boolean;
  /** Her head lamp pulses while she talks. */
  speaking(on: boolean): void;
  /** Show every hidden piece so compileAsync builds their pipelines before the encounter, not during it. */
  warm(on: boolean): void;
  /** The ring, with the stereo position (-1..1) and level (0..1) of the phone as heard from the visitor. */
  setRing(cb: (pan: number, level: number) => void): void;
  setDoor(cb: () => void): void;
  setBeat(cb: (beat: EncounterBeat, index?: number) => void): void;
  /** Camera direction for main.ts: where to look, how hard (0..1), FOV punch (0..1), shake (0..1), post-fx scare (0..1). */
  readonly fx: { target: THREE.Vector3; focus: number; zoom: number; shake: number; scare: number };
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** A tired tube under 3 Hz: hard steps, slow enough never to read as a strobe. */
const stutter = (t: number) => { const s = Math.sin(t * 7.1) * Math.sin(t * 3.3 + 1.1); return s > 0.42 ? 0.1 : s > 0.2 ? 0.55 : 1; };
/** The relight: on, off, on, held. Two flashes inside 0.34 s, then steady. */
const relightLevel = (h: number, reduce: boolean) => (reduce ? smooth(0, 0.55, h) : h < 0.07 ? 0.85 : h < 0.17 ? 0.05 : h < 0.34 ? smooth(0.17, 0.3, h) : 1);

/** Soft additive cone of light hanging under a tube: fake volumetrics in the fog. */
function makeShaft(pos: [number, number, number], col: [number, number, number], gain: TSLNode): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(0.28, 1.15, 2.55, 20, 1, true);
  geo.translate(0, -1.275, 0);
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const facing = abs(dot(normalView, positionViewDirection));
  const along = pow(uv().y, float(1.6)); // bright at the tube, gone at the floor
  const near = smoothstep(0.8, 4.5, positionView.z.negate()); // fade when the camera walks into the cone, so overlaps never blow out
  const k: TSLNode = along.mul(facing).mul(facing).mul(near).mul(gain).mul(0.055);
  mat.colorNode = color(new THREE.Color().setRGB(...col, THREE.LinearSRGBColorSpace)).mul(k);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1] - 0.06, pos[2]);
  m.renderOrder = 2; m.frustumCulled = false;
  return m;
}

export interface DustOptions { min: [number, number, number]; max: [number, number, number]; count: number; color: [number, number, number]; gain: TSLNode | number }
/** Dust hanging in the air of a box-shaped volume; one-pixel specks suit the low-res PS2 frame. */
export function makeDust({ min, max, count: N, color: tint, gain }: DustOptions): THREE.Points {
  const p = new Float32Array(N * 3); const s = new Float32Array(N);
  for (let i = 0; i < N; i++) { for (let a = 0; a < 3; a++) p[i * 3 + a] = min[a] + Math.random() * (max[a] - min[a]); s[i] = Math.random(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
  const mat = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const seed = attribute('seed', 'float');
  const t = time.mul(seed.mul(0.4).add(0.15));
  mat.positionNode = positionLocal.add(vec3(sin(t.add(seed.mul(40))).mul(0.07), sin(t.mul(0.7).add(seed.mul(17))).mul(0.12), cos(t.mul(0.9).add(seed.mul(29))).mul(0.07)));
  const twinkle = sin(time.mul(2.3).add(seed.mul(60))).mul(0.5).add(0.5);
  // Brighter toward the top of the volume, where the lamps are.
  mat.colorNode = vec3(...tint).mul(smoothstep(min[1], max[1], positionLocal.y).mul(0.7).add(0.15)).mul(twinkle.mul(0.6).add(0.4)).mul(gain);
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return pts;
}

/**
 * Pure beat schedule for a given time: which one-shot beats are due between `from` and `to` seconds.
 * Exported for tests: the encounter's order and its once-only firing are checked without a renderer.
 */
export function dueBeats(tl: EncounterTimeline, from: number, to: number): EncounterBeat[] {
  const out: Array<[number, EncounterBeat]> = [];
  const at = (t: number, b: EncounterBeat) => { if (Number.isFinite(t) && t > from && t <= to) out.push([t, b]); };
  at(tl.cut, 'ring-cut'); at(tl.door, 'door'); at(tl.sight, 'sight');
  at(tl.cascade + tl.cascadeLen, 'dark'); at(tl.relight, 'appear'); at(tl.greet, 'greet'); at(tl.greet + 2.6, 'settle');
  return out.sort((a, b) => a[0] - b[0]).map(([, b]) => b);
}

/**
 * Vera's acting at the reveal, in seconds since the lights came back (`h`), with `g` the time until she greets.
 * Pure, so the choreography is checked without a renderer. All angles in radians, distances in metres.
 *  1. First lit frame (h < 0.07, the tubes' first stutter): she is upright, half a metre further than her hold mark.
 *  2. The tubes drop out again (0.07-0.17) and she moves in the dark: when the light returns she is ~1.1 m away,
 *     upper body pitched towards the visitor, one shoulder low, the telephone head cocked hard and turned past you.
 *  3. At h = 0.62 the head snaps square to the visitor in 80 ms, overshoots a touch and settles: she has seen you.
 *  4. Held perfectly still. Just before the greeting the body straightens, slowly and unevenly (the shoulder last).
 * Reduced motion keeps only a small, slow head cock and no movement in the dark.
 */
export interface VeraPose { dz: number; torsoPitch: number; torsoRoll: number; headRoll: number; headYaw: number; headPitch: number }
export const VERA_ACT = { gapStart: 0.07, gapEnd: 0.17, startBack: 0.5, lunge: 0.62, pitch: 0.3, roll: 0.08, cock: 0.62, turn: 0.32, snapAt: 0.62, snapLen: 0.08 } as const;
export function veraActing(h: number, g: number, reduce: boolean): VeraPose {
  const A = VERA_ACT;
  if (reduce) {
    const k = 1 - smooth(g - 0.2, g + 0.6, h);
    return { dz: 0, torsoPitch: 0, torsoRoll: 0, headRoll: 0.14 * k, headYaw: 0, headPitch: 0 };
  }
  const dark = smooth(A.gapStart, A.gapEnd, h);
  const straighten = 1 - smooth(g - 0.15, g + 0.55, h);
  const shoulder = 1 - smooth(g + 0.05, g + 0.85, h);
  const snapped = smooth(A.snapAt, A.snapAt + A.snapLen, h);
  const overshoot = Math.sin(Math.PI * smooth(A.snapAt + A.snapLen, A.snapAt + 0.3, h)) * (h > A.snapAt + A.snapLen ? 1 : 0);
  const torsoPitch = A.pitch * dark * straighten;
  return {
    dz: A.startBack - A.lunge * dark,
    torsoPitch,
    torsoRoll: A.roll * dark * shoulder,
    headRoll: (0.15 + (A.cock - 0.15) * dark) * (1 - snapped) + (0.06 - 0.1 * overshoot) * snapped * straighten,
    headYaw: A.turn * dark * (1 - snapped) - 0.05 * overshoot,
    // Once she has looked at you, the head counters the lean so the face stays on yours.
    headPitch: -0.65 * torsoPitch * snapped,
  };
}

const UPPER_BODY = /^(CLO_jacket|CLO_collar|CLO_sleeve_|BODY_hand_|BODY_nails_|BODY_neck|ACC_)/;
const TELEPHONE_HEAD = /^PHN_/;
/**
 * Regroups the operator model (44 loose meshes, no skin) under a waist pivot and a neck pivot, keeping every mesh's
 * world transform, so the upper body can lean and the telephone head can turn on its own.
 */
export function buildVeraRig(model: THREE.Object3D): { torso: THREE.Group; head: THREE.Group; headLen: number } {
  model.updateWorldMatrix(true, true);
  const meshes: THREE.Object3D[] = [];
  model.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o); });
  const boxOf = (test: RegExp) => { const b = new THREE.Box3(); for (const m of meshes) if (test.test(m.name)) b.expandByObject(m); return b; };
  const skirt = boxOf(/^CLO_skirt$/); const upper = boxOf(UPPER_BODY); const phone = boxOf(TELEPHONE_HEAD); const neck = boxOf(/^(PHN_neck_gasket|PHN_neck_socket)$/);
  const torso = new THREE.Group(); torso.name = 'VERA_Torso';
  const head = new THREE.Group(); head.name = 'VERA_Head';
  const c = upper.isEmpty() ? new THREE.Vector3() : upper.getCenter(new THREE.Vector3());
  const waistY = skirt.isEmpty() ? (upper.isEmpty() ? 0.9 : upper.min.y) : skirt.max.y - (skirt.max.y - skirt.min.y) * 0.08;
  const neckY = !neck.isEmpty() ? neck.min.y : !phone.isEmpty() ? phone.min.y : waistY + 0.6;
  const ph = phone.isEmpty() ? c : phone.getCenter(new THREE.Vector3());
  model.add(torso); torso.position.copy(model.worldToLocal(new THREE.Vector3(c.x, waistY, c.z)));
  model.add(head); head.position.copy(model.worldToLocal(new THREE.Vector3(ph.x, neckY, ph.z)));
  model.updateWorldMatrix(true, true);
  for (const m of meshes) {
    if (TELEPHONE_HEAD.test(m.name)) head.attach(m);
    else if (UPPER_BODY.test(m.name)) torso.attach(m);
  }
  torso.attach(head);
  return { torso, head, headLen: phone.isEmpty() ? 0.32 : phone.max.y - phone.min.y };
}

export async function loadReception(): Promise<Reception> {
  const draco = new DRACOLoader().setDecoderPath('/draco/');
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const [meta, room, vera] = await Promise.all([
    fetch('/reception-meta.json').then((r) => r.json() as Promise<ReceptionMeta>),
    loader.loadAsync('/models/reception-v01.glb'),
    loader.loadAsync('/models/characters/TelephoneOperator.glb').catch(() => null),
  ]);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020403);
  scene.fog = new THREE.FogExp2(0x030605, 0.042); // the corridor dissolves into green-black, as in the brief
  scene.add(room.scene);
  room.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    mat.flatShading = true;
    const procedural = corridorMaterial(mat.name);
    if (procedural) { m.material = procedural; mat.dispose(); }
  });

  const hemi = new THREE.HemisphereLight(0x25322f, 0x0a0806, HEMI);
  scene.add(hemi);
  const lamps: Record<string, THREE.PointLight> = {};
  const base: Record<string, number> = {};
  const lightGain = uniform(1); const flickGain = uniform(1);
  for (const l of meta.lights) {
    const c = new THREE.Color().setRGB(...l.color, THREE.LinearSRGBColorSpace);
    const intensity = (l.energy / (4 * Math.PI)) * LIGHT_GAIN;
    const p = new THREE.PointLight(c, intensity, 0, 2);
    p.name = l.name; p.position.set(...l.position);
    lamps[l.name] = p; base[l.name] = intensity;
    scene.add(p);
    if (l.name.startsWith('LGT_Fluor_')) scene.add(makeShaft(l.position, l.color, l.name.endsWith('_Flicker') ? flickGain : lightGain));
  }
  scene.add(makeDust({ min: [-1.1, 0.15, -23.5], max: [1.1, 2.65, 1], count: 900, color: [0.75, 0.82, 0.78], gain: lightGain.mul(0.42) }));

  const door = (name: string) => room.scene.getObjectByName(name) as THREE.Object3D | undefined;
  const alcove = door('SM_Door_Vera_104');
  const exit = door('SM_Door_Void_Exit');
  const veraRoot = new THREE.Group();
  veraRoot.rotation.order = 'YXZ'; // lean and head-tilt are applied after the yaw, around her own hips
  let headY = 1.55;
  /** The "line in use" lamp on her head: it pulses while she speaks. */
  let lineLamp: THREE.MeshStandardMaterial | null = null;
  /** Procedural acting rig (the model has no skeleton): upper body and telephone head regrouped under two pivots. */
  let torso: THREE.Group | null = null; let head: THREE.Group | null = null; let headLen = 0.32;
  if (vera) {
    const rig = buildVeraRig(vera.scene);
    torso = rig.torso; head = rig.head; headLen = rig.headLen;
    const box = new THREE.Box3().setFromObject(vera.scene);
    if (!box.isEmpty()) headY = box.min.y + (box.max.y - box.min.y) * 0.9;
    veraRoot.add(vera.scene);
    veraRoot.position.set(...meta.veraAnchor.position);
    veraRoot.rotation.y = meta.veraAnchor.rotY;
    vera.scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.flatShading = true; m.frustumCulled = false;
      if (mat.name === 'GLB_MAT_amber_light') lineLamp = mat;
    });
    veraRoot.visible = false;
    scene.add(veraRoot);
  }
  // What waits behind the last door: a card of open sky, far brighter than anything in the corridor, so it blooms as the door swings.
  const dayGlow = uniform(0);
  {
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    const k: TSLNode = dayGlow.mul(5);
    mat.colorNode = vec3(0.5, 0.74, 1.0).mul(uv().y.mul(0.5).add(0.75)).mul(k);
    const card = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.26), mat);
    card.position.set(0, 1.13, -24.22);
    scene.add(card);
  }
  const exitCold = lamps.LGT_Fluor_Bay5_Exit ? lamps.LGT_Fluor_Bay5_Exit.color.clone() : new THREE.Color(0xc8e0ff);
  const exitDay = new THREE.Color(0xbfdcff);
  // A cold key that only lives at the appearance: it sits just under her face so the first lit frame reads.
  const faceLight = new THREE.PointLight(0xbfe8ff, 0, 3.2, 2);
  scene.add(faceLight);
  /** The phone sits by her door: the ring comes from here. */
  const phonePos = new THREE.Vector3(...meta.veraAnchor.position);
  const lampNames = Object.keys(lamps);

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fx = { target: new THREE.Vector3(), focus: 0, zoom: 0, shake: 0, scare: 0 };
  let onRing: (pan: number, level: number) => void = () => {};
  let onDoor: () => void = () => {};
  let onBeat: (beat: EncounterBeat, index?: number) => void = () => {};

  let tl: EncounterTimeline = ENCOUNTER.full;
  let met = false;
  let seq = 0;
  let rings = 0;
  let talking = false;
  let doorOpen = 0; let doorTarget = 0; let exitTarget = 0; let exitOpen = 0;
  let sign = -1; let sightZ = 0; let holdZ = 0; let restZ = 0; let placedNear = false;
  /** Per-lamp order in the cascade (0 = farthest from the visitor, dies first) and its current level. */
  const cascadeRank: Record<string, number> = {};
  const level: Record<string, number> = {};
  let sightLamp = '';
  let lean = 0;

  const facing = (viewer: Viewer) => {
    let s = Math.abs(viewer.dirZ) < 0.2 ? -1 : Math.sign(viewer.dirZ);
    const room = (d: number) => (d < 0 ? viewer.z - WALK.minZ : WALK.maxZ + 4 - viewer.z);
    if (room(s) < 4) s = -s; // no room ahead: she is behind the visitor instead
    return s;
  };
  const along = (viewer: Viewer, d: number) => THREE.MathUtils.clamp(viewer.z + sign * d, -22.6, 0.9);

  /** Settle everything at once: the state the skip control and a revisit both land in. */
  const settleNow = (viewer: Viewer | null) => {
    seq = Math.max(seq, tl.greet + 2.7);
    rings = tl.rings.length;
    doorTarget = 1;
    if (vera) {
      if (viewer) { sign = facing(viewer); restZ = along(viewer, VERA_DISTANCE.rest); veraRoot.position.set(viewer.x * 0.4, 0, restZ); }
      veraRoot.visible = true; placedNear = true;
    }
    for (const k of lampNames) level[k] = 1;
    faceLight.intensity = 0;
    fx.focus = fx.zoom = fx.shake = fx.scare = 0;
  };
  let lastViewer: Viewer | null = null;
  let skipped = false;

  return {
    scene, meta, fx,
    setRing(cb) { onRing = cb; },
    setDoor(cb) { onDoor = cb; },
    setBeat(cb) { onBeat = cb; },
    get settled() { return skipped || seq >= tl.greet + 2.6; },
    speaking(on) { talking = on; },
    warm(on) { veraRoot.visible = on; },
    begin(pace: 'demo' | 'full' = 'full', opts: { met?: boolean } = {}) {
      met = opts.met === true;
      tl = met ? ENCOUNTER.met : ENCOUNTER[pace];
      seq = 0; rings = 0; doorOpen = met ? 1 : 0; doorTarget = met ? 1 : 0; exitOpen = 0; exitTarget = 0;
      lean = 0; talking = false; skipped = false; placedNear = false; sightLamp = '';
      fx.focus = fx.zoom = fx.shake = fx.scare = 0;
      for (const k of lampNames) level[k] = 1;
      veraRoot.visible = false; veraRoot.rotation.set(0, 0, 0); faceLight.intensity = 0;
    },
    openExit() { exitTarget = 1; },
    openHint() { exitTarget = Math.max(exitTarget, 0.35); },
    skip() {
      if (skipped || seq >= tl.greet + 2.6) return false;
      skipped = true;
      settleNow(lastViewer);
      onBeat('settle');
      return true;
    },
    update(dt, timeMs, viewer) {
      lastViewer = viewer;
      const prev = seq;
      seq += dt;

      // Beat 2: the ring. Panned and filtered by where the phone is relative to the visitor, louder each time.
      while (rings < tl.rings.length && seq > tl.rings[rings]) {
        const dx = phonePos.x - viewer.x; const dz = phonePos.z - viewer.z;
        // Facing down the corridor (-z) the visitor's right is +x; facing back, it flips.
        const right = viewer.dirZ <= 0 ? dx : -dx;
        const dist = Math.max(1, Math.hypot(dx, dz));
        onRing(THREE.MathUtils.clamp(right / 2.5, -0.85, 0.85), THREE.MathUtils.clamp((0.55 + rings * 0.18) * (4 / dist + 0.4), 0.25, 1));
        rings++;
      }

      for (const beat of skipped ? [] : dueBeats(tl, prev, seq)) {
        if (beat === 'door') { doorTarget = 1; onDoor(); }
        if (beat === 'sight' && vera) {
          sign = facing(viewer);
          sightZ = along(viewer, VERA_DISTANCE.sight);
          veraRoot.position.set(viewer.x * 0.3, 0, sightZ);
          veraRoot.visible = true;
          // The tube nearest her is the one that stutters; the cascade starts at the far end.
          let best = Infinity;
          for (const k of lampNames) { const d = Math.abs(lamps[k].position.z - sightZ); if (d < best) { best = d; sightLamp = k; } }
          const order = [...lampNames].sort((a, b) => Math.abs(lamps[b].position.z - viewer.z) - Math.abs(lamps[a].position.z - viewer.z));
          order.forEach((k, i) => { cascadeRank[k] = order.length > 1 ? i / (order.length - 1) : 0; });
        }
        if (beat === 'dark' && vera) veraRoot.visible = false;
        if (beat === 'appear' && vera) {
          sign = facing(viewer);
          holdZ = along(viewer, VERA_DISTANCE.hold);
          restZ = along(viewer, VERA_DISTANCE.rest);
          veraRoot.position.set(viewer.x * 0.5, 0, met ? restZ : holdZ);
          veraRoot.visible = true; placedNear = true;
          if (!met && !reduceMotion) { fx.shake = 0.22; fx.scare = 0.5; }
        }
        onBeat(beat);
      }
      // Tube-off ticks during the cascade, one per lamp, in order.
      if (!skipped && !met && seq > tl.cascade && prev <= tl.cascade + tl.cascadeLen) {
        for (const k of lampNames) {
          const at = tl.cascade + (cascadeRank[k] ?? 0) * tl.cascadeLen;
          if (at > prev && at <= seq) onBeat('tube-off', Math.round((cascadeRank[k] ?? 0) * 10));
        }
      }

      // Lamp levels.
      if (!skipped && !met) {
        for (const k of lampNames) {
          let v = 1;
          if (seq > tl.sight && seq < tl.cascade && k === sightLamp && !reduceMotion) v = stutter(seq - tl.sight);
          if (seq >= tl.cascade && seq < tl.relight) {
            const off = tl.cascade + (cascadeRank[k] ?? 0) * tl.cascadeLen;
            v = reduceMotion ? 1 - smooth(off, off + 0.4, seq) * 0.97 : seq < off ? (k === sightLamp ? stutter(seq - tl.sight) : 1) : 0.02;
          }
          if (seq >= tl.relight) v = relightLevel(seq - tl.relight, reduceMotion);
          level[k] = v;
        }
      }
      let dim = 0; for (const k of lampNames) dim += level[k]; dim = lampNames.length ? dim / lampNames.length : 1;

      if (vera && veraRoot.visible) {
        const yaw = Math.atan2(viewer.x - veraRoot.position.x, viewer.z - veraRoot.position.z); // the model faces +Z at rotY 0
        let tilt = 0; let bow = 0;
        let pose: VeraPose = { dz: 0, torsoPitch: 0, torsoRoll: 0, headRoll: 0, headYaw: 0, headPitch: 0 };
        if (placedNear) {
          const h = seq - tl.relight;
          // The reveal is acted (veraActing): she moves in the dark, leans in, and her head finds you. Then a bow,
          // a polite step back, and only then a sway. A revisit or a skip lands straight on the rest pose.
          if (!met && !skipped) pose = veraActing(h, tl.greet - tl.relight, reduceMotion);
          tilt = met ? 0 : 0.03 * (1 - smooth(tl.greet - tl.relight, tl.greet - tl.relight + 0.6, h));
          bow = 0.13 * (smooth(tl.greet - 0.35, tl.greet, seq) - smooth(tl.greet + 0.2, tl.greet + 0.9, seq));
          if (!met && !skipped) veraRoot.position.z = THREE.MathUtils.lerp(holdZ + sign * pose.dz, restZ, smooth(tl.greet + 0.3, tl.greet + 1.9, seq));
          tilt += Math.sin(seq * 0.9) * 0.012 * smooth(tl.greet + 1.5, tl.greet + 2.6, seq);
        } else {
          tilt = 0.05; // the far figure: already not quite right
        }
        lean += (bow - lean) * Math.min(1, dt * 10);
        veraRoot.rotation.set(lean, yaw, tilt);
        if (torso) torso.rotation.set(pose.torsoPitch, 0, pose.torsoRoll);
        if (head) head.rotation.set(pose.headPitch, pose.headYaw, pose.headRoll, 'YXZ');
        if (head) {
          // The gaze follows the head itself (its top, where the receiver sits), wherever the acting has put it.
          veraRoot.updateMatrixWorld(true);
          head.localToWorld(fx.target.set(0, headLen * 0.55, 0));
        } else {
          const fwd = Math.sin(lean) * headY; const side = -Math.sin(tilt) * headY;
          fx.target.set(
            veraRoot.position.x + Math.sin(yaw) * fwd + Math.cos(yaw) * side,
            Math.cos(lean) * Math.cos(tilt) * headY,
            veraRoot.position.z + Math.cos(yaw) * fwd - Math.sin(yaw) * side,
          );
        }
        if (lineLamp) lineLamp.emissiveIntensity = talking ? 1.6 + Math.sin(seq * 11) * 1.1 : 1;
        if (!skipped && !met) {
          // The gaze: a gentle pull toward the far figure, a lock at the appearance, handed back after the bow.
          fx.focus = !placedNear ? 0.3 * smooth(tl.sight, tl.sight + 0.8, seq)
            : 1 - smooth(tl.greet + 0.9, tl.greet + 2.3, seq);
          fx.zoom = placedNear ? (reduceMotion ? 0.1 : 0.18) * (1 - smooth(tl.greet + 0.4, tl.greet + 2.2, seq)) : 0;
          const fl = placedNear ? 1 - smooth(tl.greet + 0.6, tl.greet + 2.4, seq) : 0;
          faceLight.position.set(fx.target.x + Math.sin(yaw) * 0.6, fx.target.y - 0.55, fx.target.z + Math.cos(yaw) * 0.6);
          faceLight.intensity = fl * 1.1 * dim;
        } else if (met && !skipped) {
          fx.focus = 0.45 * (smooth(0.4, 1.2, seq) - smooth(tl.greet + 0.8, tl.greet + 2.2, seq));
        }
      } else if (!skipped && !met && seq >= tl.cascade && seq < tl.relight) {
        // In the dark the gaze is held where she was: nothing to look at, which is the point.
        fx.focus = Math.max(0, fx.focus - dt * 0.4);
      }
      fx.shake *= Math.exp(-dt * 4); fx.scare *= Math.exp(-dt * 2.2);

      doorOpen += (doorTarget - doorOpen) * Math.min(1, dt * 1.2);
      exitOpen += (exitTarget - exitOpen) * Math.min(1, dt * 1.2);
      if (alcove) alcove.rotation.y = THREE.MathUtils.lerp(meta.doors.SM_Door_Vera_104.restRotY, meta.doors.SM_Door_Vera_104.openRotY, doorOpen);
      if (exit) exit.rotation.y = THREE.MathUtils.lerp(meta.doors.SM_Door_Void_Exit.restRotY, meta.doors.SM_Door_Void_Exit.openRotY, exitOpen);
      for (const k of lampNames) lamps[k].intensity = base[k] * level[k];
      // Daylight from beyond the last door pours into the end of the corridor as it swings open.
      const out = lamps.LGT_Fluor_Bay5_Exit;
      dayGlow.value = exitOpen;
      if (out) { out.intensity = base.LGT_Fluor_Bay5_Exit * ((level.LGT_Fluor_Bay5_Exit ?? 1) + exitOpen * 5); out.color.lerpColors(exitCold, exitDay, exitOpen); }
      hemi.intensity = HEMI * Math.max(dim, 0.12);
      lightGain.value = dim;
      // The tired tube near the end of the corridor stutters (always, slowly: part of the corridor's normal).
      const f = lamps.LGT_Fluor_Bay4_Flicker;
      const fs = Math.sin(timeMs * 0.021) * Math.sin(timeMs * 0.0071 + 1.3);
      const fk = fs > 0.55 ? 0.15 : fs > 0.2 ? 0.7 : 1;
      if (f) f.intensity = base.LGT_Fluor_Bay4_Flicker * (level.LGT_Fluor_Bay4_Flicker ?? 1) * fk;
      flickGain.value = (level.LGT_Fluor_Bay4_Flicker ?? dim) * fk;
    },
  };
}
