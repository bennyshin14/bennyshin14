import { describe, expect, it } from 'vitest'
import { labToRgb, linearToSrgb, luminanceToL, rgbToLab, srgbToLinear } from './lab'

/**
 * Reference values from OpenCV's exact path: cv2.cvtColor(linearRgb, COLOR_LRGB2Lab).
 * (COLOR_RGB2Lab interpolates a coarse table and is off by up to about 0.2.)
 */
const OPENCV: [number, number, number, number, number, number][] = [
  [255, 0, 0, 53.241, 80.094, 67.202],
  [0, 255, 0, 87.735, -86.181, 83.177],
  [0, 0, 255, 32.296, 79.187, -107.862],
  [255, 255, 255, 100, 0, 0],
  [0, 0, 0, 0, 0, 0],
  [128, 128, 128, 53.585, 0, 0],
  [200, 150, 120, 66.098, 14.852, 23.13],
  [5, 3, 9, 1.058, 1.357, -2.086],
  [18, 90, 160, 37.802, 6.073, -43.765],
]

describe('rgbToLab', () => {
  it.each(OPENCV)('matches OpenCV for rgb(%i, %i, %i)', (r, g, b, L, A, B) => {
    const lab = rgbToLab(r / 255, g / 255, b / 255)
    expect(Math.abs(lab[0] - L)).toBeLessThan(0.01)
    expect(Math.abs(lab[1] - A)).toBeLessThan(0.01)
    expect(Math.abs(lab[2] - B)).toBeLessThan(0.01)
  })

  it('gives every gray zero chroma and an increasing L', () => {
    let previous = -1
    for (let v = 0; v <= 255; v++) {
      const [L, a, b] = rgbToLab(v / 255, v / 255, v / 255)
      expect(Math.abs(a)).toBeLessThan(0.01)
      expect(Math.abs(b)).toBeLessThan(0.01)
      expect(L).toBeGreaterThan(previous)
      previous = L
    }
  })
})

describe('RGB -> Lab -> RGB', () => {
  it('returns the same 8-bit color across the whole cube', () => {
    let worst = 0
    let mismatches = 0
    for (let r = 0; r <= 255; r += 5) {
      for (let g = 0; g <= 255; g += 5) {
        for (let b = 0; b <= 255; b += 5) {
          const back = labToRgb(...rgbToLab(r / 255, g / 255, b / 255))
          const source = [r, g, b]
          for (let c = 0; c < 3; c++) {
            worst = Math.max(worst, Math.abs(back[c] * 255 - source[c]))
            if (Math.round(back[c] * 255) !== source[c]) mismatches++
          }
        }
      }
    }
    expect(mismatches).toBe(0)
    expect(worst).toBeLessThan(0.1)
  })
})

describe('labToRgb', () => {
  it('clips colors outside the sRGB gamut to [0, 1]', () => {
    for (const v of labToRgb(50, 200, -200)) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })
})

describe('sRGB gamma', () => {
  it('round-trips and is continuous at the linear/power join', () => {
    for (let i = 0; i <= 1000; i++) {
      expect(linearToSrgb(srgbToLinear(i / 1000))).toBeCloseTo(i / 1000, 5)
    }
    expect(srgbToLinear(0.040451)).toBeCloseTo(srgbToLinear(0.04045), 5)
  })

  it('maps luminance 0 and 1 to L 0 and 100', () => {
    expect(luminanceToL(0)).toBeCloseTo(0, 3)
    expect(luminanceToL(1)).toBeCloseTo(100, 6)
  })
})
