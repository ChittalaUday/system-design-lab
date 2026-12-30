import { clamp, num, run, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// The orders table, cut into pieces that live on several machines. One tick is a minute.
// A machine does 1,000 units of work a second and its disk holds 500 GB. The table is 1,200 GB.
// Each second: 150 new orders (5 units each), 1,200 "my orders" pages (1 unit on each machine asked) and 3 reports on
// yesterday (100 units of reading, shared out, and 3 units for every piece opened). A sale takes orders and pages to 1.4 times that in an hour.
// The partner site is one account: 150 orders a second and 250 looks at its own list, all under one reader number. It gets there in half an hour.
// Its key can carry a small number, 1 to k, which sends its rows to k neighbouring pieces. Each look then has to ask all k. A copy costs both machines 1 unit for every MB, and new orders for a
// piece on the move are written twice. Pieces move one at a time, from the busiest machine to the quietest, whenever that helps.
const CAP = 1000, DISK = 500, ALL = 1200, ORDERS = 150, PAGES = 1200, REPORTS = 3, LOOKS = 250, SLOTS = 8
const LAND: [string, number][] = [['UK', 0.48], ['NL', 0.16], ['DE', 0.12], ['FR', 0.09], ['IE', 0.08], ['BE', 0.07]]
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
type C = { key: string; pieces: number; spread: number; machines: number; speed: number }
interface Move { p: number; to: number; gb: number }
interface S { key: string; n: number; at: number[]; move: Move | null; partner: number; sale: number; wob: number; d: number[]; lost: number; rate: number; wait: number; moved: number }
const count = (c: C) => c.key === 'country' ? LAND.length : c.key === 'month' ? 12 : c.pieces
const place = (n: number, m: number) => Array.from({ length: n }, (_, i) => i % m)
const share = (key: string, p: number, n: number) => key === 'country' ? LAND[p][1] : 1 / n
const label = (key: string, p: number, n: number) => key === 'country' ? LAND[p][0] : key === 'month' ? MONTH[p] : `${p + 1} of ${n}`
/** The settings can change while the clock is stopped, so everything that reads the layout goes through here. */
const fit = (s: S, c: C): S => s.key === c.key && s.n === count(c) ? s : { ...s, key: c.key, n: count(c), at: place(count(c), c.machines), move: null }
const heavy = (key: string, p: number, n: number, k: number) => key === 'country' ? p === 0 : key === 'month' ? p === n - 1 : p < k
/** Work a piece brings each second. Orders and the rest are apart, because orders are written twice during a move. */
function work(s: S, c: C, p: number) {
  const sh = share(s.key, p, s.n), up = 1 + s.sale / 150, k = s.key === 'reader' ? Math.min(c.spread, s.n) : 1, hot = heavy(s.key, p, s.n, k) ? s.partner / 30 : 0
  const last = s.key === 'month', orders = (last ? (p === s.n - 1 ? 1 : 0) : sh) * ORDERS * up * 5 + hot * ORDERS * 5 / k
  const pages = last ? 0 : sh * PAGES * up + hot * LOOKS, report = last ? (p === s.n - 1 ? REPORTS * 103 : 0) : REPORTS * (100 * sh + 3)
  return { orders, all: orders + pages + report }
}
/** Work on each machine, with or without the cost of the copy in progress. */
function loads(s: S, c: C, copy = true) {
  const d: number[] = Array(SLOTS).fill(0), up = 1 + s.sale / 150
  s.at.forEach((m, p) => { d[m] += work(s, c, p).all })
  if (s.key === 'month') for (const m of new Set(s.at)) d[m] += PAGES * up + s.partner / 30 * LOOKS
  if (copy && s.move) { d[s.at[s.move.p]] += c.speed; d[s.move.to] += c.speed + work(s, c, s.move.p).orders }
  return d.map(x => x * s.wob)
}
const alive = (s: S, c: C) => Array.from({ length: SLOTS }, (_, i) => i).filter(i => i < c.machines || s.at.includes(i))
const busiest = (s: S) => Math.max(...s.d) / CAP * 100
const gbs = (s: S) => Array.from({ length: SLOTS }, (_, m) => sum(s.at.map((x, p) => x === m ? share(s.key, p, s.n) * ALL : 0)))
function choose(s: S, c: C): Move | null {
  const d = loads(s, c, false), on = Array.from({ length: c.machines }, (_, i) => i), to = on.reduce((a, b) => d[b] < d[a] ? b : a)
  const closing = s.at.findIndex(m => m >= c.machines); if (closing >= 0) return { p: closing, to, gb: 0 }
  for (const from of on.sort((a, b) => d[b] - d[a])) {
    let best = -1, top = d[from] - 25
    s.at.forEach((m, p) => { if (m !== from) return; const w = work(s, c, p).all, after = Math.max(d[from] - w, d[to] + w); if (after < top) { top = after; best = p } })
    if (best >= 0) return { p: best, to, gb: 0 }
  }
  return null
}
/** Reads the machines as they are now: how busy, what was turned away and how long a page takes. */
function measure(s: S, c: C) {
  s.d = loads(s, c)
  const over = (m: number) => s.d[m] > CAP ? 1 - CAP / s.d[m] : 0, slow = (m: number) => Math.min(500, 4 / Math.max(0.008, 1 - s.d[m] / CAP))
  s.rate = sum(s.at.map((m, p) => work(s, c, p).orders / 5 * over(m)))
  const pages = s.at.map((m, p) => ({ m, w: share(s.key, p, s.n) }))
  s.wait = s.key === 'month' ? Math.max(...s.at.map(slow)) : sum(pages.map(x => x.w * slow(x.m)))
}
function step(s0: S, c: C, rnd: () => number): S {
  const s = fit(s0, c)
  s.wob = 0.98 + rnd() * 0.04
  if (s.sale && s.sale < 60) s.sale++
  if (s.partner && s.partner < 30) s.partner++
  if (s.move) { s.move.gb += c.speed * 0.06; if (s.move.gb >= share(s.key, s.move.p, s.n) * ALL) { s.moved += share(s.key, s.move.p, s.n) * ALL; s.at[s.move.p] = s.move.to; s.move = null } }
  if (!s.move) s.move = choose(s, c)
  measure(s, c)
  s.lost += s.rate * 60
  return s
}
function view(s0: S, c: C): Scene {
  const s = fit(s0, c), d = s === s0 ? s.d : loads(s, c), on = alive(s, c), x = (m: number) => 50 + 88 * m, few = s.n <= 12, gb = gbs(s), size = s.n <= 24 ? 24 : s.n <= 48 ? 18 : 15, max = few ? 9 : 4 * Math.floor(200 / size)
  const k = Math.min(c.spread, s.n), cells = (m: number) => {
    const mine = s.at.flatMap((o, p) => o === m ? [p] : [])
    const all = mine.map(p => ({ t: few ? label(s.key, p, s.n) : undefined, tone: (s.move?.p === p ? 'warn' : s.partner > 0 && heavy(s.key, p, s.n, k) ? 'bad' : 'info') as Tone, solid: !few }))
    return all.length > max ? [...all.slice(0, max - 1), { t: few ? `+${all.length - max + 1}` : '+', tone: 'dim' as Tone }] : all
  }
  const asks = s.key === 'month' ? `all ${new Set(s.at).size} machines` : '1 machine', pc = (m: number) => Math.round(d[m] / CAP * 100)
  return {
    h: 520,
    nodes: [
      ...on.map(m => ({ id: `m${m}`, kind: 'db' as const, x: x(m), y: 62, name: `No. ${m + 1}`, sub: `${pc(m)}% busy`, fill: clamp(d[m] / CAP, 0, 1), tone: (pc(m) > 100 ? 'bad' : pc(m) > 85 ? 'warn' : 'plain') as Tone })),
      ...(c.machines < SLOTS && !on.includes(c.machines) ? [{ id: 'add', kind: 'box' as const, x: x(c.machines), y: 62, name: 'Add one', tone: 'dim' as Tone, act: 'add' }] : []),
    ],
    links: s.move ? [{ from: `m${s.at[s.move.p]}`, to: `m${s.move.to}`, tone: 'warn', bend: -30, dash: true }] : [],
    dots: s.move ? [{ id: 'cp', from: `m${s.at[s.move.p]}`, to: `m${s.move.to}`, p: clamp(s.move.gb / (share(s.key, s.move.p, s.n) * ALL), 0, 1), tone: 'warn' }] : [],
    grids: on.filter(m => s.at.includes(m)).map(m => few ? { id: `g${m}`, x: x(m) - 38, y: 132, cols: 1, size: 21, wide: 76, cells: cells(m) } : { id: `g${m}`, x: x(m) - 36, y: 132, cols: 4, size, wide: 18, cells: cells(m) }),
    texts: [{ id: 'cap', x: 14, y: 346, t: `${s.n} pieces of the table. ${s.move ? `Amber: being copied from no. ${s.at[s.move.p] + 1} to no. ${s.move.to + 1}, ${Math.round(100 * s.move.gb / (share(s.key, s.move.p, s.n) * ALL))}% done.` : 'Nothing is being copied.'}${s.partner > 0 ? ' Red: holds the partner’s orders.' : ''}` }],
    tables: [{ id: 'q', x: 14, y: 390, w: 430, title: 'Who has to answer', cols: ['Question', 'A second', 'Asks'], rows: [['Save an order', num(ORDERS * (1 + s.sale / 150) + s.partner / 30 * ORDERS), '1 machine'], ['One reader’s orders', num(PAGES * (1 + s.sale / 150)), asks], ['Partner’s orders', num(s.partner / 30 * LOOKS), s.key === 'reader' && k > 1 ? `${k} pieces` : asks], ['Yesterday’s orders', REPORTS, s.key === 'month' ? '1 piece' : `all ${s.n} pieces`]], marks: { ...(s.key === 'month' ? { '1,2': 'bad' as Tone } : {}), ...(s.key === 'reader' && k > 1 && s.partner ? { '2,2': 'warn' as Tone } : {}), ...(s.n > 48 ? { '3,2': 'warn' as Tone } : {}) } }],
    bars: [{ id: 'gb', x: 470, y: 390, w: 236, title: 'Disk, of 500 GB', max: DISK, items: [['Fullest', Math.max(...gb)] as const, ['Emptiest', Math.min(...on.map(m => gb[m]))] as const].map(([name, v]) => ({ name, v: Math.min(v, DISK), text: `${num(v)} GB`, tone: v > DISK ? 'bad' as Tone : 'info' as Tone })) }],
  }
}
const calm = (s: S, top = 100) => busiest(s) < top && s.rate === 0
const lab: Lab<S, C> = {
  dt: 1, unit: 'min', ms: 130,
  cfg: { key: 'country', pieces: 24, spread: 1, machines: 4, speed: 100 },
  controls: [
    { id: 'key', label: 'Split the orders by', kind: 'choice', options: [{ value: 'country', label: 'Country' }, { value: 'month', label: 'Month' }, { value: 'reader', label: 'Reader' }], note: 'Changing this lays the table out afresh' },
    { id: 'machines', label: 'Machines', kind: 'number', min: 2, max: SLOTS },
    { id: 'pieces', label: 'Pieces', kind: 'choice', options: ['4', '12', '24', '48', '96'].map(v => ({ value: v, label: v })), when: c => c.key === 'reader', note: 'Each reader’s number is hashed to one of these. Changing it lays the table out afresh' },
    { id: 'spread', label: 'Spread the partner’s orders over', kind: 'number', min: 1, max: 8, unit: 'pieces', when: c => c.key === 'reader' },
    { id: 'speed', label: 'Copy pieces at', kind: 'number', min: 25, max: 400, step: 25, unit: 'MB/s' },
  ],
  init: c => { const s: S = { key: c.key, n: count(c), at: place(count(c), c.machines), move: null, partner: 0, sale: 0, wob: 1, d: [], lost: 0, rate: 0, wait: 0, moved: 0 }; measure(s, c); return s },
  step, view,
  actions: [
    { id: 'partner', label: 'The partner site opens', tone: 'bad', when: s => !s.partner, run: s => { s.partner = 1 } },
    { id: 'leave', label: 'The partner stops', when: s => s.partner > 0, run: s => { s.partner = 0 } },
    { id: 'sale', label: 'Start a sale', tone: 'bad', when: s => !s.sale, run: s => { s.sale = 1 } },
    { id: 'add', label: 'Add a machine', hidden: true, when: (_s, c) => c.machines < SLOTS, run: (_s, c) => { c.machines++ } },
  ],
  say: (s0, c) => {
    const s = fit(s0, c), d = s === s0 ? s.d : loads(s, c), hot = d.indexOf(Math.max(...d)), top = Math.max(...d) > CAP
    if (s.key === 'month') return `Every new order goes to December, and a reader’s own orders could be in any month, so that page asks ${new Set(s.at).size} machines.`
    if (top && s.key === 'country') return 'The UK is almost half of the shop, and a country can’t be cut in two. Its machine is too busy.'
    if (top && s.move && loads(s, c, false)[hot] <= CAP) return `Machine ${hot + 1} could manage its readers. Copying a piece as well is too much for it.`
    if (top && s.partner && c.spread === 1) return `Every order from the partner has the same reader number, so all of them land on machine ${hot + 1}.`
    if (top) return `Machine ${hot + 1} has more work than it can do, and is turning orders away.`
    if (!s.at.includes(c.machines - 1) && !s.move) return choose(s, c) ? `Machine ${c.machines} has been added and is empty. Pieces will move to it one at a time.` : `Machine ${c.machines} is empty. No piece is small enough for a move to help.`
    if (s.move) return `Piece ${label(s.key, s.move.p, s.n)} is being copied. Its old machine keeps answering until the copy is complete.`
    return 'Each machine has a fair share, and a reader’s orders are all in one place.'
  },
  readouts: s => [
    { name: 'Busiest machine', value: `${num(busiest(s))}%`, tone: busiest(s) > 100 ? 'bad' : busiest(s) > 85 ? 'warn' : 'plain' }, { name: 'Orders turned away', value: num(s.lost), tone: s.lost ? 'bad' : 'plain' },
    { name: '“My orders” takes', value: s.wait >= 499 ? 'over 500 ms' : `${num(s.wait)} ms`, tone: s.wait > 40 ? 'bad' : 'plain' }, { name: 'Copied so far', value: `${num(s.moved)} GB` },
  ],
  charts: [
    { title: 'How busy', unit: '%', floor: 100, limit: { value: 100, label: 'Full' }, series: [{ name: 'Busiest', get: busiest }, { name: 'Average', get: (s, c) => sum(s.d) / CAP / alive(s, c).length * 100 }] },
    { title: 'Orders turned away', unit: '/s', floor: 20, series: [{ name: 'Orders', get: s => s.rate }] },
  ],
  missions: {
    explore: {
      title: 'Three ways to cut one table', say: 'The orders fill 1,200 GB and a disk holds 500, so the table has to live on several machines. Theo has split it **by country**, which sounds natural. Try all three ways, and watch which machine suffers.',
      tasks: [{ text: 'Give the country split 6 machines, and see one still too busy', done: h => h.held(8, (s, c) => c.key === 'country' && c.machines >= 6 && busiest(s) > 100) }, { text: 'Split by month and overload every machine', done: h => h.held(4, (s, c) => s.key === 'month' && s.d.slice(0, c.machines).every(d => d > CAP)) }, { text: 'Find a split that turns nobody away for 15 minutes', done: h => h.held(15, s => calm(s)) }],
      hints: ['Press play. The bars inside the machines show how much work each one has.', 'With months, look at the table below: who has to answer when a reader opens their orders?', 'Set the machines to 6 with the country split and wait. Then choose Month, then Reader.'],
      learned: 'A good key does two jobs. It gives every machine an equal share, and it keeps together what is asked for together.',
      solve: [['wait', 4], ['set', { machines: 6 }], ['wait', 22], ['set', { key: 'month' }], ['wait', 12], ['set', { machines: 4 }], ['set', { key: 'reader' }], ['wait', 20]],
    },
    simulate: {
      title: 'How many pieces?', say: 'The table is split by reader now, into 12 pieces on 4 machines. A sale has begun and will reach its peak in an hour. **You may use 5 machines, and no more.** Keep the busiest under 75%.',
      setup: { cfg: { key: 'reader', pieces: 12, machines: 4 }, script: [['do', 'sale'], ['wait', 5]] },
      tasks: [{ text: 'Add a fifth machine, let the copying end, and see some machines still hold 3 of the 12 pieces', done: h => h.held(5, (s, c) => c.machines === 5 && s.n === 12 && s.at.includes(4) && !s.move) }, { text: 'At the peak, keep the busiest machine under 75% for 20 minutes, with 5 machines', done: h => h.held(20, (s, c) => s.sale >= 60 && c.machines <= 5 && busiest(s) < 75) }],
      hints: ['Four machines have 3 pieces each. Divide 12 by 5: somebody still has 3.', 'A machine’s load is its number of pieces times the size of one. Smaller pieces can be shared more evenly.', 'With 96, look at how much work the reports do: they open every piece. Try 24 or 48.'],
      learned: 'Cut the table into many more pieces than you have machines, and then move whole pieces. Too few can’t be shared evenly, and too many make every wide question expensive.',
      solve: [['set', { machines: 5 }], ['wait', 45], ['set', { pieces: 24 }], ['wait', 50]],
    },
    break: {
      title: 'One customer, one machine', say: 'A news site starts selling The Salt Orchard through **a single Inkwell account**. That’s one reader number, with as many orders as everybody else together. Hashing spreads the readers. See what it does for this one.',
      setup: { cfg: { key: 'reader', pieces: 24, machines: 4, speed: 100 }, script: [['wait', 5]] },
      tasks: [{ text: 'Let one account overload a machine', done: h => h.ever(s => s.partner > 0 && busiest(s) > 100) }, { text: 'Go to 7 machines, wait for the copying to end, and see one still overloaded', done: h => h.held(5, (s, c) => s.partner >= 30 && c.machines >= 7 && c.spread === 1 && !s.move && busiest(s) > 100) }, { text: 'Without the partner, turn orders away only by copying', done: h => h.ever((s, c) => !s.partner && !!s.move && s.rate > 0 && Math.max(...loads(s, c, false)) < CAP) }],
      hints: ['Open the partner site and press play. Which machine turns red?', 'Pieces move off the hot machine until only the red one is left on it. Copy faster if you’re impatient.', 'For the last one, stop the partner. Use 4 machines, start a sale and wait for its peak. Then copy at 400 MB/s and add a machine.'],
      learned: 'A key is the smallest thing you can move. If one key is more than one machine can take, no number of machines helps. Moving data is work too, and the busiest machine has to do it.',
      solve: [['do', 'partner'], ['wait', 8], ['set', { speed: 300 }], ['set', { machines: 7 }], ['wait', 60], ['do', 'leave'], ['set', { machines: 4 }], ['set', { speed: 400 }], ['wait', 12], ['do', 'sale'], ['wait', 60], ['set', { machines: 5 }], ['wait', 4]],
    },
    fix: {
      title: 'Cool the hot machine', say: 'The partner is open and one machine is melting. The partner’s orders can be **spread over several pieces**, by adding a small number to its key. Then its own list has to be collected from all of them.',
      setup: { cfg: { key: 'reader', pieces: 24, machines: 5, speed: 400 }, script: [['do', 'partner'], ['wait', 12]] },
      tasks: [{ text: 'Turn nobody away for 15 minutes, with the partner open', done: h => h.held(15, s => s.partner >= 30 && calm(s)) }, { text: 'Start the sale, and keep the busiest machine under 90% for 20 minutes at its peak', done: h => h.held(20, (s, c) => s.partner > 0 && s.sale >= 60 && c.machines <= 8 && calm(s, 90)) }, { text: 'Do it with 7 machines or fewer', done: h => h.held(20, (s, c) => s.partner > 0 && s.sale >= 60 && c.machines <= 7 && calm(s, 90)) }],
      hints: ['Try spreading over 8 first and look at the average line. What became more expensive?', 'Each look at the partner’s list asks every piece it’s spread over: 250 a second, times the number of pieces.', 'Spread over 3 or 4, use 7 machines, and copy at 100 MB/s.'],
      learned: 'Splitting a hot key moves the cost from writing to reading. Do it only for the few keys that need it, and only as far as they need it.',
      solve: [['set', { speed: 100 }], ['set', { spread: 4 }], ['set', { machines: 7 }], ['wait', 60], ['do', 'sale'], ['wait', 90]],
    },
  },
  prove: {
    title: 'Lay out the orders table', say: 'Choose the layout for next year. The tests **open the partner site**, start a sale, and **add one more machine** on the way up. You may begin with 6 machines, so the shop will end with 7.',
    start: { key: 'reader', pieces: 12, spread: 1, machines: 6, speed: 400 }, hints: ['Which key keeps one reader’s orders together and gives every machine a share?', 'One account is as large as all the others together. Spread it a little, because each extra piece costs reads.', 'The added machine must be able to take something, and copying mustn’t push a busy machine over the edge. Try 24 or 48 pieces and about 100 MB/s.'],
    checks: c => {
      const runs = [1, 2].map(k => run(lab, c, 220, [[10, 'partner'], [70, 'sale'], [75, 'add']], k).slice(1)), all = runs.flat(), plain = runs.flatMap(r => r.filter(f => f.t <= 10)), peak = runs.flatMap(r => r.slice(-60)), rest = runs.flatMap(r => r.filter(f => f.t > 10))
      const top = (fs: typeof all) => Math.max(...fs.map(f => busiest(f.s))), gone = Math.max(...runs.map(r => r.at(-1)!.s.lost)), first = Math.max(...runs.map(r => r[9].s.lost)), wait = Math.max(...peak.map(f => f.s.wait)), disk = Math.max(...all.map(f => Math.max(...gbs(f.s)))), n = all.at(-1)!.c.machines
      return [
        { name: 'It fits', pass: disk <= DISK, got: `The fullest disk holds ${num(disk)} GB`, want: '500 GB at most' },
        { name: 'An ordinary morning', pass: !first && top(plain) <= 90, got: `The busiest machine is at ${num(top(plain))}%`, want: 'under 90%' },
        { name: 'The partner, the sale and the copying', pass: gone - first < 650, got: gone - first >= 1 ? `${num(gone - first)} orders turned away, busiest at ${num(top(rest))}%` : `Nobody turned away, busiest at ${num(top(rest))}%`, want: 'fewer than 1 order in 5,000 turned away' },
        { name: 'Opening “my orders” at the peak', pass: wait <= 40, got: wait >= 499 ? 'Over 500 ms' : `${num(wait)} ms`, want: '40 ms or less' },
        { name: 'The bill', pass: n <= 7, got: `${n} machines at the end`, want: '7 at most' },
      ]
    },
    answer: { key: 'reader', pieces: 24, spread: 4, machines: 6, speed: 100 },
    wrong: [{ key: 'country', machines: 6, speed: 100 }, { key: 'month', machines: 6, speed: 100 }, { pieces: 24, spread: 1, machines: 6, speed: 100 }, { pieces: 24, spread: 8, machines: 6, speed: 100 }, { pieces: 24, spread: 4, machines: 6, speed: 400 }, { pieces: 4, spread: 4, machines: 6, speed: 100 }],
    questions: [
      { kind: 'choice', ask: 'A chat app stores messages. People open one conversation at a time and read its latest messages. Which key suits it?', options: [{ text: 'The date of the message', why: 'Every new message would go to today’s machine, and a long conversation would be scattered over many.' }, { text: 'The conversation', right: true, why: 'Yes. One screen asks one machine, and there are many conversations to share out. A very large group may still need splitting.' }, { text: 'The sender', why: 'Opening a conversation would mean asking the machine of everyone who has written in it.' }] },
      { kind: 'number', ask: '60 equal pieces sit on 5 machines, 12 on each. You add a sixth machine and move as few pieces as you can to make it even. How many move?', unit: 'pieces', answer: 10, within: 0, right: 'Right. 60 ÷ 6 is 10, and each old machine gives up 2.', wrong: 'How many should each machine have when there are six? The new one starts with none.' },
      { kind: 'choice', ask: 'Orders are split by reader. Mara’s report needs yesterday’s orders for one title. What happens?', options: [{ text: 'It asks every machine and adds up the answers', right: true, why: 'Yes. The key says nothing about titles or dates. It’s fine for a few reports, and too dear for a page that everybody opens.' }, { text: 'It asks the machine that holds the title', why: 'No machine holds a title. Orders for one book are spread among all its readers.' }, { text: 'It can’t be answered', why: 'It can. It costs more, because nobody knows in advance which machine has the rows.' }] },
      { kind: 'order', ask: 'Put the steps of moving a piece to another machine in order.', items: ['Send new writes to both the old machine and the new one', 'Copy the existing rows', 'Compare the two copies', 'Send readers to the new machine', 'Delete the old copy'], right: 'Right. The old copy goes last, so you can turn back at any point before that.', wrong: 'Writes made during the copy mustn’t be missed, and nobody should read from the new copy before it has been checked.' },
    ],
    model: 'We split orders by reader, hashed into 24 pieces, and start with 6 machines. “My orders” asks one machine. The daily report asks all of them, and three a second is fine.\n\nThe partner’s account is spread over 4 pieces. Nobody else pays for that. Pieces move at 100 MB/s, which is slow enough for the busiest machine to keep serving.\n\n**What we turned down:** country, because the UK alone is too big, and month, because all the new orders land in one place.',
    checklist: ['Says which questions go to one machine and which go to all', 'Has more pieces than machines, and says why not thousands', 'Deals with one very large customer', 'Says what moving data costs while the shop is open'],
    compare: { head: ['Split by', 'Good for', 'Watch out for'], rows: [['List (country)', 'Laws about where data lives', 'Shares are never equal'], ['Range (month)', 'Reports, deleting old data', 'All new rows go to one place'], ['Hash (reader)', 'Even shares, one owner’s data together', 'Searching a range asks everybody'], ['Composite', 'One very large owner, or two needs at once', 'Reads have to collect the parts']] },
  },
}
export default lab
