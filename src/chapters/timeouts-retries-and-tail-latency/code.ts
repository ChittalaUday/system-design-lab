export const TS = `
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms))
let budget = 100                                  // shared by every call to Payments

export async function pay(order: Order): Promise<Receipt> {
  budget = Math.min(100, budget + 0.1)            // ten orders earn one retry
  for (let tries = 0; ; tries++) {
    const res = await fetch(PAYMENTS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': order.id },
      body: JSON.stringify(order),
      signal: AbortSignal.timeout(500),
    }).catch(() => null)                          // timed out, or the line dropped
    if (res?.ok) return res.json()
    if (res && res.status < 500 && res.status !== 429) throw new Error('Refused: ' + res.status)
    if (tries === 3 || budget < 1) throw new Error('Payments is unavailable')
    budget--
    await sleep(Math.random() * 500 * 2 ** tries) // up to 0.5 s, 1 s, 2 s
  }
}`
export const PY = `
import asyncio, random
import httpx

budget = 100.0                                    # shared by every call to Payments

async def pay(client: httpx.AsyncClient, order: dict) -> dict:
    global budget
    budget = min(100, budget + 0.1)               # ten orders earn one retry
    for tries in range(4):
        try:
            res = await client.post("/pay", json=order, timeout=0.5,
                                    headers={"Idempotency-Key": order["id"]})
            if res.status_code < 500 and res.status_code != 429:
                return res.raise_for_status().json()
        except httpx.TransportError:              # includes timeouts
            pass
        if tries == 3 or budget < 1:
            break
        budget -= 1
        await asyncio.sleep(random.uniform(0, 0.5 * 2 ** tries))
    raise RuntimeError("Payments is unavailable")`
export const GO = `
// The other side: Payments protects itself.
var slots = make(chan struct{}, 200)              // at most 200 calls inside

func protect(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:                                  // full: say so at once
			w.Header().Set("Retry-After", "1")
			http.Error(w, "busy", http.StatusServiceUnavailable)
			return
		}
		// Our own header: how long the caller will still wait.
		if ms, err := strconv.Atoi(r.Header.Get("X-Time-Left-Ms")); err == nil {
			ctx, cancel := context.WithTimeout(r.Context(), time.Duration(ms)*time.Millisecond)
			defer cancel()
			r = r.WithContext(ctx)
		}
		next.ServeHTTP(w, r)
	})
}`
