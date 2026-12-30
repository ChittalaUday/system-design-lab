import { clamp, num, pct, poisson, run, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// One database, seen at 5 ms a tick. Sixty gift-card payments a second: each card holds £20 and each order costs £14.99.
// A payment reads the balance and does its sums (20 ms), writes the new balance, creates the order (20 ms), then answers.
// A trip to the disk takes 5 ms and carries everything that is ready. Without one, the disk catches up every 100 ms.
// The database has 30 connections. "Readers now" is one row, so its changes go one at a time, one disk trip each: 200 a second.
// Eight servers. A page gives up on the counter after 300 ms (its server keeps the change for a later report) and a payment after 1 s. A restart takes 150 ms here; real ones take longer.
const MS = 5, POOL = 30, SERVERS = 8, PAY = 60, START = 2000, PRICE = 1499, DOWN = 30
type C = { atomic: boolean; lock: boolean; flush: boolean; counter: string; sync: number; rate: number }
type Fate = '' | 'paid' | 'refused' | 'undone' | 'error' | 'busy' | 'nothing' | 'forgot' | 'twice'
/** step: 0 needs a connection, 1 waits for the card, 2 has read the balance, 3 has charged the card, 4 is going to disk, 5 is over. */
interface P { id: number; card: number; at: number; step: number; left: number; read: number; owes: number; charged: number; ended: number; fate: Fate }
interface Q { p: number; n: number; add: number; at: number; from: number }
interface S { t: number; next: number; p: P[]; q: Q[]; hold: Q[]; bal: Record<number, number>; sold: Record<number, number>; real: number; shown: number; d: number[]; down: number; disk: number; twice: number; nothing: number; forgot: number; pair: number; cuts: { n: number; harm: number }[]; took: number[] }
const live = (p: P) => p.step < 5
const used = (s: S) => s.p.filter(p => live(p) && p.step > 0).length + s.hold.reduce((a, q) => a + q.n, 0)
const off = (s: S) => Math.abs(s.shown - s.real)
const slow = (s: S) => pct(s.took, 0.95)
const pounds = (p: number) => '£' + (p / 100).toFixed(2)
const pair = (s: S) => s.p.filter(p => p.card === s.pair)

function end(s: S, p: P, fate: Fate) { p.step = 5; p.fate = fate; p.ended = s.t; if (fate === 'paid' || fate === 'busy') s.took = [...s.took.slice(-23), (s.t - p.at) * MS] }
function arrive(s: S, card = s.next) { s.bal[card] ??= START; s.p.push({ id: s.next, card, at: s.t, step: 0, left: 0, read: 0, owes: 0, charged: -1, ended: -1, fate: '' }); s.q.push({ p: s.next, n: 1, add: 0, at: s.t, from: -1 }); s.next++ }
function pay(s: S, c: C, p: P) {
  if (p.step === 1) { if (c.lock && s.p.some(o => o !== p && o.card === p.card && o.step > 1 && live(o))) return; p.step = 2; p.left = 4; p.read = s.bal[p.card]; return }
  if (p.step < 2 || --p.left > 0) return
  if (p.step === 2) {
    if (p.read < PRICE) return end(s, p, 'refused')
    s.bal[p.card] = p.read - PRICE; p.charged = s.t; p.step = 3; p.left = 4 + (c.flush && !c.atomic ? 1 : 0); return
  }
  if (p.step === 3 && c.flush) { p.step = 4; p.left = 1; return }
  s.sold[p.card] = (s.sold[p.card] ?? 0) + PRICE
  const over = s.sold[p.card] > START; if (over) s.twice++
  end(s, p, 'paid'); if (over) p.fate = 'twice'
}
function step(s: S, c: C, rnd: () => number) {
  s.t++
  if (s.t - s.disk >= 20 && !s.down) s.disk = s.t
  for (let n = poisson(PAY * MS / 1000, rnd); n > 0; n--) arrive(s)
  // Readers come and go; each one is a change of one.
  let d = 0; for (let n = poisson(c.rate * MS / 1000, rnd); n > 0; n--) { const v = rnd() < 0.5 + (900 - s.real) / 2000 ? 1 : -1; s.real += v; if (c.counter === 'strict') { d += v; const last = s.q.at(-1); if (last && last.p < 0 && last.from < 0 && last.at === s.t) { last.n++; last.add += v } else s.q.push({ p: -1, n: 1, add: v, at: s.t, from: -1 }) } else s.d[Math.floor(rnd() * SERVERS)] += v }
  const every = Math.max(1, Math.round(c.sync / MS))
  for (let i = 0; i < SERVERS; i++) if (s.d[i] && (s.t + Math.round((i * every) / SERVERS)) % every === 0) { s.q.push({ p: -1, n: 1, add: s.d[i], at: s.t, from: i }); s.d[i] = 0 }
  s.q = s.q.filter(q => { if (q.p >= 0) { const p = s.p.find(x => x.id === q.p)!; if (s.t - q.at < 200) return true; end(s, p, 'busy'); return false } if (s.t - q.at < 60) return true; s.d[Math.max(0, q.from)] += q.add; return false })
  if (s.down) { s.down--; return trim(s) }
  const row = s.hold[0]
  if (row) { const a = row.n === 1 ? row.add : Math.round(row.add / row.n); s.shown += a; row.add -= a; if (!--row.n) s.hold.shift() }
  for (const p of s.p) if (live(p)) pay(s, c, p)
  for (let free = POOL - used(s); free > 0 && s.q.length;) {
    const q = s.q[0]
    if (q.p >= 0) { s.p.find(x => x.id === q.p)!.step = 1; free--; s.q.shift(); continue }
    const n = Math.min(free, q.n), a = n === q.n ? q.add : Math.round((q.add * n) / q.n)
    s.hold.push({ ...q, n, add: a }); q.n -= n; q.add -= a; free -= n; if (!q.n) s.q.shift()
  }
  trim(s)
}
function trim(s: S) { const old = s.p.filter(p => !live(p) && s.t - p.ended > 60 && p.fate !== 'nothing' && p.fate !== 'forgot' && p.fate !== 'twice' && p.card !== s.pair), bad = s.p.filter(p => !live(p) && p.card !== s.pair && !old.includes(p) && s.t - p.ended > 60).slice(0, -6), gone = new Set([...old, ...bad].map(p => p.id)); if (!gone.size) return; s.p = s.p.filter(p => !gone.has(p.id)); const keep = new Set(s.p.map(p => p.card)); for (const k of Object.keys(s.bal)) if (!keep.has(+k)) { delete s.bal[+k]; delete s.sold[+k] } }
/** What was on the disk survives. Everything else is as if it never happened, which is the trouble. */
function cut(s: S, c: C) {
  let harm = 0
  for (const p of s.p) {
    const onDisk = (at: number) => at >= 0 && (c.flush || at <= s.disk)
    if (live(p)) {
      if (p.charged < 0) { if (p.step) end(s, p, 'error'); continue }
      if (!c.atomic && onDisk(p.charged)) { s.nothing++; harm++; end(s, p, 'nothing') } else { s.bal[p.card] = p.read; end(s, p, 'undone') }
    } else if ((p.fate === 'paid' || p.fate === 'twice') && !onDisk(p.ended)) {
      harm++; s.sold[p.card] -= PRICE
      if (!c.atomic && onDisk(p.charged)) { s.nothing++; p.fate = 'nothing' } else { s.forgot++; s.bal[p.card] = p.read; p.fate = 'forgot' }
    }
  }
  s.q = s.q.filter(q => q.p < 0 || live(s.p.find(p => p.id === q.p)!))
  for (const q of s.hold) s.d[Math.max(0, q.from)] += q.add
  s.hold = []; s.down = DOWN; s.cuts = [...s.cuts, { n: s.cuts.length + 1, harm }].slice(-6)
}
const SAID: Record<Fate, string> = { '': '…', paid: 'paid', refused: 'not enough left', undone: 'error, try again', error: 'error, try again', busy: 'too busy, try later', nothing: 'error', forgot: 'paid', twice: 'paid' }
const TRUTH: Record<Fate, [string, Tone]> = { '': ['in progress', 'info'], paid: ['right', 'plain'], refused: ['right', 'ok'], undone: ['right, all undone', 'ok'], error: ['right', 'plain'], busy: ['lost a sale', 'warn'], nothing: ['charged, no order', 'bad'], forgot: ['order is gone', 'bad'], twice: ['card spent twice', 'bad'] }

function view(s: S, c: C): Scene {
  const bad = s.p.filter(p => TRUTH[p.fate][1] === 'bad').slice(-3), two = pair(s).filter(p => !bad.includes(p)), keep = [...bad, ...two], rows = [...keep, ...s.p.filter(p => !keep.includes(p)).slice(-(7 - keep.length))].sort((a, b) => b.id - a.id).slice(0, 7)
  const pays = s.p.filter(p => live(p) && p.step > 0).length, cnt = used(s) - pays, wait = s.q.reduce((a, q) => a + q.n, 0), full = used(s) >= POOL
  return {
    nodes: [
      { id: 'u', kind: 'users', x: 70, y: 80, name: 'Readers', sub: `${num(c.rate)} come or go/s` }, { id: 'w', kind: 'server', x: 235, y: 80, name: 'Shop', sub: '8 servers' },
      { id: 'd', kind: 'db', x: 415, y: 80, name: 'Database', sub: s.down ? 'restarting' : wait ? `${num(wait)} waiting` : 'keeping up', off: s.down > 0, tone: full ? 'bad' : 'info', stack: Math.min(9, Math.ceil(wait / 25)), act: s.down ? undefined : 'cut' },
    ],
    links: [{ from: 'u', to: 'w', flow: 1.5 }, { from: 'w', to: 'd', flow: s.down ? 0 : clamp(used(s) / 8, 0.3, 3), cut: s.down > 0 }],
    grids: [{ id: 'pool', x: 500, y: 40, cols: 10, size: 20, title: '30 connections', cells: Array.from({ length: POOL }, (_, i) => i < pays ? { tone: 'info' as Tone, solid: true } : i < pays + cnt ? { tone: 'warn' as Tone, solid: true } : { tone: 'dim' as Tone }) }],
    texts: [{ id: 'k', x: 500, y: 118, t: 'Blue: payments. Amber: counter.' }, { id: 'n', x: 40, y: 178, t: `The page says ${num(s.shown)} readers now`, size: 'lg' }, { id: 'm', x: 40, y: 200, t: `The truth is ${num(s.real)}. ${off(s) ? `Off by ${num(off(s))}.` : 'Exactly right.'}`, tone: off(s) > 100 ? 'bad' : 'dim', size: 'md' }],
    tables: [{ id: 'p', x: 40, y: 250, w: 640, title: 'Gift-card payments, newest first', cols: ['Payment', 'Card', 'Balance', 'Order', 'Reader was told', 'What’s true'], rows: rows.map(p => [`#${p.id}`, `card ${p.card}`, pounds(s.bal[p.card] ?? START), ['paid', 'twice'].includes(p.fate) ? 'made' : live(p) ? '…' : 'none', SAID[p.fate], TRUTH[p.fate][0]]), marks: Object.fromEntries(rows.flatMap((p, i) => { const t = TRUTH[p.fate][1]; return t === 'plain' ? [] : [[t === 'bad' ? `${i}` : `${i},5`, t]] })) }],
  }
}
const tried = (s: S) => pair(s).length === 2 && pair(s).every(p => !live(p))
const lab: Lab<S, C> = {
  dt: MS, unit: 'ms', ms: 110,
  cfg: { atomic: true, lock: true, flush: true, counter: 'loose', sync: 500, rate: 800 },
  controls: [
    { id: 'atomic', label: 'All or nothing', kind: 'toggle', note: 'Undo a half-finished payment after a crash' },
    { id: 'lock', label: 'One payment per card at a time', kind: 'toggle' },
    { id: 'flush', label: 'Reach the disk before saying “paid”', kind: 'toggle' },
    { id: 'counter', label: 'The “readers now” counter', kind: 'choice', options: [{ value: 'strict', label: 'A full transaction for every change' }, { value: 'loose', label: 'Servers count, and report now and then' }] },
    { id: 'sync', label: 'Each server reports every', kind: 'number', min: 20, max: 1000, step: 20, unit: 'ms', when: c => c.counter === 'loose' },
    { id: 'rate', label: 'Readers coming and going', kind: 'number', min: 0, max: 3000, step: 100, unit: '/s' },
  ],
  init: () => ({ t: 0, next: 1, p: [], q: [], hold: [], bal: {}, sold: {}, real: 900, shown: 900, d: Array(SERVERS).fill(0), down: 0, disk: 0, twice: 0, nothing: 0, forgot: 0, pair: -1, cuts: [], took: [] }),
  step, view,
  actions: [
    { id: 'spend', label: 'Spend one card in two tabs', tone: 'bad', when: s => !s.down && (s.pair < 0 || tried(s)), run: s => { const card = s.next; s.pair = card; arrive(s, card); arrive(s, card) } },
    { id: 'cut', label: 'Cut the database’s power', tone: 'bad', when: s => !s.down, run: cut },
  ],
  say: (s, c) => {
    if (s.down) { const h = s.cuts.at(-1)!.harm; return h ? `The power went, and ${h} ${h === 1 ? 'reader has' : 'readers have'} been told something untrue.` : 'The power went. Half-finished work was undone, and every answer already given still holds.' }
    if (used(s) >= POOL && c.counter === 'strict') return 'Every change to the counter waits for the same row and holds a connection while it waits. Payments can’t get in.'
    if (used(s) >= POOL && s.hold[0]?.from < 0) return 'The old changes to the counter are still being worked through. The queue is getting shorter.'
    if (used(s) >= POOL) return 'The servers report so often that their reports are queueing for the counter’s row.'
    if (s.pair >= 0 && !tried(s)) return pair(s).some(p => p.step === 1) ? 'Two payments want the same card. The second is waiting for the first to finish.' : 'Two payments with the same card are in progress.'
    if (tried(s) && pair(s).every(p => p.fate === 'twice' || p.fate === 'paid')) return 'Both payments read £20.00 before either had written, so one £20 card has bought two £14.99 books.'
    return c.counter === 'loose' && off(s) ? `Payments are fine. The counter is off by ${off(s)} until the servers next report.` : 'Payments are going through one after another.'
  },
  readouts: s => [{ name: 'Cards spent twice', value: num(s.twice), tone: s.twice ? 'bad' : 'plain' }, { name: 'Charged, no order', value: num(s.nothing), tone: s.nothing ? 'bad' : 'plain' }, { name: 'Told “paid”, order gone', value: num(s.forgot), tone: s.forgot ? 'bad' : 'plain' }, { name: 'Slow payments take', value: `${num(slow(s))} ms`, tone: slow(s) > 100 ? 'bad' : 'plain' }],
  charts: [
    { title: 'Counter is off by', floor: 20, series: [{ name: 'Readers', get: off }] },
    { title: 'Connections in use', floor: 30, limit: { value: POOL, label: 'All 30' }, series: [{ name: 'In use', get: used }] },
  ],
  missions: {
    explore: {
      title: 'Two promises in one database', say: 'Gift cards are handled with care here, and the “readers now” counter isn’t. **Try to trip up both.** The table shows what each reader was told, and whether it was true.',
      tasks: [{ text: 'Spend one card in two tabs and see the second refused', done: h => h.used('spend') > 0 && pair(h.s).some(p => p.fate === 'refused') }, { text: 'Cut the power while a payment is half done, and see it undone', done: h => h.s.p.some(p => p.fate === 'undone') }, { text: 'Stop anyone coming or going, and watch the counter come right', done: h => h.c.rate === 0 && off(h.s) === 0 && h.held(20, (_s, c) => c.rate === 0) }],
      hints: ['Press play first. A payment takes about 45 ms, which is nine ticks.', 'Cut the power while a row in the table says “in progress”. If nothing was half done, try again.', 'Set Readers coming and going to 0. Each server still has to make its last report.'],
      learned: 'The payment was never wrong, not even for a moment. The counter often was, and it became right once the changes stopped. That second promise is called **eventual consistency**.',
      solve: [['wait', 12], ['do', 'spend'], ['wait', 28], ['do', 'cut'], ['wait', 34], ['set', { rate: 0 }], ['wait', 110]],
    },
    simulate: {
      title: 'Find the freshest counter the shop can afford', say: 'Theo made the counter as careful as a payment: a full transaction for each change. Now **2,000 readers come or go every second**. Payments share the same 30 connections.',
      setup: { cfg: { counter: 'strict', rate: 2000, sync: 1000 } },
      tasks: [{ text: 'See slow payments pass 200 ms', done: h => h.ever(s => slow(s) > 200) }, { text: 'Bring them under 100 ms for half a second', done: h => h.ever(s => slow(s) > 200) && h.held(100, s => slow(s) < 100 && slow(s) > 0) }, { text: 'Do that with the counter never off by more than 30', done: h => h.held(100, s => slow(s) < 100 && slow(s) > 0 && off(s) <= 30) }],
      hints: ['Let it run for a moment and watch the amber squares.', 'One row can change 200 times a second. Eight servers can report instead of 2,000 readers.', 'Reporting every 20 ms is 400 changes a second, which is still too many. Try 80.'],
      learned: 'One row accepts one change at a time, so strictness has a speed limit. Adding up in several places removes the limit, and the price is a number that is slightly behind.',
      solve: [['wait', 90], ['set', { counter: 'loose' }], ['set', { sync: 80 }], ['wait', 260]],
    },
    break: {
      title: 'Lose money three different ways', say: 'Here the payment code is a list of separate steps with nothing holding them together. **Each promise you left out has its own accident.** Find all three.',
      setup: { cfg: { atomic: false, lock: false, flush: false, counter: 'loose', sync: 100 }, script: [['wait', 15]] },
      tasks: [{ text: 'Buy two books with one £20 card', done: h => h.ever(s => s.twice > 0) }, { text: 'Tell a reader “paid”, then lose the order', done: h => h.ever(s => s.forgot > 0) }, { text: 'Charge a card and never make the order', done: h => h.ever(s => s.nothing > 0) }],
      hints: ['Use one card in two tabs, then press play.', 'Without a trip to the disk, the last 100 ms of payments live only in memory. Cut the power a little after some of them finish.', 'The third needs the charge on the disk and the order not. Turn on the disk setting, then cut the power while a card shows £5.01 and its order shows “…”.'],
      learned: 'Two at once, a crash halfway and a crash straight after: three separate accidents. Fixing one of them does nothing for the others.',
      solve: [['do', 'spend'], ['wait', 14], ['do', 'cut'], ['wait', 50], ['set', { flush: true }], ['wait', 12], ['do', 'cut'], ['wait', 50], ['do', 'cut'], ['wait', 12]],
    },
    fix: {
      title: 'Careful where it counts', say: 'Now the payments are careless and the counter is a full transaction, which is exactly the wrong way round. **Put the care where the money is**, and test it with the same accidents.',
      setup: { cfg: { atomic: false, lock: false, flush: false, counter: 'strict', sync: 1000, rate: 800 }, script: [['wait', 60]] },
      tasks: [{ text: 'Try one card in two tabs, with only one order made', done: h => h.used('spend') > 0 && h.c.lock && tried(h.s) && pair(h.s).filter(p => p.fate === 'paid').length === 1 && pair(h.s).some(p => p.fate === 'refused') }, { text: 'Cut the power twice, with every answer still true', done: h => h.c.atomic && h.c.flush && h.used('cut') > 1 && h.s.cuts.slice(-2).length === 2 && h.s.cuts.slice(-2).every(x => !x.harm) }, { text: 'Keep slow payments under 100 ms for half a second', done: h => h.c.atomic && h.c.lock && h.c.flush && h.held(100, s => slow(s) > 0 && slow(s) < 100) }],
      hints: ['“All or nothing” deals with crashes. It does nothing about two payments that both read £20.00.', 'A payment needs all three switches. Each one stops a different accident.', 'Then look at the amber squares. The counter doesn’t need this much care.'],
      learned: 'Pick the promise for each piece of data. Money gets the strict one, and you pay a few milliseconds for it. A head count gets the loose one, and nobody waits.',
      solve: [['set', { atomic: true }], ['set', { lock: true }], ['set', { flush: true }], ['set', { counter: 'loose' }], ['set', { sync: 100 }], ['wait', 80], ['do', 'spend'], ['wait', 36], ['do', 'cut'], ['wait', 45], ['do', 'cut'], ['wait', 260]],
    },
  },
  prove: {
    title: 'Set the promises for the January sale', say: 'Everyone has a gift card and **1,500 readers come or go each second**. The tests spend cards twice, cut the power at bad moments and time the payments. The counter may be off by 25 readers on a normal day.',
    start: { atomic: true, lock: false, flush: false, counter: 'strict', sync: 1000, rate: 1500 }, hints: ['Start with the payment. Which accident does each switch prevent?', 'Then the counter: how many changes a second can one row take?', 'Eight servers, one report each. Work out how often they can report and stay well under 200 changes a second.'],
    checks: c0 => {
      const c = { ...c0, rate: 1500 }, seeds = [1, 2, 3]
      const spend = seeds.map(k => run(lab, c, 160, [[60, 'spend'], [110, 'spend']], k).at(-1)!.s), cuts = [1, 2, 3, 4, 5].map(k => run(lab, c, 200, [[40, 'cut'], [97, 'cut'], [156, 'cut']], k).at(-1)!.s)
      const calm = seeds.map(k => run(lab, c, 400, [], k).slice(100).map(f => f.s)), twice = spend.reduce((a, s) => a + s.twice, 0), nothing = cuts.reduce((a, s) => a + s.nothing, 0), gone = cuts.reduce((a, s) => a + s.forgot, 0)
      const ms = Math.max(...calm.map(f => slow(f.at(-1)!))), wrong = pct(calm.flatMap(f => f.map(off)), 0.95)
      return [
        { name: 'One card, two tabs', pass: !twice, got: twice ? `${twice} cards bought two books` : 'Each card was spent once', want: 'no card spent twice' },
        { name: 'A crash in the middle', pass: !nothing, got: nothing ? `${nothing} cards were charged with no order` : 'Nobody paid for nothing', want: 'no charge without an order' },
        { name: 'A crash straight after', pass: !gone, got: gone ? `${gone} orders vanished after we said “paid”` : 'Every confirmed order survived', want: 'no confirmed order lost' },
        { name: 'Payment time', pass: ms < 100, got: `The slowest 1 in 20 took ${num(ms)} ms`, want: 'under 100 ms' },
        { name: 'The counter', pass: wrong <= 25, got: `Off by ${num(wrong)} or less, 95% of the time`, want: 'off by 25 at most' },
      ]
    },
    answer: { atomic: true, lock: true, flush: true, counter: 'loose', sync: 100 },
    wrong: [{ atomic: true, lock: true, flush: true, counter: 'strict' }, { atomic: true, lock: true, flush: true, counter: 'loose', sync: 1000 }, { atomic: true, lock: true, flush: true, counter: 'loose', sync: 20 }, { atomic: true, flush: true, lock: false, counter: 'loose', sync: 100 }, { atomic: true, lock: true, flush: false, counter: 'loose', sync: 100 }],
    questions: [
      { kind: 'choice', ask: 'A payment takes money from one account and crashes before adding it to the other. After the restart both accounts look as they did before. Which promise did that?', options: [{ text: 'Isolation', why: 'Isolation is about other transactions running at the same time. Nobody else was involved here.' }, { text: 'Durability', why: 'Durability protects work that was confirmed. This payment never was.' }, { text: 'Atomicity', right: true, why: 'Yes. The half that was done has been undone, so the payment happened completely or not at all.' }] },
      { kind: 'number', ask: 'A like counter is a single row, and each committed change holds it for 4 ms. How many changes a second can it take at most?', unit: '/s', answer: 250, within: 1, right: 'Right. 1,000 ms ÷ 4 ms is 250, however many servers you add.', wrong: 'Only one change can hold the row at a time. How many 4 ms turns fit in a second?' },
      { kind: 'choice', ask: 'Which of these is safe to keep in an eventually consistent store, with no other check?', options: [{ text: 'How many times a book’s page was viewed', right: true, why: 'Yes. Being behind for a second harms nobody, and additions can be combined in any order.' }, { text: 'Whether a one-use voucher has been used', why: 'Two shops could both see “not used” and both accept it.' }, { text: 'Which reader has the last signed copy', why: 'Only one reader can have it, so two copies of the answer mustn’t disagree.' }] },
      { kind: 'choice', ask: 'A database that promises ACID lets a £20 card go to −£5. The code never told it that balances can’t be negative. What went wrong?', options: [{ text: 'The database broke its consistency promise', why: 'It can only keep rules it has been given. Nobody gave it this one.' }, { text: 'The rule was never stated, so nothing could enforce it', right: true, why: 'Yes. The C depends on you: write the rule down, as a constraint or in the transaction.' }, { text: 'The disk was too slow', why: 'A slow disk delays an answer. It doesn’t change which balances are allowed.' }] },
    ],
    model: 'A gift-card payment is one transaction: read the balance, take the money, create the order. The card’s row is locked for that time, and we answer after the commit has reached the disk. That adds a few milliseconds and we accept it.\n\nThe “readers now” counter lives in each server’s memory and is reported every 100 ms. It’s usually off by a handful, and nobody is harmed.\n\n**The test we use:** if two people see different answers for a second, does anybody lose money or a promise? If so, it goes in a transaction.',
    checklist: ['Chooses per piece of data, not for the whole shop', 'Says which accident each promise prevents', 'Says how wrong the loose number may be', 'Admits what the strict one costs'],
    compare: { head: ['Promise', 'Good for', 'Watch out for'], rows: [['ACID transaction', 'Money, stock, anything with a rule', 'Popular rows become a queue'], ['ACID, disk trip later', 'Clicks and logs you can lose', 'The last moments vanish in a crash'], ['BASE, settle later', 'Counts, feeds, views', 'Someone must decide how two versions are combined']] },
  },
}
export default lab
