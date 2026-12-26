import { describe, expect, it } from 'vitest'
import { labToRgb, rgbToLab } from './lab'
import { buildModelInput, colorizeRows, extractL, MODEL_SIZE, resizePlane } from './pipeline'

const N = MODEL_SIZE * MODEL_SIZE

function pixels(count: number, at: (i: number) => [number, number, number, number]) {
  const out = new Uint8ClampedArray(count * 4)
  for (let i = 0; i < count; i++) out.set(at(i), i * 4)
  return out
}

function flatAb(a: number, b: number) {
  return new Float32Array(2 * N).fill(a, 0, N).fill(b, N)
}

describe('extractL', () => {
  it('agrees with rgbToLab', () => {
    const rgba = pixels(64, (i) => [i * 4, 255 - i * 3, (i * 37) % 256, 255])
    extractL(rgba).forEach((L, i) => {
      const p = i * 4
      expect(L).toBeCloseTo(rgbToLab(rgba[p] / 255, rgba[p + 1] / 255, rgba[p + 2] / 255)[0], 3)
    })
  })
})

describe('resizePlane', () => {
  it('keeps a constant image constant, up and down', () => {
    const src = new Float32Array(30 * 20).fill(42)
    for (const v of resizePlane(src, 30, 20, 7, 50)) expect(v).toBeCloseTo(42, 4)
  })

  it('averages fine detail instead of skipping it', () => {
    const stripes = Float32Array.from({ length: 64 * 64 }, (_, i) => ((i % 64) % 2) * 100)
    const small = resizePlane(stripes, 64, 64, 8, 8)
    for (const v of small) expect(Math.abs(v - 50)).toBeLessThan(5)
  })

  it('does not swap width and height', () => {
    const ramp = Float32Array.from({ length: 40 * 10 }, (_, i) => i % 40)
    const out = resizePlane(ramp, 40, 10, 20, 5)
    expect(out[0]).toBeLessThan(out[19])
    expect(out[0]).toBeCloseTo(out[80], 4)
  })
})

describe('buildModelInput', () => {
  it('is three identical gray planes in [0, 1] with no mean/std normalization', () => {
    const input = buildModelInput(extractL(pixels(100, () => [128, 128, 128, 255])), 10, 10)
    expect(input.length).toBe(3 * N)
    for (const i of [0, N - 1, N, 2 * N, 3 * N - 1]) expect(input[i]).toBeCloseTo(128 / 255, 4)
  })
})

describe('colorizeRows', () => {
  const w = 16
  const h = 12
  const gray = pixels(w * h, (i) => [i, i, i, 255])
  const render = (ab: Float32Array, intensity: number, source = gray) => {
    const out = new Uint8ClampedArray(source.length)
    colorizeRows(source, ab, intensity, w, h, 0, h, out)
    return out
  }

  it('returns a gray photo unchanged at 0% intensity', () => {
    expect(render(flatAb(40, -30), 0)).toEqual(gray)
  })

  it('matches the reference conversion', () => {
    const out = render(flatAb(20, 30), 1.5)
    for (let i = 0; i < w * h; i++) {
      const L = rgbToLab(i / 255, i / 255, i / 255)[0]
      labToRgb(L, 30, 45).forEach((v, c) => {
        expect(Math.abs(out[i * 4 + c] - v * 255)).toBeLessThan(1.01)
      })
    }
  })

  it('keeps the original L, so the photo stays sharp', () => {
    const source = pixels(w * h, (i) => (i % 2 ? [170, 170, 170, 255] : [90, 90, 90, 255]))
    const before = extractL(source)
    extractL(render(flatAb(8, 10), 1, source)).forEach((L, i) => {
      expect(Math.abs(L - before[i])).toBeLessThan(0.5)
    })
  })

  it('gives the same pixels in strips as in one pass, and keeps alpha', () => {
    const source = pixels(w * h, (i) => [i, i, i, i])
    const ab = Float32Array.from({ length: 2 * N }, (_, i) => (i % MODEL_SIZE) / 10 - 20)
    const strips = new Uint8ClampedArray(source.length)
    for (let y = 0; y < h; y += 5) {
      const end = Math.min(h, y + 5)
      const range = [y * w * 4, end * w * 4] as const
      colorizeRows(source.subarray(...range), ab, 1, w, h, y, end, strips.subarray(...range))
    }
    expect(strips).toEqual(render(ab, 1, source))
    expect(strips[7 * 4 + 3]).toBe(7)
  })
})
