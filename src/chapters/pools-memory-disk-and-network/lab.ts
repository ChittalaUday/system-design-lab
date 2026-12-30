import { clamp, num, poisson, rng, type Lab, type Rnd } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// Every page is followed through the shop, a thousandth of a second at a time. 100 pages a second, and every 20 s a newsletter brings 120 at once.
// A page: 4 ms on one of the shop's 4 cores; waits for a database connection; asks 4 questions (1 ms of travel, 8 ms on one of 8 cores,
// sometimes a disk read); takes a lock for 2 ms; commits with one disk write; gives the connection back; and is drawn, 12 ms on a shop core.
// The disk does 500 operations a second. Small ones of 64 KB reach that limit at 32 MB/s, of the 80 MB/s it could do with large ones.
// The lock takes 6% longer to hand over for each page that's inside the database, since they all keep checking on it. Readers give up after 3 s without a connection.
// These are round numbers for a teaching model. The ways the parts wait for each other are real.
const SHOP = 4, CORES = 8, IOPS = 500, EVERY = 20, BURST = 120, GIVEUP = 3000, GOAL = 300, LOOKUPS = 10
type Cause = 'none' | 'small' | 'big' | 'cache' | 'disk' | 'net' | 'core'
const CAUSE: Record<Cause, string> = { none: 'Nothing wrong', small: 'Pool too small', big: 'Pool too large', cache: 'Database cache too small', disk: 'Backup on the same disk', net: '40 questions a page, 8 ms away', core: 'One job stuck on one core' }
const FIX: Record<string, string> = { none: 'Change nothing', up: 'Make the pool 4 times as large', down: 'Cut the pool to a tenth', cache: 'Give the database more cache', backup: 'Move the backup to another disk', batch: 'Ask for everything in 4 questions', spread: 'Spread the heavy job over the cores', cpu: 'Double the database’s cores' }
const DAYS: Cause[] = ['cache', 'disk', 'core', 'small', 'net', 'big', 'cache']
const LOOK = [['trace', 'Trace pages', 'What got slow'], ['pool', 'Look at the pool', 'Pool'], ['cores', 'Look at each core', 'Busiest core'], ['locks', 'List waiting questions', 'Lock queue'], ['cache', 'Count cache hits', 'From memory'], ['disk', 'Look at the disk queue', 'Disk ops']] as const
type C = { mode: string; fault: string; pool: number; rate: string; day: string } & Record<string, string | number | boolean>
// a page: born, phase, ms left in it, questions left, then ms spent in the shop, waiting for a connection, travelling, in the database
type Page = [number, number, number, number, number, number, number, number]
interface S { key: string; ms: number; all: Page[]; free: number; disk: number; sums: number[]; done: number[][]; hist: number[][]; lost: number; notes: Record<string, string[]>; n: number }
const APP = 0, HOT = 1, POOL = 2, NET = 3, CPU = 4, READ = 5, LOCK = 6, SAVE = 7, DRAW = 8, OUT = 9
/** The shop as it is today: what went wrong, then the one change made to it. */
function setup(c: C) {
  const open = c.mode === 'open', why = (open ? c.fault : DAYS[+c.day]) as Cause, fix = open ? 'none' : (c['fix' + c.day] as string)
  const d = { why, fix, pool: open ? +c.pool : 16, miss: 0.05, share: 1, asks: 4, ask: 8, far: 1, app: 4, draw: 12, hot: 0, cores: CORES, rate: +c.rate }
  if (why === 'small' && !open) d.pool = 4; if (why === 'big' && !open) d.pool = 200
  if (why === 'cache') d.miss = 1; if (why === 'disk') d.share = 0.15; if (why === 'net') { d.asks = 40; d.ask = 1; d.far = 8 } if (why === 'core') { d.draw = 2; d.hot = 10 }
  if (fix === 'up') d.pool *= 4; if (fix === 'down') d.pool = Math.max(1, Math.round(d.pool / 10)); if (fix === 'cache') d.miss = why === 'cache' ? 0.05 : 0.02
  if (fix === 'backup') d.share = 1; if (fix === 'batch') { d.asks = 4; d.ask = 8 } if (fix === 'spread') { d.draw += d.hot; d.hot = 0 } if (fix === 'cpu') d.cores *= 2
  return d
}
const fresh = (key: string, pool: number, old?: S): S => ({ key, ms: 0, all: [], free: pool, disk: 0, sums: [], done: [], hist: [], lost: 0, notes: old?.notes ?? {}, n: old?.n ?? 0 })
const mean = (l: number[][], i: number) => (l.length ? l.reduce((a, x) => a + x[i], 0) / l.length : 0)

function step(s: S, c: C, rnd: Rnd) {
  const d = setup(c), key = [c.mode, d.why, d.fix, c.day, d.pool, d.rate].join()
  if (s.key !== key) { const old = s.key.split(','); if (old[3] === c.day && old[2] !== d.fix) delete s.notes[c.day];  Object.assign(s, fresh(key, d.pool, s)) }
  let shop = 0, hot = 0, db = 0, ops = 0, hits = 0, looks = 0, trips = 0, out = 0
  const waits = [0, 0, 0], add = poisson(d.rate / 10, rnd) + ((s.ms / 1000) % EVERY === 2 ? BURST : 0)
  for (let i = 0; i < add; i++) s.all.push([s.ms + Math.floor(rnd() * 100), APP, d.app, d.asks, 0, 0, 0, 0])
  s.all.sort((a, b) => a[0] - b[0])
  const begin = (p: Page) => { if (p[3] > 0) { p[3]--; p[1] = NET; p[2] = d.far } else { p[1] = LOCK; p[2] = 2 } }
  for (let ms = 0; ms < 100; ms++) {
    const now = s.ms + ms, inside = d.pool - s.free
    let cores = SHOP - (d.hot ? 1 : 0), one = 1, dbc = d.cores, lock = 1 / (1 + 0.06 * inside), holder = true, gone = false
    s.disk = Math.min(1, s.disk + (IOPS / 1000) * d.share)
    for (const p of s.all) {
      if (p[0] > now) break
      const f = p[1]
      if (f === APP) { p[4]++; if (cores > 0) { cores--; shop++; if (--p[2] <= 0) { p[1] = POOL; p[5] = now } } }
      else if (f === DRAW) { p[4]++; if (cores > 0) { cores--; shop++; if (--p[2] <= 0) { p[1] = d.hot ? HOT : OUT; p[2] = d.hot } } }
      else if (f === HOT) { p[4]++; if (one) { one = 0; hot++; if (--p[2] <= 0) p[1] = OUT } }
      else if (f === POOL) { if (s.free > 0) { s.free--; p[5] = now - p[5]; begin(p) } else if (now - p[5] >= GIVEUP) { p[1] = 10; s.lost++; gone = true } }
      else if (f === NET) { p[6]++; if (--p[2] <= 0) { p[1] = CPU; p[2] = d.ask; trips++ } }
      else if (f === CPU) { p[7]++; if (dbc > 0) { dbc--; db++; if (--p[2] <= 0) { looks += LOOKUPS; if (rnd() < d.miss) { p[1] = READ; hits += LOOKUPS - 1 } else { hits += LOOKUPS; begin(p) } } } }
      else if (f === LOCK) { p[7]++; if (holder) { holder = false; if ((p[2] -= lock) <= 0) p[1] = SAVE } }
      else if (f === READ || f === SAVE) { p[7]++; if (s.disk >= 1) { s.disk--; ops++; if (f === READ) begin(p); else { p[1] = DRAW; p[2] = d.draw; s.free++ } } }
      if (p[1] === OUT) { p[1] = 10; gone = true; s.done.push([now - p[0] + 1, p[4], p[5], p[6], p[7], now]); out++ }
    }
    if (gone) s.all = s.all.filter(p => p[1] < 10)
  }
  s.ms += 100
  for (const p of s.all) if (p[1] === POOL) waits[0]++; else if (p[1] === LOCK) waits[1]++; else if (p[1] === READ || p[1] === SAVE) waits[2]++
  s.done = s.done.filter(x => x[5] > s.ms - 3000)
  // figures for each tenth of a second, averaged over the last three seconds
  s.hist = [...s.hist.slice(-29), [(shop + hot) / (SHOP * 100), hot / 100, shop / (100 * (SHOP - (d.hot ? 1 : 0))), db / (d.cores * 100), ops * 10 + IOPS * (1 - d.share), looks ? hits / looks : 1, (d.pool - s.free), waits[0], waits[1], waits[2], trips / Math.max(1, out), out * 10]]
}
/** A typical page: the median of the last 3 seconds. Pages still waiting count, or a jam would look quick. */
const typical = (s: S) => { const l = [...s.done.map(x => x[0]), ...s.all.map(p => s.ms - p[0]).filter(v => v > GOAL)].sort((a, b) => a - b); return l.length ? l[l.length >> 1] : 0 }
const h = (s: S, i: number) => mean(s.hist, i)
const ms = (v: number) => (v >= 1000 ? `${num(v / 1000, 1)} s` : `${num(v)} ms`)
const USUAL = [16, 1, 4, 37]
/** The part that takes far longer than usual. Waiting for a connection comes last, since anything slow behind it causes that too. */
const odd = (s: S) => { const v = USUAL.map((_u, i) => mean(s.done, i + 1)), l = [0, 2, 3].filter(i => v[i] > 2 * USUAL[i]); return l.length ? l.reduce((a, i) => (v[i] > v[a] ? i : a)) : 1 }
const PARTS = ['In the shop', 'Waiting for a connection', 'Travelling', 'In the database']
/** What each measurement shows, as a sentence for the panel and a few letters for the notebook. */
function read(s: S, c: C, id: string): { short: string; bad: boolean } {
  const d = setup(c)
  if (id === 'trace') { const i = odd(s); return { short: `${['shop', 'connection', 'travel', 'database'][i]}`, bad: mean(s.done, i + 1) > GOAL / 2 } }
  if (id === 'pool') return { short: `${num(h(s, 6))} of ${num(d.pool)}`, bad: h(s, 7) > 5 }
  if (id === 'cores') { const v = Math.max(h(s, 1), h(s, 2)); return { short: `${num(v * 100)}%`, bad: v > 0.85 } }
  if (id === 'locks') return { short: `${num(h(s, 8))} waiting`, bad: h(s, 8) > 20 }
  if (id === 'cache') return { short: `${num(h(s, 5) * 100, 1)}%`, bad: h(s, 5) < 0.95 }
  return { short: `${num(Math.min(IOPS, h(s, 4)))} of ${IOPS}`, bad: h(s, 4) > IOPS * 0.85 }
}
const seen = (s: S, c: C, id: string) => c.mode === 'open' || !!s.notes[c.day]?.[LOOK.findIndex(l => l[0] === id)]

function view(s: S, c: C): Scene {
  const d = setup(c), page = typical(s), open = c.mode === 'open', know = (id: string) => seen(s, c, id) && s.hist.length > 0, used = h(s, 6)
  const graph = (name: string, v: number) => ({ name, v, text: `${num(v * 100)}%` }), t = [1, 2, 3, 4].map(i => mean(s.done, i)), top = Math.max(...t)
  const shown = Math.min(60, d.pool), scale = d.pool / shown, rows = open ? [] : c.mode === 'one' ? ['0'] : ['1', '2', '3', '4', '5', '6']
  const cell = (id: string) => (know(id) ? read(s, c, id).short : '?'), tone = (id: string): Tone => (know(id) && read(s, c, id).bad ? 'bad' : 'plain')
  return {
    h: 520,
    nodes: [
      { id: 'r', kind: 'users', x: 60, y: 66, name: 'Readers', sub: `${d.rate} pages/s` }, { id: 'a', kind: 'server', x: 210, y: 66, name: 'Shop', sub: '4 cores', tone: tone('cores') },
      { id: 'd', kind: 'db', x: 480, y: 66, name: 'Database', sub: `${d.cores} cores`, tone: tone('locks') }, { id: 'k', kind: 'disk', x: 640, y: 66, name: 'Disk', sub: '500 operations/s', tone: tone('disk') },
    ],
    links: [{ from: 'r', to: 'a', flow: 2 }, { from: 'a', to: 'd', flow: 2, label: `${d.pool} connections` }, { from: 'd', to: 'k', flow: 1 }],
    bars: [
      { id: 'g', x: 24, y: 160, w: 300, title: 'The usual graphs', max: 1, items: [graph('Shop, processor', h(s, 0)), graph('Database, processor', h(s, 3)), graph('Database, memory', d.miss === 0.05 && d.why === 'cache' || d.fix === 'cache' ? 0.75 : 0.4), graph('Disk, MB/s', (Math.min(IOPS, h(s, 4)) * 0.064) / 80), graph('Network', 0.02 + h(s, 11) * 0.0035)] },
      { id: 't', x: 370, y: 160, w: 326, title: 'Where one page spends its time', max: Math.max(100, top), items: PARTS.map((name, i) => ({ name, v: know('trace') ? t[i] : 0, text: know('trace') ? `${ms(t[i])}, was ${USUAL[i]}` : '?', tone: (know('trace') && t[i] > 2 * USUAL[i] && t[i] > 50 ? 'bad' : 'info') as Tone })) },
    ],
    texts: [
      { id: 'p', x: 370, y: 290, size: 'lg', tone: page > GOAL ? 'bad' : 'plain', t: s.hist.length ? `Typical page: ${ms(page)}` : 'Press play' },
      { id: 'q', x: 370, y: 312, t: `Goal: ${GOAL} ms.${know('trace') ? ` Each page asks the database ${d.asks} times.` : ''}` },
    ],
    grids: open || (c.mode === 'one' && know('pool')) ? [{ id: 'c', x: 24, y: 330, cols: 30, wide: 9, size: 16, title: scale > 1 ? `The pool (a square is ${num(scale, 1)} connections)` : 'The pool: connections in use', cells: Array.from({ length: shown }, (_, i) => (i < Math.ceil(used / scale - 0.3) ? { tone: (h(s, 7) > 5 ? 'bad' : 'info') as Tone, solid: true } : { tone: 'dim' as Tone })) }] : [],
    tables: open
      ? [{ id: 'n', x: 24, y: 410, w: 672, title: 'Measured over the last 3 seconds', cols: ['Pool in use', 'Waiting', 'Busiest core', 'Lock queue', 'From memory', 'Disk ops', 'Disk queue'], rows: [[cell('pool'), num(h(s, 7)), cell('cores'), cell('locks'), cell('cache'), cell('disk'), num(h(s, 9))]] }]
      : [{ id: 'n', x: 24, y: rows.length > 1 ? 350 : 430, w: 672, title: 'Your notebook', cols: ['Day', ...LOOK.map(l => l[2])], rows: rows.map(r => [r === '0' ? 'Today' : r, ...LOOK.map((_l, i) => s.notes[r]?.[i] ?? '')]), marks: { [rows.indexOf(c.day)]: 'info' as Tone } }],
  }
}
const base: C = { mode: 'open', fault: 'none', pool: 16, rate: '100', day: '1', ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(i => ['fix' + i, 'none'])) }
const well = (s: S, c: C) => s.ms >= 5000 && typical(s) <= GOAL && s.key.length > 0 && +c.rate > 0
const open = (c: C) => c.mode === 'open'
const lab: Lab<S, C> = {
  dt: 0.1, ms: 90, cfg: base,
  controls: [
    { id: 'fault', label: 'What’s wrong', kind: 'choice', options: (['none', 'cache', 'disk', 'net', 'core'] as Cause[]).map(value => ({ value, label: CAUSE[value] })), when: open },
    { id: 'pool', label: 'Connections in the pool', kind: 'number', min: 2, max: 200, when: open },
    { id: 'rate', label: 'Pages a second', kind: 'choice', options: [{ value: '100', label: '100' }, { value: '200', label: '200' }], when: open },
    { id: 'day', label: 'Slow day', kind: 'choice', options: ['1', '2', '3', '4', '5', '6'].map(value => ({ value, label: value })), when: c => c.mode === 'six' },
    ...[0, 1, 2, 3, 4, 5, 6].map(i => ({ id: 'fix' + i, label: i ? `The one change on day ${i}` : 'The one change', kind: 'choice' as const, options: Object.entries(FIX).map(([value, label]) => ({ value, label })), when: (c: C) => (i ? c.mode === 'six' : c.mode === 'one') && c.day === String(i) })),
  ],
  init: c => fresh('', setup(c).pool), step, view,
  actions: LOOK.map(([id, label], i) => ({ id, label, when: (s: S, c: C) => c.mode !== 'open' && s.hist.length >= 20, run: (s: S, c: C) => { const l = s.notes[c.day] ??= LOOK.map(() => ''); if (!l[i]) s.n++; l[i] = read(s, c, id).short } })),
  say: (s, c) => {
    const p = typical(s), d = setup(c)
    if (!s.hist.length) return 'Press play and watch the usual graphs first.'
    if (p <= GOAL) return h(s, 7) > 5 ? 'A rush of readers. They queue for a connection, and the queue is getting shorter.' : 'Pages are quick, and nothing is waiting for long.'
    if (c.mode !== 'open') return s.notes[c.day] ? 'Pages are slow. Your notebook holds what you’ve measured since the last change.' : 'Pages are slow, and no graph is over half. Take a measurement.'
    if (h(s, 8) > 20) return `${num(h(s, 8))} pages wait for one lock. Passing it on takes longer the more of them there are.`
    if (h(s, 4) > IOPS * 0.85) return 'The disk can’t start any more operations. Its MB/s graph doesn’t show that.'
    if (h(s, 1) > 0.85) return 'One core is full. The average over four looks calm.'
    if (d.asks > 10) return 'Each page asks 40 times, and holds a connection while the questions travel.'
    return h(s, 7) > 5 ? 'Every connection is taken, and the database has little to do.' : 'Pages are slow, though nothing is queueing now.'
  },
  readouts: (s, c) => [{ name: 'Typical page', value: s.hist.length ? ms(typical(s)) : '…', tone: typical(s) > GOAL ? 'bad' : 'ok' }, { name: 'Pages answered', value: `${num(h(s, 11))}/s` }, { name: 'Gave up', value: num(s.lost), tone: s.lost ? 'bad' : 'plain' }, ...(open(c) ? [] : [{ name: 'Measurements', value: num(s.n) }])],
  charts: [
    { title: 'Typical page', unit: ' ms', floor: 400, limit: { value: GOAL, label: 'goal' }, series: [{ name: 'Page', get: s => Math.round(typical(s)) }] },
    { title: 'Database processor', unit: '%', floor: 100, series: [{ name: 'Busy', get: s => Math.round(h(s, 3) * 100) }] },
  ],
  missions: {
    explore: {
      title: 'See six kinds of waiting', say: 'This shop is well. **Break it in known ways** and see where the time goes. Look at the usual graphs each time, then at the measurements below them.',
      tasks: [{ text: 'Fill the disk’s 500 operations while its MB/s graph stays under half', done: x => x.ever(s => s.hist.length > 20 && h(s, 4) > IOPS * 0.95) }, { text: 'Keep one core over 90% busy while the shop’s processor graph stays under half', done: x => x.ever(s => s.hist.length > 20 && h(s, 1) > 0.9 && h(s, 0) < 0.5) }, { text: 'Fill the pool, with travelling the longest part of the database’s work', done: x => x.ever(s => s.hist.length > 20 && h(s, 7) > 5 && mean(s.done, 3) > mean(s.done, 4) && mean(s.done, 3) > 200) }],
      hints: ['Choose “Backup on the same disk” or “Database cache too small”.', 'Choose “One job stuck on one core”.', 'Choose the fault with 40 questions a page.'],
      learned: 'An average over cores, over minutes or over the wrong unit can look calm while something is full. And the pool fills up in most of these cases, because **slow work holds its connection longer**.',
      solve: [['set', { fault: 'disk' }], ['wait', 50], ['set', { fault: 'core' }], ['wait', 60], ['set', { fault: 'net' }], ['wait', 50]],
    },
    simulate: {
      title: 'Work out the size of a pool', say: 'A page holds its connection for about **45 ms**, and 100 pages arrive a second. Little’s law says how many connections are in use. Work it out, then find a pool that also gets through the newsletter’s rush.',
      setup: { cfg: { pool: 60 }, script: [['wait', 20]] },
      tasks: [{ text: 'Keep a typical page under 300 ms for 12 seconds with 8 connections or fewer', done: x => x.held(120, (s, c) => +c.pool <= 8 && c.rate === '100' && c.fault === 'none' && s.ms > 0 && typical(s) <= GOAL) }, { text: 'Do that for 200 pages a second, with 16 or fewer', done: x => x.held(120, (s, c) => +c.pool <= 16 && c.rate === '200' && c.fault === 'none' && typical(s) <= GOAL) }],
      hints: ['100 pages a second × 0.045 seconds is 4.5 in use on average. That leaves nothing for a rush, so go a little above it.', 'Try 8. Twice the pages need about twice the connections.', 'For 200 pages a second try 16, and wait for the rush to pass.'],
      learned: 'Arrivals × time held gives the connections in use. A little above that is plenty: with a small pool the rush **queues outside the database**, where waiting costs nothing.',
      solve: [['set', { pool: 8 }], ['wait', 125], ['set', { rate: '200' }], ['set', { pool: 16 }], ['wait', 125]],
    },
    break: {
      title: 'Too small, then too large', say: 'First make the pool too small. Then do what most teams do next, and make it **so large it can never run out**. The newsletter comes 2 seconds after each change.',
      setup: { script: [['wait', 15]] },
      tasks: [{ text: 'Have 20 readers give up while the database’s processor is under half busy', done: x => x.ever((s, c) => +c.pool < 16 && s.lost >= 20 && h(s, 3) < 0.5) }, { text: 'With a pool of 100 or more, get 50 pages waiting for one lock', done: x => x.ever((s, c) => +c.pool >= 100 && c.fault === 'none' && h(s, 8) >= 50) }],
      hints: ['Below 4.5 connections the pool can’t keep up. Set 2, and wait 6 seconds or so.', 'Now set 200 and wait for the rush of 120 readers.', 'With 200 connections the whole rush gets into the database at once, and they all want the same lock.'],
      learned: 'A pool is also a **limit on how much work goes on at once**. Too small, and the database idles while readers wait. Too large, and the work gets in its own way, and doesn’t recover when the rush is over.',
      solve: [['set', { pool: 2 }], ['wait', 80], ['set', { pool: 200 }], ['wait', 90]],
    },
    fix: {
      title: 'The pool is full. Is it the pool?', say: 'Pages have been slow since the spring catalogue arrived. Every connection is taken, so Theo wants a pool four times as large. You can make **one change at a time**. Try his, then measure.',
      setup: { cfg: { mode: 'one', day: '0' }, script: [['wait', 30]] },
      tasks: [{ text: 'Try Theo’s larger pool, and see pages still over a second after 6 seconds', done: x => x.ever((s, c) => c.fix0 === 'up' && s.ms > 6000 && typical(s) > 1000) }, { text: 'Find out why the disk is so busy: count the cache hits', done: x => x.used('cache') > 0 }, { text: 'Bring a typical page under 300 ms, 5 seconds after your change', done: x => x.c.fix0 !== 'none' && well(x.s, x.c) }],
      hints: ['Choose the larger pool under “The one change” and give it a few seconds.', 'Trace pages first. The time is in the database, so look at what questions wait for: locks, disk, memory.', 'All 500 disk operations are in use, and only 9 of 10 lookups come from memory. It used to be more than 99 in 100.'],
      learned: '90% from memory sounds good. But going from 99.5% to 90% means **twenty times as many disk reads**. The full pool was a symptom: slow questions held their connections.',
      solve: [['set', { fix0: 'up' }], ['wait', 65], ['do', 'trace'], ['do', 'disk'], ['do', 'cache'], ['wait', 5], ['set', { fix0: 'cache' }], ['wait', 80]],
    },
  },
  prove: {
    title: 'Six slow days', say: 'Six days, six different causes, and every day the graphs are under half and pages take over a second. **Measure, then choose one change for each day.** Two or three measurements a day are enough. The tests run each day again with your change.',
    start: { mode: 'six' },
    hints: ['Trace first each time. It sends you to the shop, the pool, the journey or the database.', 'A full pool is only the cause if the questions themselves are quick. If they’re slow, find out what they wait for.', 'In the database: many waiting for a lock means too many at once. A full disk with 99% from memory means somebody else is using the disk. With 90%, it’s your own reads.'],
    checks: c0 => ['1', '2', '3', '4', '5', '6'].map(day => {
      const c = { ...c0, mode: 'six', day }, rnd = rng(+day), f = lab.init(c, rnd)
      for (let i = 0; i < 150; i++) step(f, c, rnd) // without keeping each moment, so grading stays quick
      const p = typical(f)
      return { name: `Day ${day}`, pass: p <= GOAL, got: `A typical page took ${ms(p)}${f.lost ? `, and ${num(f.lost)} readers gave up` : ''}`, want: '300 ms at most' }
    }),
    answer: { fix1: 'backup', fix2: 'spread', fix3: 'up', fix4: 'batch', fix5: 'down', fix6: 'cache' },
    wrong: [...['up', 'down', 'cache', 'backup', 'batch', 'spread', 'cpu'].map(f => Object.fromEntries([1, 2, 3, 4, 5, 6].map(i => ['fix' + i, f]))), { fix1: 'cache', fix2: 'spread', fix3: 'up', fix4: 'batch', fix5: 'down', fix6: 'backup' }, { fix1: 'backup', fix2: 'spread', fix3: 'up', fix4: 'up', fix5: 'down', fix6: 'cache' }],
    questions: [
      { kind: 'number', ask: 'A service gets 400 requests a second. Each holds a database connection for 25 ms. How many connections are in use on average?', unit: 'connections', answer: 10, within: 0.1, right: 'Right. 400 × 0.025. Allow some more for rushes, and there’s still no need for hundreds.', wrong: 'Arrivals per second × seconds held. 25 ms is 0.025 seconds.' },
      { kind: 'choice', ask: 'An 8-core server shows 25% processor use, and it can’t get any faster. What do you look at first?', options: [{ text: 'Each core by itself, for one that’s full', right: true, why: 'Yes. Two full cores out of eight are 25%. Then find out which job is stuck on them.' }, { text: 'The price of a server with 16 cores', why: 'If the job can’t spread over 8 cores, it won’t spread over 16. The graph would only fall to 12%.' }, { text: 'Nothing. At 25% the processor can’t be the problem', why: 'The average can’t tell you that. One full core is enough.' }] },
      { kind: 'order', ask: 'Pages are slow, and every connection is in use. Put the steps in a sensible order.', items: ['Trace a page, to see which part is slow', 'Check whether the questions are slow or only the wait for a connection', 'Find out what the slow part itself is waiting for', 'Change one thing', 'Measure the same thing again'], right: 'Right. Each step cuts the search down, and the last one tells you whether you were right.', wrong: 'Go from the whole page to the part, then to what that part waits for. Change something only after that.' },
      { kind: 'choice', ask: 'Cache hits fall from 99.8% to 99%. What happens to the disk?', options: [{ text: 'Almost nothing, since it’s less than one per cent', why: 'The disk sees only the misses. Compare 0.2 with 1.' }, { text: 'About 1% more reads', why: 'That compares hits. The disk only gets what isn’t a hit.' }, { text: 'About five times as many reads', right: true, why: 'Yes. Misses went from 0.2% to 1%. Watch the misses, since those are what the disk has to do.' }] },
    ],
    model: 'I traced a page on each day first. Day 2 lost its time in the shop, where one core of four was full. Day 4 lost it travelling: 40 questions at 8 ms each. Day 3 lost it waiting for a connection, while the questions themselves were quick, so **that pool really was too small**.\n\nOn the other three days the database was slow, and I asked what its questions were waiting for. Day 5 had over a hundred waiting for one lock, let in by a pool of 200. Days 1 and 6 had a full disk. On day 1 lookups still came from memory, so somebody else was using the disk: the backup. On day 6 they didn’t, and the cache was too small.\n\nI made one change a day and measured again. I didn’t buy a bigger database, because its processor was never what anybody waited for.\n\nWe’ll put four new graphs on the wall: pool wait, busiest core, disk operations, and cache misses.',
    checklist: ['Follows a page before looking at machines', 'Separates a full pool from a pool that’s too small', 'Says what was ruled out, and by which measurement', 'Changes one thing and measures it again'],
    compare: { head: ['Cause', 'What gives it away', 'What misleads'], rows: [['Pool too small', 'Long wait for a connection, quick questions', 'The database looks idle, so nobody suspects anything near it'], ['Pool too large', 'Many questions active, waiting for each other', 'The pool was made large to solve the last problem'], ['Cache too small', 'More misses, and a disk full of reads', '“90% from memory” sounds good'], ['Disk shared', 'Disk full, though misses haven’t changed', 'The MB/s graph is calm'], ['Too many trips', 'Travelling is the longest part', 'Every single question is quick'], ['One full core', 'One core at 100%', 'The average over all cores']] },
  },
}
export default lab
