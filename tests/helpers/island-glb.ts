/**
 * Loads the real island model (public/models/silicon-dreams-v1.glb) in Node, so tests and measurements run
 * against the shipped triangles rather than a hand-made stand-in.
 *
 * The browser decodes Draco in a Web Worker. Here the same worker body from three's DRACOLoader runs in a
 * `node:vm` context next to the bundled asm.js decoder (public/draco/draco_decoder.js). Textures are never
 * read: geometry and node names are all collision and spatial checks need.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import * as THREE from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const root = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url));

interface FakeWorker { onmessage: (e: { data: unknown }) => void }
let worker: (FakeWorker & { reply?: (m: { type: string; id: number; geometry?: unknown; error?: string }) => void }) | null = null;

function dracoWorker(): FakeWorker & { reply?: (m: { type: string; id: number; geometry?: unknown; error?: string }) => void } {
  if (worker) return worker;
  const require = createRequire(import.meta.url);
  const loaderSrc = readFileSync(require.resolve('three/examples/jsm/loaders/DRACOLoader.js'), 'utf8');
  const start = loaderSrc.indexOf('function DRACOWorker()');
  if (start < 0) throw new Error('DRACOWorker not found in three/examples/jsm/loaders/DRACOLoader.js');
  const end = loaderSrc.indexOf('\nexport', start);
  const fn = loaderSrc.slice(start, end < 0 ? undefined : end);
  const body = fn.substring(fn.indexOf('{') + 1, fn.lastIndexOf('}'));
  const ctx: Record<string, unknown> = { console, Promise, Int8Array, Uint8Array, Float32Array, Uint16Array, Uint32Array, Int16Array, Int32Array, ArrayBuffer, WebAssembly: undefined };
  const w = ctx as unknown as FakeWorker & { reply?: (m: { type: string; id: number; geometry?: unknown; error?: string }) => void };
  ctx.postMessage = (m: { type: string; id: number; geometry?: unknown; error?: string }) => w.reply?.(m);
  ctx.self = ctx; // the worker resolves typed-array constructors by name on `self`
  vm.createContext(ctx);
  vm.runInContext(readFileSync(root('public/draco/draco_decoder.js'), 'utf8'), ctx);
  vm.runInContext(body, ctx);
  w.onmessage({ data: { type: 'init', decoderConfig: {} } });
  worker = w;
  return w;
}

/** DRACOLoader that decodes in-process instead of in a Worker. */
class NodeDracoLoader extends DRACOLoader {
  private queue: Promise<unknown> = Promise.resolve();
  private next = 1;
  /** The browser loader fetches its decoder here; in Node it is read from disk on first decode instead. */
  override preload(): this { return this; }
  override decodeGeometry(buffer: ArrayBuffer, taskConfig: object): Promise<THREE.BufferGeometry> {
    const w = dracoWorker();
    const run = () => new Promise<THREE.BufferGeometry>((resolve, reject) => {
      const id = this.next++;
      w.reply = (m) => {
        if (m.id !== id) return;
        if (m.type === 'error') reject(new Error(m.error));
        else resolve((this as unknown as { _createGeometry(g: unknown): THREE.BufferGeometry })._createGeometry(m.geometry));
      };
      w.onmessage({ data: { type: 'decode', id, taskConfig, buffer } });
    });
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }
}

const cache = new Map<string, Promise<GLTF>>();

/** Any GLB under apps/web-three, parsed once per test process. Callers must not mutate the shared scene. */
export function loadGlb(relPath: string): Promise<GLTF> {
  const hit = cache.get(relPath);
  if (hit) return hit;
  const bytes = readFileSync(root(relPath));
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const loader = new GLTFLoader().setDRACOLoader(new NodeDracoLoader());
  // Geometry only: every texture resolves to an empty placeholder without touching image decoders.
  loader.register(() => ({ name: 'node-no-textures', loadTexture: () => Promise.resolve(new THREE.Texture()) }) as never);
  const p = loader.parseAsync(data, '');
  cache.set(relPath, p);
  return p;
}

/** The island model as shipped (public/models/silicon-dreams-v1.glb). */
export function loadIslandGltf(): Promise<GLTF> {
  return loadGlb('public/models/silicon-dreams-v1.glb');
}
