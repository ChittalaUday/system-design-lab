export const TS = `
export class Breaker {
  state: 'closed' | 'open' | 'half-open' = 'closed'
  private seen: { at: number; ok: boolean }[] = []
  private retryAt = 0
  private trying = false                       // one trial call at a time

  async call<T, F>(work: (signal: AbortSignal) => Promise<T>, fallback: () => F): Promise<T | F> {
    if (this.state === 'open' && Date.now() >= this.retryAt) this.state = 'half-open'
    const trial = this.state === 'half-open'
    if (this.state === 'open' || (trial && this.trying)) return fallback()
    if (trial) this.trying = true
    try {
      const answer = await work(AbortSignal.timeout(500))
      this.note(true, trial)
      return answer
    } catch {
      this.note(false, trial)
      return fallback()
    } finally {
      if (trial) this.trying = false
    }
  }

  private note(ok: boolean, trial: boolean) {
    if (trial) return ok ? this.close() : this.open()
    if (this.state !== 'closed') return        // a late answer, from before it opened
    const now = Date.now()
    this.seen = [...this.seen.filter(r => r.at > now - 5000), { at: now, ok }]
    const failed = this.seen.filter(r => !r.ok).length
    if (this.seen.length >= 20 && failed / this.seen.length >= 0.3) this.open()
  }
  private open() { this.state = 'open'; this.retryAt = Date.now() + 6000 }
  private close() { this.state = 'closed'; this.seen = [] }
}`
export const JAVA = `
// Resilience4j. A slow call can count as a failure too.
var config = CircuitBreakerConfig.custom()
    .slidingWindowType(SlidingWindowType.TIME_BASED)
    .slidingWindowSize(5)                                // seconds
    .minimumNumberOfCalls(20)
    .failureRateThreshold(30)                            // per cent
    .slowCallDurationThreshold(Duration.ofMillis(500))
    .slowCallRateThreshold(30)
    .waitDurationInOpenState(Duration.ofSeconds(6))
    .permittedNumberOfCallsInHalfOpenState(5)
    .build();
var breaker = CircuitBreaker.of("reviews", config);

Optional<Stars> stars(String book) {
    try {
        return Optional.of(breaker.executeSupplier(() -> reviews.stars(book)));
    } catch (Exception e) {                              // open, or the call failed
        return Optional.empty();
    }
}`
