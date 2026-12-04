import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import type { CameraMeta, SceneMeta, CrtState, NightMeta, SceneMode, TvState } from './types.ts';
import { createCloudMaterial, createSkyDome, createTwilightEnvironment, createNightEnvironment, createNightMist, createNightBackdrop } from './shaders/sky.ts';
import { createSiliconMaterialLibrary, upgradeSceneMaterials, createNightMaterialControls, upgradeNightExtras } from './shaders/materials.ts';
import { createPostPipeline, type QualityTier } from './pipeline.ts';
import { createModeTransition } from "./mode-transition.ts";
import { profileStartup } from "./startup-profile.ts";
import { createSceneLighting } from "./lighting.ts";
import { buildIslandCollider, findNearestPoi, getExploreSpawn, IslandPoi } from "./explore.ts";

const NIGHT_CAMERA_LABELS: Record<string, string> = {
  CAM_DN_04_tower_window: 'Ojo Ventana',
  CAM_DN_03_crt: 'CRT Ojo',
  CAM_DN_05_tv: 'TV Ojos',
  CAM_N_06_receptor_intro: 'Receptor Intro',
};

const CAMERA_LABELS: Record<string, string> = {
  CAM_02_threequarter: 'Hero 3/4',
  CAM_01_front: 'Isla Frontal',
  CAM_05_window: 'Ventana',
  CAM_BIBLE_04_computer: 'CRT / PC',
  CAM_BIBLE_05_television: 'TV / Mueble',
  CAM_BIBLE_06_tree: 'Árbol',
  CAM_BIBLE_07_vines: 'Enredaderas',
  CAM_04_underside: 'Subsuelo',
  CAM_BIBLE_09_entrance: 'Entrada',
  CAM_03_rear: 'Trasera',
  CAM_BIBLE_10_establishing: 'Aérea',
};

const PRESET_ORDER = Object.keys(CAMERA_LABELS);

function computeVerticalFov(camMeta: CameraMeta, aspect: number): number {
  const refAspect = 4 / 3;
  if (aspect >= refAspect) {
    return camMeta.fov43Deg;
  }
  const halfFov43 = THREE.MathUtils.degToRad(camMeta.fov43Deg * 0.5);
  const adapted = 2 * Math.atan((Math.tan(halfFov43) * refAspect) / Math.max(aspect, 0.54));
  return THREE.MathUtils.radToDeg(adapted);
}

function computeExploreFov(aspect: number): number {
  const baseFov = 56;
  const refAspect = 4 / 3;
  if (aspect >= refAspect) return baseFov;
  const half = THREE.MathUtils.degToRad(baseFov * 0.5);
  const adapted = 2 * Math.atan((Math.tan(half) * refAspect) / Math.max(aspect, 0.54));
  return Math.min(74, THREE.MathUtils.radToDeg(adapted));
}

async function init(): Promise<void> {
  const appEl = document.getElementById('app')!;
  const loadingEl = document.getElementById('loading')!;
  const loaderFill = document.getElementById('loader-fill')!;
  const loaderStatus = document.getElementById('loader-status')!;
  const backendBadge = document.getElementById('backend-badge')!;
  const statsLine = document.getElementById('stats-line')!;
  const cameraDock = document.getElementById('camera-dock')!;

  const params = new URLSearchParams(window.location.search);
  const perfDebug = params.has('perf');
  let currentMode: SceneMode = params.get('mode') === 'night' ? 'night' : 'day';
  document.body.classList.toggle('mode-night', currentMode === 'night');

  const setProgress = (pct: number, text: string) => {
    loaderFill.style.width = `${pct}%`;
    loaderStatus.textContent = text;
  };

  const tStart = performance.now();
  setProgress(10, 'Inicializando WebGPURenderer…');

  const getSize = () => ({
    w: Math.max(appEl.clientWidth || window.innerWidth, 1),
    h: Math.max(appEl.clientHeight || window.innerHeight, 1),
  });

  const { w: initW, h: initH } = getSize();

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('/draco/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  const assetsPromise = Promise.all([
    fetch('/scene-meta.json').then((r) => r.json() as Promise<SceneMeta>),
    gltfLoader.loadAsync('/models/silicon-dreams-v1.glb'),
    gltfLoader.loadAsync('/models/clouds-v1.glb'),
    fetch('/night-meta.json').then((r) => r.json() as Promise<NightMeta>),
  ]);

  const renderer = new THREE.WebGPURenderer({ antialias: false });
  await renderer.init();
  const tInit = performance.now();
  renderer.setPixelRatio(1);
  renderer.setSize(initW, initH);
  renderer.toneMapping = THREE.AgXToneMapping;
  let dayExposure = 1.16;
  let nightExposure = 1.32;
  renderer.toneMappingExposure = currentMode === 'night' ? nightExposure : dayExposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  appEl.appendChild(renderer.domElement);

  const isWebGPU = Boolean((renderer.backend as { isWebGPUBackend?: boolean })?.isWebGPUBackend);
  backendBadge.textContent = isWebGPU ? 'WebGPU · TSL' : 'WebGL2 · TSL';

  const scene = new THREE.Scene();
  const dayFogColor = new THREE.Color(0x3270c4);
  const nightFogColor = new THREE.Color(0x020309);
  const fog = new THREE.FogExp2(
    currentMode === 'night' ? nightFogColor.getHex() : dayFogColor.getHex(),
    currentMode === 'night' ? 0.0085 : 0.0012,
  );
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(37.3, initW / initH, 0.2, 800);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxDistance = 180;
  controls.minDistance = 2.5;
  if (window.matchMedia('(pointer: coarse)').matches || initW < 640) {
    controls.rotateSpeed = 0.78;
    controls.zoomSpeed = 0.85;
    controls.panSpeed = 0.75;
  }

  setProgress(25, 'Generando cielo, arcoíris e IBL…');

  const nightControls = createNightMaterialControls();
  nightControls.nightMix.value = currentMode === 'night' ? 1.0 : 0.0;

  const rainbowStrength = uniform(0.65);
  const skyCloudAmount = uniform(0.45);
  const cloudOpacity = uniform(1.0);

  const skyDome = createSkyDome(rainbowStrength, skyCloudAmount, nightControls.nightMix);
  skyDome.matrixAutoUpdate = false;
  skyDome.updateMatrix();
  scene.add(skyDome);

  const dayEnvTex = createTwilightEnvironment(renderer);
  let nightEnvTex: THREE.Texture | null = null;
  if (currentMode === 'night') {
    nightEnvTex = createNightEnvironment(renderer);
    scene.environment = nightEnvTex;
    scene.environmentIntensity = 0.38;
  } else {
    scene.environment = dayEnvTex;
    scene.environmentIntensity = 0.72;
  }
  const tEnv = performance.now();

  setProgress(45, 'Cargando escena optimizada (Draco + GPU Instancing)…');

  const [meta, mainGltf, cloudsGltf, nightMeta] = await assetsPromise;
  const tLoad = performance.now();

  setProgress(72, 'Fusionando mallas y compilando TSL…');

  const islandCollider = buildIslandCollider(mainGltf.scene);
  const matLib = createSiliconMaterialLibrary(nightControls);
  const sceneStats = upgradeSceneMaterials(mainGltf.scene, matLib);

  // Bench only (`?perf=1&flat=1`): one shared material for every mesh, to measure the floor cost of
  // building a single TSL graph instead of the scene's 44 pipeline variants.
  if (perfDebug && params.has('flat')) {
    const flat = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color('#8a8a8a'), roughness: 0.85 });
    mainGltf.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) mesh.material = flat;
    });
  }

  const tMat = performance.now();
  scene.add(mainGltf.scene);

  const sunMeta = meta.lights.find((l) => l.name === 'LGT_Sun');
  const sunDirTo = sunMeta
    ? new THREE.Vector3(...sunMeta.direction).negate().normalize()
    : new THREE.Vector3(-0.6, 0.57, 0.56).normalize();

  const cloudMat = createCloudMaterial(sunDirTo, cloudOpacity, nightControls.nightMix);
  const cloudGroup = cloudsGltf.scene;
  cloudGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = cloudMat;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 2;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
  });
  scene.add(cloudGroup);

  setProgress(86, 'Configurando iluminación y sombras estáticas…');

  const lighting = createSceneLighting(meta.lights, nightMeta.lights);
  lighting.setMode(currentMode);
  scene.add(lighting.group);
  // Sun and moon share one shadow caster. Only its uniforms and transform change between modes.
  const keySunLight = lighting.key;
  const moonKeyLight = lighting.key;

  const camByName = new Map(meta.cameras.map((c) => [c.name, c]));
  let activeCamMeta = camByName.get('CAM_02_threequarter') ?? meta.cameras[0];

  const getAdjustedTarget = (cm: CameraMeta): THREE.Vector3 => {
    const t = new THREE.Vector3(...cm.target);
    if (cm.shiftY !== 0) {
      const dist = new THREE.Vector3(...cm.position).distanceTo(t);
      const fovRad = THREE.MathUtils.degToRad(cm.fov43Deg);
      t.y += cm.shiftY * 2.0 * Math.tan(fovRad * 0.5) * dist;
    }
    return t;
  };

  let activeUntil = performance.now() + 1800;
  const wakeRenderer = (durationMs = 1500) => {
    activeUntil = Math.max(activeUntil, performance.now() + durationMs);
  };

  const applyCameraImmediate = (cm: CameraMeta) => {
    activeCamMeta = cm;
    const { w, h } = getSize();
    camera.position.set(...cm.position);
    controls.target.copy(getAdjustedTarget(cm));
    camera.fov = computeVerticalFov(cm, w / h);
    camera.updateProjectionMatrix();
    controls.update();
    wakeRenderer();
  };
  applyCameraImmediate(activeCamMeta);

  let transition: {
    t: number;
    duration: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    fromFov: number;
    toFov: number;
  } | null = null;

  let orbitAuto = false;
  let orbitAngle = 0;
  const orbitCenter = new THREE.Vector3(...meta.orbit.center);
  const orbitTarget = new THREE.Vector3(...meta.orbit.target);
  const orbitInitOffset = new THREE.Vector3(...meta.orbit.cameraPos).sub(orbitCenter);
  const orbitRadius = Math.hypot(orbitInitOffset.x, orbitInitOffset.z);
  const orbitElevation = meta.orbit.cameraPos[1];
  const orbitStartAngle = Math.atan2(orbitInitOffset.x, orbitInitOffset.z);

  const optOrbit = document.getElementById('opt-orbit') as HTMLInputElement;
  const setActiveButton = (name: string | null) => {
    for (const btn of cameraDock.querySelectorAll<HTMLButtonElement>('.cam-btn')) {
      const isMatch = btn.dataset.cam === name;
      btn.classList.toggle('active', isMatch);
      if (isMatch && window.innerWidth <= 640) {
        btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }
  };

  const btnExplore = document.getElementById('btn-explore') as HTMLButtonElement;
  const exploreExitBtn = document.getElementById('explore-exit-btn') as HTMLButtonElement;
  const exploreCrosshair = document.getElementById('explore-crosshair')!;
  const exploreHintText = document.getElementById('explore-hint-text')!;
  const explorePoiEl = document.getElementById('explore-poi')!;
  const explorePoiTitle = document.getElementById('explore-poi-title')!;
  const explorePoiNote = document.getElementById('explore-poi-note')!;
  const explorePoiBtn = document.getElementById('explore-poi-btn') as HTMLButtonElement;
  const exploreJoystick = document.getElementById('explore-joystick')!;
  const exploreJoystickKnob = document.getElementById('explore-joystick-knob')!;

  const EYE_HEIGHT = 1.62;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let isTouchDevice = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  document.body.classList.toggle('has-touch', isTouchDevice);

  let exploreActive = false;
  let exploreYaw = 0;
  let explorePitch = 0.08;
  let playerX = 0;
  let playerZ = 5.8;
  let playerGroundY = -0.45;
  let smoothGroundY = -0.45;
  let jumpOffset = 0;
  let jumpVel = 0;
  let bobPhase = 0;
  let exploreTransition: {
    t: number;
    duration: number;
    fromPos: THREE.Vector3;
    fromQuat: THREE.Quaternion;
    fromFov: number;
    toPos: THREE.Vector3;
    toQuat: THREE.Quaternion;
    toFov: number;
  } | null = null;

  const heldKeys = new Set<string>();
  const joyMove = { x: 0, y: 0 };
  let joyPointerId: number | null = null;
  const dragPointers = new Map<number, { x: number; y: number }>();
  const exploreEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  let activePoi: IslandPoi | null = null;
  let poiMessageOverride: { poiId: string; text: string; until: number } | null = null;
  const poiLineIndex = new Map<string, number>();

  const updateExploreHint = () => {
    const locked = document.pointerLockElement === renderer.domElement;
    if (isTouchDevice) {
      exploreHintText.textContent = 'Stick izq.: caminar · Arrastrar: mirar';
    } else if (locked) {
      exploreHintText.textContent = 'WASD caminar · Shift correr · Espacio saltar · E interactuar · Esc cursor';
    } else {
      exploreHintText.textContent = 'Clic en escena: mirar · WASD: caminar · Shift: correr · Espacio: saltar';
    }
  };

  const syncPoiPrompt = (now: number) => {
    if (!exploreActive) {
      explorePoiEl.hidden = true;
      exploreCrosshair.classList.remove('has-target');
      return;
    }
    const poi = findNearestPoi(playerX, smoothGroundY + EYE_HEIGHT, playerZ, exploreYaw);
    activePoi = poi;
    exploreCrosshair.classList.toggle('has-target', Boolean(poi));
    if (!poi) {
      explorePoiEl.hidden = true;
      return;
    }
    explorePoiEl.hidden = false;
    explorePoiTitle.textContent = poi.label;
    const hasOverride = poiMessageOverride && poiMessageOverride.poiId === poi.id && now < poiMessageOverride.until;
    if (hasOverride && poiMessageOverride) {
      explorePoiNote.textContent = poiMessageOverride.text;
    } else if ((poi.id === 'crt' || poi.id === 'tv') && currentMode === 'day') {
      explorePoiNote.textContent = 'En reposo bajo la luz del día (prueba modo Noche)';
    } else {
      explorePoiNote.textContent = poi.lines[0];
    }
    explorePoiBtn.textContent = isTouchDevice ? poi.actionLabel : `[E] ${poi.actionLabel}`;
  };

  const setExploreMode = (enabled: boolean, spawnFromCam?: string) => {
    if (enabled === exploreActive) return;
    exploreActive = enabled;
    document.body.classList.toggle('mode-explore', enabled);
    btnExplore.classList.toggle('active', enabled);
    btnExplore.setAttribute('aria-pressed', enabled ? 'true' : 'false');

    if (enabled) {
      transition = null;
      orbitAuto = false;
      optOrbit.checked = false;
      controls.enabled = false;
      setActiveButton(null);

      const spawn = getExploreSpawn(spawnFromCam ?? activeCamMeta.name);
      const hit = islandCollider.isWalkable(spawn.x, spawn.z) ?? islandCollider.isWalkable(0.0, 5.8);
      playerX = hit ? spawn.x : 0.0;
      playerZ = hit ? spawn.z : 5.8;
      const gHit = islandCollider.isWalkable(playerX, playerZ);
      playerGroundY = gHit ? gHit.y : -0.45;
      const resolved = islandCollider.resolveObstacles(playerX, playerZ, playerGroundY);
      playerX = resolved.x;
      playerZ = resolved.z;
      smoothGroundY = playerGroundY;
      jumpOffset = 0;
      jumpVel = 0;
      bobPhase = 0;
      exploreYaw = spawn.yaw;
      explorePitch = spawn.pitch;

      const { w, h } = getSize();
      const targetPos = new THREE.Vector3(playerX, playerGroundY + EYE_HEIGHT, playerZ);
      const targetQuat = new THREE.Quaternion().setFromEuler(exploreEuler.set(explorePitch, exploreYaw, 0));
      exploreTransition = {
        t: 0,
        duration: prefersReducedMotion ? 0.05 : 0.65,
        fromPos: camera.position.clone(),
        fromQuat: camera.quaternion.clone(),
        fromFov: camera.fov,
        toPos: targetPos,
        toQuat: targetQuat,
        toFov: computeExploreFov(w / h),
      };
      camera.near = 0.14;
      camera.rotation.order = 'YXZ';
      updateExploreHint();
      syncPoiPrompt(performance.now());
      wakeRenderer(1800);
    } else {
      exploreTransition = null;
      heldKeys.clear();
      dragPointers.clear();
      joyMove.x = 0;
      joyMove.y = 0;
      joyPointerId = null;
      exploreJoystickKnob.style.transform = 'translate(0px, 0px)';
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      camera.near = 0.2;
      camera.rotation.order = 'XYZ';
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      controls.target.copy(camera.position).addScaledVector(fwd, 5.5);
      controls.enabled = true;
      controls.update();
      explorePoiEl.hidden = true;
      exploreCrosshair.classList.remove('has-target');
      wakeRenderer(1200);
    }
  };

  const flyToCamera = (cm: CameraMeta) => {
    if (exploreActive) {
      setExploreMode(false);
    }
    orbitAuto = false;
    optOrbit.checked = false;
    activeCamMeta = cm;
    setActiveButton(cm.name);
    const { w, h } = getSize();
    transition = {
      t: 0,
      duration: 0.9,
      fromPos: camera.position.clone(),
      toPos: new THREE.Vector3(...cm.position),
      fromTarget: controls.target.clone(),
      toTarget: getAdjustedTarget(cm),
      fromFov: camera.fov,
      toFov: computeVerticalFov(cm, w / h),
    };
    wakeRenderer(1800);
  };

  for (const name of PRESET_ORDER) {
    const cm = camByName.get(name);
    if (!cm) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cam-btn';
    btn.dataset.cam = cm.name;
    btn.textContent = CAMERA_LABELS[name];
    if (cm.name === activeCamMeta.name) btn.classList.add('active');
    btn.addEventListener('click', () => flyToCamera(cm));
    cameraDock.appendChild(btn);
  }

  controls.addEventListener('start', () => {
    transition = null;
    if (orbitAuto) {
      orbitAuto = false;
      optOrbit.checked = false;
    }
    wakeRenderer(2000);
  });
  controls.addEventListener('change', () => wakeRenderer(1400));

  const post = createPostPipeline(renderer, scene, camera);
  post.setNightMode(currentMode === 'night');
  const modeTransition = createModeTransition();

  // Wire UI controls
  const collapseBtn = document.getElementById('collapse-btn') as HTMLButtonElement;
  const controlsBody = document.getElementById('controls-body')!;
  collapseBtn.addEventListener('click', () => {
    const hidden = controlsBody.classList.toggle('collapsed');
    collapseBtn.textContent = hidden ? '+' : '_';
    collapseBtn.setAttribute('aria-expanded', hidden ? 'false' : 'true');
  });

  const optQuality = document.getElementById('opt-quality') as HTMLSelectElement;
  const optAo = document.getElementById('opt-ao') as HTMLInputElement;
  const optBloom = document.getElementById('opt-bloom') as HTMLInputElement;
  const optGrain = document.getElementById('opt-grain') as HTMLInputElement;
  const optGrainAmount = document.getElementById('opt-grain-amount') as HTMLInputElement;
  const valGrainAmount = document.getElementById('val-grain-amount')!;
  optGrainAmount.addEventListener('input', () => {
    const amount = Number(optGrainAmount.value);
    post.setGrainAmount(amount);
    valGrainAmount.textContent = amount.toFixed(2);
    wakeRenderer(800);
  });
  const optClouds = document.getElementById('opt-clouds') as HTMLInputElement;
  const optExposure = document.getElementById('opt-exposure') as HTMLInputElement;
  const valExposure = document.getElementById('val-exposure')!;
  const optRainbow = document.getElementById('opt-rainbow') as HTMLInputElement;
  const valRainbow = document.getElementById('val-rainbow')!;
  const optCrtState = document.getElementById('opt-crt-state') as HTMLSelectElement;
  const optTvState = document.getElementById('opt-tv-state') as HTMLSelectElement;
  const optMist = document.getElementById('opt-mist') as HTMLInputElement;
  const optHorror = document.getElementById('opt-horror') as HTMLInputElement;
  const modeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#mode-switch .mode-btn'));

  let qualityTier: QualityTier = 'balanced';
  let nightExtrasGroup: THREE.Group | null = null;
  let nightMistGroup: THREE.Group | null = null;
  let nightBackdropGroup: THREE.Group | null = null;
  let nightLoaded = false;
  let nightWarmed = false;
  let nightLoadPromise: Promise<void> | null = null;

  const updateScreenLights = () => {
    lighting.setScreenStates(
      Number(nightControls.crtState.value) as CrtState,
      Number(nightControls.tvState.value) as TvState,
    );
  };

  // Screens ship as WebP (<=1/10 the PNG bytes, pixel-equivalent). Blender's exporter still
  // writes PNGs, so fall back to the PNG of the same name instead of failing the night bundle.
  const loadScreenTexture = (loader: THREE.TextureLoader, name: string): Promise<THREE.Texture> =>
    loader
      .loadAsync(`/screens/${name}.webp`)
      .catch((err: unknown) => {
        console.warn(`WebP screen ${name} missing, falling back to PNG:`, err);
        return loader.loadAsync(`/screens/${name}.png`);
      })
      .then((tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = true;
        tex.needsUpdate = true;
        return tex;
      });

  const ensureNightAssets = (): Promise<void> => {
    if (nightLoaded) return Promise.resolve();
    if (nightLoadPromise) return nightLoadPromise;

    const texLoader = new THREE.TextureLoader();
    nightLoadPromise = Promise.all([
      Promise.resolve(nightMeta),
      gltfLoader.loadAsync('/models/night-extras-v1.glb'),
      loadScreenTexture(texLoader, 'crt_eye'),
      loadScreenTexture(texLoader, 'crt_signal_overlay'),
      loadScreenTexture(texLoader, 'tv_multi_eyes'),
      loadScreenTexture(texLoader, 'window_eye'),
      loadScreenTexture(texLoader, 'veg_eye'),
    ]).then(async ([nMeta, extrasGltf, crtEye, crtSignal, tvEyes, winEye, vegEye]) => {
      nightControls.crtEyeTex.value = crtEye;
      nightControls.crtSignalTex.value = crtSignal;
      nightControls.tvEyesTex.value = tvEyes;
      nightControls.winEyeTex.value = winEye;
      nightControls.vegEyeTex.value = vegEye;

      if (!nightEnvTex) {
        nightEnvTex = createNightEnvironment(renderer);
      }

      updateScreenLights();

      // Night extras (2 eye sprites + 7 merged cobwebs)
      const extras = extrasGltf.scene;
      extras.name = 'SD_Night_Extras';
      upgradeNightExtras(extras, nightControls);
      extras.visible = currentMode === 'night' && optHorror.checked;
      nightExtrasGroup = extras;
      scene.add(extras);

      // Low mist around island top (NIGHT_Mist_Low)
      const mist = createNightMist(nMeta.mist.position, nMeta.mist.size);
      mist.visible = currentMode === 'night' && optMist.checked;
      nightMistGroup = mist;
      scene.add(mist);

      // Distant liminal silhouettes in the night abyss
      const backdrop = createNightBackdrop();
      backdrop.visible = currentMode === 'night';
      nightBackdropGroup = backdrop;
      scene.add(backdrop);

      // Night close-up cameras appended to dock with .night-only
      const camSep = document.createElement('span');
      camSep.className = 'cam-sep night-only';
      camSep.setAttribute('aria-hidden', 'true');
      cameraDock.appendChild(camSep);
      for (const cm of nMeta.cameras) {
        const label = NIGHT_CAMERA_LABELS[cm.name];
        if (!label) continue;
        camByName.set(cm.name, cm);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cam-btn night-only';
        btn.dataset.cam = cm.name;
        btn.textContent = label;
        btn.addEventListener('click', () => flyToCamera(cm));
        cameraDock.appendChild(btn);
      }

      nightLoaded = true;

      if (currentMode === 'night') {
        scene.environment = nightEnvTex;
        if (moonKeyLight) moonKeyLight.shadow.needsUpdate = true;
        wakeRenderer(1200);
      }
    });

    return nightLoadPromise.catch((error) => {
      nightLoadPromise = null;
      throw error;
    });
  };

  // Scene half of a mode switch. Everything here is a uniform, a texture binding or a visibility
  // flag, so the GPU keeps the pipelines it already built at load time.
  const applySceneMode = (isNight: boolean) => {
    post.setNightMode(isNight);
    nightControls.nightMix.value = isNight ? 1.0 : 0.0;
    lighting.setMode(isNight ? 'night' : 'day');
    if (nightExtrasGroup) nightExtrasGroup.visible = isNight && optHorror.checked;
    if (nightMistGroup) nightMistGroup.visible = isNight && optMist.checked;
    if (nightBackdropGroup) nightBackdropGroup.visible = isNight;

    if (isNight) {
      if (!nightEnvTex) nightEnvTex = createNightEnvironment(renderer);
      scene.environment = nightEnvTex;
      scene.environmentIntensity = 0.38;
      fog.color.copy(nightFogColor);
      fog.density = 0.0085;
      if (moonKeyLight) moonKeyLight.shadow.needsUpdate = true;
    } else {
      scene.environment = dayEnvTex;
      scene.environmentIntensity = 0.72;
      fog.color.copy(dayFogColor);
      fog.density = 0.0012;
      if (keySunLight) keySunLight.shadow.needsUpdate = true;
    }

    renderer.toneMappingExposure = isNight ? nightExposure : dayExposure;
  };

  const applyMode = async (mode: SceneMode) => {
    if (mode === 'night') await ensureNightAssets();
    currentMode = mode;
    const isNight = mode === 'night';
    document.body.classList.toggle('mode-night', isNight);
    for (const btn of modeButtons) {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    }

    applySceneMode(isNight);

    const exp = isNight ? nightExposure : dayExposure;
    optExposure.value = exp.toFixed(2);
    valExposure.textContent = exp.toFixed(2);

    wakeRenderer(1500);
  };

  // Warm Night through the actual post pipeline without touching the visible canvas. Only the
  // final output target is 64x64; the scene pass keeps its configured rendering resolution.
  const warmNight = () => {
    if (nightWarmed || !nightLoaded || currentMode !== 'day') return;
    const t0 = performance.now();
    applySceneMode(true);
    const target = new THREE.RenderTarget(64, 64, { type: THREE.HalfFloatType });
    try {
      renderer.setRenderTarget(target);
      post.renderFrame();
      nightWarmed = true;
    } finally {
      renderer.setRenderTarget(null);
      target.dispose();
      applySceneMode(false);
    }
    if (perfDebug) console.info(`[perf] night warm-up ${Math.round(performance.now() - t0)}ms`);
    wakeRenderer(400);
  };

  for (const btn of modeButtons) {
    btn.addEventListener('click', () => {
      const m = btn.dataset.mode === 'night' ? 'night' : 'day';
      if (m === currentMode || modeTransition.busy) return;
      const minMs = nightWarmed ? 320 : 900;
      void modeTransition.run(m, async () => {
        controls.enabled = false;
        const t0 = performance.now();
        try {
          await applyMode(m);
          const t1 = performance.now();
          post.renderFrame();
          if (m === 'night') nightWarmed = true;
          if (perfDebug) {
            console.info(`[perf] mode=${m} apply=${Math.round(t1 - t0)}ms render=${Math.round(performance.now() - t1)}ms`);
          }
        } finally {
          controls.enabled = !exploreActive;
        }
      }, minMs);
    });
  }

  // Sync exposure UI if starting directly in ?mode=night
  if (currentMode === 'night') {
    for (const btn of modeButtons) {
      btn.classList.toggle('active', btn.dataset.mode === 'night');
    }
    optExposure.value = nightExposure.toFixed(2);
    valExposure.textContent = nightExposure.toFixed(2);
    await ensureNightAssets();
  }

  const updateShadowMapResolution = (light: THREE.DirectionalLight | null, size: number) => {
    if (!light || light.shadow.mapSize.x === size) return;
    light.shadow.mapSize.set(size, size);
    light.shadow.map?.dispose();
    light.shadow.map = null;
    light.shadow.needsUpdate = true;
  };

  const applyQualityTier = (tier: QualityTier) => {
    qualityTier = tier;
    post.setQuality(tier);
    const { w, h } = getSize();
    if (tier === 'ultra') {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      optAo.checked = true;
      post.setAoEnabled(true);
      updateShadowMapResolution(keySunLight, 1536);
      updateShadowMapResolution(moonKeyLight, 1536);
    } else {
      renderer.setPixelRatio(1);
      if (tier === 'eco') {
        optAo.checked = false;
        post.setAoEnabled(false);
      }
      updateShadowMapResolution(keySunLight, 1024);
      updateShadowMapResolution(moonKeyLight, 1024);
    }
    if (w >= 2 && h >= 2) renderer.setSize(w, h);
    wakeRenderer(1200);
  };

  optQuality.addEventListener('change', () => applyQualityTier(optQuality.value as QualityTier));
  optOrbit.addEventListener('change', () => {
    if (optOrbit.checked && exploreActive) {
      setExploreMode(false);
    }
    orbitAuto = optOrbit.checked;
    if (orbitAuto) {
      transition = null;
      orbitAngle = 0;
      setActiveButton(null);
      const orbitMeta = camByName.get('CAM_orbit');
      if (orbitMeta) {
        activeCamMeta = orbitMeta;
        const { w, h } = getSize();
        camera.fov = computeVerticalFov(orbitMeta, w / h);
        camera.updateProjectionMatrix();
      }
    }
    wakeRenderer(1200);
  });
  optAo.addEventListener('change', () => {
    post.setAoEnabled(optAo.checked);
    wakeRenderer(800);
  });
  optBloom.addEventListener('change', () => {
    post.setBloomEnabled(optBloom.checked);
    wakeRenderer(800);
  });
  const syncGrainUi = () => {
    const enabled = optGrain.checked;
    optGrainAmount.disabled = !enabled;
    optGrainAmount.closest('.slider-row')?.classList.toggle('is-disabled', !enabled);
  };
  syncGrainUi();
  optGrain.addEventListener('change', () => {
    post.setGrainEnabled(optGrain.checked);
    syncGrainUi();
    wakeRenderer(800);
  });
  optClouds.addEventListener('change', () => {
    cloudGroup.visible = optClouds.checked;
    cloudOpacity.value = optClouds.checked ? 1.0 : 0.0;
    skyCloudAmount.value = optClouds.checked ? 0.45 : 0.0;
    rainbowStrength.value = optClouds.checked ? Number(optRainbow.value) : 0.0;
    wakeRenderer(800);
  });
  optExposure.addEventListener('input', () => {
    const v = Number(optExposure.value);
    if (currentMode === 'night') nightExposure = v;
    else dayExposure = v;
    renderer.toneMappingExposure = v;
    valExposure.textContent = v.toFixed(2);
    wakeRenderer(600);
  });
  optRainbow.addEventListener('input', () => {
    const v = Number(optRainbow.value);
    rainbowStrength.value = optClouds.checked ? v : 0.0;
    valRainbow.textContent = v.toFixed(2);
    wakeRenderer(600);
  });
  optCrtState.addEventListener('change', () => {
    nightControls.crtState.value = Number(optCrtState.value);
    updateScreenLights();
    wakeRenderer(800);
  });
  optTvState.addEventListener('change', () => {
    nightControls.tvState.value = Number(optTvState.value);
    updateScreenLights();
    wakeRenderer(800);
  });
  optMist.addEventListener('change', () => {
    if (nightMistGroup) nightMistGroup.visible = currentMode === 'night' && optMist.checked;
    wakeRenderer(600);
  });
  optHorror.addEventListener('change', () => {
    if (nightExtrasGroup) nightExtrasGroup.visible = currentMode === 'night' && optHorror.checked;
    wakeRenderer(600);
  });

  const CRT_STATE_NAMES = ['Apagado', 'Estática', 'Ojo', 'Señal'];
  const TV_STATE_NAMES = ['Negro', 'Estática', 'Múltiples ojos'];

  const interactWithNearestPoi = () => {
    if (!exploreActive || !activePoi) return;
    const poi = activePoi;
    const now = performance.now();
    if (poi.id === 'overlook') {
      const targetMode: SceneMode = currentMode === 'day' ? 'night' : 'day';
      modeButtons.find((b) => b.dataset.mode === targetMode)?.click();
      return;
    }
    if (poi.id === 'crt' && currentMode === 'night') {
      const next = (Number(optCrtState.value) + 1) % 4;
      optCrtState.value = String(next);
      nightControls.crtState.value = next;
      updateScreenLights();
      poiMessageOverride = { poiId: 'crt', text: `Señal CRT: ${CRT_STATE_NAMES[next]}`, until: now + 3500 };
      syncPoiPrompt(now);
      wakeRenderer(1200);
      return;
    }
    if (poi.id === 'tv' && currentMode === 'night') {
      const next = (Number(optTvState.value) + 1) % 3;
      optTvState.value = String(next);
      nightControls.tvState.value = next;
      updateScreenLights();
      poiMessageOverride = { poiId: 'tv', text: `Señal TV: ${TV_STATE_NAMES[next]}`, until: now + 3500 };
      syncPoiPrompt(now);
      wakeRenderer(1200);
      return;
    }
    const idx = poiLineIndex.get(poi.id) ?? 0;
    const line = poi.lines[idx % poi.lines.length];
    poiLineIndex.set(poi.id, idx + 1);
    poiMessageOverride = { poiId: poi.id, text: line, until: now + 4500 };
    syncPoiPrompt(now);
  };

  btnExplore.addEventListener('click', () => {
    setExploreMode(!exploreActive);
  });
  exploreExitBtn.addEventListener('click', () => {
    setExploreMode(false);
  });
  explorePoiBtn.addEventListener('click', () => {
    interactWithNearestPoi();
  });

  const lookBy = (dx: number, dy: number, sens = 0.0022) => {
    exploreYaw -= dx * sens;
    explorePitch = THREE.MathUtils.clamp(explorePitch - dy * sens, -1.32, 1.38);
    if (exploreTransition) exploreTransition = null;
    wakeRenderer(600);
  };

  document.addEventListener('pointerlockchange', () => {
    updateExploreHint();
  });

  document.addEventListener('mousemove', (e) => {
    if (exploreActive && document.pointerLockElement === renderer.domElement) {
      lookBy(e.movementX, e.movementY, 0.0022);
    }
  });

  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (!exploreActive) return;
    if (e.pointerType === 'touch') {
      if (!isTouchDevice) {
        isTouchDevice = true;
        document.body.classList.add('has-touch');
        updateExploreHint();
      }
      dragPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      return;
    }
    dragPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (document.pointerLockElement !== renderer.domElement) {
      try {
        void Promise.resolve((renderer.domElement as HTMLElement).requestPointerLock()).catch(() => {});
      } catch {
        // Drag-to-look fallback remains active
      }
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!exploreActive || document.pointerLockElement === renderer.domElement) return;
    const prev = dragPointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;
    const sens = e.pointerType === 'touch' ? 0.0045 : 0.0032;
    if (Math.abs(dx) > 0 || Math.abs(dy) > 0) {
      lookBy(dx, dy, sens);
    }
  });

  const endDragPointer = (e: PointerEvent) => {
    dragPointers.delete(e.pointerId);
  };
  window.addEventListener('pointerup', endDragPointer);
  window.addEventListener('pointercancel', endDragPointer);

  const updateJoystick = (clientX: number, clientY: number) => {
    const rect = exploreJoystick.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR && dist > 0) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    exploreJoystickKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    joyMove.x = dx / maxR;
    joyMove.y = dy / maxR;
    wakeRenderer(500);
  };

  exploreJoystick.addEventListener('pointerdown', (e) => {
    if (!exploreActive) return;
    e.preventDefault();
    e.stopPropagation();
    joyPointerId = e.pointerId;
    exploreJoystick.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  });
  exploreJoystick.addEventListener('pointermove', (e) => {
    if (joyPointerId !== e.pointerId) return;
    e.preventDefault();
    updateJoystick(e.clientX, e.clientY);
  });
  const resetJoystick = (e: PointerEvent) => {
    if (joyPointerId !== e.pointerId) return;
    joyPointerId = null;
    joyMove.x = 0;
    joyMove.y = 0;
    exploreJoystickKnob.style.transform = 'translate(0px, 0px)';
  };
  exploreJoystick.addEventListener('pointerup', resetJoystick);
  exploreJoystick.addEventListener('pointercancel', resetJoystick);

  window.addEventListener('keydown', (e) => {
    const tag = (document.activeElement as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const code = e.code;
    if (code === 'KeyF' && !e.repeat) {
      e.preventDefault();
      setExploreMode(!exploreActive);
      return;
    }
    if (!exploreActive) return;
    if (code === 'Escape' && document.pointerLockElement !== renderer.domElement) {
      setExploreMode(false);
      return;
    }
    if (code === 'KeyE' && !e.repeat) {
      e.preventDefault();
      interactWithNearestPoi();
      return;
    }
    if (code === 'Space') {
      e.preventDefault();
      if (jumpOffset <= 0.002 && jumpVel <= 0) {
        jumpVel = 4.1;
        wakeRenderer(900);
      }
      return;
    }
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD'
    ) {
      e.preventDefault();
    }
    heldKeys.add(code);
    heldKeys.add(e.key.toLowerCase());
    wakeRenderer(500);
  });

  window.addEventListener('keyup', (e) => {
    heldKeys.delete(e.code);
    heldKeys.delete(e.key.toLowerCase());
  });
  window.addEventListener('blur', () => heldKeys.clear());

  const handleResize = () => {
    const { w, h } = getSize();
    if (w < 2 || h < 2) return;
    camera.aspect = w / h;
    camera.fov = exploreActive ? computeExploreFov(w / h) : computeVerticalFov(activeCamMeta, w / h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    wakeRenderer(800);
  };
  window.addEventListener('resize', handleResize);
  const ro = new ResizeObserver(handleResize);
  ro.observe(appEl);

  setProgress(95, 'Preparando primer fotograma…');
  const startupProfile = perfDebug ? profileStartup(renderer) : null;
  const tPreRender = performance.now();
  // RenderPipeline uses an MRT target. compileAsync(scene, camera) compiles a different,
  // unused canvas variant first (25 extra pipelines), then the real pass compiles all over again.
  startupProfile?.next('post-first-frame');
  try {
    if (initW >= 2 && initH >= 2) {
      post.renderFrame();
      if (currentMode === 'night') nightWarmed = true;
    }
  } finally {
    startupProfile?.finish();
  }
  const tDone = performance.now();
  if (perfDebug) {
    performance.mark('silicon-ready', { detail: {
      appMs: tDone - tStart,
      navigationMs: tDone,
      backend: isWebGPU ? 'webgpu' : 'webgl2',
    } });
  }
  console.info(
    `[PERF] init=${Math.round(tInit - tStart)}ms env=${Math.round(tEnv - tInit)}ms glb=${Math.round(tLoad - tEnv)}ms mat=${Math.round(tMat - tLoad)}ms firstFrame=${Math.round(tDone - tPreRender)}ms total=${Math.round(tDone - tStart)}ms draws=${renderer.info.render.drawCalls} tris=${renderer.info.render.triangles}`,
  );
  loadingEl.hidden = true;

  // Preload the night bundle after Day's first frame, then warm its GPU state off-screen so the
  // Day↔Night switch is instant when the user finally taps it.
  if (currentMode === 'day') {
    setTimeout(() => {
      void ensureNightAssets()
        .then(warmNight)
        .catch((err) => console.warn('Night preload failed:', err));
    }, 150);
  }

  const timer = new THREE.Timer();

  let fpsFrames = 0;
  let fpsAccum = 0;
  let lastIdleRender = 0;

  statsLine.textContent = `${sceneStats.meshes} mallas · ${sceneStats.instances.toLocaleString()} inst. GN · listo`;

  renderer.setAnimationLoop(() => {
    const { w, h } = getSize();
    if (w < 2 || h < 2) return;

    timer.update();
    const dt = Math.min(timer.getDelta(), 0.1);
    const now = performance.now();

    if (exploreActive) {
      const fwdIn =
        (heldKeys.has('KeyW') || heldKeys.has('ArrowUp') || heldKeys.has('w') ? 1 : 0) -
        (heldKeys.has('KeyS') || heldKeys.has('ArrowDown') || heldKeys.has('s') ? 1 : 0) -
        joyMove.y;
      const sideIn =
        (heldKeys.has('KeyD') || heldKeys.has('ArrowRight') || heldKeys.has('d') ? 1 : 0) -
        (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft') || heldKeys.has('a') ? 1 : 0) +
        joyMove.x;
      const hasInput = Math.abs(fwdIn) > 0.05 || Math.abs(sideIn) > 0.05;

      if (exploreTransition) {
        if (hasInput) {
          exploreTransition = null;
        } else {
          exploreTransition.t = Math.min(1, exploreTransition.t + dt / exploreTransition.duration);
          const u = 1 - Math.pow(1 - exploreTransition.t, 3);
          camera.position.lerpVectors(exploreTransition.fromPos, exploreTransition.toPos, u);
          camera.quaternion.slerpQuaternions(exploreTransition.fromQuat, exploreTransition.toQuat, u);
          camera.fov = THREE.MathUtils.lerp(exploreTransition.fromFov, exploreTransition.toFov, u);
          camera.updateProjectionMatrix();
          if (exploreTransition.t >= 1) exploreTransition = null;
          wakeRenderer(500);
        }
      }

      if (!exploreTransition) {
        const targetFov = computeExploreFov(w / h);
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov = targetFov;
          camera.updateProjectionMatrix();
        }
        if (hasInput) {
          const mag = Math.hypot(fwdIn, sideIn);
          const nf = mag > 1 ? fwdIn / mag : fwdIn;
          const ns = mag > 1 ? sideIn / mag : sideIn;
          const sprinting = heldKeys.has('ShiftLeft') || heldKeys.has('ShiftRight') || heldKeys.has('shift');
          const speed = sprinting ? 4.8 : 2.9;
          const sy = Math.sin(exploreYaw);
          const cy = Math.cos(exploreYaw);
          const dx = (-sy * nf + cy * ns) * speed * dt;
          const dz = (-cy * nf - sy * ns) * speed * dt;
          const step = islandCollider.stepMove(playerX, playerZ, playerGroundY, playerX + dx, playerZ + dz);
          playerX = step.x;
          playerZ = step.z;
          playerGroundY = step.groundY;
          if (!prefersReducedMotion && jumpOffset <= 0.002 && step.moved) {
            bobPhase += dt * (sprinting ? 11.2 : 8.0);
          }
          wakeRenderer(450);
        }

        if (jumpOffset > 0 || jumpVel > 0) {
          jumpVel -= 13.5 * dt;
          jumpOffset += jumpVel * dt;
          if (jumpOffset <= 0) {
            jumpOffset = 0;
            jumpVel = 0;
          }
          wakeRenderer(450);
        }

        const gLerp = Math.min(1, dt * 16);
        smoothGroundY += (playerGroundY - smoothGroundY) * gLerp;
        if (Math.abs(playerGroundY - smoothGroundY) > 0.004) wakeRenderer(350);

        const bobY = !prefersReducedMotion && hasInput && jumpOffset <= 0.002 ? Math.sin(bobPhase) * 0.024 : 0;
        camera.position.set(playerX, smoothGroundY + EYE_HEIGHT + jumpOffset + bobY, playerZ);
        camera.quaternion.setFromEuler(exploreEuler.set(explorePitch, exploreYaw, 0));
      }

      syncPoiPrompt(now);
    } else if (transition) {
      transition.t = Math.min(1, transition.t + dt / transition.duration);
      const u = 1 - Math.pow(1 - transition.t, 3);
      camera.position.lerpVectors(transition.fromPos, transition.toPos, u);
      controls.target.lerpVectors(transition.fromTarget, transition.toTarget, u);
      camera.fov = THREE.MathUtils.lerp(transition.fromFov, transition.toFov, u);
      camera.updateProjectionMatrix();
      if (transition.t >= 1) transition = null;
      wakeRenderer(500);
    } else if (orbitAuto) {
      orbitAngle += dt * ((Math.PI * 2) / 14.0);
      const theta = orbitStartAngle - orbitAngle;
      camera.position.set(
        orbitCenter.x + Math.sin(theta) * orbitRadius,
        orbitElevation,
        orbitCenter.z + Math.cos(theta) * orbitRadius,
      );
      controls.target.copy(orbitTarget);
      wakeRenderer(500);
    }

    const isActive = now < activeUntil;
    if (qualityTier === 'eco' && !isActive) {
      return;
    }
    if (qualityTier === 'balanced' && !isActive) {
      if (now - lastIdleRender < 66) return;
      lastIdleRender = now;
    }

    if (!exploreActive) {
      controls.update();
    }
    post.renderFrame();

    fpsFrames++;
    fpsAccum += dt;
    if (fpsAccum >= 0.75) {
      const fps = Math.round(fpsFrames / fpsAccum);
      const calls = renderer.info.render.drawCalls;
      const modeTag = !isActive && qualityTier === 'balanced' ? ' · Reposo' : '';
      statsLine.textContent = `${calls} draws · ${sceneStats.instances.toLocaleString()} inst. · ${fps} FPS${modeTag}`;
      fpsFrames = 0;
      fpsAccum = 0;
    }
  });

  const cleanup = () => {
    ro.disconnect();
    modeTransition.dispose();
    post.dispose();
    renderer.setAnimationLoop(null);
    scene.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of mats) {
        for (const v of Object.values(m)) {
          if ((v as THREE.Texture | null)?.isTexture) (v as THREE.Texture).dispose();
        }
        m.dispose();
      }
    });
    dayEnvTex.dispose();
    nightEnvTex?.dispose();
    renderer.dispose();
  };
  window.addEventListener('pagehide', cleanup);
  (import.meta as unknown as { hot?: { dispose: (fn: () => void) => void } }).hot?.dispose(cleanup);
    if (perfDebug) {
      (window as unknown as { __sd?: unknown }).__sd = {
        renderer,
        scene,
        camera,
        post,
        applyQualityTier,
        islandCollider,
        setExploreMode,
        getExploreState: () => ({
          active: exploreActive,
          x: playerX,
          y: smoothGroundY,
          z: playerZ,
          yaw: exploreYaw,
          pitch: explorePitch,
          poi: activePoi?.id ?? null,
        }),
      };
    }

}

init().catch((err) => {
  const status = document.getElementById('loader-status');
  if (status) status.textContent = `Error: ${err instanceof Error ? err.message : String(err)}`;
  console.error(err);
});

