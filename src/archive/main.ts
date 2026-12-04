import * as THREE from 'three/webgpu';
import {
  clamp,
  dot,
  emissive,
  float,
  fract,
  mix,
  mrt,
  output,
  pass,
  renderOutput,
  screenCoordinate,
  screenUV,
  sin,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SUBJECTS, type SubjectId, type SubjectRecord } from './records.ts';
import { createArchiveEnvironment, createArchiveRoom } from './room.ts';

type ViewId = 'front' | 'side' | 'rear';

interface Actor {
  record: SubjectRecord;
  group: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
  box: THREE.Box3;
  spot: THREE.SpotLight;
  opacity: number;
  opacityTarget: number;
  measuredHeight: number;
  triangles: number;
}

interface Spinner {
  node: THREE.Object3D;
  base: THREE.Quaternion;
  axis: THREE.Vector3;
}

const VIEW_DIR: Record<ViewId, THREE.Vector3> = {
  front: new THREE.Vector3(0, 0, 1),
  side: new THREE.Vector3(-1, 0, 0),
  rear: new THREE.Vector3(0, 0, -1),
};

// Blender (x, y, z) -> glTF/three (x, z, -y). Ring normals come from the Blender build.
const ARMILLARY_AXIS = new THREE.Vector3(0.72, 0.31, 0.62).normalize();
const REEL_AXIS = new THREE.Vector3(0.1, 1.0, 0.28).normalize();
const DIAL_AXIS = new THREE.Vector3(0, 0, 1);

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

async function init(): Promise<void> {
  const viewport = $('viewport');
  const statusEl = $('status-line');
  const loadingEl = $('loading');
  const loadingText = $('loading-text');
  const recordEl = $('record');
  const indexEl = $('index-list');
  const viewBar = $('view-bar');
  const fxBtn = $<HTMLButtonElement>('toggle-fx');
  const motionBtn = $<HTMLButtonElement>('toggle-motion');
  const lineupBtn = $<HTMLButtonElement>('return-lineup');

  const renderer = new THREE.WebGPURenderer({ antialias: true });
  await renderer.init();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.05;
  viewport.prepend(renderer.domElement);

  const isWebGPU = Boolean((renderer.backend as { isWebGPUBackend?: boolean })?.isWebGPUBackend);
  const backendLabel = isWebGPU ? 'WEBGPU' : 'WEBGL2';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x14110d);
  scene.fog = new THREE.Fog(0x14110d, 9, 30);
  scene.environment = createArchiveEnvironment(renderer);
  scene.environmentIntensity = 0.55;

  const aspect = () => viewport.clientWidth / Math.max(1, viewport.clientHeight);
  const camera = new THREE.PerspectiveCamera(30, aspect(), 0.05, 60);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minPolarAngle = 0.35;
  controls.maxPolarAngle = Math.PI * 0.492;
  controls.rotateSpeed = 0.7;
  controls.zoomSpeed = 0.8;

  const room = createArchiveRoom();
  scene.add(room.group);

  // ---- lighting: dim industrial, the subjects are the brightest things in the room
  scene.add(new THREE.HemisphereLight(0xb9c0ac, 0x2a231b, 0.5));
  const key = new THREE.DirectionalLight(0xe9e2cb, 1.9);
  key.position.set(-3.6, 5.6, 5.2);
  key.target.position.set(0.1, 1.0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -3.6, right: 3.9, top: 3.4, bottom: -1.2, near: 1, far: 16 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xbfc9d6, 0.45);
  fill.position.set(4.2, 2.4, 5);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xdfe6cf, 1.0);
  rim.position.set(2.4, 4.2, -5);
  scene.add(rim);
  const backFill = new THREE.DirectionalLight(0xc7bca4, 0.4);
  backFill.position.set(-3, 2, -5);
  scene.add(backFill);
  const seraphGlow = new THREE.PointLight(0xff8a2a, 2.4, 4.5, 2);
  seraphGlow.position.set(1.45 - 0.1, 1.4, 0.75);
  scene.add(seraphGlow);

  // ---- load the three verified GLB exports
  const loader = new GLTFLoader();
  const actors: Actor[] = [];
  let loaded = 0;
  const loadErrors: string[] = [];

  const loadActor = async (record: SubjectRecord): Promise<void> => {
    try {
      const gltf = await loader.loadAsync(record.model);
      const group = new THREE.Group();
      group.name = `actor-${record.id}`;
      group.position.x = record.x;
      group.add(gltf.scene);
      const materials = new Set<THREE.MeshStandardMaterial>();
      let triangles = 0;
      gltf.scene.traverse((node: THREE.Object3D) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const geo = mesh.geometry;
        triangles += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          materials.add(m as THREE.MeshStandardMaterial);
        }
      });
      scene.add(group);
      group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(group);
      const spot = new THREE.SpotLight(0xf1e7cf, 22, 9, 0.36, 0.7, 2);
      spot.position.set(record.x, 4.4, 2.6);
      spot.target.position.set(record.x, record.focusY, 0);
      scene.add(spot, spot.target);
      actors.push({
        record,
        group,
        materials: [...materials],
        box,
        spot,
        opacity: 1,
        opacityTarget: 1,
        measuredHeight: box.max.y - box.min.y,
        triangles: Math.round(triangles),
      });
    } catch (error) {
      loadErrors.push(`${record.code}: ${(error as Error).message}`);
    } finally {
      loaded += 1;
      loadingText.textContent = `RETRIEVING RECORD ${loaded} / ${SUBJECTS.length} …`;
    }
  };
  await Promise.all(SUBJECTS.map(loadActor));
  actors.sort((a, b) => a.record.x - b.record.x);
  const actorById = (id: SubjectId) => actors.find((a) => a.record.id === id);

  // ---- idle hooks (only parts that were exported as separate, safely pivoted nodes)
  const findMaterial = (actor: Actor | undefined, name: string) => actor?.materials.find((m) => m.name === name);
  const operator = actorById('operator');
  const witness = actorById('witness');
  const seraph = actorById('seraph');
  const indicator = findMaterial(operator, 'GLB_MAT_amber_light');
  const indicatorBase = indicator?.emissiveIntensity ?? 1;
  const seraphLed = findMaterial(seraph, 'GLB_MAT_amber_light');
  const screen = findMaterial(seraph, 'GLB_MAT_oph_screen_eye');
  const screenBase = screen?.emissiveIntensity ?? 1;
  const witnessHead = witness?.group.getObjectByName('WITNESS_head');
  const witnessHeadBase = witnessHead?.quaternion.clone();
  const spinner = (actor: Actor | undefined, name: string, axis: THREE.Vector3): Spinner | null => {
    const node = actor?.group.getObjectByName(name);
    return node ? { node, base: node.quaternion.clone(), axis } : null;
  };
  const armillary = spinner(seraph, 'SERAPH_orbit_armillary', ARMILLARY_AXIS);
  const reel = spinner(seraph, 'SERAPH_orbit_reel', REEL_AXIS);
  const dial = spinner(seraph, 'SERAPH_dial_tabs', DIAL_AXIS);
  const spinQuat = new THREE.Quaternion();
  const applySpin = (s: Spinner | null, angle: number) => {
    if (!s) return;
    s.node.quaternion.copy(s.base).multiply(spinQuat.setFromAxisAngle(s.axis, angle));
  };

  // ---- post: bloom on emissive, restrained chromatic aberration, grain, scanlines, vignette
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  const fxAmount = uniform(1.0);
  const grainSeed = uniform(0.0);
  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, emissive }));
  const colorNode = scenePass.getTextureNode('output');
  const bloomPass = bloom(scenePass.getTextureNode('emissive'), 0.42, 0.3, 0.85);
  const lit = colorNode.add(bloomPass);
  const centeredUv = screenUV.sub(vec2(0.5, 0.5));
  const caUv = clamp(screenUV.sub(centeredUv.mul(float(0.0022).mul(fxAmount))), 0.001, 0.999);
  const shiftedB = colorNode.sample(caUv).b.add(bloomPass.b);
  const graded = renderOutput(vec4(lit.r, lit.g, mix(lit.b, shiftedB, float(0.5).mul(fxAmount)), lit.a));
  const grainCoord = screenCoordinate.xy.div(float(1.6));
  const noiseHash = fract(
    sin(dot(grainCoord.add(vec2(grainSeed, grainSeed.mul(1.37))), vec2(12.9898, 78.233))).mul(43758.5453),
  );
  const scanline = sin(screenCoordinate.y.mul(1.75)).mul(0.014);
  const vignette = clamp(float(1.0).sub(dot(centeredUv, centeredUv).mul(0.9)), 0.55, 1.0);
  const fxRgb = graded.rgb
    .mul(mix(float(1.0), vignette, fxAmount))
    .add(noiseHash.sub(0.5).mul(0.04).mul(fxAmount))
    .add(scanline.mul(fxAmount))
    .mul(mix(vec3(1.0, 1.0, 1.0), vec3(1.0, 0.99, 0.93), fxAmount));
  pipeline.outputNode = fxaa(vec4(clamp(fxRgb, 0.0, 1.0), graded.a));

  // ---- state
  let selected: Actor | null = null;
  let view: ViewId = 'front';
  let fxEnabled = true;
  let motionEnabled = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let userMoved = false;
  let transition: {
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    fromFov: number;
    toFov: number;
    t: number;
  } | null = null;

  const pose = (actor: Actor | null, v: ViewId) => {
    const a = aspect();
    if (!actor) {
      const fov = a < 1 ? 46 : 30;
      const d = Math.max(8.2, 2.75 / (Math.tan(THREE.MathUtils.degToRad(fov / 2)) * a));
      return { pos: new THREE.Vector3(0.05, 1.5, d), target: new THREE.Vector3(0.05, 1.12, 0), fov };
    }
    const fov = 34;
    const half = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const r = actor.record;
    const d = Math.max(r.distance, (r.radius * 1.25) / (half * a), (r.height * 0.6) / half);
    const target = new THREE.Vector3(r.x, r.focusY, 0);
    const pos = target.clone().addScaledVector(VIEW_DIR[v], d);
    pos.y += 0.12;
    return { pos, target, fov };
  };

  const applyLimits = () => {
    controls.minDistance = selected ? selected.record.minDistance : 4.5;
    controls.maxDistance = selected ? 11 : 22;
  };

  const goTo = (actor: Actor | null, v: ViewId, instant = false) => {
    const p = pose(actor, v);
    userMoved = false;
    if (instant) {
      camera.position.copy(p.pos);
      controls.target.copy(p.target);
      camera.fov = p.fov;
      camera.updateProjectionMatrix();
      transition = null;
      applyLimits();
      controls.update();
      return;
    }
    controls.minDistance = 0.4;
    controls.maxDistance = 60;
    transition = {
      fromPos: camera.position.clone(),
      toPos: p.pos,
      fromTarget: controls.target.clone(),
      toTarget: p.target,
      fromFov: camera.fov,
      toFov: p.fov,
      t: 0,
    };
  };

  const syncUi = () => {
    for (const btn of indexEl.querySelectorAll<HTMLButtonElement>('button')) {
      const on = btn.dataset.subject === (selected ? selected.record.id : 'all');
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    for (const btn of viewBar.querySelectorAll<HTMLButtonElement>('button[data-view]')) {
      btn.classList.toggle('active', Boolean(selected) && btn.dataset.view === view);
      btn.disabled = !selected;
    }
    lineupBtn.disabled = !selected;
    recordEl.hidden = !selected;
    document.body.classList.toggle('has-record', Boolean(selected));
    if (selected) {
      const r = selected.record;
      $('record-code').textContent = r.code;
      $('record-name').textContent = r.name;
      $('record-role').textContent = r.role;
      $('record-status').textContent = r.status;
      $('record-filed').textContent = r.filed;
      $('record-height').textContent = `${selected.measuredHeight.toFixed(2)} m`;
      $('record-body').replaceChildren(
        ...r.body.map((line) => {
          const p = document.createElement('p');
          p.textContent = line;
          return p;
        }),
      );
    }
  };

  const select = (id: SubjectId | null, v: ViewId = 'front') => {
    selected = id ? (actorById(id) ?? null) : null;
    view = v;
    goTo(selected, view);
    syncUi();
  };
  const setView = (v: ViewId) => {
    if (!selected) return;
    view = v;
    goTo(selected, view);
    syncUi();
  };
  const setFx = (on: boolean) => {
    fxEnabled = on;
    fxAmount.value = on ? 1 : 0;
    document.body.classList.toggle('fx-off', !on);
    fxBtn.classList.toggle('active', on);
    fxBtn.textContent = on ? 'RETRO FX: ON' : 'RETRO FX: OFF';
  };
  const setMotion = (on: boolean) => {
    motionEnabled = on;
    motionBtn.classList.toggle('active', on);
    motionBtn.textContent = on ? 'IDLE: ON' : 'IDLE: OFF';
  };

  // ---- UI wiring
  const addIndexButton = (label: string, subject: string) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.subject = subject;
    btn.textContent = label;
    btn.addEventListener('click', () => select(subject === 'all' ? null : (subject as SubjectId)));
    indexEl.appendChild(btn);
  };
  for (const actor of actors) addIndexButton(`${actor.record.code.slice(-3)}  ${actor.record.name}`, actor.record.id);
  addIndexButton('ALL  LINEUP', 'all');
  for (const btn of viewBar.querySelectorAll<HTMLButtonElement>('button[data-view]')) {
    btn.addEventListener('click', () => setView(btn.dataset.view as ViewId));
  }
  lineupBtn.addEventListener('click', () => select(null));
  $('record-close').addEventListener('click', () => select(null));
  fxBtn.addEventListener('click', () => setFx(!fxEnabled));
  motionBtn.addEventListener('click', () => setMotion(!motionEnabled));

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const k = event.key.toLowerCase();
    const order = actors.map((a) => a.record.id);
    if (k === '1' || k === '2' || k === '3') select(order[Number(k) - 1] ?? null);
    else if (k === '0' || k === 'escape') select(null);
    else if (k === 'f') setView('front');
    else if (k === 's') setView('side');
    else if (k === 'r') setView('rear');
    else if (k === 'x') setFx(!fxEnabled);
    else if (k === 'arrowright' || k === 'arrowleft') {
      const i = selected ? order.indexOf(selected.record.id) : -1;
      const n = k === 'arrowright' ? i + 1 : i < 0 ? order.length - 1 : i - 1;
      select(order[(n + order.length) % order.length]);
    } else return;
    event.preventDefault();
  });

  // ---- picking: ray against each subject's bounding box (cheap, forgiving on touch)
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hit = new THREE.Vector3();
  const pick = (clientX: number, clientY: number): Actor | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    let best: Actor | null = null;
    let bestDist = Infinity;
    for (const actor of actors) {
      if (actor.opacity < 0.5) continue;
      if (!raycaster.ray.intersectBox(actor.box, hit)) continue;
      const dist = hit.distanceTo(camera.position);
      if (dist < bestDist) {
        bestDist = dist;
        best = actor;
      }
    }
    return best;
  };
  let downAt: { x: number; y: number } | null = null;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    downAt = { x: e.clientX, y: e.clientY };
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    downAt = null;
    if (moved > 6) return;
    const actor = pick(e.clientX, e.clientY);
    if (actor && actor !== selected) select(actor.record.id);
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || downAt) return;
    const actor = pick(e.clientX, e.clientY);
    renderer.domElement.style.cursor = actor && actor !== selected ? 'pointer' : 'grab';
  });
  controls.addEventListener('start', () => {
    userMoved = true;
    if (transition) {
      transition = null;
      applyLimits();
    }
  });

  const onResize = () => {
    camera.aspect = aspect();
    camera.updateProjectionMatrix();
    renderer.setSize(viewport.clientWidth, viewport.clientHeight);
    if (!userMoved && !transition) goTo(selected, view, true);
  };
  window.addEventListener('resize', onResize);

  // ---- occlusion fade: a neighbour standing between the camera and the selected subject
  // (or with the camera inside it) fades out instead of blocking or being clipped through.
  const segA = new THREE.Vector2();
  const segB = new THREE.Vector2();
  const segP = new THREE.Vector2();
  const segAB = new THREE.Vector2();
  const distToSegment = (px: number, pz: number): number => {
    segA.set(camera.position.x, camera.position.z);
    segB.set(controls.target.x, controls.target.z);
    segP.set(px, pz);
    segAB.subVectors(segB, segA);
    const len2 = segAB.lengthSq();
    const t = len2 > 0 ? THREE.MathUtils.clamp(segP.clone().sub(segA).dot(segAB) / len2, 0, 0.94) : 0;
    return segP.distanceTo(segA.clone().addScaledVector(segAB, t));
  };
  const applyOpacity = (actor: Actor) => {
    const o = actor.opacity;
    actor.group.visible = o > 0.02;
    const fading = o < 0.995;
    for (const m of actor.materials) {
      if (m.transparent !== fading) {
        m.transparent = fading;
        m.needsUpdate = true;
      }
      m.opacity = fading ? o : 1;
    }
  };

  const timer = new THREE.Timer();
  timer.connect(document);
  let statusTimer = 0;
  let dialAngle = 0;
  let dialFrom = 0;
  let dialTo = 0;
  let dialClock = 0;
  let glitch = 0;
  let nextGlitch = 2.5;
  let frames = 0;

  const animate = () => {
    timer.update();
    const delta = Math.min(timer.getDelta(), 0.05);
    const elapsed = timer.getElapsed();
    grainSeed.value = (elapsed * 24) % 97;

    if (transition) {
      transition.t = Math.min(1, transition.t + delta / 1.15);
      const t = transition.t;
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      camera.position.lerpVectors(transition.fromPos, transition.toPos, ease);
      controls.target.lerpVectors(transition.fromTarget, transition.toTarget, ease);
      camera.fov = THREE.MathUtils.lerp(transition.fromFov, transition.toFov, ease);
      camera.updateProjectionMatrix();
      if (t >= 1) {
        transition = null;
        applyLimits();
      }
    }
    controls.update();
    camera.position.y = Math.max(camera.position.y, 0.18);

    for (const actor of actors) {
      const isSelected = actor === selected;
      let target = 1;
      if (selected && !isSelected) {
        const d = distToSegment(actor.record.x, 0);
        const camD = Math.hypot(camera.position.x - actor.record.x, camera.position.z);
        target = d < actor.record.radius + 0.1 || camD < actor.record.radius + 0.5 ? 0 : 1;
      } else if (!selected) {
        const camD = Math.hypot(camera.position.x - actor.record.x, camera.position.z);
        target = camD < actor.record.radius + 0.4 ? 0 : 1;
      }
      actor.opacityTarget = target;
      if (Math.abs(actor.opacity - target) > 0.001) {
        actor.opacity = THREE.MathUtils.damp(actor.opacity, target, 7, delta);
        if (Math.abs(actor.opacity - target) < 0.01) actor.opacity = target;
        applyOpacity(actor);
      }
      const want = selected ? (isSelected ? 34 : 7) : 22;
      actor.spot.intensity = THREE.MathUtils.damp(actor.spot.intensity, want * Math.max(actor.opacity, 0.05), 4, delta);
    }

    if (motionEnabled) {
      if (indicator) indicator.emissiveIntensity = indicatorBase * (0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 1.7), 3));
      if (operator) operator.group.rotation.y = Math.sin(elapsed * 0.31) * 0.012;
      if (witness) witness.group.scale.y = 1 + Math.sin(elapsed * 1.5) * 0.0022;
      if (witnessHead && witnessHeadBase) {
        const yaw = Math.sin(elapsed * 0.23) * 0.07 + Math.sin(elapsed * 0.61 + 1.3) * 0.02;
        const pitch = Math.sin(elapsed * 0.37 + 0.6) * 0.022;
        witnessHead.quaternion
          .copy(witnessHeadBase)
          .multiply(spinQuat.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')));
      }
      applySpin(armillary, elapsed * 0.16);
      applySpin(reel, -elapsed * 0.07);
      dialClock += delta;
      if (dialClock > 1.6) {
        dialClock = 0;
        dialFrom = dialAngle;
        dialTo = dialAngle + THREE.MathUtils.degToRad(5);
      }
      dialAngle = THREE.MathUtils.lerp(dialFrom, dialTo, Math.min(1, dialClock / 0.18));
      applySpin(dial, dialAngle);
      nextGlitch -= delta;
      if (nextGlitch <= 0) {
        glitch = 0.09 + Math.random() * 0.08;
        nextGlitch = 2.2 + Math.random() * 5;
      }
      glitch = Math.max(0, glitch - delta);
      const flicker = 0.9 + 0.06 * Math.sin(elapsed * 47) + 0.04 * Math.sin(elapsed * 13.7);
      if (screen) {
        screen.emissiveIntensity = screenBase * flicker * (glitch > 0 ? 0.55 : 1);
        if (screen.emissiveMap) screen.emissiveMap.offset.x = glitch > 0 ? (Math.random() - 0.5) * 0.03 : 0;
      }
      if (seraphLed) seraphLed.emissiveIntensity = glitch > 0 ? 0.4 : 5;
      seraphGlow.intensity = 2.4 * flicker * (glitch > 0 ? 0.5 : 1) * (seraph ? Math.max(seraph.opacity, 0.05) : 0);
    }

    pipeline.render();
    frames += 1;

    statusTimer += delta;
    if (statusTimer > 0.5) {
      statusTimer = 0;
      const fps = delta > 0 ? Math.round(1 / delta) : 60;
      statusEl.textContent = `${backendLabel} · ${fps} FPS · ${actors.length}/${SUBJECTS.length} RECORDS`;
    }
    requestAnimationFrame(animate);
  };

  setFx(true);
  setMotion(motionEnabled);
  goTo(null, 'front', true);
  syncUi();
  if (loadErrors.length) {
    loadingText.textContent = `RECORD FAILURE — ${loadErrors.join(' / ')}`;
    loadingEl.classList.add('error');
  } else {
    loadingEl.hidden = true;
  }
  requestAnimationFrame(animate);

  // Small inspection hook used by the functional tests (see README).
  (window as unknown as { __archive: unknown }).__archive = {
    select,
    setView,
    setFx,
    setMotion,
    state: () => ({
      selected: selected?.record.id ?? null,
      view,
      fx: fxEnabled,
      motion: motionEnabled,
      backend: backendLabel,
      frames,
      inTransition: Boolean(transition),
      loadErrors,
      camera: camera.position.toArray().map((v) => Number(v.toFixed(3))),
      target: controls.target.toArray().map((v) => Number(v.toFixed(3))),
      actors: actors.map((a) => ({
        id: a.record.id,
        height: Number(a.measuredHeight.toFixed(3)),
        triangles: a.triangles,
        materials: a.materials.length,
        opacity: Number(a.opacity.toFixed(2)),
      })),
      idleNodes: {
        witnessHead: Boolean(witnessHead),
        armillary: Boolean(armillary),
        reel: Boolean(reel),
        dial: Boolean(dial),
        screenMaterial: Boolean(screen),
        screenHasEmissiveMap: Boolean(screen?.emissiveMap),
        indicator: Boolean(indicator),
      },
    }),
  };
}

init().catch((error: unknown) => {
  const el = document.getElementById('loading-text');
  if (el) el.textContent = `ARCHIVE UNAVAILABLE — ${(error as Error).message}`;
  document.getElementById('loading')?.classList.add('error');
  console.error(error);
});
