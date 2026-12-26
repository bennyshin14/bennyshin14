import type { CSSProperties, ReactNode } from 'react'

interface Props {
  width: number
  height: number
  /** Edge print along the top, as on real sheet film. */
  title: string
  detail: string
  showLabels: boolean
  children: ReactNode
}

/** A sheet of film: black border, notched corner, and edge print. */
export function FilmSheet({ width, height, title, detail, showLabels, children }: Props) {
  return (
    <figure className="sheet" style={{ '--ratio': width / height } as CSSProperties}>
      <div className="edge">
        <span className="edge-title">{title}</span>
        <span className="edge-detail">{detail}</span>
      </div>
      <div className="exposure">{children}</div>
      <figcaption className="edge">
        <span>{showLabels && 'Before'}</span>
        <span>{showLabels && 'After'}</span>
      </figcaption>
    </figure>
  )
}
