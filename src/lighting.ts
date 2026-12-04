import * as THREE from 'three/webgpu';
import type { CrtState, LightMeta, SceneMode, TvState } from './types.ts';

/**
 * Per-mode settings for the fixed seven-light rig. Day keeps the values it shipped with. Night is
 * rebalanced for separation rather than brightness: the hemisphere bounce from below was a bright
 * blue (0x3b5896) that lifted every shadow to the same navy and flattened the island, so it is now
 * darker and less saturated; the moon rim comes up to cut silhouettes from the sky; and the two
 * amber windows burn a little hotter so the warm practicals pool against the cool moonlight.
 */
export const DAY_RIG = {
  key: 2.85, fill: 0.35, keyDistance: 65, fillDistance: 65,
  bounceSky: 0x7fa4d8, bounceGround: 0x5c7da8, bounce: 0.48,
  window: 42, screenDistance: 7.5,
} as const;
export const NIGHT_RIG = {
  key: 1.05, fill: 0.62, keyDistance: 65, fillDistance: 60,
  bounceSky: 0x1a2a48, bounceGround: 0x1b2230, bounce: 0.36,
  window: 56, screenDistance: 8.5,
  /**
   * Window colour at night, sRGB (Phase E/F). The file's (1, 0.61, 0.29) is linear (1, 0.33, 0.07): on the brown
   * path and door wood, under the blue moon, it summed to maroon. A yellower amber keeps the warm/cool contrast.
   */
  windowColor: [1.0, 0.76, 0.5] as [number, number, number],
} as const;

/** A fixed light list: Day and Night change uniforms on the same objects, never add another rig. */
export function createSceneLighting(day: LightMeta[], night: LightMeta[]) {
  const group = new THREE.Group();
  group.name = 'SD_Shared_Lighting';
  const find = (list: LightMeta[], name: string) => {
    const meta = list.find((light) => light.name === name);
    if (!meta) throw new Error(`Missing light metadata: ${name}`);
    return meta;
  };
  const colorOf = (meta: LightMeta) => new THREE.Color().setRGB(...meta.color, THREE.SRGBColorSpace);
  const key = new THREE.DirectionalLight();
  const fill = new THREE.DirectionalLight();
  const bounce = new THREE.HemisphereLight();
  const crt = new THREE.PointLight();
  const tv = new THREE.PointLight();
  key.name = 'SD_Key';
  fill.name = 'SD_Fill';
  bounce.name = 'SD_Underside_Bounce';
  crt.name = 'LGT_Screen_CRT';
  tv.name = 'LGT_Screen_TV';
  for (const light of [key, fill]) {
    light.target.position.set(0, 3, -2);
    light.target.updateMatrixWorld();
    group.add(light, light.target);
  }
  group.add(bounce, crt, tv);

  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 20, far: 115 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 2;
  key.shadow.autoUpdate = false;

  // The two amber windows keep their position and falloff in both modes; intensity and colour follow the mode.
  const windows: Array<{ light: THREE.PointLight; day: THREE.Color }> = [];
  const nightWindow = new THREE.Color().setRGB(...NIGHT_RIG.windowColor, THREE.SRGBColorSpace);
  for (const meta of day.filter((light) => light.type === 'POINT')) {
    const light = new THREE.PointLight(colorOf(meta), DAY_RIG.window, 16, 1.8);
    light.name = meta.name;
    light.position.set(...meta.position);
    group.add(light);
    windows.push({ light, day: light.color.clone() });
  }

  const states = {
    day: {
      key: find(day, 'LGT_Sun'), fill: find(day, 'LGT_SkyFill'),
      crt: find(day, 'LGT_Screen_CRT'), tv: find(day, 'LGT_Screen_TV'),
    },
    night: {
      key: find(night, 'LGT_N_Moon_Key'), fill: find(night, 'LGT_N_Moon_Rim'),
      crt: find(night, 'LGT_Screen_CRT'), tv: find(night, 'LGT_Screen_TV'),
    },
  };
  let mode: SceneMode = 'day';
  let crtState: CrtState = 2;
  let tvState: TvState = 2;
  const updateScreens = () => {
    crt.intensity = mode === 'day' ? 6.2 : [0, 9, 5, 3.8][crtState];
    tv.intensity = mode === 'day' ? 6.2 : [0, 10, 4.5][tvState];
  };
  const setDirectional = (light: THREE.DirectionalLight, meta: LightMeta, intensity: number, distance: number) => {
    light.color.copy(colorOf(meta));
    light.intensity = intensity;
    light.position.set(...meta.direction).normalize().multiplyScalar(-distance);
  };
  const setScreen = (light: THREE.PointLight, meta: LightMeta, distance: number) => {
    light.color.copy(colorOf(meta));
    light.position.set(...meta.position).addScaledVector(new THREE.Vector3(...meta.direction), 0.45);
    light.distance = distance;
    light.decay = 1.8;
  };
  const setMode = (next: SceneMode) => {
    mode = next;
    const state = states[mode];
    const rig = mode === 'night' ? NIGHT_RIG : DAY_RIG;
    setDirectional(key, state.key, rig.key, rig.keyDistance);
    setDirectional(fill, state.fill, rig.fill, rig.fillDistance);
    bounce.color.set(rig.bounceSky);
    bounce.groundColor.set(rig.bounceGround);
    bounce.intensity = rig.bounce;
    for (const w of windows) { w.light.intensity = rig.window; w.light.color.copy(mode === 'night' ? nightWindow : w.day); }
    setScreen(crt, state.crt, rig.screenDistance);
    setScreen(tv, state.tv, rig.screenDistance);
    updateScreens();
    key.shadow.needsUpdate = true;
  };
  setMode('day');
  return {
    group,
    key,
    setMode,
    setScreenStates(nextCrt: CrtState, nextTv: TvState) {
      crtState = nextCrt;
      tvState = nextTv;
      updateScreens();
    },
  };
}
