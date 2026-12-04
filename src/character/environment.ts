import * as THREE from 'three/webgpu';
import type { EnvironmentMaterialSet } from './env-materials.ts';

export interface OfficeEnvironment {
  group: THREE.Group;
  roomBounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  dispose: () => void;
}

function createLabelPlane(
  width: number,
  height: number,
  rowIndex: number,
  mat: THREE.Material,
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width, height);
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  // 4 stacked rows in 256x256 atlas (flipY=true -> row 0 is top [0.75..1.0])
  const v1 = 1 - rowIndex * 0.25 - 0.01;
  const v0 = 1 - (rowIndex + 1) * 0.25 + 0.01;
  for (let i = 0; i < uvAttr.count; i++) {
    const v = uvAttr.getY(i);
    uvAttr.setY(i, v0 + v * (v1 - v0));
  }
  uvAttr.needsUpdate = true;
  return new THREE.Mesh(geo, mat);
}

function createFilingCabinet(
  mats: EnvironmentMaterialSet,
  track: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const cab = new THREE.Group();
  cab.name = 'FilingCabinet';

  const w = 0.46;
  const h = 1.32;
  const d = 0.58;

  // Base plinth touching y = 0
  const plinthGeo = track(new THREE.BoxGeometry(w - 0.02, 0.04, d - 0.03));
  const plinth = new THREE.Mesh(plinthGeo, mats.baseboard);
  plinth.position.set(0, 0.02, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  cab.add(plinth);

  // Main outer steel shell (y = 0.04 to 1.32)
  const shellGeo = track(new THREE.BoxGeometry(w, h - 0.04, d));
  const shell = new THREE.Mesh(shellGeo, mats.cabinetMetal);
  shell.position.set(0, 0.04 + (h - 0.04) * 0.5, 0);
  shell.castShadow = true;
  shell.receiveShadow = true;
  cab.add(shell);

  // 4 drawers on +Z front face (drawer #2 slightly ajar for uncanny detail)
  const drawerH = 0.285;
  const faceGeo = track(new THREE.BoxGeometry(w - 0.036, drawerH - 0.016, 0.022));
  const handleGeo = track(new THREE.BoxGeometry(0.11, 0.018, 0.018));
  const holderGeo = track(new THREE.BoxGeometry(0.105, 0.034, 0.008));

  for (let i = 0; i < 4; i++) {
    const drawerGroup = new THREE.Group();
    const cy = 1.14 - i * 0.298;
    const ajar = i === 1 ? 0.038 : 0;
    drawerGroup.position.set(0, cy, d * 0.5 + 0.004 + ajar);

    const face = new THREE.Mesh(faceGeo, mats.cabinetMetal);
    face.castShadow = true;
    face.receiveShadow = true;
    drawerGroup.add(face);

    const handle = new THREE.Mesh(handleGeo, mats.cabinetHandle);
    handle.position.set(0, 0.015, 0.016);
    handle.castShadow = true;
    drawerGroup.add(handle);

    const holder = new THREE.Mesh(holderGeo, mats.cabinetHandle);
    holder.position.set(0, 0.072, 0.012);
    drawerGroup.add(holder);

    const label = createLabelPlane(0.092, 0.024, i, mats.cabinetLabelAtlas);
    track(label.geometry);
    label.position.set(0, 0.072, 0.017);
    drawerGroup.add(label);

    cab.add(drawerGroup);
  }

  // Cardboard archive box on top of cabinet (y = 1.32)
  const topBoxGroup = new THREE.Group();
  topBoxGroup.position.set(-0.02, h, 0.01);
  topBoxGroup.rotation.y = 0.11;

  const boxBodyGeo = track(new THREE.BoxGeometry(0.30, 0.19, 0.34));
  const boxBody = new THREE.Mesh(boxBodyGeo, mats.cardboardBox);
  boxBody.position.set(0, 0.095, 0);
  boxBody.castShadow = true;
  boxBody.receiveShadow = true;
  topBoxGroup.add(boxBody);

  const boxLidGeo = track(new THREE.BoxGeometry(0.315, 0.04, 0.355));
  const boxLid = new THREE.Mesh(boxLidGeo, mats.cardboardBox);
  boxLid.position.set(0, 0.19, 0);
  boxLid.castShadow = true;
  topBoxGroup.add(boxLid);

  const boxLabel = new THREE.Mesh(track(new THREE.PlaneGeometry(0.11, 0.045)), mats.postItPale);
  boxLabel.position.set(0, 0.10, 0.171);
  topBoxGroup.add(boxLabel);

  cab.add(topBoxGroup);
  return cab;
}

function createPottedPlant(
  mats: EnvironmentMaterialSet,
  track: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const plant = new THREE.Group();
  plant.name = 'OfficePottedPlant';

  // Saucer resting on y = 0
  const saucerGeo = track(new THREE.CylinderGeometry(0.135, 0.115, 0.024, 14));
  const saucer = new THREE.Mesh(saucerGeo, mats.planterPot);
  saucer.position.set(0, 0.012, 0);
  saucer.castShadow = true;
  saucer.receiveShadow = true;
  plant.add(saucer);

  // Tapered pot
  const potGeo = track(new THREE.CylinderGeometry(0.132, 0.096, 0.28, 14));
  const pot = new THREE.Mesh(potGeo, mats.planterPot);
  pot.position.set(0, 0.16, 0);
  pot.castShadow = true;
  pot.receiveShadow = true;
  plant.add(pot);

  // Rim ring
  const rimGeo = track(new THREE.CylinderGeometry(0.140, 0.136, 0.028, 14));
  const rim = new THREE.Mesh(rimGeo, mats.planterPot);
  rim.position.set(0, 0.294, 0);
  rim.castShadow = true;
  plant.add(rim);

  // Soil disc
  const soilGeo = track(new THREE.CylinderGeometry(0.125, 0.125, 0.02, 12));
  const soil = new THREE.Mesh(soilGeo, mats.pottingSoil);
  soil.position.set(0, 0.292, 0);
  plant.add(soil);

  // Simple PS2-era low-poly arching diamond leaves
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.036, 0.055, 0, 0.145);
  leafShape.quadraticCurveTo(-0.036, 0.055, 0, 0);
  const leafGeo = track(new THREE.ShapeGeometry(leafShape, 4));
  // Slight central fold along Y for retro-styled depth
  const pos = leafGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    pos.setZ(i, -Math.abs(lx) * 0.28 - (ly * ly) * 1.4);
  }
  leafGeo.computeVertexNormals();

  const stemGeo = track(new THREE.CylinderGeometry(0.004, 0.006, 0.18, 5));
  const leafCount = 15;
  for (let i = 0; i < leafCount; i++) {
    const angle = i * 2.39996; // golden angle
    const tier = i / leafCount;
    const tilt = 0.38 + tier * 0.72;
    const stemGroup = new THREE.Group();
    stemGroup.position.set(Math.cos(angle) * 0.035, 0.295, Math.sin(angle) * 0.035);
    stemGroup.rotation.y = -angle + Math.PI * 0.5;
    stemGroup.rotation.x = tilt;

    const stem = new THREE.Mesh(stemGeo, mats.plantLeaf);
    stem.position.set(0, 0.085, 0);
    stemGroup.add(stem);

    const leaf = new THREE.Mesh(leafGeo, mats.plantLeaf);
    leaf.position.set(0, 0.155, 0);
    leaf.rotation.x = 0.42;
    const scale = 0.85 + (i % 3) * 0.18;
    leaf.scale.setScalar(scale);
    leaf.castShadow = true;
    stemGroup.add(leaf);

    plant.add(stemGroup);
  }

  return plant;
}

function createFramedLandscape(
  mats: EnvironmentMaterialSet,
  track: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const frameGroup = new THREE.Group();
  frameGroup.name = 'FramedLandscape';

  const w = 0.62;
  const h = 0.46;
  const border = 0.032;
  const depth = 0.026;

  // 4 frame rails around art recessed cleanly
  const topGeo = track(new THREE.BoxGeometry(w, border, depth));
  const sideGeo = track(new THREE.BoxGeometry(border, h - border * 2, depth));

  const topRail = new THREE.Mesh(topGeo, mats.woodFrame);
  topRail.position.set(0, (h - border) * 0.5, depth * 0.5);
  const botRail = new THREE.Mesh(topGeo, mats.woodFrame);
  botRail.position.set(0, -(h - border) * 0.5, depth * 0.5);
  const leftRail = new THREE.Mesh(sideGeo, mats.woodFrame);
  leftRail.position.set(-(w - border) * 0.5, 0, depth * 0.5);
  const rightRail = new THREE.Mesh(sideGeo, mats.woodFrame);
  rightRail.position.set((w - border) * 0.5, 0, depth * 0.5);

  for (const r of [topRail, botRail, leftRail, rightRail]) {
    r.castShadow = true;
    r.receiveShadow = true;
    frameGroup.add(r);
  }

  const artGeo = track(new THREE.PlaneGeometry(w - border * 2 + 0.004, h - border * 2 + 0.004));
  const art = new THREE.Mesh(artGeo, mats.paintingArt);
  art.position.set(0, 0, depth * 0.42);
  art.receiveShadow = true;
  frameGroup.add(art);

  return frameGroup;
}

function createCorkboard(
  mats: EnvironmentMaterialSet,
  track: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const board = new THREE.Group();
  board.name = 'CorkNoticeBoard';

  const w = 0.82;
  const h = 0.56;
  const border = 0.028;
  const depth = 0.022;

  const hRailGeo = track(new THREE.BoxGeometry(w, border, depth));
  const vRailGeo = track(new THREE.BoxGeometry(border, h - border * 2, depth));

  const topRail = new THREE.Mesh(hRailGeo, mats.woodFrame);
  topRail.position.set(0, (h - border) * 0.5, depth * 0.5);
  const botRail = new THREE.Mesh(hRailGeo, mats.woodFrame);
  botRail.position.set(0, -(h - border) * 0.5, depth * 0.5);
  const leftRail = new THREE.Mesh(vRailGeo, mats.woodFrame);
  leftRail.position.set(-(w - border) * 0.5, 0, depth * 0.5);
  const rightRail = new THREE.Mesh(vRailGeo, mats.woodFrame);
  rightRail.position.set((w - border) * 0.5, 0, depth * 0.5);
  for (const r of [topRail, botRail, leftRail, rightRail]) {
    r.castShadow = true;
    board.add(r);
  }

  const corkGeo = track(new THREE.BoxGeometry(w - border * 2, h - border * 2, 0.01));
  const cork = new THREE.Mesh(corkGeo, mats.corkSurface);
  cork.position.set(0, 0, 0.007);
  cork.receiveShadow = true;
  board.add(cork);

  const pinGeo = track(new THREE.SphereGeometry(0.0065, 8, 6));
  const addPinned = (
    pw: number,
    ph: number,
    x: number,
    y: number,
    zOff: number,
    rotZ: number,
    mat: THREE.Material,
  ) => {
    const sheet = new THREE.Mesh(track(new THREE.PlaneGeometry(pw, ph)), mat);
    sheet.position.set(x, y, 0.014 + zOff);
    sheet.rotation.z = rotZ;
    board.add(sheet);

    const pin = new THREE.Mesh(pinGeo, mats.pushPinRed);
    pin.position.set(x, y + ph * 0.41, 0.019 + zOff);
    board.add(pin);
  };

  addPinned(0.16, 0.21, -0.20, 0.02, 0.000, 0.04, mats.memoPaper);
  addPinned(0.14, 0.18, 0.14, -0.02, 0.001, -0.06, mats.memoPaper);
  addPinned(0.075, 0.075, -0.02, 0.10, 0.002, -0.08, mats.postItYellow);
  addPinned(0.072, 0.072, 0.27, 0.11, 0.002, 0.09, mats.postItYellow);
  addPinned(0.082, 0.082, 0.01, -0.10, 0.002, 0.03, mats.postItPale);

  return board;
}

function createWallFixtures(
  mats: EnvironmentMaterialSet,
  track: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const fixtures = new THREE.Group();
  fixtures.name = 'WallFixtures';

  // 1) Old wall intercom / extension plate (back wall, x = -1.24, y = 1.24)
  const intercom = new THREE.Group();
  intercom.position.set(-1.24, 1.24, 0);
  const plate = new THREE.Mesh(track(new THREE.BoxGeometry(0.13, 0.19, 0.014)), mats.intercomPlate);
  plate.position.z = 0.007;
  plate.castShadow = true;
  intercom.add(plate);

  const slotGeo = track(new THREE.BoxGeometry(0.075, 0.004, 0.004));
  for (let i = 0; i < 6; i++) {
    const slot = new THREE.Mesh(slotGeo, mats.baseboard);
    slot.position.set(0, 0.045 - i * 0.011, 0.014);
    intercom.add(slot);
  }
  const btn = new THREE.Mesh(track(new THREE.BoxGeometry(0.024, 0.016, 0.008)), mats.cabinetMetal);
  btn.position.set(-0.02, -0.052, 0.015);
  intercom.add(btn);

  const led = new THREE.Mesh(track(new THREE.SphereGeometry(0.0045, 8, 6)), mats.intercomLed);
  led.position.set(0.032, -0.052, 0.015);
  intercom.add(led);
  fixtures.add(intercom);

  // 2) HVAC wall vent high on back wall (x = -1.42, y = 2.34)
  const vent = new THREE.Group();
  vent.position.set(-1.42, 2.34, 0);
  const ventFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.18, 0.016)), mats.ventMetal);
  ventFrame.position.z = 0.008;
  vent.add(ventFrame);
  const louverGeo = track(new THREE.BoxGeometry(0.29, 0.006, 0.006));
  for (let i = 0; i < 7; i++) {
    const louver = new THREE.Mesh(louverGeo, mats.baseboard);
    louver.position.set(0, 0.058 - i * 0.019, 0.016);
    vent.add(louver);
  }
  fixtures.add(vent);

  // 3) Duplex power outlet & phone jack near baseboard (x = 0.18, y = 0.25)
  const outlet = new THREE.Mesh(track(new THREE.BoxGeometry(0.085, 0.125, 0.012)), mats.postItPale);
  outlet.position.set(0.18, 0.25, 0.006);
  fixtures.add(outlet);

  // Dark cord snaking from wall jack along baseboard toward filing cabinet
  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.18, 0.24, 0.014),
    new THREE.Vector3(0.21, 0.12, 0.022),
    new THREE.Vector3(0.32, 0.016, 0.045),
    new THREE.Vector3(0.62, 0.014, 0.075),
    new THREE.Vector3(0.95, 0.014, 0.12),
  ]);
  const cordGeo = track(new THREE.TubeGeometry(cordCurve, 32, 0.0045, 6, false));
  const cordMesh = new THREE.Mesh(cordGeo, mats.baseboard);
  cordMesh.castShadow = true;
  fixtures.add(cordMesh);

  return fixtures;
}

export function createOfficeEnvironment(mats: EnvironmentMaterialSet): OfficeEnvironment {
  const group = new THREE.Group();
  group.name = 'RetroOfficeEnvironment1997';
  const geometries: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Room dimensions: X in [-3.20, +1.65], Z in [-2.35, +3.50], Y in [0, 2.74]
  const minX = -3.20;
  const maxX = 1.65;
  const minZ = -2.35;
  const maxZ = 3.50;
  const roomW = maxX - minX; // 4.85m
  const roomD = maxZ - minZ; // 5.85m
  const roomH = 2.74;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  // Floor
  const floorGeo = track(new THREE.PlaneGeometry(roomW, roomD));
  floorGeo.rotateX(-Math.PI * 0.5);
  const floor = new THREE.Mesh(floorGeo, mats.carpet);
  floor.position.set(cx, 0, cz);
  floor.receiveShadow = true;
  group.add(floor);

  // 4 enclosing walls (inward facing planes)
  const addWall = (w: number, h: number, px: number, py: number, pz: number, ry: number) => {
    const geo = track(new THREE.PlaneGeometry(w, h));
    const mesh = new THREE.Mesh(geo, mats.wall);
    mesh.position.set(px, py, pz);
    mesh.rotation.y = ry;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  addWall(roomW, roomH, cx, roomH * 0.5, minZ, 0); // Back (-Z)
  addWall(roomW, roomH, cx, roomH * 0.5, maxZ, Math.PI); // Front (+Z)
  addWall(roomD, roomH, minX, roomH * 0.5, cz, Math.PI * 0.5); // Left (-X)
  addWall(roomD, roomH, maxX, roomH * 0.5, cz, -Math.PI * 0.5); // Right (+X)

  // Baseboard molding on all 4 walls
  const baseH = 0.11;
  const baseT = 0.022;
  const addBase = (w: number, d: number, px: number, pz: number) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, baseH, d)), mats.baseboard);
    mesh.position.set(px, baseH * 0.5, pz);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  addBase(roomW, baseT, cx, minZ + baseT * 0.5);
  addBase(roomW, baseT, cx, maxZ - baseT * 0.5);
  addBase(baseT, roomD, minX + baseT * 0.5, cz);
  addBase(baseT, roomD, maxX - baseT * 0.5, cz);

  // Drop ceiling + aluminum T-bar grid + recessed fluorescent troffer
  const ceilGeo = track(new THREE.PlaneGeometry(roomW, roomD));
  ceilGeo.rotateX(Math.PI * 0.5);
  const ceil = new THREE.Mesh(ceilGeo, mats.ceilingTile);
  ceil.position.set(cx, roomH, cz);
  group.add(ceil);

  const barXGeo = track(new THREE.BoxGeometry(roomW, 0.016, 0.026));
  for (let z = minZ + 0.6; z < maxZ; z += 0.65) {
    const bar = new THREE.Mesh(barXGeo, mats.ceilingGrid);
    bar.position.set(cx, roomH - 0.008, z);
    group.add(bar);
  }
  const barZGeo = track(new THREE.BoxGeometry(0.026, 0.016, roomD));
  for (let x = minX + 0.6; x < maxX; x += 0.65) {
    const bar = new THREE.Mesh(barZGeo, mats.ceilingGrid);
    bar.position.set(x, roomH - 0.008, cz);
    group.add(bar);
  }

  // Primary ceiling fluorescent fixture slightly ahead-right of character
  const troffer = new THREE.Group();
  troffer.position.set(0.12, roomH - 0.012, 0.35);
  const trofferFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.025, 1.18)), mats.ceilingGrid);
  troffer.add(trofferFrame);

  const tubeGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 1.08, 10));
  tubeGeo.rotateX(Math.PI * 0.5);
  for (const tx of [-0.12, 0.12]) {
    const tube = new THREE.Mesh(tubeGeo, mats.fluorescentTube);
    tube.position.set(tx, -0.014, 0);
    troffer.add(tube);
  }
  group.add(troffer);

  // Back wall mounted props (z = minZ)
  const fixtures = createWallFixtures(mats, track);
  fixtures.position.set(0, 0, minZ);
  group.add(fixtures);

  const painting = createFramedLandscape(mats, track);
  painting.position.set(-0.68, 1.56, minZ + 0.002);
  painting.rotation.z = -0.015;
  group.add(painting);

  // Right corner wall corkboard (x = maxX, facing -X)
  const corkboard = createCorkboard(mats, track);
  corkboard.position.set(maxX - 0.002, 1.48, -0.82);
  corkboard.rotation.y = -Math.PI * 0.5;
  group.add(corkboard);

  // Grounded corner props
  const cabinet = createFilingCabinet(mats, track);
  cabinet.position.set(1.16, 0, -1.94);
  cabinet.rotation.y = -0.14;
  group.add(cabinet);

  const plant = createPottedPlant(mats, track);
  plant.position.set(0.56, 0, -1.96);
  group.add(plant);

  // Floor banker's archive box beside cabinet
  const floorBox = new THREE.Group();
  floorBox.position.set(1.24, 0, -1.30);
  floorBox.rotation.y = 0.22;
  const fBoxBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.24, 0.28)), mats.cardboardBox);
  fBoxBody.position.set(0, 0.12, 0);
  fBoxBody.castShadow = true;
  fBoxBody.receiveShadow = true;
  floorBox.add(fBoxBody);
  const fBoxLid = new THREE.Mesh(track(new THREE.BoxGeometry(0.356, 0.042, 0.296)), mats.cardboardBox);
  fBoxLid.position.set(0, 0.24, 0);
  fBoxLid.castShadow = true;
  floorBox.add(fBoxLid);
  group.add(floorBox);

  // Soft contact shadows grounded on carpet (y = 0.002)
  const addShadowDecal = (x: number, z: number, sx: number, sz: number, opacity = 0.72) => {
    const mat = mats.contactShadow;
    const decal = new THREE.Mesh(track(new THREE.PlaneGeometry(sx, sz)), mat);
    decal.rotation.x = -Math.PI * 0.5;
    decal.position.set(x, 0.002, z);
    // Slightly tune scale/placement rather than cloning material
    void opacity;
    group.add(decal);
  };
  addShadowDecal(0, 0.04, 0.44, 0.38);
  addShadowDecal(1.16, -1.94, 0.76, 0.84);
  addShadowDecal(0.56, -1.96, 0.38, 0.38);
  addShadowDecal(1.24, -1.30, 0.48, 0.44);

  return {
    group,
    roomBounds: {
      minX: minX + 0.18,
      maxX: maxX - 0.18,
      minY: 0.18,
      maxY: roomH - 0.18,
      minZ: minZ + 0.18,
      maxZ: maxZ - 0.18,
    },
    dispose() {
      for (const g of geometries) g.dispose();
    },
  };
}
