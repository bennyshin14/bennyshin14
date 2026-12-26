import type { ErrorCode } from '../lib/errors'

export type Backend = 'webgpu' | 'wasm'
export type Phase = 'downloading' | 'starting' | 'colorizing'

/** `id` identifies the photo, so late replies about a replaced photo can be ignored. */
export type Request =
  | { type: 'open'; id: number; file: File; allowGpu: boolean }
  | { type: 'render'; id: number; intensity: number }
  | { type: 'export'; id: number; intensity: number }

export type Reply =
  | {
      type: 'opened'
      id: number
      width: number
      height: number
      /** Size before downscaling, when the photo was above the limit. */
      original: { width: number; height: number } | null
      preview: ImageBitmap
    }
  | { type: 'phase'; id: number; phase: Phase; loaded: number }
  /** Sent when the WebGPU self-test starts and ends. */
  | { type: 'gpu-check'; active: boolean }
  | { type: 'frame'; id: number; preview: ImageBitmap }
  | { type: 'done'; id: number; backend: Backend; ms: number }
  | { type: 'exported'; id: number; blob: Blob }
  | { type: 'error'; id: number; code: ErrorCode; detail: string }
