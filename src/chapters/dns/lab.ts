import { num, run, sum, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// 40 resolvers, each answering for 1 reader in 40. Each keeps Inkwell's record until its own copy expires, then asks again.
// Two of them ignore short times and keep every answer for at least 2 hours, as a few real ones do.
// One tick is 15 minutes. Readers visit all the time, so a resolver whose copy has expired asks within the same tick.
// The root and .example servers hand out pointers that last 48 hours; Inkwell's name servers' own addresses last 24.
// One way: reader to resolver 5 ms, resolver to root 10, to .example 15, to Inkwell's name server 20.
// If no name server answers, a resolver without a fresh copy has nothing to tell its readers.
const N = 40, DT = 0.25, STUBBORN = [13, 31], MOVE = 50, OUT = [20, 23], END = 124
type C = { ttl: string; second: boolean; busy: boolean; plan: boolean; low: string; lead: number; keep: number }
interface R { v: number; exp: number; top: number; ns: number }
interface M { from: number; to: number; ms: number; label: string; tone: Tone; lost?: boolean }
interface S { now: number; r: R[]; v: number; ttl: number; off: boolean; down: boolean; pick: number; trace: M[]; asks: number; moved: number; at90: number; fails: number; hist: { q: number; bad: number }[] }
const HRS = [['1', '1 minute'], ['5', '5 minutes'], ['60', '1 hour'], ['240', '4 hours'], ['1440', '24 hours']].map(([value, label]) => ({ value, label }))
const fresh = (s: S, i: number) => s.r[i].exp > s.now + 1e-9
const where = (s: S, i: number) => !fresh(s, i) ? 'none' : s.r[i].v ? 'new' : s.off ? 'dead' : 'old'
const share = (s: S, ...k: string[]) => s.r.filter((_, i) => k.includes(where(s, i))).length / N
const failing = (s: S) => share(s, 'dead', 'none')
const lookups = (s: S) => { const h = s.hist.slice(-16); return h.length ? sum(h.map(x => x.q)) / (h.length * DT) : 0 }
const took = (s: S) => sum(s.trace.map(m => m.ms))
const reachable = (s: S, c: C) => !s.down || c.second

/** One resolver answers one reader. It asks only for what it doesn't already know, and records every message. */
function lookup(s: S, c: C, i: number) {
  const r = s.r[i], t = s.now, out: M[] = [], add = (from: number, to: number, ms: number, label: string, tone: Tone = 'info', lost = false) => out.push({ from, to, ms, label, tone, ...(lost ? { lost } : {}) })
  add(0, 1, 5, 'shop?')
  if (!fresh(s, i)) {
    if (r.ns <= t) {
      if (r.top <= t) { add(1, 2, 10, 'shop’s address?'); add(2, 1, 10, 'ask .example', 'plain'); r.top = t + 48 }
      add(1, 3, 15, 'shop’s address?'); add(3, 1, 15, 'ask Inkwell', 'plain'); r.ns = t + 24
    }
    if (!reachable(s, c)) { add(1, 4, 20, 'no answer', 'bad', true); add(1, 0, 5, 'can’t find it', 'bad'); return out }
    s.asks++; r.v = s.v; r.exp = t + (STUBBORN.includes(i) ? Math.max(120, s.ttl) : s.ttl) / 60
    add(1, 4, 20, 'shop’s address?'); add(4, 1, 20, `${r.v ? 'new' : 'old'}, keep ${HRS.find(h => +h.value === s.ttl)!.label.replace(' minutes', ' min').replace(' minute', ' min').replace('24 hours', '24 h').replace(' hours', ' h').replace(' hour', ' h')}`, r.v ? 'ok' : 'warn')
  }
  add(1, 0, 5, r.v ? 'new server' : 'old server', r.v ? 'ok' : 'warn')
  return out
}
const point = (s: S) => { s.v = 1; s.moved = s.now; s.at90 = -1 }
function step(s: S, c: C, _rnd: () => number, t: number) {
  s.now = t
  if (c.plan) {
    s.down = t >= OUT[0] && t < OUT[1]; s.ttl = t >= MOVE - c.lead - 1e-9 && t < MOVE + 6 ? +c.low : +c.ttl
    if (t >= MOVE && s.v === 0) point(s)
    if (t >= MOVE + c.keep - 1e-9) s.off = true
  } else s.ttl = +c.ttl
  if (c.busy && !s.trace.length) s.trace = lookup(s, c, s.pick)
  const before = s.asks
  // A time shorter than a tick means several questions in it.
  if (c.busy) for (let i = 0; i < N; i++) if (!fresh(s, i)) { const m = lookup(s, c, i), keep = s.r[i].exp - t; if (i === s.pick) s.trace = m; if (keep < DT && fresh(s, i)) s.asks += DT / keep - 1 }
  if (s.moved >= 0 && s.at90 < 0 && share(s, 'new') >= 0.9) s.at90 = t - s.moved
  const bad = c.busy ? failing(s) : 0
  s.fails += bad * DT * 100; s.hist = [...s.hist.slice(-23), { q: s.asks - before, bad }]
}
const hours = (h: number) => h < 1 ? `${Math.max(1, Math.round(h * 60))}m` : `${Math.round(h)}h`
function view(s: S, c: C): Scene {
  let at = 0; const msgs = s.trace.map(m => { const t0 = at; at += m.ms; return { from: m.from, to: m.to, t0, t1: at, label: m.label, tone: m.tone, lost: m.lost } })
  const cells = s.r.map((r, i): SCell => { const w = where(s, i); return { t: w === 'none' ? '?' : hours(r.exp - s.now), act: `ask:${i}`, solid: i === s.pick, tone: w === 'new' ? 'ok' : w === 'old' ? (s.v ? 'warn' : 'info') : w === 'dead' ? 'bad' : c.busy ? 'bad' : 'dim' } })
  const ttl = HRS.find(h => +h.value === s.ttl)!.label, n = share(s, 'new'), o = share(s, 'old', 'dead')
  return {
    h: 480,
    lanes: [{ id: 'l', x: 10, y: 14, w: 450, h: 236, span: Math.max(40, at + 4), actors: ['Reader', 'Resolver', 'Root', '.example', 'Inkwell’s'], msgs }],
    grids: [{ id: 'g', x: 24, y: 296, cols: 10, wide: 41, size: 34, title: '40 resolvers, and how long each keeps its copy', cells }],
    texts: [{ id: 'k', x: 24, y: 452, t: s.v ? 'Green: new server. Amber: old server. Red: nothing there. Click one to ask it.' : c.busy ? 'Blue: has a copy. Click a resolver to ask it.' : 'Dashed: knows nothing. Click a resolver to ask it.' }, { id: 'ms', x: 590, y: 26, t: s.trace.length ? `Last lookup: ${took(s)} ms` : 'No lookup yet', align: 'middle', size: 'md' }],
    nodes: [
      { id: 'ns', kind: 'doc', x: 590, y: 100, name: 'Inkwell’s name server', sub: s.down ? (c.second ? 'down, the spare answers' : 'down') : `keep it for ${ttl}`, tone: s.down ? (c.second ? 'warn' : 'bad') : 'plain', off: s.down && !c.second },
      { id: 'old', kind: 'server', x: 530, y: 330, name: 'Old server', sub: `${Math.round(o * 100)}% of readers`, fill: s.off ? 0 : o * 0.8, off: s.off, tone: s.v ? 'warn' : 'plain' }, { id: 'new', kind: 'server', x: 655, y: 330, name: 'New server', sub: `${Math.round(n * 100)}% of readers`, fill: n * 0.8, tone: s.v ? 'ok' : 'dim' },
    ],
    links: [{ from: 'ns', to: s.v ? 'new' : 'old', arrow: true, tone: s.v ? 'ok' : undefined, label: 'the name points here' }],
  }
}
const lab: Lab<S, C> = {
  dt: DT, unit: 'h', ms: 90,
  cfg: { ttl: '1440', second: false, busy: true, plan: false, low: '1440', lead: 0, keep: 0 },
  controls: [
    { id: 'ttl', label: 'Tell resolvers to keep the answer for', kind: 'choice', options: HRS, note: 'The TTL. Copies already handed out keep their old time.' },
    { id: 'second', label: 'A second name server, elsewhere', kind: 'toggle', note: 'Answers when the first one can’t. £15 a month.' },
    { id: 'low', label: 'During the move, keep it for', kind: 'choice', options: HRS, when: c => c.plan },
    { id: 'lead', label: 'Switch to that this long before', kind: 'number', min: 0, max: 48, unit: 'h', when: c => c.plan },
    { id: 'keep', label: 'Leave the old server on for', kind: 'number', min: 0, max: 72, unit: 'h', note: 'Counted from the move', when: c => c.plan },
  ],
  init: (c, rnd) => ({ now: 0, r: Array.from({ length: N }, (_, i) => c.busy ? { v: 0, exp: rnd() * Math.max(DT, (STUBBORN.includes(i) ? Math.max(120, +c.ttl) : +c.ttl) / 60), top: 48, ns: 24 } : { v: 0, exp: 0, top: 0, ns: 0 }), v: 0, ttl: +c.ttl, off: false, down: false, pick: 0, trace: [], asks: 0, moved: -1, at90: -1, fails: 0, hist: [] }),
  step, view,
  actions: [
    { id: 'ask', label: 'Look the name up', run: (s, c, _r, a) => { if (!c.plan) s.ttl = +c.ttl; if (a) s.pick = +a; s.trace = lookup(s, c, s.pick) } },
    { id: 'move', label: 'Point the name at the new server', when: (s, c) => !c.plan && !s.v, run: s => point(s) },
    { id: 'off', label: 'Switch the old server off', tone: 'bad', when: (s, c) => !c.plan && !s.off, run: s => { s.off = true } },
    { id: 'down', label: 'Take the name server down', tone: 'bad', when: (s, c) => !c.plan && !s.down, run: s => { s.down = true } },
    { id: 'up', label: 'Bring the name server back', tone: 'ok', when: (s, c) => !c.plan && s.down, run: s => { s.down = false } },
  ],
  say: (s, c) => {
    if (!c.busy) return !s.trace.length ? 'Nobody has asked yet. Every resolver’s memory is empty.' : s.trace.length === 2 ? `The resolver still had a copy. It answered in ${took(s)} ms and asked nobody.` : s.trace.length === 4 ? `The copy had expired, but the resolver remembered who to ask. ${took(s)} ms.` : `The resolver knew nothing, so it asked from the top down. ${took(s)} ms.`
    const dead = share(s, 'dead'), none = share(s, 'none'), old = share(s, 'old')
    if (none > 0) return `The name server is down. ${Math.round(none * 100)}% of readers can’t find the shop, though the shop is fine.`
    if (dead > 0) return `${Math.round(dead * 100)}% of readers are being sent to a server that’s switched off.`
    if (s.v && old > 0) return `The name has moved, but ${Math.round(old * 100)}% of readers still go to the old server. Their resolvers’ copies haven’t expired.`
    if (s.v) return s.off ? 'Everybody is on the new server, and the old one is off.' : 'Everybody is on the new server. The old one has nothing to do.'
    if (s.down) return 'The name server is down, and nobody has noticed yet. Copies are still good.'
    if (c.plan) return s.now < MOVE ? `${Math.round(MOVE - s.now)} hours to the move. Press play to run your plan.` : ''
    const longest = Math.max(...s.r.map(r => r.exp - s.now))
    return longest > s.ttl / 60 + 2.01 ? `You ask for shorter copies now, but some old ones last another ${Math.round(longest)} hours.` : `Every reader finds the shop. Resolvers ask Inkwell’s name server ${num(lookups(s))} times an hour.`
  },
  readouts: (s, c) => [
    { name: 'On the new server', value: `${Math.round(share(s, 'new') * 100)}%`, tone: s.v && share(s, 'new') === 1 ? 'ok' : 'plain' }, { name: 'Getting nothing', value: c.busy ? `${Math.round(failing(s) * 100)}%` : 'Nobody is visiting', tone: c.busy && failing(s) > 0 ? 'bad' : 'plain' },
    { name: 'Questions to our server', value: `${num(lookups(s))}/h` }, { name: 'Last lookup', value: s.trace.length ? `${took(s)} ms` : 'None yet' },
  ],
  charts: [
    { title: 'Where readers are sent', unit: '%', floor: 100, series: [{ name: 'New server', get: s => Math.round(share(s, 'new') * 100) }, { name: 'Nothing there', get: (s, c) => c.busy ? Math.round(failing(s) * 100) : 0 }] },
    { title: 'Questions to our name server', unit: '/h', floor: 60, series: [{ name: 'Questions', get: s => Math.round(lookups(s)) }] },
  ],
  missions: {
    explore: {
      title: 'Follow one question', say: 'A reader types the shop’s name. Their computer asks a **resolver**, which does the walking. To begin with, no resolver knows anything. Look the name up, look it up again, then wait for the copy to run out.',
      setup: { cfg: { busy: false, ttl: '60' } },
      tasks: [{ text: 'Look the name up from an empty memory', done: h => h.ever(s => s.trace.length === 8) }, { text: 'Get an answer without the resolver asking anybody', done: h => h.ever(s => s.trace.length === 2) }, { text: 'Let the copy expire, then see it ask only Inkwell’s name server', done: h => h.ever(s => s.trace.length === 4) }],
      hints: ['Use the button, or click any square.', 'The same resolver answers from memory the second time. Click the same square twice.', 'The copy lasts an hour. Press play until its square shows a question mark, then ask it again.'],
      learned: 'The first lookup walks down from the root. After that, each level is remembered for as long as its owner said. That time is the **TTL**, time to live.',
      solve: [['do', 'ask'], ['wait', 1], ['do', 'ask'], ['wait', 7], ['do', 'ask']],
    },
    simulate: {
      title: 'Choose how long to be remembered', say: 'Short copies follow you quickly, and mean constant questions. Theo’s name server charges by the question. Get it **under 30 questions an hour**, and still be able to move everyone within 5 hours.',
      setup: { cfg: { ttl: '5' }, script: [['wait', 10]] },
      tasks: [{ text: 'See over 400 questions an hour', done: h => h.t > 1 && h.ever(s => lookups(s) > 400) }, { text: 'Bring it under 30 an hour', done: h => h.s.hist.length > 8 && lookups(h.s) < 30 }, { text: 'Then point the name at the new server, and move everyone within 5 hours', done: h => h.ever(s => s.moved >= 0 && share(s, 'new') === 1 && s.now - s.moved <= 5 && lookups(s) < 30) }],
      hints: ['Each resolver asks once per TTL. 40 resolvers and an hour each is 40 questions an hour.', 'The last copy handed out before the move decides when the last reader follows.', 'Four hours: 10 questions an hour, and everyone has moved four hours later.'],
      learned: 'Everyone has the new answer one TTL after you change it. A long TTL is cheap, quick for readers and slow to change. Pick it by asking how fast you’d ever need to move.',
      solve: [['wait', 10], ['set', { ttl: '240' }], ['wait', 26], ['do', 'move'], ['wait', 24]],
    },
    break: {
      title: 'Move on a Friday', say: 'The shop has a new host. Copies of the old address last **24 hours**. Do what Theo did: point the name at the new server, switch the old one off, and go home. Then try to repair it by shortening the time.',
      setup: { script: [['wait', 8]] },
      tasks: [{ text: 'Move the name and switch the old server off', done: h => h.s.v === 1 && h.s.off }, { text: 'Send over half of all readers to a dead server', done: h => h.ever(s => share(s, 'dead') > 0.5) }, { text: 'Shorten the time to 5 minutes or less, and see it change nothing for 4 hours', done: h => h.held(16, (s, c) => +c.ttl <= 5 && share(s, 'dead') > 0.2) }],
      hints: ['Use the two buttons, then press play.', 'The new time only reaches a resolver when it next asks. It won’t ask until its copy runs out.', 'Set the time to 5 minutes and let four hours pass. The red squares fade no faster than before.'],
      learned: 'You can’t recall a copy. Each resolver keeps what it was given, for as long as it was told at the time. **The time to shorten the TTL was yesterday.**',
      solve: [['do', 'move'], ['do', 'off'], ['wait', 8], ['set', { ttl: '5' }], ['wait', 24]],
    },
    fix: {
      title: 'Move without losing anybody', say: 'Same move, same 24-hour copies, and more patience. Get everybody to the new server **without one reader reaching a dead one**, and quickly once you say go. Then switch the old server off.',
      setup: { script: [['wait', 8]] },
      tasks: [{ text: 'Get 9 in 10 readers onto the new server within an hour of the move', done: h => h.s.moved >= 0 && h.s.at90 >= 0 && h.s.at90 <= 1 }, { text: 'Switch the old server off once nobody needs it', done: h => h.s.off && h.s.v === 1 && share(h.s, 'new') === 1 }, { text: 'Lose no readers on the way', done: h => h.s.off && share(h.s, 'new') === 1 && !h.ever(s => failing(s) > 0) }],
      hints: ['Shorten the time first. Then wait until every old 24-hour copy has gone.', 'The squares show how long each copy has left. Move when they’re all short.', 'After the move, two resolvers hang on for up to two hours. Watch the last amber squares before you switch anything off.'],
      learned: 'Shorten the TTL, wait out the old one, move, wait out the new one, then switch off. The waiting is the work. Leaving both servers on for a while costs little and saves everyone.',
      solve: [['set', { ttl: '5' }], ['wait', 98], ['do', 'move'], ['wait', 12], ['do', 'off'], ['wait', 6]],
    },
  },
  prove: {
    title: 'Write the plan for the next move', say: 'The move happens at **hour 50**. Before it, at hour 20, the first name server will be down for three hours. Set the everyday TTL, the one for the move, and the timing. Press play to watch your plan run.',
    start: { plan: true, ttl: '1440', low: '1440', lead: 0, keep: 0, second: false }, hints: ['The shorter time must be in place for at least one everyday TTL before the move.', 'An everyday TTL of 5 minutes makes the move easy, and every other day dear.', 'Two resolvers keep answers for at least two hours, whatever you say. The old server has to outlast them.'],
    checks: c0 => {
      const runs = [1, 2, 3].map(k => run(lab, { ...c0, plan: true, busy: true }, END / DT, [], k)), at = (a: number, b: number) => runs.flatMap(f => f.filter(x => x.t >= a && x.t < b)), worst = (a: number, b: number) => Math.max(...at(a, b).map(x => failing(x.s)))
      const slow = Math.max(...runs.map(f => { const x = f.at(-1)!.s.at90; return x < 0 ? 999 : x })), out = worst(0, MOVE), dead = worst(MOVE, END), ordinary = at(6, Math.max(8, Math.min(18, MOVE - c0.lead))), q = sum(ordinary.map(x => x.s.hist.at(-1)!.q)) / (ordinary.length * DT)
      return [
        { name: 'The name server fails', pass: out === 0, got: out ? `Up to ${Math.round(out * 100)}% of readers couldn’t find the shop` : 'Nobody noticed', want: 'every reader finds the shop' },
        { name: 'The move is quick', pass: slow <= 1, got: slow > 900 ? '9 in 10 readers never arrived' : slow < DT ? '9 in 10 readers had moved within 15 minutes' : `9 in 10 readers had moved after ${num(slow, 1)} hours`, want: 'an hour at most' },
        { name: 'Nobody meets a dead server', pass: dead === 0, got: dead ? `Up to ${Math.round(dead * 100)}% of readers were sent to the old server after it was off` : 'Not one reader', want: 'none' },
        { name: 'The old server’s rent', pass: c0.keep <= 24, got: `Both servers ran for ${c0.keep} hour${c0.keep === 1 ? '' : 's'}`, want: '24 hours at most' },
        { name: 'An ordinary day', pass: q <= 50, got: `${num(q)} questions an hour to our name server`, want: '50 at most' },
      ]
    },
    answer: { ttl: '240', low: '5', lead: 6, keep: 6, second: true }, wrong: [{ ttl: '1440', low: '5', lead: 6, keep: 24, second: true }, { ttl: '5', low: '5', lead: 0, keep: 6, second: true }, { ttl: '240', low: '5', lead: 6, keep: 1, second: true }, { ttl: '240', low: '5', lead: 6, keep: 6, second: false }],
    questions: [
      { kind: 'choice', ask: 'A record’s TTL is 12 hours. At noon you lower it to 1 minute. At one o’clock you change the address. When will the last resolver have the new address, if they all obey?', options: [{ text: 'About a minute after one', why: 'Only for resolvers that have asked since noon. Others hold a copy that says 12 hours.' }, { text: 'About midnight', right: true, why: 'Yes. A resolver that asked at 11:59 was told to keep its copy for 12 hours.' }, { text: 'At one o’clock the next morning', why: 'Copies made after noon last one minute, so nobody is told anything lasting 12 hours at one o’clock.' }] },
      { kind: 'number', ask: '300 resolvers each keep your record for 30 minutes and are always busy. How many questions an hour reach your name server?', unit: 'questions', answer: 600, within: 0, right: 'Right. Each one asks twice an hour: 300 × 2.', wrong: 'How many times an hour does one resolver’s copy run out? Multiply that by 300.' },
      { kind: 'choice', ask: 'You want reviews.inkwell.example to follow wherever a partner hosts it, without editing your zone each time. Which record?', options: [{ text: 'An A record with their address', why: 'You’d have to change it whenever they move.' }, { text: 'An MX record', why: 'That says where mail for a name should go.' }, { text: 'A CNAME pointing at the partner’s own name', right: true, why: 'Yes. A CNAME says “look up this other name instead”, and the partner keeps that one right.' }] },
      { kind: 'order', ask: 'A resolver with an empty memory looks up a name. Put its questions in order.', items: ['Ask a root server who looks after .example', 'Ask .example who looks after inkwell.example', 'Ask Inkwell’s name server for the shop’s address', 'Hand the answer to the reader and keep a copy'], right: 'Right. Each server only knows about the level below it.', wrong: 'It begins at the top, because that’s the only address a resolver is born knowing.' },
    ],
    model: 'On ordinary days our records last 4 hours. That’s about 10 questions an hour.\n\nSix hours before a move we cut it to 5 minutes. By the time we move, every 4-hour copy has gone. We point the name at the new server, and most readers follow within minutes.\n\nThe old server stays on for six hours more, because **a few resolvers keep answers longer than we ask**. We watch its traffic fall to nothing before we switch it off.\n\nWe pay for a second name server with another company. A long TTL hides a short outage, and it doesn’t hide a long one.',
    checklist: ['Lowers the TTL at least one full TTL before the move', 'Keeps the old server on, and says until when', 'Says what happens when the name server is down', 'Goes back to a longer TTL afterwards'],
    compare: { head: ['TTL', 'Good for', 'Watch out for'], rows: [['A minute or so', 'The hours around a move, and failing over', 'Many questions; a name server outage shows at once'], ['An hour to four', 'Ordinary days', 'Plan changes half a day ahead'], ['A day or more', 'Things that never move, such as name servers', 'A mistake lasts a day too']] },
  },
}
export default lab
