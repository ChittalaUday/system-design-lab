export const NODE = `
import sharp from 'sharp'
import { monitorEventLoopDelay } from 'node:perf_hooks'

// Holds everyone: the arithmetic runs on the event loop.
app.post('/covers-slow', (req, res) => res.send(resizeInJavaScript(req.body)))

// Holds nobody: sharp calls a compiled library on threads outside the loop.
app.post('/covers', async (req, res) => {
  res.send(await sharp(req.body).resize(300).jpeg().toBuffer())
})

// Watch the loop itself. The processor graph won't show this.
const late = monitorEventLoopDelay({ resolution: 10 })
late.enable()
setInterval(() => {
  console.log('loop late by, ms (99 in 100):', late.percentile(99) / 1e6)
  late.reset()
}, 10_000)`
export const PY = `
import asyncio
import os
from concurrent.futures import ProcessPoolExecutor

# One thread at a time runs Python code in a process, so use several processes.
# Each has its own memory: don't load a large table in every one.

def score(text: str) -> float:          # heavy, and written in plain Python
    return sum(len(word) ** 0.5 for word in text.split())

async def handle(pool: ProcessPoolExecutor, text: str) -> float:
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(pool, score, text)   # the loop stays free

async def main() -> None:
    with ProcessPoolExecutor(max_workers=os.cpu_count()) as pool:
        print(await asyncio.gather(*(handle(pool, "salt orchard " * 50_000) for _ in range(8))))

if __name__ == "__main__":
    asyncio.run(main())`
export const GO = `
// Each request already has its own goroutine, spread over all the cores.
// Waiting is cheap. Computing still isn't, so let in only as many as there are cores.
var working = make(chan struct{}, runtime.GOMAXPROCS(0))

func covers(w http.ResponseWriter, r *http.Request) {
	select {
	case working <- struct{}{}:
		defer func() { <-working }()
	case <-r.Context().Done(): // the reader has gone
		return
	}
	picture, err := resize(http.MaxBytesReader(w, r.Body, 20<<20), 300)
	if err != nil {
		http.Error(w, "that isn't a picture we can read", http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Write(picture)
}`
