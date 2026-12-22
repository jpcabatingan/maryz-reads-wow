import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { openPdf, TextLayer, type PDFDocumentProxy } from './pdf'
import './pdf.css'

const GAP = 12

export interface PdfViewHandle {
  scroller: HTMLElement
  pageStep: number
  drawTimes: number[]
  /** Whether the page in the middle of the view has been drawn. */
  middleIsDrawn(): boolean
}

interface Props {
  data: Blob | Uint8Array<ArrayBuffer>
  label: string
  handle?: RefObject<PdfViewHandle | null>
  onReady?(pages: number): void
  onError?(message: string): void
}

interface Size {
  width: number
  height: number
}

export function PdfView({ data, label, handle, onReady, onError }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const drawn = useRef(new Set<number>())
  const drawTimes = useRef<number[]>([])
  const callbacks = useRef({ onReady, onError })
  callbacks.current = { onReady, onError }
  const [doc, setDoc] = useState<PDFDocumentProxy>()
  const [sizes, setSizes] = useState<Size[]>([])
  const [width, setWidth] = useState(0)
  const [view, setView] = useState({ top: 0, height: 0 })
  const [message, setMessage] = useState('Opening the PDF…')

  useEffect(() => {
    let closed = false
    let task: ReturnType<typeof openPdf> | undefined
    async function open() {
      try {
        // PDF.js takes ownership of the bytes it is given, so hand it a copy.
        const bytes = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data.slice()
        if (closed) return
        task = openPdf(bytes)
        const opened = await task.promise
        const pages = await Promise.all(Array.from({ length: opened.numPages }, (_, i) => opened.getPage(i + 1)))
        if (closed) return
        setSizes(
          pages.map((page) => {
            const { width, height } = page.getViewport({ scale: 1 })
            return { width, height }
          }),
        )
        setDoc(opened)
        setMessage('')
        callbacks.current.onReady?.(opened.numPages)
      } catch (error) {
        if (closed) return
        const locked = error instanceof Error && error.name === 'PasswordException'
        const text = locked
          ? 'This PDF needs a password, so it cannot be opened here. Choose another file.'
          : 'This PDF could not be opened. Try downloading it again, or choose another file.'
        setMessage(text)
        callbacks.current.onError?.(text)
      }
    }
    void open()
    return () => {
      closed = true
      void task?.destroy()
      drawn.current.clear()
      drawTimes.current = []
    }
  }, [data])

  useEffect(() => {
    const element = scroller.current!
    const observer = new ResizeObserver(() => {
      setWidth(element.clientWidth)
      setView({ top: element.scrollTop, height: element.clientHeight })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const pages = useMemo(() => {
    let top = GAP
    return sizes.map((size) => {
      const scale = Math.max(0.1, (width - GAP * 2) / size.width)
      const page = { top, scale, height: size.height * scale }
      top += page.height + GAP
      return page
    })
  }, [sizes, width])

  const last = pages.at(-1)
  const total = last ? last.top + last.height + GAP : 0

  useEffect(() => {
    if (!handle || !pages.length || !scroller.current) return
    const element = scroller.current
    handle.current = {
      scroller: element,
      pageStep: pages[0].height + GAP,
      drawTimes: drawTimes.current,
      middleIsDrawn() {
        const middle = element.scrollTop + element.clientHeight / 2
        const index = pages.findIndex((page) => page.top + page.height + GAP > middle)
        return drawn.current.has(index)
      },
    }
    return () => {
      handle.current = null
    }
  }, [handle, pages])

  // One screen of margin on each side means a page is usually ready before it scrolls in.
  const visible =
    doc && width
      ? pages.flatMap((page, index) =>
          page.top + page.height > view.top - view.height && page.top < view.top + view.height * 2 ? [index] : [],
        )
      : []

  return (
    <div
      ref={scroller}
      className="pdf"
      role="region"
      aria-label={label}
      tabIndex={0}
      onScroll={(event) => setView({ top: event.currentTarget.scrollTop, height: event.currentTarget.clientHeight })}
    >
      {message && (
        <p className="pdf-message" role="status">
          {message}
        </p>
      )}
      <div style={{ height: total, position: 'relative' }}>
        {visible.map((index) => (
          <PdfPage
            key={index}
            doc={doc!}
            index={index}
            top={pages[index].top}
            scale={pages[index].scale}
            onDrawn={(ms) => {
              drawn.current.add(index)
              drawTimes.current.push(ms)
            }}
            onGone={() => drawn.current.delete(index)}
          />
        ))}
      </div>
    </div>
  )
}

interface PageProps {
  doc: PDFDocumentProxy
  index: number
  top: number
  scale: number
  onDrawn(ms: number): void
  onGone(): void
}

function PdfPage({ doc, index, top, scale, onDrawn, onGone }: PageProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ onDrawn, onGone })
  callbacks.current = { onDrawn, onGone }
  const [size, setSize] = useState<Size>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let gone = false
    let stop = () => {}
    const target = canvas.current!
    const layer = text.current!
    async function draw() {
      const started = performance.now()
      const page = await doc.getPage(index + 1)
      if (gone) return
      const viewport = page.getViewport({ scale })
      // Above 2x the extra pixels cost memory on the tablet without looking sharper.
      const density = Math.min(window.devicePixelRatio || 1, 2)
      target.width = Math.floor(viewport.width * density)
      target.height = Math.floor(viewport.height * density)
      setSize({ width: viewport.width, height: viewport.height })
      const render = page.render({ canvas: target, viewport, transform: [density, 0, 0, density, 0, 0] })
      stop = () => render.cancel()
      await render.promise
      if (gone) return
      callbacks.current.onDrawn(performance.now() - started)

      layer.replaceChildren()
      const textLayer = new TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport })
      stop = () => textLayer.cancel()
      await textLayer.render()
      if (gone) return
      // Stops a selection from jumping to the end of the page when the pointer is between lines.
      const end = document.createElement('div')
      end.className = 'endOfContent'
      layer.append(end)
    }
    draw().catch(() => {
      if (!gone) setFailed(true)
    })
    return () => {
      gone = true
      stop()
      callbacks.current.onGone()
      // Chrome on Android frees canvas memory sooner when the canvas is emptied.
      target.width = target.height = 0
    }
  }, [doc, index, scale])

  return (
    <div
      className="pdf-page"
      style={{ top, width: size?.width, height: size?.height, ['--total-scale-factor' as string]: scale }}
    >
      <canvas ref={canvas} style={{ width: size?.width, height: size?.height }} aria-hidden="true" />
      <div
        ref={text}
        className="textLayer"
        onPointerDown={(event) => event.currentTarget.classList.add('selecting')}
        onPointerUp={(event) => event.currentTarget.classList.remove('selecting')}
        onPointerCancel={(event) => event.currentTarget.classList.remove('selecting')}
      />
      {failed && <p className="pdf-message">Page {index + 1} could not be drawn.</p>}
    </div>
  )
}
