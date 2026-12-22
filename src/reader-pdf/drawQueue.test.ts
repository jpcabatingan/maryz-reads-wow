import { expect, it } from 'vitest'
import { DrawQueue } from './drawQueue'

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

it('draws the closest page next, one at a time, and skips removed pages', async () => {
  const queue = new DrawQueue(1)
  const order: number[] = []
  let running = 0
  const job = (page: number, distance: number, fails = false) => ({
    distance: () => distance,
    run: async () => {
      expect(++running).toBe(1)
      await settle()
      running--
      order.push(page)
      if (fails) throw new Error('broken page')
    },
  })
  queue.add(job(1, 900))
  queue.add(job(2, 10, true))
  queue.add(job(3, 400))
  queue.add(job(4, 50))()
  for (let i = 0; i < 6; i++) await settle()
  expect(order).toEqual([2, 3, 1])
})
