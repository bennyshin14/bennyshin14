import { fInverse, linearToSrgb, luminanceToL, srgbToLinear } from './lab'

/** The model has a fixed 512x512 input. */
export const MODEL_SIZE = 512
const N = MODEL_SIZE * MODEL_SIZE

const LINEAR = Float64Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255))

/** Linear [0,1] to an sRGB byte. 16384 steps keep the error within one level. */
const GAMMA_STEPS = 16384
const GAMMA = Uint8ClampedArray.from({ length: GAMMA_STEPS + 1 }, (_, i) =>
  Math.round(linearToSrgb(i / GAMMA_STEPS) * 255),
)

function toByte(linear: number): number {
  if (linear <= 0) return 0
  if (linear >= 1) return 255
  // The curve is steep near black, where the table is too coarse.
  if (linear < 0.01) return Math.round(linearToSrgb(linear) * 255)
  return GAMMA[(linear * GAMMA_STEPS + 0.5) | 0]
}

/** Lab L of every pixel, at the image's own resolution. */
export function extractL(rgba: Uint8ClampedArray): Float32Array {
  const out = new Float32Array(rgba.length / 4)
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = luminanceToL(
      0.212671 * LINEAR[rgba[p]] + 0.71516 * LINEAR[rgba[p + 1]] + 0.072169 * LINEAR[rgba[p + 2]],
    )
  }
  return out
}

/** Weights of a triangle filter, widened when shrinking so detail is averaged, not skipped. */
function filterWeights(from: number, to: number) {
  const scale = from / to
  const support = Math.max(1, scale)
  return Array.from({ length: to }, (_, i) => {
    const center = (i + 0.5) * scale - 0.5
    const start = Math.max(0, Math.ceil(center - support))
    const end = Math.min(from - 1, Math.floor(center + support))
    const weights: number[] = []
    let sum = 0
    for (let j = start; j <= end; j++) {
      const w = Math.max(0, 1 - Math.abs(j - center) / support)
      weights.push(w)
      sum += w
    }
    return { start, weights: weights.map((w) => w / sum) }
  })
}

/** Resizes one float channel. */
export function resizePlane(
  src: Float32Array,
  w: number,
  h: number,
  outW: number,
  outH: number,
): Float32Array {
  const cols = filterWeights(w, outW)
  const rows = filterWeights(h, outH)
  const tmp = new Float32Array(outW * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < outW; x++) {
      const { start, weights } = cols[x]
      let v = 0
      for (let k = 0; k < weights.length; k++) v += weights[k] * src[y * w + start + k]
      tmp[y * outW + x] = v
    }
  }
  const out = new Float32Array(outW * outH)
  for (let y = 0; y < outH; y++) {
    const { start, weights } = rows[y]
    for (let k = 0; k < weights.length; k++) {
      const row = (start + k) * outW
      for (let x = 0; x < outW; x++) out[y * outW + x] += weights[k] * tmp[row + x]
    }
  }
  return out
}

/** Model input (1,3,512,512): gray RGB in [0,1] rebuilt from L with a = b = 0. */
export function buildModelInput(L: Float32Array, w: number, h: number): Float32Array {
  const small = resizePlane(L, w, h, MODEL_SIZE, MODEL_SIZE)
  const input = new Float32Array(3 * N)
  for (let i = 0; i < N; i++) {
    const y = fInverse((small[i] + 16) / 116)
    input[i] = linearToSrgb(Math.min(1, Math.max(0, y)))
  }
  input.copyWithin(N, 0, N)
  input.copyWithin(2 * N, 0, N)
  return input
}

/**
 * Colors rows [yStart, yEnd) of an image: keeps each pixel's original L, and takes
 * ab from the model output, bilinearly upscaled and multiplied by `intensity`.
 * `rgba` and `out` hold only those rows. Working in strips keeps memory low.
 */
export function colorizeRows(
  rgba: Uint8ClampedArray,
  ab: Float32Array,
  intensity: number,
  w: number,
  h: number,
  yStart: number,
  yEnd: number,
  out: Uint8ClampedArray,
): void {
  const S = MODEL_SIZE
  const x0s = new Int32Array(w)
  const x1s = new Int32Array(w)
  const xfs = new Float32Array(w)
  for (let x = 0; x < w; x++) {
    const sx = Math.min(S - 1, Math.max(0, ((x + 0.5) * S) / w - 0.5))
    x0s[x] = sx
    x1s[x] = Math.min(S - 1, x0s[x] + 1)
    xfs[x] = sx - x0s[x]
  }
  let p = 0
  for (let y = yStart; y < yEnd; y++) {
    const sy = Math.min(S - 1, Math.max(0, ((y + 0.5) * S) / h - 0.5))
    const y0 = Math.floor(sy)
    const row0 = y0 * S
    const row1 = Math.min(S - 1, y0 + 1) * S
    const yf = sy - y0
    for (let x = 0; x < w; x++, p += 4) {
      const i00 = row0 + x0s[x]
      const i01 = row0 + x1s[x]
      const i10 = row1 + x0s[x]
      const i11 = row1 + x1s[x]
      const xf = xfs[x]
      const w00 = (1 - xf) * (1 - yf)
      const w01 = xf * (1 - yf)
      const w10 = (1 - xf) * yf
      const w11 = xf * yf
      const a = (w00 * ab[i00] + w01 * ab[i01] + w10 * ab[i10] + w11 * ab[i11]) * intensity
      const b =
        (w00 * ab[N + i00] + w01 * ab[N + i01] + w10 * ab[N + i10] + w11 * ab[N + i11]) * intensity

      const Y =
        0.212671 * LINEAR[rgba[p]] + 0.71516 * LINEAR[rgba[p + 1]] + 0.072169 * LINEAR[rgba[p + 2]]
      const fy = (luminanceToL(Y) + 16) / 116
      const X = 0.950456 * fInverse(fy + a / 500)
      const Z = 1.088754 * fInverse(fy - b / 200)
      out[p] = toByte(3.240479 * X - 1.53715 * Y - 0.498535 * Z)
      out[p + 1] = toByte(-0.969256 * X + 1.875991 * Y + 0.041556 * Z)
      out[p + 2] = toByte(0.055648 * X - 0.204043 * Y + 1.057311 * Z)
      out[p + 3] = rgba[p + 3]
    }
  }
}
