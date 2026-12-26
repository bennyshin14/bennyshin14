import { expect, it } from 'vitest'
import { MODEL_SIZE } from './pipeline'
import { EXPECTED, matchesExpected, summarize } from './selftest'

/** A model output whose 8x8 averages are exactly `values`. */
function outputWith(values: number[]) {
  const plane = MODEL_SIZE * MODEL_SIZE
  return Float32Array.from({ length: 2 * plane }, (_, i) => {
    const x = Math.floor((i % MODEL_SIZE) / 64)
    const y = Math.floor((i % plane) / MODEL_SIZE / 64)
    return values[(i < plane ? 0 : 64) + y * 8 + x]
  })
}

it('averages each cell of each channel', () => {
  expect(summarize(outputWith(EXPECTED))).toEqual(EXPECTED)
})

it('accepts small differences and rejects blank, wrong and NaN results', () => {
  expect(matchesExpected(outputWith(EXPECTED.map((v) => v + 1.3)))).toBe(true)
  expect(matchesExpected(outputWith(EXPECTED.map(() => 0)))).toBe(false)
  expect(matchesExpected(outputWith(EXPECTED.map((v) => v + 20)))).toBe(false)
  expect(matchesExpected(outputWith(EXPECTED.map(() => NaN)))).toBe(false)
})
