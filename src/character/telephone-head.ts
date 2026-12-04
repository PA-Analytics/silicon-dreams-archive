import * as THREE from 'three/webgpu';
import {
  createCoiledCordGeometry,
  createRoundedBoxGeometry,
  createSculptedLimbGeometry,
} from './geometry-helpers.ts';
import type { CharacterMaterialSet } from './materials.ts';

export interface TelephoneHeadRig {
  group: THREE.Group;
  cordMesh: THREE.Mesh;
  handsetGroup: THREE.Group;
  dispose: () => void;
}

function createKeycapMesh(
  width: number,
  height: number,
  depth: number,
  cellIndex: number,
  material: THREE.Material,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(width, height, depth);
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const cols = 4;
  const rows = 4;
  const col = cellIndex % cols;
  const row = Math.floor(cellIndex / cols);
  // Three.js CanvasTexture has flipY = true: row 0 is at v in [0.75, 1.0]
  const u0 = col / cols + 0.012;
  const u1 = (col + 1) / cols - 0.012;
  const v1 = 1 - row / rows - 0.012;
  const v0 = 1 - (row + 1) / rows + 0.012;

  for (let i = 0; i < uvAttr.count; i++) {
    const u = uvAttr.getX(i);
    const v = uvAttr.getY(i);
    uvAttr.setXY(i, u0 + u * (u1 - u0), v0 + v * (v1 - v0));
  }
  uvAttr.needsUpdate = true;

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createTelephoneHead(materials: CharacterMaterialSet): TelephoneHeadRig {
  const group = new THREE.Group();
  group.name = 'TelephoneHead';
  const geometries: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Phone origin is at bottom-center of housing (y = 1.455m in character space).
  // Housing dimensions: W = 0.176m, H = 0.295m, D = 0.068m.
  const bodyW = 0.176;
  const bodyH = 0.295;
  const bodyD = 0.068;

  const mainShellGeo = track(createRoundedBoxGeometry(bodyW, bodyH, bodyD, 0.022, 0.008, 10));
  const mainShell = new THREE.Mesh(mainShellGeo, materials.phonePlastic);
  mainShell.position.set(0, bodyH * 0.5, 0);
  mainShell.castShadow = true;
  mainShell.receiveShadow = true;
  group.add(mainShell);

  // Subtle stepped front faceplate on right half (+X)
  const frontBezelGeo = track(createRoundedBoxGeometry(0.088, 0.268, 0.014, 0.01, 0.003, 6));
  const frontBezel = new THREE.Mesh(frontBezelGeo, materials.phonePlastic);
  frontBezel.position.set(0.036, bodyH * 0.5, bodyD * 0.5 - 0.002);
  frontBezel.castShadow = true;
  frontBezel.receiveShadow = true;
  group.add(frontBezel);

  // Upper speaker grille recess + louver slats (top-right)
  const grilleRecessGeo = track(new THREE.BoxGeometry(0.056, 0.044, 0.006));
  const grilleRecess = new THREE.Mesh(grilleRecessGeo, materials.phoneRecess);
  grilleRecess.position.set(0.036, 0.242, bodyD * 0.5 + 0.003);
  group.add(grilleRecess);

  const frontSlatGeo = track(new THREE.BoxGeometry(0.052, 0.0032, 0.004));
  for (let i = 0; i < 6; i++) {
    const slat = new THREE.Mesh(frontSlatGeo, materials.phonePlastic);
    slat.position.set(0.036, 0.224 + i * 0.0072, bodyD * 0.5 + 0.0055);
    group.add(slat);
  }

  // Glowing amber indicator LED + dark bezel (right edge below speaker grille)
  const ledBezelGeo = track(createRoundedBoxGeometry(0.016, 0.012, 0.006, 0.002, 0.001, 4));
  const ledBezel = new THREE.Mesh(ledBezelGeo, materials.phoneRecess);
  ledBezel.position.set(0.056, 0.201, bodyD * 0.5 + 0.004);
  group.add(ledBezel);

  const ledLensGeo = track(new THREE.BoxGeometry(0.011, 0.007, 0.005));
  const ledLens = new THREE.Mesh(ledLensGeo, materials.phoneLed);
  ledLens.position.set(0.056, 0.201, bodyD * 0.5 + 0.0065);
  group.add(ledLens);

  // Small top-left status label strip above keypad
  const labelRecessGeo = track(new THREE.BoxGeometry(0.034, 0.009, 0.004));
  const labelRecess = new THREE.Mesh(labelRecessGeo, materials.phoneRecess);
  labelRecess.position.set(0.025, 0.201, bodyD * 0.5 + 0.004);
  group.add(labelRecess);

  // Dark keypad well
  const keypadWellGeo = track(createRoundedBoxGeometry(0.068, 0.094, 0.007, 0.005, 0.0015, 4));
  const keypadWell = new THREE.Mesh(keypadWellGeo, materials.phoneRecess);
  keypadWell.position.set(0.036, 0.136, bodyD * 0.5 + 0.0035);
  group.add(keypadWell);

  // 3x4 Push-button keypad (indices 0..11)
  const keyW = 0.0165;
  const keyH = 0.0165;
  const keyD = 0.009;
  const stepX = 0.0205;
  const stepY = 0.021;
  const startX = 0.036 - stepX;
  const startY = 0.168;

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      const idx = row * 3 + col;
      const keyMesh = createKeycapMesh(keyW, keyH, keyD, idx, materials.keypadAtlas);
      geometries.push(keyMesh.geometry);
      keyMesh.position.set(startX + col * stepX, startY - row * stepY, bodyD * 0.5 + 0.0065);
      group.add(keyMesh);
    }
  }

  // Lower function button strip (FLASH / REDIAL / MUTE)
  const fnWellGeo = track(createRoundedBoxGeometry(0.064, 0.022, 0.006, 0.004, 0.001, 4));
  const fnWell = new THREE.Mesh(fnWellGeo, materials.phoneRecess);
  fnWell.position.set(0.036, 0.068, bodyD * 0.5 + 0.0035);
  group.add(fnWell);

  for (let col = 0; col < 3; col++) {
    const fnKey = createKeycapMesh(0.016, 0.011, 0.008, 12 + col, materials.keypadAtlas);
    geometries.push(fnKey.geometry);
    fnKey.position.set(startX + col * stepX, 0.068, bodyD * 0.5 + 0.006);
    group.add(fnKey);
  }

  // Bottom small nameplate badge
  const plateGeo = track(createRoundedBoxGeometry(0.038, 0.011, 0.004, 0.002, 0.001, 4));
  const plate = new THREE.Mesh(plateGeo, materials.phoneRecess);
  plate.position.set(0.036, 0.034, bodyD * 0.5 + 0.004);
  group.add(plate);

  // Handset cradle hooks on character's right side (-X)
  const cradleTopGeo = track(createRoundedBoxGeometry(0.044, 0.028, 0.036, 0.006, 0.003, 4));
  const cradleTop = new THREE.Mesh(cradleTopGeo, materials.phonePlastic);
  cradleTop.position.set(-0.046, 0.242, bodyD * 0.5 + 0.008);
  cradleTop.castShadow = true;
  group.add(cradleTop);

  const cradleBot = new THREE.Mesh(cradleTopGeo, materials.phonePlastic);
  cradleBot.position.set(-0.046, 0.056, bodyD * 0.5 + 0.008);
  cradleBot.castShadow = true;
  group.add(cradleBot);

  // Hook switch button in top cradle
  const hookSwitchGeo = track(new THREE.BoxGeometry(0.012, 0.016, 0.014));
  const hookSwitch = new THREE.Mesh(hookSwitchGeo, materials.phoneRecess);
  hookSwitch.position.set(-0.046, 0.215, bodyD * 0.5 + 0.004);
  group.add(hookSwitch);

  // Sculpted vintage handset seated on -X cradle
  const handsetGroup = new THREE.Group();
  handsetGroup.name = 'TelephoneHandset';
  handsetGroup.position.set(-0.046, 0, bodyD * 0.5 + 0.014);
  group.add(handsetGroup);

  const handsetGeo = track(
    createSculptedLimbGeometry(
      [
        { pos: [0, 0.016, 0.006], rx: 0.016, rz: 0.015 },
        { pos: [0, 0.032, 0.012], rx: 0.025, rz: 0.023 },
        { pos: [0, 0.056, 0.018], rx: 0.029, rz: 0.026 },
        { pos: [0, 0.078, 0.022], rx: 0.024, rz: 0.020 },
        { pos: [0, 0.105, 0.033], rx: 0.016, rz: 0.015 },
        { pos: [0, 0.148, 0.038], rx: 0.015, rz: 0.014 },
        { pos: [0, 0.192, 0.033], rx: 0.016, rz: 0.015 },
        { pos: [0, 0.218, 0.022], rx: 0.024, rz: 0.020 },
        { pos: [0, 0.242, 0.018], rx: 0.029, rz: 0.026 },
        { pos: [0, 0.264, 0.012], rx: 0.024, rz: 0.022 },
        { pos: [0, 0.278, 0.006], rx: 0.015, rz: 0.014 },
      ],
      24,
    ),
  );
  const handsetMesh = new THREE.Mesh(handsetGeo, materials.phoneHandset);
  handsetMesh.castShadow = true;
  handsetMesh.receiveShadow = true;
  handsetGroup.add(handsetMesh);

  // Ear & mouth acoustic caps facing back into the cradle (-Z)
  const cupGeo = track(new THREE.CylinderGeometry(0.023, 0.025, 0.016, 20));
  cupGeo.rotateX(Math.PI * 0.5);
  const earCup = new THREE.Mesh(cupGeo, materials.phoneHandset);
  earCup.position.set(0, 0.242, 0.004);
  const mouthCup = new THREE.Mesh(cupGeo, materials.phoneHandset);
  mouthCup.position.set(0, 0.056, 0.004);
  handsetGroup.add(earCup, mouthCup);

  // Back side details (visible in Profile Panel 3 & Back Panels 4, 5)
  // 1) Upper horizontal vent grille (vertical slots)
  const backVentRecessGeo = track(new THREE.BoxGeometry(0.068, 0.044, 0.005));
  const backVentRecess = new THREE.Mesh(backVentRecessGeo, materials.phoneRecess);
  backVentRecess.position.set(0, 0.248, -bodyD * 0.5 - 0.001);
  group.add(backVentRecess);

  const backSlotGeo = track(new THREE.BoxGeometry(0.0045, 0.038, 0.005));
  for (let i = -3; i <= 3; i++) {
    const slot = new THREE.Mesh(backSlotGeo, materials.phonePlastic);
    slot.position.set(i * 0.009, 0.248, -bodyD * 0.5 - 0.0025);
    group.add(slot);
  }

  // 2) Wall-mount keyhole bracket / latch block (clearly visible in Panel 3 & 4/5)
  const bracketBaseGeo = track(createRoundedBoxGeometry(0.062, 0.072, 0.018, 0.006, 0.003, 6));
  const bracketBase = new THREE.Mesh(bracketBaseGeo, materials.phonePlastic);
  bracketBase.position.set(0, 0.168, -bodyD * 0.5 - 0.006);
  bracketBase.castShadow = true;
  group.add(bracketBase);

  const keyholeSlotGeo = track(new THREE.BoxGeometry(0.018, 0.036, 0.012));
  const keyholeSlot = new THREE.Mesh(keyholeSlotGeo, materials.phoneRecess);
  keyholeSlot.position.set(0, 0.172, -bodyD * 0.5 - 0.011);
  group.add(keyholeSlot);

  const latchTabGeo = track(createRoundedBoxGeometry(0.026, 0.018, 0.022, 0.003, 0.002, 4));
  const latchTab = new THREE.Mesh(latchTabGeo, materials.phoneHandset);
  latchTab.position.set(0, 0.198, -bodyD * 0.5 - 0.010);
  latchTab.castShadow = true;
  group.add(latchTab);

  // 3) Lower neck-mount housing & recessed socket (where the human neck embeds cleanly)
  const neckCollarGeo = track(createRoundedBoxGeometry(0.086, 0.056, 0.036, 0.010, 0.004, 6));
  const neckCollar = new THREE.Mesh(neckCollarGeo, materials.phonePlastic);
  neckCollar.position.set(0, 0.034, -bodyD * 0.5 + 0.010);
  neckCollar.castShadow = true;
  group.add(neckCollar);

  const neckSocketGeo = track(new THREE.CylinderGeometry(0.033, 0.034, 0.016, 24));
  const neckSocket = new THREE.Mesh(neckSocketGeo, materials.phoneRecess);
  neckSocket.position.set(0, 0.008, -0.002);
  group.add(neckSocket);

  // Bottom jack plug strain-relief boot where coiled cord enters phone base
  const cordBootGeo = track(new THREE.CylinderGeometry(0.006, 0.0075, 0.018, 12));
  const cordBoot = new THREE.Mesh(cordBootGeo, materials.phoneRecess);
  cordBoot.position.set(-0.036, -0.004, 0.008);
  group.add(cordBoot);

  // Coiled handset cord hanging smoothly down character's right side (-X)
  const cordCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-0.046, 0.014, bodyD * 0.5 + 0.019),
      new THREE.Vector3(-0.068, -0.035, 0.056),
      new THREE.Vector3(-0.092, -0.115, 0.054),
      new THREE.Vector3(-0.084, -0.205, 0.044),
      new THREE.Vector3(-0.064, -0.228, 0.032),
      new THREE.Vector3(-0.048, -0.175, 0.020),
      new THREE.Vector3(-0.042, -0.095, 0.014),
      new THREE.Vector3(-0.036, -0.008, 0.008),
    ],
    false,
    'centripetal',
    0.35,
  );

  const cordGeo = track(createCoiledCordGeometry(cordCurve, 0.0031, 0.0088, 28, 300, 8));
  const cordMesh = new THREE.Mesh(cordGeo, materials.phoneCord);
  cordMesh.castShadow = true;
  cordMesh.receiveShadow = true;
  group.add(cordMesh);

  return {
    group,
    cordMesh,
    handsetGroup,
    dispose() {
      for (const g of geometries) g.dispose();
    },
  };
}
