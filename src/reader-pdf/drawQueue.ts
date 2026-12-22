export interface DrawJob {
  /** How far the page is from the middle of the view, right now. */
  distance(): number
  run(): Promise<void>
}

/** Draws one page at a time, always the closest one next, so nearby pages do not compete with the one being read. */
export class DrawQueue {
  private waiting = new Set<DrawJob>()
  private busy = false

  /** Returns a function that takes the job out again if it has not started. */
  add(job: DrawJob): () => void {
    this.waiting.add(job)
    // Wait a moment so pages that appear together are compared before the first one starts.
    queueMicrotask(() => void this.next())
    return () => this.waiting.delete(job)
  }

  private async next() {
    if (this.busy) return
    this.busy = true
    while (this.waiting.size) {
      const job = [...this.waiting].reduce((best, other) => (other.distance() < best.distance() ? other : best))
      this.waiting.delete(job)
      // A page that fails reports it itself, and must not hold up the others.
      await job.run().catch(() => {})
    }
    this.busy = false
  }
}
