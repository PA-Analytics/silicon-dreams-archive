import * as THREE from 'three/webgpu';
import {
  createLoftedProfileGeometry,
  createSculptedLimbGeometry,
  type LoftRing,
} from './geometry-helpers.ts';
import type { CharacterMaterialSet } from './materials.ts';

export interface CharacterBodyRig {
  group: THREE.Group;
  neckTopAnchor: THREE.Vector3;
  headPivot: THREE.Group;
  dispose: () => void;
}

function createShoeMesh(
  side: -1 | 1,
  shoeMat: THREE.Material,
  track: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const foot = new THREE.Group();
  foot.name = side < 0 ? 'RightShoe' : 'LeftShoe';

  // Solid closed low-wedge pump from heel (z = -0.044) to almond toe (z = +0.166).
  // Slices progress along +Z; side triangles are wound outward CCW: Cross(d-a, b-a) = (-X)x(+Z) = +Y.
  const slices: Array<{ z: number; yBot: number; yTop: number; w: number; cx: number }> = [
    { z: -0.044, yBot: 0.000, yTop: 0.068, w: 0.023, cx: 0.000 },
    { z: -0.022, yBot: 0.000, yTop: 0.070, w: 0.029, cx: 0.000 },
    { z: 0.006, yBot: 0.000, yTop: 0.062, w: 0.030, cx: 0.000 },
    // Low-cut midfoot vamp sides hugging under the stockinged instep
    { z: 0.034, yBot: 0.001, yTop: 0.036, w: 0.029, cx: side * 0.001 },
    { z: 0.068, yBot: 0.000, yTop: 0.034, w: 0.034, cx: side * 0.002 },
    { z: 0.104, yBot: 0.000, yTop: 0.036, w: 0.037, cx: side * 0.002 },
    { z: 0.140, yBot: 0.001, yTop: 0.029, w: 0.030, cx: side * 0.001 },
    { z: 0.164, yBot: 0.005, yTop: 0.017, w: 0.012, cx: 0.000 },
  ];

  const radSegs = 28;
  const cols = radSegs + 1;
  const nSlices = slices.length;
  const totalVerts = nSlices * cols + 2 * (1 + cols);
  const totalTris = (nSlices - 1) * radSegs * 2 + 2 * radSegs;
  const pos = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const idx = new Uint16Array(totalTris * 3);

  let vOff = 0;
  for (let i = 0; i < nSlices; i++) {
    const s = slices[i];
    const cy = (s.yBot + s.yTop) * 0.5;
    const ry = (s.yTop - s.yBot) * 0.5;
    const v = i / (nSlices - 1);
    for (let j = 0; j <= radSegs; j++) {
      const u = j / radSegs;
      const theta = u * Math.PI * 2;
      // Flat sole on bottom (sin < 0 compressed), smoothly domed vamp/toe on top
      const rawY = Math.sin(theta);
      const yShape = rawY < 0 ? -Math.pow(-rawY, 0.45) : rawY;
      const rawX = Math.cos(theta);
      const xShape = Math.sign(rawX) * Math.pow(Math.abs(rawX), 0.85);
      pos[vOff * 3] = s.cx + xShape * s.w;
      pos[vOff * 3 + 1] = cy + yShape * ry;
      pos[vOff * 3 + 2] = s.z;
      uvs[vOff * 2] = u;
      uvs[vOff * 2 + 1] = v;
      vOff++;
    }
  }

  let iOff = 0;
  for (let i = 0; i < nSlices - 1; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      // Outward CCW winding: (a, d, b) and (d, c, b)
      idx[iOff++] = a;
      idx[iOff++] = d;
      idx[iOff++] = b;
      idx[iOff++] = d;
      idx[iOff++] = c;
      idx[iOff++] = b;
    }
  }

  const capSlice = (sIdx: number, isFront: boolean) => {
    const s = slices[sIdx];
    const cIdx = vOff++;
    pos[cIdx * 3] = s.cx;
    pos[cIdx * 3 + 1] = (s.yBot + s.yTop) * 0.5;
    pos[cIdx * 3 + 2] = s.z;
    uvs[cIdx * 2] = 0.5;
    uvs[cIdx * 2 + 1] = isFront ? 1 : 0;

    const rim = vOff;
    for (let j = 0; j <= radSegs; j++) {
      const src = sIdx * cols + j;
      pos[vOff * 3] = pos[src * 3];
      pos[vOff * 3 + 1] = pos[src * 3 + 1];
      pos[vOff * 3 + 2] = pos[src * 3 + 2];
      uvs[vOff * 2] = j / radSegs;
      uvs[vOff * 2 + 1] = isFront ? 1 : 0;
      vOff++;
    }

    for (let j = 0; j < radSegs; j++) {
      const curr = rim + j;
      const next = rim + j + 1;
      if (isFront) {
        // +Z outward: (curr-center)x(next-center) = (+X)x(+Y) = +Z
        idx[iOff++] = cIdx;
        idx[iOff++] = curr;
        idx[iOff++] = next;
      } else {
        // -Z outward
        idx[iOff++] = cIdx;
        idx[iOff++] = next;
        idx[iOff++] = curr;
      }
    }
  };

  capSlice(0, false);
  capSlice(nSlices - 1, true);

  const shoeGeo = track(new THREE.BufferGeometry());
  shoeGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  shoeGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  shoeGeo.setIndex(new THREE.BufferAttribute(idx, 1));
  shoeGeo.computeVertexNormals();

  const shoeMesh = new THREE.Mesh(shoeGeo, shoeMat);
  shoeMesh.castShadow = true;
  shoeMesh.receiveShadow = true;
  foot.add(shoeMesh);

  return foot;
}

function createBeeBrooch(
  goldMat: THREE.Material,
  track: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const bee = new THREE.Group();
  bee.name = 'BeeBrooch';

  const thoraxGeo = track(new THREE.SphereGeometry(0.0052, 12, 10));
  const thorax = new THREE.Mesh(thoraxGeo, goldMat);
  bee.add(thorax);

  const abdomenGeo = track(new THREE.SphereGeometry(0.0062, 12, 10));
  abdomenGeo.scale(0.85, 1.45, 0.72);
  const abdomen = new THREE.Mesh(abdomenGeo, goldMat);
  abdomen.position.set(0, -0.011, 0);
  bee.add(abdomen);

  const headGeo = track(new THREE.SphereGeometry(0.0036, 10, 8));
  const head = new THREE.Mesh(headGeo, goldMat);
  head.position.set(0, 0.0075, 0.0005);
  bee.add(head);

  // Four sculpted wings
  const wingGeo = track(new THREE.SphereGeometry(0.0065, 10, 8));
  wingGeo.scale(1.65, 0.65, 0.16);
  for (const s of [-1, 1] as const) {
    const foreWing = new THREE.Mesh(wingGeo, goldMat);
    foreWing.position.set(s * 0.011, 0.0025, -0.0005);
    foreWing.rotation.z = s * 0.42;
    bee.add(foreWing);

    const hindWing = new THREE.Mesh(wingGeo, goldMat);
    hindWing.scale.setScalar(0.72);
    hindWing.position.set(s * 0.009, -0.005, -0.0008);
    hindWing.rotation.z = -s * 0.25;
    bee.add(hindWing);
  }

  return bee;
}

function createBlouseCollar(
  collarMat: THREE.Material,
  throatMat: THREE.Material,
  track: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const collar = new THREE.Group();
  collar.name = 'BlouseCollar';

  // Back collar band hugging the neck base and peeking cleanly above the jacket neckline
  const backBandGeo = track(
    createLoftedProfileGeometry(
      [
        { y: 1.328, centerZ: -0.003, rx: 0.068, rz: 0.058 },
        { y: 1.345, centerZ: -0.003, rx: 0.052, rz: 0.048 },
        { y: 1.358, centerZ: -0.002, rx: 0.042, rz: 0.042 },
      ],
      { radialSegments: 28, capBottom: false, capTop: false },
    ),
  );
  const backBand = new THREE.Mesh(backBandGeo, collarMat);
  backBand.castShadow = true;
  backBand.receiveShadow = true;
  collar.add(backBand);

  // Inner dark V-opening at front center throat right on the upper chest surface
  const throatShape = new THREE.Shape();
  throatShape.moveTo(-0.026, 0.032);
  throatShape.lineTo(0.026, 0.032);
  throatShape.lineTo(0, -0.056);
  throatShape.closePath();
  const throatGeo = track(new THREE.ShapeGeometry(throatShape));
  const throatMesh = new THREE.Mesh(throatGeo, throatMat);
  throatMesh.position.set(0, 1.304, 0.088);
  throatMesh.rotation.x = -0.34;
  collar.add(throatMesh);

  // Left & Right wide pointed retro collar wings draped cleanly ON TOP of the jacket chest/shoulders
  for (const s of [-1, 1] as const) {
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0.008);
    wingShape.quadraticCurveTo(s * 0.052, 0.012, s * 0.114, -0.014);
    wingShape.lineTo(s * 0.098, -0.070);
    wingShape.quadraticCurveTo(s * 0.042, -0.058, s * 0.004, -0.058);
    wingShape.closePath();

    const wingGeo = track(
      new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.005,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.0018,
        bevelThickness: 0.0018,
        curveSegments: 10,
      }),
    );
    // Curve the collar wing cleanly over the upper bust & shoulder slope
    const pos = wingGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const bendZ = -(px * px) * 3.1 + Math.max(0, -py) * 0.22;
      const dropY = -(px * px) * 0.85;
      pos.setY(i, py + dropY);
      pos.setZ(i, pz + bendZ);
    }
    wingGeo.computeVertexNormals();

    const wingMesh = new THREE.Mesh(wingGeo, collarMat);
    wingMesh.position.set(s * 0.011, 1.344, 0.064);
    wingMesh.rotation.x = -0.10;
    wingMesh.rotation.y = s * 0.16;
    wingMesh.castShadow = true;
    wingMesh.receiveShadow = true;
    collar.add(wingMesh);
  }

  return collar;
}

function createSculptedHandAndWrist(
  side: -1 | 1,
  skinMat: THREE.Material,
  track: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const hand = new THREE.Group();
  hand.name = side < 0 ? 'RightHandAndWrist' : 'LeftHandAndWrist';

  // Continuous forearm-wrist-palm-knuckles body starting inside the tailored sleeve cuff (y = 0)
  // Built in hand-local coordinates where +Y points back up the wrist into the sleeve, -Y points down to fingers
  const palmBodyGeo = track(
    createLoftedProfileGeometry(
      [
        // Knuckle edge (where fingers emerge smoothly)
        { y: -0.044, centerZ: 0.000, rx: 0.026, rz: 0.0095 },
        // Mid-palm (gracefully flattened oval)
        { y: -0.018, centerZ: 0.001, rx: 0.031, rz: 0.0115 },
        // Base of palm / heel of hand
        { y: 0.012, centerZ: 0.001, rx: 0.028, rz: 0.0125 },
        // Slender wrist
        { y: 0.038, centerZ: 0.000, rx: 0.022, rz: 0.0145 },
        // Forearm tucked inside sleeve cuff (no visible gap)
        { y: 0.072, centerZ: -0.001, rx: 0.024, rz: 0.0180 },
      ],
      { radialSegments: 22 },
    ),
  );
  const palmMesh = new THREE.Mesh(palmBodyGeo, skinMat);
  palmMesh.castShadow = true;
  palmMesh.receiveShadow = true;
  hand.add(palmMesh);

  // 4 closely-nested gently curved fingers emerging continuously from the knuckle edge
  // Index is on the thumb side (-side * 0.018), pinky on the outer edge (+side * 0.018)
  const fingers = [
    { x: -side * 0.0180, len: 0.042, r: 0.0063, curl: 0.010 },
    { x: -side * 0.0060, len: 0.048, r: 0.0067, curl: 0.012 },
    { x: side * 0.0060, len: 0.045, r: 0.0065, curl: 0.011 },
    { x: side * 0.0175, len: 0.036, r: 0.0058, curl: 0.009 },
  ];
  for (const f of fingers) {
    const fGeo = track(
      createSculptedLimbGeometry(
        [
          { pos: [f.x, -0.036, 0.000], rx: f.r, rz: f.r * 0.88 },
          { pos: [f.x * 0.96, -0.036 - f.len * 0.38, -f.curl * 0.25], rx: f.r * 0.92, rz: f.r * 0.84 },
          { pos: [f.x * 0.90, -0.036 - f.len * 0.74, -f.curl * 0.72], rx: f.r * 0.80, rz: f.r * 0.74 },
          { pos: [f.x * 0.84, -0.036 - f.len, -f.curl], rx: f.r * 0.56, rz: f.r * 0.52 },
        ],
        12,
      ),
    );
    const fMesh = new THREE.Mesh(fGeo, skinMat);
    fMesh.castShadow = true;
    fMesh.receiveShadow = true;
    hand.add(fMesh);
  }

  // Sculpted thumb emerging organically from the upper inner palm side (-side)
  const thumbDir = -side;
  const thumbGeo = track(
    createSculptedLimbGeometry(
      [
        { pos: [thumbDir * 0.018, 0.010, 0.001], rx: 0.0085, rz: 0.0078 },
        { pos: [thumbDir * 0.025, -0.007, 0.002], rx: 0.0072, rz: 0.0066 },
        { pos: [thumbDir * 0.024, -0.024, 0.000], rx: 0.0058, rz: 0.0054 },
        { pos: [thumbDir * 0.020, -0.036, -0.003], rx: 0.0046, rz: 0.0044 },
      ],
      12,
    ),
  );
  const thumbMesh = new THREE.Mesh(thumbGeo, skinMat);
  thumbMesh.castShadow = true;
  thumbMesh.receiveShadow = true;
  hand.add(thumbMesh);

  return hand;
}

function createClaspedHands(
  skinMat: THREE.Material,
  track: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const hands = new THREE.Group();
  hands.name = 'ClaspedHands';

  // Right hand + wrist emerging cleanly from right sleeve (-X) and resting underneath
  // Negative Rx tilts +Y wrist BACK (-Z) into the sleeve cuff; +Rz tilts +Y toward -X (right sleeve)
  const rightHand = createSculptedHandAndWrist(-1, skinMat, track);
  rightHand.position.set(-0.015, 0.838, 0.136);
  rightHand.rotation.set(-0.36, -0.14, 0.66);
  hands.add(rightHand);

  // Left hand + wrist emerging cleanly from left sleeve (+X) and draping gently OVER right hand
  // Negative Rx tilts +Y wrist BACK (-Z) into the sleeve cuff; -Rz tilts +Y toward +X (left sleeve)
  const leftHand = createSculptedHandAndWrist(1, skinMat, track);
  leftHand.position.set(0.015, 0.842, 0.148);
  leftHand.rotation.set(-0.38, 0.14, -0.66);
  hands.add(leftHand);

  return hands;
}

export function createCharacterBody(materials: CharacterMaterialSet): CharacterBodyRig {
  const group = new THREE.Group();
  group.name = 'TelephoneWomanBody';
  const geometries: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // 1. Shoes (resting flat on y = 0.000)
  for (const side of [-1, 1] as const) {
    const shoe = createShoeMesh(side, materials.leatherShoe, track);
    shoe.position.set(side * 0.044, 0, -0.022);
    shoe.rotation.y = side * 0.04;
    group.add(shoe);
  }

  // 2. Continuous sculpted legs + stockinged feet (thigh y=0.61 smoothly down into the shoe vamp, zero ankle seam)
  for (const side of [-1, 1] as const) {
    const legGeo = track(
      createSculptedLimbGeometry(
        [
          { pos: [side * 0.046, 0.020, 0.064], rx: 0.020, rz: 0.011 }, // tucked cleanly inside toe box
          { pos: [side * 0.045, 0.038, 0.014], rx: 0.025, rz: 0.019 }, // curved instep exposed in shoe vamp
          { pos: [side * 0.044, 0.062, -0.015], rx: 0.027, rz: 0.028 }, // ankle-heel transition
          { pos: [side * 0.044, 0.095, -0.023], rx: 0.029, rz: 0.032 }, // ankle
          { pos: [side * 0.044, 0.145, -0.024], rx: 0.032, rz: 0.036 },
          { pos: [side * 0.043, 0.220, -0.027], rx: 0.041, rz: 0.045 },
          { pos: [side * 0.044, 0.305, -0.028], rx: 0.050, rz: 0.055 }, // calf peak
          { pos: [side * 0.044, 0.385, -0.019], rx: 0.046, rz: 0.049 },
          { pos: [side * 0.045, 0.455, -0.010], rx: 0.044, rz: 0.046 }, // knee
          { pos: [side * 0.050, 0.535, -0.006], rx: 0.054, rz: 0.058 },
          { pos: [side * 0.056, 0.610, -0.004], rx: 0.063, rz: 0.066 }, // hidden inside skirt
        ],
        26,
      ),
    );
    const legMesh = new THREE.Mesh(legGeo, materials.stockings);
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    group.add(legMesh);
  }

  // 3. Knee-length pencil skirt (y = 0.495 to 0.925)
  const skirtRings: LoftRing[] = [
    {
      y: 0.495,
      centerZ: -0.006,
      rx: 0.138,
      rz: 0.102,
      // Subtle center-back kick-slit indentation (theta near -PI/2 is -Z back)
      modulate: (theta, rx, rz) => {
        const back = Math.max(0, -Math.sin(theta));
        const slit = Math.pow(back, 22) * 0.008;
        return [Math.cos(theta) * rx, Math.sin(theta) * rz + slit];
      },
    },
    { y: 0.585, centerZ: -0.006, rx: 0.144, rz: 0.108 },
    { y: 0.700, centerZ: -0.006, rx: 0.151, rz: 0.114 },
    { y: 0.815, centerZ: -0.006, rx: 0.156, rz: 0.118 },
    { y: 0.895, centerZ: -0.004, rx: 0.138, rz: 0.102 },
    { y: 0.925, centerZ: -0.003, rx: 0.124, rz: 0.090 },
  ];
  const skirtGeo = track(createLoftedProfileGeometry(skirtRings, { radialSegments: 40 }));
  const skirtMesh = new THREE.Mesh(skirtGeo, materials.tweedSkirt);
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  group.add(skirtMesh);

  // 4. Tailored suit jacket torso (y = 0.855 to 1.345)
  const torsoRings: LoftRing[] = [
    {
      y: 0.855,
      centerZ: -0.002,
      rx: 0.158,
      rz: 0.116,
      // Slight rounded front placket overlap & center-back vent contour
      modulate: (theta, rx, rz) => {
        const front = Math.max(0, Math.sin(theta));
        const back = Math.max(0, -Math.sin(theta));
        const vent = Math.pow(back, 18) * 0.007;
        return [Math.cos(theta) * rx, Math.sin(theta) * (rz + front * 0.004) + vent];
      },
    },
    { y: 0.930, centerZ: -0.002, rx: 0.142, rz: 0.104 },
    { y: 1.015, centerZ: -0.002, rx: 0.124, rz: 0.092 },
    { y: 1.075, centerZ: -0.002, rx: 0.118, rz: 0.088 }, // tailored waist
    { y: 1.145, centerZ: 0.002, rx: 0.130, rz: 0.098 },
    {
      y: 1.215,
      centerZ: 0.006,
      rx: 0.142,
      rz: 0.108,
      // Subtle contoured bust forward projection & sculpted shoulder-blade back
      modulate: (theta, rx, rz) => {
        const front = Math.max(0, Math.sin(theta));
        const chestShape = Math.pow(front, 2.2) * 0.012;
        return [Math.cos(theta) * rx, Math.sin(theta) * (rz + chestShape)];
      },
    },
    { y: 1.280, centerZ: 0.002, rx: 0.154, rz: 0.094 },
    {
      y: 1.320,
      centerZ: -0.002,
      rx: 0.168,
      rz: 0.076,
      // Structured shoulder silhouette
      modulate: (theta, rx, rz) => {
        const shoulderLift = Math.pow(Math.abs(Math.cos(theta)), 1.5);
        return [Math.cos(theta) * (rx + shoulderLift * 0.006), Math.sin(theta) * rz];
      },
    },
    { y: 1.345, centerZ: -0.003, rx: 0.072, rz: 0.056 },
  ];
  const torsoGeo = track(createLoftedProfileGeometry(torsoRings, { radialSegments: 44 }));
  const torsoMesh = new THREE.Mesh(torsoGeo, materials.tweedSuit);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  group.add(torsoMesh);

  // Subtle front button placket strip & 5 dark suit buttons
  const placketGeo = track(new THREE.BoxGeometry(0.024, 0.34, 0.012));
  const placket = new THREE.Mesh(placketGeo, materials.tweedSuit);
  placket.position.set(0.002, 1.04, 0.095);
  placket.rotation.x = -0.04;
  group.add(placket);

  const buttonGeo = track(new THREE.CylinderGeometry(0.0082, 0.0082, 0.0055, 16));
  buttonGeo.rotateX(Math.PI * 0.5);
  const buttonSpots: Array<[number, number]> = [
    [1.195, 0.114],
    [1.125, 0.104],
    [1.055, 0.095],
    [0.985, 0.101],
    [0.915, 0.112],
  ];
  for (const [by, bz] of buttonSpots) {
    const btn = new THREE.Mesh(buttonGeo, materials.suitButton);
    btn.position.set(0, by, bz);
    btn.castShadow = true;
    group.add(btn);
  }

  // Golden bee brooch on character's left chest (+X)
  const bee = createBeeBrooch(materials.goldBrooch, track);
  bee.position.set(0.082, 1.242, 0.096);
  bee.rotation.set(-0.22, 0.42, -0.35);
  group.add(bee);

  // 5. Crisp cream blouse collar + dark throat V
  const collar = createBlouseCollar(materials.blouseCollar, materials.throatShadow, track);
  group.add(collar);

  // 6. Long slender human neck (embedded smoothly from collar y=1.32 into phone socket y=1.478)
  const neckGeo = track(
    createLoftedProfileGeometry(
      [
        { y: 1.318, centerZ: -0.004, rx: 0.046, rz: 0.042 },
        { y: 1.345, centerZ: -0.003, rx: 0.036, rz: 0.037 },
        { y: 1.385, centerZ: -0.002, rx: 0.032, rz: 0.034 },
        { y: 1.430, centerZ: -0.002, rx: 0.031, rz: 0.033 },
        { y: 1.478, centerZ: -0.002, rx: 0.032, rz: 0.034 },
      ],
      { radialSegments: 28 },
    ),
  );
  const neckMesh = new THREE.Mesh(neckGeo, materials.skin);
  neckMesh.castShadow = true;
  neckMesh.receiveShadow = true;
  group.add(neckMesh);

  // Pearl necklace resting around neck base
  const pearlGeo = track(new THREE.SphereGeometry(0.0046, 12, 10));
  const pearlCount = 26;
  const pearlInst = new THREE.InstancedMesh(pearlGeo, materials.pearl, pearlCount);
  pearlInst.castShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < pearlCount; i++) {
    const a = (i / pearlCount) * Math.PI * 2;
    const frontFactor = Math.max(0, Math.sin(a));
    const px = Math.cos(a) * 0.039;
    const pz = -0.003 + Math.sin(a) * 0.041;
    const py = 1.351 - frontFactor * 0.011;
    dummy.position.set(px, py, pz);
    dummy.updateMatrix();
    pearlInst.setMatrixAt(i, dummy.matrix);
  }
  pearlInst.instanceMatrix.needsUpdate = true;
  group.add(pearlInst);

  // 7. Tailored suit sleeves (smooth shoulder transition -> elbow -> tailored cuff opening)
  for (const side of [-1, 1] as const) {
    const sleeveGeo = track(
      createSculptedLimbGeometry(
        [
          { pos: [side * 0.122, 1.288, -0.003], rx: 0.052, rz: 0.054 },
          { pos: [side * 0.162, 1.268, -0.005], rx: 0.048, rz: 0.050 },
          { pos: [side * 0.174, 1.215, -0.010], rx: 0.045, rz: 0.046 },
          { pos: [side * 0.175, 1.135, -0.016], rx: 0.042, rz: 0.043 },
          { pos: [side * 0.166, 1.052, -0.016], rx: 0.039, rz: 0.040 }, // elbow
          { pos: [side * 0.138, 0.985, 0.025], rx: 0.036, rz: 0.038 },
          { pos: [side * 0.095, 0.922, 0.080], rx: 0.033, rz: 0.034 },
          { pos: [side * 0.058, 0.878, 0.114], rx: 0.030, rz: 0.029 }, // sleeve cuff aligned to wrist
        ],
        22,
      ),
    );
    const sleeveMesh = new THREE.Mesh(sleeveGeo, materials.tweedSuit);
    sleeveMesh.castShadow = true;
    sleeveMesh.receiveShadow = true;
    group.add(sleeveMesh);
  }

  // 8. Continuous wrists & sculpted clasped hands resting gracefully in front
  const claspedHands = createClaspedHands(materials.skin, track);
  group.add(claspedHands);

  // Head pivot at top of neck where TelephoneHead mounts cleanly
  const headPivot = new THREE.Group();
  headPivot.name = 'HeadPivot';
  headPivot.position.set(0, 1.455, -0.002);
  group.add(headPivot);

  return {
    group,
    neckTopAnchor: new THREE.Vector3(0, 1.455, -0.002),
    headPivot,
    dispose() {
      for (const g of geometries) g.dispose();
    },
  };
}
