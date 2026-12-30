import { clamp, num, poisson, run, type Lab, type Rnd } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// EVERY RUNTIME FIGURE HERE IS AN ESTIMATE, chosen to be right to within a few times, so that the mechanisms behave realistically.
// They are not measurements, and they say nothing about languages in general. Measure your own service before you decide.
// One machine: 4 cores, 8 GB. Three services:
//   covers:   resize one picture. 20 ms of work in compiled code, no waiting.
//   partners: ask a courier's system for a price. Almost no work, 300 ms of waiting (3 s when the courier is slow).
//   stock:    answer from 1 GB of prices held in memory. Each answer makes 60 KB of garbage.
// lanes: how many cores one process can compute on. pure: times slower than compiled code at arithmetic in the language itself.
// glue, look: ms of CPU for one partner call, one stock lookup. keep: MB per waiting request. base: GB per process.
// fat: how much larger 1 GB of small objects is in memory. stop: seconds everything stops per GB of live data. mark: core-seconds of
// collecting per GB, done beside the program on up to a quarter of the cores. start: seconds to start (stock adds 2 s to load its data).
interface Rt { name: string; how: string; lanes: number; pure: number; glue: number; look: number; keep: number; base: number; fat: number; stop: number; mark: number; start: number }
const RT: Record<string, Rt> = {
  node: { name: 'Node.js', how: 'one event loop per process', lanes: 1, pure: 3, glue: 0.4, look: 0.15, keep: 0.03, base: 0.07, fat: 3, stop: 0.08, mark: 0, start: 0.4 },
  python: { name: 'Python', how: 'one thread at a time (GIL)', lanes: 1, pure: 40, glue: 1.5, look: 0.8, keep: 0.04, base: 0.06, fat: 5, stop: 0.2, mark: 0, start: 0.6 },
  go: { name: 'Go', how: 'goroutines on every core', lanes: 4, pure: 1.5, glue: 0.15, look: 0.06, keep: 0.015, base: 0.02, fat: 1.6, stop: 0, mark: 0.5, start: 0.05 },
  java: { name: 'Java', how: 'threads on every core', lanes: 4, pure: 1.3, glue: 0.15, look: 0.05, keep: 0.015, base: 0.25, fat: 2, stop: 0.08, mark: 0, start: 2.5 },
  rust: { name: 'Rust', how: 'tasks on every core', lanes: 4, pure: 1, glue: 0.1, look: 0.04, keep: 0.005, base: 0.01, fat: 1, stop: 0, mark: 0, start: 0.02 },
}
const CORES = 4, GB = 8, DT = 0.1, GIVEUP = 10, THREAD = 0.5, RATE: Record<string, number> = { c: 10, p: 100, s: 500 }, GOAL: Record<string, number> = { c: 0.5, p: 0.5, s: 0.02 }
const SVC: Record<string, { name: string; kind: string }> = { c: { name: 'Covers', kind: 'computing' }, p: { name: 'Partners', kind: 'waiting' }, s: { name: 'Stock', kind: 'remembering' } }
type C = { svc: string; scale: string } & Record<string, string | number | boolean>
interface S { key: string; q: [number, number][]; io: [number, number, number][]; credit: number; down: number; warm: number; stop: number; mark: number; junk: number; since: number; slow: number; busy: number; quick: number; hist: [number, number][][]; last: { wait: number; work: number; io: number; stop: number }; mem: number; lost: number; crashes: number; stops: number; first: number }
/** What this service is made of, whichever runtime it uses. */
function design(c: C, svc = c.svc) {
  const L = RT[c[svc + 'Lang'] as string], single = L.lanes === 1, procs = single ? +c[svc + 'Procs'] : 1, native = svc === 'c' && !!c.cNative, out = svc === 's' && !!c.sOut
  const zgc = svc === 's' && L.name === 'Java' && c.sGc === 'z', held = svc === 'p' && (L.name === 'Java' || L.name === 'Python') && c.pWait === 'thread'
  return {
    L, single, procs, native, out, held, zgc, lanes: native || !single ? CORES : Math.min(CORES, procs), offLoop: native || !single, jit: L.name === 'Java' && !native,
    work: (svc === 'c' ? 20 * (native ? 1.1 : L.pure) : svc === 'p' ? L.glue : L.look + (out ? L.glue : 0)) / 1000, slots: held ? +c.pPool : Infinity, keep: held ? THREAD : L.keep,
    live: svc === 's' ? (out ? 0.03 : L.fat) : 0, copies: single ? procs : 1, base: L.base * procs, stop: zgc ? 0 : L.stop, markCost: zgc ? 0.8 : L.mark, start: L.start + (svc === 's' && !out ? 2 : 0),
    rate: (RATE[svc] * +c.scale) / +c[svc + 'N'], n: +c[svc + 'N'],
  }
}
const weeks = (c: C, svc: string) => (c[svc + 'Lang'] === 'node' ? 0 : 4) + (svc === 'c' && c.cNative ? 1 : 0) + (svc === 's' && c.sOut ? 1 : 0)
const inside = (s: S) => s.io.reduce((a, x) => a + x[2], 0), queued = (s: S) => s.q.reduce((a, x) => a + x[1], 0)
const p99 = (s: S) => { const l = s.hist.flat().sort((a, b) => b[0] - a[0]), n = l.reduce((a, x) => a + x[1], 0); let k = 0; for (const [v, m] of l) if ((k += m) >= n * 0.01) return v; return 0 }

function step(s: S, c: C, rnd: Rnd, t: number) {
  const key = c.svc + c[c.svc + 'Lang']; if (s.key !== key) Object.assign(s, fresh(), { key }) // another program: start its figures afresh
  const d = design(c), svc = c.svc, out: [number, number][] = [], wait = svc === 'p' ? (s.slow > 0 ? 3 : 0.3) : d.out ? 0.001 : 0
  s.slow = Math.max(0, s.slow - DT); s.since += DT
  const n = poisson(d.rate * DT, rnd)
  const gone = s.q.filter(q => t - q[0] >= GIVEUP); if (gone.length) { const k = gone.reduce((a, q) => a + q[1], 0); s.lost += k; out.push([GIVEUP, k]); s.q = s.q.filter(q => t - q[0] < GIVEUP) }
  if (s.down > 0) { s.down = Math.max(0, s.down - DT); if (n) s.q.push([t, n]); s.warm = 0; s.busy = 0; s.quick = s.down; s.hist = [...s.hist.slice(-99), out]; s.mem = 0; return }
  s.warm += DT
  const work = d.work * (d.jit ? 1 + 5 * Math.exp(-s.warm / 3) : 1)
  // a stop holds one process: with several copies, the others carry on. Requests that land in it wait for its end.
  const halt = Math.min(s.stop, DT); s.stop -= halt
  const caught = Math.round((n * halt) / DT / d.copies); if (caught) s.q.push([t - halt / 2, caught]); if (n - caught) s.q.push([t, n - caught])
  const take = Math.min(s.mark, 0.25 * CORES * DT); s.mark -= take
  const budget = Math.min(d.lanes * (DT - halt / d.copies), CORES * DT - take); s.credit = Math.min(s.credit, work) + budget
  let room = d.slots - inside(s), used = 0, served = 0, waited = 0
  while (s.q.length && room > 0) {
    const q = s.q[0], k = Math.min(q[1], room, Math.floor(s.credit / work + 1e-9)); if (k < 1) break
    const lag = Math.max(0, t - q[0]); served += k; waited += lag * k; used += k * work; s.credit -= k * work; room -= k; q[1] -= k; if (!q[1]) s.q.shift()
    if (svc === 'p') s.io.push([t + wait, q[0] - work, k]); else out.push([lag + work + wait, k])
  }
  for (const x of s.io) if (x[0] <= t + 1e-9) out.push([Math.max(wait, x[0] - x[1]), x[2]]); s.io = s.io.filter(x => x[0] > t + 1e-9)
  if (served && !s.first) s.first = s.since
  s.busy = s.busy * 0.7 + 0.3 * (s.q.length && room > 0 ? 1 : clamp(used / (d.lanes * DT), 0, 1))
  // a tiny request on the same machine: behind the queue on an event loop, given a turn elsewhere
  s.quick = s.stop + (room <= 0 && s.q.length ? t - s.q[0][0] : 0) + (d.offLoop ? 0.004 * s.busy : Math.min(GIVEUP, (queued(s) * work) / d.lanes) + (work / 2) * s.busy)
  // garbage: the collector runs when what's free has filled up, or when garbage equals live data
  const live = d.live * d.copies
  if (d.live && d.L.name !== 'Rust') {
    s.junk += (served * 6e-5)
    const free = Math.max(0.1, Math.min(live, GB * 0.95 - live - d.base)) / d.copies
    if (d.L.name === 'Python' ? s.junk > 4 : s.junk >= free) { s.junk = 0; s.stops++; s.stop += d.stop * d.live + (d.stop ? 0 : 0.0005); s.mark += d.markCost * d.live }
  } else s.junk = 0
  s.mem = d.base + live + (d.L.name === 'Python' ? 0 : s.junk) + ((inside(s) + Math.min(served, 200)) * d.keep) / 1000
  if (s.mem > GB) { s.crashes++; s.down = d.start; s.lost += inside(s); s.io = []; s.junk = 0; s.stop = 0; s.mark = 0; s.first = 0; s.since = 0 }
  s.last = { wait: served ? Math.max(0, waited / served) : s.q.length ? t - s.q[0][0] : 0, work, io: wait, stop: halt + s.stop }
  s.hist = [...s.hist.slice(-99), out]
}
const ms = (v: number) => (v >= 1 ? `${num(v, 1)} s` : v >= 0.0095 ? `${num(v * 1000)} ms` : v <= 0 ? 'none' : `${num(Math.max(0.1, v * 1000), 1)} ms`)
const gb = (v: number) => (v >= 0.995 ? `${num(v, 1)} GB` : `${num(v * 1000)} MB`)
const fresh = (): S => ({ key: '', q: [], io: [], credit: 0, down: 0, warm: 60, stop: 0, mark: 0, junk: 0, since: 0, slow: 0, busy: 0, quick: 0, hist: [], last: { wait: 0, work: 0, io: 0, stop: 0 }, mem: 0, lost: 0, crashes: 0, stops: 0, first: 0 })

function view(s: S, c: C): Scene {
  const d = design(c), L = d.L, k = inside(s), slow = p99(s), goal = GOAL[c.svc], halted = s.stop > 0, on = Math.round(s.busy * d.lanes * 1.2 + (s.busy > 0.03 ? 0.45 : 0)), free = s.down > 0 ? 0 : d.lanes
  const cores: SCell[] = Array.from({ length: CORES }, (_, i) => s.down > 0 ? { t: 'off', tone: 'bad' } : i >= free ? { t: 'unused', tone: 'dim' } : halted && (d.copies === 1 || i === 0) ? { t: 'stopped', tone: 'bad' } : i < on ? { t: 'working', tone: s.busy > 0.95 ? 'warn' : 'ok', solid: true } : { t: 'idle', tone: 'plain' })
  const unit = Math.max(1, Math.ceil(Math.max(k, d.held ? Math.min(+c.pPool, 4000) : 0) / 60)), slots = d.held ? Math.min(60, Math.ceil(+c.pPool / unit)) : 60
  const table = { id: 't', x: 24, y: 270, w: 672, title: `${L.name}, as estimated for this lab`, cols: ['Runs code on', 'Work here', 'One waiting request', 'Garbage collector stops', 'Starts in'], rows: [[d.single ? (d.native ? '4 library threads' : `${d.lanes} of 4 cores`) : '4 of 4 cores', ms(d.work), d.held ? '500 KB (a thread)' : `${num(L.keep * 1000)} KB`, !d.live ? 'too short to matter' : L.name === 'Rust' ? 'has none' : !d.stop ? 'under 1 ms' : ms(d.stop * d.live), ms(d.start)]] }
  return {
    h: 480,
    nodes: [{ id: 'r', kind: c.svc === 'c' ? 'doc' : c.svc === 'p' ? 'van' : 'db', x: 70, y: 92, name: SVC[c.svc].name, sub: `${num(d.rate)}/s each`, stack: 0, tone: s.down > 0 ? 'bad' : 'plain' }],
    grids: [
      { id: 'cores', x: 150, y: 56, cols: 4, wide: 66, size: 40, title: `One machine: ${L.how}`, cells: cores },
      ...(c.svc === 'p' ? [{ id: 'w', x: 150, y: 134, cols: 20, wide: 13, size: 18, title: d.held ? `${num(k)} of ${num(+c.pPool)} threads held, waiting` : `${num(k)} waiting, holding no thread`, cells: Array.from({ length: slots }, (_, i) => (i < Math.ceil(k / unit) ? { tone: (d.held ? 'warn' : 'info') as Tone, solid: true } : { tone: 'dim' as Tone })) }] : []),
    ],
    bars: [
      { id: 'one', x: 446, y: 56, w: 250, title: 'One request, just now', max: Math.max(goal * 1.2, s.last.wait, s.last.work, s.last.io), items: [{ name: 'Queueing', v: s.last.wait, text: ms(s.last.wait), tone: s.last.wait > goal / 2 ? 'bad' : 'info' }, { name: 'Computing', v: s.last.work, text: ms(s.last.work) }, { name: 'Others', v: s.last.io, text: ms(s.last.io) }] },
      { id: 'mem', x: 24, y: 360, w: 420, title: `Memory: ${num(s.mem, 1)} of ${GB} GB`, max: GB, items: [{ name: 'Program', v: d.base, text: gb(d.base) }, { name: d.copies > 1 && d.live > 0.1 ? `Data, ${d.copies} copies` : 'Data', v: d.live * d.copies, text: d.live ? gb(d.live * d.copies) : 'none', tone: d.live * d.copies > GB ? 'bad' : 'info' }, { name: 'Waiting requests', v: (k * d.keep) / 1000, text: gb((k * d.keep) / 1000) }, { name: 'Garbage', v: d.L.name === 'Python' ? 0 : s.junk, text: s.junk && L.name !== 'Python' ? gb(s.junk) : 'none' }] },
    ],
    texts: [
      { id: 'p', x: 446, y: 172, size: 'lg', tone: slow > goal ? 'bad' : 'plain', t: s.hist.length ? `99 in 100: ${ms(slow)}` : 'Press play' }, { id: 'g', x: 446, y: 192, t: `or less, over 10 seconds. Goal: ${ms(goal)}` },
      { id: 'q', x: 446, y: 220, size: 'md', tone: s.quick > 0.25 ? 'bad' : 'plain', t: `A tiny request waits ${s.quick < 0.001 ? 'under 1 ms' : ms(s.quick)}` },
      { id: 'i', x: 150, y: c.svc === 'p' ? 212 : 134, size: 'md', tone: queued(s) > d.rate / 2 ? 'bad' : 'plain', t: s.down > 0 ? 'Starting up' : `${num(queued(s))} queueing for a turn` },
      { id: 'e', x: 480, y: 372, size: 'md', t: 'These are estimates.' }, { id: 'e2', x: 480, y: 392, t: 'Chosen to show how each runtime\nbehaves, not measured, and not a\nranking. Measure your own service.' },
    ],
    tables: [table],
  }
}
const LANGS = Object.entries(RT).map(([value, r]) => ({ value, label: r.name })), one = (svc: string) => (c: C) => c.svc === svc, single = (svc: string) => (c: C) => c.svc === svc && RT[c[svc + 'Lang'] as string].lanes === 1
const base: C = { svc: 'c', scale: '1', cLang: 'node', pLang: 'node', sLang: 'node', cProcs: 1, pProcs: 1, sProcs: 1, cNative: false, pWait: 'free', pPool: 400, sGc: 'short', sOut: false, cN: 1, pN: 1, sN: 1 }
const good = (s: S, svc: string) => s.hist.length > 20 && p99(s) <= GOAL[svc] && s.down === 0 && s.warm > 3
const lab: Lab<S, C> = {
  dt: DT, ms: 80, cfg: base,
  controls: [
    { id: 'svc', label: 'Service', kind: 'choice', options: Object.entries(SVC).map(([value, x]) => ({ value, label: x.name })) },
    { id: 'scale', label: 'Size of the crowd', kind: 'choice', options: [{ value: '1', label: 'Today' }, { value: '10', label: '10 times' }, { value: '100', label: '100 times' }] },
    ...['c', 'p', 's'].flatMap(v => [
      { id: v + 'Lang', label: `${SVC[v].name} is written in`, kind: 'choice' as const, options: LANGS, when: one(v) },
      { id: v + 'Procs', label: 'Processes on each machine', kind: 'number' as const, min: 1, max: 4, note: 'Each has its own memory', when: single(v) },
      { id: v + 'N', label: 'Machines', kind: 'number' as const, min: 1, max: 20, when: one(v) },
    ]),
    { id: 'cNative', label: 'Resize with a native library', kind: 'toggle', note: 'Compiled code, on its own threads', when: one('c') },
    { id: 'pWait', label: 'While a request waits, it', kind: 'choice', options: [{ value: 'thread', label: 'Holds a thread' }, { value: 'free', label: 'Holds nothing' }], note: 'Java: platform or virtual threads. Python: threads or asyncio.', when: c => c.svc === 'p' && (c.pLang === 'java' || c.pLang === 'python') },
    { id: 'pPool', label: 'Threads', kind: 'number', min: 50, max: 4000, step: 50, when: c => c.svc === 'p' && c.pWait === 'thread' && (c.pLang === 'java' || c.pLang === 'python') },
    { id: 'sGc', label: 'Garbage collector', kind: 'choice', options: [{ value: 'short', label: 'Stops briefly' }, { value: 'z', label: 'Works alongside' }], note: 'Such as G1, or ZGC', when: c => c.svc === 's' && c.sLang === 'java' },
    { id: 'sOut', label: 'Keep the data in a separate store', kind: 'toggle', note: 'Adds 1 ms and some work to each lookup', when: one('s') },
  ],
  init: fresh, step, view,
  actions: [
    { id: 'slow', label: 'Make the courier slow for 10 s', tone: 'bad', when: (_s, c) => c.svc === 'p', run: s => { s.slow = 10 } },
    { id: 'restart', label: 'Restart this copy', tone: 'bad', run: (s, c) => { s.down = design(c).start; s.lost += inside(s); s.io = []; s.junk = 0; s.stop = 0; s.mark = 0; s.first = 0; s.since = 0 } },
  ],
  say: (s, c) => {
    const d = design(c), L = d.L.name
    if (s.crashes && s.down > 0) return `${d.copies > 1 ? `${d.copies} processes keep ${d.copies} copies of the data. ` : ''}The machine ran out of memory and is starting again.`
    if (s.down > 0) return `${L} is starting. Requests are queueing.`
    if (d.jit && s.warm < 4) return 'Java has started and is still warming up: it compiles the busy parts as it goes.'
    if (s.stop > 0.001) return d.copies > 1 ? `One ${L} process has stopped to find out what is garbage. The others carry on.` : `${L} has stopped to find out what is garbage. Nobody gets an answer until it’s done.`
    if (d.held && inside(s) >= +c.pPool) return `All ${num(+c.pPool)} threads are waiting for the courier. The processor is ${num(s.busy * 100)}% busy.`
    if (!d.offLoop && s.quick > 0.2) return `${L} finishes one job before it starts the next, so even tiny requests wait behind the big ones.`
    if (s.busy > 0.97) return `Every core this service can use is busy.${d.lanes < CORES ? ' The others can’t help.' : ''}`
    if (good(s, c.svc)) return c.svc === 'p' ? 'Nearly all the time is the courier’s. No language shortens that.' : 'The service meets its goal.'
    return 'The service is running.'
  },
  readouts: (s, c) => [{ name: '99 in 100 within', value: s.hist.length ? ms(p99(s)) : '…', tone: p99(s) > GOAL[c.svc] ? 'bad' : 'ok' }, { name: 'Processor', value: `${num(s.busy * 100 * design(c).lanes / CORES)}% of 4 cores` }, { name: 'Gave up', value: num(s.lost), tone: s.lost ? 'bad' : 'plain' }, { name: 'Machines', value: `£${num(+c[c.svc + 'N'] * 80)} a month` }, { name: 'Work to get here', value: weeks(c, c.svc) ? `${weeks(c, c.svc)} ${weeks(c, c.svc) === 1 ? 'week' : 'weeks'} (guess)` : 'none' }],
  charts: [
    { title: 'Slowest answer', unit: ' ms', floor: 100, series: [{ name: 'Slowest', get: s => Math.round(Math.max(0, ...(s.hist.at(-1) ?? []).map(x => x[0])) * 1000) }] },
    { title: 'Memory', unit: ' GB', floor: 8, limit: { value: 8, label: 'all there is' }, series: [{ name: 'Memory', get: s => +s.mem.toFixed(2) }] },
  ],
  missions: {
    explore: {
      title: 'Meet the runtimes at work', say: 'Inkwell’s Covers service resizes pictures: pure computing. It’s written in Node.js. **Watch the four cores** and the tiny request that shares the machine, then move the same work to another runtime.',
      tasks: [{ text: 'See a tiny request wait over 60 ms behind a cover', done: h => h.c.svc === 'c' && h.ever((s, c) => c.svc === 'c' && s.quick > 0.06 && s.down === 0) }, { text: 'Run Covers on a runtime that uses all four cores, and see it wait under 5 ms', done: h => h.c.svc === 'c' && design(h.c).L.lanes === 4 && h.held(20, (s, c) => c.svc === 'c' && design(c).L.lanes === 4 && s.quick < 0.005) }, { text: 'Watch Partners until 20 requests are waiting at once', done: h => h.ever((s, c) => c.svc === 'p' && inside(s) >= 20) }],
      hints: ['Press play. An event loop does one thing at a time, so everything else waits its turn.', 'Choose Go, Java or Rust under “Covers is written in”.', 'Switch the service to Partners. It hardly computes at all.'],
      learned: 'A language arrives with a **runtime**, which decides how many cores your code can use and what a request holds while it waits. Speed at arithmetic is only one part of it.',
      solve: [['wait', 30], ['set', { cLang: 'go' }], ['wait', 30], ['set', { svc: 'p' }], ['wait', 30]],
    },
    simulate: {
      title: 'Ten times the covers, on one machine', say: 'A publisher sends its whole back catalogue: **100 covers a second**, each within half a second. First do it by changing the language. Then see whether you can do it **without leaving Node.js**.',
      setup: { cfg: { scale: '10', cProcs: 4 }, script: [['wait', 20]] },
      tasks: [{ text: 'Meet the goal in another language, on one machine', done: h => h.c.svc === 'c' && h.c.scale === '10' && h.c.cLang !== 'node' && h.c.cN === 1 && good(h.s, 'c') && h.held(30, (_s, c) => c.cLang !== 'node') }, { text: 'Meet it in Node.js, on one machine', done: h => h.c.svc === 'c' && h.c.scale === '10' && h.c.cLang === 'node' && h.c.cN === 1 && h.c.cNative === true && good(h.s, 'c') }, { text: 'Meet it at 100 times the crowd with 8 machines or fewer, in any language', done: h => h.c.svc === 'c' && h.c.scale === '100' && +h.c.cN <= 8 && good(h.s, 'c') && h.held(20, (_s, c) => c.scale === '100') }],
      hints: ['Four Node processes use all four cores and still fall short: the arithmetic is slower. A compiled language needs about a third of the time.', 'The slow part is resizing. It doesn’t have to run in JavaScript to be called from JavaScript.', 'With the native library one machine manages about 180 a second. For 1,000 a second, count the machines.'],
      learned: 'With the hard part in a compiled library, Node.js and Rust are within a tenth of each other here. The library took a week, and a rewrite was guessed at four. **Find the slow line before you change the language around it.**',
      solve: [['set', { cLang: 'rust' }], ['wait', 110], ['set', { cLang: 'node' }], ['set', { cNative: true }], ['wait', 60], ['set', { scale: '100' }], ['set', { cN: 7 }], ['wait', 60]],
    },
    break: {
      title: 'Three ways to stop, with cores to spare', say: 'Each service has its own way to seize up. **Cause all three.** Look at the processor each time: it isn’t what ran out. The crowd is ten times today’s.',
      setup: { cfg: { svc: 'p', scale: '10', pLang: 'java', pWait: 'thread', pPool: 400 }, script: [['wait', 20]] },
      tasks: [{ text: 'Partners: use up every thread while the processor is under 20% busy', done: h => h.ever((s, c) => c.svc === 'p' && design(c).held && inside(s) >= +c.pPool && queued(s) > 500 && s.busy < 0.2) }, { text: 'Stock: have one stop hold every lookup for over 100 ms', done: h => h.ever((s, c) => c.svc === 's' && s.last.stop > 0.1 && s.down === 0) }, { text: 'Covers: make a tiny request wait over a second while three cores sit idle', done: h => h.ever((s, c) => c.svc === 'c' && design(c).lanes === 1 && !design(c).offLoop && s.quick > 1 && s.down === 0) }],
      hints: ['Make the courier slow. 1,000 requests a second × 3 seconds is 3,000 waiting, and there are 400 threads.', 'Switch to Stock, in Node.js or Python, and let it run until garbage fills the space.', 'Switch to Covers in Node.js with one process and the bigger crowd.'],
      learned: '**Threads** ran out because each waiting request held one. The **collector** stopped everybody to look through the live data. The **event loop** was busy with one long job. Three causes, and the readers saw the same thing: nothing.',
      solve: [['do', 'slow'], ['wait', 40], ['set', { svc: 's' }], ['wait', 120], ['set', { svc: 'c' }], ['wait', 40]],
    },
    fix: {
      title: 'Take the stops out of Stock', say: 'Stock answers 5,000 lookups a second, and 99 in 100 must take under **20 ms**. In Node.js everything stops every few seconds. Theo wants more processes, so that others can answer meanwhile.',
      setup: { cfg: { svc: 's', scale: '10' }, script: [['wait', 60]] },
      tasks: [{ text: 'Try Theo’s idea, and run out of memory', done: h => h.used('sProcs') > 0 && h.ever((s, c) => c.svc === 's' && s.crashes > 0 && +c.sProcs > 1) }, { text: 'Keep 99 in 100 under 20 ms for 10 seconds, in any runtime', done: h => h.c.svc === 's' && h.c.scale === '10' && h.held(100, (s, c) => c.svc === 's' && s.down === 0) && good(h.s, 's') && h.t > 10 }, { text: 'Do that in Node.js as well', done: h => h.c.svc === 's' && h.c.sLang === 'node' && h.c.scale === '10' && h.held(100, (s, c) => c.sLang === 'node' && s.down === 0) && good(h.s, 's') }],
      hints: ['Set 4 processes and look at the memory. Each has its own copy of the data.', 'A stop is as long as there is live data to look through. Go, Rust, and Java with the other collector hardly stop.', 'If the data isn’t in the process, there’s nothing to look through. Use a separate store, and 4 processes for the extra work.'],
      learned: 'The length of a stop depends on the **live data**, not on the garbage. You can use a runtime that collects alongside or not at all, or you can move the data out. Both work, and they cost different things.',
      solve: [['set', { sProcs: 4 }], ['wait', 40], ['set', { sLang: 'rust' }], ['wait', 130], ['set', { sLang: 'node' }], ['set', { sOut: true }], ['wait', 130]],
    },
  },
  prove: {
    title: 'Three services, three answers', say: 'Set up all three for ten times today’s crowd. The team writes Node.js; **any other language costs about 4 weeks a service**, a library or a separate store about 1. You have **6 weeks** and at most **4 machines**. The tests include a slow courier.',
    start: { scale: '10' },
    hints: ['For each service, ask where a request spends its time: computing, waiting, or being stopped.', 'If the answer is “waiting for somebody else”, leave it alone.', 'One rewrite fits into 6 weeks, or none. Covers needs its slow part compiled. Stock needs its data somewhere that isn’t looked through.'],
    checks: c0 => {
      const worst = (svc: string) => { const f = run(lab, { ...c0, svc, scale: '10' }, 280, [], 1); return { slow: Math.max(...[100, 145, 190, 235, 279].map(i => p99(f[i].s))), crash: f.at(-1)!.s.crashes > 0 } }, a = worst('c'), b = worst('p'), d = worst('s'), hit = run(lab, { ...c0, svc: 'p', scale: '10' }, 260, [[60, 'slow']], 2).at(-1)!.s.lost, w = ['c', 'p', 's'].reduce((x, v) => x + weeks(c0, v), 0), m = +c0.cN + +c0.pN + +c0.sN
      const line = (r: { slow: number; crash: boolean }) => (r.crash ? 'The machine ran out of memory' : `99 in 100 within ${ms(r.slow)}`)
      return [
        { name: 'Covers', pass: a.slow <= GOAL.c, got: line(a), want: '500 ms at most' },
        { name: 'Partners', pass: b.slow <= GOAL.p, got: line(b), want: '500 ms at most, of which the courier takes 300' },
        { name: 'A slow courier', pass: hit === 0, got: hit ? `${num(hit)} readers gave up` : 'Everyone got an answer in the end', want: 'nobody gives up' },
        { name: 'Stock, in any 10 seconds', pass: d.slow <= GOAL.s && !d.crash, got: line(d), want: '20 ms at most' },
        { name: 'Weeks of work', pass: w <= 6, got: `${w}, by the team’s guess`, want: '6 at most' },
        { name: 'Machines', pass: m <= 4, got: `${m}, for £${num(m * 80)} a month`, want: '4 at most' },
      ]
    },
    answer: { cNative: true, sLang: 'rust' }, wrong: [{ cLang: 'rust', pLang: 'rust', sLang: 'rust' }, { cNative: true, sProcs: 4 }, { cProcs: 4, sLang: 'go' }, { cNative: true, pLang: 'java', pWait: 'thread', pPool: 400, sOut: true, sProcs: 4 }, { cNative: true, sN: 2 }, { cNative: true, sN: 3 }],
    questions: [
      { kind: 'number', ask: 'A service holds one thread for each request, and has 500 threads. Each request waits 2 seconds for a partner. How many requests a second can it take at most?', unit: '/s', answer: 250, within: 2, right: 'Right. 500 threads ÷ 2 seconds. It doesn’t matter how fast the processor or the language is.', wrong: 'Each thread finishes one request every 2 seconds. Count them all.' },
      { kind: 'choice', ask: 'A report service in Python spends 90% of its time inside a database query. How much faster can a rewrite in another language make it?', options: [{ text: 'About ten times, if the language is ten times faster', why: 'The database isn’t being rewritten. It would still take its 90%.' }, { text: 'About a tenth, even if its own code took no time at all', right: true, why: 'Yes. This is Amdahl’s law again. Look at the query first.' }, { text: 'It depends on the garbage collector', why: 'That can matter for the slowest requests, not for a query that takes most of the time.' }] },
      { kind: 'choice', ask: 'A job wakes up once an hour, works for 50 ms and stops. Its platform starts a new copy each time. What matters most when choosing a runtime?', options: [{ text: 'Speed after an hour of warming up', why: 'It never lives that long.' }, { text: 'How many requests can wait at once', why: 'There’s only ever one.' }, { text: 'How long it takes to start', right: true, why: 'Yes. If starting takes 2 seconds and the work 50 ms, starting is the job. Then a small program matters more than a fast one.' }] },
      { kind: 'choice', ask: 'A Node.js server answers quickly until somebody uploads a 60 MB file of JSON, and then everybody waits. Why?', options: [{ text: 'Reading the file from the network blocks the loop', why: 'Network reads don’t. The loop is free while bytes arrive.' }, { text: 'Turning it into objects is one long job on the event loop', right: true, why: 'Yes. JSON.parse runs from start to end on the one thread. Parse it in a worker thread, or refuse files that large.' }, { text: 'The garbage collector can’t cope with JSON', why: 'It will have more to do, but the first long wait is the parsing itself.' }] },
    ],
    model: 'Covers stays in Node.js and gets a native library for resizing. All its time was arithmetic, and now that’s compiled code, off the event loop. One week.\n\nPartners stays exactly as it is. A request computes for less than a millisecond and waits 300. **No language makes the courier faster**, and an event loop holds 3,000 waiting requests without trouble.\n\nStock is rewritten, because its data lives in the process and the collector had to stop to look through it. We chose Rust. By the same estimates Go, or Java with a collector that works alongside, would have met the goal. So would moving the data to a separate store, for only a week’s work. We’d rather not run one more store at night, and another team could fairly choose the other way.\n\nEvery figure here is an estimate. Before the rewrite we’ll run the real lookups against a small version for a day, and stop if the stops weren’t the problem.',
    checklist: ['Says where the time goes in each service', 'Leaves alone what wouldn’t change', 'Counts the weeks and the people, not only the milliseconds', 'Says which figures are estimates, and how to check them'],
    compare: { head: ['Runtime', 'How it shares the machine', 'Watch out for'], rows: [['Node.js', 'One event loop per process; waiting costs little', 'One long job holds up everybody in that process'], ['Python', 'One thread runs at a time per process, by default; libraries can step outside', 'Heavy work in plain Python; memory copied for each process'], ['Go', 'Many goroutines over all cores; collects alongside', 'Collecting uses processor time and spare memory'], ['Java', 'Threads or virtual threads over all cores; a choice of collectors', 'Slow first seconds; stops, with some collectors and large data'], ['Rust', 'Tasks or threads over all cores; frees memory as it goes', 'Takes longer to write, if the team is new to it']] },
  },
}
export default lab
