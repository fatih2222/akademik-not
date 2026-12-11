/** Caps concurrent canvas renders and serves the waiter with the lowest priority value first. */

interface Waiter {
  priority: () => number
  isCancelled: () => boolean
  resolve: (release: (() => void) | null) => void
}

export class RenderLimiter {
  private active = 0
  private waiters: Waiter[] = []

  readonly max: number

  constructor(max = 2) {
    this.max = max
  }

  get activeCount(): number {
    return this.active
  }

  get waitingCount(): number {
    return this.waiters.length
  }

  /** Resolves with a release function, or `null` when the request was cancelled while waiting. */
  acquire(opts: { priority?: () => number; isCancelled?: () => boolean } = {}): Promise<(() => void) | null> {
    return new Promise((resolve) => {
      this.waiters.push({
        priority: opts.priority ?? (() => 0),
        isCancelled: opts.isCancelled ?? (() => false),
        resolve,
      })
      this.pump()
    })
  }

  private pump(): void {
    // Drop cancelled waiters first so they never take a slot.
    this.waiters = this.waiters.filter((w) => {
      if (w.isCancelled()) {
        w.resolve(null)
        return false
      }
      return true
    })
    while (this.active < this.max && this.waiters.length > 0) {
      let best = 0
      let bestPriority = this.waiters[0].priority()
      for (let i = 1; i < this.waiters.length; i++) {
        const p = this.waiters[i].priority()
        if (p < bestPriority) {
          best = i
          bestPriority = p
        }
      }
      const [w] = this.waiters.splice(best, 1)
      this.active++
      let released = false
      w.resolve(() => {
        if (released) return
        released = true
        this.active--
        this.pump()
      })
    }
  }
}

export const renderLimiter = new RenderLimiter(2)
