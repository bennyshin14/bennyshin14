import { useEffect, useRef, useState } from 'react'
import sampleAfter from './assets/sample-after.webp'
import sampleBefore from './assets/sample-before.webp'
import { Compare } from './components/Compare'
import { FilmSheet } from './components/FilmSheet'
import { IntensitySlider } from './components/IntensitySlider'
import { StepWedge } from './components/StepWedge'
import { ERROR_TEXT } from './lib/errors'
import { MAX_SIDE } from './lib/files'
import { MODEL_BYTES } from './lib/model'
import { useColorizer } from './useColorizer'

const megabytes = (bytes: number) => Math.round(bytes / 1e6)

/** Shows a canvas that is drawn to outside React. */
function CanvasSlot({ canvas, label }: { canvas: HTMLCanvasElement; label: string }) {
  const slot = useRef<HTMLDivElement>(null)
  useEffect(() => {
    slot.current?.replaceChildren(canvas)
  }, [canvas])
  return <div ref={slot} className="slot" role="img" aria-label={label} />
}

/** Accepts photos dropped anywhere on the page or pasted. Returns true during a drag. */
function useDropAndPaste(onFile: (file: File) => void) {
  const [over, setOver] = useState(false)
  useEffect(() => {
    let depth = 0
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return
      depth++
      setOver(true)
    }
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setOver(false)
    }
    const move = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault()
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setOver(false)
      const file = event.dataTransfer?.files[0]
      if (file) onFile(file)
    }
    const paste = (event: ClipboardEvent) => {
      const file = event.clipboardData?.files[0]
      if (file) onFile(file)
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', move)
    window.addEventListener('drop', drop)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', move)
      window.removeEventListener('drop', drop)
      window.removeEventListener('paste', paste)
    }
  }, [onFile])
  return over
}

export default function App() {
  const app = useColorizer()
  const { photo, stage, loaded, error } = app
  const picker = useRef<HTMLInputElement>(null)
  const dragging = useDropAndPaste(app.open)
  const choose = () => picker.current?.click()

  const errorPanel = error && (
    <div className="error" role="alert">
      <div>
        <strong>{ERROR_TEXT[error.code].title}</strong>
        <p>{ERROR_TEXT[error.code].body}</p>
      </div>
      {ERROR_TEXT[error.code].retry && photo ? (
        <button type="button" onClick={app.retry}>
          Try again
        </button>
      ) : (
        <button type="button" onClick={app.dismissError}>
          Dismiss
        </button>
      )}
    </div>
  )

  return (
    <>
      <header>
        <span className="brand">Graycard</span>
        <span>Photos stay on your device</span>
      </header>

      <main className={photo ? 'work' : 'intro'}>
        {photo ? (
          <>
            <h1 className="visually-hidden">Color your black-and-white photos</h1>
            <FilmSheet
              width={photo.width}
              height={photo.height}
              title={photo.file.name}
              detail={`${photo.width} × ${photo.height}`}
              showLabels={stage === 'done'}
            >
              <Compare
                key={photo.id}
                ready={stage === 'done'}
                label="Compare before and after"
                before={<CanvasSlot canvas={photo.before} label="Original photo" />}
                after={<CanvasSlot canvas={photo.after} label="Colorized photo" />}
              />
            </FilmSheet>

            <div className="panel">
              {errorPanel}

              {stage === 'downloading' && (
                <div className="status">
                  <p>
                    <strong>Downloading the model</strong>
                    <span className="numbers">
                      {megabytes(loaded)} of {megabytes(MODEL_BYTES)} MB
                    </span>
                  </p>
                  <StepWedge value={loaded / MODEL_BYTES} label="Model download" />
                  <p className="hint">This happens once. Your browser keeps it for next time.</p>
                </div>
              )}
              {(stage === 'opened' || stage === 'starting' || stage === 'colorizing') && (
                <div className="status">
                  <p>
                    <strong>{stage === 'colorizing' ? 'Colorizing' : 'Getting ready'}</strong>
                  </p>
                  <StepWedge value={null} label="Colorizing the photo" />
                  <p className="hint">Usually a few seconds, or up to a minute on older devices.</p>
                </div>
              )}

              {stage === 'done' && (
                <IntensitySlider value={app.intensity} onChange={app.setIntensity} />
              )}
              {(stage === 'done' || stage === 'failed') && (
                <div className="actions">
                  {stage === 'done' && (
                    <button
                      type="button"
                      className="primary"
                      onClick={app.download}
                      disabled={app.exporting}
                    >
                      {app.exporting ? 'Preparing PNG' : 'Download PNG'}
                    </button>
                  )}
                  <button type="button" onClick={choose}>
                    Choose another photo
                  </button>
                </div>
              )}

              {photo.original && (
                <p className="hint">
                  This photo was {photo.original.width} × {photo.original.height}, so it was scaled
                  down to {photo.width} × {photo.height}. The limit is {MAX_SIDE} pixels per side.
                </p>
              )}
              {stage === 'done' && (
                <p className="hint">
                  The colors are the AI’s guess, not historical fact. Made in{' '}
                  {(app.ms / 1000).toFixed(1)} s on your{' '}
                  {app.backend === 'webgpu' ? 'graphics card' : 'processor'}.
                </p>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="pitch">
              <h1>
                Color your <span className="nowrap">black-and-white</span> photos
              </h1>
              <p className="lead">
                An AI model runs inside your browser and adds the color. Nothing is uploaded.
              </p>
              <button type="button" className="primary" onClick={choose}>
                Choose a photo
              </button>
              <p>Or drop one anywhere on this page, or paste it. JPG, PNG or WebP.</p>
              {errorPanel}
              <p className="hint">
                Your first photo downloads the model, {megabytes(MODEL_BYTES)} MB. After that it’s
                kept in your browser. The colors are the AI’s guess, not historical fact.
              </p>
            </div>
            <FilmSheet
              width={880}
              height={613}
              title="Broadway, Saratoga Springs, N.Y."
              detail="c. 1900–1915"
              showLabels
            >
              <Compare
                ready
                label="Compare the sample before and after"
                before={
                  <img
                    src={sampleBefore}
                    alt="A tree-lined street with people walking, in black and white"
                    draggable={false}
                  />
                }
                after={
                  <img
                    src={sampleAfter}
                    alt="The same street, colorized by this site"
                    draggable={false}
                  />
                }
              />
            </FilmSheet>
          </>
        )}
      </main>

      <footer>
        Colorized with{' '}
        <a href="https://github.com/piddnad/DDColor" rel="noreferrer">
          DDColor
        </a>{' '}
        (<a href="https://huggingface.co/edgetools/ddcolor" rel="noreferrer">ONNX export</a>
        ), Apache-2.0. Sample photo: Detroit Publishing Co., public domain.
      </footer>

      <input
        ref={picker}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          // Reset, so choosing the same file again still counts as a change.
          event.target.value = ''
          if (file) void app.open(file)
        }}
      />
      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          Drop the photo to color it
        </div>
      )}
      <div className="visually-hidden" role="status">
        {stage === 'colorizing' && photo && 'Colorizing the photo'}
        {stage === 'done' && 'The photo is colorized'}
      </div>
    </>
  )
}
