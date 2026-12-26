import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'

interface Props {
  before: ReactNode
  after: ReactNode
  /** False while there is only the original to show. */
  ready: boolean
  label: string
}

const clamp = (v: number) => Math.min(100, Math.max(0, v))

/** Before/after comparison. The divider's position is the share showing "before". */
export function Compare({ before, after, ready, label }: Props) {
  const [position, setPosition] = useState(ready ? 50 : 100)
  const box = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const sweep = useRef(0)

  // Sweep the color in once, when it first becomes available.
  const wasReady = useRef(ready)
  useEffect(() => {
    if (!ready || wasReady.current) return
    wasReady.current = true
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPosition(50)
      return
    }
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, now - start) / 1100)
      setPosition(100 - 50 * (1 - (1 - t) ** 3))
      if (t < 1) sweep.current = requestAnimationFrame(step)
    }
    sweep.current = requestAnimationFrame(step)
  }, [ready])
  useEffect(() => () => cancelAnimationFrame(sweep.current), [])

  const moveTo = (value: number) => {
    cancelAnimationFrame(sweep.current)
    setPosition(clamp(value))
  }

  const follow = (event: PointerEvent) => {
    const rect = box.current!.getBoundingClientRect()
    moveTo(((event.clientX - rect.left) / rect.width) * 100)
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!ready || event.button !== 0) return
    dragging.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    follow(event)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 10 : 2
    const targets: Record<string, number> = {
      ArrowLeft: position - step,
      ArrowDown: position - step,
      ArrowRight: position + step,
      ArrowUp: position + step,
      PageDown: position - 10,
      PageUp: position + 10,
      Home: 0,
      End: 100,
    }
    const target = targets[event.key]
    if (target === undefined) return
    event.preventDefault()
    moveTo(target)
  }

  return (
    <div
      ref={box}
      className={ready ? 'compare compare-ready' : 'compare'}
      onPointerDown={onPointerDown}
      onPointerMove={(event) => dragging.current && follow(event)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
    >
      <div className="layer">{after}</div>
      <div className="layer" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
        {before}
      </div>
      {ready && (
        <div
          className="divider"
          style={{ left: `${position}%` }}
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(position)}
          aria-valuetext={`${Math.round(position)}% original, ${Math.round(100 - position)}% color`}
          onKeyDown={onKeyDown}
        >
          <span className="grip" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22">
              <path d="M9 6 3 12l6 6M15 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.5" />
            </svg>
          </span>
        </div>
      )}
    </div>
  )
}
