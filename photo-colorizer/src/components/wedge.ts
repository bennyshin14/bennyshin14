import { labToRgb } from '../lib/lab'

export const PATCHES = 20

/** Warm to cool, like the dyes on a color control strip. */
const HUES = [25, 45, 65, 85, 110, 135, 160, 190, 220, 245, 265, 285]

/**
 * One patch of the step wedge. Adding chroma never changes its lightness, which is
 * exactly what the model does to a photo.
 */
export function patchColor(index: number, chroma: number): string {
  const L = 18 + (62 * index) / (PATCHES - 1)
  const hue = (HUES[(index * 5) % HUES.length] * Math.PI) / 180
  const rgb = labToRgb(L, chroma * Math.cos(hue), chroma * Math.sin(hue))
  return `rgb(${rgb.map((v) => Math.round(v * 255)).join(' ')})`
}
