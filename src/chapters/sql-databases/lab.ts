import { clamp, num, pct, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, SCell, Tone } from '../../scene/types.ts'

// The “my orders” page. It asks for a reader’s orders, then for the books in each one.
// Every query costs a network trip plus 0.25 ms of work in the database, and 0.02 ms for each order it reads. The database has 8 cores.
// A page holds one connection until its last query is done. When busy pages want more than 8 cores, all of them slow down together.
// The bestseller panel adds up 50,000 sale lines: 25 ms of work. A saved view stores the answer; a refresh does that work again, on one core.
// Saving everybody’s orders in the view as well makes a refresh cost 4 seconds of work. 1 visit in 10 is by a reader who paid in the last 20 seconds.
// Readers give up after 5 seconds without a connection.
const CORES = 8, TICK = 100, SEC = 10, PATIENCE = 5, PANEL = 25, ALL = 4000
type C = { rate: number; load: string; orders: number; trip: number; pool: number; panel: string; every: number }
interface View { kind: string; asOf: number }
interface S { free: number[]; q: [number, number][]; view: View | null; job: { kind: string; at: number; left: number } | null; hist: { lat: [number, number][]; cpu: number; all: number; gone: number; miss: number; held: number }[]; missed: number }

const saved = (c: C) => c.panel === 'view' || c.panel === 'both'
/** What one page asks for: how often, and how much work that is in ms. `ready` means the saved view can be read. */
function plan(c: C, ready: boolean) {
  const n = c.orders, mine = c.panel === 'both' && ready, out: { sql: string; times: number; cpu: number }[] = []
  if (mine) out.push({ sql: 'SELECT … FROM saved_orders WHERE reader = 7', times: 1, cpu: 0.25 + n * 0.02 })
  else if (c.load === 'join') out.push({ sql: 'SELECT … FROM orders JOIN lines … WHERE reader = 7', times: 1, cpu: 0.25 + n * 0.04 })
  else if (c.load === 'two') out.push({ sql: 'SELECT … FROM orders WHERE reader = 7', times: 1, cpu: 0.25 + n * 0.02 }, { sql: 'SELECT … FROM lines WHERE order_id IN (…)', times: 1, cpu: 0.25 + n * 0.02 })
  else out.push({ sql: 'SELECT … FROM orders WHERE reader = 7', times: 1, cpu: 0.25 + n * 0.02 }, { sql: 'SELECT … FROM lines WHERE order_id = ?', times: n, cpu: n * 0.27 })
  if (saved(c) && ready) out.push({ sql: 'SELECT … FROM saved_bestsellers', times: 1, cpu: 0.25 })
  else if (c.panel !== 'off') out.push({ sql: 'SELECT book, sum(copies) … GROUP BY book', times: 1, cpu: PANEL })
  return out
}
const ready = (s: S, c: C) => s.view?.kind === c.panel
const queries = (s: S, c: C) => sum(plan(c, ready(s, c)).map(p => p.times))
const work = (s: S, c: C) => sum(plan(c, ready(s, c)).map(p => p.cpu))
const last = (s: S) => s.hist.slice(-SEC)
const busy = (s: S) => { const h = last(s); return h.length ? clamp(sum(h.map(x => x.cpu)) / (h.length * CORES * TICK), 0, 1) : 0 }
const waiting = (s: S) => sum(s.q.map(q => q[1]))
const slow = (s: S) => { const l = last(s).flatMap(h => h.lat).sort((a, b) => a[0] - b[0]), n = sum(l.map(x => x[1])); let a = 0; for (const [ms, k] of l) if ((a += k) >= n * 0.99) return ms; return 0 }
const missing = (s: S) => sum(last(s).map(h => h.miss))
const typical = (s: S, c: C) => { const b = work(s, c); return Math.max(queries(s, c) * c.trip + b, (inUse(s) * b) / CORES) }
/** Connections held at once, on average, over the last second. */
const inUse = (s: S) => { const h = last(s); return h.length ? Math.min(s.free.length, Math.ceil(sum(h.map(x => x.held)) / (h.length * TICK))) : 0 }
const age = (s: S, t: number) => (s.view ? t - s.view.asOf : 0)

function step(s: S, c: C, rnd: () => number, t: number) {
  const now = t - TICK / 1000, h = { lat: [] as [number, number][], cpu: 0, all: 0, gone: 0, miss: 0, held: 0 }
  // The refresh job. The view shows the data as it was when the job started.
  if (!saved(c)) { s.view = null; s.job = null }
  if (s.job && s.job.kind !== c.panel) s.job = null
  if (saved(c) && !s.job && (!ready(s, c) || now - s.view!.asOf >= c.every - 1e-6)) s.job = { kind: c.panel, at: now, left: c.panel === 'both' ? ALL : PANEL }
  let cores = CORES
  if (s.job) { const did = Math.min(TICK, s.job.left); h.cpu += did; cores -= did / TICK; s.job.left -= did; if (s.job.left <= 0) { s.view = { kind: s.job.kind, asOf: s.job.at }; s.job = null } }
  // `free` holds, for each connection, how many ms into this tick it stays busy.
  while (s.free.length < c.pool) s.free.push(0)
  s.free.length = c.pool
  for (let j = 0; j < 10; j++) { const k = poisson(c.rate / SEC / 10, rnd); h.all += k; if (k) s.q.push([now + (j * TICK) / 1e4, k]) }
  for (let i = 0; i < h.all; i++) if (rnd() < 0.1 && c.panel === 'both' && ready(s, c) && now - rnd() * 20 > s.view!.asOf) h.miss++
  const trips = queries(s, c) * c.trip, cpu = work(s, c)
  while (s.q.length) {
    const q = s.q[0], came = (q[0] - now) * 1000
    if (-came >= PATIENCE * 1000) { h.gone += q[1]; h.lat.push([PATIENCE * 1000, q[1]]); s.q.shift(); continue }
    let k = 0; for (let i = 1; i < s.free.length; i++) if (s.free[i] < s.free[k]) k = i
    const at = Math.max(s.free[k], came); if (at >= TICK) break
    let n = 1; for (const f of s.free) if (f > at) n++
    const took = Math.max(trips + cpu, (n * cpu) / cores)
    s.free[k] = at + took; h.held += took; h.cpu += cpu; h.lat.push([Math.round(at - came + took), 1]); if (!--q[1]) s.q.shift()
  }
  s.free = s.free.map(f => Math.max(0, f - TICK)); s.missed += h.miss
  s.hist = [...s.hist.slice(-(SEC - 1)), h]
}

function view(s: S, c: C, t: number): Scene {
  const b = busy(s), w = waiting(s), used = inUse(s), P = plan(c, ready(s, c)), trips = queries(s, c) * c.trip, cpu = work(s, c), all = typical(s, c), wait = Math.max(0, slow(s) - all)
  const hot: Tone = b > 0.9 ? 'bad' : b > 0.7 ? 'warn' : 'info'
  return {
    nodes: [
      { id: 'u', kind: 'users', x: 70, y: 70, name: 'Readers', sub: `${num(c.rate)}/s` },
      { id: 'w', kind: 'server', x: 240, y: 70, name: 'Shop', sub: w ? `${num(w)} pages waiting` : 'nobody waiting', stack: Math.min(8, Math.ceil(w / 25)), tone: w > 50 ? 'bad' : 'plain' },
      { id: 'd', kind: 'db', x: 480, y: 70, name: 'Database', sub: `${Math.round(b * 100)}% busy`, fill: b, tone: hot },
      ...(saved(c) ? [{ id: 'v', kind: 'doc' as const, x: 640, y: 70, name: 'Saved view', sub: ready(s, c) ? `${num(age(s, t), 1)} s old` : 'being built', tone: (missing(s) ? 'bad' : 'plain') as Tone }] : []),
    ],
    links: [{ from: 'u', to: 'w', flow: 1.5 }, { from: 'w', to: 'd', flow: clamp(queries(s, c) / 20, 0.5, 3), label: `${num(c.trip, 1)} ms a trip` }, ...(saved(c) ? [{ from: 'd', to: 'v', dash: !s.job, flow: s.job ? 1 : 0 }] : [])],
    tables: [{ id: 'sql', x: 30, y: 178, w: 660, title: `One page asks ${num(queries(s, c))} ${queries(s, c) === 1 ? 'question' : 'questions'}`, cols: ['Query', 'Times', 'Database work'], rows: P.map(p => [p.sql, num(p.times), `${num(p.cpu, 1)} ms`]), marks: Object.fromEntries(P.flatMap((p, i) => [...(p.times > 1 ? [[`${i},1`, 'warn' as Tone]] : []), ...(p.cpu >= 20 ? [[`${i},2`, 'warn' as Tone]] : [])])) }],
    bars: [{ id: 'where', x: 30, y: 322, w: 330, title: 'Where one page’s time goes', max: Math.max(100, all, wait), items: [{ name: 'Trips', v: trips, text: `${num(trips)} ms` }, { name: 'Database work', v: all - trips, text: `${num(all - trips)} ms`, tone: all - trips > cpu * 1.2 ? 'warn' : 'info' }, { name: 'Slowest wait', v: wait, text: `${num(wait)} ms`, tone: wait > 200 ? 'bad' : 'info' }] }],
    grids: [{ id: 'pool', x: 395, y: 322, cols: 20, size: 14.5, title: `Connections: about ${used} of ${c.pool} in use`, cells: Array.from({ length: c.pool }, (_, i): SCell => i < used ? { solid: true, tone: used >= c.pool ? 'bad' : 'info' } : {}) }],
    texts: [{ id: 'note', x: 395, y: 345 + Math.ceil(c.pool / 20) * 14.5, t: used >= c.pool ? 'Every connection is held, so new pages wait.' : 'A page holds one until its last query is done.', tone: used >= c.pool ? 'bad' : 'dim' }],
  }
}
const lab: Lab<S, C> = {
  dt: TICK / 1000, ms: 110,
  cfg: { rate: 40, load: 'one', orders: 100, trip: 1, pool: 20, panel: 'off', every: 20 },
  controls: [
    { id: 'rate', label: 'Visits to the page', kind: 'number', min: 20, max: 500, step: 20, unit: '/s' },
    { id: 'load', label: 'Load the books', kind: 'choice', options: [{ value: 'one', label: 'One query for each order' }, { value: 'two', label: 'One query for all the orders' }, { value: 'join', label: 'A join, with the orders' }] },
    { id: 'orders', label: 'Orders on the page', kind: 'number', min: 10, max: 200, step: 10 },
    { id: 'trip', label: 'Network trip to the database', kind: 'number', min: 0.2, max: 5, step: 0.2, unit: 'ms' },
    { id: 'pool', label: 'Database connections', kind: 'number', min: 2, max: 100 },
    { id: 'panel', label: 'Bestsellers panel', kind: 'choice', options: [{ value: 'off', label: 'Not shown' }, { value: 'live', label: 'Added up on every visit' }, { value: 'view', label: 'Read from a saved view' }, { value: 'both', label: 'Saved view, with my orders in it too' }] },
    { id: 'every', label: 'Refresh the view every', kind: 'number', min: 1, max: 120, unit: 's', when: saved },
  ],
  init: c => ({ free: Array(c.pool).fill(0), q: [], view: null, job: null, hist: [], missed: 0 }),
  step, view,
  say: (s, c) => missing(s) ? `${num(missing(s))} readers in the last second couldn’t see an order they had just paid for.` : waiting(s) > 50 ? (busy(s) > 0.9 ? 'The database is full, so more connections won’t help.' : 'The database has time to spare, but pages wait for a connection.') : busy(s) > 0.7 ? 'It copes, with little to spare.' : queries(s, c) > 20 ? `Each page makes ${num(queries(s, c))} trips to the database, one after another.` : 'Each page asks little and lets go of its connection quickly.',
  readouts: (s, c) => [{ name: 'Queries for one page', value: num(queries(s, c)), tone: queries(s, c) > 20 ? 'warn' : 'ok' }, { name: 'Slowest 1 in 100', value: `${num(slow(s))} ms`, tone: slow(s) > 500 ? 'bad' : 'plain' }, { name: 'Database busy', value: `${Math.round(busy(s) * 100)}%`, tone: busy(s) > 0.9 ? 'bad' : 'plain' }, { name: 'Gave up', value: `${num(sum(last(s).map(h => h.gone)))}/s`, tone: sum(last(s).map(h => h.gone)) ? 'bad' : 'plain' }, { name: 'New orders not shown', value: num(s.missed), tone: s.missed ? 'bad' : 'plain' }],
  charts: [
    { title: 'Pages waiting for a connection', floor: 50, series: [{ name: 'Waiting', get: waiting }] },
    { title: 'Slowest 1 page in 100', unit: ' ms', floor: 200, series: [{ name: 'Time', get: slow }] },
  ],
  missions: {
    explore: {
      title: 'Count the queries behind one page', say: 'On Theo’s laptop this page is quick, because the database is on the same machine. In production each query is **a trip across the network**. Find out what the page really asks for, and cut it down.',
      tasks: [{ text: 'Move the database further away until a page takes over 400 ms', done: h => h.ever((s, c) => queries(s, c) > 50 && slow(s) > 400) }, { text: 'Bring one page down to 2 queries or fewer', done: h => queries(h.s, h.c) <= 2 }, { text: 'Keep it under 20 ms, with the database still that far away', done: h => h.c.trip >= 3 && h.held(12, (s, c) => queries(s, c) <= 2 && slow(s) < 20) }],
      hints: ['Look at the bars: how much of the time is trips, and how much is work?', 'Set the trip to 4 ms and let it run for a second or two.', 'Change Load the books, so that one query asks for all the orders at once.'],
      learned: 'Asking 100 small questions one after another costs 100 trips. The database does little work, yet the reader waits. This is the **N+1 query problem**: one query for the list, then N more for its items.',
      solve: [['wait', 20], ['set', { trip: 4 }], ['wait', 30], ['set', { load: 'two' }], ['wait', 30]],
    },
    simulate: {
      title: 'Get through the anniversary sale', say: 'It’s sale day: **400 visits a second**, all with 100 orders to show. Theo’s first idea is more connections. Try that, then find the design that needs the fewest.',
      setup: { cfg: { rate: 400 } },
      tasks: [{ text: 'Get over 200 pages waiting', done: h => h.ever(s => waiting(s) > 200) }, { text: 'Open at least 60 connections and see the database over 95% busy', done: h => h.ever((s, c) => c.pool >= 60 && busy(s) > 0.95) }, { text: 'Hold the slowest page under 100 ms for 3 seconds with 6 connections or fewer', done: h => h.held(30, (s, c) => c.pool <= 6 && c.rate >= 400 && c.orders >= 100 && slow(s) < 100) }],
      hints: ['Press play. Then drag Database connections up and watch what fills next.', 'With 100 connections the database is doing 27 ms of work for each page. 400 pages need 11 cores, and it has 8.', 'Load all the books with one query. Then bring the connections down: 400 pages of 7 ms each keep about 3 connections busy.'],
      learned: 'More connections let more work in; they don’t make any of it smaller. The page that starved 100 connections needs about three once it stops asking one question at a time.',
      solve: [['wait', 25], ['set', { pool: 80 }], ['wait', 35], ['set', { load: 'two' }], ['wait', 30], ['set', { pool: 6 }], ['wait', 45]],
    },
    break: {
      title: 'Save the answer, and lose an order', say: 'Mara wants a bestsellers panel. Adding it up on each visit keeps the database busy, so Theo saves the result in a **materialized view**. It works so well that he puts everyone’s orders in it too. Do the same.',
      setup: { cfg: { rate: 200, load: 'two', panel: 'live', every: 60 }, script: [['wait', 15]] },
      tasks: [{ text: 'Put the panel and the orders in the view, and bring the database under 40% busy', done: h => h.held(5, (s, c) => c.panel === 'both' && ready(s, c) && busy(s) < 0.4) }, { text: 'Have 50 readers miss an order they had just paid for', done: h => h.s.missed >= 50 }, { text: 'Refresh every 2 seconds, and still have readers miss orders 5 seconds later', done: h => h.held(50, (_s, c) => c.panel === 'both' && c.every <= 2) && h.held(5, s => missing(s) > 0) }],
      hints: ['Choose “Saved view, with my orders in it too”. Building it takes four seconds.', 'Keep it running. Readers who paid after the last refresh aren’t in the view.', 'Set the refresh to 2 seconds. How long does one refresh take?'],
      learned: 'A saved view is a photograph of the data. A refresh does the whole query again, so it can’t be more recent than the refresh is long. That’s fine for a bestseller list and wrong for “did my order go through?”.',
      solve: [['set', { panel: 'both' }], ['wait', 80], ['set', { every: 2 }], ['wait', 70]],
    },
    fix: {
      title: 'Save what can be old, ask for what can’t', say: 'Sale day again, with **400 visits a second** and the panel switched on. Readers must see an order the moment it’s paid. The panel may be up to 30 seconds behind.',
      setup: { cfg: { rate: 400, load: 'one', panel: 'live', every: 60 }, script: [['wait', 15]] },
      tasks: [{ text: 'Cut each page to 3 queries or fewer, and see that it isn’t enough', done: h => h.ever((s, c) => queries(s, c) <= 3 && c.panel === 'live' && c.rate >= 400 && busy(s) > 0.95) }, { text: 'Hold the slowest page under 100 ms for 4 seconds, with the panel showing', done: h => h.held(40, (s, c) => c.panel !== 'off' && c.rate >= 400 && c.orders >= 100 && slow(s) < 100) }, { text: 'Do that with every order showing and the panel refreshed in time', done: h => h.held(40, (s, c) => c.panel === 'view' && c.every <= 30 && c.rate >= 400 && c.orders >= 100 && slow(s) < 100 && !missing(s)) }],
      hints: ['Fix the 100 small queries first, then look at which query does the most work.', 'The panel’s sum costs 25 ms on every visit, and it’s the same answer for everybody.', 'Read only the bestsellers from the saved view, and refresh it every 30 seconds or less.'],
      learned: 'Count the queries, then look for the expensive one. An answer that’s the same for everyone and may be a little old is worth saving. An answer about the reader’s own money isn’t.',
      solve: [['set', { load: 'two' }], ['wait', 25], ['set', { panel: 'view' }], ['set', { every: 20 }], ['wait', 90]],
    },
  },
  prove: {
    title: 'Sign off the page for the sale', say: 'The database moves to another building, **2 ms away**. The tests send 400 visits a second to a page with 100 orders and the bestsellers panel. You may use **10 connections**; the rest are for the checkout.',
    start: { rate: 400, load: 'one', orders: 100, trip: 2, pool: 60, panel: 'live', every: 60 }, hints: ['Count trips first: at 2 ms each, how many can fit in 100 ms?', 'Then find the query that does the same sum for every reader.', 'The panel may be 30 seconds old. A reader’s own orders may not be old at all.'],
    checks: c0 => {
      const c = { ...c0, rate: 400, trip: 2 }, runs = [1, 2, 3].map(k => run(lab, c, 400, [], k)), late = runs.map(f => f.slice(100))
      const p99 = Math.max(...late.map(f => pct(f.filter((_, i) => i % 10 === 0).map(x => slow(x.s)), 0.9))), b = Math.max(...late.map(f => sum(f.map(x => busy(x.s))) / f.length)), miss = Math.max(...runs.map(f => f.at(-1)!.s.missed)), old = saved(c) ? Math.max(...late.flatMap(f => f.map(x => age(x.s, x.t)))) : 0
      const wait = saved(c) ? Math.max(old, c.every) : 0
      return [
        { name: 'Speed', pass: p99 < 100, got: `The slowest 1 in 100 took ${num(p99)} ms`, want: 'under 100 ms' },
        { name: 'Room in the database', pass: b < 0.5, got: `${Math.round(b * 100)}% busy`, want: 'under 50%' },
        { name: 'Every order shows', pass: miss === 0, got: miss ? `${num(miss)} readers missed a new order in 40 seconds` : 'Nobody missed an order', want: 'nobody' },
        { name: 'The panel', pass: c.panel !== 'off' && wait <= 31, got: c.panel === 'off' ? 'The panel isn’t shown' : wait ? `Up to ${num(wait)} seconds old` : 'Always up to date', want: 'shown, and at most 30 seconds old' },
        { name: 'What it uses', pass: c.pool <= 10 && c.orders >= 100, got: `${c.pool} connections, ${c.orders} orders on the page`, want: '10 connections at most, 100 orders' },
      ]
    },
    answer: { load: 'two', pool: 8, panel: 'view', every: 20 }, wrong: [{ load: 'one', pool: 100, panel: 'view', every: 20 }, { load: 'two', pool: 10, panel: 'live' }, { load: 'two', pool: 10, panel: 'both', every: 5 }, { load: 'two', pool: 8, panel: 'view', every: 120 }, { load: 'two', pool: 8, panel: 'off' }],
    questions: [
      { kind: 'number', ask: 'A page lists 50 invoices and runs one query per invoice for its customer. A trip takes 2 ms and the work is tiny. How long do the queries take?', unit: 'ms', answer: 102, within: 2, right: 'Right. One query for the list and 50 for the customers: 51 trips of 2 ms.', wrong: 'Count the first query as well: 1 + 50 trips, at 2 ms each.' },
      { kind: 'choice', ask: 'A page is slow, yet the database is 10% busy. What do you look at first?', options: [{ text: 'Buy a larger database server', why: 'It’s nearly idle already. A larger one would be idle more expensively.' }, { text: 'How many queries the page sends, one after another', right: true, why: 'Yes. An idle database and a slow page point to time spent travelling.' }, { text: 'Add an index to every column', why: 'An index makes each query do less work, and work isn’t where the time goes here.' }] },
      { kind: 'choice', ask: 'Which of these is the best fit for a materialized view?', options: [{ text: 'Sales per region for last month’s report', right: true, why: 'Yes. It’s costly to add up, many people read it, and it needn’t be up to the second.' }, { text: 'The balance on a gift card', why: 'An old balance lets somebody spend money that’s gone.' }, { text: 'A book looked up by its number', why: 'That’s one quick lookup already. There’s nothing to save.' }] },
      { kind: 'choice', ask: 'An order may never point at a reader who doesn’t exist. Where should that rule live?', options: [{ text: 'In the page that creates orders', why: 'The next program that writes orders will forget it.' }, { text: 'In a nightly script that looks for bad rows', why: 'It finds the damage a day later.' }, { text: 'In the database, as a foreign key', right: true, why: 'Yes. Then every program that writes has to keep it, including the ones not written yet.' }] },
    ],
    model: 'The page now asks three questions: the reader’s orders, the lines for all of those orders at once, and the bestsellers.\n\nThe bestsellers come from a materialized view that we refresh every 20 seconds. **A reader’s own orders never do**, because someone who has just paid will look.\n\nThe page needs fewer than ten connections at 400 visits a second. We log the number of queries for each page, and a test fails if “my orders” asks more than three.',
    checklist: ['Says how many queries the page makes, before and after', 'Says which answer may be old, and by how much', 'Says why a reader’s own orders are read live', 'Adds a test or a number that would catch it next time'],
    compare: { head: ['Way to load related rows', 'Good for', 'Watch out for'], rows: [['One query for each row', 'A handful of rows, asked for rarely', 'Every row adds a trip'], ['One query for all of them', 'Lists with items: two trips in all', 'Very long lists of ids'], ['A join', 'One trip, and filtering on both tables', 'The order’s columns repeat on every line'], ['A materialized view', 'Expensive sums that many people read', 'It’s old until the next refresh']] },
  },
}
export default lab
