import { describe, expect, it } from 'vitest'
import { judgePressure, judgeScroll, neededPointers, type ScrollRun } from './verdicts'

const run = (frames: number[], middle: ScrollRun['middle'] = frames.map(() => 'whole')): ScrollRun => ({ frames, middle, drawTimes: [100, 200, 300] })

describe('judgeScroll', () => {
  it('passes steady frames', () => {
    expect(judgeScroll(run(Array(100).fill(16))).status).toBe('pass')
  })
  it('fails when many frames are slow', () => {
    expect(judgeScroll(run([...Array(90).fill(16), ...Array(10).fill(80)])).status).toBe('fail')
  })
  it('fails when pages stay blank', () => {
    const middle: ScrollRun['middle'] = Array.from({ length: 100 }, (_, i) => (i < 20 ? 'blank' : 'whole'))
    expect(judgeScroll(run(Array(100).fill(16), middle)).status).toBe('fail')
  })
})

describe('judgePressure', () => {
  it('waits for enough points', () => expect(judgePressure([0.1, 0.9])).toBeNull())
  it('passes changing pressure', () =>
    expect(judgePressure(Array.from({ length: 50 }, (_, i) => i / 50))?.status).toBe('pass'))
  it('fails constant pressure', () => expect(judgePressure(Array(50).fill(0.5))?.status).toBe('fail'))
})

it('asks only for the pointers a device has', () => {
  expect(neededPointers(false, false)).toEqual(['mouse'])
  expect(neededPointers(true, true)).toEqual(['touch', 'pen'])
})
