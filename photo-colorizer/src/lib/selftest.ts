import { MODEL_SIZE } from './pipeline'

const GRID = 8

/** Averages the model's ab output over an 8x8 grid: 64 values for a, then 64 for b. */
export function summarize(ab: Float32Array): number[] {
  const cell = MODEL_SIZE / GRID
  const plane = MODEL_SIZE * MODEL_SIZE
  const sums = new Array<number>(2 * GRID * GRID).fill(0)
  for (let i = 0; i < ab.length; i++) {
    const x = i % MODEL_SIZE
    const y = Math.floor((i % plane) / MODEL_SIZE)
    const channel = i < plane ? 0 : 1
    sums[(channel * GRID + Math.floor(y / cell)) * GRID + Math.floor(x / cell)] += ab[i]
  }
  return sums.map((sum) => sum / (cell * cell))
}

/** `summarize` of the WASM result for src/assets/sample-before.webp, rounded. */
export const EXPECTED = [
  1, 1, -4, -4, -3, -3, -4, -4, 1, 0, -5, -3, -3, -4, -2, -1,
  1, -2, -6, -4, -4, -5, 2, 2, 1, -1, -4, -6, -5, -2, 0, 1,
  1, -1, -1, -2, -5, -5, -2, -2, 1, -1, -2, -1, -2, -6, -4, -5,
  0, -3, -6, -2, 2, -7, -8, -6, -1, -2, -6, -1, 0, -2, -3, -3,
  -4, 0, 0, 1, 1, 2, -2, 0, -3, 3, 2, 3, 2, 3, 1, 3,
  -3, 4, 8, 6, 4, 7, 1, 4, 0, 3, 8, 10, 9, 4, 2, -1,
  0, 3, 4, 4, 10, 8, 2, 2, 2, 1, 2, 3, 7, 10, 7, 10,
  3, 2, 3, 2, -3, 5, 9, 10, 1, 2, 6, -1, 1, 2, 3, 2,
]

/**
 * Mean error allowed, in ab units. A working GPU scores about 1.3, a blank (gray)
 * result 3.3, and the float16 overflow described in float16.ts 23.
 */
const TOLERANCE = 2.5

/** True if a result for the sample photo is close to the known-good one. */
export function matchesExpected(ab: Float32Array): boolean {
  const actual = summarize(ab)
  const error = actual.reduce((sum, v, i) => sum + Math.abs(v - EXPECTED[i]), 0) / actual.length
  return error < TOLERANCE // Also false for NaN.
}
