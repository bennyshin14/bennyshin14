import { AppError, isMemoryError } from './errors'

const REVISION = '4755ae9f1f7a35a9e7693b96c2a88f3432cb6ab0'
export const MODEL_URL = `https://huggingface.co/edgetools/ddcolor/resolve/${REVISION}/ddcolor-tiny-fp16.onnx`
export const MODEL_BYTES = 135_444_402
const MODEL_SHA256 = '2653da00dc15e54a45e5200b61dbf82ee9ceaf56b02bb9b9657569ac775e82e6'

const CACHE_NAME = 'graycard-model'
/** Give up when no data has arrived for this long. */
const STALL_MS = 30_000

async function openCache(): Promise<Cache | null> {
  try {
    return await caches.open(CACHE_NAME)
  } catch {
    // Not available, e.g. some private windows. The model is then downloaded each visit.
    return null
  }
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function download(onProgress: (loaded: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const abort = new AbortController()
  let timer = setTimeout(() => abort.abort(), STALL_MS)
  try {
    const response = await fetch(MODEL_URL, { signal: abort.signal })
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`)

    const bytes = new Uint8Array(MODEL_BYTES)
    const reader = response.body.getReader()
    let loaded = 0
    let lastReport = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      clearTimeout(timer)
      timer = setTimeout(() => abort.abort(), STALL_MS)
      if (loaded + value.length > MODEL_BYTES) throw new Error('File is larger than expected')
      bytes.set(value, loaded)
      loaded += value.length
      if (performance.now() - lastReport > 80) {
        lastReport = performance.now()
        onProgress(loaded)
      }
    }
    if (loaded !== MODEL_BYTES) throw new Error(`Got ${loaded} of ${MODEL_BYTES} bytes`)
    onProgress(loaded)
    return bytes
  } finally {
    clearTimeout(timer)
  }
}

/** Returns the model from the browser's cache, or downloads, verifies and caches it. */
export async function loadModel(
  onProgress: (loaded: number) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  const cache = await openCache()
  const cached = await cache?.match(MODEL_URL)
  if (cached) {
    const bytes = new Uint8Array(await cached.arrayBuffer())
    if (bytes.length === MODEL_BYTES) return bytes
    await cache?.delete(MODEL_URL)
  }

  try {
    const bytes = await download(onProgress)
    if (globalThis.crypto?.subtle && (await sha256(bytes)) !== MODEL_SHA256) {
      throw new Error('Checksum mismatch')
    }
    try {
      await cache?.put(MODEL_URL, new Response(bytes))
    } catch {
      // Out of storage quota: still usable now, just not next time.
    }
    return bytes
  } catch (error) {
    throw new AppError(isMemoryError(error) ? 'memory' : 'download', error)
  }
}
