import { clamp, num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// One server runs the shop, its database and its files. Four things can fill up, each in its own way.
// Processor: work queues for core time. Browse 10 ms, buy 15 ms, sample 2 ms, live page 2 ms.
// Database connections: a page holds one for 10 ms. A purchase holds one while the card company answers (1.5 s), unless we let go first.
// Disk: reads 200 MB/s. A sample is 4 MB. A separate file store takes all of that away.
// Memory: 1 GB for the system, 10 MB per connection, 0.5 MB per waiting reader, 2 MB per purchase, 8 MB per live page (open 10 s).
// Out of memory, the shop is killed, drops everyone and takes 3 s to start. Readers give up after 3 s in queues.
// Prices are made up but keep their order: £20 a month, £10 a core, £4 a GB, £20 for the file store.
const DT = 0.1, SEC = 10, PATIENCE = 3, DISK = 200, BOOT = 3
const CPU = [0.01, 0.015, 0.002, 0.002], MB = 4, OPEN = 10
const MIX: Record<string, number[]> = { browse: [0.97, 0.01, 0.02, 0], buy: [0.6, 0.4, 0, 0], sample: [0.5, 0, 0.5, 0], live: [0.3, 0, 0, 0.7] }
type C = { rate: number; mix: string; cores: number; mem: number; conns: number; release: boolean; files: boolean }
interface Q { k: number; at: number; n: number }
interface Open { k: number; at: number; n: number; end: number; conn: boolean }
interface H { cpu: number; conn: number; disk: number; mem: number; ok: number; lost: number; wait: number; lat: [number, number][] }
interface S { cpu: Q[]; db: Q[]; disk: Q[]; open: Open[]; hist: H[]; down: number; surge: number; now: number; slow: boolean; crashes: number }
const last = (s: S) => s.hist.slice(-SEC)
const count = (q: { n: number }[]) => sum(q.map(x => x.n))
const avg = (s: S, k: 'cpu' | 'conn' | 'disk' | 'mem') => { const h = last(s); return h.length ? sum(h.map(x => x[k])) / h.length : 0 }
const lost = (s: S) => sum(last(s).map(h => h.lost)), served = (s: S) => sum(last(s).map(h => h.ok))
const failed = (s: S) => { const a = lost(s) + served(s); return a ? lost(s) / a : 0 }
const slowest = (s: S) => { const l = last(s).flatMap(h => h.lat).sort((a, b) => a[0] - b[0]), n = sum(l.map(x => x[1])); let a = 0; for (const [v, k] of l) if ((a += k) >= n * 0.95) return v; return 0 }
const cost = (c: C) => 20 + c.cores * 10 + c.mem * 4 + (c.files ? 20 : 0)
const load = (s: S, c: C) => c.rate * (s.surge < 0 ? 1 : 2 ** Math.min(3, (s.now - s.surge) / 5))
const waiting = (s: S) => count(s.cpu) + count(s.db) + count(s.disk)
const held = (s: S) => count(s.open.filter(o => o.conn))
const used = (s: S, c: C) => (1000 + c.conns * 10 + waiting(s) * 0.5 + sum(s.open.map(o => o.n * (o.k === 3 ? 8 : 2)))) / (c.mem * 1000)
const PARTS = [['cpu', 'the processor'], ['conn', 'the connections'], ['disk', 'the disk'], ['mem', 'memory']] as const
const cap = (t: string) => t[0].toUpperCase() + t.slice(1)
const fullest = (s: S) => { const mine = PARTS.map(([k, name]) => ({ k, name, v: avg(s, k) })).sort((a, b) => b.v - a.v); return mine[0] }

/** Take work from the front of a queue until the budget is spent. */
function drain(q: Q[], budget: number, price: (x: Q) => number, done: (x: Q, n: number) => void) {
  let left = budget
  while (q.length) { const p = price(q[0]), n = p ? Math.min(q[0].n, Math.floor(left / p + 1e-9)) : q[0].n; if (n <= 0) break; done(q[0], n); left -= n * p; q[0].n -= n; if (q[0].n > 0) break; q.shift() }
  return budget - left
}
function step(s: S, c: C, rnd: () => number, t: number) {
  s.now = t
  const h: H = { cpu: 0, conn: 0, disk: 0, mem: 0, ok: 0, lost: 0, wait: 0, lat: [] }, end = () => { h.wait = waiting(s); s.hist = [...s.hist.slice(-(SEC - 1)), h] }
  const ok = (at: number, n: number) => { h.ok += n; h.lat.push([Math.round((t - at + 0.02) * 1000), n]) }
  const come = MIX[c.mix].map(p => poisson(load(s, c) * p * DT, rnd))
  if (s.down > 0) { s.down = Math.max(0, +(s.down - DT).toFixed(3)); h.lost += sum(come); return end() }
  come.forEach((n, k) => n && s.cpu.push({ k, at: t, n }))
  for (const key of ['cpu', 'db', 'disk'] as const) { h.lost += count(s[key].filter(q => t - q.at >= PATIENCE)); s[key] = s[key].filter(q => t - q.at < PATIENCE) }
  for (const o of s.open) if (o.end <= t + 1e-6 && o.k === 1) ok(o.at, o.n)
  s.open = s.open.filter(o => o.end > t + 1e-6)
  const add = (q: Q[], x: Q, n: number) => { const p = q.find(y => y.k === x.k && y.at === x.at); if (p) p.n += n; else q.push({ ...x, n }) }
  h.cpu = drain(s.cpu, c.cores * DT, q => CPU[q.k], (q, n) => { if (q.k < 2) add(s.db, q, n); else if (q.k === 2) { if (c.files) ok(q.at, n); else add(s.disk, q, n) } else { ok(q.at, n); s.open.push({ ...q, n, end: t + OPEN, conn: false }) } }) / (c.cores * DT)
  const wait = s.slow ? 6 : 1.5, busy = held(s), free = Math.max(0, c.conns - busy) * DT
  const quick = drain(s.db, free, q => q.k === 0 ? 0.01 : c.release ? 0.02 : DT, (q, n) => { if (q.k === 0) ok(q.at, n); else s.open.push({ ...q, n, end: t + wait, conn: !c.release }) })
  h.conn = Math.min(1, (busy + quick / DT) / c.conns)
  h.disk = drain(s.disk, DISK * DT, () => MB, (q, n) => ok(q.at, n)) / (DISK * DT)
  h.mem = Math.min(1, used(s, c))
  if (used(s, c) > 1) { h.lost += waiting(s) + count(s.open); s.cpu = []; s.db = []; s.disk = []; s.open = []; s.down = BOOT; s.crashes++ }
  end()
}
const tone = (v: number): Tone => v > 0.95 ? 'bad' : v > 0.8 ? 'warn' : 'plain'
const pile = (n: number) => n ? Math.min(9, Math.ceil(n / 40)) : 0
function view(s: S, c: C): Scene {
  const f = { cpu: avg(s, 'cpu'), conn: avg(s, 'conn'), disk: avg(s, 'disk'), mem: avg(s, 'mem') }, off = s.down > 0
  const pc = (v: number) => `${Math.round(v * 100)}% full`, line = (q: Q[], v: number) => count(q) ? `${num(count(q))} waiting` : pc(v)
  const m = MIX[c.mix], away = count(s.open.filter(o => o.k === 1)), live = count(s.open.filter(o => o.k === 3)), flow = (k: number) => m[k] ? clamp(load(s, c) * m[k] / 60, 0.3, 3) : 0
  return {
    zones: [{ id: 'z', x: 150, y: 14, w: 400, h: 432, name: `The server under Theo’s desk: ${c.cores} cores, ${c.mem} GB`, tone: off ? 'bad' : 'dim' }],
    nodes: [
      { id: 'u', kind: 'users', x: 66, y: 140, name: 'Readers', sub: `${num(load(s, c))}/s` },
      { id: 'cpu', kind: 'server', x: 250, y: 140, name: 'Processor', sub: off ? 'restarting' : line(s.cpu, f.cpu), fill: f.cpu, stack: pile(count(s.cpu)), tone: tone(f.cpu), off },
      { id: 'conn', kind: 'key', x: 440, y: 140, name: 'Connections', sub: line(s.db, f.conn), fill: f.conn, tone: tone(f.conn), off },
      { id: 'disk', kind: 'disk', x: 402, y: 352, name: 'Disk', sub: c.files ? 'files moved out' : line(s.disk, f.disk), fill: c.files ? 0 : f.disk, tone: c.files ? 'dim' : tone(f.disk), off },
      { id: 'mem', kind: 'cache', x: 250, y: 352, name: 'Memory', sub: live ? `${num(live)} pages open` : pc(f.mem), fill: f.mem, tone: tone(f.mem), off },
      { id: 'card', kind: 'cloud', x: 640, y: 140, name: 'Card company', sub: s.slow ? `slow, ${num(away)} waiting` : away ? `checking ${num(away)}` : '', tone: s.slow ? 'warn' : m[1] ? 'plain' : 'dim' },
      ...(c.files ? [{ id: 'fs', kind: 'cloud' as const, x: 640, y: 352, name: 'File store', sub: 'covers, samples', tone: 'ok' as Tone }] : []),
    ],
    links: [
      { from: 'u', to: 'cpu', flow: clamp(load(s, c) / 80, 0.3, 3), cut: off }, { from: 'cpu', to: 'conn', flow: off ? 0 : flow(0) || flow(1), tone: count(s.db) > 40 ? 'bad' : undefined }, { from: 'cpu', to: 'mem', flow: off ? 0 : flow(3) },
      { from: 'cpu', to: 'disk', flow: off || c.files ? 0 : flow(2), dash: c.files, tone: count(s.disk) > 40 ? 'bad' : undefined }, { from: 'conn', to: 'card', flow: off ? 0 : flow(1), tone: s.slow ? 'warn' : undefined, dash: c.release },
      ...(c.files ? [{ from: 'cpu', to: 'fs', flow: flow(2), tone: 'ok' as Tone }] : []),
    ],
  }
}
const calm = (s: S) => s.hist.length >= SEC && failed(s) < 0.01 && !s.down
const lab: Lab<S, C> = {
  dt: DT, ms: 100,
  cfg: { rate: 100, mix: 'browse', cores: 4, mem: 8, conns: 50, release: false, files: false },
  controls: [
    { id: 'rate', label: 'Readers', kind: 'number', min: 20, max: 800, step: 20, unit: '/s' },
    { id: 'mix', label: 'What most of them do', kind: 'choice', options: [{ value: 'browse', label: 'Look at books' }, { value: 'buy', label: 'Buy in a sale' }, { value: 'sample', label: 'Play audio samples' }, { value: 'live', label: 'Watch a live reading' }] },
    { id: 'cores', label: 'Processor', kind: 'number', min: 1, max: 16, unit: 'cores' },
    { id: 'mem', label: 'Memory', kind: 'number', min: 2, max: 32, step: 2, unit: 'GB' },
    { id: 'conns', label: 'Database connections', kind: 'number', min: 10, max: 400, step: 10, note: 'Each one also uses 10 MB of memory' },
    { id: 'release', label: 'Let go of the connection while a card is checked', kind: 'toggle', note: 'A change to the code. Costs an afternoon.' },
    { id: 'files', label: 'Move files to a file store', kind: 'toggle', note: 'A second part to run, £20 a month' },
  ],
  init: () => ({ cpu: [], db: [], disk: [], open: [], hist: [], down: 0, surge: -1, now: 0, slow: false, crashes: 0 }),
  step, view,
  actions: [
    { id: 'news', label: 'Send the newsletter', tone: 'bad', when: s => s.surge < 0, run: s => { s.surge = s.now } },
    { id: 'slow', label: 'Slow the card company down', tone: 'bad', when: s => !s.slow, run: s => { s.slow = true } },
  ],
  say: (s, c) => {
    if (s.down > 0) return 'Out of memory. The system killed the shop, and everyone inside lost their page.'
    const f = fullest(s), wait = waiting(s), h = last(s)
    if (wait > 60 && h.length === SEC && h[0].wait - wait > h[0].wait * 0.15) return `${num(wait)} readers are still waiting, but the line is getting shorter.`
    if (f.v > 0.95 && wait > 10) return f.k === 'conn' && avg(s, 'cpu') < 0.7 ? `Every database connection is taken. The processor is only ${Math.round(avg(s, 'cpu') * 100)}% busy, and ${num(wait)} readers are stuck.` : `${cap(f.name)} ${f.k === 'conn' ? 'are all in use' : 'is full'}, and ${num(wait)} readers are waiting.`
    if (f.k === 'mem' && f.v > 0.85) return 'Memory is nearly gone. Nothing is slow yet, and that’s what makes it dangerous.'
    return f.v > 0.8 ? `${cap(f.name)} will fill up first, now at ${Math.round(f.v * 100)}%.` : s.surge >= 0 && load(s, c) < c.rate * 8 ? 'The newsletter is landing. Visits double every five seconds.' : `All is calm. The fullest part is ${f.name}, at ${Math.round(f.v * 100)}%.`
  },
  readouts: (s, c) => [
    { name: 'Turned away', value: `${Math.round(failed(s) * 100)}%`, tone: failed(s) >= 0.01 ? 'bad' : 'ok' }, { name: 'Slowest 1 in 20', value: `${num(slowest(s) / 1000, 1)} s`, tone: slowest(s) > 3000 ? 'bad' : 'plain' },
    { name: 'Fullest part', value: cap(fullest(s).name.replace('the ', '')), tone: fullest(s).v > 0.95 ? 'bad' : 'plain' }, { name: 'Cost', value: `£${num(cost(c))} a month` },
  ],
  charts: [
    { title: 'Processor and connections', unit: '%', floor: 100, series: [{ name: 'Processor', get: s => Math.round(100 * (s.hist.at(-1)?.cpu ?? 0)) }, { name: 'Connections', get: s => Math.round(100 * (s.hist.at(-1)?.conn ?? 0)) }] },
    { title: 'Disk and memory', unit: '%', floor: 100, series: [{ name: 'Disk', get: s => Math.round(100 * (s.hist.at(-1)?.disk ?? 0)) }, { name: 'Memory', get: s => Math.round(100 * (s.hist.at(-1)?.mem ?? 0)) }] },
  ],
  missions: {
    explore: {
      title: 'Fill the same server three ways', say: 'Everything Inkwell does runs on this one machine. It has four parts that can fill up. Press play, then **change what readers do** and how many there are. See which part goes first.',
      setup: { cfg: { rate: 100 }, script: [['wait', 15]] },
      tasks: [{ text: 'Fill the processor by having people look at books', done: h => h.c.mix === 'browse' && avg(h.s, 'cpu') > 0.95 }, { text: 'Fill the disk while the processor is under half busy', done: h => avg(h.s, 'disk') > 0.95 && avg(h.s, 'cpu') < 0.5 }, { text: 'Fill the connections while the processor is under half busy', done: h => avg(h.s, 'conn') > 0.95 && avg(h.s, 'cpu') < 0.5 }],
      hints: ['The slider for Readers and the list below it are all you need.', 'A page takes 10 ms of processor time, so one core manages 100 a second. You have four.', 'For the disk, choose audio samples at about 120 a second. For connections, choose buying in a sale at about 120.'],
      learned: 'A server isn’t “full”. **One part of it is**, and which part depends on what people are doing. That part is called the bottleneck.',
      solve: [['set', { rate: 500 }], ['wait', 25], ['set', { rate: 120 }], ['set', { mix: 'sample' }], ['wait', 60], ['set', { mix: 'buy' }], ['wait', 60]],
    },
    simulate: {
      title: 'Do the sum, then buy the server', say: 'Mara expects **600 readers a second**, nearly all looking at books. Each page takes 10 ms of processor time. Work out how many cores that is before you touch anything, then find the cheapest server that copes.',
      setup: { cfg: { rate: 600, cores: 2, mem: 16 } },
      tasks: [{ text: 'See what happens with too few cores', done: h => h.ever(s => avg(s, 'cpu') > 0.95 && failed(s) > 0.1) }, { text: 'Turn nobody away for 5 seconds, with the processor under 90% busy', done: h => h.held(50, s => calm(s) && avg(s, 'cpu') < 0.9) }, { text: 'Do that for £115 a month or less', done: h => h.held(50, (s, c) => calm(s) && avg(s, 'cpu') < 0.9 && cost(c) <= 115) }],
      hints: ['600 pages × 0.01 seconds is the processor time needed in each second.', 'That’s 6 cores with nothing to spare. Visits come in clumps, so leave some room.', 'Try 7 cores. Then look at the memory you’re paying for and not using.'],
      learned: 'A small sum gets you close: visits a second × seconds of work each = cores in use. Then add headroom, because real visits aren’t evenly spaced.',
      solve: [['wait', 50], ['set', { cores: 10 }], ['wait', 50], ['set', { cores: 7 }], ['set', { mem: 4 }], ['wait', 75]],
    },
    break: {
      title: 'Send the newsletter', say: 'It’s Tuesday. The newsletter announces a sale, and visits will **double every five seconds** until there are eight times as many. Before you send it, guess which part gives up first. Then find a way to crash the whole shop.',
      setup: { cfg: { rate: 40, mix: 'buy' }, script: [['wait', 20]] },
      tasks: [{ text: 'Send the newsletter', done: h => h.used('news') > 0 }, { text: 'Turn 1 reader in 5 away while the processor is under 70% busy', done: h => h.ever(s => failed(s) > 0.2 && avg(s, 'cpu') < 0.7 && !s.down) }, { text: 'Run out of memory, so the shop restarts', done: h => h.s.crashes > 0 }],
      hints: ['Send it, press play and watch all four parts. Readers wait 3 seconds before they give up.', 'Memory is used by things that stay open. Which kind of reader keeps a page open?', 'Switch to the live reading, with the crowd still there. Each open page holds 8 MB for ten seconds.'],
      learned: 'Connections ran out while the processor had time to spare. Each buyer held one and did nothing but wait. Memory failed differently: **no slow warning, then everything gone at once.**',
      solve: [['do', 'news'], ['wait', 160], ['set', { mix: 'live' }], ['wait', 60]],
    },
    fix: {
      title: 'Fix the part that’s full', say: 'The sale is on: 200 readers a second, and 4 in 10 are buying. Theo’s first idea is a bigger processor. Try it if you like. Then keep everyone served, **even when the card company has a bad day**.',
      setup: { cfg: { rate: 200, mix: 'buy' }, script: [['wait', 70]] },
      tasks: [{ text: 'Turn nobody away for 3 seconds', done: h => h.held(30, calm) }, { text: 'Slow the card company down', done: h => h.used('slow') > 0 }, { text: 'Turn nobody away for 8 seconds while it’s slow', done: h => h.used('slow') > 0 && h.held(80, s => s.slow && calm(s)) }],
      hints: ['Look for the part with readers waiting in front of it. Changing any other part does nothing.', '80 buyers a second, each holding a connection for 1.5 seconds, is 120 connections. When the card company takes 6 seconds, it’s 480.', 'A buyer doesn’t need a connection while the card company thinks. Let go of it.'],
      learned: 'More connections worked until the wait got longer. Not holding one while you wait works however long it is. **Find what is full, ask why, and change that.**',
      solve: [['set', { cores: 8 }], ['wait', 30], ['set', { conns: 160 }], ['wait', 60], ['do', 'slow'], ['wait', 40], ['set', { release: true }], ['wait', 140]],
    },
  },
  prove: {
    title: 'Design Inkwell’s first proper server', say: 'Mara plans four evenings: 500 readers a second looking at books, a 200-a-second sale with a slow card company, 150 a second playing samples and 120 a second at a live reading. One design must survive them all for **£175 a month or less**.',
    start: { rate: 100, cores: 4, mem: 8, conns: 50 }, hints: ['Take one evening at a time and work out which part it fills.', 'Samples: 75 a second × 4 MB is 300 MB a second. The disk reads 200.', 'Live pages: 84 a second × 10 seconds × 8 MB is about 6.7 GB, before the system and the connections.'],
    checks: c0 => {
      const worst = (rate: number, mix: string, act?: string) => { const all = [1, 2].map(k => { const f = run(lab, { ...c0, rate, mix }, act ? 420 : 260, act ? [[1, act]] : [], k).slice(60), lose = sum(f.map(x => x.s.hist.at(-1)?.lost ?? 0)), good = sum(f.map(x => x.s.hist.at(-1)?.ok ?? 0)); return { bad: lose / Math.max(1, lose + good), what: PARTS.map(([k, name]) => [name, Math.max(...f.map(x => avg(x.s, k)))] as const).sort((a, b) => b[1] - a[1])[0] } }).sort((a, b) => b.bad - a.bad)[0]; return { pass: all.bad < 0.01, got: `${num(all.bad * 100, 1)}% turned away. Fullest: ${all.what[0]}, ${Math.round(all.what[1] * 100)}%`, want: 'under 1% turned away' } }
      return [
        { name: 'A browsing evening', ...worst(500, 'browse') }, { name: 'The sale, with a slow card company', ...worst(200, 'buy', 'slow') }, { name: 'Audio samples', ...worst(150, 'sample') }, { name: 'The live reading', ...worst(120, 'live') },
        { name: 'The bill', pass: cost(c0) <= 175, got: `£${cost(c0)} a month`, want: '£175 at most' },
      ]
    },
    answer: { cores: 7, mem: 12, conns: 50, release: true, files: true }, wrong: [{ cores: 16, mem: 32, conns: 400 }, { cores: 16, mem: 32, conns: 400, release: true, files: true }, { cores: 7, mem: 12, conns: 400, files: true }, { cores: 7, mem: 8, release: true, files: true }, { cores: 8, mem: 16, release: true }],
    questions: [
      { kind: 'number', ask: 'A museum’s ticket page needs 40 ms of processor time. At opening time 150 people a second load it. How many cores are fully busy?', unit: 'cores', answer: 6, within: 0, right: 'Right. 150 × 0.04 = 6. You’d buy 8 or so, to leave room.', wrong: 'Multiply visits a second by seconds of work each: 150 × 0.04.' },
      { kind: 'choice', ask: 'A booking site is slow. The processor is at 25%, the disk is idle, and 100 of 100 database connections are in use. What do you look at first?', options: [{ text: 'Buy a faster processor', why: 'It’s three-quarters idle already. A faster one would be idler.' }, { text: 'Add a second server for the web pages', why: 'It would ask the same database for more connections, and there are none left.' }, { text: 'Find what is holding the connections, and for how long', right: true, why: 'Yes. They are all taken while little work is done, so something is holding them and waiting.' }] },
      { kind: 'choice', ask: 'A friend asks you to design a photo-sharing site. What’s the most useful first question?', options: [{ text: 'How many people will use it, and what will they mostly do?', right: true, why: 'Yes. The answer decides which part fills up first, and so what you need to build.' }, { text: 'Which database do you like?', why: 'You can’t choose one until you know what it must hold and how it will be read.' }, { text: 'Should it use many small services?', why: 'That’s an answer to a problem nobody has described yet.' }] },
      { kind: 'order', ask: 'Put a sensible way of working in order.', items: ['Ask what the system must do, and for how many people', 'Estimate how much work that is', 'Draw the simplest design that could do it', 'Find which part gives up first', 'Change that part, and say what the change costs'], right: 'Right. Then you go round again, because something else is now the weakest part.', wrong: 'You can’t estimate before you know the task, or find the weak part before there’s a design.' },
    ],
    model: 'We keep one server: 7 cores, 12 GB and 50 database connections. Covers and samples move to a file store. That’s £158 a month.\n\nA page needs 10 ms of processor time, so 500 a second keeps 5 cores busy and leaves two spare. The live reading holds about 7 GB of open pages, which decides the memory.\n\nThe sale needed no hardware at all. We stopped holding a database connection while the card company answers.\n\n**What we accept:** one machine is still one machine. If it dies, the shop is closed until Theo gets to it. We’ll look at that next.',
    checklist: ['Says how many readers, and what they do', 'Names the part that fills first, with a number', 'Says why each change was made', 'Admits what this design still can’t survive'],
    compare: { head: ['When this is full', 'It looks like', 'Try first'], rows: [['Processor', 'Everything slows down together', 'Less work per page, then more cores'], ['Connections', 'Long waits while the processor is idle', 'Hold each one for less time'], ['Disk', 'Only pages with big files are slow', 'Move the files elsewhere'], ['Memory', 'Fine, fine, then a restart', 'Keep less open, then add memory']] },
  },
}
export default lab
