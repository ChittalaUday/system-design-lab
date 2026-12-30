import { clamp, num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// Four tables, two databases. Rates are for today’s shop; “size” multiplies them.
// SQL: one server takes every write. A read costs 0.1 ms of one core and a write 0.4 ms. All writes also go through one log, which takes 20,000 a second however many cores there are.
// NoSQL: 8 cores a node, and the load spreads evenly. A read costs 0.1 ms. A write costs 0.2 ms on each of 3 copies. A transaction doubles that.
// Without a transaction, an order in NoSQL is two writes 20 ms apart, and the stock it read may be 0.1 s old. In SQL it’s one transaction.
// A month’s report covers 12,000 orders at today’s size. SQL joins 400,000 rows a second on one core. From NoSQL the shop fetches 20,000 a second and joins them itself.
// Money per month: a SQL server costs £40 × cores^1.25 (big machines cost more per core), a NoSQL node £450. Readers give up after 2 seconds.
const TICK = 0.1, LOG = 20000, PATIENCE = 2, NODE = 8, STOCK = 200, CROWD = 400, SEC = 10
const T = [{ id: 'clicks', name: 'Clicks', r: 0, w: 400, note: 'Add only, never joined' }, { id: 'baskets', name: 'Baskets', r: 100, w: 50, note: 'One at a time, by reader' }, { id: 'reviews', name: 'Reviews', r: 200, w: 1, note: 'By book, fields vary' }, { id: 'orders', name: 'Orders and stock', r: 5, w: 5, note: 'Two changes that must agree' }] as const
type C = { size: number; cores: string; nodes: number; clicks: string; baskets: string; reviews: string; orders: string; tx: boolean }
interface Load { rho: number; back: number; lost: number }
interface S { sql: Load; no: Load; hist: { lost: number; sql: number; no: number }[]; sale: { came: number; stock: number; seen: number; where: string } | null; half: number; undone: number; report: { left: number; took: number; done: boolean; where: string } | null }
const on = (c: C, id: string) => c[id as 'orders']
const any = (c: C, k: string) => T.some(t => on(c, t.id) === k)
const bill = (c: C) => (any(c, 'sql') ? 40 * (+c.cores) ** 1.25 : 0) + (any(c, 'no') ? 450 * c.nodes : 0)
const need = (c: C, k: string) => { // cores wanted, and writes a second
  const mine = T.filter(t => on(c, t.id) === k), w = sum(mine.map(t => t.w * (t.id === 'orders' ? 2 : 1))) * c.size
  const cores = sum(mine.map(t => c.size * (t.r * 0.0001 + t.w * (t.id === 'orders' ? 2 : 1) * (k === 'sql' ? 0.0004 : 0.0006 * (t.id === 'orders' && c.tx ? 2 : 1)))))
  return { cores, commits: sum(mine.map(t => t.w)) * c.size, w }
}
const oversold = (s: S) => Math.max(0, -(s.sale?.stock ?? 0))
const last = (s: S) => s.hist.slice(-SEC)
const lost = (s: S) => { const h = last(s); return h.length ? sum(h.map(x => x.lost)) / (h.length * TICK) : 0 }
const load = (s: S, k: 'sql' | 'no') => { const h = last(s); return h.length ? sum(h.map(x => x[k])) / h.length : 0 }
const wait = (l: Load, base: number) => base / (1 - Math.min(l.rho, 0.98)) + l.back * 1000
const slow = (s: S, c: C) => Math.max(any(c, 'sql') ? wait(s.sql, 2) : 0, any(c, 'no') ? wait(s.no, 3) : 0)

function step(s: S, c: C, rnd: () => number) {
  const go = (k: 'sql' | 'no', l: Load, cap: number, extra: number) => {
    const d = need(c, k), ops = sum(T.filter(t => on(c, t.id) === k).map(t => t.r + t.w)) * c.size * TICK, jig = ops ? poisson(ops, rnd) / ops : 0
    l.rho = Math.max((d.cores * jig + extra) / cap, k === 'sql' ? (d.commits * jig) / LOG : 0)
    l.back = clamp((l.rho < 1 ? l.back * 0.9 : l.back) + (l.rho - 1) * TICK, 0, PATIENCE); // once there’s room, those who waited longest have left
     l.lost = l.back >= PATIENCE - 1e-9 && l.rho > 1 ? ops * (1 - 1 / l.rho) : 0
  }
  const R = s.report && !s.report.done ? s.report : null
  go('sql', s.sql, +c.cores, R?.where === 'sql' ? 1 : 0); go('no', s.no, c.nodes * NODE, R?.where === 'no' ? 2 : 0)
  if (R) { R.took += TICK; R.left -= (R.where === 'sql' ? 4e5 : 2e4) * TICK * clamp((R.where === 'sql' ? +c.cores : c.nodes * NODE) - need(c, R.where).cores, 0.1, 1); if (R.left <= 0) R.done = true }
  if (s.sale && s.sale.came < CROWD) {
    const n = Math.min(CROWD - s.sale.came, poisson(200 * TICK, rnd)), safe = c.orders === 'sql' || c.tx, was = s.sale.stock
    s.sale.came += n
    s.sale.stock -= safe ? Math.min(n, Math.max(0, was)) : s.sale.seen > 0 ? n : 0 // unsafe: everyone who read a number above zero gets a book
    s.sale.seen = safe ? s.sale.stock : was
  }
  s.hist = [...s.hist.slice(-(SEC - 1)), { lost: s.sql.lost + s.no.lost, sql: s.sql.rho, no: s.no.rho }]
}
const tone = (r: number): Tone => (r > 0.97 ? 'bad' : r > 0.8 ? 'warn' : 'info')
const reportText = (s: S) => (!s.report ? 'not run' : s.report.done ? `${num(s.report.took, 1)} s` : `${num(s.report.took, 0)} s so far`)
function view(s: S, c: C): Scene {
  const a = load(s, 'sql'), b = load(s, 'no'), d = need(c, 'sql'), logBusy = d.commits / LOG, cpu = d.cores / +c.cores, hasSql = any(c, 'sql'), hasNo = any(c, 'no')
  const marks: Record<string, Tone> = {}
  T.forEach((t, i) => { marks[`${i},1`] = on(c, t.id) === 'sql' ? 'info' : 'ok' })
  if (oversold(s) || s.half) marks['3,3'] = 'bad'
  return {
    nodes: [
      { id: 'w', kind: 'server', x: 80, y: 130, name: 'Shop', sub: `${num(c.size)} × today` },
      { id: 's', kind: 'db', x: 300, y: 72, name: 'SQL server', sub: hasSql ? `${c.cores} cores, ${Math.round(Math.min(a, 1) * 100)}% busy` : 'nothing here', fill: hasSql ? clamp(a, 0, 1) : 0, stack: Math.ceil(s.sql.back * 4), tone: hasSql ? tone(a) : 'dim' },
      { id: 'n', kind: 'cloud', x: 300, y: 200, name: 'NoSQL cluster', sub: hasNo ? `${c.nodes} nodes, ${Math.round(Math.min(b, 1) * 100)}% busy` : 'nothing here', fill: hasNo ? clamp(b, 0, 1) : 0, stack: Math.ceil(s.no.back * 4), tone: hasNo ? tone(b) : 'dim' },
    ],
    links: [{ from: 'w', to: 's', flow: hasSql ? clamp(d.cores / 3, 0.4, 3) : 0 }, { from: 'w', to: 'n', flow: hasNo ? clamp(need(c, 'no').cores / 8, 0.4, 3) : 0 }],
    bars: [{ id: 'use', x: 420, y: 42, w: 270, title: 'How full each part is', max: 1.25, limit: 1, items: [{ name: 'SQL: cores', v: hasSql ? cpu : 0, text: hasSql ? `${Math.round(cpu * 100)}%` : '', tone: tone(cpu) }, { name: 'SQL: the log', v: logBusy, text: hasSql ? `${Math.round(logBusy * 100)}%` : '', tone: tone(logBusy) }, { name: 'NoSQL: cores', v: hasNo ? need(c, 'no').cores / (c.nodes * NODE) : 0, text: hasNo ? `${Math.round((need(c, 'no').cores / (c.nodes * NODE)) * 100)}%` : '', tone: tone(need(c, 'no').cores / (c.nodes * NODE)) }] }],
    grids: hasNo ? [{ id: 'nodes', x: 420, y: 162, cols: 12, size: 22, title: 'NoSQL nodes', cells: Array.from({ length: c.nodes }, () => ({ solid: true, tone: tone(b) })) }] : [],
    tables: [{ id: 'tabs', x: 30, y: 300, w: 660, act: 'move', title: 'Click a table to move it to the other database', cols: ['Table', 'Kept in', 'Reads and writes each second', 'What it needs'], rows: T.map(t => [t.name, on(c, t.id) === 'sql' ? 'SQL' : 'NoSQL', `${num(t.r * c.size)} and ${num(t.w * c.size)}`, t.note]), marks }],
    texts: [{ id: 'sale', x: 30, y: 440, t: !s.sale ? 'Signed copies: not on sale yet' : `Signed copies: ${num(STOCK - s.sale.stock)} sold of ${STOCK}${oversold(s) ? `: ${num(oversold(s))} too many` : ''}`, size: 'md', tone: oversold(s) ? 'bad' : s.sale ? 'plain' : 'dim' }, { id: 'half', x: 690, y: 440, align: 'end', t: s.half ? `Half-finished orders: ${s.half}` : s.undone ? `Undone cleanly: ${s.undone}` : '', size: 'md', tone: s.half ? 'bad' : 'plain' }],
  }
}
const both = [{ value: 'sql', label: 'SQL' }, { value: 'no', label: 'NoSQL' }]
const fine = (s: S) => lost(s) === 0 && s.sql.back < 0.05 && s.no.back < 0.05
const lab: Lab<S, C> = {
  dt: TICK, ms: 110,
  cfg: { size: 1, cores: '8', nodes: 5, clicks: 'sql', baskets: 'sql', reviews: 'sql', orders: 'sql', tx: false },
  controls: [
    { id: 'size', label: 'Size of the shop', kind: 'number', min: 1, max: 100, unit: '× today' },
    { id: 'cores', label: 'SQL server', kind: 'choice', options: [4, 8, 16, 32, 64].map(n => ({ value: String(n), label: String(n) })), note: 'Cores in the one server that takes writes', when: c => any(c, 'sql') },
    { id: 'nodes', label: 'NoSQL nodes', kind: 'number', min: 3, max: 24, when: c => any(c, 'no') },
    ...T.map(t => ({ id: t.id, label: t.name, kind: 'choice' as const, options: both })),
    { id: 'tx', label: 'Use transactions in NoSQL', kind: 'toggle', note: 'For orders. Doubles the work of each write', when: c => c.orders === 'no' },
  ],
  init: () => ({ sql: { rho: 0, back: 0, lost: 0 }, no: { rho: 0, back: 0, lost: 0 }, hist: [], sale: null, half: 0, undone: 0, report: null }),
  step, view,
  actions: [
    { id: 'report', label: 'Run “sales by publisher”', when: s => !s.report || s.report.done, run: (s, c) => { s.report = { left: 12000 * c.size, took: 0, done: false, where: c.orders } } },
    { id: 'signed', label: 'Sell 200 signed copies', when: s => !s.sale || s.sale.came >= CROWD, run: (s, c) => { s.sale = { came: 0, stock: STOCK, seen: STOCK, where: c.orders } } },
    { id: 'crash', label: 'Crash a shop server', tone: 'bad', run: (s, c, rnd) => { const n = poisson((5 * c.size * 0.02) / 4, rnd); if (c.orders === 'sql' || c.tx) s.undone += n; else s.half += n } }, // one server in four, and the orders it was half way through
    { id: 'move', label: 'Move a table', hidden: true, run: (_s, c, _r, a) => { const id = T[+a].id as 'orders'; c[id] = c[id] === 'sql' ? 'no' : 'sql' } },
  ],
  say: (s, c) => lost(s) > 0 ? (s.sql.lost > 0 ? (need(c, 'sql').commits > LOG ? 'Every write goes through one log on one server, and the log is full. More cores don’t help.' : 'The SQL server has run out of cores.') : 'The NoSQL cluster is full. It needs more nodes.') : oversold(s) ? 'The last copies were sold more than once: each reader’s page read a stock number that was already out of date.' : s.half ? 'Some orders took money and never touched the stock, or the other way round.' : s.report && !s.report.done && s.report.where === 'no' ? 'The shop is fetching a month of orders and matching them to publishers by itself.' : need(c, 'sql').commits > LOG ? 'These tables write more each second than one log can take. A queue is forming.' : c.size < 10 ? 'At this size, either database would be nearly idle.' : 'Everything is being answered.',
  readouts: (s, c) => [{ name: 'Turned away', value: `${num(lost(s))}/s`, tone: lost(s) ? 'bad' : 'plain' }, { name: 'A typical answer', value: `${num(slow(s, c))} ms`, tone: slow(s, c) > 100 ? 'bad' : 'plain' }, { name: 'Sold twice', value: num(oversold(s)), tone: oversold(s) ? 'bad' : 'plain' }, { name: 'Report', value: reportText(s), tone: s.report && s.report.took > 5 ? 'bad' : 'plain' }, { name: 'Monthly bill', value: `£${num(bill(c))}` }],
  charts: [
    { title: 'Turned away', unit: '/s', floor: 100, series: [{ name: 'Requests', get: lost }] },
    { title: 'How busy', unit: '%', floor: 100, series: [{ name: 'SQL', get: s => Math.round(load(s, 'sql') * 100) }, { name: 'NoSQL', get: s => Math.round(load(s, 'no') * 100) }] },
  ],
  missions: {
    explore: {
      title: 'Move a table, and see what moves with it', say: 'Theo has read that NoSQL is faster. At today’s size, four tables keep one small SQL server about 3% busy. **Move things, grow the shop, run Mara’s report** and see what changes.',
      setup: { script: [['wait', 10]] },
      tasks: [{ text: 'Grow the shop until the SQL server is over 80% busy', done: h => h.ever(s => load(s, 'sql') > 0.8) }, { text: 'Bring it back under 40% by moving one table', done: h => T.some(t => h.used(t.id) + h.used('move') > 0) && h.held(8, (s, c) => c.size >= 20 && any(c, 'sql') && any(c, 'no') && load(s, 'sql') < 0.4) }, { text: 'Finish the report in under 5 seconds', done: h => h.used('report') > 0 && !!h.s.report?.done && h.s.report.took < 5 && h.c.size >= 20 }],
      hints: ['Try 40 times today’s size.', 'Which table writes the most? Click its row to move it.', 'The report joins orders, books and publishers. Leave orders in SQL and press the button.'],
      learned: 'One table can make nearly all of the load. Find it before you move anything else.',
      solve: [['set', { size: 40 }], ['wait', 20], ['do', 'move', '0'], ['wait', 25], ['do', 'report'], ['wait', 25]],
    },
    simulate: {
      title: 'Grow to a hundred times today', say: 'The shop is **100 times** bigger, and everything is still in SQL. Try a larger server first. Then find a setup that turns nobody away for **£3,500 a month or less**.',
      setup: { cfg: { size: 100, cores: '16' } },
      tasks: [{ text: 'Buy the 64-core server and see requests turned away all the same', done: h => h.held(15, (s, c) => c.cores === '64' && lost(s) > 0) }, { text: 'Turn nobody away for 3 seconds', done: h => h.held(30, s => fine(s)) }, { text: 'Do that for £3,500 a month or less', done: h => h.held(30, (s, c) => fine(s) && bill(c) <= 3500) }],
      hints: ['Look at the three bars. Which one is over the line?', 'Clicks are 40,000 writes a second, and one log takes 20,000.', 'Move clicks to NoSQL with 4 or 5 nodes. What’s left in SQL needs about 6 cores.'],
      learned: 'A bigger server gives you more of everything except the part that can’t be split. When writes outgrow one machine, they have to be spread over several, and only the busiest table needs that.',
      solve: [['set', { cores: '64' }], ['wait', 45], ['do', 'move', '0'], ['set', { cores: '8' }], ['set', { nodes: 5 }], ['wait', 60]],
    },
    break: {
      title: 'Move everything, orders too', say: 'Theo wants one database, the new one, so orders and stock have moved as well. An order is now **two separate writes**: take one from stock, and save the order. Try a busy sale, a crash and the monthly report.',
      setup: { cfg: { size: 100, nodes: 6, clicks: 'no', baskets: 'no', reviews: 'no', orders: 'no' }, script: [['wait', 10]] },
      tasks: [{ text: 'Sell the same signed copies twice', done: h => oversold(h.s) > 0 }, { text: 'Leave at least 3 orders half-finished', done: h => h.s.half >= 3 }, { text: 'Wait more than 20 seconds for the report', done: h => !!h.s.report && h.s.report.took > 20 }],
      hints: ['200 signed copies, 400 readers, and each page reads a stock number that may be a moment old.', 'A server that crashes between the two writes leaves the first one behind. Crash more than one.', 'Start the report and let it run. Speed the clock up if you like.'],
      learned: 'The rules that SQL kept for you haven’t gone away. They’ve moved into the shop’s code, where a race or a crash can break them. The join moved too.',
      solve: [['do', 'signed'], ['wait', 30], ['do', 'crash'], ['do', 'crash'], ['do', 'crash'], ['do', 'crash'], ['do', 'report'], ['wait', 210]],
    },
    fix: {
      title: 'Put each table where its rules are kept', say: 'Same shop, same sale. First make the sale safe **without moving orders**. Then see whether that also helps Mara, who wants her report in under 5 seconds.',
      setup: { cfg: { size: 100, nodes: 6, clicks: 'no', baskets: 'no', reviews: 'no', orders: 'no' }, script: [['wait', 10]] },
      tasks: [{ text: 'Sell the signed copies once each, with orders still in NoSQL', done: h => h.c.orders === 'no' && h.c.tx && h.s.sale?.where === 'no' && h.s.sale.came >= CROWD && h.s.sale.stock === 0 }, { text: 'Finish the report in under 5 seconds, at full size', done: h => h.c.size === 100 && !!h.s.report?.done && h.s.report.took < 5 }, { text: 'Sell the signed copies again with nobody turned away, for £3,500 or less', done: h => h.used('signed') > 0 && h.c.size === 100 && bill(h.c) <= 3500 && h.s.sale?.where === 'sql' && h.s.sale.came >= CROWD && h.s.sale.stock === 0 && h.held(15, (s, c) => c.orders === 'sql' && fine(s)) }],
      hints: ['Many NoSQL databases offer transactions now. Switch them on before you start the sale.', 'A transaction protects the sale. It does nothing for a join over a month of orders.', 'Move orders back to SQL. A 4-core server is plenty for them.'],
      learned: 'Transactions exist on both sides now, so that alone needn’t decide it. Ask what the table needs most: rules, joins and new questions, or more writes than one machine can take.',
      solve: [['set', { tx: true }], ['do', 'signed'], ['wait', 35], ['set', { orders: 'sql' }], ['set', { cores: '4' }], ['do', 'report'], ['wait', 45], ['do', 'signed'], ['wait', 35]],
    },
  },
  prove: {
    title: 'Answer Priya: which table, and why?', say: 'Plan for **100 times** today. The tests run a busy minute, sell the signed copies, crash shop servers and time the report. You have **£3,500 a month**.',
    start: { size: 100, cores: '64' }, hints: ['Find the one bar that can’t be fixed with a bigger server.', 'Then ask which table has rules between its rows.', 'Clicks in NoSQL and orders in SQL. The other two can go either way, if you size the servers for it.'],
    checks: c0 => {
      const c = { ...c0, size: 100 }, F = [1, 2, 3].map(k => run(lab, c, 260, [[60, 'signed'], [100, 'crash'], [110, 'crash'], [120, 'crash'], [130, 'crash'], [140, 'report']], k)), end = F.map(f => f.at(-1)!.s)
      const gone = Math.max(...F.map(f => Math.max(...f.slice(20).map(x => lost(x.s))))), over = Math.max(...end.map(oversold)), half = Math.max(...end.map(s => s.half)), rep = Math.max(...end.map(s => (s.report!.done ? s.report!.took : (12000 * c.size) / 2e4)))
      const peak = Math.max(...F.map(f => { const x = f.slice(20); return Math.max(any(c, 'sql') ? sum(x.map(y => y.s.sql.rho)) / x.length : 0, any(c, 'no') ? sum(x.map(y => y.s.no.rho)) / x.length : 0) }))
      return [
        { name: 'A busy minute', pass: gone === 0 && peak < 0.85, got: gone ? `${num(gone)} requests a second turned away` : `Nobody turned away; the fullest database was ${Math.round(peak * 100)}% busy`, want: 'nobody, and under 85% busy' },
        { name: 'The signed copies', pass: over === 0, got: over ? `${num(over)} readers paid for a book that isn’t there` : 'Each copy sold once', want: 'no copy sold twice' },
        { name: 'A server crashes', pass: half === 0, got: half ? `${half} orders left half-finished` : 'Orders were whole or undone', want: 'no half-finished orders' },
        { name: 'Mara’s report', pass: rep < 5, got: `${num(rep, 1)} seconds`, want: 'under 5 seconds' },
        { name: 'The bill', pass: bill(c) <= 3500, got: `£${num(bill(c))} a month`, want: '£3,500 at most' },
      ]
    },
    answer: { clicks: 'no', baskets: 'sql', reviews: 'sql', orders: 'sql', cores: '8', nodes: 5 },
    wrong: [{ cores: '64' }, { clicks: 'no', baskets: 'no', reviews: 'no', orders: 'no', nodes: 6, tx: true }, { clicks: 'no', baskets: 'no', reviews: 'no', orders: 'no', nodes: 6, tx: false }, { clicks: 'no', cores: '32', nodes: 5 }, { clicks: 'no', cores: '8', nodes: 3 }],
    questions: [
      { kind: 'choice', ask: 'A clinic books patients into rooms. No room may be booked twice, and staff keep asking for new reports. There are 200 bookings a day. What do you choose?', options: [{ text: 'A NoSQL cluster, so that it can grow', why: '200 a day will never trouble one machine. You’d pay for growth that isn’t coming.' }, { text: 'SQL', right: true, why: 'Yes. A rule between rows, questions nobody has thought of yet, and a tiny load.' }, { text: 'Either, it makes no difference', why: 'At this load speed doesn’t matter. The double-booking rule and the reports do.' }] },
      { kind: 'number', ask: 'A cluster keeps 3 copies of each write, at 0.2 ms of a core each. How many cores does it take to store 50,000 writes a second?', unit: 'cores', answer: 30, within: 0, right: 'Right. 50,000 × 0.0002 s × 3 copies is 30 cores. Copies are the price of losing a machine without losing data.', wrong: 'Multiply the writes by the time for one copy, in seconds, and by the number of copies.' },
      { kind: 'choice', ask: '“NoSQL has no schema, so we never have to migrate.” What’s missing?', options: [{ text: 'Nothing, that’s the main advantage', why: 'Old records still have the old shape, and something has to read them.' }, { text: 'NoSQL databases do need every field declared', why: 'Some do, many don’t. That isn’t where the work is.' }, { text: 'The code that reads must handle every shape ever written', right: true, why: 'Yes. The schema has moved from the database into each program that reads the data.' }] },
      { kind: 'choice', ask: 'A SQL server’s cores are 30% busy, and writes are still being turned away. What would you check?', options: [{ text: 'Whether the log or the disk it writes to is full', right: true, why: 'Yes. Every write passes through it in turn. Cores can sit idle while the log is flat out.' }, { text: 'Whether it needs more cores', why: '70% of them have nothing to do.' }, { text: 'Whether the tables are normalised', why: 'That affects how many writes there are, but first find what is full.' }] },
    ],
    model: '**Clicks move to NoSQL.** They’re 40,000 writes a second, twice what one log can take. Nothing joins them, and losing one would hurt nobody.\n\n**Orders and stock stay in SQL.** The two must change together, and Mara’s reports join them to books and publishers.\n\nBaskets and reviews could live in either. They stay, because moving them is work and gains us nothing at this size. We now run two databases, so both get backups, alarms and somebody who knows them. We look again if SQL passes 70% busy.',
    checklist: ['Takes the tables one at a time', 'Gives a number for the table that moves', 'Names the rule that keeps orders where they are', 'Admits the cost of running two databases'],
    compare: { head: ['Question', 'SQL', 'NoSQL'], rows: [['How is data kept?', 'Tables, rows, keys', 'Documents, keys and values, wide rows or graphs'], ['Who holds the schema?', 'The database, before you write', 'Mostly the code that reads'], ['How do you ask?', 'SQL, joins, new questions any time', 'By key or by a query you planned for'], ['How does it grow?', 'A bigger server, then replicas for reads', 'More machines, for reads and writes'], ['How safe are changes?', 'Transactions over any rows', 'One record at a time; wider ones cost extra where offered']] },
  },
}
export default lab
