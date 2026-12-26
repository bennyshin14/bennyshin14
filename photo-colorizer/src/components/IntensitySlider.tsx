import type { CSSProperties } from 'react'
import { patchColor, PATCHES } from './wedge'

const MAX = 150

/** The same wedge, with each patch as colorful as the setting at that point. */
const TRACK = `linear-gradient(to right, ${Array.from({ length: PATCHES }, (_, i) => {
  const color = patchColor(i, (i / (PATCHES - 1)) * 46)
  return `${color} ${(i * 100) / PATCHES}% ${((i + 1) * 100) / PATCHES}%`
}).join(', ')})`

interface Props {
  value: number
  onChange: (value: number) => void
}

export function IntensitySlider({ value, onChange }: Props) {
  return (
    <div className="intensity">
      <label htmlFor="intensity">Color intensity</label>
      <output htmlFor="intensity">{value}%</output>
      <input
        id="intensity"
        type="range"
        min={0}
        max={MAX}
        value={value}
        aria-valuetext={`${value}%`}
        style={{ '--track': TRACK } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  )
}
