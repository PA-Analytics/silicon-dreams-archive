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
import { createCharacterMaterials } from './materials.ts';
import { createCharacterBody } from './body.ts';
import { createTelephoneHead } from './telephone-head.ts';
import { createEnvironmentMaterials } from './env-materials.ts';
import { createOfficeEnvironment } from './environment.ts';

interface CameraPreset {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'hero',
    label: '3/4 Hero',
    position: [-1.18, 1.06, 2.38],
    target: [0.12, 0.90, -0.25],
    fov: 40,
  },
  {
    id: 'front',
    label: 'Frontal',
    position: [0, 0.96, 2.78],
    target: [0, 0.90, 0],
    fov: 38,
  },
  {
    id: 'profile',
    label: 'Perfil',
    position: [-2.68, 0.94, 0.04],
    target: [0, 0.90, 0],
    fov: 38,
  },
  {
    id: 'back',
    label: 'Espalda',
    position: [0, 0.94, -2.12],
    target: [0, 0.88, 0],
    fov: 50,
  },
  {
    id: 'head',
    label: 'Teléfono',
    position: [0.34, 1.56, 0.62],
    target: [-0.01, 1.55, 0.01],
    fov: 34,
  },
];

async function init(): Promise<void> {
  const viewport = document.getElementById('viewport')!;
  const statusEl = document.getElementById('status-line')!;
  const presetBar = document.getElementById('preset-bar')!;
  const toggleIdleBtn = document.getElementById('toggle-idle') as HTMLButtonElement;
  const toggleVhsBtn = document.getElementById('toggle-vhs') as HTMLButtonElement;
  const ringBtn = document.getElementById('trigger-ring') as HTMLButtonElement;
  const stampEl = document.getElementById('vhs-stamp')!;

  const renderer = new THREE.WebGPURenderer({ antialias: true });
  await renderer.init();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.02;

  viewport.appendChild(renderer.domElement);

  const isWebGPU = Boolean((renderer.backend as { isWebGPUBackend?: boolean })?.isWebGPUBackend);
  const backendLabel = isWebGPU ? 'WebGPU · TSL' : 'WebGL2 · TSL';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1f1c17);
  scene.fog = new THREE.Fog(0x28231c, 3.2, 8.2);

  const camera = new THREE.PerspectiveCamera(
    CAMERA_PRESETS[0].fov,
    viewport.clientWidth / Math.max(1, viewport.clientHeight),
    0.05,
    25,
  );
  camera.position.set(...CAMERA_PRESETS[0].position);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.target.set(...CAMERA_PRESETS[0].target);
  controls.minDistance = 0.42;
  controls.maxDistance = 3.6;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minPolarAngle = 0.15;
  controls.update();

  // Environment: 1997 Office Reception / Archive Corner
  const envMats = createEnvironmentMaterials();
  const environment = createOfficeEnvironment(envMats);
  scene.add(environment.group);

  // Character Assembly
  const materials = createCharacterMaterials();
  const characterRoot = new THREE.Group();
  characterRoot.name = 'TelephoneWomanCharacter';
  const body = createCharacterBody(materials);
  const head = createTelephoneHead(materials);
  const baseHandsetZ = head.handsetGroup.position.z;
  body.headPivot.add(head.group);
  characterRoot.add(body.group);
  scene.add(characterRoot);

  // Dim 1997 Fluorescent Office Lighting
  const hemi = new THREE.HemisphereLight(0xcdd4c2, 0x322a22, 0.56);
  scene.add(hemi);

  // Overhead fluorescent troffer pool + soft shadow onto floor and back wall
  const fluorescentKey = new THREE.DirectionalLight(0xe6eedb, 1.85);
  fluorescentKey.position.set(0.45, 2.65, 1.35);
  fluorescentKey.target.position.set(-0.08, 0.72, -0.35);
  fluorescentKey.castShadow = true;
  fluorescentKey.shadow.mapSize.set(2048, 2048);
  Object.assign(fluorescentKey.shadow.camera, {
    left: -1.9,
    right: 1.9,
    top: 2.3,
    bottom: -1.2,
    near: 0.3,
    far: 6.5,
  });
  fluorescentKey.shadow.bias = -0.0005;
  fluorescentKey.shadow.normalBias = 0.016;
  scene.add(fluorescentKey, fluorescentKey.target);

  // Warm-sickly local ceiling fixture fill with physical decay
  const trofferPoint = new THREE.PointLight(0xe2ebd2, 2.2, 6.2, 1.8);
  trofferPoint.position.set(0.12, 2.52, 0.35);
  scene.add(trofferPoint);

  // Subtle front-left office bounce so keypad, brooch, and stockings stay crisp
  const officeFill = new THREE.DirectionalLight(0xcbc1aa, 0.44);
  officeFill.position.set(-1.6, 1.35, 1.9);
  officeFill.target.position.set(0, 0.95, 0);
  scene.add(officeFill, officeFill.target);

  // Subtle rim separation behind telephone head and tweed shoulders
  const rimLight = new THREE.DirectionalLight(0xd9e1c8, 0.82);
  rimLight.position.set(0.8, 2.15, -1.9);
  rimLight.target.position.set(0, 1.15, 0);
  scene.add(rimLight, rimLight.target);

  // Soft rear bounce so Espalda view reads cleanly
  const backBounce = new THREE.DirectionalLight(0xc5baa4, 0.42);
  backBounce.position.set(-0.7, 1.3, -1.95);
  backBounce.target.position.set(0, 0.95, 0);
  scene.add(backBounce, backBounce.target);

  // Post-processing RenderPipeline (Bloom on fluorescent tubes & LED + restrained VHS/CRT FX)
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;

  const vhsAmount = uniform(1.0);
  const grainSeed = uniform(0.0);

  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, emissive }));

  const colorNode = scenePass.getTextureNode('output');
  const emissiveNode = scenePass.getTextureNode('emissive');
  const bloomPass = bloom(emissiveNode, 0.36, 0.28, 0.88);
  const lit = colorNode.add(bloomPass);

  // Gentle radial chromatic aberration (1.1px equivalent) in linear space before tone mapping
  const centeredUv = screenUV.sub(vec2(0.5, 0.5));
  const caShift = centeredUv.mul(float(0.0018).mul(vhsAmount));
  const caUv = clamp(screenUV.sub(caShift), 0.001, 0.999);
  const shiftedB = colorNode.sample(caUv).b.add(bloomPass.b);
  const caLit = vec4(
    lit.r,
    lit.g,
    mix(lit.b, shiftedB, float(0.45).mul(vhsAmount)),
    lit.a,
  );
  const graded = renderOutput(caLit);

  // Subtle 1997 camcorder grain, soft CRT scanlines & vignette
  const grainCoord = screenCoordinate.xy.div(float(1.65));
  const noiseHash = fract(
    sin(dot(grainCoord.add(vec2(grainSeed, grainSeed.mul(1.37))), vec2(12.9898, 78.233))).mul(43758.5453),
  );
  const scanline = sin(screenCoordinate.y.mul(1.75)).mul(0.012);
  const vignette = clamp(float(1.0).sub(dot(centeredUv, centeredUv).mul(0.76)), 0.62, 1.0);

  const vhsRgb = graded.rgb
    .mul(mix(float(1.0), vignette, vhsAmount))
    .add(noiseHash.sub(0.5).mul(0.036).mul(vhsAmount))
    .add(scanline.mul(vhsAmount))
    .mul(mix(vec3(1.0, 1.0, 1.0), vec3(0.99, 1.01, 0.94), vhsAmount));

  const postOutput = fxaa(vec4(clamp(vhsRgb, 0.0, 1.0), graded.a));
  pipeline.outputNode = postOutput;

  // Interactive state
  let idleEnabled = true;
  let vhsEnabled = true;
  let ringTimeRemaining = 0;

  let camTransition: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    startFov: number;
    endFov: number;
    progress: number;
  } | null = null;

  const setActivePreset = (presetId: string) => {
    const preset = CAMERA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    camTransition = {
      startPos: camera.position.clone(),
      endPos: new THREE.Vector3(...preset.position),
      startTarget: controls.target.clone(),
      endTarget: new THREE.Vector3(...preset.target),
      startFov: camera.fov,
      endFov: preset.fov,
      progress: 0,
    };
    for (const btn of presetBar.querySelectorAll('button')) {
      btn.classList.toggle('active', btn.dataset.preset === presetId);
    }
  };

  for (const preset of CAMERA_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = preset.label;
    btn.dataset.preset = preset.id;
    if (preset.id === 'hero') btn.classList.add('active');
    btn.addEventListener('click', () => setActivePreset(preset.id));
    presetBar.appendChild(btn);
  }

  toggleIdleBtn.addEventListener('click', () => {
    idleEnabled = !idleEnabled;
    toggleIdleBtn.classList.toggle('active', idleEnabled);
    toggleIdleBtn.textContent = idleEnabled ? 'Idle: ON' : 'Idle: OFF';
    if (!idleEnabled && ringTimeRemaining <= 0) {
      body.headPivot.rotation.set(0, 0, 0);
      head.cordMesh.rotation.set(0, 0, 0);
      head.handsetGroup.rotation.set(0, 0, 0);
      characterRoot.scale.set(1, 1, 1);
    }
  });

  toggleVhsBtn.addEventListener('click', () => {
    vhsEnabled = !vhsEnabled;
    vhsAmount.value = vhsEnabled ? 1.0 : 0.0;
    stampEl.hidden = !vhsEnabled;
    toggleVhsBtn.classList.toggle('active', vhsEnabled);
    toggleVhsBtn.textContent = vhsEnabled ? 'VHS 1997: ON' : 'VHS 1997: OFF';
  });

  ringBtn.addEventListener('click', () => {
    ringTimeRemaining = 2.1;
  });

  controls.addEventListener('start', () => {
    camTransition = null;
  });

  const timer = new THREE.Timer();
  timer.connect(document);

  let statusTimer = 0;
  let animHandle = 0;

  const onResize = () => {
    const w = viewport.clientWidth;
    const h = Math.max(1, viewport.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  const bounds = environment.roomBounds;

  const animate = () => {
    timer.update();
    const delta = Math.min(timer.getDelta(), 0.05);
    const elapsed = timer.getElapsed();

    grainSeed.value = (elapsed * 24) % 97;

    if (camTransition) {
      camTransition.progress = Math.min(1, camTransition.progress + delta * 2.4);
      const t = camTransition.progress;
      const ease = t * t * (3 - 2 * t);
      camera.position.lerpVectors(camTransition.startPos, camTransition.endPos, ease);
      controls.target.lerpVectors(camTransition.startTarget, camTransition.endTarget, ease);
      camera.fov = camTransition.startFov + (camTransition.endFov - camTransition.startFov) * ease;
      camera.updateProjectionMatrix();
      if (t >= 1) camTransition = null;
    }

    if (ringTimeRemaining > 0) {
      ringTimeRemaining = Math.max(0, ringTimeRemaining - delta);
      const phase = 2.1 - ringTimeRemaining;
      const burst = phase < 0.7 || (phase > 1.05 && phase < 1.75) ? 1 : 0;
      const vib = burst * Math.sin(elapsed * 78) * 0.032;
      head.handsetGroup.rotation.z = vib * 1.4;
      head.handsetGroup.position.z = baseHandsetZ + Math.abs(vib) * 0.08;
      body.headPivot.rotation.z = vib * 0.4;
      materials.ledPulse.value = burst ? 2.4 : 0.7;
    } else if (idleEnabled) {
      head.handsetGroup.position.z = baseHandsetZ;
      head.handsetGroup.rotation.z = 0;
      const breath = Math.sin(elapsed * 1.65) * 0.004;
      characterRoot.scale.set(1 + breath * 0.35, 1 + breath, 1 + breath * 0.35);
      body.headPivot.rotation.y = Math.sin(elapsed * 0.55) * 0.055;
      body.headPivot.rotation.z = Math.sin(elapsed * 0.42 + 0.7) * 0.028;
      body.headPivot.rotation.x = Math.sin(elapsed * 0.7 + 1.2) * 0.018;
      head.cordMesh.rotation.z = Math.sin(elapsed * 0.85) * 0.018;
      materials.ledPulse.value = 0.85 + Math.sin(elapsed * 3.0) * 0.35;
    } else {
      head.handsetGroup.position.z = baseHandsetZ;
      materials.ledPulse.value = 1.0;
    }

    controls.update();

    // Prevent camera from ever clipping outside the office walls or ceiling
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, bounds.minX, bounds.maxX);
    camera.position.y = THREE.MathUtils.clamp(camera.position.y, bounds.minY, bounds.maxY);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, bounds.minZ, bounds.maxZ);

    pipeline.render();

    statusTimer += delta;
    if (statusTimer > 0.35) {
      statusTimer = 0;
      const fps = delta > 0 ? Math.round(1 / delta) : 60;
      statusEl.textContent = `${backendLabel} · ${fps} FPS · ${renderer.info.render.triangles.toLocaleString()} tris`;
    }

    animHandle = requestAnimationFrame(animate);
  };

  animHandle = requestAnimationFrame(animate);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(animHandle);
    window.removeEventListener('resize', onResize);
    timer.dispose();
    controls.dispose();
    pipeline.dispose();
    environment.dispose();
    envMats.dispose();
    head.dispose();
    body.dispose();
    materials.dispose();
    renderer.dispose();
  });
}

void init();
