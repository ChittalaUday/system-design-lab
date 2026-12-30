/** Seeded random numbers (mulberry32): the same seed always gives the same run. */
export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Binary heap ordered by time, then by insertion, so ties always resolve the same way. */
export class EventQueue<T> {
  private h: { t: number; n: number; v: T }[] = []
  private n = 0
  get size() { return this.h.length }
  peek() { return this.h[0]?.t ?? Infinity }
  push(t: number, v: T) {
    const h = this.h, x = { t, n: this.n++, v }
    let i = h.length
    h.push(x)
    while (i) {
      const p = (i - 1) >> 1
      if (before(h[p], x)) break
      h[i] = h[p]; i = p
    }
    h[i] = x
  }
  pop() {
    const h = this.h, top = h[0], x = h.pop()!
    if (h.length) {
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= h.length) break
        if (c + 1 < h.length && before(h[c + 1], h[c])) c++
        if (before(x, h[c])) break
        h[i] = h[c]; i = c
      }
      h[i] = x
    }
    return top
  }
}
const before = (a: { t: number; n: number }, b: { t: number; n: number }) => a.t < b.t || (a.t === b.t && a.n < b.n)

export const percentile = (sorted: ArrayLike<number>, p: number) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0
