import { useEffect, useRef, useState } from 'react'

export function PenPad({ onStroke }: { onStroke(pressures: number[]): void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pressures = useRef<number[]>([])
  const last = useRef<{ x: number; y: number } | null>(null)
  const [hint, setHint] = useState('Draw here with the pen. Start light, then press harder.')

  useEffect(() => {
    const element = canvas.current!
    element.width = element.clientWidth * devicePixelRatio
    element.height = element.clientHeight * devicePixelRatio
  }, [])

  function draw(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!last.current) return
    const element = event.currentTarget
    const box = element.getBoundingClientRect()
    const context = element.getContext('2d')!
    context.strokeStyle = '#2f4c8f'
    context.lineCap = 'round'
    // One event can carry several pen positions; the merged ones keep the line smooth.
    const merged = event.nativeEvent.getCoalescedEvents?.() ?? []
    for (const point of merged.length ? merged : [event.nativeEvent]) {
      const x = (point.clientX - box.left) * devicePixelRatio
      const y = (point.clientY - box.top) * devicePixelRatio
      context.lineWidth = (1 + point.pressure * 10) * devicePixelRatio
      context.beginPath()
      context.moveTo(last.current.x, last.current.y)
      context.lineTo(x, y)
      context.stroke()
      last.current = { x, y }
      pressures.current.push(point.pressure)
    }
  }

  return (
    <>
      <canvas
        ref={canvas}
        className="pad"
        aria-label="Drawing area for the pen"
        onPointerDown={(event) => {
          if (event.pointerType !== 'pen') {
            setHint('That was not the pen. Use the S Pen here.')
            return
          }
          const box = event.currentTarget.getBoundingClientRect()
          event.currentTarget.setPointerCapture(event.pointerId)
          last.current = {
            x: (event.clientX - box.left) * devicePixelRatio,
            y: (event.clientY - box.top) * devicePixelRatio,
          }
        }}
        onPointerMove={draw}
        onPointerUp={() => {
          if (!last.current) return
          last.current = null
          setHint('Draw a bit more if there is no result yet.')
          onStroke(pressures.current)
        }}
        onPointerCancel={() => {
          last.current = null
        }}
      />
      <p className="hint">{hint}</p>
    </>
  )
}
