import { num, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// Six jobs at Inkwell, six kinds of store. Each question is priced from what the store has to do to answer it:
//   0.5 ms for a trip over the network, 0.008 ms for each KB sent back (1 Gbit/s), 0.05 ms to handle a request (0.005 ms in the key-value store);
//   0.1 ms to find a record on disk and 0.002 ms to read a KB. If a store's data fits in 64 GB of memory: 0.001 ms and 0.0002 ms.
// A machine has 16 cores and 4 TB of disk. The key-value store keeps everything in memory. Saving a record safely takes 0.1 ms; an append to a log, 0.02 ms.
// The graph and multi-model stores here run on one server. The other four can be split over many.
const TRIP = 0.5, SEND = 0.008, CORES = 16, RAM = 64e6, DISK = 4e9 // sizes in KB
type Store = 'kv' | 'doc' | 'wide' | 'graph' | 'ts' | 'multi'
type Op = { ask: string; per: number[]; max: number } & ({ do: 'get' | 'put' | 'append' } | { do: 'filter'; m: number; extra?: boolean } | { do: 'hops'; f: number[][] } | { do: 'latest'; k: number } | { do: 'chart'; p: number[] })
interface Job { id: string; name: string; n: number[]; kb: number; list?: number; numbers?: boolean; ops: Op[]; key: string; doc: string[][]; wide: string[][]; edge: string[] }
const STORES: { id: Store; name: string; one?: boolean }[] = [{ id: 'kv', name: 'Key-value' }, { id: 'doc', name: 'Document' }, { id: 'wide', name: 'Wide column' }, { id: 'graph', name: 'Graph', one: true }, { id: 'ts', name: 'Time series' }, { id: 'multi', name: 'Multi-model', one: true }]
const DAY = 86400
const JOBS: Job[] = [
  { id: 'basket', name: 'Baskets', n: [2e4, 2e5, 2e6], kb: 2, key: 'basket', doc: [['_id', 'basket 7'], ['items[0]', 'Nine Small Rivers'], ['items[1]', 'The Salt Orchard']], wide: [['reader 7', 'item 1', 'Nine Small Rivers'], ['reader 7', 'item 2', 'The Salt Orchard'], ['reader 8', 'item 1', 'A Field Guide…']], edge: ['Reader 7', 'Nine Small Rivers', 'The Salt Orchard'],
    ops: [{ do: 'get', ask: 'show my basket', per: [1200, 12e3, 12e4], max: 2 }, { do: 'put', ask: 'save my basket', per: [600, 6e3, 6e4], max: 2 }, { do: 'filter', ask: 'which baskets hold this book?', m: 20, per: [0.1, 1, 10], max: 5, extra: true }] },
  { id: 'page', name: 'Book pages', n: [2e4, 2e5, 2e6], kb: 6, key: 'book', doc: [['_id', 'book 31'], ['title', 'Nine Small Rivers'], ['maps', '9, fold-out'], ['reviews[0]', '★★★★★ …']], wide: [['book 31', 'title', 'Nine Small Rivers'], ['book 31', 'maps', '9, fold-out'], ['book 32', 'title', 'A Field Guide…']], edge: ['Nine Small Rivers', 'Its author', 'A review'],
    ops: [{ do: 'get', ask: 'show one book', per: [200, 2e3, 2e4], max: 5 }, { do: 'filter', ask: 'which books have maps?', m: 20, per: [5, 50, 500], max: 5 }] },
  { id: 'also', name: 'Readers also bought', n: [2e5, 2e6, 2e7], kb: 0.1, key: 'bought', doc: [['_id', 'book 31'], ['buyers[0]', 'reader 7'], ['buyers[1]', 'reader 9']], wide: [['book 31', 'reader 7', '12 May'], ['book 31', 'reader 9', '14 May'], ['book 32', 'reader 7', '20 May']], edge: ['Nine Small Rivers', 'Reader 7', 'A Field Guide…'],
    ops: [{ do: 'hops', ask: 'book, buyers, their books, buyers', f: [[5, 8, 5], [15, 12, 12], [60, 20, 35]], per: [5, 50, 500], max: 6 }] },
  { id: 'clicks', name: 'Visits each second', n: [100, 1e3, 1e4].map(x => x * 30 * DAY), kb: 0.05, numbers: true, key: 'visits', doc: [['_id', 'point 88231'], ['page', 'front'], ['at', '12:00:01'], ['value', '412']], wide: [['front page', '12:00:01', '412'], ['front page', '12:00:02', '398'], ['front page', '12:00:03', '431']], edge: ['Front page', '412 at 12:00:01', '398 at 12:00:02'],
    ops: [{ do: 'chart', ask: 'draw last month', p: [43200, 432e3, 2592e3], per: [0.2, 1, 5], max: 50 }, { do: 'append', ask: 'add one number', per: [100, 1e3, 1e4], max: 50 }] },
  { id: 'history', name: 'Reading history', n: [4, 300, 8e3].map(x => x * 90 * DAY), kb: 1, list: 5000, key: 'history', doc: [['_id', 'event 551'], ['reader', '7'], ['at', '12:00'], ['did', 'opened chapter 3']], wide: [['reader 7', '12:00', 'opened chapter 3'], ['reader 7', '11:52', 'opened chapter 2'], ['reader 7', '11:40', 'saved a note']], edge: ['Reader 7', 'Opened ch. 3', 'Opened ch. 2'],
    ops: [{ do: 'latest', ask: 'my latest 50 events', k: 50, per: [20, 500, 5e3], max: 3 }, { do: 'append', ask: 'add one event', per: [4, 300, 8e3], max: 3 }] },
  { id: 'events', name: 'Author evenings', n: [500, 2e3, 5e3], kb: 2, key: 'event', doc: [['_id', 'evening 4'], ['town', 'Leeds'], ['seats', '60']], wide: [['evening 4', 'town', 'Leeds'], ['evening 4', 'seats', '60'], ['evening 5', 'town', 'York']], edge: ['Evening 4', 'Author', 'Nine Small Rivers'],
    ops: [{ do: 'get', ask: 'show one evening', per: [1, 5, 20], max: 10 }, { do: 'filter', ask: 'which evenings are in Leeds?', m: 10, per: [1, 5, 20], max: 10 }] },
]
type C = { job: string; basket: string; page: string; also: string; clicks: string; history: string; events: string; size: string; extra: boolean; list: boolean }
type S = Record<string, never>
interface Cost { op: Op; trips: number; find: number; read: number; send: number; busy: number; touched: number; ms: number; can: boolean }
const at = (c: C) => +c.size
const kept = (c: C, id: string) => c[id as 'page'] as Store
const label = (id: string) => STORES.find(s => s.id === id)!.name
/** KB a job takes up in a store. Time-series stores squeeze a point to about 2 bytes. */
const room = (j: Job, st: Store, z: number) => j.n[z] * (st === 'ts' ? 0.002 : j.kb)
const ops = (j: Job, c: C) => j.ops.filter(o => !('extra' in o) || c.extra)

function price(j: Job, op: Op, st: Store, c: C, mem: boolean): Cost {
  const z = at(c), hot = mem || st === 'kv', find = hot ? 0.001 : 0.1, read = hot ? 0.0002 : 0.002, own = c.list && c.extra && j.id === 'basket' && (st === 'kv' || st === 'wide')
  let trips = 1, looks = 1, kb = 0, send = 0, save = 0, chase = 0, can = true
  if (st === 'ts' && !j.numbers) can = false // it holds numbers over time and nothing else
  if (op.do === 'get') { looks = st === 'graph' ? 4 : 1; kb = send = j.kb }
  if (op.do === 'put') { looks = st === 'graph' ? 4 : 1; kb = j.kb; save = st === 'kv' ? 0 : st === 'wide' ? 0.02 : 0.1; if (own) { trips = 2; looks *= 2; save *= 2 } }
  if (op.do === 'filter') {
    if (own && op.extra) { trips = 2; looks = 1 + op.m; kb = send = op.m * j.kb } // a second list, kept by the shop
    else if (st === 'kv') { looks = j.n[z]; kb = send = j.n[z] * j.kb } // it can't see inside a value, so the shop fetches them all
    else if (st === 'wide') { looks = j.n[z]; kb = j.n[z] * j.kb; send = op.m * j.kb; looks = 1 }
    else { looks = 1 + op.m; kb = send = op.m * j.kb }
  }
  if (op.do === 'hops') {
    const [a, b, d] = op.f[z], edges = a + a * b + a * b * d
    if (st === 'graph') { chase = edges * 0.0001; send = 2 } else if (st === 'multi') { looks = edges; send = 2 } else { trips = 3; looks = 1 + a + a * b; send = edges * 0.016 }
  }
  if (op.do === 'latest') {
    const L = j.list!
    if (st === 'kv') kb = send = L * j.kb
    else if (st === 'wide') { kb = send = op.k * j.kb } else { looks = 1 + op.k; kb = send = op.k * j.kb; if (st === 'graph') chase = L * 0.0001 }
  }
  if (op.do === 'chart') { const p = op.p[z]; send = 8; if (st === 'ts') kb = p * 0.002; else if (st === 'wide') kb = p * j.kb; else if (st === 'kv') kb = send = p * j.kb; else { looks = p; kb = p * j.kb } }
  if (op.do === 'append') { if (st === 'kv') { const L = j.list ?? DAY; trips = 2; kb = send = 2 * L * j.kb } else { looks = st === 'graph' ? 2 : st === 'wide' || st === 'ts' ? 0 : 1; save = st === 'wide' || st === 'ts' ? 0.02 : 0.1 } }
  const f = looks * find + chase, r = kb * read + save, busy = (st === 'kv' ? 0.005 : 0.05) + f + r
  const touched = op.do === 'filter' && (st === 'wide' || st === 'kv') && !(own && op.extra) ? j.n[z] : op.do === 'hops' ? op.f[z].reduce((a, _, i) => a + op.f[z].slice(0, i + 1).reduce((x, y) => x * y, 1), 0) : op.do === 'latest' ? (st === 'kv' ? j.list! : op.k) : op.do === 'chart' ? op.p[z] : op.do === 'append' && st === 'kv' ? j.list ?? DAY : Math.max(1, looks)
  return { op, trips, find: f, read: r, send: send * SEND, busy, touched, ms: trips * TRIP + busy + send * SEND, can }
}
function plan(c: C) {
  const z = at(c), systems = STORES.filter(s => JOBS.some(j => kept(c, j.id) === s.id)).map(s => {
    const mine = JOBS.filter(j => kept(c, j.id) === s.id), size = sum(mine.map(j => room(j, s.id, z))), mem = size <= RAM
    const work = sum(mine.flatMap(j => ops(j, c).map(o => (price(j, o, s.id, c, mem).busy * o.per[z]) / 1000)))
    const need = Math.max(1, Math.ceil(work / CORES), Math.ceil(size / (s.id === 'kv' ? RAM : DISK)))
    return { ...s, size, mem, work, need, over: !!s.one && need > 1 }
  })
  const jobs = JOBS.map(j => { const sys = systems.find(s => s.id === kept(c, j.id))!, all = ops(j, c).map(o => price(j, o, sys.id, c, sys.mem)), worst = all.reduce((a, b) => (b.ms / b.op.max > a.ms / a.op.max ? b : a)); return { j, sys, all, worst, can: all[0].can, ok: all[0].can && !sys.over && all.every(x => x.ms <= x.op.max) } })
  return { systems, jobs, machines: sum(systems.map(s => s.need)), late: jobs.filter(x => !x.ok) }
}
const job = (c: C, id = c.job) => plan(c).jobs.find(x => x.j.id === id)!
const time = (ms: number) => (ms >= 9950 ? `${num(ms / 1000)} s` : ms >= 995 ? `${num(ms / 1000, 1)} s` : ms >= 9.95 ? `${num(ms)} ms` : ms < 0.05 ? '<0.1 ms' : `${num(ms, 1)} ms`)
const big = (n: number) => (n >= 1e9 ? `${num(n / 1e9, 1)} billion` : n >= 1e6 ? `${num(n / 1e6, n % 1e6 ? 1 : 0)} million` : num(n))

/** The same data, drawn the way this store keeps it. */
function shape(j: Job, st: Store, all: boolean): Partial<Scene> {
  const x = 30, y = 262, w = 330, first: Tone = all ? 'bad' : 'info', marks = (n: number) => Object.fromEntries(Array.from({ length: all ? n : 1 }, (_, i) => [String(i), first]))
  if (st === 'ts' && !j.numbers) return { texts: [{ id: 'no', x, y: y + 30, t: 'A time-series store holds numbers\nmeasured over time. This isn’t that.', size: 'md', tone: 'bad' }] }
  if (st === 'kv') return { tables: [{ id: 'shape', x, y, w, title: 'A key and a sealed value', cols: ['Key', 'Value'], rows: [7, 8, 9].map(k => [`${j.key}:${k}`, `${j.kb >= 1 ? j.kb + ' KB' : num(j.kb * 1000) + ' bytes'}, not looked at`]), marks: marks(3) }] }
  if (st === 'doc') return { tables: [{ id: 'shape', x, y, w, title: 'One document, fields inside', cols: ['Field', 'Value'], rows: j.doc, marks: all ? marks(9) : { '0': 'info' } }] }
  if (st === 'wide') return { tables: [{ id: 'shape', x, y, w, title: 'Rows grouped by partition, kept in order', cols: ['Partition', 'Sort key', 'Cell'], rows: j.wide, marks: all ? marks(3) : Object.fromEntries(j.wide.flatMap((r, i) => (r[0] === j.wide[0][0] ? [[String(i), 'info' as Tone]] : []))) }] }
  if (st === 'ts') return { tables: [{ id: 'shape', x, y, w, title: 'A series: times and numbers, squeezed', cols: ['Series', 'From', 'Numbers'], rows: [['front page', '12:00:01', '412 398 431 405 …'], ['front page', '14:00:01', '380 377 391 402 …'], ['basket page', '12:00:01', '41 39 44 40 …']], marks: { '0': 'info', '1': 'info' } }] }
  if (st === 'multi') return { tables: [{ id: 'shape', x, y, w, title: 'Records, documents and links, by index', cols: ['Record', 'Holds'], rows: [[j.doc[0][1], `{ ${j.doc[1][0]}: ${j.doc[1][1].slice(0, 16)} … }`], ['link', `${j.edge[0].slice(0, 12)} → ${j.edge[1].slice(0, 12)}`], ['index', 'on any field you choose']], marks: { '0': 'info', '2': 'info' } }] }
  const kinds = { also: ['book', 'user', 'book'], basket: ['user', 'book', 'book'], history: ['user', 'doc', 'doc'] }[j.id as 'also'] ?? ['doc', 'user', 'doc']
  return { texts: [{ id: 'gt', x, y: y - 7, t: 'Things, and the links between them', size: 'sm' }], nodes: j.edge.map((name, i) => ({ id: 'g' + i, kind: kinds[i] as 'book', x: [85, 270, 270][i], y: [335, 303, 392][i], name, tone: i ? 'plain' as Tone : 'info' as Tone })), links: [{ from: 'g0', to: 'g1' }, { from: 'g0', to: 'g2' }] }
}
function view(_s: S, c: C): Scene {
  const P = plan(c), now = P.jobs.find(x => x.j.id === c.job)!, w = now.worst, all = w.touched >= now.j.n[at(c)], s = shape(now.j, now.sys.id, all)
  const cells: Record<string, Tone> = {}
  P.jobs.forEach((x, i) => { if (x.j.id === c.job) cells[String(i)] = 'info'; cells[`${i},4`] = x.ok ? 'ok' : 'bad' })
  const tone: Tone = w.ms > w.op.max ? 'bad' : 'info', b = (name: string, v: number) => ({ name, v, text: time(v), tone: v > w.op.max ? 'bad' as Tone : 'info' as Tone })
  return {
    tables: [{ id: 'jobs', x: 30, y: 34, w: 660, act: 'pick', title: 'Six jobs. Click one to look at it.', cols: ['Job', 'Kept in', 'Slowest question', 'Allowed', 'Result'], rows: P.jobs.map(x => [x.j.name, label(x.sys.id), x.can ? time(x.worst.ms) : 'can’t hold it', time(x.worst.op.max), !x.can ? 'wrong shape' : x.sys.over ? 'server too full' : x.ok ? 'in time' : 'too slow']), marks: cells }, ...(s.tables ?? [])],
    nodes: s.nodes, links: s.links,
    bars: now.can ? [{ id: 'cost', x: 395, y: 262, w: 295, title: `“${w.op.ask[0].toUpperCase()}${w.op.ask.slice(1)}”`, max: Math.max(w.op.max, w.ms), items: [b(`${w.trips} network ${w.trips === 1 ? 'trip' : 'trips'}`, w.trips * TRIP), b('Find records', w.find), b('Read or save', w.read), b('Send it back', w.send)] }] : [],
    texts: [...(s.texts ?? []), { id: 'touch', x: 395, y: 392, t: !now.can ? 'Pick another store for this job.' : `Reads ${big(w.touched)} of ${big(now.j.n[at(c)])} records.`, size: 'md', tone: now.can ? (all && tone === 'bad' ? 'bad' : 'plain') : 'bad' },
      { id: 'sys', x: 395, y: 416, t: `${label(now.sys.id)}: ${num(now.sys.size / 1e6, now.sys.size < 1e7 ? 1 : 0)} GB, ${now.sys.mem ? 'all in memory' : 'mostly on disk'},\n${now.sys.over ? `needs ${num(now.sys.work, now.sys.work < 100 ? 1 : 0)} cores and has ${CORES}` : `${num(now.sys.need)} ${now.sys.need === 1 ? 'machine' : 'machines'}`}.`, tone: now.sys.over ? 'bad' : 'dim' }],
  }
}
const best: Partial<C> = { basket: 'kv', page: 'doc', also: 'graph', clicks: 'ts', history: 'wide', events: 'multi' }
const multi: Partial<C> = { basket: 'multi', page: 'multi', also: 'multi', clicks: 'multi', history: 'multi', events: 'multi' }
const lab: Lab<S, C> = {
  still: true, cfg: { job: 'page', ...multi, size: '2', extra: false, list: false } as C,
  controls: [
    { id: 'job', label: 'Job', kind: 'choice', options: JOBS.map(j => ({ value: j.id, label: j.name })) },
    ...JOBS.map(j => ({ id: j.id, label: `Keep ${j.name.toLowerCase()} in`, kind: 'choice' as const, options: STORES.map(s => ({ value: s.id, label: s.name + (s.id === 'multi' ? ' (one server)' : '') })), when: (c: C) => c.job === j.id })),
    { id: 'size', label: 'Size of the shop', kind: 'choice', options: [{ value: '0', label: 'Today' }, { value: '1', label: '10 times' }, { value: '2', label: '100 times' }] },
    { id: 'extra', label: 'Also ask which baskets hold a book', kind: 'toggle', note: 'A question nobody planned for' },
    { id: 'list', label: 'Keep a second list: book to baskets', kind: 'toggle', note: 'The shop writes both, on every change', when: c => c.extra && (c.basket === 'kv' || c.basket === 'wide') },
  ],
  init: () => ({}),
  actions: [{ id: 'pick', label: 'Look at a job', hidden: true, run: (_s, c, _r, a) => { c.job = JOBS[+a].id } }],
  view,
  say: (_s, c) => { const x = job(c), w = x.worst; return !x.can ? `A time-series store can’t hold ${x.j.name.toLowerCase()}.` : x.sys.over ? `The ${label(x.sys.id).toLowerCase()} store runs on one server, and these jobs need more than it has.` : w.ms <= w.op.max ? `${x.j.name}: the slowest question takes ${time(w.ms)}, and ${time(w.op.max)} is allowed.` : w.touched >= x.j.n[at(c)] ? (x.sys.id === 'wide' ? `Rows are grouped by ${x.j.id === 'basket' ? 'reader' : 'key'}, so “${w.op.ask}” has to go through every group.` : `This store can’t look inside, so “${w.op.ask}” fetches every record.`) : w.find > w.ms / 2 ? `Most of the time goes on finding ${big(w.touched)} records one by one.` : w.send > w.ms / 2 ? 'Most of the time goes on sending data to the shop, which throws most of it away.' : `“${w.op.ask[0].toUpperCase()}${w.op.ask.slice(1)}” takes too long here.` },
  readouts: (_s, c) => { const P = plan(c); return [{ name: 'Jobs in time', value: `${6 - P.late.length} of 6`, tone: P.late.length ? 'bad' : 'ok' }, { name: 'Kinds of store to run', value: String(P.systems.length), tone: P.systems.length > 4 ? 'warn' : 'plain' }, { name: 'Machines', value: num(P.machines) }, { name: 'Too full', value: P.systems.filter(s => s.over).map(s => s.name).join(', ') || 'None', tone: P.systems.some(s => s.over) ? 'bad' : 'plain' }] },
  missions: {
    explore: {
      title: 'Ask the same data in different shapes', say: 'Click a job, then change where it’s kept. The bars show what the store does to answer its slowest question. **Look for what each store is good at, and what it can’t see.**',
      tasks: [{ text: 'Keep book pages somewhere that has to read all 2 million books for one question', done: h => { const x = job(h.c, 'page'); return x.can && x.worst.touched >= x.j.n[at(h.c)] } }, { text: 'Answer “readers also bought” in under 6 ms, with one trip', done: h => { const x = job(h.c, 'also'); return x.ok && x.worst.trips === 1 && at(h.c) === 2 } }, { text: 'Draw last month’s visits in under 10 ms', done: h => { const x = job(h.c, 'clicks'); return x.can && at(h.c) === 2 && x.all[0].ms < 10 } }],
      hints: ['One store takes a key and gives back a sealed value. What if you don’t know the key?', 'Following links from thing to thing is what a graph store is built for.', 'Book pages: Key-value. Readers also bought: Graph. Visits each second: Time series.'],
      learned: 'A store is quick at the questions its shape was built for. Ask it something else and it reads far more than it needs, or everything.',
      solve: [['set', { page: 'kv' }], ['do', 'pick', '2'], ['set', { also: 'graph' }], ['do', 'pick', '3'], ['set', { clicks: 'ts' }]],
    },
    simulate: {
      title: 'See how far one store will carry you', say: 'Today, one multi-model store holds all six jobs on one server, and everything is in time. Make the shop grow. **Add a new kind of store only when a job needs it.** Each one has to be backed up, watched and learned.',
      setup: { cfg: { size: '0', job: 'history' } },
      tasks: [{ text: 'Grow the shop 10 times and find a job that is late', done: h => h.c.size === '1' && plan(h.c).late.length > 0 }, { text: 'At 10 times, get all six in time with 2 kinds of store', done: h => h.c.size === '1' && !plan(h.c).late.length && plan(h.c).systems.length <= 2 }, { text: 'At 100 times, get all six in time', done: h => h.c.size === '2' && !plan(h.c).late.length }],
      hints: ['At 10 times, look at what takes up the most space. Data that fits in memory is a hundred times quicker to find.', 'Reading history and visits are both long lists in time order. Which store keeps rows in order?', 'At 10 times: history and visits in Wide column. At 100 times: visits to Time series, readers also bought to Graph, and give baskets a store that can be split.'],
      learned: 'At small sizes almost any store is fast enough, so run one. Growth breaks jobs one at a time, and each break tells you which shape you need next.',
      solve: [['set', { size: '1' }], ['set', { history: 'wide' }], ['do', 'pick', '3'], ['set', { clicks: 'wide' }], ['set', { size: '2' }], ['set', { clicks: 'ts' }], ['do', 'pick', '2'], ['set', { also: 'graph' }], ['do', 'pick', '0'], ['set', { basket: 'kv' }]],
    },
    break: {
      title: 'Ask a question nobody planned for', say: 'At 100 times the size, every job sits in the store that suits it best. Then a publisher changes a price, and Mara asks: **“Which baskets have that book in them?”** Ask it.',
      setup: { cfg: { ...best, job: 'basket' } },
      tasks: [{ text: 'Ask the new question and wait more than 10 seconds for the answer', done: h => h.c.extra && job(h.c, 'basket').worst.ms > 1e4 }, { text: 'Find another store that also reads every basket', done: h => h.c.extra && h.c.basket === 'wide' && !h.c.list }, { text: 'Overload the multi-model server by giving it too much work', done: h => plan(h.c).systems.some(s => s.id === 'multi' && s.over && s.work > CORES) }],
      hints: ['Turn on the switch for the new question.', 'A wide-column store finds rows by partition. The partition is the reader, and you’re asking about a book.', 'Put baskets and book pages in the multi-model store together, and look at its cores.'],
      learned: 'These stores are fast because you told them the question in advance. A new question means reading everything, or storing the data again in another order.',
      solve: [['set', { extra: true }], ['set', { basket: 'wide' }], ['set', { basket: 'multi' }], ['do', 'pick', '1'], ['set', { page: 'multi' }]],
    },
    fix: {
      title: 'Answer it, and run fewer stores', say: 'Same question, same size. First answer it **without moving the baskets**, and see what that adds. Then look at the bill: six kinds of store is a lot for three people to look after.',
      setup: { cfg: { ...best, job: 'basket', extra: true } },
      tasks: [{ text: 'Answer the question in under 5 ms with baskets still in the key-value store', done: h => h.c.extra && h.c.basket === 'kv' && job(h.c, 'basket').ok }, { text: 'Get down to 5 kinds of store with everything in time', done: h => h.c.extra && at(h.c) === 2 && !plan(h.c).late.length && plan(h.c).systems.length <= 5 }, { text: 'Get down to 4', done: h => h.c.extra && at(h.c) === 2 && !plan(h.c).late.length && plan(h.c).systems.length <= 4 }],
      hints: ['The shop could keep its own list of which baskets hold each book.', 'Author evenings are tiny. They’ll be fine in any store you already run.', 'Baskets don’t need the fastest store there is. They need 2 ms, and a store that can look inside them.'],
      learned: 'A second list answers the new question, and the shop must now write both and keep them agreeing. The best store for each job adds up to too many stores. **Good enough, and shared,** is often better.',
      solve: [['set', { list: true }], ['do', 'pick', '5'], ['set', { events: 'doc' }], ['do', 'pick', '0'], ['set', { basket: 'doc' }]],
    },
  },
  prove: {
    title: 'Choose a home for all six', say: 'Plan for **100 times** today’s size, with the new question included. Every job must be in time. Run at most **4 kinds of store** and 24 machines.',
    start: { ...multi, size: '2', extra: true, job: 'basket' }, hints: ['Start with the jobs that only one store can do in time at this size.', 'Then see which of those stores could take in a small job as well.', 'Three jobs fit in documents. The other three each need a shape of their own.'],
    checks: c0 => {
      const c = { ...c0, size: '2', extra: true }, P = plan(c), slow = P.jobs.filter(x => x.can && x.all.some(a => a.ms > a.op.max)), wrong = P.jobs.filter(x => !x.can), over = P.systems.filter(s => s.over)
      const w = slow[0] && slow[0].all.find(a => a.ms > a.op.max)!
      return [
        { name: 'Right shape', pass: !wrong.length, got: wrong.length ? `${wrong.map(x => x.j.name).join(', ')} can’t be kept there` : 'Every job can be kept where you put it', want: 'all six' },
        { name: 'In time', pass: !slow.length, got: slow.length ? `${slow[0].j.name}: “${w.op.ask}” takes ${time(w.ms)}${slow.length > 1 ? `, and ${slow.length - 1} more ${slow.length > 2 ? 'are' : 'is'} late` : ''}` : 'Every question is answered in time', want: slow.length ? `${time(w.op.max)} at most` : 'every question' },
        { name: 'Room on each server', pass: !over.length, got: over.length ? `${over.map(s => s.name).join(' and ')} needs ${num(over[0].need)} servers and runs on one` : 'No store is too full', want: 'stores on one server must fit on it' },
        { name: 'Kinds of store', pass: P.systems.length <= 4, got: `${P.systems.length}: ${P.systems.map(s => s.name.toLowerCase()).join(', ')}`, want: '4 at most' },
        { name: 'Machines', pass: P.machines <= 24, got: num(P.machines), want: '24 at most' },
      ]
    },
    answer: { basket: 'doc', page: 'doc', also: 'graph', clicks: 'ts', history: 'wide', events: 'doc' },
    wrong: [{ ...best, list: true }, { ...best, basket: 'multi', page: 'multi' }, { basket: 'doc', page: 'doc', also: 'graph', clicks: 'ts', history: 'doc', events: 'doc' }, { basket: 'doc', page: 'doc', also: 'graph', clicks: 'wide', history: 'wide', events: 'doc' }],
    questions: [
      { kind: 'choice', ask: 'A museum stores objects: some have a height, some a composer, some neither. Visitors open one at a time and filter by material. Which shape fits?', options: [{ text: 'Time series', why: 'The objects aren’t numbers measured over time.' }, { text: 'Document', right: true, why: 'Yes. Each object can have its own fields, it’s read whole, and the store can index a field inside it.' }, { text: 'Key-value', why: 'Opening one works. Filtering by material would mean fetching them all, since values are sealed.' }] },
      { kind: 'choice', ask: 'A game keeps each player’s last score under the player’s number, and never asks anything else. What’s the least you need?', options: [{ text: 'Key-value', right: true, why: 'Yes. One key, one value, no other questions.' }, { text: 'Graph', why: 'There are no links to follow.' }, { text: 'Wide column', why: 'It would work. Its strength is many ordered rows under one key, and here there’s one.' }] },
      { kind: 'number', ask: 'A wide-column store keeps chat messages by room, newest first. One room has 2 million messages. The app shows the latest 40. How many messages must it read?', unit: 'messages', answer: 40, within: 0, right: 'Right. Rows in a partition are kept in order, so it goes to the room and reads the first 40.', wrong: 'The rows are already sorted by time inside the room. It only reads the ones it shows.' },
      { kind: 'choice', ask: 'A team of two runs a small shop on one PostgreSQL server and wants to add a graph store, a cache and a search engine this month. What would you ask first?', options: [{ text: 'Which graph store is the fastest', why: 'Speed isn’t known to be the problem yet.' }, { text: 'How to keep all four in step', why: 'A good question, once you know you need all four.' }, { text: 'Which question is too slow today, and by how much', right: true, why: 'Yes. Each new store is one more thing to back up, watch and repair. A measured need should come first.' }] },
    ],
    model: 'Baskets, book pages and author evenings go in one **document** store. We read each of them whole, and we can index a field inside when a new question turns up.\n\nReading history goes in a **wide-column** store, grouped by reader and kept in time order. Visits go in a **time-series** store, and “readers also bought” in a **graph**.\n\nBaskets would be a little faster in a key-value store. They’re fast enough where they are, and it would be a fifth thing to run. Today’s shop is a hundred times smaller, so we start with one server and split off a job when its numbers say so.',
    checklist: ['Names the main question for each job', 'Says what a new, unplanned question would cost', 'Counts how many kinds of store the team must run', 'Says what you’d do at today’s size'],
    compare: { head: ['Shape', 'Good for', 'Watch out for'], rows: [['Key-value', 'Baskets, sessions, counters', 'Can’t search inside a value'], ['Document', 'Things read whole, with fields that vary', 'Copies of shared facts drift apart'], ['Wide column', 'Huge ordered lists, many writes', 'Each new question needs its own table'], ['Graph', 'Following links several steps', 'Hard to spread over machines'], ['Time series', 'Numbers over time, charts and alarms', 'Little else'], ['Multi-model', 'Several shapes at moderate size', 'Best at none of them']] },
  },
}
export default lab
