import * as THREE from 'three/webgpu';
import {
  abs,
  bumpMap,
  clamp,
  color,
  dot,
  float,
  mix,
  normalView,
  positionLocal,
  positionViewDirection,
  pow,
  sin,
  smoothstep,
  uniform,
} from 'three/tsl';
import { bNoise, colorRamp, linColor, type TSLNode } from '../shaders/noise.ts';

export interface CharacterMaterialSet {
  tweedSuit: THREE.MeshPhysicalNodeMaterial;
  tweedSkirt: THREE.MeshPhysicalNodeMaterial;
  blouseCollar: THREE.MeshStandardNodeMaterial;
  throatShadow: THREE.MeshStandardNodeMaterial;
  skin: THREE.MeshPhysicalNodeMaterial;
  stockings: THREE.MeshPhysicalNodeMaterial;
  leatherShoe: THREE.MeshPhysicalNodeMaterial;
  phonePlastic: THREE.MeshPhysicalNodeMaterial;
  phoneHandset: THREE.MeshPhysicalNodeMaterial;
  phoneRecess: THREE.MeshStandardNodeMaterial;
  phoneCord: THREE.MeshStandardNodeMaterial;
  phoneLed: THREE.MeshStandardNodeMaterial;
  keypadAtlas: THREE.MeshStandardNodeMaterial;
  pearl: THREE.MeshPhysicalNodeMaterial;
  goldBrooch: THREE.MeshStandardNodeMaterial;
  suitButton: THREE.MeshStandardNodeMaterial;
  officeCarpet: THREE.MeshStandardNodeMaterial;
  officeWall: THREE.MeshStandardNodeMaterial;
  baseboard: THREE.MeshStandardNodeMaterial;
  ledPulse: TSLNode;
  dispose: () => void;
}

function makeTweedMaterial(shadeOffset: number): THREE.MeshPhysicalNodeMaterial {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  const p = positionLocal;

  // Fine woven herringbone/tweed pattern in local object coordinates (meters)
  const warp = sin(p.x.mul(380.0).add(sin(p.y.mul(190.0)).mul(0.8))).mul(0.5).add(0.5);
  const weft = sin(p.y.mul(390.0).add(p.z.mul(220.0))).mul(0.5).add(0.5);
  const weave = warp.mul(0.55).add(weft.mul(0.45));
  const fleck = bNoise(p, 52.0, 2);
  const macroVar = bNoise(p, 7.5, 2);

  const threadTone = clamp(weave.mul(0.42).add(fleck.mul(0.42)).add(macroVar.mul(0.16)), 0.0, 1.0);

  const cDark = 0x261d16;
  const cMid = shadeOffset > 0 ? 0x413327 : 0x3b2e23;
  const cLight = shadeOffset > 0 ? 0x5c4a39 : 0x544333;

  mat.colorNode = colorRamp(threadTone, [
    [0.12, cDark],
    [0.52, cMid],
    [0.92, cLight],
  ]);

  const bumpSignal = weave.mul(0.6).add(fleck.mul(0.4));
  mat.normalNode = bumpMap(bumpSignal, float(0.22));
  mat.roughnessNode = clamp(float(0.84).add(weave.mul(0.1)), 0.72, 0.96);
  mat.metalness = 0.0;
  mat.sheen = 0.32;
  mat.sheenRoughness = 0.85;
  mat.sheenColor = new THREE.Color(0x6e5947);
  return mat;
}

function makeVintagePlasticMaterial(tintHex: number, roughnessBase: number): THREE.MeshPhysicalNodeMaterial {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  const p = positionLocal;
  const grain = bNoise(p, 65.0, 2);
  const aging = bNoise(p, 9.0, 2);

  const base = linColor(tintHex);
  const aged = linColor(0xb8a378);
  const subtle = mix(base, aged, aging.mul(0.22).add(grain.mul(0.08)));

  mat.colorNode = subtle;
  mat.normalNode = bumpMap(grain, float(0.035));
  mat.roughnessNode = clamp(float(roughnessBase).add(grain.mul(0.08)), 0.25, 0.6);
  mat.metalness = 0.0;
  mat.clearcoat = 0.22;
  mat.clearcoatRoughness = 0.34;
  return mat;
}

function createKeypadAtlasTexture(): THREE.CanvasTexture {
  const cols = 4;
  const rows = 4;
  const cell = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d')!;

  const labels = [
    ['1', ''],
    ['2', 'ABC'],
    ['3', 'DEF'],
    ['4', 'GHI'],
    ['5', 'JKL'],
    ['6', 'MNO'],
    ['7', 'PQRS'],
    ['8', 'TUV'],
    ['9', 'WXYZ'],
    ['*', ''],
    ['0', 'OPER'],
    ['#', ''],
    ['FLASH', ''],
    ['REDIAL', ''],
    ['MUTE', ''],
    ['HOLD', ''],
  ];

  for (let i = 0; i < labels.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * cell;
    const y = row * cell;

    // Warm beige keycap gradient
    const grad = ctx.createLinearGradient(x, y, x, y + cell);
    grad.addColorStop(0, '#ddd0ae');
    grad.addColorStop(1, '#c3b289');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, cell, cell);

    // Subtle keycap bevel rim
    ctx.strokeStyle = 'rgba(70, 56, 36, 0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 4, y + 4, cell - 8, cell - 8);

    const [main, sub] = labels[i];
    ctx.fillStyle = '#2d251b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (main.length > 2) {
      ctx.font = 'bold 22px "Arial Narrow", Arial, sans-serif';
      ctx.fillText(main, x + cell * 0.5, y + cell * 0.52);
    } else if (sub) {
      ctx.font = 'bold 48px Arial, sans-serif';
      ctx.fillText(main, x + cell * 0.5, y + cell * 0.42);
      ctx.font = 'bold 17px Arial, sans-serif';
      ctx.fillStyle = '#4f4230';
      ctx.fillText(sub, x + cell * 0.5, y + cell * 0.77);
    } else {
      ctx.font = 'bold 50px Arial, sans-serif';
      ctx.fillText(main, x + cell * 0.5, y + cell * 0.52);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createCharacterMaterials(): CharacterMaterialSet {
  const ledPulse = uniform(1.0);
  const texturesToDispose: THREE.Texture[] = [];
  const materialsToDispose: THREE.Material[] = [];

  const tweedSuit = makeTweedMaterial(1);
  const tweedSkirt = makeTweedMaterial(0);

  const blouseCollar = new THREE.MeshStandardNodeMaterial();
  const collarWeave = bNoise(positionLocal, 85.0, 2);
  blouseCollar.colorNode = mix(linColor(0xd7c9a8), linColor(0xe6dbc0), collarWeave.mul(0.55));
  blouseCollar.roughness = 0.84;
  blouseCollar.metalness = 0.0;

  const throatShadow = new THREE.MeshStandardNodeMaterial({
    color: 0x1a1410,
    roughness: 0.95,
    metalness: 0.0,
  });

  const skin = new THREE.MeshPhysicalNodeMaterial();
  const skinMicro = bNoise(positionLocal, 42.0, 2);
  skin.colorNode = mix(linColor(0xc89a7a), linColor(0xddb597), skinMicro.mul(0.45).add(0.35));
  skin.roughnessNode = clamp(float(0.52).add(skinMicro.mul(0.08)), 0.45, 0.65);
  skin.metalness = 0.0;
  skin.sheen = 0.16;
  skin.sheenRoughness = 0.65;
  skin.sheenColor = new THREE.Color(0xe5b89c);

  // Sheer dark nylon stockings: warm skin shows slightly at facing angles, opaque dark at Fresnel rim
  const stockings = new THREE.MeshPhysicalNodeMaterial();
  const ndotv = clamp(abs(dot(normalView, positionViewDirection)), 0.0, 1.0);
  const sheerFactor = pow(ndotv, float(1.45));
  const nylonWeave = bNoise(positionLocal, 140.0, 2);
  const skinThroughNylon = linColor(0x6e4e3d);
  const denseNylon = linColor(0x131012);
  stockings.colorNode = mix(denseNylon, skinThroughNylon, sheerFactor.mul(0.52).add(nylonWeave.mul(0.04)));
  stockings.roughnessNode = clamp(float(0.46).sub(sheerFactor.mul(0.08)), 0.34, 0.55);
  stockings.metalness = 0.0;
  stockings.sheen = 0.28;
  stockings.sheenRoughness = 0.55;
  stockings.sheenColor = new THREE.Color(0x3b2f2c);

  const leatherShoe = new THREE.MeshPhysicalNodeMaterial();
  const leatherGrain = bNoise(positionLocal, 95.0, 2);
  leatherShoe.colorNode = mix(linColor(0x140f0c), linColor(0x211914), leatherGrain.mul(0.35));
  leatherShoe.roughnessNode = clamp(float(0.56).add(leatherGrain.mul(0.10)), 0.50, 0.68);
  leatherShoe.metalness = 0.0;
  leatherShoe.clearcoat = 0.08;
  leatherShoe.clearcoatRoughness = 0.55;

  const phonePlastic = makeVintagePlasticMaterial(0xd4c39a, 0.38);
  const phoneHandset = makeVintagePlasticMaterial(0xceb98c, 0.36);

  const phoneRecess = new THREE.MeshStandardNodeMaterial({
    color: 0x1b1713,
    roughness: 0.72,
    metalness: 0.05,
  });

  const phoneCord = makeVintagePlasticMaterial(0xcab68a, 0.44);

  const phoneLed = new THREE.MeshStandardNodeMaterial();
  phoneLed.colorNode = linColor(0xff9924);
  phoneLed.emissiveNode = color(1.0, 0.45, 0.04).mul(float(2.6).mul(ledPulse));
  phoneLed.roughness = 0.22;

  const keypadTex = createKeypadAtlasTexture();
  texturesToDispose.push(keypadTex);
  const keypadAtlas = new THREE.MeshStandardNodeMaterial({
    map: keypadTex,
    roughness: 0.42,
    metalness: 0.0,
  });

  const pearl = new THREE.MeshPhysicalNodeMaterial({
    color: 0xf0e8d5,
    roughness: 0.16,
    metalness: 0.0,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    iridescence: 0.45,
    iridescenceIOR: 1.35,
  });

  const goldBrooch = new THREE.MeshStandardNodeMaterial({
    color: 0xc99c45,
    metalness: 0.88,
    roughness: 0.28,
  });

  const suitButton = new THREE.MeshStandardNodeMaterial({
    color: 0x221b15,
    roughness: 0.48,
    metalness: 0.05,
  });

  // 1997 retro-office stage materials
  const officeCarpet = new THREE.MeshStandardNodeMaterial();
  const carpetPos = positionLocal;
  const tuft = bNoise(carpetPos, 28.0, 2);
  const stain = bNoise(carpetPos, 2.2, 2);
  officeCarpet.colorNode = mix(
    mix(linColor(0x5a4e41), linColor(0x6c5f50), tuft),
    linColor(0x4c4237),
    smoothstep(float(0.55), float(0.85), stain).mul(0.35),
  );
  officeCarpet.normalNode = bumpMap(tuft, float(0.18));
  officeCarpet.roughness = 0.94;

  const officeWall = new THREE.MeshStandardNodeMaterial();
  const wallTex = bNoise(positionLocal, 5.5, 2);
  const wallFine = bNoise(positionLocal, 24.0, 2);
  officeWall.colorNode = mix(
    linColor(0x7c7161),
    linColor(0x928574),
    wallTex.mul(0.6).add(wallFine.mul(0.4)),
  );
  officeWall.roughness = 0.9;
  officeWall.side = THREE.BackSide;

  const baseboard = new THREE.MeshStandardNodeMaterial({
    color: 0x29211b,
    roughness: 0.62,
    metalness: 0.05,
    side: THREE.BackSide,
  });

  materialsToDispose.push(
    tweedSuit,
    tweedSkirt,
    blouseCollar,
    throatShadow,
    skin,
    stockings,
    leatherShoe,
    phonePlastic,
    phoneHandset,
    phoneRecess,
    phoneCord,
    phoneLed,
    keypadAtlas,
    pearl,
    goldBrooch,
    suitButton,
    officeCarpet,
    officeWall,
    baseboard,
  );

  return {
    tweedSuit,
    tweedSkirt,
    blouseCollar,
    throatShadow,
    skin,
    stockings,
    leatherShoe,
    phonePlastic,
    phoneHandset,
    phoneRecess,
    phoneCord,
    phoneLed,
    keypadAtlas,
    pearl,
    goldBrooch,
    suitButton,
    officeCarpet,
    officeWall,
    baseboard,
    ledPulse,
    dispose() {
      for (const t of texturesToDispose) t.dispose();
      for (const m of materialsToDispose) m.dispose();
    },
  };
}
