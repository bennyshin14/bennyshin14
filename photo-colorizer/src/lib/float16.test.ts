import { expect, it } from 'vitest'
import { fixFloat16Overflow } from './float16'

const TENSOR = '/encoder/arch/norm2/Sub_output_0'
const text = (bytes: Uint8Array) => String.fromCharCode(...bytes)

it('renames only the first mention and appends a well-formed graph message', () => {
  const model = new TextEncoder().encode(`..${TENSOR}..${TENSOR}..`)
  const original = model.slice()
  const patched = fixFloat16Overflow(model)

  expect(model).toEqual(original)
  expect(text(patched.subarray(0, model.length))).toBe(
    `../encoder/arch/norm2/Sub_unscal_0..${TENSOR}..`,
  )
  const extra = patched.subarray(model.length)
  expect(extra[0]).toBe((7 << 3) | 2) // ModelProto.graph
  expect((extra[1] & 127) | (extra[2] << 7)).toBe(extra.length - 3)
  expect(text(extra)).toContain('Mul')
})

it('refuses a model it does not recognize', () => {
  expect(() => fixFloat16Overflow(new Uint8Array(100))).toThrow()
})
