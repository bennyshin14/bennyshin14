/**
 * CIE Lab <-> sRGB, matching OpenCV's float `cvtColor` (D65 white, sRGB gamma),
 * which is what DDColor was trained against.
 * RGB is in [0,1]; L is in [0,100]; a and b are roughly in [-127,127].
 */

const XN = 0.950456
const ZN = 1.088754
const EPSILON = 0.008856
const KAPPA = 7.787
const OFFSET = 16 / 116
/** f(EPSILON): below this the inverse uses the linear segment. */
const F_EPSILON = KAPPA * EPSILON + OFFSET

export type Triple = [number, number, number]

export function srgbToLinear(v: number): number {
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

export function linearToSrgb(v: number): number {
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055
}

function f(t: number): number {
  return t > EPSILON ? Math.cbrt(t) : KAPPA * t + OFFSET
}

export function fInverse(t: number): number {
  return t > F_EPSILON ? t * t * t : (t - OFFSET) / KAPPA
}

/** Relative luminance (linear Y) to L. */
export function luminanceToL(y: number): number {
  return 116 * f(y) - 16
}

export function rgbToLab(r: number, g: number, b: number): Triple {
  const lr = srgbToLinear(r)
  const lg = srgbToLinear(g)
  const lb = srgbToLinear(b)
  const fx = f((0.412453 * lr + 0.35758 * lg + 0.180423 * lb) / XN)
  const fy = f(0.212671 * lr + 0.71516 * lg + 0.072169 * lb)
  const fz = f((0.019334 * lr + 0.119193 * lg + 0.950227 * lb) / ZN)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

/** Lab to *linear* RGB. Values outside the sRGB gamut fall outside [0,1]. */
export function labToLinearRgb(L: number, a: number, b: number): Triple {
  const fy = (L + 16) / 116
  const x = XN * fInverse(fy + a / 500)
  const y = fInverse(fy)
  const z = ZN * fInverse(fy - b / 200)
  return [
    3.240479 * x - 1.53715 * y - 0.498535 * z,
    -0.969256 * x + 1.875991 * y + 0.041556 * z,
    0.055648 * x - 0.204043 * y + 1.057311 * z,
  ]
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/** Lab to sRGB, clipped to [0,1]. */
export function labToRgb(L: number, a: number, b: number): Triple {
  const [r, g, bl] = labToLinearRgb(L, a, b)
  return [linearToSrgb(clamp01(r)), linearToSrgb(clamp01(g)), linearToSrgb(clamp01(bl))]
}
