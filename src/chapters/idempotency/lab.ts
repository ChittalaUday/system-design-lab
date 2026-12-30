import { num, run, sum, type Lab, type Rnd } from '../../lab/kit.ts'
import type { Scene, SLanes, Tone } from '../../scene/types.ts'

// Each order costs £14.99. The reader's line takes 0.3 to 0.5 s each way and may lose a message. Checkout and the card company
// are 0.2 s apart and lose nothing. A card charge takes 1 to 2.5 s. Restarting checkout takes 1.5 s and forgets its work in hand,
// but not what it has written down. A key that was claimed over 4 s ago by a request that never finished may be taken over.
// Sending the parcel and marking the key as done are one database transaction.
// If the app doesn't retry, impatient readers tap again after 4 s. Everyone stops after 6 tries.
const DOWN = 1.5, LEASE = 4, TRIES = 6, SPAN = 9, RUSH = 40
type C = { loss: number; key: string; claim: boolean; pass: boolean; auto: boolean; wait: number; keep: number }
type Kind = 'pay' | 'reply' | 'charge' | 'receipt'
interface Msg { id: number; o: number; kind: Kind; key: string; text: string; t0: number; t1: number; lost: boolean; ok: boolean }
interface Order { id: number; start: number; tries: number; sent: number; paid: number; charges: number; parcels: number; lostAsk: number; lostReply: number; last: string; crowd: boolean; more: number[] }
interface S { t: number; n: number; focus: number; orders: Order[]; msgs: Msg[]; log: Msg[]; keys: { key: string; o: number; done: boolean; at: number }[]; card: { key: string; o: number; at: number }[]; bank: { o: number; key: string; at: number; again: boolean }[]; jobs: { o: number; key: string }[]; down: number; downs: [number, number][]; drop: Kind | ''; asks: number }
const ord = (s: S, id = s.focus) => s.orders.find(o => o.id === id)!
const order = (id: number, start: number, crowd = false): Order => ({ id, start, tries: 0, sent: -1, paid: 0, charges: 0, parcels: 0, lostAsk: 0, lostReply: 0, last: '', crowd, more: [] })
const extra = (s: S) => sum(s.orders.map(o => Math.max(0, o.charges - 1))), boxes = (s: S) => sum(s.orders.map(o => Math.max(0, o.parcels - 1)))

function send(s: S, rnd: Rnd, c: C, o: number, kind: Kind, key: string, text: string, ok = true) {
  const line = kind === 'pay' || kind === 'reply', x = ord(s, o)
  const lost = line && (s.drop === kind && o === s.focus || rnd() * 100 < c.loss); if (lost && s.drop === kind && o === s.focus) s.drop = ''
  if (lost) { if (kind === 'pay') x.lostAsk++; else x.lostReply++ }
  const m: Msg = { id: ++s.n, o, kind, key, text, t0: +s.t.toFixed(2), t1: +(s.t + (line ? 0.3 + rnd() * 0.2 : 0.2)).toFixed(2), lost, ok }
  s.msgs.push(m); if (o === s.focus) s.log = [...s.log.slice(-23), { ...m }]
}
function tap(s: S, c: C, rnd: Rnd, o: Order) {
  if (o.paid || o.tries >= TRIES) return
  o.tries++; o.sent = s.t; s.asks++
  const key = c.key === 'none' ? '' : c.key === 'order' ? `K${o.id}` : `K${o.id}-${o.tries}`; o.last = key
  send(s, rnd, c, o.id, 'pay', key, key ? `pay, key ${key}` : 'pay £14.99')
}
const later = (s: S, m: Omit<Msg, 'id' | 't0' | 't1' | 'lost'>, after: number) => { const x = { ...m, id: ++s.n, lost: false, t0: +(s.t + after).toFixed(2), t1: +(s.t + after + 0.2).toFixed(2) }; s.msgs.push(x); if (m.o === s.focus) s.log = [...s.log.slice(-23), { ...x }] }
function arrive(s: S, c: C, rnd: Rnd, m: Msg) {
  const up = s.t >= s.down
  if (m.kind === 'pay') {
    if (!up) return
    const row = m.key ? s.keys.find(k => k.key === m.key) : undefined
    if (row?.done) return send(s, rnd, c, m.o, 'reply', m.key, 'paid (saved answer)')
    if (row && s.t - row.at < LEASE) return send(s, rnd, c, m.o, 'reply', m.key, 'still working', false)
    if (m.key && c.claim) { if (row) row.at = s.t; else s.keys.push({ key: m.key, o: m.o, done: false, at: s.t }) }
    s.jobs.push({ o: m.o, key: m.key }); send(s, rnd, c, m.o, 'charge', c.pass ? m.key : '', c.pass && m.key ? `charge, key ${m.key}` : 'charge £14.99')
  } else if (m.kind === 'charge') {
    const was = m.key ? s.card.find(k => k.key === m.key) : undefined, at = was ? Math.max(was.at, s.t + 0.1) : +(s.t + 1 + rnd() * 1.5).toFixed(1)
    if (!was) { if (m.key) s.card.push({ key: m.key, o: m.o, at }); s.bank.push({ o: m.o, key: m.key, at, again: false }) }
    later(s, { o: m.o, kind: 'receipt', key: m.key, text: was ? 'already charged' : 'charged', ok: true }, at - s.t)
  } else if (m.kind === 'receipt') {
    const j = s.jobs.findIndex(x => x.o === m.o); if (!up || j < 0) return // checkout has restarted: nobody is waiting for this
    const { key } = s.jobs.splice(j, 1)[0], row = key ? s.keys.find(k => k.key === key) : undefined
    if (!(row?.done && c.claim)) ord(s, m.o).parcels++
    if (row) { row.done = true; row.at = s.t } else if (key) s.keys.push({ key, o: m.o, done: true, at: s.t })
    send(s, rnd, c, m.o, 'reply', key, 'paid')
  } else if (m.ok && !ord(s, m.o).paid) ord(s, m.o).paid = s.t
}
function step(s: S, c: C, rnd: Rnd, t: number) {
  s.t = t
  for (const b of s.bank) if (!b.again && b.at <= t + 1e-6) { ord(s, b.o).charges++; b.again = true }
  const here = s.msgs.filter(m => m.t1 <= t + 1e-6); s.msgs = s.msgs.filter(m => m.t1 > t + 1e-6)
  for (const m of here) if (!m.lost) arrive(s, c, rnd, m)
  s.keys = s.keys.filter(k => !k.done || t - k.at < c.keep)
  for (const o of s.orders) if (o.more.length && t >= o.more[0] - 1e-6) { o.more.shift(); tap(s, c, rnd, o) }
  const f = ord(s), next = f.crowd && f.paid && t - f.paid > 1.5 ? (s.orders.find(o => !o.tries) ?? s.orders.find(o => !o.paid)) : undefined; if (next) { s.focus = next.id; s.log = [] } // follow the crowd
  for (const o of s.orders) if (!o.paid && o.start <= t && (o.crowd && !o.tries || o.tries && (c.auto || o.crowd) && t - o.sent >= (c.auto ? c.wait : 4) - 1e-6)) tap(s, c, rnd, o)
  s.log = s.log.filter(m => m.t1 > t - SPAN)
}
const times = (n: number) => n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`
const focusNew = (s: S) => { const id = Math.max(...s.orders.map(o => o.id)) + 1; s.orders = [...s.orders.slice(-60), order(id, s.t)]; s.focus = id; s.log = [] }
const ready = (s: S) => { if (ord(s).paid) focusNew(s) }

function view(s: S, c: C): Scene {
  const off = Math.max(0, s.t - SPAN + 1.5), o = ord(s), log = s.log.filter(m => m.t0 >= off && m.t0 <= s.t), who: Record<Kind, [number, number]> = { pay: [0, 1], charge: [1, 2], receipt: [2, 1], reply: [1, 0] }
  const lanes: SLanes = {
    id: 'l', x: 20, y: 20, w: 440, h: 440, span: SPAN, now: s.t - off, actors: ['Reader’s app', 'Checkout', 'Card company'],
    msgs: log.map(m => { const fly = !m.lost && (m.kind === 'pay' || m.kind === 'reply') && (s.t - m.t0) / (m.t1 - m.t0) < 0.55; return { from: who[m.kind][0], to: who[m.kind][1], t0: m.t0 - off, t1: m.t1 - off, label: m.text, lost: m.lost, act: fly ? `cut:${m.id}` : undefined, tone: (m.kind === 'charge' ? 'info' : m.kind === 'receipt' ? (m.text === 'charged' ? 'warn' : 'ok') : m.kind === 'reply' ? (m.ok ? 'ok' : 'warn') : 'plain') as Tone } }),
    bars: s.downs.filter(([a]) => a >= off).map(([a, b]) => ({ actor: 1, t0: a - off, t1: Math.min(b, s.t) - off, tone: 'bad' as Tone, label: 'restarting' })),
  }
  const keys = s.keys.slice(-4).reverse(), many = crowd(s), bills = many.length ? [] : s.orders.filter(x => x.charges || x.parcels || x.id === s.focus).slice(-5).reverse()
  return {
    h: 475, lanes: [lanes],
    tables: [
      { id: 'keys', x: 485, y: 40, w: 220, title: 'Checkout’s notes', cols: ['Key', 'State'], rows: keys.length ? keys.map(k => [k.key, k.done ? 'done, answer kept' : 'being worked on']) : [['none', 'nothing written']], marks: Object.fromEntries(keys.map((k, i) => [String(i), k.done ? 'ok' as Tone : 'warn' as Tone])) },
      ...(many.length ? [] : [{ id: 'bank', x: 485, y: 215, w: 220, title: 'What really happened', cols: ['Order', 'Charges', 'Parcels'], rows: bills.map(b => [b.id, b.charges, b.parcels]), marks: Object.fromEntries(bills.flatMap((b, i) => [...(b.charges > 1 ? [[`${i},1`, 'bad' as Tone]] : []), ...(b.parcels > 1 ? [[`${i},2`, 'bad' as Tone]] : [])])) }]),
    ],
    grids: many.length ? [{ id: 'crowd', x: 485, y: 215, cols: 10, size: 22, title: '40 orders: charges for each', cells: many.map(x => ({ t: x.charges ? String(x.charges) : '', solid: x.paid > 0 || x.charges > 1, tone: (x.charges > 1 || x.parcels > 1 ? 'bad' : x.paid ? 'ok' : x.tries ? 'warn' : 'dim') as Tone })) }] : [],
    texts: [...(many.length ? [{ id: 'hint', x: 485, y: 325, t: 'Solid: the reader has an answer.\nRed: charged more than once.' }] : []), { id: 'app', x: 485, y: 405, t: `The app shows, for order ${o.id}:`, size: 'sm' }, { id: 'says', x: 485, y: 432, t: o.paid ? 'Paid, thank you' : !o.tries ? 'Pay £14.99' : o.tries >= TRIES && s.t - o.sent > 6 ? 'We’re not sure' : 'Paying…', size: 'lg', tone: o.paid ? 'ok' : o.tries ? 'warn' : 'plain' }],
  }
}
const best: Partial<C> = { key: 'order', claim: true, pass: true, auto: true, wait: 4, keep: 60 }
const crowd = (s: S) => s.orders.filter(o => o.crowd), answered = (s: S) => crowd(s).filter(o => o.paid), wait = (s: S) => { const a = answered(s); return a.length ? sum(a.map(o => o.paid - o.start)) / a.length : 0 }, per = (s: S) => { const a = crowd(s).filter(o => o.tries); return a.length ? sum(a.map(o => o.tries)) / a.length : 0 }
const lab: Lab<S, C> = {
  dt: 0.1, ms: 120,
  cfg: { loss: 0, key: 'none', claim: false, pass: false, auto: false, wait: 4, keep: 60 },
  controls: [
    { id: 'key', label: 'The app sends', kind: 'choice', options: [{ value: 'none', label: 'No key' }, { value: 'tap', label: 'A new key for every try' }, { value: 'order', label: 'One key for the order' }] },
    { id: 'claim', label: 'Write the key down before charging', kind: 'toggle', note: 'Otherwise it’s written when the charge is done', when: c => c.key !== 'none' },
    { id: 'pass', label: 'Give the key to the card company too', kind: 'toggle', when: c => c.key !== 'none' },
    { id: 'keep', label: 'Keep finished keys for', kind: 'number', min: 5, max: 120, step: 5, unit: 's', when: c => c.key !== 'none' },
    { id: 'auto', label: 'App tries again by itself', kind: 'toggle', note: 'With the same request' },
    { id: 'wait', label: 'Try again after', kind: 'number', min: 1, max: 12, unit: 's', when: c => c.auto },
    { id: 'loss', label: 'Messages lost on the reader’s line', kind: 'number', min: 0, max: 40, step: 5, unit: '%' },
  ],
  init: () => ({ t: 0, n: 0, focus: 1, orders: [order(1, 0)], msgs: [], log: [], keys: [], card: [], bank: [], jobs: [], down: 0, downs: [], drop: '', asks: 0 }),
  step, view,
  actions: [
    { id: 'tap', label: 'Tap Pay', tone: 'ok', run: (s, c, rnd) => { ready(s); tap(s, c, rnd, ord(s)) } },
    { id: 'three', label: 'Tap Pay three times', run: (s, c, rnd) => { ready(s); tap(s, c, rnd, ord(s)); ord(s).more = [s.t + 0.5, s.t + 1] } },
    { id: 'ask', label: 'Lose the next request', tone: 'bad', when: s => s.drop !== 'pay', run: s => { s.drop = 'pay' } },
    { id: 'reply', label: 'Lose the next reply', tone: 'bad', when: s => s.drop !== 'reply', run: s => { s.drop = 'reply' } },
    { id: 'crash', label: 'Restart checkout mid-charge', tone: 'bad', when: s => s.jobs.some(j => j.o === s.focus) && s.t >= s.down, run: s => { s.down = s.t + DOWN; s.downs = [...s.downs.slice(-3), [s.t, s.down]]; s.jobs = [] } },
    { id: 'late', label: 'An old request turns up late', tone: 'bad', when: s => ord(s).paid > 0, run: (s, _c) => { const o = ord(s); later(s, { o: o.id, kind: 'pay', key: o.last, text: 'pay, delayed copy', ok: true }, 0) } },
    { id: 'rush', label: `${RUSH} readers pay on a train`, run: s => { const id = Math.max(...s.orders.map(o => o.id)) + 1; s.orders = Array.from({ length: RUSH }, (_, i) => order(id + i, +(s.t + 0.1 + i * 0.2).toFixed(1), true)); s.focus = id; s.msgs = []; s.log = []; s.jobs = []; s.bank = [] } },
    { id: 'cut', label: 'Lose this message', hidden: true, tone: 'bad', run: (s, _c, _r, a) => { const lose = (m?: Msg) => { if (m) { m.lost = true } }; const m = s.msgs.find(x => x.id === +a); if (!m || m.lost) return; lose(m); lose(s.log.find(x => x.id === +a)); if (m.kind === 'pay') ord(s, m.o).lostAsk++; else ord(s, m.o).lostReply++ } },
  ],
  say: (s, c) => {
    const o = ord(s), last = s.log.filter(m => m.t0 <= s.t).at(-1)
    if (o.charges > 1 || o.parcels > 1) return `Order ${o.id} has been charged ${times(o.charges)} and sent ${times(o.parcels)}. The reader wanted one book.`
    if (s.t < s.down) return 'Checkout is restarting. It has forgotten what it was doing, but not what it wrote down.'
    if (s.drop) return `The next ${s.drop === 'pay' ? 'request from the app' : 'reply to the app'} will be lost.`
    if (!o.tries) return 'The basket is ready. Nothing has been sent yet.'
    if (o.paid) return s.t - o.paid < 3 && o.tries > 1 ? `Paid after ${o.tries} tries, and charged ${times(o.charges)}.` : `Order ${o.id} is paid and confirmed.`
    if (last?.lost) return last.kind === 'pay' ? 'The request was lost. Checkout never heard of it, and the app can’t tell.' : 'The reply was lost. The reader has paid, and the app can’t tell.'
    if (last && !last.ok) return 'Checkout knows this key and is still working on it, so it doesn’t start again.'
    return c.auto && s.t - o.sent > 1 ? 'The app is waiting for an answer.' : 'The payment is on its way.'
  },
  readouts: s => [{ name: 'Extra charges', value: extra(s) ? `${extra(s)} × £14.99` : 'None', tone: extra(s) ? 'bad' : 'ok' }, { name: 'Extra parcels', value: num(boxes(s)), tone: boxes(s) ? 'bad' : 'ok' }, { name: 'Requests for each order', value: num(crowd(s).length ? per(s) : ord(s).tries, crowd(s).length ? 1 : 0) }, { name: 'Wait for an answer', value: crowd(s).length ? `${num(wait(s), 1)} s average` : ord(s).paid ? `${num(ord(s).paid - ord(s).start, 1)} s` : 'no answer yet' }, { name: 'Keys on file', value: num(s.keys.length) }],
  charts: [{ title: 'Extra charges', floor: 4, series: [{ name: 'So far', get: extra }] }, { title: 'Keys on file', floor: 50, series: [{ name: 'Keys', get: s => s.keys.length }] }],
  missions: {
    explore: {
      title: 'Lose a message, two ways', say: 'A reader on a train taps **Pay**. The line drops messages. To the app, a lost request and a lost reply look exactly the same: silence. See what each one costs when the reader taps again.',
      tasks: [{ text: 'Pay for an order and see it confirmed', done: h => h.ever(s => s.orders.some(o => o.paid > 0 && o.charges === 1)) }, { text: 'Lose a request, tap again, and be charged once', done: h => h.ever(s => s.orders.some(o => o.paid > 0 && o.lostAsk > 0 && !o.lostReply && o.tries > 1 && o.charges === 1)) }, { text: 'Lose a reply, tap again, and be charged twice', done: h => h.ever(s => s.orders.some(o => o.lostReply > 0 && o.charges > 1)) }],
      hints: ['Tap Pay and press play. Follow the message down the picture.', 'Press Lose the next request before you tap. Wait a moment, then tap again.', 'Once an order is paid, the next tap starts a new one. Lose the next reply, tap, wait 3 seconds, tap again.'],
      learned: 'After silence you can’t know whether the work was done. If you don’t retry, some orders are lost. If you do, **some are done twice**.',
      solve: [['do', 'tap'], ['wait', 45], ['do', 'ask'], ['do', 'tap'], ['wait', 15], ['do', 'tap'], ['wait', 40], ['do', 'reply'], ['do', 'tap'], ['wait', 40], ['do', 'tap'], ['wait', 35]],
    },
    simulate: {
      title: 'Forty readers on one train', say: 'One message in five is lost on this line. The app now tries again by itself. Send the crowd and count the damage. Then find a key and a waiting time that **charge nobody twice** without pestering checkout or keeping readers waiting.',
      setup: { cfg: { loss: 20, auto: true, wait: 1 } },
      tasks: [{ text: 'Send 40 readers and see at least 5 extra charges', done: h => h.used('rush') > 0 && extra(h.s) >= 5 }, { text: 'Get all 40 an answer with no extra charges', done: h => crowd(h.s).length === RUSH && answered(h.s).length === RUSH && !extra(h.s) }, { text: 'Do it with 2.2 requests or fewer for each order, and under 7 seconds’ wait on average', done: h => crowd(h.s).length === RUSH && answered(h.s).length === RUSH && !extra(h.s) && per(h.s) <= 2.2 && wait(h.s) < 7 }],
      hints: ['Press the crowd button with no key and watch the extra charges climb.', 'One key for the order, written down before charging. Then send the crowd again.', 'A charge can take 3.5 seconds in all. An app that tries again after 1 second asks twice for nothing. Try 4.'],
      learned: 'With a key, a retry is only a question asked again. Then the waiting time is a matter of manners and speed: longer than a normal answer, shorter than a reader’s patience.',
      solve: [['do', 'rush'], ['wait', 90], ['set', { key: 'order' }], ['set', { claim: true }], ['set', { wait: 4 }], ['do', 'rush'], ['wait', 260]],
    },
    break: {
      title: 'Find the holes in Theo’s version', say: 'Theo’s app sends one key for each order. Checkout looks for the key, charges the card, **then** writes the key down. It works in every test he wrote. Charge somebody twice anyway.',
      setup: { cfg: { key: 'order' } },
      tasks: [{ text: 'Charge an order twice without losing a message', done: h => h.ever((s, c) => c.key === 'order' && s.orders.some(o => o.charges > 1 && !o.lostAsk && !o.lostReply && s.downs.every(d => d[0] < o.start))) }, { text: 'Turn on “write the key down before charging”, and still charge twice', done: h => h.used('crash') > 0 && h.ever((s, c) => c.claim && c.key === 'order' && s.downs.some(d => ord(s).charges > 1 && ord(s).start <= d[0])) }, { text: 'Charge once and send two parcels', done: h => h.ever((s, c) => c.key === 'order' && s.orders.some(o => o.charges === 1 && o.parcels > 1)) }],
      hints: ['Story of the day: a reader on a train taps Pay three times. Do that first, before you restart anything.', 'Checkout can restart after asking for the money and before noting that it was paid. Restart it mid-charge, wait 4 seconds and tap again.', 'Now give the card company the key, stop writing it down first, and tap three times.'],
      learned: 'Checking and then acting leaves a gap that a second request can fall into. A crash leaves a different gap: **money taken, nothing noted**. Each safeguard closes one of them.',
      solve: [['do', 'three'], ['wait', 45], ['set', { claim: true }], ['do', 'tap'], ['wait', 10], ['do', 'crash'], ['wait', 42], ['do', 'tap'], ['wait', 45], ['set', { claim: false }], ['set', { pass: true }], ['do', 'three'], ['wait', 45]],
    },
    fix: {
      title: 'One charge and one parcel, whatever happens', say: 'Build checkout so that a reader can tap as often as they like, on any line, through a restart. Even a **copy of the request that arrives long after** must do nothing.',
      setup: { cfg: { key: 'tap', keep: 5 } },
      tasks: [{ text: 'Tap three times: one charge, one parcel, confirmed', done: h => h.used('three') > 0 && h.ever(s => s.orders.some(o => o.tries >= 3 && o.paid > 0 && s.t - o.paid > 2 && o.charges === 1 && o.parcels === 1)) }, { text: 'Restart mid-charge: one charge, one parcel, confirmed', done: h => h.used('crash') > 0 && h.ever(s => s.downs.some(d => { const o = ord(s); return o.start <= d[0] && o.paid > d[0] && s.t - o.paid > 2 && o.charges === 1 && o.parcels === 1 })) }, { text: 'Deliver an old request 10 seconds after paying, and charge nothing', done: h => h.used('late') > 0 && h.ever(s => { const o = ord(s), m = s.log.find(x => x.text === 'pay, delayed copy'); return !!m && o.paid > 0 && m.t0 - o.paid >= 10 && s.t - m.t0 > 3.5 && o.charges === 1 && o.parcels === 1 }) }],
      hints: ['A new key for every try tells checkout that each one is a new purchase.', 'One hole is closed by writing the key first, the other by passing it on. You need both.', 'A key that’s been thrown away can’t protect anyone. Keep finished keys longer than the oldest request that might still arrive.'],
      learned: 'One key per intention, claimed before the work, passed on to everyone who does part of it, and kept until no copy can still be travelling.',
      solve: [['set', { key: 'order' }], ['set', { claim: true }], ['set', { pass: true }], ['set', { keep: 60 }], ['do', 'three'], ['wait', 60], ['do', 'tap'], ['wait', 10], ['do', 'crash'], ['wait', 42], ['do', 'tap'], ['wait', 140], ['do', 'late'], ['wait', 45]],
    },
  },
  prove: {
    title: 'Take money once', say: 'Set up payments for the phone app. The tests send crowds over a line that loses one message in seven, tap three times, restart checkout mid-charge and deliver an old request 30 seconds late. Storage allows about **120 keys on file** at once.',
    start: { auto: true, wait: 2, keep: 10 }, hints: ['Start with whose key it is: the try’s or the order’s?', 'Two different faults need two different safeguards.', 'The late copy sets the least time to keep keys, and storage sets the most.'],
    checks: c0 => {
      const c = { ...c0, loss: 15 }, calm = { ...c0, loss: 0 }, K = [1, 2, 3], end = (f: { s: S }[]) => f.at(-1)!.s
      const crowds = K.map(k => run(lab, c, 420, [[5, 'rush']], k)), more = sum(crowds.map(f => extra(end(f)) + boxes(end(f)))), got = sum(crowds.map(f => answered(end(f)).length)), asks = sum(crowds.map(f => per(end(f)))) / 3, slow = sum(crowds.map(f => wait(end(f)))) / 3
      const one = (script: [number, string][], n: number) => K.map(k => ord(end(run(lab, calm, n, script, k)))), bad = (o: Order[]) => o.filter(x => x.charges !== 1 || x.parcels !== 1).length, tell = (o: Order[]) => { const w = o.find(x => x.charges !== 1 || x.parcels !== 1) ?? o[0]; return `${w.charges} ${w.charges === 1 ? 'charge' : 'charges'}, ${w.parcels} ${w.parcels === 1 ? 'parcel' : 'parcels'}` }
      const three = one([[2, 'three']], 120), crash = one([[2, 'tap'], [12, 'crash'], [70, 'tap']], 150), late = one([[2, 'tap'], [360, 'late']], 420), file = c.key === 'none' ? 0 : (RUSH * c.keep) / 20
      return [
        { name: 'Three crowds on a bad line', pass: !more && got >= RUSH * 3 - 1, got: more ? `${more} extra charges or parcels` : `${got} of ${RUSH * 3} answered, nothing twice`, want: 'nothing twice, and all but 1 answered' },
        { name: 'Three quick taps', pass: !bad(three), got: tell(three), want: '1 charge and 1 parcel' },
        { name: 'A restart mid-charge', pass: !bad(crash), got: tell(crash), want: '1 charge and 1 parcel' },
        { name: 'A copy 30 seconds late', pass: !bad(late), got: tell(late), want: '1 charge and 1 parcel' },
        { name: 'Manners and speed', pass: asks <= 2.2 && slow <= 5.5, got: `${num(asks, 1)} requests an order, ${num(slow, 1)} s to an answer`, want: '2.2 requests and 5.5 seconds at most' },
        { name: 'Keys on file', pass: file <= 120, got: `${num(file)} at two orders a second`, want: '120 at most' },
      ]
    },
    answer: { ...best, keep: 45 }, wrong: [{ ...best, key: 'tap', keep: 45 }, { ...best, claim: false, keep: 45 }, { ...best, pass: false, keep: 45 }, { ...best, keep: 10 }, { ...best, keep: 45, wait: 1 }, { ...best, keep: 45, wait: 12 }, { ...best, keep: 120 }],
    questions: [
      { kind: 'choice', ask: 'Which of these can you safely send twice as it stands?', options: [{ text: 'Add 1 to the stock of Nine Small Rivers', why: 'Twice adds 2. The result depends on how often it runs.' }, { text: 'Set the stock of Nine Small Rivers to 12', right: true, why: 'Yes. After one run or five, the stock is 12. (Mind another change in between: a late copy could put an old number back.)' }, { text: 'Email the reader a receipt', why: 'Twice is two emails. Harmless, but not the same result.' }] },
      { kind: 'choice', ask: 'A request arrives with a key you’ve seen, but the amount is different. What do you do?', options: [{ text: 'Charge the new amount', why: 'Then the key no longer means “the same purchase”, and a retry could charge twice.' }, { text: 'Return the saved answer', why: 'The app would be told it paid one price when it asked for another.' }, { text: 'Refuse it, and say the key was used for something else', right: true, why: 'Yes. It’s a mistake in the caller, and guessing would hide it. Store a fingerprint of the request beside the key.' }] },
      { kind: 'number', ask: 'You take 50 orders a second and keep each key for 24 hours. Each row is 200 bytes. How many gigabytes is that, to the nearest whole one?', unit: 'GB', answer: 1, within: 0.2, right: 'Right. 50 × 86,400 × 200 bytes is about 0.86 GB. Keeping keys for a day is cheap.', wrong: '50 × 86,400 seconds is 4.3 million rows. Multiply by 200 bytes.' },
      { kind: 'order', ask: 'Put the work of a safe payment in order.', items: ['The app makes a key when the basket is confirmed', 'Checkout claims the key, or finds it taken', 'It charges the card, passing the key along', 'It saves the parcel and the answer in one transaction', 'It replies, and any retry gets the same reply'], right: 'Right. The claim comes before the money, and the answer is kept before it’s sent.', wrong: 'The key exists before the first request. Claiming comes before charging, and saving before replying.' },
    ],
    model: 'The app makes one key when the reader confirms the basket, and sends it with every try. It tries again after 4 seconds, up to six times.\n\nCheckout claims the key with a unique index before it charges. A second request finds the claim and is told to wait, or gets the saved answer. The same key goes to the card company, so a restart in mid-charge can’t take the money twice.\n\n**What it costs:** one more write for each order, and a table of keys. We keep a key for 45 seconds in the lab and for a day in the shop, longer than any copy could take to arrive.',
    checklist: ['Says who makes the key, and when', 'Covers two requests at the same moment', 'Covers a crash between the charge and the note', 'Says how long keys are kept, and why'],
    compare: { head: ['Approach', 'Good for', 'Watch out for'], rows: [['Operations that repeat safely (PUT, DELETE)', 'Setting a value, removing a thing', 'Late copies can undo newer changes'], ['A key for each intention', 'Payments, orders, bookings', 'Storage, and a claim before the work'], ['A unique rule in the database', 'One row for each order', 'Protects the row, not the card'], ['Remembering message ids', 'Queue consumers that get duplicates', 'Id and work must be saved together'], ['Greying out the button', 'Fewer double taps', 'Does nothing about lost replies']] },
  },
}
export default lab
