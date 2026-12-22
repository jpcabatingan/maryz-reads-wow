import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { DrawQueue } from './drawQueue'
import { openPdf, TextLayer, type PageViewport, type PDFDocumentProxy, type PDFPageProxy } from './pdf'
import './pdf.css'

const GAP = 12
/** How long the page must stay still before its selectable text is added. */
const STILL_MS = 150
// Above 2x the extra pixels cost memory on the tablet without looking sharper.
const sharpDensity = () => Math.min(window.devicePixelRatio || 1, 2)
/** While scrolling, a rougher page that arrives in time is better than a sharp one that arrives late. */
const DRAFT_DENSITY = 0.6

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
  const queue = useRef(new DrawQueue())
  const motion = useRef({ at: 0, top: 0, speed: 0 })
  const lastDrawMs = useRef(200)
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

  const isMoving = () => performance.now() - motion.current.at < STILL_MS
  async function untilStill() {
    do await new Promise((resolve) => setTimeout(resolve, STILL_MS))
    while (isMoving())
  }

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
      onScroll={(event) => {
        const { scrollTop, clientHeight } = event.currentTarget
        const now = performance.now()
        const { at, top, speed } = motion.current
        const latest = isMoving() ? (scrollTop - top) / Math.max(1, now - at) : 0
        motion.current = { at: now, top: scrollTop, speed: speed * 0.8 + latest * 0.2 }
        // Most scroll steps show the same pages, so only redraw the list every tenth of a screen.
        setView((before) =>
          Math.abs(before.top - scrollTop) < clientHeight / 10 ? before : { top: scrollTop, height: clientHeight },
        )
      }}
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
            queue={queue.current}
            distance={() => {
              const { scrollTop, clientHeight } = scroller.current!
              // Aim for where the view will be by the time a page is drawn.
              const travel = isMoving() ? motion.current.speed * lastDrawMs.current : 0
              return Math.abs(pages[index].top + pages[index].height / 2 - scrollTop - travel - clientHeight / 2)
            }}
            isMoving={isMoving}
            untilStill={untilStill}
            onDrawn={(ms) => {
              drawn.current.add(index)
              drawTimes.current.push(ms)
              lastDrawMs.current = ms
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
  queue: DrawQueue
  distance(): number
  isMoving(): boolean
  untilStill(): Promise<void>
  onDrawn(ms: number): void
  onGone(): void
}

function PdfPage({ doc, index, top, scale, queue, onDrawn, onGone, ...rest }: PageProps) {
  const picture = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ ...rest, onDrawn, onGone })
  callbacks.current = { ...rest, onDrawn, onGone }
  const [size, setSize] = useState<Size>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let gone = false
    let cancel = () => {}
    let stopText = () => {}
    let leaveQueue = () => {}
    const holder = picture.current!
    const layer = text.current!

    async function draw() {
      const started = performance.now()
      const page = await doc.getPage(index + 1)
      if (gone) return
      const viewport = page.getViewport({ scale })
      setSize({ width: viewport.width, height: viewport.height })

      const first = !holder.firstChild
      const sharp = sharpDensity()
      const density = callbacks.current.isMoving() ? Math.min(DRAFT_DENSITY, sharp) : sharp
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width * density)
      canvas.height = Math.floor(viewport.height * density)
      const render = page.render({ canvas, viewport, transform: [density, 0, 0, density, 0, 0] })
      cancel = () => render.cancel()
      try {
        await render.promise
      } catch (error) {
        release(canvas)
        throw error
      }
      if (gone) return release(canvas)
      // Swap only when finished, so the draft stays visible until the sharp page replaces it.
      const old = holder.querySelector('canvas')
      holder.replaceChildren(canvas)
      if (old) release(old)

      if (first) {
        callbacks.current.onDrawn(performance.now() - started)
        void addText(page, viewport).catch(fail)
      }
      if (density < sharp) {
        void callbacks.current.untilStill().then(() => {
          if (!gone) enqueue()
        })
      }
    }

    async function addText(page: PDFPageProxy, viewport: PageViewport) {
      await callbacks.current.untilStill()
      if (gone) return
      layer.replaceChildren()
      const textLayer = new TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport })
      stopText = () => textLayer.cancel()
      await textLayer.render()
      if (gone) return
      // Stops a selection from jumping to the end of the page when the pointer is between lines.
      const end = document.createElement('div')
      end.className = 'endOfContent'
      layer.append(end)
    }
    const fail = () => {
      if (!gone) setFailed(true)
    }
    const enqueue = () => {
      leaveQueue = queue.add({
        distance: () => callbacks.current.distance(),
        run: () => draw().catch(fail),
      })
    }
    enqueue()

    return () => {
      gone = true
      leaveQueue()
      cancel()
      stopText()
      callbacks.current.onGone()
      const canvas = holder.querySelector('canvas')
      if (canvas) release(canvas)
      holder.replaceChildren()
      layer.replaceChildren()
    }
  }, [doc, index, scale, queue])

  return (
    <div
      className="pdf-page"
      style={{ top, width: size?.width, height: size?.height, ['--total-scale-factor' as string]: scale }}
    >
      <div ref={picture} className="pdf-picture" aria-hidden="true" />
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

/** Chrome on Android frees canvas memory sooner when the canvas is emptied. */
function release(canvas: HTMLCanvasElement) {
  canvas.width = canvas.height = 0
}
