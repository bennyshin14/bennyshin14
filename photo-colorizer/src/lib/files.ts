/** Longest side we work at. Also keeps the canvas within iOS Safari's area limit. */
export const MAX_SIDE = 4096

/** Checks the file's first bytes, because names and MIME types can be wrong. */
export function isSupportedImage(head: Uint8Array): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to))
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff
  const isPng = head[0] === 0x89 && ascii(1, 4) === 'PNG'
  const isWebp = ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
  return isJpeg || isPng || isWebp
}

/** Scales a size down so its longest side is at most `max`. Never scales up. */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export function outputName(name: string): string {
  return `${name.replace(/\.[^.]+$/, '') || 'photo'}-colorized.png`
}
