import { toAppError } from '../lib/errors'
import type { ErrorCode } from '../lib/errors'
import { fitWithin, MAX_SIDE } from '../lib/files'
import { loadModel } from '../lib/model'
import { buildModelInput, colorizeRows, extractL } from '../lib/pipeline'
import { startEngine } from './engine'
import type { Engine } from './engine'
import type { Phase, Reply, Request } from './protocol'

const scope = self as unknown as {
  postMessage(message: Reply, transfer?: Transferable[]): void
  onmessage: ((event: MessageEvent<Request>) => void) | null
}

/** On-screen copy. Large enough to look sharp, small enough to redraw while dragging. */
const PREVIEW_SIDE = 1600
/** Rows handled at once, so full-size work never needs a second full-size buffer. */
const STRIP = 256

interface Photo {
  id: number
  canvas: OffscreenCanvas
  preview: ImageData
  ab: Float32Array | null
}

let photo: Photo | null = null
let engine: Engine | null = null
/** Inference runs one at a time. */
let queue: Promise<void> = Promise.resolve()

const isCurrent = (id: number) => photo?.id === id

function context(canvas: OffscreenCanvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas allocation failed')
  return ctx
}

function draw(source: CanvasImageSource, width: number, height: number): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = context(canvas)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, width, height)
  return canvas
}

function fail(id: number, error: unknown, fallback: ErrorCode) {
  const { code, message } = toAppError(error, fallback)
  scope.postMessage({ type: 'error', id, code, detail: message })
}

async function open(id: number, file: File, allowGpu: boolean) {
  try {
    // 'from-image' applies the EXIF rotation.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const size = fitWithin(bitmap.width, bitmap.height, MAX_SIDE)
    const original =
      size.width === bitmap.width && size.height === bitmap.height
        ? null
        : { width: bitmap.width, height: bitmap.height }
    const canvas = draw(bitmap, size.width, size.height)
    bitmap.close()

    const small = fitWithin(size.width, size.height, PREVIEW_SIDE)
    const previewCanvas = draw(canvas, small.width, small.height)
    const preview = context(previewCanvas).getImageData(0, 0, small.width, small.height)
    if (photo && photo.id > id) return // A newer photo finished decoding first.
    photo = { id, canvas, preview, ab: null }
    const image = previewCanvas.transferToImageBitmap()
    scope.postMessage({ type: 'opened', id, ...size, original, preview: image }, [image])
  } catch (error) {
    fail(id, error, 'decode')
    return
  }
  queue = queue.then(() => colorize(id, allowGpu))
}

function modelInput(canvas: OffscreenCanvas): Float32Array {
  const { width, height } = canvas
  const ctx = context(canvas)
  const L = new Float32Array(width * height)
  for (let y = 0; y < height; y += STRIP) {
    const rows = Math.min(STRIP, height - y)
    L.set(extractL(ctx.getImageData(0, y, width, rows).data), y * width)
  }
  return buildModelInput(L, width, height)
}

async function colorize(id: number, allowGpu: boolean) {
  if (!photo || !isCurrent(id)) return
  // Phases are reported for whichever photo is on screen: a replacement may be waiting.
  const report = (phase: Phase, loaded = 0) =>
    scope.postMessage({ type: 'phase', id: photo?.id ?? id, phase, loaded })
  try {
    const input = modelInput(photo.canvas)
    if (!engine) {
      report('starting')
      const model = await loadModel((loaded) => report('downloading', loaded))
      report('starting')
      engine = await startEngine(model, allowGpu, (active) =>
        scope.postMessage({ type: 'gpu-check', active }),
      )
    }
    report('colorizing')
    const started = performance.now()
    const ab = await engine.run(input)
    const ms = performance.now() - started
    if (!photo || !isCurrent(id)) return
    photo.ab = ab
    render(id, 1)
    scope.postMessage({ type: 'done', id, backend: engine.backend, ms })
  } catch (error) {
    fail(photo?.id ?? id, error, 'engine')
  }
}

function render(id: number, intensity: number) {
  if (!photo?.ab || !isCurrent(id)) return
  const { width, height, data } = photo.preview
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas allocation failed')
  const out = ctx.createImageData(width, height)
  colorizeRows(data, photo.ab, intensity, width, height, 0, height, out.data)
  ctx.putImageData(out, 0, 0)
  const preview = canvas.transferToImageBitmap()
  scope.postMessage({ type: 'frame', id, preview }, [preview])
}

async function exportPng(id: number, intensity: number) {
  if (!photo?.ab || !isCurrent(id)) return
  try {
    const { canvas, ab } = photo
    const { width, height } = canvas
    const source = context(canvas)
    const result = new OffscreenCanvas(width, height)
    const target = context(result)
    for (let y = 0; y < height; y += STRIP) {
      const rows = Math.min(STRIP, height - y)
      const strip = source.getImageData(0, y, width, rows)
      colorizeRows(strip.data, ab, intensity, width, height, y, y + rows, strip.data)
      target.putImageData(strip, 0, y)
    }
    const blob = await result.convertToBlob({ type: 'image/png' })
    scope.postMessage({ type: 'exported', id, blob })
  } catch (error) {
    fail(id, error, 'memory')
  }
}

scope.onmessage = ({ data }) => {
  if (data.type === 'open') void open(data.id, data.file, data.allowGpu)
  else if (data.type === 'render') render(data.id, data.intensity)
  else void exportPng(data.id, data.intensity)
}
