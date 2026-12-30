import { clamp, num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { Kind, Scene, SLink, SNode } from '../../scene/types.ts'

// The price team publishes "price changed". Nine teams listen. Each needs some time per message, and only wants some of them.
// A message a team doesn't want still costs it a quarter of that time: it has to open the message to find out.
//   turn:     the publisher calls the teams one after another and waits for each.
//   together: it calls all nine at once and waits for the last one to finish.
//   own:      the broker keeps a queue for each team. The publisher only waits for the broker.
// A stalled team doesn't answer. A publisher that is waiting gives up on it after 2 seconds, and that team misses the message.
// The broker has room for 1,500 copies in all. When it's full, the publisher has to wait. When one team's queue is full, its oldest copies are dropped.
type C = { how: string; filter: string; cap: number; rate: number }
interface Team { on: boolean; q: number[]; end: number; missed: number; done: number }
interface S { t: number; base: number; at: number[]; out: number; pub: number; cur: number; full: boolean; teams: Team[]; web: number[]; copies: number[] }
const T: { id: string; name: string; kind: Kind; ms: number; want: number }[] = [
  { id: 'web', name: 'Website', kind: 'shop', ms: 10, want: 1 }, { id: 'app', name: 'Phone app', kind: 'phone', ms: 10, want: 1 }, { id: 'search', name: 'Search', kind: 'server', ms: 40, want: 1 },
  { id: 'cache', name: 'Cache', kind: 'cache', ms: 5, want: 1 }, { id: 'labels', name: 'Shelf labels', kind: 'book', ms: 400, want: 0.1 }, { id: 'news', name: 'Newsletter', kind: 'laptop', ms: 100, want: 0.05 },
  { id: 'partner', name: 'Partners', kind: 'users', ms: 60, want: 0.5 }, { id: 'acc', name: 'Accounts', kind: 'doc', ms: 30, want: 0.3 }, { id: 'rot', name: 'Rotterdam', kind: 'van', ms: 30, want: 0.3 },
]
const ROOM = 1500, DT = 0.25, LABELS = 4, SEARCH = 2, REPRICE = 300, SPEED = 400 // the broker takes in 400 messages a second
const hash = (a: number, b: number) => { let h = Math.imul(a ^ (b * 7919), 2654435761); h ^= h >>> 15; h = Math.imul(h, 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296 }
const wants = (i: number, id: number) => hash(id, i + 1) < T[i].want
const big = (id: number) => hash(id, 77) < 0.3 // three changes in ten are over £1
const sends = (c: C, i: number, id: number) => c.filter === 'all' || (c.filter === 'big' ? big(id) : wants(i, id))
const cost = (i: number, id: number) => (T[i].ms / 1000) * (wants(i, id) ? 1 : 0.25)
const held = (s: S) => sum(s.teams.map(x => x.q.length))
const next = (s: S) => s.base + s.at.length
const unsent = (s: S) => next(s) - s.out
/** How old the oldest message is that this team should have seen by now. */
const late = (s: S, i: number) => { const id = Math.min(s.teams[i].q[0] ?? Infinity, s.out); return id < next(s) ? Math.max(0, s.t - s.at[id - s.base]) : 0 }
const missed = (s: S, skip = -1) => sum(s.teams.map((x, i) => (i === skip ? 0 : x.missed)))
const copies = (s: S) => (sum(s.copies) / Math.max(1, s.copies.length)) / DT

function step(s: S, c: C, rnd: () => number, t: number) {
  s.t = t
  for (let k = poisson(c.rate * DT, rnd); k > 0 && unsent(s) < 2000; k--) s.at.push(t - DT)
  let sent = 0
  if (c.how === 'own') {
    let room = ROOM - held(s)
    for (let k = 0; k < SPEED * DT && s.out < next(s) && room > 0; k++) {
      s.teams.forEach((x, i) => {
        if (!sends(c, i, s.out)) { if (wants(i, s.out)) x.missed++; return }
        x.q.push(s.out); sent++; room--
      })
      s.out++
    }
    s.full = room <= 0 && unsent(s) > 0; s.cur = -1; s.pub = t
  } else {
    s.full = false
    for (let now = Math.max(s.pub, t - DT); s.pub <= t && s.out < next(s); now = s.pub) {
      let used = 0, worst = -1
      s.teams.forEach((x, i) => {
        if (!sends(c, i, s.out)) { if (wants(i, s.out)) x.missed++; return }
        const d = x.on ? cost(i, s.out) : 2; sent++
        if (!x.on) { if (wants(i, s.out)) x.missed++ } else x.done++
        if (d > worst) { worst = d; s.cur = i }
        used = c.how === 'turn' ? used + d : Math.max(used, d)
      })
      s.pub = now + Math.max(used, 0.001); s.out++
    }
    if (s.pub <= t) s.cur = -1
  }
  s.teams.forEach((x, i) => {
    while (x.q.length > c.cap) { if (wants(i, x.q.shift()!)) x.missed++ }
    if (x.on) for (let now = Math.max(x.end, t - DT); x.q.length && now < t; now = x.end) { x.end = now + cost(i, x.q.shift()!); x.done++ }
  })
  const keep = Math.min(s.out, ...s.teams.map(x => x.q[0] ?? Infinity)); s.at.splice(0, keep - s.base); s.base = keep
  s.web = [...s.web.slice(-119), late(s, 0)]; s.copies = [...s.copies.slice(-19), sent]
}
const place = (k: number): [number, number] => { const a = Math.PI - (k * Math.PI) / 5; return [Math.round(360 + 292 * Math.cos(a)), Math.round(236 - 178 * Math.sin(a))] }
function view(s: S, c: C): Scene {
  const own = c.how === 'own', full = s.full, [px, py] = place(0), rate = c.rate / 6
  const nodes: SNode[] = [
    { id: 'pub', kind: 'user', x: px, y: py, name: 'Price team', sub: unsent(s) > 1 ? `${num(unsent(s))} not sent yet` : `${c.rate}/s`, tone: unsent(s) > 20 ? 'bad' : 'plain' },
    { id: 'hub', kind: own ? 'queue' : 'lb', x: 360, y: 236, name: 'price changed', sub: own ? `${num(held(s))} of ${num(ROOM)} held` : c.how === 'turn' ? 'one team at a time' : 'waits for all nine', stack: own ? Math.ceil((held(s) / ROOM) * 5) : 0, tone: full ? 'bad' : 'info' },
    ...T.map((x, i): SNode => { const w = s.teams[i], [X, Y] = place(i + 1), n = w.q.length; return { id: x.id, kind: x.kind, x: X, y: Y, name: x.name, off: !w.on, act: `flip:${i}`, stack: n > 3 ? Math.min(9, Math.ceil(n / 50)) : 0, tone: n > 100 ? 'bad' : n > 20 ? 'warn' : 'plain', sub: !w.on ? (own ? `stalled, ${num(n)} wait` : 'stalled') : n > 3 ? `${num(n)} waiting` : w.missed ? `missed ${num(w.missed)}` : 'up to date' } }),
  ]
  const links: SLink[] = [{ from: 'pub', to: 'hub', flow: full || unsent(s) > 20 ? 0.3 : clamp(rate, 0.3, 3) }]
  T.forEach((x, i) => { const block = !own && s.cur === i && unsent(s) > 5, share = c.filter === 'all' ? 1 : c.filter === 'big' ? 0.3 : x.want; links.push({ from: 'hub', to: x.id, flow: s.teams[i].on || own ? clamp(rate * share, 0.16, 3) : 0, dash: !s.teams[i].on, tone: block ? 'bad' : undefined, label: block ? 'all wait for this' : undefined }) })
  return { h: 480, nodes, links }
}
const stalled = (s: S) => s.teams.findIndex(x => !x.on)
const lab: Lab<S, C> = {
  dt: DT, ms: 120,
  cfg: { how: 'own', filter: 'all', cap: 1500, rate: 6 },
  controls: [
    { id: 'how', label: 'Deliver to the teams', kind: 'choice', options: [{ value: 'turn', label: 'In turn' }, { value: 'together', label: 'Together' }, { value: 'own', label: 'Own queue' }] },
    { id: 'filter', label: 'Send each team', kind: 'choice', options: [{ value: 'all', label: 'Everything' }, { value: 'asked', label: 'What it asked for' }, { value: 'big', label: 'Changes over £1' }] },
    { id: 'cap', label: 'Each queue holds at most', kind: 'number', min: 50, max: 1500, step: 50, note: 'Then the oldest are dropped', when: c => c.how === 'own' },
    { id: 'rate', label: 'Price changes', kind: 'number', min: 1, max: 12, unit: '/s' },
  ],
  init: () => ({ t: 0, base: 1, at: [], out: 1, pub: 0, cur: -1, full: false, teams: T.map(() => ({ on: true, q: [], end: 0, missed: 0, done: 0 })), web: [], copies: [] }),
  step, view,
  actions: [
    { id: 'stall', label: 'Stall the shelf labels', tone: 'bad', when: s => s.teams[LABELS].on, run: s => { s.teams[LABELS].on = false } },
    { id: 'wake', label: 'Wake every team', tone: 'ok', when: s => stalled(s) >= 0, run: s => { for (const x of s.teams) x.on = true } },
    { id: 'reprice', label: `Reprice ${REPRICE} books`, run: s => { for (let i = 0; i < REPRICE && unsent(s) < 2000; i++) s.at.push(s.t) } },
    { id: 'flip', label: 'Stall or wake a team', hidden: true, run: (s, _c, _r, a) => { const x = s.teams[+a]; x.on = !x.on; x.end = s.t } },
  ],
  say: (s, c) => {
    const off = stalled(s), w = late(s, 0), slow = s.teams.findIndex((x, i) => x.on && x.q.length > 20 && i !== 0)
    if (c.how !== 'own' && off >= 0) return `Every message waits 2 seconds for ${T[off].name.toLowerCase()} before anyone gets the next one. The website is ${num(w)} seconds behind.`
    if (s.full) return 'The broker is full, mostly with copies for a team that isn’t reading. New prices can’t get in for anybody.'
    if (off >= 0) return `${T[off].name} isn’t answering. Its copies wait in its own queue, and the other teams don’t notice.`
    if (c.how !== 'own' && unsent(s) > 10) return `${num(unsent(s))} price changes are still with the price team. It can’t send the next until ${c.how === 'turn' ? 'all nine have had their turn' : 'the slowest team is done'}.`
    if (slow >= 0) return `${T[slow].name} is ${num(s.teams[slow].q.length)} messages behind. Nobody else is held up.`
    return missed(s) ? `Some teams have missed messages they wanted, ${num(missed(s))} in all.` : 'Each price change reaches all nine teams within a moment.'
  },
  readouts: s => { const i = s.teams.reduce((b, _x, k) => (late(s, k) > late(s, b) ? k : b), 0); return [{ name: 'Website is behind by', value: `${num(late(s, 0), 1)} s`, tone: late(s, 0) > 3 ? 'bad' : 'ok' }, { name: 'Furthest behind', value: late(s, i) > 1 ? `${T[i].name}, ${num(late(s, i))} s` : 'Nobody' }, { name: 'Copies delivered', value: `${num(copies(s))}/s` }, { name: 'Wanted but missed', value: num(missed(s)), tone: missed(s) ? 'bad' : 'ok' }] },
  charts: [
    { title: 'Seconds behind', floor: 5, series: [{ name: 'Website', get: s => Math.round(late(s, 0) * 10) / 10 }, { name: 'Shelf labels', get: s => Math.round(late(s, LABELS) * 10) / 10 }] },
    { title: 'Copies held by the broker', floor: 200, series: [{ name: 'Copies', get: held }] },
  ],
  missions: {
    explore: {
      title: 'Tell nine teams, three ways', say: 'The price team calls nine teams **one after another**. At two changes a second that works. Raise the pace until it doesn’t, then try the other two ways and watch who has to wait.',
      setup: { cfg: { how: 'turn', rate: 2 }, script: [['wait', 12]] },
      tasks: [{ text: 'Calling in turn, leave 20 changes unsent', done: h => h.c.how === 'turn' && unsent(h.s) >= 20 }, { text: 'Clear them by calling all nine together', done: h => h.c.how === 'together' && unsent(h.s) <= 2 && h.frames.some(f => unsent(f.s) >= 20) }, { text: 'Give each team its own queue, and find one that falls 10 behind while the website is up to date', done: h => h.c.how === 'own' && late(h.s, 0) < 1 && h.s.teams.some((x, i) => i > 0 && x.on && x.q.length >= 10) }],
      hints: ['One change takes about 0.3 seconds when nine teams take turns. How many fit in a second?', 'Together, each change takes as long as the slowest team.', 'With own queues, raise the pace to 10 or more and look at the shelf labels.'],
      learned: 'One message, many receivers: that’s **fan-out**. With a queue for each team, a slow team is late by itself.',
      solve: [['set', { rate: 6 }], ['wait', 44], ['set', { how: 'together' }], ['set', { rate: 4 }], ['wait', 60], ['set', { how: 'own' }], ['set', { rate: 12 }], ['wait', 30]],
    },
    simulate: {
      title: 'Send less, and miss nothing', say: 'At **10 changes a second** the shelf labels can’t keep up. They change only one label in ten, but they open every message to find out. Choose what each team is sent, so that all nine stay up to date.',
      setup: { cfg: { rate: 10 } },
      tasks: [{ text: 'See the shelf labels fall 50 messages behind', done: h => h.ever(s => s.teams[LABELS].q.length >= 50) }, { text: 'Keep all nine within 3 seconds, for 10 seconds', done: h => h.t > 12 && h.held(40, s => T.every((_, i) => late(s, i) <= 3)) }, { text: 'Do that with 60 copies a second or fewer, and nothing wanted missed for 10 seconds', done: h => { const f = h.frames.at(-41); return !!f && h.t > 12 && h.held(40, s => T.every((_, i) => late(s, i) <= 3) && copies(s) <= 60) && missed(f.s) === missed(h.s) } }],
      hints: ['Let it run first. The labels fall behind by two or three messages a second.', 'Changes over £1 cuts the traffic too. Watch the last number while it’s on.', 'Send each team what it asked for, then wait for the labels to catch up.'],
      learned: 'A **filter** at the broker saves work twice: fewer copies to carry, and fewer messages to open and throw away. The filter must follow what each team wants. One rule for everyone hides things.',
      solve: [['wait', 100], ['set', { filter: 'asked' }], ['wait', 140]],
    },
    break: {
      title: 'Let the slowest team hold up the rest', say: 'The team behind the shelf labels ships a mistake and stops answering. First deliver **together** and watch the website. Then give each team its own queue, and see what a stalled team can still do to everyone.',
      setup: { cfg: { how: 'together', rate: 5 }, script: [['wait', 16]] },
      tasks: [{ text: 'Put the website 10 seconds behind by stalling another team', done: h => h.c.how !== 'own' && h.s.teams[0].on && stalled(h.s) > 0 && late(h.s, 0) >= 10 }, { text: 'With own queues, let a stalled team’s copies fill the broker and put the website 5 seconds behind again', done: h => h.c.how === 'own' && h.s.teams[0].on && h.s.full && late(h.s, 0) > 5 && h.s.teams.some(x => !x.on && x.q.length > ROOM * 0.6) }],
      hints: ['Stall the shelf labels and play for a while.', 'Change to own queues and keep the labels stalled. The other eight are fine, for now.', 'The labels’ copies pile up. Reprice 300 books a few times, until the broker holds 1,500.'],
      learned: 'Waiting for every receiver makes the publisher as slow as the slowest. Separate queues fix that, until the slow team’s queue uses up **something they all share**.',
      solve: [['do', 'stall'], ['wait', 60], ['set', { how: 'own' }], ['wait', 20], ['do', 'reprice'], ['wait', 20], ['do', 'reprice'], ['wait', 20], ['do', 'reprice'], ['wait', 20], ['do', 'reprice'], ['wait', 55]],
    },
    fix: {
      title: 'Let a team fail alone', say: 'The labels are still stalled, and Mara is about to reprice half the shop. Set things up so that the website never notices, and the labels miss **nothing they wanted** when they come back.',
      setup: { cfg: { how: 'together', rate: 5 }, script: [['wait', 8], ['do', 'stall'], ['wait', 12]] },
      tasks: [{ text: 'Reprice 300 books and keep the website within 5 seconds for the next 10', done: h => h.used('reprice') > 0 && !h.s.teams[LABELS].on && h.held(40, (s, c) => c.how === 'own' && late(s, 0) <= 5) && repriced(h.frames, 40) }, { text: 'Wake the labels and get them up to date', done: h => h.used('wake') + h.used('flip') > 0 && h.s.teams.every(x => x.on) && late(h.s, LABELS) < 2 && h.used('reprice') > 0 }, { text: 'From the reprice until they’re up to date, miss nothing', done: h => { const a = h.frames.findIndex((f, i) => i > 0 && f.t === h.frames[i - 1].t && unsent(f.s) - unsent(h.frames[i - 1].s) >= REPRICE); return a > 0 && h.s.teams.every(x => x.on) && late(h.s, LABELS) < 2 && h.used('wake') + h.used('flip') > 0 && missed(h.s) === missed(h.frames[a].s) } }],
      hints: ['Own queues first. Otherwise the reprice waits behind a team that isn’t there.', 'If a queue is too small for 300 changes at once, the oldest are dropped, even for healthy teams.', 'Own queues, send what each team asked for, keep room for at least 300. Then reprice, wait, and wake the labels.'],
      learned: 'A queue for each team lets it be late. A filter keeps that queue short. A limit on the queue decides **who pays** if the team never comes back.',
      solve: [['set', { how: 'own' }], ['set', { filter: 'asked' }], ['set', { cap: 400 }], ['wait', 20], ['do', 'reprice'], ['wait', 60], ['do', 'wake'], ['wait', 110]],
    },
  },
  prove: {
    title: 'Send every price change to nine teams', say: 'Set up delivery for 8 changes a second. The tests reprice 300 books, stall the shelf labels for 40 seconds, and stall **search for two minutes** while Mara reprices three times.',
    start: { how: 'together', filter: 'all', cap: 1500 }, hints: ['Search wants every message. Two minutes of them is a lot more than the labels’ share.', 'A queue must hold a whole reprice, 300 changes, or healthy teams lose some.', 'If the website is late while search is stalled, the broker is full. A limit on each queue prevents that.'],
    checks: c0 => {
      const c = { ...c0, rate: 8 }, seeds = [1, 2], end = (f: { s: S }[]) => f.at(-1)!.s
      const lab1 = seeds.map(k => run(lab, c, 400, [[20, 'reprice'], [100, 'stall'], [260, 'wake']], k))
      const lab2 = seeds.map(k => run(lab, c, 520, [[20, `flip:${SEARCH}`], [60, 'reprice'], [180, 'reprice'], [300, 'reprice'], [500, `flip:${SEARCH}`]], k))
      const web = (r: { s: S }[][]) => Math.max(...r.flatMap(f => f.map(x => late(x.s, 0)))), w1 = web(lab1), w2 = web(lab2), lag = Math.max(...lab1.map(f => late(end(f), LABELS))), miss = Math.max(...lab1.map(f => missed(end(f))), ...lab2.map(f => missed(end(f), SEARCH))), n = Math.max(...lab1.map(f => { const h = f.slice(-60).map(x => copies(x.s)); return sum(h) / h.length }))
      return [
        { name: 'Shelf labels stall', pass: w1 <= 5, got: `The website was ${num(w1, 1)} s behind at worst`, want: '5 s at most' },
        { name: 'Shelf labels return', pass: lag <= 5, got: lag <= 5 ? 'Up to date 35 s later' : `Still ${num(lag)} s behind 35 s later`, want: 'up to date within 35 s' },
        { name: 'Search stalls for two minutes', pass: w2 <= 5, got: `The website was ${num(w2, 1)} s behind at worst`, want: '5 s at most' },
        { name: 'Wanted but missed', pass: miss === 0, got: miss ? `${num(miss)} messages, by teams other than search` : 'None, apart from search', want: 'none by the other eight' },
        { name: 'Copies carried', pass: n <= 50, got: `${num(n)} a second`, want: '50 at most' },
      ]
    },
    answer: { how: 'own', filter: 'asked', cap: 500 }, wrong: [{ how: 'own', filter: 'all', cap: 500 }, { how: 'own', filter: 'big', cap: 500 }, { how: 'own', filter: 'asked', cap: 1500 }, { how: 'own', filter: 'asked', cap: 100 }, { how: 'together', filter: 'asked' }],
    questions: [
      { kind: 'number', ask: 'A topic gets 200 messages a second and has 12 subscribers with no filters. How many copies does the broker deliver each second?', unit: 'copies', answer: 2400, within: 0, right: 'Right. 200 × 12 = 2,400. The publisher sent 200; fan-out does the rest.', wrong: 'Every subscriber gets its own copy of every message.' },
      { kind: 'choice', ask: 'The newsletter runs on three machines. All three subscribe to “price changed” separately. What goes wrong?', options: [{ text: 'Each email is sent three times', right: true, why: 'Yes. Three subscriptions mean three copies. The machines should share one subscription, so each message goes to one of them.' }, { text: 'Each machine gets a third of the messages', why: 'That’s what happens when they share one subscription. These don’t.' }, { text: 'The slowest machine holds up the other two', why: 'They have separate queues, so nobody waits. That isn’t the problem here.' }] },
      { kind: 'choice', ask: 'A new team wants to hear about price changes. What does the price team have to do?', options: [{ text: 'Add the team to its list of calls', why: 'That’s the direct way, and it means the price team changes its code for every new listener.' }, { text: 'Send the new team a copy of old messages', why: 'A plain topic doesn’t replay the past. The new team loads the current prices once, then listens.' }, { text: 'Nothing. The team subscribes to the topic', right: true, why: 'Yes. The publisher doesn’t know who listens. The other side of that: it can’t see who breaks when it changes the message.' }] },
      { kind: 'choice', ask: 'One subscriber has been offline for a week and its queue has reached its limit. For price changes, what’s the best thing to lose?', options: [{ text: 'The oldest messages', right: true, why: 'Yes. A newer price replaces an older one, and the team should load the full list when it returns anyway.' }, { text: 'The newest messages', why: 'Then it would come back to a week-old view and miss today’s prices.' }, { text: 'Messages for the other teams', why: 'They’ve done nothing wrong. Keeping this failure to one team is the point.' }] },
    ],
    model: 'The price team publishes each change once, to a topic. **Every team has its own queue**, so a slow team is late alone.\n\nEach subscription has a filter for what that team asked for. That cuts the copies by almost half, and the shelf labels can keep up. Each queue holds 500. That’s a whole reprice with room to spare, and two stalled teams together can’t fill the broker.\n\n**What it costs:** if search is down for minutes, it loses the oldest changes. When it returns, it must load the full price list before it listens again. We watch the age of the oldest message in each queue, and ring the team that owns it.',
    checklist: ['Says what happens to the others when one team stops', 'Says what is dropped when a queue is full, and how the team recovers', 'Says who owns each filter', 'Names one number to watch for each subscription'],
    compare: { head: ['Delivery', 'Good for', 'Watch out for'], rows: [['Call in turn', 'Two or three quick receivers', 'Times add up, and one failure stops the round'], ['Call together', 'When you need all the answers now', 'As slow as the slowest'], ['A queue for each subscriber', 'Many independent teams', 'Queues that nobody reads, and a shared broker behind them']] },
  },
}
/** Was the latest reprice at least n ticks ago? */
function repriced(f: { t: number; s: S }[], n: number) { for (let i = f.length - 1; i > 0; i--) if (f[i].t === f[i - 1].t && unsent(f[i].s) - unsent(f[i - 1].s) >= REPRICE) return f.length - 1 - i >= n; return false }
export default lab
