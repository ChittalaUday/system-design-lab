import { num, poisson, run, sum, type Frame, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// The main database has 4 cores and works through a queue in order. A sale takes 4 ms, "my orders" 2 ms, and adding up
// the bestseller chart 2 s, because it reads 20 million sale lines. Anyone who waits 5 s gives up.
// The updater is one process. Writing to the read tables takes 12 ms a time plus 0.3 ms for each sale, 500 at most.
// The read tables answer at once. Every buyer opens "my orders" 1 s after paying.
const CORES = 4, SCAN = 2, SALE = 0.004, OWN = 0.002, PATIENCE = 5, WRITE = 0.012, EACH = 0.0003, MOST = 500, STOP = 10, H = 0.1
const SHARE = [0.4, 0.27, 0.19, 0.14]
type C = { sales: number; views: number; how: string; every: number; gather: number; limit: number; old: string; own: boolean }
interface Job { k: 'sale' | 'chart' | 'own' | 'timer'; n: number; at: number }
interface S { t: number; q: Job[]; cores: number[]; sold: number[]; shown: number[]; asof: number; scan: { end: number; at: number; sold: number[] } | null; todo: [at: number, by: number[]][]; upEnd: number; hand: { end: number; by: number[]; n: number } | null; next: number; stop: number; looks: [when: number, n: number, paid: number][]; missing: number; lost: number; blank: number; hist: { slow: number; busy: number; up: number; direct: number; age: number }[] }
const recent = (s: S) => s.hist.slice(-10)
const slow = (s: S) => Math.max(0, ...recent(s).map(h => h.slow)), busy = (s: S) => sum(recent(s).map(h => h.busy)) / Math.max(1, recent(s).length)
const upBusy = (s: S) => Math.min(1, sum(s.hist.map(x => x.up)) / Math.max(1, s.hist.length))
/** The furthest behind the chart has been in the last second. */
const behind = (s: S) => Math.max(0, ...recent(s).map(h => h.age))
const live = (c: C) => c.how === 'sale' || c.how === 'view'
/** How far the read tables are behind the main database, in seconds. */
const age = (s: S, c: C) => live(c) ? 0 : c.how === 'timer' ? s.t - s.asof : s.todo.length || s.hand ? s.t - s.asof : 0
const stale = (s: S, c: C) => !live(c) && c.old !== 'show' && age(s, c) > c.limit
const spread = (n: number, rnd: () => number) => { const by = [0, 0, 0, 0]; for (let i = 0; i < n; i++) { let r = rnd(), b = 0; while (b < 3 && r > SHARE[b]) r -= SHARE[b++]; by[b]++ } return by }
const plus = (a: number[], b: number[]) => a.map((x, i) => x + b[i])

function step(s: S, c: C, rnd: () => number, t: number) {
  const from = t - H; s.t = t
  const buyers = poisson(c.sales * H, rnd), viewers = poisson(c.views * H, rnd)
  let direct = 0, up = 0, worst = 0
  if (buyers) s.q.push({ k: 'sale', n: buyers, at: from })
  if (viewers && (c.how === 'view' || (stale(s, c) && c.old === 'main'))) { s.q.push({ k: 'chart', n: viewers, at: from }); direct = viewers } else if (viewers && stale(s, c)) s.blank += viewers
  if (c.how === 'timer' && t >= s.next && !s.scan && !s.q.some(q => q.k === 'timer')) { s.q.push({ k: 'timer', n: 1, at: from }); s.next = t + c.every }
  for (const l of s.looks) if (l[0] <= t) { if (c.own || live(c)) s.q.push({ k: 'own', n: l[1], at: from }); else if (s.asof < l[2] && age(s, c) > 0) s.missing += l[1] }
  s.looks = s.looks.filter(l => l[0] > t)
  for (const q of s.q) if (t - q.at >= PATIENCE && q.k !== 'timer') { if (q.k === 'sale') { s.lost += q.n; worst = PATIENCE } q.n = 0 }
  s.q = s.q.filter(q => q.n > 0)
  // Hand work to whichever core is free first.
  let done = 0
  for (let guard = 0; guard < 600 && s.q.length; guard++) {
    const i = s.cores.indexOf(Math.min(...s.cores)); if (s.cores[i] >= t) break
    const q = s.q[0], start = Math.max(s.cores[i], q.at), end = start + (q.k === 'sale' ? SALE + (c.how === 'sale' ? SCAN : 0) : q.k === 'own' ? OWN : SCAN)
    s.cores[i] = end
    if (q.k === 'sale') { worst = Math.max(worst, end - q.at); done++ }
    if (q.k === 'timer') s.scan = { end, at: start, sold: [...s.sold] }
    if (!--q.n) s.q.shift()
  }
  const still = s.q.find(q => q.k === 'sale'); if (still) worst = Math.max(worst, t - still.at)
  if (done) { const by = spread(done, rnd); s.sold = plus(s.sold, by); s.looks.push([t + 1, done, t]); if (live(c)) s.shown = [...s.sold]; else if (c.how === 'events') { if (!s.todo.length && !s.hand) s.asof = t; s.todo.push([t, by]) } }
  if (s.scan && s.scan.end <= t) { s.shown = s.scan.sold; s.asof = s.scan.at; s.scan = null }
  if (c.how !== 'events') { s.todo = []; s.hand = null; if (live(c)) s.asof = t }
  else if (t >= s.stop) {
    if (s.upEnd < from) s.upEnd = from
    for (let guard = 0; guard < 40 && s.upEnd < t; guard++) {
      if (s.hand) { s.shown = plus(s.shown, s.hand.by); s.hand = null }
      if (!s.todo.length) { s.shown = [...s.sold]; s.asof = t; break }
      if (t - s.todo[0][0] < c.gather) { s.asof = s.todo[0][0]; break }
      // With no gathering time, every sale is its own write.
      let by = [0, 0, 0, 0], n = 0; const most = c.gather ? MOST : 1
      while (s.todo.length && n < most) { const g = s.todo[0], k = sum(g[1]); s.asof = g[0]; if (n + k <= most) { by = plus(by, g[1]); n += k; s.todo.shift() } else { for (let b = 0; b < 4 && n < most; b++) { const m = Math.min(g[1][b], most - n); by[b] += m; g[1][b] -= m; n += m } } }
      const w = WRITE + n * EACH; up += w; s.upEnd += w; s.hand = { end: s.upEnd, by, n }
    }
  }
  s.hist = [...s.hist.slice(-29), { slow: worst, busy: sum(s.cores.map(e => Math.min(H, Math.max(0, e - from)))) / (CORES * H), up: up / H, direct, age: age(s, c) }]
}

function view(s: S, c: C): Scene {
  const a = behind(s), b = busy(s), d = sum(recent(s).map(h => h.direct)), wait = sum(s.q.map(q => q.n)), top = Math.max(10, ...s.sold), down = s.t < s.stop, w = slow(s)
  const main: Tone = b > 0.95 && wait > 5 ? 'bad' : b > 0.7 ? 'warn' : 'plain', late = a > c.limit
  const split = !live(c), names = ['Salt Orchard', 'Fog', 'Rivers', 'Clockmaker']
  return {
    nodes: [
      { id: 'buy', kind: 'users', x: 70, y: 90, name: 'Buyers', sub: `${num(c.sales)} sales/s` }, { id: 'look', kind: 'users', x: 70, y: 350, name: 'Browsers', sub: `${num(c.views)} looks/s` },
      { id: 'db', kind: 'db', x: 320, y: 90, name: 'Main database', sub: wait ? `${num(wait)} waiting` : `${Math.round(b * 100)}% busy`, fill: b, stack: Math.min(9, Math.ceil(wait / 20)), tone: main },
      ...(split ? [{ id: 'up', kind: (c.how === 'events' ? 'server' : 'box') as 'server' | 'box', x: 320, y: 222, name: c.how === 'events' ? 'Updater' : 'Timer', sub: down ? 'stopped' : c.how === 'events' ? (s.todo.length ? `${num(sum(s.todo.map(x => sum(x[1]))))} sales to add` : 'up to date') : s.scan ? 'adding it all up' : `every ${c.every} s`, off: down && c.how === 'events', tone: (late ? 'warn' : 'plain') as Tone },
        { id: 'read', kind: 'cache' as const, x: 320, y: 350, name: 'Read tables', sub: `${num(a, 1)} s behind`, tone: (late ? 'bad' : 'ok') as Tone }] : []),
    ],
    links: [
      { from: 'buy', to: 'db', flow: 1, tone: w > 1 ? 'bad' : undefined, label: w >= 0.05 ? `pay: ${num(w, 1)} s` : 'pay: quick' },
      ...(split ? [{ from: 'db', to: 'up', flow: down ? 0 : 1, arrow: true }, { from: 'up', to: 'read', flow: down ? 0 : 1, arrow: true, cut: down }, { from: 'look', to: 'read', flow: d || stale(s, c) ? 0 : 1.6, label: stale(s, c) && c.old === 'hide' ? 'no chart shown' : d ? 'too old' : 'chart' }] : []),
      ...(d || c.how === 'view' || !split ? [{ from: 'look', to: 'db', flow: d ? 2 : 0.6, tone: (c.how === 'view' || d ? 'bad' : 'plain') as Tone, label: c.how === 'sale' ? 'chart, stored' : 'add it all up' }] : []),
    ],
    bars: [
      { id: 'truth', x: 440, y: 60, w: 260, title: 'Sold, in the main database', max: top, items: s.sold.map((v, i) => ({ name: names[i], v })) },
      { id: 'chart', x: 440, y: 300, w: 260, title: 'What the chart page shows', max: top, items: s.shown.map((v, i) => ({ name: names[i], v, tone: v < s.sold[i] * 0.97 ? 'warn' as const : 'ok' as const })) },
    ],
    texts: [{ id: 'gap', x: 440, y: 230, t: sum(s.sold) - sum(s.shown) > 0 ? `${num(sum(s.sold) - sum(s.shown))} sales are not on the page yet` : 'The page matches the sales', size: 'md', tone: late ? 'bad' : 'plain' }],
  }
}
type HH = { frames: Frame<S, C>[]; s: S }
/** The updater was stopped at least n seconds ago, and `ok` has held at every moment since. */
const through = (h: HH, n: number, ok: (s: S, c: C, was: S) => boolean) => { const i = h.frames.findIndex((f, i) => i > 0 && f.s.stop > h.frames[i - 1].s.stop && h.frames.slice(i).every(g => ok(g.s, g.c, f.s))); return i >= 0 && h.frames.at(-1)!.t - h.frames[i].t >= n }
const lab: Lab<S, C> = {
  dt: H, ms: 110,
  cfg: { sales: 100, views: 400, how: 'events', every: 10, gather: 0.5, limit: 5, old: 'show', own: false },
  controls: [
    { id: 'sales', label: 'Sales', kind: 'number', min: 1, max: 200, unit: '/s' },
    { id: 'views', label: 'Looks at the chart', kind: 'number', min: 0, max: 1000, step: 10, unit: '/s' },
    { id: 'how', label: 'Work out the chart', kind: 'choice', options: [{ value: 'sale', label: 'In every sale' }, { value: 'view', label: 'Each time someone looks' }, { value: 'timer', label: 'On a timer, into read tables' }, { value: 'events', label: 'Add each sale to read tables' }] },
    { id: 'every', label: 'Start again every', kind: 'number', min: 1, max: 30, unit: 's', when: c => c.how === 'timer' },
    { id: 'gather', label: 'Gather sales before writing for', kind: 'number', min: 0, max: 5, step: 0.1, unit: 's', when: c => c.how === 'events', note: '0 writes each sale on its own' },
    { id: 'old', label: 'When the chart is too old', kind: 'choice', options: [{ value: 'show', label: 'Show it, with its time' }, { value: 'main', label: 'Ask the main database' }, { value: 'hide', label: 'Hide it' }], when: c => !live(c) },
    { id: 'limit', label: 'Too old means', kind: 'number', min: 1, max: 30, unit: 's', when: c => !live(c) },
    { id: 'own', label: 'Read “my orders” from the main database', kind: 'toggle', when: c => !live(c), note: 'Otherwise it comes from the read tables' },
  ],
  init: () => ({ t: 0, q: [], cores: Array(CORES).fill(0), sold: [0, 0, 0, 0], shown: [0, 0, 0, 0], asof: 0, scan: null, todo: [], upEnd: 0, hand: null, next: 0, stop: 0, looks: [], missing: 0, lost: 0, blank: 0, hist: [] }),
  step, view,
  actions: [{ id: 'stop', label: 'Stop the updater for 10 s', tone: 'bad', when: (s, c) => c.how === 'events' && s.t >= s.stop, run: s => { s.stop = s.t + STOP } }],
  say: (s, c) => c.how === 'sale' && slow(s) > 1 ? 'Every buyer waits while the whole chart is added up again.'
    : c.how === 'view' && slow(s) > 0.5 ? 'People looking at the chart have filled the main database, so buyers wait behind them.'
    : stale(s, c) && c.old === 'main' ? 'The chart is too old, so everyone who looks is sent to the main database.'
    : stale(s, c) && c.old === 'hide' ? 'The chart is too old, so the page leaves it out.'
    : slow(s) > 1 ? 'Buyers are still waiting behind requests for the chart that are already in the queue.'
    : s.t < s.stop ? 'The updater has stopped. Sales go on, and the read tables fall behind.'
    : c.how === 'events' && behind(s) > c.gather + 1.5 ? `The updater is ${num(behind(s), 1)} s behind and has ${num(sum(s.todo.map(x => sum(x[1]))))} sales to add.`
    : live(c) ? 'The chart is always exact, and the main database does all the work.' : `The chart is ${num(behind(s), 1)} s behind the sales.`,
  readouts: (s, c) => [
    { name: 'Slowest payment', value: slow(s) < 1 ? `${num(slow(s) * 1000)} ms` : `${num(slow(s), 1)} s`, tone: slow(s) > 0.5 ? 'bad' : 'ok' }, { name: 'Chart is behind by', value: `${num(behind(s), 1)} s`, tone: behind(s) > c.limit ? 'bad' : 'plain' },
    { name: 'Updater busy', value: `${num(upBusy(s) * 100, 1)}%`, tone: upBusy(s) > 0.9 ? 'bad' : 'plain' }, { name: 'Buyers who gave up', value: num(s.lost), tone: s.lost ? 'bad' : 'ok' }, { name: '“Where’s my order?”', value: num(s.missing), tone: s.missing ? 'bad' : 'ok' },
  ],
  charts: [
    { title: 'Slowest payment', unit: 's', floor: 1, series: [{ name: 'Payment', get: slow }] },
    { title: 'Chart is behind by', unit: 's', floor: 5, series: [{ name: 'Behind', get: behind }] },
  ],
  missions: {
    explore: {
      title: 'Stop making buyers pay for the chart', say: 'Each sale adds up the whole bestseller chart again, **inside the payment**. It was fine with a thousand sales in the table. Now there are twenty million. Try the other ways of doing it.',
      setup: { cfg: { sales: 4, views: 20, how: 'sale' } },
      tasks: [{ text: 'See a payment take over 3 seconds', done: h => h.ever(s => slow(s) > 3) }, { text: 'Work it out each time someone looks, and see payments still wait', done: h => h.c.how === 'view' && h.held(25, (_s, c) => c.how === 'view') && slow(h.s) > 1 }, { text: 'Keep payments under 100 ms for 3 seconds with 20 or more people looking each second', done: h => h.held(30, (s, c) => slow(s) < 0.1 && c.views >= 20 && c.sales >= 4) }],
      hints: ['Press play and watch the queue at the main database.', 'Looking happens more often than buying, so moving the work there makes more of it.', 'Choose one of the two options that use read tables, and wait for the old queue to clear.'],
      learned: 'The sale and the chart want different things from the data. Keep one shape that’s good for writing and another that’s good for reading, and copy from the first to the second.',
      solve: [['wait', 50], ['set', { how: 'view' }], ['wait', 40], ['set', { how: 'events' }], ['wait', 110]],
    },
    simulate: {
      title: 'Choose how far behind the chart may be', say: 'It’s sale day: **150 sales a second**. The updater writes each sale to the read tables on its own, and can’t keep up. Mara wants the chart less than **1 second** behind. Theo wants the updater under **7% busy**, so there’s room to catch up.',
      setup: { cfg: { sales: 150, views: 400, gather: 0 } },
      tasks: [{ text: 'See the chart fall 2 seconds behind', done: h => h.ever(s => behind(s) > 2) }, { text: 'Keep it under 1 second behind for 4 seconds', done: h => h.held(40, (s, c) => c.sales >= 150 && behind(s) < 1) }, { text: 'Do that with the updater under 7% busy', done: h => h.held(40, (s, c) => c.sales >= 150 && behind(s) < 1 && upBusy(s) < 0.07) }],
      hints: ['Each write costs 12 ms however many sales are in it.', 'Gather sales for a moment and write them together.', 'Gather for too long and the chart is late. Try between half a second and a second.'],
      learned: 'Being behind isn’t a fault. It’s a price you choose. A fraction of a second of delay cut the updater’s work by more than ten times.',
      solve: [['wait', 90], ['set', { gather: 0.7 }], ['wait', 90]],
    },
    break: {
      title: 'Take the shop down with a safety net', say: 'Theo adds a rule: if the chart is over 3 seconds old, **ask the main database instead**. It sounds careful. Stop the updater and see what it does to people who are trying to pay.',
      setup: { cfg: { sales: 60, views: 300, gather: 0.5, limit: 3, old: 'main' }, script: [['wait', 30]] },
      tasks: [{ text: 'Stop the updater', done: h => h.used('stop') > 0 }, { text: 'Get a payment to take more than 4 seconds', done: h => h.ever(s => slow(s) > 4) }, { text: 'Lose 50 buyers', done: h => h.s.lost >= 50 }],
      hints: ['The updater has a button of its own. Press play afterwards.', 'It takes 3 seconds for the chart to count as too old.', 'Each look costs the main database 2 seconds of work. Wait for the queue to reach 5 seconds.'],
      learned: 'The read tables existed to keep this work away from the main database. A fallback that sends it all back, at once, turns a late chart into a closed shop.',
      solve: [['do', 'stop'], ['wait', 130]],
    },
    fix: {
      title: 'Let the chart be late, and nothing else', say: 'Same rule, same fault. Keep payments quick and the chart visible while the updater is down. Then look at the last number: buyers are opening **“my orders”** and not finding what they bought.',
      setup: { cfg: { sales: 60, views: 300, gather: 0.5, limit: 3, old: 'main' }, script: [['wait', 30]] },
      tasks: [{ text: 'Stop the updater and keep payments under half a second for 9 seconds', done: h => through(h, 9, s => slow(s) < 0.5) }, { text: 'Do that with the chart still on the page', done: h => through(h, 9, (s, _c, was) => slow(s) < 0.5 && s.blank === was.blank) }, { text: 'Do that with every buyer finding their order', done: h => through(h, 9, (s, _c, was) => slow(s) < 0.5 && s.blank === was.blank && s.missing === was.missing) }],
      hints: ['Three things can happen when the chart is too old. Which one costs the main database nothing?', 'An old chart with its time on it is still useful. An order that’s missing isn’t.', 'Show the old chart, and read “my orders” from the main database. That’s only 2 ms for each buyer.'],
      learned: 'Set the limit page by page. Strangers can see an old chart, but a person must always see **their own** change, so send only that small read to the main database.',
      solve: [['set', { old: 'show' }], ['set', { own: true }], ['do', 'stop'], ['wait', 95]],
    },
  },
  prove: {
    title: 'Run the chart through Christmas week', say: 'Set it up for 150 sales and 800 looks a second. The tests run a normal minute, then stop the updater for 10 seconds. The chart may be **2 seconds** behind on a normal day.',
    start: { sales: 150, views: 800, how: 'timer', every: 10, gather: 0, limit: 5, old: 'main', own: false }, hints: ['Adding up the whole chart takes 2 seconds. Can a timer ever meet the limit?', 'After 10 seconds the updater has 1,500 sales to add, while new ones arrive.', 'Decide for the chart and for “my orders” separately.'],
    checks: c0 => {
      const c = { ...c0, sales: 150, views: 800 }, seeds = [1, 2], calm = seeds.map(k => run(lab, c, 250, [], k).slice(100)), hit = seeds.map(k => run(lab, c, 280, [[60, 'stop']], k))
      const p95 = Math.max(...calm.map(f => f.map(x => behind(x.s)).sort((a, b) => a - b)[Math.floor(f.length * 0.95)])), pay = Math.max(...[...calm, ...hit].map(f => Math.max(...f.map(x => slow(x.s))))), end = [...calm, ...hit].map(f => f.at(-1)!.s)
      const blank = Math.max(...end.map(s => s.blank)), miss = Math.max(...end.map(s => s.missing)), back = c.how === 'events' ? Math.max(...hit.map(f => { let i = f.length - 1; while (i > 60 && behind(f[i].s) <= 2) i--; return (f[i].t - 16) })) : p95
      return [
        { name: 'Payments', pass: pay < 0.5, got: pay < 1 ? `The slowest took ${num(pay * 1000)} ms` : `The slowest took ${num(pay, 1)} s`, want: 'under 500 ms, always' },
        { name: 'A normal day', pass: p95 <= 2, got: `The chart was ${num(p95, 1)} s behind`, want: '2 s at most, 95% of the time' },
        { name: 'Catching up', pass: back < 5, got: back >= 11 ? 'Still behind when the test ended' : c.how === 'events' ? `Took ${num(Math.max(0, back), 1)} s after the updater came back` : `Never closer than ${num(back, 1)} s`, want: 'under 5 s' },
        { name: 'The chart page', pass: !blank, got: blank ? `${num(blank)} people saw no chart` : 'Everyone saw a chart', want: 'always something to see' },
        { name: 'My orders', pass: !miss, got: miss ? `${num(miss)} buyers couldn’t find their order` : 'Every buyer found their order', want: 'nobody left wondering' },
      ]
    },
    answer: { how: 'events', gather: 0.5, limit: 10, old: 'show', own: true },
    wrong: [{ how: 'events', gather: 0.5, limit: 5, old: 'main', own: true }, { how: 'events', gather: 0.5, old: 'show', own: false }, { how: 'timer', every: 1, old: 'show', own: true }, { how: 'events', gather: 0, old: 'show', own: true }, { how: 'events', gather: 0.5, limit: 5, old: 'hide', own: true }, { how: 'view', own: true }],
    questions: [
      { kind: 'choice', ask: 'An author changes the blurb of her book, saves it, and sees the old text. She saves it again. What should you change?', options: [{ text: 'Make the updater ten times faster', why: 'It narrows the gap, but she can still beat it, and one slow day brings the problem back.' }, { text: 'Show her the version she saved, read from where it was saved', right: true, why: 'Yes. Only she needs it at once. Everyone else can wait for the read tables.' }, { text: 'Make saving wait until every read table is updated', why: 'Then one slow read table stops people saving. That ties the two sides together again.' }] },
      { kind: 'number', ask: 'An updater was down for 60 seconds while 200 changes a second arrived. It can apply 1,200 a second. How long until it has caught up?', unit: 's', answer: 12, within: 0.1, right: 'Right. 12,000 are waiting, and it gains 1,200 − 200 = 1,000 on them each second.', wrong: 'Work out how many are waiting. New ones keep arriving, so it only gains the difference between the two rates.' },
      { kind: 'choice', ask: 'Which of these needs separate read tables least?', options: [{ text: 'A search page over ten million books, updated hourly', why: 'Searching and storing want very different shapes, and hourly is a generous limit.' }, { text: 'A dashboard that sums a year of sales on every refresh', why: 'That’s the same trouble the chart had.' }, { text: 'A staff form that lists 200 suppliers and edits them', right: true, why: 'Yes. One table does both jobs. A second copy would only add a way to be wrong.' }] },
      { kind: 'choice', ask: 'The read tables have been wrong since a bug last Tuesday. What makes this easy to repair?', options: [{ text: 'The truth is elsewhere, so you can empty them and build them again', right: true, why: 'Yes. Build the new ones beside the old, then switch. With event sourcing you’d replay the events.' }, { text: 'Taking a backup of the read tables every night', why: 'You’d restore Monday’s copy and still have to add everything since.' }, { text: 'Letting staff edit the read tables', why: 'Then the two sides disagree and nobody knows which one is right.' }] },
    ],
    model: 'Sales are written to the main database, which checks stock and takes the money. An updater copies each sale into read tables, half a second at a time. The chart page reads only those.\n\nThe chart may be 2 seconds behind. If the updater stops, we show the old chart with its time and page someone. **We never send chart readers to the main database.**\n\n“My orders” is different: a buyer must see what they just bought, so it reads the main database.\n\nThe price is a second copy, a process that can stop, and a number to watch: how far behind it is.',
    checklist: ['Gives a limit in seconds, page by page', 'Says what people see when the limit is broken', 'Makes sure people see their own changes', 'Says how the read side is rebuilt'],
    compare: { head: ['Way to build the page', 'Good for', 'Watch out for'], rows: [['Ask the main tables each time', 'Small data, exact answers', 'Every look costs the full sum'], ['Rebuild a stored result on a timer', 'Reports, daily or hourly pages', 'Always as old as the timer, plus the time it takes'], ['Update read tables from each change', 'Busy pages that must stay fresh', 'One more process, and a gap when it stops']] },
  },
}
export default lab
