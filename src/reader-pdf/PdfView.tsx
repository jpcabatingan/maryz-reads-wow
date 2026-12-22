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
/** Screens of pages kept ready as drafts. A slow page then has time to draw before it is reached. */
const SCREENS_AHEAD = 4
const SCREENS_BEHIND = 1

export interface PdfViewHandle {
  scroller: HTMLElement
  pageStep: number
  drawTimes: number[]
  /** How much of the page in the middle of the view is showing. */
  middle(): PageState
}

export type PageState = 'blank' | 'part' | 'whole'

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
  const drawn = useRef(new Map<number, PageState>())
  const drawTimes = useRef<number[]>([])
  const callbacks = useRef({ onReady, onError })
  callbacks.current = { onReady, onError }
  const [doc, setDoc] = useState<PDFDocumentProxy>()
  const [sizes, setSizes] = useState<Size[]>([])
  const [width, setWidth] = useState(0)
  const [view, setView] = useState({ top: 0, height: 0 })
  const queue = useRef(new DrawQueue(2))
  const motion = useRef({ at: 0, top: 0, speed: 0 })
  const stillTimer = useRef<number>(undefined)
  const [still, setStill] = useState(true)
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
    return () => {
      observer.disconnect()
      clearTimeout(stillTimer.current)
    }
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
      middle() {
        const middle = element.scrollTop + element.clientHeight / 2
        const index = pages.findIndex((page) => page.top + page.height + GAP > middle)
        return drawn.current.get(index) ?? 'blank'
      },
    }
    return () => {
      handle.current = null
    }
  }, [handle, pages])

  const inRange = (page: { top: number; height: number }, above: number, below: number) =>
    page.top + page.height > view.top - view.height * above && page.top < view.top + view.height * (1 + below)
  const goingUp = motion.current.speed < 0
  const [above, below] = goingUp ? [SCREENS_AHEAD, SCREENS_BEHIND] : [SCREENS_BEHIND, SCREENS_AHEAD]
  const mounted = doc && width ? pages.flatMap((page, index) => (inRange(page, above, below) ? [index] : [])) : []

  /** Pages about to be read come first, then pages already passed. */
  function distance(index: number) {
    const { scrollTop, clientHeight } = scroller.current!
    const { top, height } = pages[index]
    const away = top + height / 2 - (scrollTop + clientHeight / 2)
    const passed = motion.current.speed < 0 ? away > height / 2 : away < -height / 2
    return Math.abs(away) + (passed ? total : 0)
  }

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
        const { at, top } = motion.current
        motion.current = { at: now, top: scrollTop, speed: (scrollTop - top) / Math.max(1, now - at) }
        setStill(false)
        clearTimeout(stillTimer.current)
        stillTimer.current = window.setTimeout(() => {
          setView({ top: motion.current.top, height: clientHeight })
          setStill(true)
        }, STILL_MS)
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
        {mounted.map((index) => (
          <PdfPage
            key={index}
            doc={doc!}
            index={index}
            top={pages[index].top}
            scale={pages[index].scale}
            queue={queue.current}
            sharp={still && inRange(pages[index], 0.5, 0.5)}
            distance={() => distance(index)}
            onShown={() => drawn.current.set(index, 'part')}
            onDrawn={(ms) => {
              drawn.current.set(index, 'whole')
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
  queue: DrawQueue
  /** Near the view and not scrolling: worth drawing in full detail, with selectable text. */
  sharp: boolean
  distance(): number
  /** Part of the page is on screen. */
  onShown(): void
  onDrawn(ms: number): void
  onGone(): void
}

function PdfPage({ doc, index, top, scale, queue, sharp, distance, onShown, onDrawn, onGone }: PageProps) {
  const picture = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const latest = useRef({ sharp, distance, onShown, onDrawn, onGone })
  latest.current = { sharp, distance, onShown, onDrawn, onGone }
  const sharpen = useRef(() => {})
  const [size, setSize] = useState<Size>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let gone = false
    let busy = false
    let broken = false
    let density = 0
    let cancel = () => {}
    let stopText = () => {}
    let leaveQueue = () => {}
    const holder = picture.current!
    const layer = text.current!

    const fail = () => {
      broken = true
      if (!gone) setFailed(true)
    }

    function enqueue() {
      if (busy || gone) return
      busy = true
      leaveQueue = queue.add({
        distance: () => latest.current.distance(),
        run: async () => {
          await draw().catch(fail)
          busy = false
          sharpen.current()
        },
      })
    }

    async function draw() {
      const started = performance.now()
      const page = await doc.getPage(index + 1)
      if (gone) return
      const viewport = page.getViewport({ scale })
      setSize({ width: viewport.width, height: viewport.height })

      const next = latest.current.sharp ? sharpDensity() : Math.min(DRAFT_DENSITY, sharpDensity())
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width * next)
      canvas.height = Math.floor(viewport.height * next)
      const render = page.render({ canvas, viewport, transform: [next, 0, 0, next, 0, 0], partialFrames: !density })
      cancel = () => render.cancel()
      if (!density) {
        // Nothing is showing yet, so show a slow page while it is still being drawn.
        holder.replaceChildren(canvas)
        render.onFrame = () => {
          if (!gone) latest.current.onShown()
        }
      }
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
      if (old && old !== canvas) release(old)
      if (!density) latest.current.onDrawn(performance.now() - started)
      density = next
      if (density === sharpDensity()) void addText(page, viewport).catch(fail)
    }

    async function addText(page: PDFPageProxy, viewport: PageViewport) {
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

    sharpen.current = () => {
      if (latest.current.sharp && density < sharpDensity() && !broken) enqueue()
    }
    enqueue()

    return () => {
      gone = true
      leaveQueue()
      cancel()
      stopText()
      latest.current.onGone()
      const canvas = holder.querySelector('canvas')
      if (canvas) release(canvas)
      holder.replaceChildren()
      layer.replaceChildren()
    }
  }, [doc, index, scale, queue])

  useEffect(() => {
    if (sharp) sharpen.current()
  }, [sharp])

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
