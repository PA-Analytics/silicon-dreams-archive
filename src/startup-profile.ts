import type { WebGPURenderer } from 'three/webgpu';
import { NodeBuilder } from "three/webgpu";
interface ProfileBuilder {
  build: () => ProfileBuilder;
  material?: { name: string; type: string };
  object?: { name: string };
  nodes: Set<unknown>;
}


interface ProfileDevice {
  createShaderModule: (descriptor: { code: string }) => unknown;
  createRenderPipeline: (descriptor: unknown) => unknown;
  createRenderPipelineAsync: (descriptor: unknown) => Promise<unknown>;
}


/** Opt-in startup diagnostics; no GPU hooks remain installed after the first frame. */
export function profileStartup(renderer: WebGPURenderer) {
  const device = (renderer.backend as unknown as { device?: ProfileDevice }).device;
  const stages: Record<string, { ms: number; pipelines: number; shaderBytes: number; pipelineApiMs: number }> = {};
  const builders: Array<{ name: string; ms: number; nodes: number }> = [];
  const builderPrototype = NodeBuilder.prototype as unknown as ProfileBuilder;
  const build = builderPrototype.build;
  builderPrototype.build = function () {
    const start = performance.now();
    try { return build.call(this); }
    finally { builders.push({ name: this.material?.name || this.object?.name || this.material?.type || 'unknown', ms: performance.now() - start, nodes: this.nodes.size }); }
  };
  let stage = 'setup';
  let started = performance.now();
  const entry = () => stages[stage] ??= { ms: 0, pipelines: 0, shaderBytes: 0, pipelineApiMs: 0 };
  const createShader = device?.createShaderModule;
  const createPipeline = device?.createRenderPipeline;
  const createPipelineAsync = device?.createRenderPipelineAsync;
  if (device && createShader && createPipeline && createPipelineAsync) {
    device.createShaderModule = function (descriptor) {
      entry().shaderBytes += descriptor.code.length;
      return createShader.call(this, descriptor);
    };
    device.createRenderPipeline = function (descriptor) {
      entry().pipelines++;
      const start = performance.now();
      const pipeline = createPipeline.call(this, descriptor);
      entry().pipelineApiMs += performance.now() - start;
      return pipeline;
    };
    device.createRenderPipelineAsync = function (descriptor) {
      entry().pipelines++;
      return createPipelineAsync.call(this, descriptor);
    };
  }
  const next = (name: string) => {
    entry().ms += performance.now() - started;
    stage = name;
    started = performance.now();
  };
  return {
    next,
    finish() {
      next('done');
      if (device && createShader && createPipeline && createPipelineAsync) {
        device.createShaderModule = createShader;
        device.createRenderPipeline = createPipeline;
        device.createRenderPipelineAsync = createPipelineAsync;
      }
      builderPrototype.build = build;
      performance.mark('silicon-startup', { detail: { ...stages, builders } });
      console.info('[startup]', JSON.stringify(stages));
    },
  };
}
