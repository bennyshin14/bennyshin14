import type { InferenceSession } from 'onnxruntime-web'
import sampleUrl from '../assets/sample-before.webp?url'
import { fixFloat16Overflow } from '../lib/float16'
import { buildModelInput, extractL, MODEL_SIZE } from '../lib/pipeline'
import { matchesExpected } from '../lib/selftest'
import type { Backend } from './protocol'

type Ort = typeof import('onnxruntime-web')

export interface Engine {
  backend: Backend
  run(input: Float32Array): Promise<Float32Array>
}

/** The weights are float16, which WebGPU only supports with the shader-f16 feature. */
async function hasWebGpu(): Promise<boolean> {
  try {
    const adapter = await navigator.gpu?.requestAdapter()
    return adapter?.features.has('shader-f16') ?? false
  } catch {
    return false
  }
}

/** The WebGPU runtime is twice the size of the plain one, so each loads only when used. */
async function loadRuntime(backend: Backend): Promise<Ort> {
  let ort: Ort
  if (backend === 'webgpu') {
    const [runtime, mjs, wasm] = await Promise.all([
      import('onnxruntime-web/webgpu'),
      import('onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'),
      import('onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'),
    ])
    ort = runtime as unknown as Ort
    ort.env.wasm.wasmPaths = { mjs: mjs.default, wasm: wasm.default }
  } else {
    const [runtime, mjs, wasm] = await Promise.all([
      import('onnxruntime-web/wasm'),
      import('onnxruntime-web/ort-wasm-simd-threaded.mjs?url'),
      import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url'),
    ])
    ort = runtime as unknown as Ort
    ort.env.wasm.wasmPaths = { mjs: mjs.default, wasm: wasm.default }
  }
  // Threads need cross-origin isolation (see the headers in vite.config.ts).
  ort.env.wasm.numThreads = self.crossOriginIsolated
    ? Math.min(8, navigator.hardwareConcurrency || 1)
    : 1
  ort.env.logLevel = 'error'
  return ort
}

async function createEngine(ort: Ort, backend: Backend, model: Uint8Array): Promise<Engine> {
  const session: InferenceSession = await ort.InferenceSession.create(model, {
    executionProviders: [backend],
    // On WASM, the higher levels need about 260 MB more memory for very little speed.
    graphOptimizationLevel: backend === 'wasm' ? 'basic' : 'all',
    logSeverityLevel: 3,
  })
  return {
    backend,
    async run(input) {
      const tensor = new ort.Tensor('float32', input, [1, 3, MODEL_SIZE, MODEL_SIZE])
      const results = await session.run({ [session.inputNames[0]]: tensor })
      const output = results[session.outputNames[0]]
      const ab = (await output.getData()) as Float32Array
      // Copy, because the data can live in memory that the next run reuses.
      const copy = new Float32Array(ab)
      tensor.dispose()
      output.dispose()
      return copy
    },
  }
}

/** Colorizes the bundled sample photo and checks the result against a known-good one. */
async function passesSelfTest(engine: Engine): Promise<boolean> {
  const response = await fetch(sampleUrl)
  const bitmap = await createImageBitmap(await response.blob())
  const { width, height } = bitmap
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  if (!ctx) return false
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const L = extractL(ctx.getImageData(0, 0, width, height).data)
  return matchesExpected(await engine.run(buildModelInput(L, width, height)))
}

async function startWebGpu(ort: Ort, model: Uint8Array): Promise<Engine> {
  const engine = await createEngine(ort, 'webgpu', fixFloat16Overflow(model))
  if (!(await passesSelfTest(engine))) throw new Error('Self-test gave wrong colors')
  return engine
}

/**
 * Uses WebGPU if this device can, and otherwise WASM. Some GPUs run the model without
 * an error but with wrong colors, so WebGPU has to pass a self-test first.
 *
 * `onGpuCheck` brackets that test, so the page can stop this worker if it hangs. A timer
 * in here would not do: a stuck GPU runtime can block the whole worker.
 */
export async function startEngine(
  model: Uint8Array,
  allowGpu: boolean,
  onGpuCheck: (active: boolean) => void,
): Promise<Engine> {
  if (allowGpu && (await hasWebGpu())) {
    try {
      const ort = await loadRuntime('webgpu')
      onGpuCheck(true)
      return await startWebGpu(ort, model)
    } catch (error) {
      console.info('WebGPU is not usable here, using WASM instead.', error)
    } finally {
      onGpuCheck(false)
    }
  }
  return createEngine(await loadRuntime('wasm'), 'wasm', model)
}
