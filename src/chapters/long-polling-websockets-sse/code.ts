export const SERVER = `
// Server-Sent Events: an ordinary answer that never ends. (Node, Express)
app.get('/parcels/:id/news', async (req, res) => {
  const parcel = await parcels.find(req.params.id, req.reader)   // may this reader see it?
  if (!parcel) return res.status(404).end()

  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
  res.write(\`retry: \${1000 + Math.random() * 29000 | 0}\\n\\n\`)    // a different wait for each page

  const send = (e: News) => res.write(\`id: \${e.id}\\ndata: \${JSON.stringify(e)}\\n\\n\`)
  const stop = bus.listen(parcel.id, send)                       // listen first, so nothing slips through

  const seen = Number(req.get('Last-Event-ID') ?? 0)
  for (const e of await news.after(parcel.id, seen)) send(e)     // may repeat one, so each has an id

  const beat = setInterval(() => res.write(': still here\\n\\n'), 15_000)
  res.on('close', () => { clearInterval(beat); stop() })
})`
export const PAGE = `
// The browser does the rest: it reconnects by itself and sends Last-Event-ID.
const news = new EventSource('/parcels/412/news')
const shown = new Set()

news.onmessage = e => {
  if (shown.has(e.lastEventId)) return        // the same message can come twice
  shown.add(e.lastEventId)
  showOnMap(JSON.parse(e.data))
}
news.onerror = () => {
  if (news.readyState === EventSource.CLOSED) showOldNews()   // refused: it won't try again
}`
export const SOCKET = `
// With a WebSocket, reconnecting and catching up are your job.
let last = 0, fails = 0
let sendToCourier = (text: string) => {}

function connect() {
  const ws = new WebSocket(\`wss://live.inkwell.example/parcels/412?after=\${last}\`)
  ws.onmessage = e => {
    const m = JSON.parse(e.data)
    fails = 0
    last = m.id
    showOnMap(m)
  }
  ws.onclose = () => {
    const most = Math.min(120_000, 30_000 * 2 ** fails++)
    setTimeout(connect, Math.random() * most)      // chance keeps the crowd apart
  }
  sendToCourier = text => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ text })) }
}
connect()`
export const LONG = `
// Long polling: works anywhere HTTP works.
async function listen(after = 0, fails = 0) {
  try {
    // The server answers when there's news, or with 204 after 30 seconds of none.
    const r = await fetch(\`/parcels/412/news?after=\${after}&wait=30\`, { signal: AbortSignal.timeout(40_000) })
    if (!r.ok) throw new Error(String(r.status))
    if (r.status !== 204) { const m = await r.json(); showOnMap(m); after = m.id }
    fails = 0
  } catch {
    await new Promise(ok => setTimeout(ok, Math.random() * Math.min(120_000, 5_000 * 2 ** fails++)))
  }
  listen(after, fails)        // ask again at once
}
listen()`
