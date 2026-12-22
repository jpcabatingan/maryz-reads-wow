import type { PageState } from '../reader-pdf/PdfView'

export interface Verdict {
  status: 'pass' | 'fail'
  detail: string
}

export interface ScrollRun {
  /** Milliseconds between one frame and the next. */
  frames: number[]
  /** For each frame, how much of the page in the middle of the view was showing. */
  middle: PageState[]
  drawTimes: number[]
}

const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)

/** Smooth means few visible hitches (a frame over 50 ms) and few moments looking at an empty page. */
export function judgeScroll({ frames, middle, drawTimes }: ScrollRun): Verdict {
  if (frames.length < 30) return { status: 'fail', detail: 'The test was too short to measure. Run it again.' }
  const jerky = share(frames.filter((ms) => ms > 50).length, frames.length)
  const empty = share(middle.filter((m) => m === 'blank').length, middle.length)
  const partial = share(middle.filter((m) => m === 'part').length, middle.length)
  const sorted = [...drawTimes].sort((a, b) => a - b)
  const typical = sorted[Math.floor(sorted.length / 2)] ?? 0
  return {
    status: jerky <= 5 && empty <= 10 ? 'pass' : 'fail',
    detail: `${jerky}% of frames were slow, the page was blank ${empty}% and still filling in ${partial}% of the time, and a page took about ${Math.round(typical)} ms to draw (slowest ${Math.round(sorted.at(-1) ?? 0)} ms).`,
  }
}

/** A pen without pressure support reports the same value (usually 0.5) for every point. */
export function judgePressure(pressures: number[]): Verdict | null {
  if (pressures.length < 40) return null
  const low = Math.min(...pressures)
  const high = Math.max(...pressures)
  const range = `Pressure went from ${low.toFixed(2)} to ${high.toFixed(2)}.`
  return high - low >= 0.15
    ? { status: 'pass', detail: range }
    : { status: 'fail', detail: `${range} It should change more when you press harder.` }
}

export type Pointer = 'mouse' | 'touch' | 'pen'

/** Which ways of selecting text matter depends on the device: a laptop has no pen to test. */
export function neededPointers(hasTouch: boolean, hasPen: boolean): Pointer[] {
  const needed: Pointer[] = hasTouch ? ['touch'] : ['mouse']
  if (hasPen) needed.push('pen')
  return needed
}
