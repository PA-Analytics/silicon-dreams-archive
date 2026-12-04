import * as THREE from 'three/webgpu';
import { color, dot, float, max, mix, positionWorld, pow, smoothstep, vec3 } from 'three/tsl';
import { SUBJECTS } from './records.ts';

export interface ArchiveRoom {
  group: THREE.Group;
  tubeMaterial: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function canvasTexture(
  size: [number, number],
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size[0];
  canvas.height = size[1];
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size[0], size[1]);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Deterministic noise so the room looks the same on every load.
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * A dim late-90s records room: worn carpet, a papered back wall with a dark wainscot, a strip
 * light, and one brass inventory plate per subject. The wall is single-sided on purpose: the
 * rear camera views sit behind it and must see through it.
 */
export function createArchiveRoom(): ArchiveRoom {
  const group = new THREE.Group();
  group.name = 'ArchiveRoom';
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const carpetTex = track(
    canvasTexture([512, 512], (ctx, w, h) => {
      ctx.fillStyle = '#3b332a';
      ctx.fillRect(0, 0, w, h);
      const r = rng(7);
      for (let i = 0; i < 26000; i++) {
        const v = 34 + Math.floor(r() * 46);
        ctx.fillStyle = `rgba(${v + 14},${v + 6},${v - 4},${0.18 + r() * 0.3})`;
        ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
      }
      for (let i = 0; i < 14; i++) {
        const g = ctx.createRadialGradient(r() * w, r() * h, 2, r() * w, r() * h, 60 + r() * 90);
        g.addColorStop(0, 'rgba(20,16,12,0.22)');
        g.addColorStop(1, 'rgba(20,16,12,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }),
  );
  carpetTex.wrapS = carpetTex.wrapT = THREE.RepeatWrapping;
  carpetTex.repeat.set(7, 7);
  const floorMat = track(new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 0.96, metalness: 0 }));
  const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(26, 26)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  const wallTex = track(
    canvasTexture([512, 512], (ctx, w, h) => {
      ctx.fillStyle = '#6a5f4b';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 16) {
        ctx.fillStyle = x % 32 === 0 ? 'rgba(40,34,24,0.16)' : 'rgba(150,136,104,0.10)';
        ctx.fillRect(x, 0, 6, h);
      }
      const r = rng(21);
      for (let i = 0; i < 9; i++) {
        const cx = r() * w;
        const g = ctx.createLinearGradient(cx, 0, cx, h);
        g.addColorStop(0, 'rgba(34,28,18,0.30)');
        g.addColorStop(0.6 + r() * 0.3, 'rgba(34,28,18,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - 14 - r() * 20, 0, 28 + r() * 40, h);
      }
    }),
  );
  wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
  wallTex.repeat.set(7, 1.6);
  const wallMat = track(new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92, side: THREE.FrontSide }));
  const wall = new THREE.Mesh(track(new THREE.PlaneGeometry(16, 3.6)), wallMat);
  wall.position.set(0, 1.0 + 1.8, -2.6);
  wall.receiveShadow = true;
  group.add(wall);

  const panelMat = track(new THREE.MeshStandardMaterial({ color: 0x2a231b, roughness: 0.7, side: THREE.FrontSide }));
  const wainscot = new THREE.Mesh(track(new THREE.PlaneGeometry(16, 1.0)), panelMat);
  wainscot.position.set(0, 0.5, -2.595);
  wainscot.receiveShadow = true;
  group.add(wainscot);
  const railGeo = track(new THREE.BoxGeometry(16, 0.06, 0.04));
  const rail = new THREE.Mesh(railGeo, panelMat);
  rail.position.set(0, 1.02, -2.575);
  group.add(rail);
  const skirting = new THREE.Mesh(railGeo, panelMat);
  skirting.scale.set(1, 1.6, 1);
  skirting.position.set(0, 0.05, -2.575);
  group.add(skirting);

  // Strip light: one dim fluorescent fitting above and behind the camera line.
  const tubeMaterial = track(
    new THREE.MeshStandardMaterial({ color: 0x9a9a88, emissive: 0xdfe6cf, emissiveIntensity: 1.6, roughness: 0.5 }),
  );
  const housingMat = track(new THREE.MeshStandardMaterial({ color: 0x4b463c, roughness: 0.6, metalness: 0.4 }));
  const tubeGeo = track(new THREE.BoxGeometry(2.4, 0.03, 0.05));
  const housingGeo = track(new THREE.BoxGeometry(2.6, 0.05, 0.3));
  for (const x of [-2.1, 1.9]) {
    const housing = new THREE.Mesh(housingGeo, housingMat);
    housing.position.set(x, 3.55, -1.2);
    group.add(housing);
    for (const dz of [-0.07, 0.07]) {
      const tube = new THREE.Mesh(tubeGeo, tubeMaterial);
      tube.position.set(x, 3.51, -1.2 + dz);
      group.add(tube);
    }
  }

  // Inventory plates on the floor in front of each subject.
  const plateGeo = track(new THREE.BoxGeometry(0.34, 0.008, 0.11));
  for (const subject of SUBJECTS) {
    const tex = track(
      canvasTexture([256, 84], (ctx, w, h) => {
        ctx.fillStyle = '#7a6230';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(30,22,8,0.75)';
        ctx.lineWidth = 3;
        ctx.strokeRect(5, 5, w - 10, h - 10);
        ctx.fillStyle = 'rgba(24,17,6,0.9)';
        ctx.font = 'bold 30px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(subject.code, w / 2, h / 2 + 2);
      }),
    );
    const mat = track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.75 }));
    const side = track(new THREE.MeshStandardMaterial({ color: 0x4d3d1c, roughness: 0.5, metalness: 0.75 }));
    const plate = new THREE.Mesh(plateGeo, [side, side, mat, side, side, side]);
    plate.position.set(subject.x, 0.005, subject.id === 'seraph' ? 1.35 : 0.72);
    plate.receiveShadow = true;
    group.add(plate);
  }

  return {
    group,
    tubeMaterial,
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}

/** Dim warm office bounce for metal/plastic reflections: dark floor, tobacco walls, one cold strip-light lobe. */
export function createArchiveEnvironment(renderer: THREE.WebGPURenderer): THREE.Texture {
  const envScene = new THREE.Scene();
  const dir = positionWorld.normalize();
  const base = mix(color(0.05, 0.04, 0.03), color(0.2, 0.17, 0.12), smoothstep(float(-0.35), float(0.55), dir.y));
  const strip = pow(max(float(0.0), dot(dir, vec3(-0.2, 0.86, 0.35).normalize())), float(10.0)).mul(1.5);
  const warm = pow(max(float(0.0), dot(dir, vec3(0.5, 0.2, 0.8).normalize())), float(5.0)).mul(0.35);
  const envMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  envMat.colorNode = base.add(color(0.86, 0.92, 0.8).mul(strip)).add(color(1.0, 0.8, 0.55).mul(warm));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), envMat);
  envScene.add(dome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.04);
  dome.geometry.dispose();
  envMat.dispose();
  pmrem.dispose();
  return rt.texture;
}
