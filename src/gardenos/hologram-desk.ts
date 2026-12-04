import * as THREE from 'three/webgpu';
import { abs, float, fract, max, pow, sin, smoothstep, step, texture, uniform, uv, vec3 } from 'three/tsl';
import type { TSLNode } from '../shaders/noise.ts';
import { BRAND_COLOR } from './brand-tokens.ts';
import { HOLO_ARRANGEMENT, holoLayout, type HoloLayout } from './holo-layout.ts';

export interface DeskHologramTextures {
  crt: THREE.CanvasTexture;
  /** The Trace Loupe: the one projection over the monitor (readout + investigation dial). */
  loupe: THREE.CanvasTexture;
  /** The map plate beside the monitor (repository map metrics). */
  map: THREE.CanvasTexture;
}

export interface DeskHologramOptions {
  crtYaw?: number;
  tvYaw?: number;
  screenWidth?: number;
  screenHeight?: number;
  tvWidth?: number;
  tvHeight?: number;
  deskTopY?: number;
  /** Projection arrangement; defaults to the shipped HOLO_ARRANGEMENT for this monitor size. */
  layout?: HoloLayout;
}

export interface DeskHologram {
  group: THREE.Group;
  readonly deployed: boolean;
  readonly diverted: boolean;
  setDeployed(on: boolean): void;
  /** beamActive controls whether the amber arc to the TV stays visible (turns off once TV is activated). */
  setDiverted(on: boolean, beamActive?: boolean): void;
  update(dt: number, timeMs: number): void;
  dispose(): void;
}

/**
 * The amber diversion arc from the loupe to the TV: "the signal went over there". Thin, close to the desk line,
 * HDR peak near 1.6 so the night bloom never turns it into a band across the tower door.
 */
export const DIVERSION_BEAM = {
  radius: 0.016,
  archForward: 1.6,
  archLift: 0.8,
  base: 0.08,
  comet: 0.9,
  lead: 1.1,
  gain: 0.65,
} as const;

/** Strength of the Sky scan rows on the haze (behind the light, never over it). */
export const HOLO_PLATE_SCAN = 0.03;

/**
 * The haze behind the light has no edge: it falls off to nothing inside the last ~9% of each side,
 * so the projection reads as smoked glass in the air, never as a card with a border.
 */
export const LOUPE_FALLOFF = { x: 0.41, y: 0.39 } as const;

/** Seconds of the one-time scan-in that answers the discovery (a single Sky line passing up the glass). */
export const LOUPE_SCAN_S = 0.9;

const smooth = (k: number): number => { const c = Math.min(1, Math.max(0, k)); return c * c * (3 - 2 * c); };

export function createDeskHologram(
  crtPos: THREE.Vector3,
  tvPos: THREE.Vector3,
  textures: DeskHologramTextures,
  reduceMotion: boolean,
  options: DeskHologramOptions = {},
): DeskHologram {
  const crtYaw = options.crtYaw ?? 0.3316;
  const tvYaw = options.tvYaw ?? -0.1571;
  const screenW = options.screenWidth ?? 1.36;
  const screenH = options.screenHeight ?? 1.03;
  const tvW = options.tvWidth ?? 1.27;
  const tvH = options.tvHeight ?? 1.1;

  const root = new THREE.Group();
  root.name = 'GARDEN_DeskHologram';
  root.visible = false;

  const timeU: TSLNode = uniform(0);
  const pulseU: TSLNode = uniform(1);
  const reachU: TSLNode = uniform(0);
  const beamU: TSLNode = uniform(0);
  const scanU: TSLNode = uniform(1);

  // Brand roles: Sky keeps normal information cool, Lamp marks only the local signal change.
  const cyanC = new THREE.Color(BRAND_COLOR.sky);
  const amberC = new THREE.Color(BRAND_COLOR.lamp);
  const cyan: TSLNode = vec3(cyanC.r, cyanC.g, cyanC.b);
  const amber: TSLNode = vec3(amberC.r, amberC.g, amberC.b).mul(1.2);
  const amberPulse: TSLNode = amber.mul(pulseU);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const additive = (): THREE.MeshBasicNodeMaterial => {
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    materials.push(mat);
    return mat;
  };

  // ---- The Trace Loupe: one projection over the monitor ----
  const layout = options.layout ?? holoLayout(HOLO_ARRANGEMENT, screenW, screenH);
  const L = layout.loupe;
  const desk = new THREE.Group();
  desk.position.copy(crtPos);
  desk.rotation.y = crtYaw;
  root.add(desk);

  const loupeOpen: TSLNode = uniform(0);
  const anchor = new THREE.Group();
  anchor.rotation.order = 'YXZ';
  anchor.position.set(L.x, L.bottom, L.z);
  anchor.rotation.set(L.lean, L.yaw, 0);
  const pivot = new THREE.Group();
  anchor.add(pivot);
  desk.add(anchor);

  const geo = new THREE.PlaneGeometry(L.w, L.h);
  geo.translate(0, L.h / 2, 0);
  geometries.push(geo);
  const u: TSLNode = uv();
  const ax: TSLNode = abs(u.x.sub(0.5));
  const ay: TSLNode = abs(u.y.sub(0.5));
  const edge: TSLNode = smoothstep(0.5, LOUPE_FALLOFF.x, ax).mul(smoothstep(0.5, LOUPE_FALLOFF.y, ay));
  const rows: TSLNode = sin(u.y.mul(150 * Math.PI * 2)).mul(0.5).add(0.5);

  // The light: the painted readout, stable (never modulated by scanlines or flicker), plus the one-time scan-in.
  const image: TSLNode = texture(textures.loupe, u).rgb.mul(L.gain);
  const scanBand: TSLNode = float(1).sub(smoothstep(0.0, 0.035, abs(u.y.sub(scanU)))).mul(step(scanU, float(0.999)));
  const light = additive();
  light.colorNode = image.add(cyan.mul(scanBand.mul(edge).mul(0.55))).mul(loupeOpen);
  const pane = new THREE.Mesh(geo, light);
  pane.renderOrder = 11; pane.frustumCulled = false;
  pivot.add(pane);

  // ---- The map plate: the same smoked glass, standing at the monitor's left, turned towards the visitor. ----
  // It opens with the loupe (the discovery) and has no scan of its own: one answer per discovery.
  const MP = layout.map;
  const mapAnchor = new THREE.Group();
  mapAnchor.rotation.order = 'YXZ';
  mapAnchor.position.set(MP.x, MP.bottom, MP.z);
  mapAnchor.rotation.set(MP.lean, MP.yaw, 0);
  const mapPivot = new THREE.Group();
  mapAnchor.add(mapPivot);
  desk.add(mapAnchor);
  const mapGeo = new THREE.PlaneGeometry(MP.w, MP.h);
  mapGeo.translate(0, MP.h / 2, 0);
  geometries.push(mapGeo);
  const mu: TSLNode = uv();
  const mEdge: TSLNode = smoothstep(0.5, LOUPE_FALLOFF.x + 0.03, abs(mu.x.sub(0.5))).mul(smoothstep(0.5, LOUPE_FALLOFF.y + 0.05, abs(mu.y.sub(0.5))));
  const mapLight = additive();
  mapLight.colorNode = texture(textures.map, mu).rgb.mul(MP.gain).mul(loupeOpen);
  const mapPane = new THREE.Mesh(mapGeo, mapLight);
  mapPane.renderOrder = 11; mapPane.frustumCulled = false;
  mapPivot.add(mapPane);
  const mapHaze = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  mapHaze.colorNode = vec3(0.004, 0.008, 0.011);
  mapHaze.opacityNode = loupeOpen.mul(MP.backing).mul(mEdge);
  materials.push(mapHaze);
  const mapPlate = new THREE.Mesh(mapGeo, mapHaze);
  mapPlate.position.z = -0.005; mapPlate.renderOrder = 10; mapPlate.frustumCulled = false;
  mapPivot.add(mapPlate);

  // The smoked glass: near-black, edgeless, faint Sky rows. Normal blending so the readout holds over a bright sky.
  const haze = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  haze.colorNode = vec3(0.004, 0.008, 0.011).add(cyan.mul(smoothstep(0.6, 1.0, rows).mul(HOLO_PLATE_SCAN)));
  haze.opacityNode = loupeOpen.mul(L.backing).mul(edge);
  materials.push(haze);
  const plate = new THREE.Mesh(geo, haze);
  plate.position.z = -0.005; plate.renderOrder = 10; plate.frustumCulled = false;
  pivot.add(plate);

  // The throw: a soft sheet of light from the monitor's top edge up into the projection (the machine is projecting it).
  const throwGeo = new THREE.BufferGeometry();
  const gap = Math.max(0.06, L.bottom - screenH / 2);
  throwGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    -screenW * 0.34, screenH / 2 - 0.02, 0.02, screenW * 0.34, screenH / 2 - 0.02, 0.02,
    L.w * 0.36, L.bottom + 0.06, L.z, -L.w * 0.36, L.bottom + 0.06, L.z,
  ], 3));
  throwGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  throwGeo.setIndex([0, 1, 2, 0, 2, 3]);
  geometries.push(throwGeo);
  const fu: TSLNode = uv();
  const throwFade: TSLNode = smoothstep(0.0, 0.25, fu.x).mul(smoothstep(1.0, 0.75, fu.x)).mul(pow(fu.y, 0.6).mul(0.12).add(0.02));
  const throwMat = additive();
  throwMat.colorNode = cyan.mul(throwFade).mul(loupeOpen).mul(gap > 0.3 ? 0.6 : 1);
  const throwMesh = new THREE.Mesh(throwGeo, throwMat);
  throwMesh.renderOrder = 9; throwMesh.frustumCulled = false;
  desk.add(throwMesh);

  // ---- The TV rule: tight to the TV glass; it marks the diversion's arrival. ----
  const tvFwd = new THREE.Vector3(Math.sin(tvYaw), 0, Math.cos(tvYaw));
  const tvRight = new THREE.Vector3(Math.cos(tvYaw), 0, -Math.sin(tvYaw));
  const tvOpen: TSLNode = uniform(0);
  const tvGeo = new THREE.PlaneGeometry(tvW * 0.96, tvH * 0.96);
  geometries.push(tvGeo);
  const tu: TSLNode = uv();
  const tax: TSLNode = abs(tu.x.sub(0.5)); const tay: TSLNode = abs(tu.y.sub(0.5));
  const tvBorder: TSLNode = max(step(float(0.492), tax), step(float(0.491), tay));
  const tvMat = additive();
  tvMat.colorNode = amberPulse.mul(tvBorder.mul(0.7)).mul(float(0.97).add(sin(timeU.mul(29)).mul(0.02))).mul(tvOpen);
  const tvFrame = new THREE.Mesh(tvGeo, tvMat);
  tvFrame.renderOrder = 11; tvFrame.frustumCulled = false;
  tvFrame.position.copy(tvPos).addScaledVector(tvFwd, 0.06);
  tvFrame.rotation.y = tvYaw;
  root.add(tvFrame);

  // ---- Diversion arc: leaves the loupe's right end (towards the TV), lands on the TV's upper-right edge. ----
  root.updateMatrixWorld(true);
  const beamStart = anchor.localToWorld(new THREE.Vector3(L.w * 0.47, L.h * 0.5, 0.02));
  const beamEnd = tvPos.clone().addScaledVector(tvFwd, 0.05).addScaledVector(tvRight, tvW * 0.44);
  beamEnd.y = tvPos.y + tvH * 0.46;
  const points = [beamStart];
  for (const t of [0.2, 0.4, 0.6, 0.8]) {
    const p = beamStart.clone().lerp(beamEnd, t);
    const arch = Math.sin(Math.PI * t);
    p.z += DIVERSION_BEAM.archForward * arch;
    p.y += DIVERSION_BEAM.archLift * arch;
    points.push(p);
  }
  points.push(beamEnd);
  const beamGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'centripetal'), 120, DIVERSION_BEAM.radius, 6, false);
  geometries.push(beamGeo);
  const bu: TSLNode = uv().x;
  const comet: TSLNode = pow(fract(bu.mul(3.0).sub(timeU.mul(0.8))), 7.0);
  const drawn: TSLNode = float(1).sub(step(reachU, bu));
  const lead: TSLNode = smoothstep(reachU.sub(0.07), reachU, bu);
  const tips: TSLNode = smoothstep(0.0, 0.03, bu).mul(float(1).sub(smoothstep(0.985, 1.0, bu)));
  const beamMat = additive();
  beamMat.colorNode = amber
    .mul(float(DIVERSION_BEAM.base).add(comet.mul(DIVERSION_BEAM.comet)).add(lead.mul(DIVERSION_BEAM.lead)))
    .mul(DIVERSION_BEAM.gain).mul(drawn).mul(tips).mul(beamU);
  const pulseBeam = new THREE.Mesh(beamGeo, beamMat);
  pulseBeam.name = 'GARDEN_PulseBeam';
  pulseBeam.renderOrder = 12;
  pulseBeam.frustumCulled = false;
  root.add(pulseBeam);

  let deployed = false;
  let diverted = false;
  let beamAllowed = true;
  let deployK = 0;
  let divertK = 0;
  let beamK = 0;
  let reach = 0;
  let scan = 1;

  return {
    group: root,
    get deployed() { return deployed; },
    get diverted() { return diverted; },
    setDeployed(on) {
      if (on && !deployed && deployK === 0) scan = reduceMotion ? 1 : 0; // the discovery answers once, as it opens
      deployed = on;
    },
    setDiverted(on, beamActive = true) { diverted = on; beamAllowed = on && beamActive; },
    update(dt, timeMs) {
      const stepDt = Math.min(Math.max(dt, 0), 0.1);
      const approach = (cur: number, target: number, rate: number): number => {
        if (reduceMotion) return target;
        const next = cur + (target - cur) * Math.min(1, stepDt * rate);
        return Math.abs(next - target) < 0.002 ? target : next;
      };
      deployK = approach(deployK, deployed ? 1 : 0, 3.4);
      divertK = approach(divertK, diverted ? 1 : 0, 3.0);
      beamK = approach(beamK, beamAllowed ? 1 : 0, 3.6);
      if (diverted) reach = reduceMotion ? 1 : Math.min(1, reach + stepDt / 1.6);
      else if (divertK === 0) reach = 0;

      root.visible = deployK > 0 || divertK > 0;
      if (!root.visible) return;

      const t = (timeMs / 1000) % 3600;
      if (!reduceMotion) timeU.value = t;
      pulseU.value = reduceMotion ? 1 : 0.85 + 0.25 * Math.sin(t * 4.8) * divertK;
      reachU.value = reach;
      beamU.value = beamK;
      pulseBeam.visible = beamK > 0.004;

      const e = smooth(deployK);
      loupeOpen.value = e;
      pivot.scale.y = Math.max(e, 0.0001);
      anchor.visible = e > 0.001;
      mapPivot.scale.y = Math.max(e, 0.0001);
      mapAnchor.visible = e > 0.001;
      throwMesh.visible = e > 0.001;
      anchor.position.y = L.bottom + (reduceMotion ? 0 : Math.sin(t * 0.9) * 0.006 * e);
      if (scan < 1 && e > 0.6) scan = Math.min(1, scan + stepDt / LOUPE_SCAN_S);
      scanU.value = scan;

      const tvK = smooth(((reach - 0.82) / 0.18) * beamK);
      tvOpen.value = tvK;
      tvFrame.visible = tvK > 0.001;
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
