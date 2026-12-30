import { num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// One queue of orders, and workers that print a label for each. A label takes 0.5 seconds, or 3 while the stock system is slow.
// 3 tries in 100 fail for no lasting reason. A malformed order fails every time and takes the worker down with it for 2 seconds.
// Taking a message hides it from the others. The worker deletes it when it's done. If that hasn't happened when the hiding time
// runs out, the queue can't tell a dead worker from a slow one, so the message goes back to its place in the line.
// A worker that finishes late can still delete the message, unless somebody else has taken it by then. Then the label is printed twice.
// In strict order, nothing is handed out while any message is unfinished.
type C = { rate: number; workers: number; hide: number; strict: boolean; dlq: boolean; tries: number; limit: number }
interface Item { id: number; at: number; k: number; n: number }
interface Held { id: number; at: number; n: number; until: number }
interface Worker { id: number; n: number; end: number; up: number }
interface S { t: number; next: number; q: Item[]; held: Held[]; w: Worker[]; dead: Item[]; bad: number[]; mended: boolean; made: number[]; twice: number; dupAt: number; done: number; doneAt: number; refused: number; sale: number; slow: number; crash: { id: number; t: number } | null; doom: boolean; rescue: number }
const during = (s: S, until: number) => until > 0 && s.t <= until
const DT = 0.25, SALE = 20, SLOW = 10
const waiting = (s: S) => sum(s.q.map(q => q.k))
/** How far behind the workers are: the age of the oldest order nobody has tried yet. */
const oldest = (s: S) => { const q = s.q.find(q => !q.n); return q ? Math.max(0, s.t - q.at) : 0 }
const isBad = (s: S, id: number) => !s.mended && s.bad.includes(id)
const setAside = (s: S, bad: boolean) => s.dead.filter(d => s.bad.includes(d.id) === bad).length
const busy = (s: S) => s.w.filter(w => w.id > 0).length
const back = (s: S, h: Item) => { const i = s.q.findIndex(q => q.id > h.id); s.q.splice(i < 0 ? s.q.length : i, 0, h) }
/** The sender may add only as many as there is room for. */
const send = (s: S, c: C, k: number, at: number) => { const room = Math.max(0, Math.min(k, c.limit - waiting(s))); s.refused += k - room; if (room) s.q.push({ id: s.next, at, k: room, n: 0 }); s.next += room; return room }

function kill(s: S, w: Worker) { s.crash = { id: w.id, t: s.t }; s.rescue = 0; s.doom = false; w.id = 0; w.end = 0; w.up = s.t + 5 }
function step(s: S, c: C, rnd: () => number, t: number) {
  s.t = t
  send(s, c, poisson(c.rate * (during(s, s.sale) ? 3 : 1) * DT, rnd), t - DT)
  const work = during(s, s.slow) ? 3 : 0.5
  while (s.w.length < c.workers) s.w.push({ id: 0, n: 0, end: 0, up: 0 })
  s.w.splice(c.workers)
  // Hiding time over: back in the line, or set aside if it has had its chances.
  for (const h of s.held.filter(h => h.until <= t)) { const m = { id: h.id, at: h.at, k: 1, n: h.n }; if (c.dlq && h.n >= c.tries) s.dead.push(m); else back(s, m) }
  s.held = s.held.filter(h => h.until > t)
  for (const w of s.w) for (let now = Math.max(w.end, w.up, t - DT); now < t || w.end <= t; now = Math.max(w.end, w.up)) {
    if (w.id) {
      const id = w.id, h = s.held.find(x => x.id === id); w.id = 0
      if (isBad(s, id)) { w.up = now + 2; continue }
      if (rnd() >= 0.03) {
        s.done++; s.doneAt = t
        if (s.made.includes(id)) { s.twice++; s.dupAt = t }
        if (s.crash?.id === id) { s.rescue = t - s.crash.t; s.crash = null }
        if (h && h.n > w.n) s.made = [...s.made.slice(-59), id] // someone else has it now, so this one can't delete it
        else { s.held = s.held.filter(x => x.id !== id); s.q = s.q.filter(q => q.id !== id || q.k > 1 || !q.n) }
      }
    }
    if (now >= t || !s.q.length || (c.strict && s.held.length)) break
    const q = s.q[0]; w.id = q.id; w.n = q.n + 1; w.end = now + work
    s.held.push({ id: q.id, at: q.at, n: w.n, until: now + c.hide })
    if (--q.k) q.id++; else s.q.shift()
    if (s.doom && !isBad(s, w.id)) kill(s, w)
  }
  if (s.q.length > 160) s.q = s.q.reduce<Item[]>((a, m, i) => { const l = a.at(-1); if (l && i % 2 && !l.n && !m.n && l.id + l.k === m.id && !s.bad.includes(m.id)) l.k += m.k; else a.push(m); return a }, [])
  s.dead = s.dead.slice(-200)
}
const COLS = 12
function view(s: S, c: C): Scene {
  const wait = waiting(s), old = oldest(s), tone: Tone = old > 12 ? 'bad' : old > 5 ? 'warn' : 'plain', cells: SCell[] = [], id = (n: number) => String(n % 1000)
  for (const q of s.q) for (let i = 0; i < q.k && cells.length < COLS * 5; i++) { const n = q.id + i; cells.push({ t: id(n), solid: true, tone: isBad(s, n) ? 'bad' : q.n ? 'warn' : 'info' }) }
  const pad = (a: SCell[], n: number) => { while (a.length < n) a.push({ tone: 'dim' }); return a.slice(0, n) }
  return {
    nodes: [{ id: 's', kind: 'shop', x: 62, y: 112, name: 'Checkout', sub: during(s, s.sale) ? `${c.rate * 3}/s, a sale` : `${c.rate}/s`, tone: wait >= c.limit ? 'bad' : 'plain' }, { id: 'w', kind: 'server', x: 640, y: 112, name: 'Workers', sub: `${busy(s)} of ${c.workers} busy`, fill: busy(s) / c.workers, tone: during(s, s.slow) ? 'warn' : 'plain' }],
    links: [{ from: 's', to: 'w', flow: wait >= c.limit ? 0.4 : 1.2 }],
    grids: [
      { id: 'q', x: 150, y: 44, cols: COLS, size: 27, wide: 32, title: wait ? `${num(wait)} waiting. The oldest untried one has waited ${num(old, 0)} s.` : 'Nothing waiting', cells: pad(cells, COLS * 5) },
      { id: 'h', x: 150, y: 236, cols: COLS, size: 27, wide: 32, title: `Taken but not finished. Hidden for ${c.hide} s.`, cells: pad(s.held.map(h => ({ t: id(h.id), tone: s.w.some(w => w.id === h.id) ? 'info' as const : isBad(s, h.id) ? 'bad' as const : 'warn' as const })), COLS * 2) },
      { id: 'd', x: 150, y: 340, cols: COLS, size: 27, wide: 32, title: c.dlq || s.dead.length ? `Set aside after ${c.tries} ${c.tries === 1 ? 'try' : 'tries'}: ${num(s.dead.length)}` : 'Nothing is ever set aside', cells: pad(s.dead.slice(-COLS * 2).map(d => ({ t: id(d.id), tone: s.bad.includes(d.id) ? 'bad' as const : 'warn' as const })), COLS * 2) },
      { id: 'ws', x: 566, y: 236, cols: 4, size: 34, title: 'In each worker', cells: s.w.map(w => w.up > s.t ? { t: 'x', tone: 'bad' as const } : w.id ? { t: id(w.id), solid: true, tone: isBad(s, w.id) ? 'bad' as const : 'info' as const } : { tone: 'dim' as const }) },
    ],
    texts: [{ id: 'key', x: 150, y: 426, t: 'Red: malformed. Amber: tried before, or nobody is working on it now.' }, { id: 'old', x: 150, y: 196, t: wait > COLS * 5 ? `and ${num(wait - COLS * 5)} more behind these` : tone === 'bad' ? 'Readers are waiting for these.' : '' }].filter(t => t.t),
  }
}
const lab: Lab<S, C> = {
  dt: DT, ms: 130,
  cfg: { rate: 10, workers: 8, hide: 5, strict: false, dlq: false, tries: 3, limit: 2000 },
  controls: [
    { id: 'workers', label: 'Workers', kind: 'number', min: 1, max: 12, note: 'Each prints up to 2 labels a second' },
    { id: 'hide', label: 'Hide a taken message for', kind: 'number', min: 1, max: 30, unit: 's', note: 'The visibility timeout' },
    { id: 'dlq', label: 'Set hopeless messages aside', kind: 'toggle', note: 'In a dead-letter queue' },
    { id: 'tries', label: 'Set aside after', kind: 'number', min: 1, max: 10, unit: 'tries', when: c => c.dlq },
    { id: 'limit', label: 'Refuse new orders when this many wait', kind: 'number', min: 10, max: 2000, step: 10 },
    { id: 'strict', label: 'Print in strict order', kind: 'toggle', note: 'One at a time, oldest first' },
    { id: 'rate', label: 'Orders', kind: 'number', min: 1, max: 16, unit: '/s' },
  ],
  init: () => ({ t: 0, next: 1, q: [], held: [], w: [], dead: [], bad: [], mended: false, made: [], twice: 0, dupAt: -99, done: 0, doneAt: 0, refused: 0, sale: 0, slow: 0, crash: null, doom: false, rescue: 0 }),
  step, view,
  actions: [
    { id: 'poison', label: 'Send one malformed order', tone: 'bad', run: (s, c) => { s.mended = false; if (send(s, c, 1, s.t)) s.bad.push(s.next - 1) } },
    { id: 'batch', label: 'Send 12 malformed orders', tone: 'bad', hidden: true, run: (s, c) => { s.mended = false; for (let i = 0; i < 12; i++) if (send(s, c, 1, s.t)) s.bad.push(s.next - 1); s.bad = s.bad.slice(-60) } },
    { id: 'crash', label: 'Crash a worker', tone: 'bad', when: s => !s.doom, run: s => { const w = s.w.find(w => w.id && !isBad(s, w.id)); if (w) kill(s, w); else s.doom = true } },
    { id: 'slow', label: 'Slow the stock system for 10 s', tone: 'bad', when: s => s.t >= s.slow, run: s => { s.slow = s.t + SLOW } },
    { id: 'sale', label: 'Start a 20-second sale', when: s => s.t >= s.sale, run: s => { s.sale = s.t + SALE } },
    { id: 'mend', label: 'Mend the label code', tone: 'ok', when: s => !s.mended && s.bad.length > 0, run: s => { s.mended = true } },
    { id: 'redrive', label: 'Send the set-aside orders again', when: s => s.dead.length > 0, run: s => { for (const d of s.dead) back(s, { ...d, at: s.t, n: 0 }); s.dead = [] } },
  ],
  say: (s, c) => {
    const old = oldest(s), idle = s.t - s.doneAt, bad = [...s.held, ...s.w].filter(h => h.id && isBad(s, h.id)).length
    if (c.strict && bad && idle > 2) return `No label for ${num(idle)} seconds. In strict order, everything waits behind one malformed order.`
    if (waiting(s) >= c.limit) return `The queue is full, so checkout is told to wait. ${num(s.refused)} orders refused so far.`
    if (s.t - s.dupAt < 2) return 'Labels are being printed twice. The message came back while the first worker was still busy with it.'
    if (bad > 5) return `${bad} malformed orders keep coming back, and each one takes a worker down with it.`
    if (s.crash) return 'A worker died with a message in its hands. The queue waits for the hiding time to pass, then hands it to someone else.'
    if (setAside(s, false)) return `${setAside(s, false)} good order${setAside(s, false) > 1 ? 's were' : ' was'} set aside after bad luck. Nobody will print ${setAside(s, false) > 1 ? 'them' : 'it'} unless someone looks.`
    if (during(s, s.slow)) return 'The stock system is slow. Each label takes 3 seconds.'
    if (old > 5) return `Orders arrive faster than labels are printed. The oldest has waited ${num(old)} seconds.`
    return waiting(s) > 30 ? 'The workers are catching up.' : 'Orders arrive, wait a moment, and are printed.'
  },
  readouts: s => [{ name: 'Oldest untried order', value: `${num(oldest(s), 0)} s`, tone: oldest(s) > 12 ? 'bad' : 'plain' }, { name: 'Labels printed', value: num(s.done) }, { name: 'Printed twice', value: num(s.twice), tone: s.twice ? 'bad' : 'ok' }, { name: 'Orders refused', value: num(s.refused), tone: s.refused ? 'warn' : 'plain' }, { name: 'Good orders set aside', value: num(setAside(s, false)), tone: setAside(s, false) ? 'bad' : 'plain' }],
  charts: [
    { title: 'Messages waiting', floor: 50, series: [{ name: 'Waiting', get: waiting }] },
    { title: 'Oldest untried order', unit: ' s', floor: 12, series: [{ name: 'Seconds', get: s => Math.round(oldest(s)) }] },
  ],
  missions: {
    explore: {
      title: 'Watch a line form, then clear it', say: 'Checkout drops each order into a queue and moves on. Two workers print the labels, and it isn’t enough. **Let the line grow, then clear it.** After that, crash a worker and follow the order it was holding.',
      setup: { cfg: { rate: 6, workers: 2 }, script: [['wait', 4]] },
      tasks: [{ text: 'Let 30 orders wait', done: h => h.ever(s => waiting(s) >= 30) }, { text: 'Add workers until nobody has waited more than a second', done: h => h.frames.some(f => waiting(f.s) >= 30) && oldest(h.s) <= 1 }, { text: 'Crash a worker, and see its order printed by another', done: h => h.used('crash') > 0 && h.s.rescue > 0 }],
      hints: ['Six orders a second need more than three workers.', 'With exactly enough workers the line stops growing, but it doesn’t shrink. Clearing it takes more.', 'After the crash, watch the middle row. The order stays there in amber until its hiding time is over.'],
      learned: 'A queue turns “too busy” into “a bit later”. It only works out if the workers are faster **on average**: the spare speed is what clears the line.',
      solve: [['wait', 70], ['set', { workers: 8 }], ['wait', 24], ['do', 'crash'], ['wait', 28]],
    },
    simulate: {
      title: 'Decide how long a line you’ll allow', say: 'A sale triples the orders for 20 seconds, to 30 a second. Eight workers print 16. An order that waits **more than 12 seconds** misses its courier. Set a limit that keeps that promise and refuses as few orders as possible.',
      setup: { cfg: { rate: 10, workers: 8 }, script: [['wait', 8]] },
      tasks: [{ text: 'Run a sale and see an order wait more than 14 seconds', done: h => h.ever(s => oldest(s) > 14) }, { text: 'Run a sale with nobody waiting more than 12 seconds', done: h => h.used('sale') > 0 && saleOk(h.frames, 999) }, { text: 'Do that while refusing 160 orders or fewer', done: h => h.used('sale') > 0 && saleOk(h.frames, 160) }],
      hints: ['First run the sale with the limit as it is, and read the longest wait.', 'Eight workers print about 16 a second. How many orders can they print in 12 seconds?', '16 × 12 is 192, and a few tries fail. Clear the line, set the limit to 160 and start another sale.'],
      learned: 'The wait is the length of the line divided by how fast it moves. A limit pushes the trouble back to the sender while it can still do something about it. That’s **backpressure**.',
      solve: [['do', 'sale'], ['wait', 85], ['set', { limit: 160 }], ['wait', 60], ['do', 'sale'], ['wait', 86]],
    },
    break: {
      title: 'Stop the warehouse with one order', say: 'Priya wanted labels in **strict order**, so a change never overtakes its order. Send one malformed order and watch. Then turn strict order off, hide messages for only 2 seconds, and let the stock system slow down.',
      setup: { cfg: { rate: 1, workers: 8, strict: true }, script: [['wait', 20]] },
      tasks: [{ text: 'Print nothing for 15 seconds because of one order', done: h => h.used('poison') + h.used('batch') > 0 && h.ever(s => s.t - s.doneAt >= 15 && s.bad.length > 0) }, { text: 'Print 5 labels twice', done: h => h.s.twice >= 5 }],
      hints: ['Send one malformed order and play for 20 seconds.', 'A label takes 3 seconds when the stock system is slow. What does the queue think after 2?', 'Turn off strict order, set the hiding time to 2 seconds, slow the stock system and play on.'],
      learned: 'The queue only knows one thing: whether the message was deleted in time. A **poison message** never is, so it comes back for ever. A slow worker looks the same as a dead one, so its work is done again.',
      solve: [['do', 'poison'], ['wait', 72], ['set', { strict: false }], ['set', { hide: 2 }], ['wait', 24], ['do', 'slow'], ['wait', 60]],
    },
    fix: {
      title: 'Give up on the hopeless, not on the unlucky', say: 'A partner’s import has sent **12 malformed orders**, and most of the workers are busy crashing. Set those 12 aside. Take care: 3 good tries in 100 fail too, and those orders deserve another go.',
      setup: { cfg: { hide: 2 }, script: [['wait', 10], ['do', 'batch'], ['wait', 40]] },
      tasks: [
        { text: 'Set all 12 malformed orders aside', done: h => setAside(h.s, true) >= 12 },
        { text: 'Keep every wait under 3 seconds for 10 seconds, with no good order set aside', done: h => h.held(40, s => oldest(s) < 3 && !setAside(s, false) && setAside(s, true) >= 12) },
        { text: 'Slow the stock system without printing anything twice', done: h => h.frames.some((f, i) => f.s.slow > 0 && (i === 0 || h.frames[i - 1].s.slow < f.s.slow) && h.s.t >= f.s.slow + 5 && h.s.twice === f.s.twice) },
        { text: 'Mend the label code and print the 12 after all', done: h => h.used('redrive') > 0 && h.s.mended && !h.s.dead.length && ![...h.s.q, ...h.s.held].some(m => h.s.bad.includes(m.id)) }],
      hints: ['Turn on Set hopeless messages aside. Then decide how many tries are fair.', 'One try sets good orders aside too. Three tries almost never do, because 3% of 3% of 3% is about 1 in 37,000.', 'A label can take 3 seconds, so hide messages for 5. Once the 12 are aside and all is calm, slow the stock system, then mend the code and send them again.'],
      learned: 'A **dead-letter queue** lets the line move and keeps the evidence. It’s a to-do list for people: somebody must look at it, mend the cause and send the messages again.',
      solve: [['set', { dlq: true }], ['set', { hide: 5 }], ['wait', 160], ['do', 'slow'], ['wait', 70], ['do', 'mend'], ['do', 'redrive'], ['wait', 30]],
    },
  },
  prove: {
    title: 'Run the warehouse queue through a bad day', say: 'Set the queue up for 10 orders a second and **8 workers**. The tests send 12 malformed orders, run a sale, slow the stock system and crash a worker.',
    start: { hide: 2, strict: true }, hints: ['Each safeguard has a number. Work out each number from what it protects.', 'The hiding time must be longer than the slowest label (3 s), and short enough that a crashed worker’s order isn’t late.', 'Keep the limit near 16 labels a second × 12 seconds, or a little below.'],
    checks: c0 => {
      const c = { ...c0, rate: 10, workers: 8 }, seeds = [1, 2, 3], runs = (n: number, a: string) => seeds.map(k => run(lab, c, n, [[20, a]], k))
      const bad = runs(300, 'batch'), late = Math.max(...bad.map(f => Math.max(...f.slice(-40).map(x => oldest(x.s))))), good = sum(bad.map(f => setAside(f.at(-1)!.s, false)))
      const sale = runs(180, 'sale'), wait = Math.max(...sale.flatMap(f => f.map(x => oldest(x.s)))), no = Math.max(...sale.map(f => f.at(-1)!.s.refused)), twice = sum(runs(110, 'slow').map(f => f.at(-1)!.s.twice))
      const saved = Math.max(...runs(130, 'crash').map(f => f.at(-1)!.s.rescue || 99))
      return [
        { name: '12 malformed orders', pass: late < 3, got: late < 3 ? `A minute later, the longest wait was ${num(late, 1)} s` : `A minute later, orders were waiting ${num(late)} s`, want: 'under 3 s' },
        { name: 'Good orders set aside', pass: good === 0, got: good ? `${num(good / 3)} good orders a minute` : 'None', want: 'none' },
        { name: 'A sale: the wait', pass: wait <= 12, got: `The longest wait was ${num(wait, 1)} s`, want: '12 s at most' },
        { name: 'A sale: orders refused', pass: no <= 180, got: `${num(no)} refused`, want: '180 at most' },
        { name: 'A slow stock system', pass: twice === 0, got: twice ? `${num(twice / 3)} labels printed twice` : 'No label was printed twice', want: 'none printed twice' },
        { name: 'A crashed worker', pass: saved <= 12, got: saved === 99 ? 'Its order was never printed' : `Its order was printed ${num(saved, 1)} s later`, want: 'within 12 s' },
      ]
    },
    answer: { hide: 5, dlq: true, tries: 3, limit: 160, strict: false }, wrong: [{ hide: 5, dlq: true, tries: 1, limit: 160, strict: false }, { hide: 2, dlq: true, tries: 3, limit: 160, strict: false }, { hide: 5, dlq: false, limit: 160, strict: false }, { hide: 5, dlq: true, tries: 3, limit: 2000, strict: false }, { hide: 20, dlq: true, tries: 3, limit: 160, strict: false }, { hide: 5, dlq: true, tries: 3, limit: 40, strict: false }],
    questions: [
      { kind: 'number', ask: 'A queue holds 3,000 jobs. Workers finish 50 a second, and 40 new ones arrive each second. How many seconds until the queue is empty?', unit: 's', answer: 300, within: 0, right: 'Right. It shrinks by 50 − 40 = 10 a second, and 3,000 ÷ 10 is 300.', wrong: 'New jobs keep arriving. Only the difference between the two speeds clears the backlog.' },
      { kind: 'choice', ask: 'A job usually takes 20 seconds and sometimes 2 minutes. The visibility timeout is 30 seconds. What will you see?', options: [{ text: 'Long jobs are lost', why: 'The message comes back, so nothing is lost. The trouble is the opposite.' }, { text: 'Long jobs are done more than once', right: true, why: 'Yes. After 30 seconds the queue assumes the worker died. Hide it for longer, or have the worker ask for more time while it runs.' }, { text: 'The queue refuses long jobs', why: 'The queue doesn’t know how long a job will take.' }] },
      { kind: 'choice', ask: 'Payments must be handled in order for each reader, but there are thousands of readers. How do you keep the order and the speed?', options: [{ text: 'Order the messages within each reader, and handle readers side by side', right: true, why: 'Yes. Queues call this a message group or a key. A poison message then blocks one reader, not everyone.' }, { text: 'Put the whole queue in strict order', why: 'It would be correct and very slow, and one bad payment would stop all of them.' }, { text: 'Use many workers and hope they finish in order', why: 'The first retry breaks the order.' }] },
      { kind: 'choice', ask: 'The dead-letter queue has held 900 messages since last month, and nobody knew. What was missing?', options: [{ text: 'A larger number of tries', why: 'They would have failed more often and then ended up in the same place.' }, { text: 'An alarm on the first message to arrive there', right: true, why: 'Yes. Each one is an order that didn’t happen. A place nobody looks at is a slower way to lose it.' }, { text: 'A shorter hiding time', why: 'That changes how soon a try is repeated, not who hears about the failure.' }] },
    ],
    model: 'A label takes half a second, or 3 seconds on a bad day, so we hide a message for **5 seconds**. If a worker dies, its order is printed a few seconds late.\n\nAfter **3 tries** a message goes to the dead-letter queue, and an alarm rings on the first one. We mend the cause, then send it again. We refuse new orders once **160** are waiting, because at 16 a second that’s a 10-second wait and the courier leaves after 12.\n\nWe gave up strict order. A change can overtake its order, so each message carries a version number. **A label can still be printed twice**, so the printing step must notice an order it has already done.',
    checklist: ['Derives the hiding time from how long the work takes', 'Says what happens to a message that never works, and who finds out', 'Says what the sender does when the queue is full', 'Admits that a message can be handled twice'],
    compare: { head: ['Choice', 'Good for', 'Watch out for'], rows: [['Any order, many workers', 'Speed, and work that stands alone', 'A change can overtake what it changes'], ['Strict order', 'Small streams where order is everything', 'One bad message stops the lot'], ['Order within a group', 'Most real work, such as one reader’s orders', 'One very busy group is still one at a time'], ['A limit on the queue', 'Promises about waiting time', 'Somebody has to be told no'] ] },
  },
}
/** Did the latest sale in these frames, from its start to its end, keep every wait to 12 seconds and refuse no more than `max`? */
function saleOk(f: { s: S }[], max: number) {
  const end = f.at(-1)!.s.sale; if (!end || f.at(-1)!.s.t < end + 1) return false
  const a = f.findIndex(x => x.s.sale === end), part = f.slice(a)
  return part.every(x => oldest(x.s) <= 12) && f.at(-1)!.s.refused - part[0].s.refused <= max
}
export default lab
