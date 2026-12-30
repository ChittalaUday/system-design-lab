import { clamp, num, run, type Lab, type Rnd } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// A small leader election in the style of Raft, without its log: the voters agree on one thing, who may use shelf 14.
// Terms only go up. A voter gives one vote per term and keeps term and vote through a restart. Winning takes the votes set below.
// The leader asks for its lease again every 0.5 s. A voter that says yes promises, by its own clock, to back nobody else for the whole lease.
// The leader counts from the moment it asked, by its own clock, and stops early by the safety margin. Messages take 0.1 to 0.2 s.
// Clocks: A, E and G run slow by the drift, and the others fast. Real computer clocks drift by far less than 1%; the lab exaggerates.
const NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G'], RATE = [-1, 1, 1, 1, -1, 1, -1], ASK = 5
type C = { n: number; need: number; lease: number; margin: number; drift: number; spread: boolean; fence: boolean }
interface Msg { id: number; kind: 'stand' | 'vote' | 'lead' | 'yes' | 'old' | 'write'; from: number; to: number; term: number; clk: number; t0: number; t1: number }
interface Node { up: boolean; frozen: number; clk: number; term: number; voted: number; role: 'follower' | 'candidate' | 'leader'; votes: number[]; wake: number; promise: number; until: number; yes: { clk: number; who: number[] }[]; beat: number; ready: number }
interface S { i: number; id: number; v: Node[]; msgs: Msg[]; side: number[]; shelf: { top: number; who: number; log: { term: number; who: number; what: 'packed' | 'refused' | 'clash' }[] }; clash: number; refused: number; both: number; none: number; gap: number; twice: number; since: number; packed: number }
const SHELF = 99
const holds = (x: Node) => x.up && x.role === 'leader' && x.clk < x.until
const holders = (s: S) => s.v.flatMap((x, i) => (holds(x) ? [i] : []))
const boss = (s: S) => { const l = s.v.map((x, i) => ({ x, i })).filter(a => a.x.up && a.x.role === 'leader').sort((a, b) => b.x.term - a.x.term)[0]; return l ? l.i : -1 }
const apart = (s: S, a: number, b: number) => s.side.includes(a) !== s.side.includes(b)
const rest = (c: C, rnd: Rnd) => (c.spread ? rnd() * 1.2 : 0.1)
const init = (c: C, rnd: Rnd): S => ({ i: 0, id: 0, v: Array.from({ length: c.n }, () => ({ up: true, frozen: 0, clk: 100, term: 0, voted: -1, role: 'follower', votes: [], wake: 100 + rest(c, rnd), promise: 0, until: 0, yes: [], beat: 0, ready: 0 })), msgs: [], side: [], shelf: { top: 0, who: -1, log: [] }, clash: 0, refused: 0, both: 0, none: 0, gap: 0, twice: 0, since: 0, packed: 0 })

function step(s: S, c: C, rnd: Rnd) {
  // Voters added or removed by the slider join with nothing promised.
  if (s.v.length !== c.n) { const f = init(c, rnd); s.v = f.v.map((x, i) => s.v[i] ?? { ...x, term: Math.max(...s.v.map(y => y.term)), promise: 100 + c.lease, wake: 100 + c.lease + rest(c, rnd) }); s.msgs = s.msgs.filter(m => m.from < c.n && (m.to < c.n || m.to === SHELF)); s.side = s.side.filter(x => x < c.n) }
  const t = ++s.i; s.since++
  const send = (kind: Msg['kind'], from: number, to: number, term: number, clk = 0) => { s.msgs.push({ id: ++s.id, kind, from, to, term, clk, t0: t, t1: t + 1 + (rnd() < 0.5 ? 1 : 0) }) }
  const all = (kind: Msg['kind'], from: number, term: number, clk = 0) => s.v.forEach((_, j) => { if (j !== from) send(kind, from, j, term, clk) })
  const follow = (x: Node, term: number) => { if (term > x.term) { x.term = term; x.voted = -1 } x.role = 'follower'; x.votes = []; x.yes = [] }
  const win = (x: Node, i: number) => { if (x.role === 'candidate' && x.votes.length >= c.need) { if (s.v.some((y, j) => j !== i && y.up && y.role === 'leader' && y.term === x.term)) s.twice++; x.role = 'leader'; x.beat = 0; x.until = 0; x.yes = [] } }
  const renew = (x: Node, i: number) => { x.yes.push({ clk: x.clk, who: [i] }); x.yes = x.yes.slice(-6); x.promise = Math.max(x.promise, x.clk + c.lease); all('lead', i, x.term, x.clk); extend(x) }
  const extend = (x: Node) => { for (const y of x.yes) if (y.who.length >= c.need) x.until = Math.max(x.until, y.clk + c.lease * (1 - c.margin / 100)) }
  s.v.forEach((x, i) => { x.clk += 0.1 * (1 + (RATE[i] * c.drift) / 100) }) // a frozen program doesn't stop its clock
  // Deliver.
  const due = s.msgs.filter(m => m.t1 <= t); s.msgs = s.msgs.filter(m => m.t1 > t)
  for (const m of due) {
    if (m.to === SHELF) { // the shelf remembers the highest term it has seen
      const h = s.shelf, stale = m.term < h.top || (m.term === h.top && h.who !== m.from && h.who >= 0), what = c.fence && m.term < h.top ? 'refused' : stale ? 'clash' : 'packed'
      if (what === 'refused') s.refused++; else if (what === 'clash') s.clash++; else s.packed++
      if (m.term >= h.top) { h.top = m.term; h.who = m.from }
      h.log = [{ term: m.term, who: m.from, what: what as 'packed' }, ...h.log].slice(0, 8); continue
    }
    const x = s.v[m.to]; if (!x || !x.up || apart(s, m.from, m.to)) continue
    if (x.frozen) { s.msgs.push({ ...m, t1: t + 1 }); continue }
    if (m.kind === 'stand') {
      if (x.clk < x.promise) continue // still promised to the leader: say nothing, and don't move to the new term
      if (m.term > x.term) follow(x, m.term)
      if (m.term === x.term && (x.voted === -1 || x.voted === m.from)) { x.voted = m.from; x.wake = x.clk + 0.5 + rest(c, rnd); send('vote', m.to, m.from, m.term) }
    } else if (m.kind === 'vote') { if (x.role === 'candidate' && m.term === x.term && !x.votes.includes(m.from)) { x.votes.push(m.from); win(x, m.to) } }
    else if (m.kind === 'lead') {
      if (m.term < x.term) { send('old', m.to, m.from, x.term); continue }
      if (m.term > x.term || x.role !== 'leader') { follow(x, m.term); x.promise = Math.max(x.promise, x.clk + c.lease); x.wake = x.promise + rest(c, rnd); send('yes', m.to, m.from, m.term, m.clk) }
    } else if (m.kind === 'yes') { const y = x.role === 'leader' && m.term === x.term ? x.yes.find(a => a.clk === m.clk) : undefined; if (y && !y.who.includes(m.from)) { y.who.push(m.from); extend(x) } }
    else if (m.kind === 'old' && m.term > x.term) { follow(x, m.term); x.wake = x.clk + c.lease + rest(c, rnd) }
  }
  // Act.
  s.v.forEach((x, i) => {
    if (!x.up) return
    if (x.frozen) { x.frozen--; return }
    if (x.ready) { send('write', i, SHELF, x.ready); x.ready = 0 } // it looked at the clock a moment ago
    if (x.role === 'leader') { if (t % ASK === 0 || !x.beat) { x.beat = 1; renew(x, i) } if (t % ASK === 2 && x.clk < x.until) x.ready = x.term }
    else if (x.clk >= x.wake && x.clk >= x.promise) { x.term++; x.voted = i; x.role = 'candidate'; x.votes = [i]; x.wake = x.clk + 0.5 + rest(c, rnd); all('stand', i, x.term); win(x, i) }
  })
  const h = holders(s).length
  if (h > 1) s.both++
  if (h) { if (s.none) s.gap = s.none; s.none = 0 } else s.none++
}
const fresh = (s: S) => { s.both = 0; s.clash = 0; s.refused = 0; s.twice = 0; s.since = 0; s.gap = 0 }
/** Worst case, in seconds: how long before the fastest voter is free does the slowest holder stop? Below zero is too late. */
const slack = (c: C) => c.lease / (1 + c.drift / 100) - (c.lease * (1 - c.margin / 100)) / (1 - c.drift / 100)
const place = (i: number, n: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return { x: Math.round(205 + 145 * Math.cos(a)), y: Math.round(210 + 145 * Math.sin(a)) } }
const DOT: Record<Msg['kind'], Tone> = { stand: 'warn', vote: 'ok', lead: 'info', yes: 'dim', old: 'bad', write: 'info' }

function view(s: S, c: C): Scene {
  const h = holders(s), b = boss(s), n = s.v.length
  const sub = (x: Node) => !x.up ? 'off' : x.frozen ? `frozen, term ${x.term}` : x.role === 'leader' ? (holds(x) ? `term ${x.term}, ${num(x.until - x.clk, 1)} s left` : `term ${x.term}, no lease`) : x.role === 'candidate' ? `asks for term ${x.term}` : x.clk < x.promise ? `promised, term ${x.term}` : `free, term ${x.term}`
  return {
    h: 470,
    zones: s.side.length ? [{ id: 'cut', x: 8, y: 422, w: 390, h: 34, tone: 'bad', name: `Cut off from the others: ${s.side.map(i => NAMES[i]).join(' and ')}` }] : [],
    nodes: [...s.v.map((x, i) => ({ id: 'v' + i, kind: 'server' as const, ...place(i, n), name: NAMES[i], sub: sub(x), off: !x.up, act: x.up ? `crash:${i}` : `start:${i}`, tone: (h.includes(i) ? (h.length > 1 ? 'bad' : 'ok') : x.frozen ? 'warn' : x.role === 'candidate' ? 'warn' : x.clk < x.promise ? 'plain' : 'dim') as Tone })), { id: 'shelf', kind: 'box', x: 580, y: 82, name: 'Shelf 14', sub: s.shelf.top ? `highest term seen: ${s.shelf.top}` : 'untouched', tone: s.clash ? 'bad' : 'plain' }],
    links: b >= 0 ? s.v.flatMap((_, j) => (j === b ? [] : [{ from: 'v' + b, to: 'v' + j, dash: true, cut: apart(s, b, j) }])) : [],
    dots: s.msgs.filter(m => s.v[m.from] && (m.to === SHELF || (s.v[m.to] && !apart(s, m.from, m.to)))).map(m => ({ id: 'm' + m.id, from: 'v' + m.from, to: m.to === SHELF ? 'shelf' : 'v' + m.to, p: clamp((s.i - m.t0 + 0.5) / (m.t1 - m.t0 + 0.5), 0.1, 0.95), tone: DOT[m.kind] })),
    tables: [{ id: 'log', x: 450, y: 190, w: 255, title: 'Books packed from it, newest first', cols: ['Term', 'By', 'Result'], rows: s.shelf.log.map(l => [l.term, NAMES[l.who], l.what === 'clash' ? 'packed twice' : l.what === 'refused' ? 'refused, too old' : 'packed']), marks: Object.fromEntries(s.shelf.log.flatMap((l, i) => (l.what === 'packed' ? [] : [[String(i), (l.what === 'clash' ? 'bad' : 'warn') as Tone]]))) }],
    texts: [{ id: 'q', x: 10, y: 24, size: 'md', t: `${c.need} of ${n} votes win`, tone: c.need * 2 > n ? 'plain' : 'bad' }, { id: 'q2', x: 450, y: 420, t: 'Amber dots ask for votes. Green\nones give them. Blue ones renew\nthe lease or write to the shelf.' }],
  }
}
const base: C = { n: 5, need: 3, lease: 3, margin: 0, drift: 0, spread: true, fence: false }
const lab: Lab<S, C> = {
  dt: 0.1, ms: 130, cfg: base,
  controls: [
    { id: 'n', label: 'Voters', kind: 'number', min: 3, max: 7 },
    { id: 'need', label: 'Votes needed to win', kind: 'number', min: 2, max: 7 },
    { id: 'lease', label: 'Length of a lease', kind: 'number', min: 1, max: 8, step: 0.5, unit: 's' },
    { id: 'drift', label: 'Clocks run fast or slow by', kind: 'number', min: 0, max: 30, step: 5, unit: '%', note: 'A, E and G slow, the others fast' },
    { id: 'margin', label: 'Holder stops early by', kind: 'number', min: 0, max: 60, step: 5, unit: '% of the lease' },
    { id: 'spread', label: 'Wait a random time before standing', kind: 'toggle' },
    { id: 'fence', label: 'Shelf refuses older terms', kind: 'toggle', note: 'The term is sent along as a fencing token' },
  ],
  init, step, view,
  actions: [
    { id: 'crash', label: 'Crash the leader', tone: 'bad', when: s => s.v.some(x => x.up), run: (s, _c, _r, a) => { const i = a ? +a : boss(s) >= 0 ? boss(s) : s.v.findIndex(x => x.up), x = s.v[i]; if (!x) return; fresh(s); x.up = false; x.role = 'follower'; x.votes = []; x.yes = []; x.until = 0; x.ready = 0; x.frozen = 0 } },
    { id: 'split', label: 'Cut off the leader and one other', tone: 'bad', when: s => boss(s) >= 0 && !s.side.length, run: s => { fresh(s); const b = boss(s), other = s.v.map((_, i) => i).filter(i => i !== b && s.v[i].up).sort((a, d) => RATE[a] - RATE[d])[0]; s.side = [b, other ?? b].sort() } },
    { id: 'freeze', label: 'Freeze the leader', tone: 'bad', when: s => boss(s) >= 0, run: (s, c) => { fresh(s); const x = s.v[boss(s)]; if (holds(x)) x.ready = x.term; x.frozen = Math.round(c.lease * 14) + 30 } },
    { id: 'start', label: 'Restart a voter', hidden: true, run: (s, c, rnd, a) => up(s.v[+a], c, rnd) },
    { id: 'heal', label: 'Repair everything', tone: 'ok', when: s => s.side.length > 0 || s.v.some(x => !x.up), run: (s, c, rnd) => { s.side = []; s.v.forEach(x => up(x, c, rnd)) } },
  ],
  say: (s, c) => { const h = holders(s), b = boss(s), live = s.v.filter(x => x.up).length; return h.length > 1 ? `${h.map(i => NAMES[i]).join(' and ')} both believe that the shelf is theirs.` : s.shelf.log[0]?.what === 'clash' ? 'A late write from an old holder was accepted. The same book has been packed twice.' : s.shelf.log[0]?.what === 'refused' ? 'A late write arrived with an old term, and the shelf refused it.' : b >= 0 && s.v[b].frozen ? `${NAMES[b]} has stopped in the middle of its work. It doesn’t know that time is passing.` : h.length ? `${NAMES[h[0]]} holds the shelf in term ${s.v[h[0]].term}.` : live < c.need ? `${live} voters are left and ${c.need} votes are needed, so nobody can win. Nothing goes wrong, and nothing gets done.` : s.v.some(x => x.up && x.role === 'candidate') ? 'Somebody is standing for election.' : 'Nobody holds the shelf. The voters are waiting for their promises to run out.' },
  readouts: s => { const h = holders(s); return [{ name: 'Holds the shelf', value: h.length ? h.map(i => NAMES[i]).join(' and ') : 'nobody', tone: h.length > 1 ? 'bad' : h.length ? 'ok' : 'warn' }, { name: 'Term', value: String(Math.max(...s.v.map(x => x.term))) }, { name: 'Time with two holders', value: `${num(s.both / 10, 1)} s`, tone: s.both ? 'bad' : 'plain' }, { name: 'Last time without one', value: `${num((s.none || s.gap) / 10, 1)} s`, tone: s.none > 30 ? 'warn' : 'plain' }, { name: 'Books packed twice', value: num(s.clash), tone: s.clash ? 'bad' : 'plain' }] },
  charts: [
    { title: 'Holders at the same time', floor: 2, limit: { value: 1, label: 'one at most' }, series: [{ name: 'Holders', get: s => holders(s).length }] },
    { title: 'Term', floor: 5, series: [{ name: 'Term', get: s => Math.max(...s.v.map(x => x.term)) }] },
  ],
  missions: {
    explore: {
      title: 'Let five voters choose one', say: 'Shelf 14 may be packed by one warehouse computer at a time. Five of them vote, and three votes win. The winner holds the shelf on a **lease** that it must keep renewing. Crash it, and watch the others replace it.',
      setup: { script: [['wait', 15]] },
      tasks: [{ text: 'Crash the leader and see another take the shelf in a higher term', done: h => h.used('crash') > 0 && holders(h.s).length === 1 && Math.max(...h.s.v.map(x => x.term)) > 1 }, { text: 'Crash voters until nobody can win', done: h => h.held(10, (s, c) => s.v.filter(x => x.up).length < c.need && !holders(s).length) }, { text: 'Repair everything and have a holder again', done: h => h.used('heal') > 0 && h.s.v.every(x => x.up) && holders(h.s).length === 1 }],
      hints: ['Press Crash the leader, then play. The others wait until their promises to it run out.', 'Three votes are needed. Click voters to crash them until two are left.', 'Press Repair everything and wait. A restarted voter keeps quiet for one whole lease first.'],
      learned: 'With a majority of the voters, one of them can always be chosen. Without it, nobody is. The system would rather stop than have two.',
      solve: [['do', 'crash'], ['wait', 50], ['do', 'crash'], ['do', 'crash'], ['wait', 45], ['do', 'heal'], ['wait', 65]],
    },
    simulate: {
      title: 'Buy as few voters as you can', say: 'Mara will pay for spare computers, but not many. The shelf must keep working when **any two voters are down**. Four sounds like plenty. Also, she’d like the gap after a crash to be **3 seconds at most**.',
      setup: { cfg: { n: 4, need: 3, lease: 5 }, script: [['wait', 15]] },
      tasks: [{ text: 'Crash two of four and see the shelf stand idle for 3 seconds', done: h => h.c.n === 4 && h.s.v.filter(x => x.up).length === 2 && h.s.none > 30 }, { text: 'With two voters down, have a holder chosen by a majority', done: h => h.c.need * 2 > h.c.n && h.s.v.length === h.c.n && h.s.v.filter(x => x.up).length === h.c.n - 2 && holders(h.s).length === 1 }, { text: 'With 5 voters, replace a crashed leader within 3 seconds', done: h => h.used('crash') > 0 && h.c.n === 5 && h.c.need === 3 && holders(h.s).length === 1 && h.s.gap > 0 && h.s.gap <= 30 }],
      hints: ['A majority of 4 is 3, so four voters survive only one crash. So do three.', 'Add a fifth voter. Three of five is still a majority after two crashes.', 'The others may not vote until the old lease has run out. Set the lease to 1.5 s, repair, and crash the leader again.'],
      learned: 'With 2f + 1 voters you survive f crashes, so even numbers buy nothing. A short lease shortens the gap after a crash, and leaves less time to renew it.',
      solve: [['do', 'crash'], ['do', 'crash'], ['wait', 45], ['set', { n: 5 }], ['wait', 75], ['do', 'heal'], ['set', { lease: 1.5 }], ['wait', 50], ['do', 'crash'], ['wait', 35]],
    },
    break: {
      title: 'Give one shelf to two holders', say: 'The leader and one other will lose their link to the rest. Everybody can still reach the shelf. The clocks here run **30% fast or slow**, and each one looks right to its owner. Find two different ways to have two holders.',
      setup: { cfg: { lease: 6 }, script: [['wait', 15], ['set', { drift: 30 }]] },
      tasks: [{ text: 'With a majority needed, get two holders because of the clocks', done: h => h.ever((s, c) => holders(s).length > 1 && c.need * 2 > c.n) }, { text: 'Have a book packed twice', done: h => h.ever(s => s.clash > 0) }, { text: 'Let 2 votes of 5 win, and have two holders for 3 seconds', done: h => h.c.n === 5 && h.c.need === 2 && h.s.both > 30 }],
      hints: ['Cut off the leader while it’s A or E, whose clocks are slow. E leads when the step opens. Watch how many seconds it thinks it has left.', 'A slow clock makes a lease last longer for its holder. Fast clocks free the voters early.', 'Repair, set Votes needed to win to 2, and cut again. Now each side has enough votes.'],
      learned: 'Two groups of three out of five must share a member, and that member votes once per term. Two groups of two needn’t. The lease has a different weak spot: it’s only as safe as the clocks that measure it.',
      solve: [['do', 'split'], ['wait', 85], ['do', 'heal'], ['set', { need: 2 }], ['wait', 15], ['do', 'split'], ['wait', 130]],
    },
    fix: {
      title: 'Make the old holder harmless', say: 'The clocks are 20% out. First make sure a holder **stops before** anyone else can start. Then freeze it in the middle of its work: it checked the clock, stopped, and wakes up seconds later without noticing.',
      setup: { cfg: { lease: 3 }, script: [['wait', 15], ['set', { drift: 20 }]] },
      tasks: [{ text: 'Cut the leader off and hand over with never two holders, whatever the clocks do', done: h => h.used('split') > 0 && slack(h.c) >= 0 && h.s.side.length > 0 && holders(h.s).length === 1 && !h.s.side.includes(holders(h.s)[0]) && !h.s.both }, { text: 'Freeze the leader and see its late write packed twice, with never two holders', done: h => h.used('freeze') > 0 && h.s.clash > 0 && !h.s.both && slack(h.c) >= 0 }, { text: 'Freeze it again, and have the shelf refuse the late write', done: h => h.used('freeze') > 0 && h.s.refused > 0 && !h.s.clash }],
      hints: ['The slowest holder’s lease lasts 1/0.8 as long as it should. The fastest voter’s promise lasts only 1/1.2.', 'Stopping early by 35% of the lease covers clocks that are 20% out.', 'No lease can help a program that isn’t running. Turn on “Shelf refuses older terms” and freeze it again.'],
      learned: 'A lease keeps two holders from **working** at the same time, if the clocks behave. A **fencing token** makes a mistake harmless even when they don’t: whoever guards the shelf compares numbers, and needs no clock.',
      solve: [['set', { margin: 35 }], ['do', 'split'], ['wait', 60], ['do', 'heal'], ['wait', 20], ['do', 'freeze'], ['wait', 80], ['set', { fence: true }], ['do', 'freeze'], ['wait', 80]],
    },
  },
  prove: {
    title: 'Sign off shelf 14', say: 'Choose the voters, the votes, the lease and the safeguards. The tests crash two computers at once, split the network, freeze a holder, and assume clocks that are **20% out**. Five voters at most.',
    start: { n: 4, need: 2, lease: 6, spread: false }, hints: ['Start with voters and votes: a majority must survive two crashes.', 'The clock test is a sum: the holder’s lease on a clock 20% slow must end before a voter’s promise on a clock 20% fast.', 'A long lease makes the wait after a crash long. A short one with a large margin runs out before it’s renewed.'],
    checks: c0 => {
      const c = { ...c0, drift: 20 }, seeds = [1, 2, 3, 4], go = (script: [number, string][], len = 200) => seeds.map(k => run(lab, c, len, script, k))
      const calm = go([], 120), use = Math.min(...calm.map(f => f.slice(40).filter(x => holders(x.s).length).length / (f.length - 40)))
      const back = Math.max(...go([[60, 'crash'], [60, 'crash']], 190).map(f => { const i = f.findIndex((x, i) => i > 63 && holders(x.s).length > 0); return i < 0 ? 99 : (i - 62) / 10 }))
      const two = Math.max(...go([[60, 'split']]).map(f => f.at(-1)!.s.both)), late = Math.max(...go([[60, 'freeze']]).map(f => f.at(-1)!.s.clash)), z = slack(c), major = c.need * 2 > c.n
      return [
        { name: 'An ordinary day', pass: use >= 0.99 && c.n <= 5, got: `${c.n} voters; the shelf had a holder ${Math.round(use * 100)}% of the time`, want: '99%, with 5 voters at most' },
        { name: 'Two computers crash', pass: back <= 6, got: back > 90 ? 'Nobody could take over' : `A new holder after ${num(back, 1)} s`, want: 'within 6 seconds' },
        { name: 'The network splits', pass: major && !two, got: !major ? `Two groups of ${c.need} could each choose a leader` : two ? `Two holders for ${num(two / 10, 1)} s` : 'Never two holders', want: 'never two' },
        { name: 'Clocks 20% out', pass: z >= 0, got: z >= 0 ? `At worst, the old holder stops ${num(z, 2)} s before a voter is free` : `At worst, the old holder goes on for ${num(-z, 1)} s too long`, want: 'stops first, in the worst case' },
        { name: 'A holder freezes', pass: !late, got: late ? `${late} book packed twice` : 'The late write did no harm', want: 'nothing packed twice' },
      ]
    },
    answer: { n: 5, need: 3, lease: 2.5, margin: 40, spread: true, fence: true },
    wrong: [{ n: 5, need: 3, lease: 2.5, margin: 0, spread: true, fence: true }, { n: 5, need: 3, lease: 2.5, margin: 40, spread: true, fence: false }, { n: 5, need: 4, lease: 2.5, margin: 40, spread: true, fence: true }, { n: 5, need: 3, lease: 1, margin: 60, spread: true, fence: true }, { n: 5, need: 3, lease: 2.5, margin: 40, spread: false, fence: true }],
    questions: [
      { kind: 'number', ask: 'You must keep working with any 3 voters down. What’s the smallest number of voters?', unit: 'voters', answer: 7, within: 0, right: 'Right. 4 of 7 is a majority, and 7 − 3 = 4. In general it’s 2f + 1.', wrong: 'The voters that are left must still be more than half of all of them, counting the ones that are down.' },
      { kind: 'choice', ask: 'Why do two majorities of the same group protect you?', options: [{ text: 'A majority is faster to reach', why: 'Asking fewer would be faster still. Speed isn’t the reason.' }, { text: 'They always share at least one voter, and that voter won’t vote twice', right: true, why: 'Yes. The shared voter remembers its vote, so the second group can’t reach a majority in the same term.' }, { text: 'Most computers are usually right', why: 'Nobody is weighing opinions here. The voters could all prefer the wrong one, and there would still be only one.' }] },
      { kind: 'choice', ask: 'A program holds a lock for 30 seconds. It checks that 20 seconds are left, then writes to a file. Can the write arrive after the lock has gone to another?', options: [{ text: 'No, 20 seconds is plenty', why: 'It is, nearly always. A long pause or a slow network can still use it up, after the check.' }, { text: 'No, if it checks again before writing', why: 'The pause can come after the second check too. There is always a gap between checking and writing.' }, { text: 'Yes, so the file store should check a number that grows with every lock', right: true, why: 'Yes. That’s a fencing token. The store turns away anything older than the newest number it has seen.' }] },
      { kind: 'choice', ask: 'Two orders came from two computers, stamped 10:00:00.120 and 10:00:00.125. Which came first?', options: [{ text: 'You can’t tell from this', right: true, why: 'Yes. Their clocks may differ by more than 5 ms. Use a counter that both pass on, or let one place number them.' }, { text: 'The first, by 5 ms', why: 'Only if the two clocks agree to better than 5 ms, which ordinary clocks don’t promise.' }, { text: 'They came at the same time', why: 'They may have. The stamps don’t show that either.' }] },
    ],
    model: 'Five computers vote and three votes win, so the shelf survives any two crashes and can never have two leaders in one term.\n\nA lease lasts 2.5 seconds and the holder stops 40% early. That covers clocks that are 20% out, far worse than ours. **The price is a gap of about five seconds when a leader dies.**\n\nEvery write to the shelf carries the term. The shelf refuses anything older than the newest term it has seen, because a frozen program can’t know that its time is up. If three voters are down, nobody packs shelf 14, and we accept that.',
    checklist: ['Says how many crashes it survives, and what happens after one more', 'Says why two groups can’t both win', 'Doesn’t rely on clocks alone', 'Names the gap after a crash'],
    compare: { head: ['Safeguard', 'Good for', 'Watch out for'], rows: [['Majority of votes', 'One leader per term, whatever the network does', 'Stops when half are down or cut off'], ['Lease', 'A crashed holder is replaced without anyone’s help', 'Trusts that clocks run at about the same speed'], ['Safety margin', 'Clocks that are a little out', 'Must be larger than the worst drift'], ['Fencing token', 'Pauses, slow networks, bad clocks', 'The thing being protected has to check it']] },
  },
}
/** Term and vote were on disk. The promise wasn't, so a restarted voter waits a whole lease before it votes. */
function up(x: Node | undefined, c: C, rnd: Rnd) { if (!x || x.up) return; x.up = true; x.role = 'follower'; x.promise = x.clk + c.lease; x.wake = x.promise + rest(c, rnd) }
export default lab
