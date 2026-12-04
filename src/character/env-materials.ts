import * as THREE from 'three/webgpu';
import {
  bumpMap,
  clamp,
  float,
  mix,
  positionLocal,
  positionWorld,
  smoothstep,
} from 'three/tsl';
import { bNoise, linColor } from '../shaders/noise.ts';

export interface EnvironmentMaterialSet {
  carpet: THREE.MeshStandardNodeMaterial;
  wall: THREE.MeshStandardNodeMaterial;
  baseboard: THREE.MeshStandardNodeMaterial;
  ceilingTile: THREE.MeshStandardNodeMaterial;
  ceilingGrid: THREE.MeshStandardNodeMaterial;
  fluorescentTube: THREE.MeshStandardNodeMaterial;
  cabinetMetal: THREE.MeshStandardNodeMaterial;
  cabinetHandle: THREE.MeshStandardNodeMaterial;
  cabinetLabelAtlas: THREE.MeshStandardNodeMaterial;
  woodFrame: THREE.MeshStandardNodeMaterial;
  paintingArt: THREE.MeshStandardNodeMaterial;
  corkSurface: THREE.MeshStandardNodeMaterial;
  memoPaper: THREE.MeshStandardNodeMaterial;
  postItYellow: THREE.MeshStandardNodeMaterial;
  postItPale: THREE.MeshStandardNodeMaterial;
  pushPinRed: THREE.MeshStandardNodeMaterial;
  planterPot: THREE.MeshStandardNodeMaterial;
  pottingSoil: THREE.MeshStandardNodeMaterial;
  plantLeaf: THREE.MeshStandardNodeMaterial;
  cardboardBox: THREE.MeshStandardNodeMaterial;
  intercomPlate: THREE.MeshStandardNodeMaterial;
  intercomLed: THREE.MeshStandardNodeMaterial;
  ventMetal: THREE.MeshStandardNodeMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  dispose: () => void;
}

function createLandscapePaintingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  // Cream mat board border
  ctx.fillStyle = '#cfc5ab';
  ctx.fillRect(0, 0, 512, 384);
  ctx.strokeStyle = '#9c9074';
  ctx.lineWidth = 4;
  ctx.strokeRect(42, 34, 428, 316);

  // Inner faded 1990s corporate watercolor/oil landscape
  ctx.save();
  ctx.beginPath();
  ctx.rect(44, 36, 424, 312);
  ctx.clip();

  const skyGrad = ctx.createLinearGradient(0, 36, 0, 220);
  skyGrad.addColorStop(0, '#8d968a');
  skyGrad.addColorStop(0.55, '#b6b19a');
  skyGrad.addColorStop(1, '#cdc2a3');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(44, 36, 424, 200);

  // Distant hazy hills
  ctx.fillStyle = '#7c8170';
  ctx.beginPath();
  ctx.moveTo(44, 215);
  ctx.quadraticCurveTo(150, 155, 255, 195);
  ctx.quadraticCurveTo(360, 148, 468, 205);
  ctx.lineTo(468, 260);
  ctx.lineTo(44, 260);
  ctx.closePath();
  ctx.fill();

  // Midground treeline ridge
  ctx.fillStyle = '#535847';
  ctx.beginPath();
  ctx.moveTo(44, 238);
  ctx.quadraticCurveTo(185, 212, 310, 232);
  ctx.quadraticCurveTo(405, 215, 468, 240);
  ctx.lineTo(468, 348);
  ctx.lineTo(44, 348);
  ctx.closePath();
  ctx.fill();

  // Pale mist lake reflection
  const waterGrad = ctx.createLinearGradient(0, 240, 0, 348);
  waterGrad.addColorStop(0, '#9fa18f');
  waterGrad.addColorStop(1, '#6f7261');
  ctx.fillStyle = waterGrad;
  ctx.fillRect(44, 246, 424, 102);

  // Lone dark pine silhouette on left bank
  ctx.fillStyle = '#33362b';
  for (let i = 0; i < 6; i++) {
    const w = 10 + i * 5;
    const y = 148 + i * 16;
    ctx.beginPath();
    ctx.moveTo(118, y);
    ctx.lineTo(118 - w, y + 22);
    ctx.lineTo(118 + w, y + 22);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(115, 235, 6, 30);

  // Subtle sun-faded yellowing & foxing spots
  ctx.fillStyle = 'rgba(130, 110, 74, 0.14)';
  ctx.fillRect(44, 36, 424, 312);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCabinetLabelsTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const labels = ['SWITCHBOARD 94-97', 'PERSONNEL // OPS', 'EXT. LOGS (A-M)', 'ARCHIVE // DO NOT MOVE'];
  for (let i = 0; i < 4; i++) {
    const y = i * 64;
    ctx.fillStyle = '#d4cab0';
    ctx.fillRect(6, y + 8, 244, 48);
    ctx.strokeStyle = '#736a57';
    ctx.lineWidth = 3;
    ctx.strokeRect(6, y + 8, 244, 48);
    ctx.fillStyle = '#2b251d';
    ctx.font = 'bold 17px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[i], 128, y + 32);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createMemoTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d8cfb8';
  ctx.fillRect(0, 0, 256, 320);

  ctx.fillStyle = '#332b22';
  ctx.font = 'bold 16px "Courier New", monospace';
  ctx.fillText('MEMO // 09-17-97', 18, 34);

  ctx.fillStyle = 'rgba(51, 43, 34, 0.72)';
  ctx.fillRect(18, 46, 220, 2);

  // Faint typed text lines & schematic diagram
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(18, 66 + i * 18, 150 + ((i * 37) % 60), 4);
  }
  ctx.strokeStyle = '#4a3f33';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 190, 208, 96);
  ctx.beginPath();
  ctx.moveTo(64, 238);
  ctx.lineTo(128, 214);
  ctx.lineTo(192, 252);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(12, 10, 8, 0.72)');
  grad.addColorStop(0.5, 'rgba(14, 11, 9, 0.34)');
  grad.addColorStop(1, 'rgba(14, 11, 9, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createEnvironmentMaterials(): EnvironmentMaterialSet {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // Dull worn 1997 low-pile office carpet with subtle traffic wear
  const carpet = trackMat(new THREE.MeshStandardNodeMaterial());
  const cp = positionWorld;
  const tuft = bNoise(cp, 32.0, 2);
  const wear = bNoise(cp, 2.4, 2);
  const stain = smoothstep(float(0.55), float(0.88), wear);
  carpet.colorNode = mix(
    mix(linColor(0x4a4236), linColor(0x5b5142), tuft),
    linColor(0x3a3329),
    stain.mul(0.4),
  );
  carpet.normalNode = bumpMap(tuft, float(0.16));
  carpet.roughness = 0.95;

  // Dull painted beige-brown office wall with vertical grime near floor and ceiling
  const wall = trackMat(new THREE.MeshStandardNodeMaterial());
  const wp = positionWorld;
  const plaster = bNoise(wp, 6.5, 2);
  const grain = bNoise(wp, 26.0, 2);
  const lowGrime = float(1.0).sub(smoothstep(float(0.08), float(0.75), wp.y));
  const topGrime = smoothstep(float(2.15), float(2.74), wp.y);
  const grime = clamp(lowGrime.mul(0.32).add(topGrime.mul(0.28)), 0.0, 0.5);
  const baseWall = mix(linColor(0x746958), linColor(0x887c69), plaster.mul(0.65).add(grain.mul(0.35)));
  wall.colorNode = mix(baseWall, linColor(0x4c4438), grime);
  wall.normalNode = bumpMap(grain, float(0.06));
  wall.roughness = 0.92;

  const baseboard = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0x262019,
      roughness: 0.72,
      metalness: 0.04,
    }),
  );

  // Slightly stained acoustic ceiling tiles
  const ceilingTile = trackMat(new THREE.MeshStandardNodeMaterial());
  const ceilNoise = bNoise(positionWorld, 18.0, 2);
  const ceilStain = smoothstep(float(0.6), float(0.9), bNoise(positionWorld, 1.8, 2));
  ceilingTile.colorNode = mix(
    mix(linColor(0x8f8978), linColor(0xa09986), ceilNoise),
    linColor(0x6e6656),
    ceilStain.mul(0.45),
  );
  ceilingTile.roughness = 0.94;

  const ceilingGrid = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0x625e55,
      roughness: 0.65,
      metalness: 0.25,
    }),
  );

  const fluorescentTube = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0xedf2df,
      emissive: 0xd9e8c5,
      emissiveIntensity: 2.3,
      roughness: 0.2,
    }),
  );

  // Matte gray painted steel filing cabinet with light edge wear
  const cabinetMetal = trackMat(new THREE.MeshStandardNodeMaterial());
  const cabGrain = bNoise(positionLocal, 14.0, 2);
  cabinetMetal.colorNode = mix(linColor(0x525654), linColor(0x666a67), cabGrain.mul(0.6));
  cabinetMetal.roughnessNode = clamp(float(0.66).add(cabGrain.mul(0.14)), 0.58, 0.84);
  cabinetMetal.metalness = 0.25;

  const cabinetHandle = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0x9aa09a,
      roughness: 0.38,
      metalness: 0.75,
    }),
  );

  const cabLabelTex = trackTex(createCabinetLabelsTexture());
  const cabinetLabelAtlas = trackMat(
    new THREE.MeshStandardNodeMaterial({
      map: cabLabelTex,
      roughness: 0.82,
    }),
  );

  const woodFrame = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0x3b2c1e,
      roughness: 0.68,
      metalness: 0.05,
    }),
  );

  const artTex = trackTex(createLandscapePaintingTexture());
  const paintingArt = trackMat(
    new THREE.MeshStandardNodeMaterial({
      map: artTex,
      roughness: 0.78,
    }),
  );

  // Corkboard
  const corkSurface = trackMat(new THREE.MeshStandardNodeMaterial());
  const corkNoise = bNoise(positionLocal, 45.0, 2);
  corkSurface.colorNode = mix(linColor(0x6e5135), linColor(0x886746), corkNoise);
  corkSurface.normalNode = bumpMap(corkNoise, float(0.18));
  corkSurface.roughness = 0.94;

  const memoTex = trackTex(createMemoTexture());
  const memoPaper = trackMat(
    new THREE.MeshStandardNodeMaterial({
      map: memoTex,
      roughness: 0.9,
    }),
  );

  const postItYellow = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0xd4be68,
      roughness: 0.88,
    }),
  );

  const postItPale = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0xc9c3af,
      roughness: 0.88,
    }),
  );

  const pushPinRed = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0x8f2c22,
      roughness: 0.35,
    }),
  );

  const planterPot = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0x7d6552,
      roughness: 0.82,
    }),
  );

  const pottingSoil = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0x261e16,
      roughness: 0.96,
    }),
  );

  const plantLeaf = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0x2e4529,
      roughness: 0.56,
      side: THREE.DoubleSide,
    }),
  );

  const cardboardBox = trackMat(new THREE.MeshStandardNodeMaterial());
  const boxNoise = bNoise(positionLocal, 16.0, 2);
  cardboardBox.colorNode = mix(linColor(0x7c674d), linColor(0x917a5d), boxNoise.mul(0.6));
  cardboardBox.roughness = 0.92;

  const intercomPlate = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0x8e8b82,
      roughness: 0.45,
      metalness: 0.6,
    }),
  );

  const intercomLed = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0xc42818,
      emissive: 0xc42818,
      emissiveIntensity: 1.5,
      roughness: 0.3,
    }),
  );

  const ventMetal = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color: 0x79766e,
      roughness: 0.58,
      metalness: 0.35,
    }),
  );

  const shadowTex = trackTex(createContactShadowTexture());
  const contactShadow = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
  );

  return {
    carpet,
    wall,
    baseboard,
    ceilingTile,
    ceilingGrid,
    fluorescentTube,
    cabinetMetal,
    cabinetHandle,
    cabinetLabelAtlas,
    woodFrame,
    paintingArt,
    corkSurface,
    memoPaper,
    postItYellow,
    postItPale,
    pushPinRed,
    planterPot,
    pottingSoil,
    plantLeaf,
    cardboardBox,
    intercomPlate,
    intercomLed,
    ventMetal,
    contactShadow,
    dispose() {
      for (const t of textures) t.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
