import { describe, expect, it } from 'vitest'
import { isMemoryError, toAppError } from './errors'
import { fitWithin, isSupportedImage, outputName } from './files'

describe('isSupportedImage', () => {
  const head = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
  it('recognizes JPG, PNG and WebP by content', () => {
    expect(isSupportedImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true)
    expect(isSupportedImage(head('\x89PNG\r\n\x1a\n'))).toBe(true)
    expect(isSupportedImage(head('RIFF\x00\x00\x00\x00WEBP'))).toBe(true)
  })
  it('rejects everything else', () => {
    expect(isSupportedImage(head('GIF89a'))).toBe(false)
    expect(isSupportedImage(head('RIFF\x00\x00\x00\x00WAVE'))).toBe(false)
    expect(isSupportedImage(new Uint8Array())).toBe(false)
  })
})

it('fitWithin keeps the aspect ratio and never enlarges', () => {
  expect(fitWithin(4500, 5612, 4096)).toEqual({ width: 3284, height: 4096 })
  expect(fitWithin(800, 600, 4096)).toEqual({ width: 800, height: 600 })
  expect(fitWithin(20000, 1, 4096)).toEqual({ width: 4096, height: 1 })
})

it('outputName replaces the extension', () => {
  expect(outputName('grandma.1950.jpg')).toBe('grandma.1950-colorized.png')
  expect(outputName('.jpg')).toBe('photo-colorized.png')
})

it('memory errors win over the fallback code', () => {
  expect(isMemoryError(new RangeError('Array buffer allocation failed'))).toBe(true)
  expect(toAppError(new Error('std::bad_alloc'), 'engine').code).toBe('memory')
  expect(toAppError(new Error('other'), 'engine').code).toBe('engine')
})
