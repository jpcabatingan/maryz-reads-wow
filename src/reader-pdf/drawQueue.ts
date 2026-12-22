export interface DrawJob {
  /** How far the page is from the middle of the view, right now. */
  distance(): number
  run(): Promise<void>
}

/** Draws a few pages at a time, always the closest one next. A second slot lets quick pages overtake a slow one. */
export class DrawQueue {
  private waiting = new Set<DrawJob>()
  private running = 0

  constructor(private limit: number) {}

  /** Returns a function that takes the job out again if it has not started. */
  add(job: DrawJob): () => void {
    this.waiting.add(job)
    // Wait a moment so pages that appear together are compared before the first one starts.
    queueMicrotask(() => void this.next())
    return () => this.waiting.delete(job)
  }

  private async next() {
    if (this.running >= this.limit) return
    this.running++
    while (this.waiting.size) {
      const job = [...this.waiting].reduce((best, other) => (other.distance() < best.distance() ? other : best))
      this.waiting.delete(job)
      // A page that fails reports it itself, and must not hold up the others.
      await job.run().catch(() => {})
    }
    this.running--
  }
}
