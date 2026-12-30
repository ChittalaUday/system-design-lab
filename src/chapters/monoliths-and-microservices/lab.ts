import { num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { Kind, Scene, SLink, SNode, SZone, Tone } from '../../scene/types.ts'

// Inkwell’s software as eight parts and the seven connections between them, one step a minute. Two connected parts share a program or they
// don’t. Without a connection inside, they’re separate programs, so every cut makes one more program.
// A page needs its own 20 ms, reviews 10 and stock 5. Buying needs 20 ms of checkout and the work of the five parts it asks.
// Inside a program a call costs nothing worth counting. Between programs, one call and its answer cost 5 ms, packing included.
// 10 readers buy each minute. A bad release stops the whole program it ships in for 30 minutes, and 1 release in 20 is bad.
// Every program also has 20 minutes of trouble of its own a month. The broker behind a queue is taken to be always up.
// A change takes a day, plus 0.4 days for each other part in the program (0.1 when borders are checked). Some changes touch both ends of
// a connection. If those ends are separate programs, that’s 3 days more, to release both sides in the right order.
type Mode = 'in' | 'wait' | 'without' | 'queue'
type C = { part: string; line: string; walls: boolean; pe: Mode; ps: Mode; cs: Mode; cb: Mode; cg: Mode; cm: Mode; cw: Mode }
type LineId = 'pe' | 'ps' | 'cs' | 'cb' | 'cg' | 'cm' | 'cw'
const PARTS: { id: string; name: string; kind: Kind; x: number; y: number; work: number; rel: number }[] = [
  { id: 'p', name: 'Pages', kind: 'laptop', x: 95, y: 130, work: 20, rel: 8 }, { id: 'e', name: 'Reviews', kind: 'users', x: 95, y: 330, work: 10, rel: 4 },
  { id: 's', name: 'Stock', kind: 'box', x: 265, y: 230, work: 10, rel: 1 }, { id: 'b', name: 'Basket', kind: 'shop', x: 435, y: 85, work: 10, rel: 2 },
  { id: 'c', name: 'Checkout', kind: 'server', x: 435, y: 230, work: 20, rel: 2 }, { id: 'm', name: 'Payment', kind: 'lock', x: 435, y: 375, work: 150, rel: 1 },
  { id: 'g', name: 'Gift wrap', kind: 'book', x: 630, y: 130, work: 5, rel: 8 }, { id: 'w', name: 'Parcels', kind: 'van', x: 630, y: 330, work: 40, rel: 2 },
]
// need: does the caller have to have the answer? `both`: the share of changes to either part that touch both.
const LINES: { id: LineId; a: string; b: string; calls: number; need: 'must' | 'nice' | 'none'; both: number; name: string }[] = [
  { id: 'pe', a: 'p', b: 'e', calls: 2, need: 'nice', both: 0.05, name: 'Pages asks reviews' }, { id: 'ps', a: 'p', b: 's', calls: 1, need: 'nice', both: 0.05, name: 'Pages asks stock' },
  { id: 'cs', a: 'c', b: 's', calls: 4, need: 'must', both: 0.05, name: 'Checkout asks stock' }, { id: 'cb', a: 'c', b: 'b', calls: 20, need: 'must', both: 0.5, name: 'Checkout asks basket' },
  { id: 'cg', a: 'c', b: 'g', calls: 2, need: 'nice', both: 0.05, name: 'Checkout asks gift wrap' }, { id: 'cm', a: 'c', b: 'm', calls: 1, need: 'must', both: 0.05, name: 'Checkout asks payment' },
  { id: 'cw', a: 'c', b: 'w', calls: 1, need: 'none', both: 0.05, name: 'Checkout tells parcels' },
]
const MODES: Mode[] = ['in', 'wait', 'without', 'queue'], HOP = 5, PATIENCE = 200, FIX = 30, RATE = 10
interface Fault { part: string; at: number; end: number; lost: number; wrong: number; pages: number; held: number }
interface S { t: number; faults: Fault[]; past: Fault[]; sold: number; lost: number; wrong: number; waiting: number; hist: number[] }
const part = (id: string) => PARTS.find(p => p.id === id)!, REL = sum(PARTS.map(p => p.rel))
/** The program each part belongs to, as a list of programs. */
const programs = (c: C) => {
  const own: Record<string, string> = Object.fromEntries(PARTS.map(p => [p.id, p.id]))
  for (const l of LINES) if (c[l.id] === 'in') { const from = own[l.b], to = own[l.a]; for (const k in own) if (own[k] === from) own[k] = to }
  return [...new Set(Object.values(own))].map(k => PARTS.filter(p => own[p.id] === k).map(p => p.id))
}
const home = (c: C, id: string) => programs(c).find(p => p.includes(id))!
const down = (s: S, c: C, id: string) => { const h = home(c, id); return s.faults.some(f => h.includes(f.part)) }
/** Does this journey (pages or checkout) fail right now? */
const fails = (s: S, c: C, a: string) => down(s, c, a) || LINES.some(l => l.a === a && c[l.id] === 'wait' && down(s, c, l.b))
const wrongNow = (s: S, c: C) => !fails(s, c, 'c') && LINES.some(l => l.a === 'c' && ((c[l.id] === 'without' && l.need !== 'nice' && down(s, c, l.b)) || (c[l.id] === 'queue' && l.need !== 'none')))
const time = (s: S, c: C, a: string) => part(a).work + sum(LINES.filter(l => l.a === a).map(l => { const m = c[l.id], w = a === 'p' && l.b === 's' ? 5 : part(l.b).work; return m === 'queue' ? HOP : m === 'without' && down(s, c, l.b) ? PATIENCE : w + (m === 'in' ? 0 : l.calls * HOP) }))
/** Minutes a month that a journey is expected to fail: every program it can’t do without adds its own. */
const monthly = (c: C, a: string) => sum([...new Set([home(c, a), ...LINES.filter(l => l.a === a && c[l.id] === 'wait').map(l => home(c, l.b))].map(p => p.join('')))].map(p => 20 + 0.05 * FIX * sum([...p].map(id => part(id).rel))))
const change = (c: C) => (sum(programs(c).map(p => sum(p.map(id => part(id).rel)) * (1 + (c.walls ? 0.1 : 0.4) * (p.length - 1)))) + sum(LINES.filter(l => c[l.id] !== 'in').map(l => 3 * l.both * (part(l.a).rel + part(l.b).rel)))) / REL
const care = (c: C) => programs(c).length / 2

function step(s: S, c: C, rnd: () => number, t: number) {
  s.t = t
  const n = poisson(RATE, rnd), no = fails(s, c, 'c'), odd = wrongNow(s, c), page = fails(s, c, 'p')
  if (no) s.lost += n; else { s.sold += n; if (odd) s.wrong += n; if (c.cw === 'queue') s.waiting += n }
  if (!down(s, c, 'w')) s.waiting = Math.max(0, s.waiting - 40)
  for (const f of s.faults) { if (no) f.lost += n; else if (odd) f.wrong += n; if (page) f.pages++; f.held = Math.max(f.held, s.waiting) }
  s.past.push(...s.faults.filter(f => f.end <= t)); s.faults = s.faults.filter(f => f.end > t)
  s.hist = [...s.hist.slice(-19), no ? n : 0]
}
const ship = (s: S, id: string) => { s.faults = [...s.faults.filter(f => f.part !== id), { part: id, at: s.t, end: s.t + FIX, lost: 0, wrong: 0, pages: 0, held: 0 }] }
const LABEL: Record<Mode, string> = { in: '', wait: 'waits', without: 'or without', queue: 'queue' }

function view(s: S, c: C): Scene {
  const P = programs(c), noBuy = fails(s, c, 'c'), noPage = fails(s, c, 'p')
  const zones: SZone[] = P.map((p, i) => {
    const xs = p.map(id => part(id).x), ys = p.map(id => part(id).y), x = Math.min(...xs) - 62, y = Math.min(...ys) - 66, many = P.length > 1 && p.length > 1 ? 6 : 0, off = s.faults.some(f => p.includes(f.part))
    return { id: 'z' + i, x: x - many, y: y - many, w: Math.max(...xs) + 62 - x + 2 * many, h: Math.max(...ys) + 62 - y + 2 * many, name: P.length === 1 ? (off ? 'One program, stopped' : 'One program') : off ? 'Stopped' : p.length > 1 ? 'Shared program' : '', tone: off ? 'bad' : 'info' }
  })
  const nodes: SNode[] = PARTS.map(p => {
    const off = down(s, c, p.id), bad = p.id === 'c' ? noBuy : p.id === 'p' ? noPage : off
    return { id: p.id, kind: p.kind, x: p.x, y: p.y, name: p.name, off, act: `part:${p.id}`, tone: (bad ? 'bad' : p.id === c.part ? 'info' : 'plain') as Tone, stack: p.id === 'w' && s.waiting > 40 ? Math.min(9, Math.ceil(s.waiting / 40)) : 0, sub: p.id === 'w' && s.waiting > 40 ? `${s.waiting} waiting` : '' }
  })
  const links: SLink[] = LINES.map(l => { const m = c[l.id], off = down(s, c, l.b); return { from: l.a, to: l.b, act: `cut:${l.id}`, label: LABEL[m] || undefined, dash: m === 'queue', flow: m === 'in' || down(s, c, l.a) || off ? 0 : 0.8, cut: m !== 'in' && m !== 'queue' && off, tone: (m === 'in' ? (l.id === c.line ? 'plain' : 'dim') : off ? (m === 'wait' ? 'bad' : 'warn') : 'info') as Tone } })
  const page = Math.round(time(s, c, 'p')), buy = Math.round(time(s, c, 'c'))
  return { h: 540, zones, nodes, links, bars: [{ id: 'time', x: 60, y: 474, w: 600, title: 'How long a reader waits, in ms. The dotted line is 300.', max: 450, limit: 300, items: [{ name: 'Open a page', v: noPage ? 0 : page, text: noPage ? 'fails' : String(page), tone: noPage ? 'bad' : 'info' }, { name: 'Buy', v: noBuy ? 0 : buy, text: noBuy ? 'fails' : String(buy), tone: noBuy ? 'bad' : buy > 300 ? 'warn' : 'info' }] }] }
}
const all = (m: Mode) => Object.fromEntries(LINES.map(l => [l.id, m])) as Record<LineId, Mode>
const good = { ...all('in'), ps: 'without', cg: 'without', cw: 'queue' } as Record<LineId, Mode>
const fault = (s: S, id: string) => [...s.past, ...s.faults].filter(f => f.part === id).at(-1)
const lab: Lab<S, C> = {
  dt: 1, unit: 'min', ms: 220,
  cfg: { part: 'g', line: 'cg', walls: false, ...all('in') },
  controls: [
    { id: 'line', label: 'Connection', kind: 'choice', options: LINES.map(l => ({ value: l.id, label: l.name })), note: 'Or click a line in the picture to change it' },
    ...LINES.map(l => ({ id: l.id, label: 'How the two are joined', kind: 'choice' as const, options: [{ value: 'in', label: 'Inside one program' }, { value: 'wait', label: 'Call, wait for the answer' }, { value: 'without', label: 'Call, or do without' }, { value: 'queue', label: 'Leave it in a queue' }], note: `${l.calls === 1 ? 'One call' : `${l.calls} calls`} each time. ${l.need === 'must' ? 'The answer decides whether the shop may sell.' : l.need === 'nice' ? 'The reader can manage without the answer.' : 'Nobody needs an answer.'}`, when: (c: C) => c.line === l.id })),
    { id: 'walls', label: 'Check borders inside a program', kind: 'toggle', note: 'The build fails if one part reaches into another' },
    { id: 'part', label: 'Part to release', kind: 'choice', options: PARTS.map(p => ({ value: p.id, label: p.name })) },
  ],
  init: () => ({ t: 0, faults: [], past: [], sold: 0, lost: 0, wrong: 0, waiting: 0, hist: [] }),
  step, view,
  actions: [
    { id: 'ship', label: 'Ship a bad release of this part', tone: 'bad', run: (s, c) => ship(s, c.part) },
    { id: 'bad', label: 'Ship a bad release', tone: 'bad', hidden: true, run: (s, _c, _r, a) => ship(s, a) },
    { id: 'split', label: 'Give every part its own program', run: (_s, c) => { Object.assign(c, all('wait')) } },
    { id: 'join', label: 'Put everything in one program', run: (_s, c) => { Object.assign(c, all('in')) } },
    { id: 'cut', label: 'Change a connection', hidden: true, run: (_s, c, _r, a) => { const k = a as LineId; c.line = k; c[k] = MODES[(MODES.indexOf(c[k]) + 1) % 4] } },
    { id: 'part', label: 'Pick a part', hidden: true, run: (_s, c, _r, a) => { c.part = a } },
  ],
  say: (s, c) => {
    const f = s.faults.at(-1), n = programs(c).length, late = LINES.find(l => l.a === 'c' && c[l.id] === 'queue' && l.need !== 'none')
    if (f) {
      const name = part(f.part).name.toLowerCase(), alone = home(c, f.part).length === 1
      if (fails(s, c, 'c')) return down(s, c, 'c') ? `The bad ${name} release stopped the program that checkout lives in. Nobody can buy.` : `The ${name} release is bad, and checkout waits for an answer from there. Nobody can buy.`
      if (wrongNow(s, c)) return `Checkout carries on without ${name}. Those orders will have to be put right by hand.`
      if (s.waiting > 40) return `Parcels is down, and ${s.waiting} orders wait in the queue. Readers don’t notice.`
      return fails(s, c, 'p') ? `The bad ${name} release stops the pages. Readers with a basket can still buy.` : `The bad ${name} release stops ${alone ? 'only itself' : 'its own program'}. Pages open and books sell.`
    }
    if (late) return `Checkout never hears back from ${part(late.b).name.toLowerCase()}, so it sells without knowing. Every order needs a check by hand.`
    return n === 1 ? (c.walls ? 'One program with checked borders inside. It’s quick to change, and it still stops as a whole.' : 'One program. Calls inside it are almost free, and one bad release stops everything.') : `${n} programs, ${num(care(c), 1)} day${care(c) === 1 ? '' : 's'} of care a week. Buying takes ${Math.round(time(s, c, 'c'))} ms.`
  },
  readouts: (s, c) => [{ name: 'Orders lost', value: num(s.lost), tone: fails(s, c, 'c') ? 'bad' : 'plain' }, { name: 'Orders to put right', value: num(s.wrong), tone: wrongNow(s, c) ? 'bad' : 'plain' }, { name: 'Buying fails, expected', value: `${num(monthly(c, 'c'))} min a month`, tone: monthly(c, 'c') > 70 ? 'bad' : monthly(c, 'c') <= 35 ? 'ok' : 'plain' }, { name: 'A change takes', value: `${num(change(c), 1)} days`, tone: change(c) > 2 ? 'warn' : 'ok' }, { name: 'Looking after programs', value: `${num(care(c), 1)} days a week`, tone: care(c) > 2 ? 'warn' : 'plain' }],
  charts: [
    { title: 'Orders lost each minute', floor: 10, series: [{ name: 'Lost', get: s => s.hist.at(-1) ?? 0 }] },
    { title: 'Orders waiting for parcels', floor: 50, series: [{ name: 'Waiting', get: s => s.waiting }] },
  ],
  missions: {
    explore: {
      title: 'See what shares a fate', say: 'All eight parts are one program. **Ship a bad gift-wrap release** and play. After that, click lines to cut the program up, and watch how long buying takes.',
      tasks: [{ text: 'Lose 50 orders to a bad gift-wrap release', done: h => (fault(h.s, 'g')?.lost ?? 0) >= 50 }, { text: 'Give any part a program of its own', done: h => programs(h.c).some(p => p.length === 1) }, { text: 'Find the one cut that adds 100 ms to buying', done: h => h.c.cb === 'wait' || h.c.cb === 'without' }],
      hints: ['The button is under the picture. Gift wrap is already picked. Play for ten minutes.', 'Click the line between checkout and gift wrap.', 'Each call between programs costs 5 ms. Which part does checkout ask 20 times?'],
      learned: 'Parts in one program stop together. Parts in two programs **pay for every call** between them. Where two parts talk all the time, a border is expensive.',
      solve: [['do', 'ship'], ['wait', 10], ['do', 'cut', 'cg'], ['wait', 25], ['do', 'cut', 'cb'], ['wait', 3]],
    },
    simulate: {
      title: 'Speed up changes, twice', say: 'With more people in one program, a change takes nearly four days. Get it down to **2 days or less**. Do it once with four programs or more, and once **without cutting anything**.',
      tasks: [{ text: 'Changes in 2 days or less, with 4 programs or more', done: h => h.ever((_s, c) => change(c) <= 2 && programs(c).length >= 4) }, { text: 'Changes in 2 days or less, with one program', done: h => h.ever((_s, c) => change(c) <= 2 && programs(c).length === 1) }],
      hints: ['Cut three lines or more. Avoid the one between checkout and basket.', 'Put everything back in one program. Is there another setting that keeps parts out of each other’s way?', 'Switch on the check of the borders.'],
      learned: 'Changes are slow when parts reach into each other. Checked borders cure most of that inside **one program**, with no network and nothing more to run. That’s a **modular monolith**.',
      solve: [['do', 'cut', 'cg'], ['do', 'cut', 'pe'], ['do', 'cut', 'ps'], ['do', 'cut', 'cw'], ['wait', 3], ['do', 'join'], ['set', { walls: true }], ['wait', 3]],
    },
    break: {
      title: 'Build a distributed monolith', say: 'Theo has read about microservices. He gives **every part its own program**, and each caller waits for its answers. Ship the bad gift-wrap release again.',
      tasks: [{ text: 'Run eight programs', done: h => programs(h.c).length === 8 }, { text: 'Lose 50 orders to gift wrap, though it has a program of its own', done: h => h.frames.some(f => home(f.c, 'g').length === 1 && f.s.faults.some(x => x.part === 'g' && x.lost >= 50) && !h.frames.some(e => e.t > f.s.faults.find(x => x.part === 'g')!.at && e.t <= f.t && home(e.c, 'g').length > 1)) }, { text: 'Make buying fail for twice as long each month as it does with one program', done: h => h.ever((_s, c) => monthly(c, 'c') >= 124) }],
      hints: ['There’s a button that splits everything.', 'Pick gift wrap, ship the bad release and play for ten minutes.', 'Look at “Buying fails, expected”. One program gives 62 minutes a month.'],
      learned: 'Six programs must all be up before anyone can buy. That’s a **distributed monolith**: it still fails as one, and now it’s slower and there’s more to look after.',
      solve: [['do', 'split'], ['wait', 2], ['do', 'ship'], ['wait', 12]],
    },
    fix: {
      title: 'Cut where it can bear it', say: 'Start from the eight programs. For each line, ask what checkout should do **when nobody answers**. Then join what talks all day.',
      setup: { cfg: all('wait') },
      tasks: [{ text: 'Go through a bad gift-wrap release without losing an order', done: h => h.s.past.some(f => f.part === 'g' && !f.lost && !f.wrong) }, { text: 'Go through a bad parcels release and send every order late, with none lost or wrong', done: h => h.s.past.some(f => f.part === 'w' && !f.lost && !f.wrong && f.held > 100) && h.s.waiting < 30 }, { text: 'Buy in 250 ms or less, with 4 programs or fewer and nothing sold unchecked', done: h => h.t > 0 && programs(h.c).length <= 4 && programs(h.c).length > 1 && time({ ...h.s, faults: [] }, h.c, 'c') <= 250 && !wrongNow(h.s, h.c) && h.c.cg !== 'in' && !fails(h.s, h.c, 'c') }],
      hints: ['A reader can buy a book without gift wrap. Click that line until it says “or without”, then ship the bad release and play for half an hour.', 'Parcels doesn’t have to answer. Put a queue there, pick parcels, ship a bad release and play until the line is gone.', 'Put basket, stock and payment inside checkout’s program, and reviews inside pages.'],
      learned: 'A border helps when the caller can **do without** the answer or **get it later**. Where the caller must have the answer now, a border only adds another way to fail.',
      solve: [['set', { cg: 'without', cw: 'queue' }], ['do', 'bad', 'g'], ['wait', 31], ['do', 'bad', 'w'], ['wait', 45], ['set', { cb: 'in', cs: 'in', cm: 'in', pe: 'in', ps: 'without' }], ['wait', 3]],
    },
  },
  prove: {
    title: 'Draw the borders for Inkwell', say: 'Decide for all seven connections. Six people build and run this. The tests ship bad releases of **gift wrap, reviews, pages, payment and parcels**, and look at an ordinary month.',
    start: { ...all('wait'), walls: false }, hints: ['Take one line at a time: must the caller have the answer now?', 'Cut around the parts that change often and that buying can do without.', 'Four programs are the most this team can look after.'],
    checks: c => {
      const go = (id: string) => run(lab, c, 60, [[5, `bad:${id}`]], 1).at(-1)!.s
      const soft = ['g', 'e', 'p'].map(id => ({ id, f: go(id).past[0] })), hurt = soft.find(x => x.f.lost > 0), hard = ['m', 'w'].map(id => ({ id, s: go(id) })), parcels = hard[1].s, wrong = hard.find(x => x.s.wrong > 0)
      const ms = time(lab.init(c, Math.random), c, 'c'), month = monthly(c, 'c'), n = programs(c).length
      return [
        { name: 'Time to buy', pass: ms <= 300, got: `${Math.round(ms)} ms`, want: '300 ms or less' },
        { name: 'Bad gift wrap, reviews or pages', pass: !hurt, got: hurt ? `${part(hurt.id).name} cost ${hurt.f.lost} orders` : 'Books went on selling', want: 'no order lost' },
        { name: 'Bad payment or parcels', pass: !wrong && !parcels.past[0].lost && parcels.waiting < 30, got: wrong ? `${wrong.s.wrong} orders to put right by hand` : parcels.past[0].lost ? `Parcels cost ${parcels.past[0].lost} orders` : 'Nothing sold unchecked, every parcel sent', want: 'nothing sold unpaid, no parcel lost' },
        { name: 'An ordinary month', pass: month <= 35, got: `Buying fails for ${num(month)} minutes`, want: '35 minutes or less' },
        { name: 'Work for six people', pass: n <= 4, got: `${n} program${n === 1 ? '' : 's'}, ${num(n / 2, 1)} day${n === 2 ? '' : 's'} of care a week`, want: '4 programs or fewer' },
      ]
    },
    answer: { ...good, walls: true }, wrong: [{ ...all('in'), walls: true }, { ...all('without') }, { ...all('queue') }, { pe: 'without', ps: 'without', cs: 'wait', cb: 'wait', cg: 'without', cm: 'wait', cw: 'queue' }, { ...good, cw: 'wait' }, { ...good, cb: 'wait' }],
    questions: [
      { kind: 'number', ask: 'A page needs answers from 10 services, one after another. Each is up 99.9% of the time, and they fail independently. For about how many minutes in a 30-day month does the page fail?', unit: 'minutes', answer: 430, within: 8, right: 'Right. 0.999¹⁰ is about 0.990, so 1% of 43,200 minutes is lost.', wrong: 'Multiply 0.999 by itself 10 times to get about 0.990. Then take the missing 1% of 30 × 24 × 60 minutes.' },
      { kind: 'choice', ask: 'Two services are always released on the same day, by the same people, in a fixed order. What does that suggest?', options: [{ text: 'They need better release tools', why: 'Tools would hide the pain. The two would still depend on each other.' }, { text: 'The border between them is in the wrong place', right: true, why: 'Yes. Things that change together belong together. Join them, or move the border.' }, { text: 'They should share a database', why: 'That ties them together more tightly, because a change to a table is then a change to both.' }] },
      { kind: 'choice', ask: 'Four people are starting a new shop, and they don’t yet know what will sell. What would you build?', options: [{ text: 'One program with clear borders inside', right: true, why: 'Yes. Moving a border inside one program is cheap, and they’ll move it often while they learn.' }, { text: 'A service for each feature, to be ready for growth', why: 'They’d fix the borders when they know least, and spend their time running services.' }, { text: 'One program, no borders, tidy up later', why: 'It’s quick for a while. Later, everything reaches into everything, and splitting is hard.' }] },
      { kind: 'choice', ask: 'What’s the clearest difference between microservices and the older service-oriented architecture (SOA)?', options: [{ text: 'Microservices use HTTP, SOA doesn’t', why: 'Both use many protocols.' }, { text: 'Microservices are always smaller in lines of code', why: 'Size isn’t the point, and nobody agrees on a number.' }, { text: 'SOA mostly shared services and data across a company; microservices are each owned and released on their own', right: true, why: 'Yes. Both split a system into services. They differ in who owns what, and in how much lives in the middle.' }] },
    ],
    model: 'We run four programs. **Checkout, basket, stock and payment stay together**: they talk all the time, and a sale needs every answer. Pages and reviews are the second. Gift wrap and parcels are on their own.\n\nThe borders differ. Checkout asks gift wrap with a time limit, and sells without it if nobody answers. Orders for parcels go into a queue, so they arrive late but they arrive. Pages can show a book without a stock level.\n\nInside each program the build checks the borders, so we can split further one day. We turned down eight services, because buying would need six of them up at once and six people can’t look after them. **We’d split again when a second team needs to release on its own.**',
    checklist: ['Says for each border what happens when nobody answers', 'Keeps together what talks a lot or changes together', 'Counts the cost of running each extra program', 'Names what would make you split further, or join again'],
    compare: { head: ['Shape', 'Good for', 'Watch out for'], rows: [['One program', 'Small teams and new ideas', 'One bad release stops everything; parts grow into each other'], ['Modular monolith', 'Several teams, one product', 'Borders need a check in the build; it still stops as a whole'], ['Microservices', 'Many teams that release on their own', 'Network calls, scattered data and much more to run'], ['Distributed monolith', 'Nothing', 'You pay for services and still fail as one']] },
  },
}
export default lab
