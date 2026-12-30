import { num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene } from '../../scene/types.ts'

// Each order sends three events: new, paid, shipped. Real ones are hours apart; here they are 0.4 to 1.5 s apart.
// Six lines hold the events. A line belongs to one worker at a time. A worker takes up to 5 events from the front of a
// line and handles them one by one (40 to 120 ms each, plus 10 ms to look up and store an event number). It ticks events
// off either as it takes them, or every 2 s for everything handled since.
// If it crashes, its lines wait 2 s until that is noticed, then other workers take over. It returns after 8 s.
// The order page shows the last event handled. Every "paid" that is handled adds the reader's points.
// At 500 waiting events the shop stops taking orders.
const LINES = 6, BATCH = 5, NOTICE = 2, BACK = 8, FULL = 500, LOOKUP = 0.01, L = 'NPS', WORD = ['new', 'paid', 'shipped']
type C = { rate: number; route: string; workers: number; ack: string; keep: number }
type Ev = [n: number, k: number, at: number]
interface W { line: number; got: Ev[]; end: number; down: number; slow: number }
interface S { t: number; n: number; soon: Ev[]; lines: Ev[][]; un: Ev[][]; w: W[]; seen: Record<number, { seq: string; at: number[] }>; odd: number[]; wrong: number; twice: number; lost: number; held: number; rr: number }
const free = (): W => ({ line: -1, got: [], end: 0, down: 0, slow: 0 })
const last = (q: string) => q[q.length - 1], best = (q: string) => L[Math.max(...[...q].map(x => L.indexOf(x)))]
const isWrong = (q: string) => !!q && last(q) !== best(q), isTwice = (q: string) => new Set(q).size < q.length
const waiting = (s: S) => sum(s.lines.map(l => l.length)) + sum(s.w.map(w => w.got.length))
const age = (s: S, t: number) => { const a = [...s.lines.flatMap(l => l.slice(0, 1)), ...s.w.flatMap(w => w.got.slice(0, 1))].map(e => e[2]); return a.length ? Math.max(0, t - Math.min(...a)) : 0 }
const ids = (s: S, c: C, t: number) => sum(Object.values(s.seen).map(o => o.at.filter(a => a && t - a <= c.keep).length))
/** Which worker owns a line: the ones not known to be down share them out in turn. */
const owner = (s: S, line: number, t: number) => { const up = s.w.map((_, i) => i).filter(i => !(s.w[i].down && t - s.w[i].down > NOTICE)); return up.length ? up[line % up.length] : -1 }

function handle(s: S, c: C, [n, k]: Ev, t: number) {
  const o = s.seen[n] ??= { seq: '', at: [0, 0, 0] }
  if (c.keep && o.at[k] && t - o.at[k] <= c.keep) return
  const was = [isWrong(o.seq), isTwice(o.seq)]
  o.seq += L[k]; o.at[k] = t
  if (isWrong(o.seq) && !was[0]) s.wrong++
  if (!isWrong(o.seq) && was[0]) s.wrong--
  if (k === 1 && o.seq.split('P').length > 2) s.twice++
  if (isWrong(o.seq) || isTwice(o.seq)) s.odd = [...s.odd.filter(x => x !== n), n].slice(-3)
}
function step(s: S, c: C, rnd: () => number, t: number) {
  s.t = t
  while (s.w.length < c.workers) s.w.push(free())
  for (const w of s.w.splice(c.workers)) if (w.line >= 0) s.lines[w.line].unshift(...w.got) // told to stop, so it hands back what is left
  for (const w of s.w) if (w.down && t - w.down >= BACK) w.down = 0
  const full = waiting(s) >= FULL
  for (let i = poisson(c.rate * 0.1, rnd); i > 0; i--) { if (full) { s.held++; continue } const a = t + 0.4 + rnd() * 0.5; s.soon.push([s.n, 0, t], [s.n, 1, a], [s.n, 2, a + 0.6 + rnd() * 0.7]); s.n++ }
  s.soon.sort((a, b) => a[2] - b[2])
  while (s.soon.length && s.soon[0][2] <= t) { const e = s.soon.shift()!; s.lines[c.route === 'one' ? 0 : c.route === 'any' ? s.rr++ % LINES : e[0] % LINES].push(e) }
  for (let guard = 0; guard < 200; guard++) {
    // Finish the earliest piece of work that ends inside this tick, then give idle workers something to do.
    for (const [i, w] of s.w.entries()) if (!w.down && w.line < 0) {
      const todo = s.lines.map((_, x) => x).filter(x => s.lines[x].length && owner(s, x, t) === i && !s.w.some(o => o.line === x)).sort((a, b) => s.lines[a][0][2] - s.lines[b][0][2])
      if (todo.length) { w.line = todo[0]; w.got = s.lines[w.line].splice(0, BATCH); w.end = Math.max(w.end, t - 0.1) + took(w, c, rnd, t) }
    }
    const next = s.w.filter(w => !w.down && w.line >= 0 && w.end <= t).sort((a, b) => a.end - b.end)[0]
    if (!next) break
    const e = next.got.shift()!
    handle(s, c, e, next.end)
    if (c.ack === 'after') s.un[next.line].push(e)
    if (next.got.length) next.end += took(next, c, rnd, t); else next.line = -1
  }
  s.un = s.un.map((u, l) => (Math.round(t * 10) + l * 3) % 20 || s.w[owner(s, l, t)]?.down ? u : [])
  const all = Object.keys(s.seen); if (all.length > 260) for (const k of all.slice(0, all.length - 260)) if (!s.odd.includes(+k)) delete s.seen[+k]
}
const took = (w: W, c: C, rnd: () => number, t: number) => (0.04 + rnd() * 0.08) * (w.slow > t ? 8 : 1) + (c.keep ? LOOKUP : 0)
/** Lines a worker looks after, and the worker with the most unfinished business. */
const mine = (s: S, i: number) => s.lines.map((_, l) => l).filter(l => owner(s, l, s.t) === i || s.w[i].line === l)
const pick = (s: S, a: string) => a && !s.w[+a]?.down ? +a : s.w.map((w, i) => ({ i, up: !w.down, n: sum(mine(s, i).map(l => s.un[l].length)) + w.got.length })).filter(x => x.up).sort((x, y) => y.n - x.n)[0].i

function view(s: S, c: C, t: number): Scene {
  const COLS = 11, odd = (e: Ev) => s.odd.includes(e[0])
  const cells: SCell[] = [], who: SCell[] = []
  for (let l = 0; l < LINES; l++) {
    const i = s.w.findIndex(w => w.line === l), w = s.w[i], own = i >= 0 ? i : owner(s, l, t), q = [...(w ? w.got : []), ...s.lines[l]], used = c.route !== 'one' || l === 0
    // The front of the line is on the right, next to its worker.
    for (let x = COLS - 1; x >= 0; x--) { const e = q[x], more = x === COLS - 1 && q.length > COLS; cells.push(more ? { t: '+' + (q.length - COLS + 1), tone: 'warn' } : e ? { t: `${e[0] % 100}${L[e[1]]}`, tone: odd(e) ? 'bad' : x < (w ? w.got.length : 0) ? 'info' : 'plain' } : { tone: 'dim' }) }
    const me = s.w[own]
    who.push(!used || !me ? { t: '-', tone: 'dim' } : { t: 'ABCDEF'[own] + (me.down ? ' down' : me.slow > t ? ' slow' : ''), tone: me.down ? 'bad' : me.slow > t ? 'warn' : 'ok', act: me.down ? undefined : `crash:${own}` })
  }
  const done = Object.keys(s.seen).map(Number).filter(n => s.seen[n].seq.length > 1 && !s.odd.includes(n)).slice(-(5 - s.odd.length)), show = [...s.odd, ...done]
  const rows = show.map(n => s.seen[n]).map((o, i) => [`${show[i]}`, [...o.seq].map(x => WORD[L.indexOf(x)]).slice(-4).join(', '), WORD[L.indexOf(last(o.seq))], WORD[L.indexOf(best(o.seq))], 10 * (o.seq.split('P').length - 1)])
  return {
    nodes: [{ id: 'shop', kind: 'shop', x: 56, y: 118, name: 'Shop', sub: `${c.rate} orders/s` }],
    grids: [
      { id: 'lines', x: 118, y: 40, cols: COLS, wide: 40, size: 29, title: 'Events waiting. Order number, then N new, P paid, S shipped', cells },
      { id: 'who', x: 590, y: 40, cols: 1, wide: 66, size: 29, title: 'Worker', cells: who },
    ],
    texts: [{ id: 'k', x: 118, y: 234, t: 'The front of each line is on the right. Blue: a worker has it. Click a worker to crash it.' }],
    tables: [{ id: 'orders', x: 40, y: 280, w: 640, title: s.odd.length ? 'Orders that went wrong, then the latest' : 'Latest orders', cols: ['Order', 'Events, in the order they were handled', 'Page says', 'Truth so far', 'Points'], rows, marks: Object.fromEntries(rows.flatMap((r, i) => [...(r[2] !== r[3] ? [[`${i},2`, 'bad' as const]] : []), ...(+r[4] > 10 ? [[`${i},4`, 'bad' as const]] : [])])) }],
  }
}
const hurt = (s: S) => s.wrong + s.twice + s.lost
const newly = (k: 'down' | 'slow') => (a: S, b: S) => b.w.some((w, i) => w[k] && w[k] !== a.w[i]?.[k])
/** True once n seconds have passed after a fault with none of the given harm counted since. */
const survived = (h: { frames: { t: number; s: S; c: C }[]; s: S }, k: 'down' | 'slow', harm: (s: S) => number, n: number) => h.frames.some((f, i) => i > 0 && newly(k)(h.frames[i - 1].s, f.s) && h.frames.at(-1)!.t - f.t >= n && harm(h.s) === harm(f.s))
/** The same, counted from the most recent crash. */
const calmSince = (h: { frames: { t: number; s: S; c: C }[]; s: S }, n: number) => { const f = h.frames.filter((f, i) => i > 0 && newly('down')(h.frames[i - 1].s, f.s)).at(-1); return !!f && h.frames.at(-1)!.t - f.t >= n && hurt(h.s) === hurt(f.s) }

const lab: Lab<S, C> = {
  dt: 0.1, ms: 120,
  cfg: { rate: 6, route: 'any', workers: 3, ack: 'after', keep: 0 },
  controls: [
    { id: 'rate', label: 'Orders', kind: 'number', min: 1, max: 8, unit: '/s', note: 'Each one sends three events' },
    { id: 'route', label: 'Put each event in', kind: 'choice', options: [{ value: 'one', label: 'One line for everything' }, { value: 'any', label: 'The next line in turn' }, { value: 'key', label: 'A line chosen by order number' }] },
    { id: 'workers', label: 'Workers', kind: 'number', min: 1, max: 6 },
    { id: 'ack', label: 'Tick a batch off', kind: 'choice', options: [{ value: 'before', label: 'Before handling it' }, { value: 'after', label: 'After handling it' }], note: 'After a crash, events not ticked off are sent again' },
    { id: 'keep', label: 'Remember handled events for', kind: 'number', min: 0, max: 20, unit: 's', note: 'A repeat inside this time is skipped' },
  ],
  init: c => ({ t: 0, n: 101, soon: [], lines: Array.from({ length: LINES }, () => []), un: Array.from({ length: LINES }, () => []), w: Array.from({ length: c.workers }, free), seen: {}, odd: [], wrong: 0, twice: 0, lost: 0, held: 0, rr: 0 }),
  step, view,
  actions: [
    { id: 'crash', label: 'Crash a worker', tone: 'bad', when: s => s.w.some(w => !w.down), run: (s, c, _r, a) => { const i = pick(s, a), w = s.w[i]; if (c.ack === 'before') s.lost += w.got.length; else for (const l of mine(s, i)) { s.lines[l].unshift(...s.un[l], ...(w.line === l ? w.got : [])); s.un[l] = [] } Object.assign(w, free(), { down: s.t || 0.1 }) } },
    { id: 'slow', label: 'Slow a worker for 5 s', tone: 'bad', when: s => s.w.some(w => !w.down), run: (s, _c, _r, a) => { s.w[pick(s, a)].slow = s.t + 5 } },
  ],
  say: (s, c) => s.w.some(w => w.down) ? (c.ack === 'after' ? 'A worker crashed. The events it had not ticked off go back to the front of the line.' : 'A worker crashed. It had already ticked its events off, so nobody will send them again.')
    : s.held && waiting(s) > FULL - 40 ? 'The lines are full, so the shop has stopped taking orders.'
    : waiting(s) > 40 ? (c.route === 'one' && c.workers > 1 ? 'One line can only have one worker. The others have nothing to do.' : `${num(waiting(s))} events are waiting. The workers can’t keep up.`)
    : s.wrong ? `${num(s.wrong)} order pages show an old status, because an older event was handled last.` : s.twice ? `${num(s.twice)} readers were given their points twice.` : 'Events are handled soon after they happen.',
  readouts: (s, c) => [
    { name: 'Events waiting', value: num(waiting(s)), tone: waiting(s) > 40 ? 'bad' : 'plain' }, { name: 'Wrong order pages', value: num(s.wrong), tone: s.wrong ? 'bad' : 'ok' },
    { name: 'Points given twice', value: num(s.twice), tone: s.twice ? 'bad' : 'ok' }, { name: 'Events lost', value: num(s.lost), tone: s.lost ? 'bad' : 'ok' }, { name: 'Event numbers kept', value: num(c.keep ? ids(s, c, s.t) : 0) },
  ],
  charts: [
    { title: 'Oldest event waiting', unit: 's', floor: 3, series: [{ name: 'Age', get: s => age(s, s.t) }] },
    { title: 'Harm done so far', floor: 10, series: [{ name: 'Wrong pages', get: s => s.wrong }, { name: 'Double points', get: s => s.twice }] },
  ],
  missions: {
    explore: {
      title: 'Add a worker and see nothing change', say: 'Every order now sends three events: new, paid, shipped. They wait in **one line**, and one worker reads them to update the order page. It can’t keep up. Get the page up to date.',
      setup: { cfg: { rate: 6, route: 'one', workers: 1 }, script: [['wait', 60]] },
      tasks: [{ text: 'Run at least 2 workers on one line for 2 seconds', done: h => h.held(20, (_s, c) => c.route === 'one' && c.workers > 1) }, { text: 'Put events in more than one line', done: h => h.c.route !== 'one' }, { text: 'Keep the oldest event under 1 second old for 3 seconds', done: h => h.t > 3 && h.frames.filter(f => f.t > h.frames.at(-1)!.t - 3).every(f => age(f.s, f.t) < 1) }],
      hints: ['Add workers first and watch the Worker column.', 'Only one worker may read a line, or two of them could race. So the number of lines limits the number of workers.', 'Choose any setting with six lines, then use 4 or more workers.'],
      learned: 'A line is read by one worker at a time. To share the work you need more lines, and then the choice of line starts to matter. Any pages that went wrong did so as you switched: new events overtook the ones still waiting in the old line.',
      solve: [['set', { workers: 3 }], ['wait', 25], ['set', { route: 'key' }], ['set', { workers: 5 }], ['wait', 160]],
    },
    simulate: {
      title: 'Keep up on publication day, cheaply', say: 'A Field Guide to Fog is out and orders reach **8 a second**. Keep the order page less than a second behind and never wrong, with as few workers as you can.',
      setup: { cfg: { rate: 8, route: 'any', workers: 1 } },
      tasks: [{ text: 'Let the oldest event wait more than 2 seconds', done: h => h.frames.some(f => age(f.s, f.t) > 2) }, { text: 'Stay under 1.5 seconds for 6 seconds', done: h => h.t > 6 && h.frames.filter(f => f.t > h.frames.at(-1)!.t - 6).every(f => age(f.s, f.t) < 1.5) }, { text: 'Do that with 4 workers or fewer and no new wrong pages', done: h => { const f = h.frames.filter(f => f.t > h.frames.at(-1)!.t - 6); return h.t > 6 && f.every(x => age(x.s, x.t) < 1.5 && x.c.workers <= 4 && x.c.route === 'key' && x.s.wrong <= f[0].s.wrong) } }],
      hints: ['Eight orders a second is 24 events a second. A worker handles about 12.', 'Two workers have no room to spare. Add another, and look at the wrong pages.', 'Taking lines in turn lets two workers hold the same order. Choose the line by order number.'],
      learned: 'With a line per order number, events for different orders overtake each other freely and events for one order never do. That is all the ordering most systems need.',
      solve: [['wait', 60], ['set', { route: 'key' }], ['set', { workers: 4 }], ['wait', 140]],
    },
    break: {
      title: 'Ship an order before it’s paid', say: 'Events take the next line in turn, and all has been well for weeks. **Slow one worker down** and watch the order pages. Then crash one and watch the points.',
      setup: { cfg: { rate: 6, route: 'any', workers: 4 }, script: [['wait', 20]] },
      tasks: [{ text: 'Slow a worker down', done: h => h.used('slow') > 0 }, { text: 'Get 8 more wrong order pages', done: h => h.s.wrong - h.frames[0].s.wrong >= 8 }, { text: 'Crash workers until someone gets points twice', done: h => h.used('crash') > 0 && h.s.twice > h.frames[0].s.twice }],
      hints: ['Press play after each fault. The slow worker’s lines fall behind the others.', 'An order’s paid event may be in a slow line while its shipped event is in a quick one.', 'Click a worker while it has blue events beside it. If nobody loses out, crash another.'],
      learned: 'Nothing failed here in the usual sense. Every event was delivered. Some came late and some came **twice**, and the code assumed neither could happen.',
      solve: [['do', 'slow'], ['wait', 60], ['do', 'crash'], ['wait', 30], ['do', 'crash'], ['wait', 30], ['do', 'crash'], ['wait', 40]],
    },
    fix: {
      title: 'Make late and double harmless', say: 'Same shop, same faults. First keep each order’s events in order. Then crash a worker: **nothing lost, nothing counted twice**.',
      setup: { cfg: { rate: 6, route: 'any', workers: 4 }, script: [['wait', 20]] },
      tasks: [{ text: 'Slow a worker with no new wrong page in 5 seconds', done: h => survived(h, 'slow', s => s.wrong, 5) }, { text: 'Crash a worker, and 6 seconds later nothing is lost, doubled or wrong', done: h => survived(h, 'down', hurt, 6) && h.c.keep > 0 }, { text: 'Crash 3 in all, still with no harm in the last 6 seconds', done: h => h.used('crash') >= 3 && calmSince(h, 6) }],
      hints: ['Start with which line an event goes to.', 'Ticking events off early swaps doubles for losses. Look at both numbers.', 'Tick off after handling, and remember event numbers for longer than a takeover lasts: up to 2 seconds since the last tick, 2 more to notice the crash, and then the backlog.'],
      learned: 'Order comes from the line, and safety comes from the handler. Delivery will be **at least once**, so make handling an event a second time do nothing.',
      solve: [['set', { route: 'key' }], ['set', { keep: 8 }], ['do', 'slow'], ['wait', 55], ['do', 'crash'], ['wait', 65], ['do', 'crash'], ['wait', 5], ['do', 'crash'], ['wait', 70]],
    },
  },
  prove: {
    title: 'Run Inkwell’s order events for a year', say: 'Set it up for 8 orders a second. The tests run a normal minute, slow a worker and crash three. **4 workers at most, and 220 event numbers kept at most.**',
    start: { rate: 8, route: 'any', workers: 3, ack: 'after', keep: 0 }, hints: ['Decide what goes in one line before you count workers.', 'After a crash, compare what is lost with what is doubled.', 'Each second of memory keeps about 24 event numbers. A repeat can arrive 4 seconds after the first, or later if there’s a backlog.'],
    checks: c0 => {
      const c = { ...c0, rate: 8 }, seeds = [1, 2, 3], worst = (f: (k: number) => number) => Math.max(...seeds.map(f))
      const calm = seeds.map(k => run(lab, c, 400, [], k)), slow = seeds.map(k => run(lab, c, 260, [[60, 'slow'], [130, 'slow']], k).at(-1)!), crash = seeds.map(k => run(lab, c, 420, [[60, 'crash'], [163, 'crash'], [266, 'crash']], k))
      const old = worst(k => { const a = calm[k - 1].slice(100).map(f => age(f.s, f.t)).sort((x, y) => x - y); return a[Math.floor(a.length * 0.95)] }), end = crash.map(f => f.at(-1)!), kept = Math.max(...calm.map(f => c.keep ? ids(f.at(-1)!.s, c, f.at(-1)!.t) : 0))
      const bad = Math.max(...slow.map(f => f.s.wrong), ...end.map(f => f.s.wrong)), dbl = Math.max(...end.map(f => f.s.twice)), lost = Math.max(...end.map(f => f.s.lost))
      return [
        { name: 'Up to date', pass: old < 1.5, got: `The oldest event waited ${num(old, 1)} s on a normal day`, want: 'under 1.5 s, 95% of the time' },
        { name: 'Order pages', pass: !bad, got: bad ? `${bad} pages showed an old status` : 'Every page was right', want: 'none wrong' },
        { name: 'Points', pass: !dbl, got: dbl ? `${dbl} readers got points twice` : 'Everyone got their points once', want: 'none twice' },
        { name: 'Nothing lost', pass: !lost, got: lost ? `${lost} events were never handled` : 'Every event was handled', want: 'none lost' },
        { name: 'Cost', pass: c.workers <= 4 && kept <= 220, got: `${c.workers} workers, ${num(kept)} event numbers kept`, want: '4 workers and 220 numbers at most' },
      ]
    },
    answer: { route: 'key', workers: 4, ack: 'after', keep: 7 },
    wrong: [{ route: 'one', workers: 4, keep: 7 }, { route: 'key', workers: 4, ack: 'before', keep: 7 }, { route: 'key', workers: 4, ack: 'after', keep: 0 }, { route: 'any', workers: 4, ack: 'after', keep: 7 }, { route: 'key', workers: 4, ack: 'after', keep: 2 }, { route: 'key', workers: 6, keep: 20 }],
    questions: [
      { kind: 'choice', ask: 'Readers’ address changes and orders are both events. A parcel must go to the address the reader had set before ordering. What should choose the line?', options: [{ text: 'The type of event', why: 'Then an address change and an order sit in different lines, and either can be handled first.' }, { text: 'The order number', why: 'An address change has no order number. The two could still overtake each other.' }, { text: 'The reader’s number', right: true, why: 'Yes. Everything about one reader stays in one line, so the address change is handled before the order that follows it.' }] },
      { kind: 'choice', ask: 'A worker handles “order paid” by charging a card, then crashes before ticking the event off. What happens next?', options: [{ text: 'The event is sent again, and the card is charged again unless the handler checks', right: true, why: 'Yes. The broker can’t know the work was done. Only the handler, or the payment service, can recognise the repeat.' }, { text: 'Nothing, because the card was charged', why: 'The broker only knows what was ticked off.' }, { text: 'The event is lost', why: 'That happens when events are ticked off before the work is done.' }] },
      { kind: 'number', ask: 'Handling one event takes 50 ms. You expect 90 events a second and want workers no more than 75% busy. How many workers do you need?', unit: 'workers', answer: 6, within: 0, right: 'Right. One worker does 20 a second, or 15 at 75% busy, and 90 ÷ 15 is 6. You also need at least 6 lines.', wrong: 'One worker handles 1,000 ÷ 50 = 20 a second. Take 75% of that, then divide.' },
      { kind: 'order', ask: 'Put the safe way to handle one event in order.', items: ['Take the event from the line', 'Check whether its number was handled before', 'Save the change and the event number in one transaction', 'Tick the event off'], right: 'Right. A crash at any point either repeats harmless work or changes nothing.', wrong: 'Ticking off comes last. The change and the event number must be saved together, or a crash between them brings the problem back.' },
    ],
    model: 'Checkout, payments and the warehouse publish events. Anyone who cares subscribes, and the publisher doesn’t wait for them.\n\nWe choose the line by order number, so one order’s events are handled in the order they happened. Different orders can overtake each other.\n\nWorkers tick events off after handling them. After a crash some events come again, so each handler stores the event number with its change and skips repeats. **We remember numbers for 7 seconds here; in real life it would be days.**\n\nWe watch the age of the oldest waiting event. The price is that the order page is always slightly behind.',
    checklist: ['Says what must stay in order, and what needn’t', 'Says what happens to an event when a worker crashes', 'Makes a repeated event harmless', 'Admits that other parts see the news late'],
    compare: { head: ['Way to tell others', 'Good for', 'Watch out for'], rows: [['Call each service directly', 'An answer you need now', 'You fail when they fail'], ['Event with only a number', 'Small, private messages', 'Everyone calls you back for details'], ['Event that carries the data', 'Receivers that work while you’re down', 'Copies of data that lag behind'], ['One line for everything', 'Strict order across the whole business', 'One worker’s speed is the limit']] },
  },
}
export default lab
