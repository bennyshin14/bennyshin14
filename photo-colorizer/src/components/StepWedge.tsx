import type { CSSProperties } from 'react'
import { patchColor, PATCHES } from './wedge'

/** Progress bar: a grayscale step wedge whose patches gain color from left to right. */
export function StepWedge({ value, label }: { value: number | null; label: string }) {
  return (
    <div
      className={value === null ? 'wedge wedge-busy' : 'wedge'}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === null ? undefined : Math.floor(value * 100)}
    >
      {Array.from({ length: PATCHES }, (_, i) => {
        const filled = value === null ? 1 : Math.min(1, Math.max(0, value * PATCHES - i))
        return (
          <span key={i} style={{ background: patchColor(i, 0), '--i': i } as CSSProperties}>
            <i style={{ background: patchColor(i, 36), opacity: filled }} />
          </span>
        )
      })}
    </div>
  )
}
