import { clamp, num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene } from '../../scene/types.ts'

// A page takes a worker 50 ms to make and is 320 KB (80 KB compressed). Readers at home download 1,000 KB/s, phones on a
// train 40 KB/s. A worker is held until the part of its page that hasn't reached the reader fits in the proxy's buffer.
// The proxy has 128 MB for buffers and 2 cores: 0.3 ms a page, 3 ms more to compress. With no buffer space left, a page is
// passed straight through at the reader's speed. Readers give up after 6 s without a first byte. A tunnel lasts 15 s, and
// 1 phone in 10 never comes back from it. Left out: the operating system's own small send buffer, and uploads.
const DT = 0.1, MAKE = 0.05, HOME = 1000, TRAIN = 40, MEM = 128_000, CORES = 2, PATIENCE = 6, TUNNEL = 15, PHONES = 200, WAKE = 1e9
type C = { rate: number; slow: number; workers: number; buffer: number; gzip: boolean; cut: number }
/** Downloads that started together: how many, KB still to go, KB the proxy may hold, when a stalled one moves again. */
interface G { n: number; left: number; room: number; slow: boolean; wake: number; still: number }
interface Q { at: number; n: number; slow: boolean }
interface H { made: number; making: number; held: number; gave: number; cut: number; cpu: number; wait: number }
interface S { q: Q[]; g: G[]; hist: H[]; now: number; last: string; since: number; gave: number; cutLive: number }
const zero: H = { made: 0, making: 0, held: 0, gave: 0, cut: 0, cpu: 0, wait: 0 }
const total = (s: S, k: keyof H) => sum(s.hist.map(h => h[k])), mean = (s: S, k: keyof H) => (s.hist.length ? total(s, k) / s.hist.length : 0)
const held = (s: S) => sum(s.g.map(g => (g.left > g.room ? g.n : 0)))
const memory = (s: S) => sum(s.g.map(g => g.n * Math.min(g.left, g.room)))
const waiting = (s: S) => sum(s.q.map(q => q.n)), wait = (s: S) => Math.max(s.q.length ? s.now - s.q[0].at : 0, ...s.hist.map(h => h.wait))
const phones = (s: S) => sum(s.g.map(g => (g.slow ? g.n : 0))), dead = (s: S) => sum(s.g.map(g => (g.wake === WAKE ? g.n : 0)))
const pageKB = (c: C) => (c.gzip ? 80 : 320)

function step(s: S, c: C, rnd: () => number, t: number) {
  const h: H = { ...zero }, size = pageKB(c), work = 0.0003 + (c.gzip ? 0.003 : 0)
  for (const g of s.g) {
    if (t >= g.wake || !g.wake) { g.wake = 0; g.still = 0; g.left -= (g.slow ? TRAIN : HOME) * DT; continue }
    if ((g.still += DT) <= c.cut) continue
    h.cut += g.n; if (g.wake !== WAKE) s.cutLive += g.n
    g.left = 0
  }
  s.g = s.g.filter(g => g.left > 0.01)
  for (const slow of [false, true]) { const n = poisson(c.rate * DT * (slow ? c.slow : 100 - c.slow) / 100, rnd); if (n) s.q.push({ at: t, n, slow }) }
  h.gave = sum(s.q.filter(q => t - q.at > PATIENCE).map(q => q.n)); s.gave += h.gave; s.q = s.q.filter(q => t - q.at <= PATIENCE)
  h.held = held(s)
  let free = Math.max(0, c.workers - h.held), cpu = CORES * DT, room = MEM - memory(s)
  while (s.q.length) {
    const q = s.q[0], keep = room >= Math.min(c.buffer, size) ? Math.min(c.buffer, size) : 0, stays = size > keep, cost = stays ? 1 : MAKE / DT
    const n = Math.min(q.n, Math.floor(free / cost + 1e-6), Math.floor(cpu / work + 1e-6), keep ? Math.floor(room / keep) : Infinity)
    if (n <= 0) break
    s.g.push({ n, left: size, room: keep, slow: q.slow, wake: 0, still: 0 })
    free -= n * cost; cpu -= n * work; room -= n * keep; h.made += n; h.making += n * MAKE / DT; h.wait = Math.max(h.wait, t - q.at); if (!(q.n -= n)) s.q.shift()
  }
  h.cpu = 1 - cpu / (CORES * DT)
  s.hist = [...s.hist.slice(-9), h]
}

function view(s: S, c: C): Scene {
  const stuck = Math.min(c.workers, held(s)), making = Math.min(c.workers - stuck, Math.ceil(mean(s, 'making'))), w = waiting(s), full = stuck >= c.workers * 0.95, mem = memory(s), still = sum(s.g.map(g => (g.wake ? g.n : 0)))
  const y = 276 + Math.ceil(c.workers / 20) * 15
  const cells: SCell[] = Array.from({ length: c.workers }, (_, i) => (i < stuck ? { tone: 'warn', solid: true } : i < stuck + making ? { tone: 'ok', solid: true } : { tone: 'plain' }))
  return {
    nodes: [
      { id: 'h', kind: 'laptop', x: 80, y: 90, name: 'Readers at home', sub: `${num(c.rate * (100 - c.slow) / 100)}/s` },
      { id: 'p', kind: 'phone', x: 80, y: 330, name: 'Phones on trains', sub: still ? `${num(still)} stalled` : `${num(phones(s))} downloading`, tone: still ? 'warn' : 'plain', act: phones(s) ? 'tunnel' : undefined },
      { id: 'x', kind: 'lb', x: 320, y: 210, name: 'Proxy', sub: c.buffer ? `${num(mem / 1000)} of 128 MB` : 'passes through', fill: mem / MEM, tone: c.buffer ? 'info' : 'dim' },
      { id: 's', kind: 'server', x: 560, y: 100, name: 'Shop', sub: w ? `${num(w)} waiting` : 'no queue', fill: mean(s, 'making') / c.workers, stack: Math.min(9, Math.ceil(w / 40)), tone: w > 60 ? 'bad' : w ? 'warn' : 'plain' },
    ],
    links: [{ from: 'h', to: 'x', flow: 1.5 }, { from: 'p', to: 'x', flow: c.slow && !still ? 0.3 : 0, dash: still > 0, label: '40 KB/s' }, { from: 'x', to: 's', flow: clamp(mean(s, 'made') / 10, 0, 3), tone: full ? 'bad' : undefined, label: `${num(total(s, 'made'))} pages/s` }],
    grids: [{ id: 'w', x: 400, y: 250, cols: 20, size: 15, title: `${c.workers} workers in the shop`, cells }],
    texts: [{ id: 'k1', x: 400, y, t: `Amber: ${stuck} held until a download ends`, tone: stuck ? 'warn' : 'dim' }, { id: 'k2', x: 400, y: y + 20, t: `Green: ${making} making a page`, tone: making ? 'ok' : 'dim' }, { id: 'k3', x: 400, y: y + 40, t: `Empty: ${c.workers - stuck - making} free` }],
  }
}
const event = (s: S, id: string) => { s.last = id; s.since = 0; s.gave = 0; s.cutLive = 0 }
const calm = (s: S) => !total(s, 'gave') && wait(s) < 1
const lab: Lab<S, C> = {
  dt: DT, ms: 90,
  cfg: { rate: 60, slow: 2, workers: 40, buffer: 0, gzip: false, cut: 60 },
  controls: [
    { id: 'rate', label: 'Pages asked for', kind: 'number', min: 20, max: 400, step: 20, unit: '/s' },
    { id: 'slow', label: 'Readers on trains', kind: 'number', min: 0, max: 50, step: 1, unit: '%' },
    { id: 'workers', label: 'Shop workers', kind: 'number', min: 4, max: 120, step: 4, note: 'Each takes 60 MB of the shop’s memory' },
    { id: 'buffer', label: 'Proxy keeps, per page', kind: 'number', min: 0, max: 320, step: 20, unit: 'KB', note: 'At 0 it passes bytes on at the reader’s speed' },
    { id: 'gzip', label: 'Compress pages at the proxy', kind: 'toggle', note: '320 KB becomes 80 KB, for ten times the processor work' },
    { id: 'cut', label: 'Hang up on a stalled reader after', kind: 'number', min: 5, max: 120, step: 5, unit: 's' },
  ],
  init: () => ({ q: [], g: [], hist: [], now: 0, last: '', since: 0, gave: 0, cutLive: 0 }),
  step: (s, c, rnd, t) => { step(s, c, rnd, t); s.now = t; s.since += DT }, view,
  actions: [
    { id: 'train', label: `A train of ${PHONES} phones arrives`, tone: 'bad', run: s => { event(s, 'train'); s.q.push({ at: s.now, n: PHONES, slow: true }) } },
    { id: 'tunnel', label: 'The trains enter a tunnel', tone: 'bad', when: s => phones(s) > 0, run: s => {
      event(s, 'tunnel')
      s.g = s.g.flatMap(g => { if (!g.slow || g.wake) return [g]; const gone = Math.round(g.n / 10); return [{ ...g, n: g.n - gone, wake: s.now + TUNNEL }, { ...g, n: gone, wake: WAKE }].filter(x => x.n) })
    } },
  ],
  say: (s, c) => {
    const stuck = held(s), still = s.g.some(g => g.wake)
    if (stuck >= c.workers * 0.95 && s.hist.length) return `Every worker is holding a page that a reader hasn’t finished downloading. ${num(waiting(s))} readers are waiting for a first byte.`
    if (still) return `Phones have stopped reading. ${stuck ? `${num(stuck)} workers are stuck with them.` : 'The proxy is holding their pages, and the shop hasn’t noticed.'}`
    if (memory(s) > MEM * 0.95) return 'The proxy’s memory is full, so new pages go straight through and hold a worker.'
    if (mean(s, 'cpu') > 0.95) return 'The proxy’s processor is full. Compressing takes ten times the work of passing a page on.'
    return stuck ? `${stuck === 1 ? '1 worker has' : num(stuck) + ' workers have'} finished a page and can’t let go until the reader has it. Doing real work: ${num(Math.ceil(mean(s, 'making')))}.` : 'Workers hand a whole page to the proxy and start the next one.'
  },
  readouts: (s, c) => [
    { name: 'Workers held by readers', value: `${num(Math.min(c.workers, held(s)))} of ${c.workers}`, tone: held(s) > c.workers * 0.9 ? 'bad' : 'plain' }, { name: 'Longest wait to start', value: `${num(wait(s), 1)} s`, tone: wait(s) > 1 ? 'bad' : 'plain' },
    { name: 'Gave up waiting', value: `${num(total(s, 'gave'))}/s`, tone: total(s, 'gave') ? 'bad' : 'plain' }, { name: 'Proxy processor', value: `${Math.round(mean(s, 'cpu') * 100)}%`, tone: mean(s, 'cpu') > 0.95 ? 'bad' : 'plain' }, { name: 'Hung up on', value: `${num(s.cutLive)}`, tone: s.cutLive ? 'bad' : 'plain' },
  ],
  charts: [
    { title: 'Workers', floor: 40, series: [{ name: 'Held by readers', get: (s, c) => Math.min(c.workers, held(s)) }, { name: 'Making pages', get: s => Math.round(mean(s, 'making') * 10) / 10 }] },
    { title: 'Proxy memory', unit: ' MB', floor: 32, limit: { value: 128, label: 'all it has' }, series: [{ name: 'In use', get: s => Math.round(memory(s) / 1000) }] },
  ],
  missions: {
    explore: {
      title: 'Find out who the workers are waiting for', say: 'Forty pages a second is easy work: each takes 50 ms to make, so two workers could do it. **Look at the amber squares**, add more readers on trains, then let the proxy hold their pages.',
      setup: { cfg: { rate: 40, slow: 2 }, script: [['wait', 15]] },
      tasks: [{ text: 'Get every worker held, by readers on trains', done: h => h.c.slow >= 5 && h.ever((s, c) => held(s) >= c.workers) }, { text: 'Let the proxy keep a whole page of 320 KB', done: h => h.c.buffer >= pageKB(h.c) }, { text: 'Serve the same trains with fewer than 5 workers held', done: h => h.c.slow >= 5 && h.c.buffer > 0 && h.held(20, s => held(s) < 5) }],
      hints: ['Put readers on trains at 10% or more and let it run for a few seconds.', 'A page is 320 KB. A smaller buffer lets the worker go only when the rest fits.', 'Set the buffer to 320 KB. Workers already stuck have to finish first.'],
      learned: 'A worker is busy for as long as its reader is slow. Hand the page to something that can wait cheaply, and the worker is free after 50 ms.',
      solve: [['set', { slow: 12 }], ['wait', 90], ['set', { buffer: 320 }], ['wait', 110]],
    },
    simulate: {
      title: 'Run the shop on fewer workers', say: 'It’s the morning commute: **200 pages a second, a quarter of them to trains**. Theo wants to stop paying for workers that wait. Use the proxy, then see how few the shop needs.',
      setup: { cfg: { rate: 200, slow: 25, buffer: 160 } },
      tasks: [{ text: 'See readers give up waiting', done: h => h.ever(s => total(s, 'gave') > 0) }, { text: 'Go 5 seconds with nobody giving up or waiting a second', done: h => h.t > 8 && h.held(50, calm) }, { text: 'Do that with 16 workers or fewer', done: h => h.t > 8 && h.held(50, (s, c) => calm(s) && c.workers <= 16) }],
      hints: ['Half a page in the buffer still leaves four seconds of waiting for each phone.', 'Work it out: 200 pages a second at 50 ms each is how many workers?', 'A buffer of 320 KB and 16 workers will do it. Compressing helps the proxy’s memory.'],
      learned: 'Workers needed = pages a second × seconds each one is held. Cutting the time held from seconds to 50 ms is worth more than any number of extra servers.',
      solve: [['wait', 80], ['set', { buffer: 320 }], ['wait', 100], ['set', { workers: 16 }], ['wait', 80]],
    },
    break: {
      title: 'Stop the shop with two hundred phones', say: 'The proxy is passing bytes straight through. The shop is quiet and mostly idle. **Send in one train**, watch who suffers, then try the obvious cure: more workers.',
      setup: { cfg: { rate: 60, slow: 2 }, script: [['wait', 30]] },
      tasks: [{ text: 'Get every worker held while fewer than 4 are making pages', done: h => h.used('train') > 0 && h.ever((s, c) => held(s) >= c.workers * 0.95 && mean(s, 'making') < 4) }, { text: 'Make readers give up before their page starts', done: h => h.ever(s => total(s, 'gave') > 0) }, { text: 'Double the workers to 80, and fill them all with a train again', done: h => h.c.workers >= 80 && h.ever((s, c) => c.workers >= 80 && held(s) >= c.workers * 0.95) }],
      hints: ['Use the red button, then press play.', 'Readers give up after 6 seconds without a first byte. Give it time.', 'Set 80 workers, wait for the queue to clear, then send another train.'],
      learned: 'The shop was down with its processors idle. More workers raise the number of slow readers it takes, and slow readers are free to send. This is also how a **slow-read attack** works.',
      solve: [['do', 'train'], ['wait', 90], ['set', { workers: 80 }], ['wait', 60], ['do', 'train'], ['wait', 30]],
    },
    fix: {
      title: 'Survive the train and the tunnel', say: 'A fifth of readers are on trains now. Theo has given the proxy **100 KB a page** and tells it to hang up on anyone who stalls for 5 seconds. Neither is quite right.',
      setup: { cfg: { rate: 100, slow: 20, buffer: 100, cut: 5 }, script: [['wait', 40]] },
      tasks: [{ text: 'Take in a full train with nobody giving up', done: h => h.used('train') > 0 && h.s.last === 'train' && h.s.since > 7 && !h.s.gave && calm(h.s) }, { text: 'Send the trains into a tunnel with 10 workers still free', done: h => h.used('tunnel') > 0 && h.s.last === 'tunnel' && h.s.since > 3 && h.s.g.some(g => g.wake) && h.c.workers - held(h.s) >= 10 }, { text: 'Come out of the tunnel without hanging up on anyone who was coming back', done: h => h.s.last === 'tunnel' && h.s.since > TUNNEL + 1 && !h.s.cutLive && !h.s.gave && calm(h.s) }],
      hints: ['A worker is free once the rest of its page fits in the buffer.', 'The tunnel lasts 15 seconds. The proxy hangs up after 5.', 'Buffer 320 KB, hang up after 30 s. Let the queue clear, send the train, wait, then use the tunnel.'],
      learned: 'The proxy holds a whole page for every slow reader, so the shop never meets them. The time limit is a separate choice: long enough for a tunnel, short enough to clear the phones that never return.',
      solve: [['set', { buffer: 320 }], ['set', { cut: 30 }], ['wait', 50], ['do', 'train'], ['wait', 80], ['do', 'tunnel'], ['wait', 170]],
    },
  },
  prove: {
    title: 'Set up the front door for the Friday commute', say: 'Friday brings **300 pages a second, 40% to trains**. The tests send in a train, then a tunnel. The shop has memory for **40 workers** and the proxy has 128 MB.',
    start: { rate: 300, slow: 40, buffer: 100, cut: 5, workers: 40 }, hints: ['Start with how much a proxy has to hold: 120 phones a second, 8 seconds each.', 'A smaller page helps twice. It takes less room and leaves sooner.', 'The hang-up time has a floor (the tunnel) and a ceiling (phones that never come back).'],
    checks: c0 => {
      const c = { ...c0, rate: 300, slow: 40 }, runs = [1, 2].map(k => run(lab, c, 200 + 220 + 600, [[200, 'train'], [420, 'tunnel']], k))
      const worst = (f: (r: (typeof runs)[0]) => number) => Math.max(...runs.map(f))
      const calmG = worst(r => sum(r.slice(100, 201).map(f => f.s.hist.at(-1)?.gave ?? 0))), train = worst(r => r[421].s.gave), stuck = worst(r => Math.max(...r.slice(425, 560).map(f => held(f.s)))), cutLive = worst(r => r.at(-1)!.s.cutLive), left = worst(r => dead(r.at(-1)!.s)), mem = worst(r => Math.max(...r.map(f => memory(f.s))))
      return [
        { name: 'An ordinary ten seconds', pass: !calmG, got: calmG ? `${num(calmG)} readers gave up` : `Nobody gave up, and the proxy used ${num(mem / 1000)} MB at most`, want: 'nobody gives up' },
        { name: 'A train arrives', pass: !train, got: train ? `${num(train)} readers gave up` : 'Everybody’s page started', want: 'nobody gives up' },
        { name: 'The tunnel', pass: stuck <= 10, got: `${num(stuck)} workers were held at worst`, want: '10 at most' },
        { name: 'Out of the tunnel', pass: !cutLive, got: cutLive ? `${num(cutLive)} returning readers had been cut off` : 'Every returning reader got the rest of their page', want: 'nobody who came back was cut off' },
        { name: 'Phones that never return', pass: !left, got: left ? `${num(left)} dead downloads still held a minute later` : 'All cleared within a minute', want: 'none left after 60 seconds' },
        { name: 'The shop’s memory', pass: c.workers <= 40, got: `${c.workers} workers, ${num(c.workers * 0.06, 1)} GB`, want: '40 workers at most' },
      ]
    },
    answer: { buffer: 80, gzip: true, cut: 30, workers: 32 }, wrong: [{ buffer: 320, gzip: false, cut: 30 }, { buffer: 0, gzip: true, cut: 30, workers: 120 }, { buffer: 80, gzip: true, cut: 10 }, { buffer: 80, gzip: true, cut: 120 }, { buffer: 80, gzip: true, cut: 30, workers: 12 }],
    questions: [
      { kind: 'number', ask: 'A server makes a page in 40 ms. Without a buffer, each reader takes 2 seconds to download it. At 50 pages a second, how many workers are held on average?', unit: 'workers', answer: 102, within: 2, right: 'Right. 50 × (0.04 + 2) is 102. With a buffer it would be 50 × 0.04, which is 2.', wrong: 'Multiply pages a second by the seconds each worker is held: making the page, then waiting for the download.' },
      { kind: 'choice', ask: 'The office wants all its laptops to reach the internet through one machine, which blocks a few sites and keeps a log. What is that?', options: [{ text: 'A reverse proxy', why: 'That stands in front of servers and speaks for them. Here the laptops are the ones being spoken for.' }, { text: 'A load balancer', why: 'It shares work between servers. There’s nothing to share here.' }, { text: 'A forward proxy', right: true, why: 'Yes. It acts for the clients, and the websites see only the proxy.' }] },
      { kind: 'choice', ask: 'After the proxy goes in, the shop’s logs show every visitor with the same address. What went wrong?', options: [{ text: 'The proxy opens its own connection, so the shop sees the proxy', right: true, why: 'Yes. The proxy must pass the reader’s address in a header, and the shop must trust that header only when it comes from the proxy.' }, { text: 'The readers share one address', why: 'Some do, behind the same router. Not all of them, and not from one day to the next.' }, { text: 'The buffer is mixing up requests', why: 'Buffers hold replies on their way out. They don’t change who asked.' }] },
      { kind: 'choice', ask: 'The shop adds a page that streams live order updates as they happen. It works directly, and behind the proxy it shows nothing for a minute. What would you change?', options: [{ text: 'Give the proxy more memory', why: 'It would hold back even more of the stream before sending it.' }, { text: 'Turn off buffering for that one address', right: true, why: 'Yes. Buffering suits finished pages. A stream has to pass straight through, on a server built to hold many open connections.' }, { text: 'Turn off buffering everywhere', why: 'That fixes the stream and brings back the trains.' }] },
    ],
    model: 'Readers connect to the proxy, never to the shop. The proxy ends their encrypted connection, compresses the page and holds all 80 KB of it until the reader has it. The shop’s workers are free after 50 ms, so 32 are plenty.\n\nWe hang up on a reader who stalls for 30 seconds. That’s longer than the tunnel, and it clears phones that have gone for good.\n\n**What it costs:** half the proxy’s processor goes on compression, and every page now depends on the proxy. We run two. The live-updates page is not buffered.',
    checklist: ['Says who waits for slow readers now', 'Works out the proxy’s memory', 'Explains the time limit from both sides', 'Says what happens if the proxy dies'],
    compare: { head: ['What stands there', 'Speaks for', 'Good for', 'Watch out for'], rows: [['Forward proxy', 'The clients', 'One way out, rules and logs for an office', 'It sees where everyone goes'], ['Reverse proxy', 'The servers', 'Slow readers, encryption, compression, caching', 'One more thing that can stop the shop'], ['Load balancer', 'A group of servers', 'Sharing work and skipping dead servers', 'At packet level it can’t hold a page for a slow reader']] },
  },
}
export default lab
