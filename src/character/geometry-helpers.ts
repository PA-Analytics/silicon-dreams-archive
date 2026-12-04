import * as THREE from 'three/webgpu';

export interface LoftRing {
  y: number;
  centerX?: number;
  centerZ?: number;
  rx: number;
  rz: number;
  /** Optional radial modulation (e.g., waist seam, lapel slit, calf contour). */
  modulate?: (theta: number, rx: number, rz: number) => [number, number];
}

export interface LoftOptions {
  radialSegments?: number;
  capBottom?: boolean;
  capTop?: boolean;
}

/**
 * Builds a closed or open organic lofted mesh from vertical cross-section rings.
 * Winding is outward CCW. UV.u wraps around circumference, UV.v runs bottom to top.
 */
export function createLoftedProfileGeometry(
  rings: LoftRing[],
  options: LoftOptions = {},
): THREE.BufferGeometry {
  const radSegs = options.radialSegments ?? 32;
  const capBottom = options.capBottom ?? true;
  const capTop = options.capTop ?? true;
  const ringCount = rings.length;
  const cols = radSegs + 1;

  const sideVertCount = ringCount * cols;
  const capVertCount = (capBottom ? 1 + cols : 0) + (capTop ? 1 + cols : 0);
  const totalVerts = sideVertCount + capVertCount;

  const sideTris = (ringCount - 1) * radSegs * 2;
  const capTris = (capBottom ? radSegs : 0) + (capTop ? radSegs : 0);
  const totalIndices = (sideTris + capTris) * 3;

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = totalVerts > 65534 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

  let vOffset = 0;
  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const cx = ring.centerX ?? 0;
    const cz = ring.centerZ ?? 0;
    const vCoord = ringCount > 1 ? r / (ringCount - 1) : 0;

    for (let s = 0; s <= radSegs; s++) {
      const uCoord = s / radSegs;
      const theta = uCoord * Math.PI * 2;
      let px = Math.cos(theta) * ring.rx;
      let pz = Math.sin(theta) * ring.rz;
      if (ring.modulate) {
        [px, pz] = ring.modulate(theta, ring.rx, ring.rz);
      }
      positions[vOffset * 3] = cx + px;
      positions[vOffset * 3 + 1] = ring.y;
      positions[vOffset * 3 + 2] = cz + pz;
      uvs[vOffset * 2] = uCoord;
      uvs[vOffset * 2 + 1] = vCoord;
      vOffset++;
    }
  }

  let iOffset = 0;
  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < radSegs; s++) {
      const a = r * cols + s;
      const b = (r + 1) * cols + s;
      const c = (r + 1) * cols + (s + 1);
      const d = r * cols + (s + 1);

      // Outward CCW winding when theta increases from +X toward +Z:
      // Cross((b - a), (d - a)) = (+Y) x (+Z) = +X (outward)
      indices[iOffset++] = a;
      indices[iOffset++] = b;
      indices[iOffset++] = d;

      indices[iOffset++] = d;
      indices[iOffset++] = b;
      indices[iOffset++] = c;
    }
  }

  const emitCap = (ringIdx: number, isTop: boolean) => {
    const ring = rings[ringIdx];
    const cx = ring.centerX ?? 0;
    const cz = ring.centerZ ?? 0;
    const centerIdx = vOffset++;
    positions[centerIdx * 3] = cx;
    positions[centerIdx * 3 + 1] = ring.y;
    positions[centerIdx * 3 + 2] = cz;
    uvs[centerIdx * 2] = 0.5;
    uvs[centerIdx * 2 + 1] = isTop ? 1 : 0;

    const rimStart = vOffset;
    for (let s = 0; s <= radSegs; s++) {
      const srcIdx = ringIdx * cols + s;
      positions[vOffset * 3] = positions[srcIdx * 3];
      positions[vOffset * 3 + 1] = positions[srcIdx * 3 + 1];
      positions[vOffset * 3 + 2] = positions[srcIdx * 3 + 2];
      uvs[vOffset * 2] = s / radSegs;
      uvs[vOffset * 2 + 1] = isTop ? 1 : 0;
      vOffset++;
    }

    for (let s = 0; s < radSegs; s++) {
      const curr = rimStart + s;
      const next = rimStart + s + 1;
      if (isTop) {
        indices[iOffset++] = centerIdx;
        indices[iOffset++] = next;
        indices[iOffset++] = curr;
      } else {
        indices[iOffset++] = centerIdx;
        indices[iOffset++] = curr;
        indices[iOffset++] = next;
      }
    }
  };

  if (capBottom) emitCap(0, false);
  if (capTop) emitCap(ringCount - 1, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a smooth beveled rounded-rectangle box centered at the origin,
 * with corners rounded in XY and chamfered along Z.
 */
export function createRoundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  cornerRadius: number,
  bevelSize: number,
  curveSegments = 8,
): THREE.BufferGeometry {
  const hw = Math.max(0.001, width * 0.5 - bevelSize);
  const hh = Math.max(0.001, height * 0.5 - bevelSize);
  const r = Math.min(cornerRadius, hw * 0.9, hh * 0.9);
  const extrudeDepth = Math.max(0.001, depth - bevelSize * 2);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: bevelSize > 0,
    bevelSegments: 4,
    steps: 1,
    bevelSize,
    bevelThickness: bevelSize,
    curveSegments,
  });
  geo.translate(0, 0, -extrudeDepth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sweeps a circular cord cross-section along a helical path wrapped around a smooth 3D spine curve,
 * using rotation-minimizing parallel transport frames (no gimbal flip).
 */
export function createCoiledCordGeometry(
  spine: THREE.Curve<THREE.Vector3>,
  cordRadius: number,
  coilRadius: number,
  coilTurns: number,
  spineSamples = 260,
  radialSegments = 10,
): THREE.BufferGeometry {
  const pts = spine.getSpacedPoints(spineSamples);
  const nPts = pts.length;

  // Parallel-transport frame along the spine to place helical coils cleanly
  const tangents: THREE.Vector3[] = new Array(nPts);
  const normals: THREE.Vector3[] = new Array(nPts);
  const binormals: THREE.Vector3[] = new Array(nPts);

  for (let i = 0; i < nPts; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(nPts - 1, i + 1)];
    tangents[i] = new THREE.Vector3().subVectors(next, prev).normalize();
  }

  const seed = Math.abs(tangents[0].x) < 0.85 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  normals[0] = new THREE.Vector3().crossVectors(tangents[0], seed).normalize();
  binormals[0] = new THREE.Vector3().crossVectors(tangents[0], normals[0]).normalize();

  const rotQ = new THREE.Quaternion();
  for (let i = 1; i < nPts; i++) {
    rotQ.setFromUnitVectors(tangents[i - 1], tangents[i]);
    normals[i] = normals[i - 1].clone().applyQuaternion(rotQ).normalize();
    // Re-orthogonalize against tangent[i]
    normals[i].addScaledVector(tangents[i], -normals[i].dot(tangents[i])).normalize();
    binormals[i] = new THREE.Vector3().crossVectors(tangents[i], normals[i]).normalize();
  }

  // Build helical centerline points with smooth taper-in/out at both ends (first/last 7% straight tail)
  const helixPts: THREE.Vector3[] = new Array(nPts);
  for (let i = 0; i < nPts; i++) {
    const t = i / (nPts - 1);
    const env = Math.min(1, t / 0.08, (1 - t) / 0.08);
    const smoothEnv = env * env * (3 - 2 * env);
    const angle = t * coilTurns * Math.PI * 2;
    const rad = coilRadius * smoothEnv;
    helixPts[i] = pts[i]
      .clone()
      .addScaledVector(normals[i], Math.cos(angle) * rad)
      .addScaledVector(binormals[i], Math.sin(angle) * rad);
  }

  const helixCurve = new THREE.CatmullRomCurve3(helixPts, false, 'centripetal', 0.2);
  const geo = new THREE.TubeGeometry(helixCurve, spineSamples, cordRadius, radialSegments, false);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a sculpted limb tube along a 3D spine with explicit radius-X and radius-Z per station.
 */
export function createSculptedLimbGeometry(
  stations: Array<{ pos: [number, number, number]; rx: number; rz: number }>,
  radialSegments = 20,
): THREE.BufferGeometry {
  const nStations = stations.length;
  const cols = radialSegments + 1;
  const totalVerts = nStations * cols + 2 * (1 + cols);
  const totalTris = (nStations - 1) * radialSegments * 2 + 2 * radialSegments;

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint16Array(totalTris * 3);

  const centers = stations.map((s) => new THREE.Vector3(...s.pos));
  const tangents: THREE.Vector3[] = new Array(nStations);
  const normals: THREE.Vector3[] = new Array(nStations);
  const binormals: THREE.Vector3[] = new Array(nStations);

  for (let i = 0; i < nStations; i++) {
    const prev = centers[Math.max(0, i - 1)];
    const next = centers[Math.min(nStations - 1, i + 1)];
    tangents[i] = new THREE.Vector3().subVectors(next, prev).normalize();
  }

  const refAxis = Math.abs(tangents[0].z) < 0.85 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  normals[0] = new THREE.Vector3().crossVectors(refAxis, tangents[0]).normalize();
  binormals[0] = new THREE.Vector3().crossVectors(tangents[0], normals[0]).normalize();

  const q = new THREE.Quaternion();
  for (let i = 1; i < nStations; i++) {
    q.setFromUnitVectors(tangents[i - 1], tangents[i]);
    normals[i] = normals[i - 1].clone().applyQuaternion(q).normalize();
    normals[i].addScaledVector(tangents[i], -normals[i].dot(tangents[i])).normalize();
    binormals[i] = new THREE.Vector3().crossVectors(tangents[i], normals[i]).normalize();
  }

  let vOffset = 0;
  for (let i = 0; i < nStations; i++) {
    const c = centers[i];
    const { rx, rz } = stations[i];
    const v = i / (nStations - 1);
    for (let s = 0; s <= radialSegments; s++) {
      const u = s / radialSegments;
      const theta = u * Math.PI * 2;
      const px = c.x + normals[i].x * Math.cos(theta) * rx + binormals[i].x * Math.sin(theta) * rz;
      const py = c.y + normals[i].y * Math.cos(theta) * rx + binormals[i].y * Math.sin(theta) * rz;
      const pz = c.z + normals[i].z * Math.cos(theta) * rx + binormals[i].z * Math.sin(theta) * rz;
      positions[vOffset * 3] = px;
      positions[vOffset * 3 + 1] = py;
      positions[vOffset * 3 + 2] = pz;
      uvs[vOffset * 2] = u;
      uvs[vOffset * 2 + 1] = v;
      vOffset++;
    }
  }

  let iOffset = 0;
  for (let i = 0; i < nStations - 1; i++) {
    for (let s = 0; s < radialSegments; s++) {
      const a = i * cols + s;
      const b = (i + 1) * cols + s;
      const c = (i + 1) * cols + (s + 1);
      const d = i * cols + (s + 1);
      indices[iOffset++] = a;
      indices[iOffset++] = d;
      indices[iOffset++] = b;
      indices[iOffset++] = d;
      indices[iOffset++] = c;
      indices[iOffset++] = b;
    }
  }

  const capEnd = (stationIdx: number, isEnd: boolean) => {
    const center = centers[stationIdx];
    const cIdx = vOffset++;
    positions[cIdx * 3] = center.x;
    positions[cIdx * 3 + 1] = center.y;
    positions[cIdx * 3 + 2] = center.z;
    uvs[cIdx * 2] = 0.5;
    uvs[cIdx * 2 + 1] = isEnd ? 1 : 0;

    const rim = vOffset;
    for (let s = 0; s <= radialSegments; s++) {
      const src = stationIdx * cols + s;
      positions[vOffset * 3] = positions[src * 3];
      positions[vOffset * 3 + 1] = positions[src * 3 + 1];
      positions[vOffset * 3 + 2] = positions[src * 3 + 2];
      uvs[vOffset * 2] = s / radialSegments;
      uvs[vOffset * 2 + 1] = isEnd ? 1 : 0;
      vOffset++;
    }

    for (let s = 0; s < radialSegments; s++) {
      const curr = rim + s;
      const next = rim + s + 1;
      if (isEnd) {
        indices[iOffset++] = cIdx;
        indices[iOffset++] = next;
        indices[iOffset++] = curr;
      } else {
        indices[iOffset++] = cIdx;
        indices[iOffset++] = curr;
        indices[iOffset++] = next;
      }
    }
  };

  capEnd(0, false);
  capEnd(nStations - 1, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  return geo;
}
