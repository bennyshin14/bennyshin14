import { useCallback, useEffect, useRef, useState } from 'react'
import { AppError } from './lib/errors'
import type { ErrorCode } from './lib/errors'
import { isSupportedImage, outputName } from './lib/files'
import type { Backend, Phase, Reply, Request } from './worker/protocol'

export interface Photo {
  id: number
  file: File
  width: number
  height: number
  original: { width: number; height: number } | null
  before: HTMLCanvasElement
  after: HTMLCanvasElement
}

export type Stage = 'opened' | Phase | 'done' | 'failed'

interface State {
  photo: Photo | null
  stage: Stage
  loaded: number
  backend: Backend | null
  ms: number
  intensity: number
  exporting: boolean
  error: { code: ErrorCode; detail: string } | null
}

const INITIAL: State = {
  photo: null,
  stage: 'opened',
  loaded: 0,
  backend: null,
  ms: 0,
  intensity: 100,
  exporting: false,
  error: null,
}

function paint(canvas: HTMLCanvasElement, bitmap: ImageBitmap) {
  if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
    canvas.width = bitmap.width
    canvas.height = bitmap.height
  }
  const ctx = canvas.getContext('2d')
  // Clear first: photos can have transparent areas.
  ctx?.clearRect(0, 0, canvas.width, canvas.height)
  ctx?.drawImage(bitmap, 0, 0)
  bitmap.close()
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** A GPU that needs longer than this to start and pass the self-test isn't worth using. */
const GPU_CHECK_MS = 20_000

export function useColorizer() {
  const [state, setState] = useState(INITIAL)
  const stateRef = useRef(state)
  const worker = useRef<Worker | null>(null)
  const files = useRef(new Map<number, File>())
  const nextId = useRef(1)
  /** Only one redraw is in flight; while it runs, just the newest value is kept. */
  const redraw = useRef<{ busy: boolean; next: number | null }>({ busy: false, next: null })

  const allowGpu = useRef(true)
  /** Runs during the worker's WebGPU self-test. */
  const gpuTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const update = useCallback((change: Partial<State>) => {
    stateRef.current = { ...stateRef.current, ...change }
    setState(stateRef.current)
  }, [])

  const stopGpuTimer = useCallback(() => {
    if (gpuTimer.current !== null) clearTimeout(gpuTimer.current)
    gpuTimer.current = null
  }, [])

  const stopWorker = useCallback(() => {
    stopGpuTimer()
    worker.current?.terminate()
    worker.current = null
  }, [stopGpuTimer])

  const showError = useCallback(
    (code: ErrorCode, detail: string) => {
      const { stage } = stateRef.current
      const photoFailed = code === 'download' || code === 'engine' || code === 'memory'
      // A crashed runtime can't be reused. The next photo or retry starts a new worker.
      if (code === 'memory' || code === 'engine') stopWorker()
      update({
        error: { code, detail },
        exporting: false,
        stage: photoFailed ? 'failed' : stage,
      })
    },
    [stopWorker, update],
  )

  const send = useCallback(
    (request: Request) => {
      if (!worker.current) {
        redraw.current = { busy: false, next: null }
        const created = new Worker(new URL('./worker/colorizer.worker.ts', import.meta.url), {
          type: 'module',
        })
        created.onerror = (event) => {
          event.preventDefault()
          if (gpuTimer.current !== null) {
            restartWithoutGpu.current()
            return
          }
          showError('engine', event.message || 'The worker stopped')
        }
        created.onmessage = ({ data }: MessageEvent<Reply>) => receive.current(data)
        worker.current = created
      }
      worker.current.postMessage(request)
    },
    [showError],
  )

  const requestRedraw = useCallback(
    (intensity: number) => {
      const { photo, stage } = stateRef.current
      if (!photo || stage !== 'done') return
      if (redraw.current.busy) {
        redraw.current.next = intensity
        return
      }
      redraw.current = { busy: true, next: null }
      send({ type: 'render', id: photo.id, intensity: intensity / 100 })
    },
    [send],
  )

  const restartWithoutGpu = useRef<() => void>(() => {})
  const receive = useRef<(reply: Reply) => void>(() => {})
  receive.current = (reply) => {
    const { photo } = stateRef.current

    if (reply.type === 'opened') {
      const file = files.current.get(reply.id)
      files.current.clear()
      if (!file) return
      const before = document.createElement('canvas')
      const after = document.createElement('canvas')
      after.width = reply.preview.width
      after.height = reply.preview.height
      paint(before, reply.preview)
      redraw.current = { busy: false, next: null }
      const { id, width, height, original } = reply
      update({
        ...INITIAL,
        photo: { id, file, width, height, original, before, after },
      })
      return
    }
    if (reply.type === 'gpu-check') {
      stopGpuTimer()
      if (reply.active) {
        gpuTimer.current = setTimeout(() => restartWithoutGpu.current(), GPU_CHECK_MS)
      }
      return
    }
    if (reply.type === 'error') {
      showError(reply.code, reply.detail)
      return
    }
    if (reply.id !== photo?.id) {
      if (reply.type === 'frame') reply.preview.close()
      return
    }
    switch (reply.type) {
      case 'phase':
        update({ stage: reply.phase, loaded: reply.loaded })
        break
      case 'frame': {
        paint(photo.after, reply.preview)
        const { next } = redraw.current
        redraw.current = { busy: false, next: null }
        if (next !== null) requestRedraw(next)
        break
      }
      case 'done':
        update({ stage: 'done', backend: reply.backend, ms: reply.ms })
        break
      case 'exported':
        saveBlob(reply.blob, outputName(photo.file.name))
        update({ exporting: false })
        break
    }
  }

  const open = useCallback(
    async (file: File) => {
      update({ error: null })
      try {
        const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
        if (!isSupportedImage(head)) throw new AppError('file')
      } catch (error) {
        const code = error instanceof AppError ? error.code : 'decode'
        showError(code, String(error))
        return
      }
      const id = nextId.current++
      files.current.set(id, file)
      send({ type: 'open', id, file, allowGpu: allowGpu.current })
    },
    [send, showError, update],
  )

  const retry = useCallback(() => {
    const { photo } = stateRef.current
    if (photo) void open(photo.file)
  }, [open])

  restartWithoutGpu.current = () => {
    console.info('WebGPU is stuck or too slow here, using WASM instead.')
    allowGpu.current = false
    stopWorker()
    retry()
  }

  const setIntensity = useCallback(
    (intensity: number) => {
      update({ intensity })
      requestRedraw(intensity)
    },
    [requestRedraw, update],
  )

  const download = useCallback(() => {
    const { photo, stage, exporting, intensity } = stateRef.current
    if (!photo || stage !== 'done' || exporting) return
    update({ exporting: true, error: null })
    send({ type: 'export', id: photo.id, intensity: intensity / 100 })
  }, [send, update])

  const dismissError = useCallback(() => update({ error: null }), [update])

  useEffect(() => stopWorker, [stopWorker])

  return { ...state, open, retry, setIntensity, download, dismissError }
}
