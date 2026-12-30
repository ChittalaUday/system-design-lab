export const PY = `
import asyncio, random, time

async def bench(call, rate: float, seconds: float) -> list[float]:
    """Send on a random timetable. Never wait for one answer before sending the next."""
    start = due = time.perf_counter()
    waits: list[float] = []

    async def one(due: float) -> None:
        await call()
        waits.append((time.perf_counter() - due) * 1000)   # from when it was due

    async with asyncio.TaskGroup() as group:
        while due < start + seconds:
            await asyncio.sleep(max(0, due - time.perf_counter()))
            group.create_task(one(due))
            due += random.expovariate(rate)                # readers bunch up; so does this
    return sorted(waits)

# waits = asyncio.run(bench(call, rate=40, seconds=60))
# print("p99", waits[int(len(waits) * 0.99)], "worst", waits[-1])`
export const TS = `
/** A few connections that do wait for answers, and an honest clock. */
async function bench(call: () => Promise<void>, rate: number, seconds: number, connections = 10) {
  const start = performance.now(), waits: number[] = []
  let due = start
  const connection = async () => {
    while (due < start + seconds * 1000) {
      const mine = due
      due += (-Math.log(1 - Math.random()) / rate) * 1000   // the next one on the timetable
      const early = mine - performance.now()
      if (early > 0) await new Promise(ok => setTimeout(ok, early))
      await call()
      waits.push(performance.now() - mine)                  // not from when it was sent
    }
  }
  await Promise.all(Array.from({ length: connections }, connection))
  waits.sort((a, b) => a - b)
  return { p99: waits[Math.floor(waits.length * 0.99)], worst: waits.at(-1) }
}`
export const SH = `
# wrk sends, waits, and sends again. It finds the highest throughput.
wrk -t2 -c10 -d60s --latency https://staging.inkwell.example/price/fog

# wrk2 adds a rate, and counts from when each request was due.
# (The program it builds is also called wrk.)
./wrk2/wrk -t2 -c10 -d60s -R40 --latency https://staging.inkwell.example/price/fog`
