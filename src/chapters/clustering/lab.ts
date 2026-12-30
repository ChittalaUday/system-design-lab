import { num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { SNode, Scene, Tone } from '../../scene/types.ts'

// Up to five machines in two rooms share one job: print each parcel's label once. One is in charge and the rest stand by.
// Orders: 3 a second. The one in charge takes a sheet of up to 6 orders, sends it to the printer and prints 10 labels a second.
// It says "I'm here" to every other machine each 0.3 s. Messages take 50 to 100 ms. Now and then a machine's network hiccups for
// 0.3 to 1.2 s and its messages are lost. The printer has its own cable and can always be reached.
// Hear nothing from the one in charge for the waiting time (plus 0.3 to 0.8 s, so they don't all jump at once): try to take over.
// Without majority voting, trying is enough. With it, you need votes from more than half of ALL the machines, dead ones included, a machine
// won't vote while it still hears a leader, and a leader that can't reach a majority stops after the waiting time, so before anyone could replace it.
// Every takeover has a higher number (its term). The new one asks the printer which label came last and carries on from there.
// The old one, if it still thinks it's in charge, knows nothing of this. "Refuse" means the printer rejects lower terms.
const DT = 0.1, BEAT = 0.3, SHEET = 6, ROOM2 = [1, 2, 4], NAMES = ['A', 'B', 'C', 'D', 'E']
type C = { n: number; wait: number; vote: boolean; fence: boolean }
interface Node { up: boolean; role: 'lead' | 'ask' | 'by'; term: number; want: number; voted: number; mine: number; heard: number; again: number; extra: number; acks: number[]; votes: number[]; hand: number[]; sheet: number; done: number; beat: number; frozen: number; bad: number }
interface Msg { from: number; to: number; kind: 'beat' | 'ack' | 'ask' | 'yes' | 'no'; term: number; t0: number; t1: number }
interface S { now: number; m: Node[]; net: Msg[]; cut: boolean; freeze: boolean; next: number; labels: { n: number; twice: boolean; by: number }[]; last: number; seen: number[]; twice: number; refused: number; term: number; changes: number; idle: number; two: number; gap: number; worst: number }
const node = (i: number): Node => ({ up: true, role: i ? 'by' : 'lead', term: 1, want: 1, voted: 1, mine: -1, heard: 0, again: 0, extra: i * 0.12, acks: [0, 0, 0, 0, 0], votes: [], hand: [], sheet: 1, done: 0, beat: 0, frozen: 0, bad: 0 })
const most = (n: number) => Math.floor(n / 2) + 1
const awake = (s: S, i: number) => s.m[i].up && s.m[i].frozen <= s.now
const leaders = (s: S) => s.m.map((_, i) => i).filter(i => s.m[i].role === 'lead' && awake(s, i))
const room = (i: number) => ROOM2.includes(i) ? 2 : 1
const waiting = (s: S) => s.next - s.last

function step(s: S, c: C, rnd: () => number, t: number) {
  s.now = t
  while (s.m.length < c.n) s.m.push({ ...node(s.m.length), heard: t, term: Math.max(...s.m.map(x => x.term)) })
  if (s.m.length > c.n) { s.m = s.m.slice(0, c.n); s.net = s.net.filter(x => x.from < c.n && x.to < c.n) }
  const send = (from: number, to: number, kind: Msg['kind'], term: number) => { if (s.m[from].bad > t || (s.cut && room(from) !== room(to))) return; s.net.push({ from, to, kind, term, t0: t, t1: t + 0.05 + rnd() * 0.05 }) }
  const others = (i: number) => s.m.map((_, j) => j).filter(j => j !== i)
  const down = (m: Node, term: number) => { m.role = 'by'; m.term = Math.max(m.term, term); m.votes = []; m.extra = rnd() * 0.5; m.heard = t }
  const lead = (i: number) => { const m = s.m[i]; m.role = 'lead'; m.term = m.want; m.done = s.last; m.beat = 0; m.acks = m.acks.map(() => t); s.changes++; s.term = Math.max(s.term, m.term) }
  for (const m of s.m) if (rnd() < 0.02 && t > m.bad + 1.5) m.bad = t + 0.3 + rnd() * 0.9
  s.next += poisson(3 * DT, rnd)

  for (const x of s.net.filter(x => x.t1 <= t)) {
    const m = s.m[x.to]; if (!awake(s, x.to) || m.bad > t || (s.cut && room(x.from) !== room(x.to))) continue
    if (x.kind === 'beat') {
      if (x.term < m.term) { send(x.to, x.from, 'ack', m.term); continue }
      if (m.role === 'lead' && (x.term > m.term || x.from < x.to)) down(m, x.term)
      if (m.role !== 'lead') { m.role = 'by'; m.term = x.term; m.heard = t; send(x.to, x.from, 'ack', x.term) }
    } else if (x.kind === 'ack') { if (x.term <= m.term) m.acks[x.from] = t; else if (m.role === 'lead') down(m, x.term) }
    else if (x.kind === 'ask') {
      const free = m.role === 'by' || (m.role === 'ask' && x.term > m.want), yes = free && x.term > m.term && t - m.heard > c.wait + 0.1 && (x.term > m.voted || (x.term === m.voted && m.mine === x.from))
      if (yes) { m.voted = x.term; m.mine = x.from; m.role = 'by'; m.again = t + 0.7 + rnd() * 0.5 }
      send(x.to, x.from, yes ? 'yes' : 'no', yes ? x.term : Math.max(m.voted, m.term))
    } else if (x.kind === 'no') m.voted = Math.max(m.voted, x.term)
    else if (m.role === 'ask' && x.term === m.want && !m.votes.includes(x.from)) { m.votes.push(x.from); if (m.votes.length >= most(c.n)) lead(x.to) }
  }
  s.net = s.net.filter(x => x.t1 > t)

  s.m.forEach((m, i) => {
    if (!awake(s, i)) return
    if (m.role === 'lead') {
      if (t >= m.beat) { m.beat = t + BEAT; for (const j of others(i)) send(i, j, 'beat', m.term) }
      if (c.vote && 1 + others(i).filter(j => t - m.acks[j] < c.wait).length < most(c.n)) { down(m, m.term); return }
      if (!m.hand.length && s.next - m.done >= 4) { const k = Math.min(SHEET, s.next - m.done); m.hand = Array.from({ length: k }, (_, q) => m.done + q + 1); m.done += k; m.sheet = m.term; if (s.freeze) { s.freeze = false; m.frozen = t + 5; return } }
    } else if (t - m.heard > c.wait + 0.3 + m.extra && t >= m.again) {
      m.want = Math.max(m.term, m.voted, m.want) + 1; m.again = t + 0.7 + rnd() * 0.5
      if (!c.vote || c.n === 1) lead(i); else { m.role = 'ask'; m.votes = [i]; for (const j of others(i)) send(i, j, 'ask', m.want) }
    }
    // What's already on its way to the printer gets printed, whatever this machine has learned since.
    if (m.hand.length) {
      if (c.fence && m.sheet < s.term) { s.refused += m.hand.length; m.hand = []; if (m.role === 'lead' && m.term < s.term) down(m, s.term); return }
      const n = m.hand.shift()!, twice = s.seen.includes(n); s.labels = [...s.labels.slice(-29), { n, twice, by: i }]; s.seen = [...s.seen.slice(-149), n]; if (twice) s.twice++; s.last = Math.max(s.last, n)
    }
  })
  const k = leaders(s).length
  if (!k) { s.idle += DT; s.gap += DT; s.worst = Math.max(s.worst, s.gap) } else s.gap = 0
  if (k > 1) s.two += DT
}
const POS = [[106, 104], [330, 104], [490, 104], [106, 244], [530, 244]]
function view(s: S, c: C): Scene {
  const L = leaders(s), n = Math.min(c.n, s.m.length)
  const nodes: SNode[] = s.m.slice(0, n).map((m, i) => { const on = L.includes(i), asleep = m.up && !awake(s, i); return { id: 'n' + i, kind: 'server', x: POS[i][0], y: n < 4 ? (i === 2 ? 224 : 130) : POS[i][1], name: 'Machine ' + NAMES[i], off: !m.up, act: m.up ? `crash:${i}` : `start:${i}`, fill: on ? 0.7 : 0.1, tone: asleep ? 'warn' : on ? (L.length > 1 ? 'bad' : 'ok') : m.role === 'ask' && m.up ? 'info' : 'plain', sub: !m.up ? 'stopped' : asleep ? 'frozen' : on ? `leader ${m.term}` : m.role === 'ask' ? `${m.votes.length} of ${most(c.n)} votes` : m.bad > s.now ? 'hiccup' : 'standing by' } })
  const link = (i: number) => ({ from: 'n' + i, to: 'p', flow: 1.4, tone: (L.length > 1 ? 'bad' : 'ok') as Tone })
  return {
    zones: [{ id: 'z1', x: 14, y: 22, w: 186, h: 290, name: 'Room 1' }, { id: 'z2', x: 262, y: 22, w: 344, h: 290, name: 'Room 2' }],
    nodes: [...nodes, { id: 'p', kind: 'box', x: 236, y: 392, name: 'Label printer', sub: c.fence ? `refuses before ${s.term}` : 'accepts anyone', tone: L.length > 1 && !c.fence ? 'bad' : 'plain' }, { id: 'q', kind: 'queue', x: 84, y: 392, name: 'Orders', sub: `${num(Math.max(0, waiting(s)))} waiting`, stack: Math.min(5, Math.ceil(waiting(s) / 6)), tone: waiting(s) > 24 ? 'warn' : 'plain' }],
    links: [...(n > 1 ? [{ from: 'n0', to: 'n1', cut: s.cut, act: s.cut ? 'mend' : 'cut', label: s.cut ? 'cable cut' : '' }] : []), ...(n > 2 ? [{ from: 'n1', to: 'n2' }] : []), ...(n > 3 ? [{ from: 'n3', to: 'n0' }] : []), ...(n > 4 ? [{ from: 'n2', to: 'n4' }] : []), ...L.map(link)],
    dots: s.net.filter(x => x.from < n && x.to < n).map((x, i) => ({ id: `${x.from}${x.to}${x.kind}${i}`, from: 'n' + x.from, to: 'n' + x.to, p: Math.min(1, (s.now - x.t0) / (x.t1 - x.t0)), tone: (x.kind === 'beat' ? 'ok' : x.kind === 'ack' ? 'dim' : x.kind === 'no' ? 'warn' : 'info') as Tone, ...(x.kind === 'ask' ? { label: 'vote?' } : x.kind === 'yes' || x.kind === 'no' ? { label: x.kind } : {}) })),
    grids: [{ id: 'g', x: 340, y: 350, cols: 10, size: 32, title: 'Labels, newest last. Red ones are repeats.', cells: Array.from({ length: 30 }, (_, i) => { const l = s.labels[i]; return l ? { t: String(l.n % 1000), tone: (l.twice ? 'bad' : 'plain') as Tone, solid: l.twice } : { tone: 'dim' as Tone } }) }],
  }
}
const lab: Lab<S, C> = {
  dt: DT, ms: 100,
  cfg: { n: 2, wait: 2, vote: false, fence: false },
  controls: [
    { id: 'n', label: 'Machines', kind: 'number', min: 1, max: 5, note: '£40 a month each. A and D are in room 1.' },
    { id: 'wait', label: 'Take over after silence of', kind: 'number', min: 0.4, max: 8, step: 0.2, unit: 's' },
    { id: 'vote', label: 'Ask a majority first', kind: 'toggle', note: 'More than half of all the machines must agree' },
    { id: 'fence', label: 'Printer refuses an old leader', kind: 'toggle', note: 'It only accepts the highest number it has seen' },
  ],
  init: c => ({ now: 0, m: Array.from({ length: c.n }, (_, i) => node(i)), net: [], cut: false, freeze: false, next: 0, labels: [], last: 0, seen: [], twice: 0, refused: 0, term: 1, changes: 0, idle: 0, two: 0, gap: 0, worst: 0 }),
  step, view,
  actions: [
    { id: 'cut', label: 'Cut the cable between the rooms', tone: 'bad', when: s => !s.cut && s.m.length > 1, run: s => { s.cut = true } },
    { id: 'mend', label: 'Mend the cable', tone: 'ok', when: s => s.cut, run: s => { s.cut = false } },
    { id: 'crash', label: 'Stop the one in charge', tone: 'bad', when: s => leaders(s).length > 0, run: (s, _c, _r, a) => { const i = a === '' ? leaders(s)[0] : +a, m = s.m[i]; if (m) { m.up = false; m.role = 'by'; m.hand = [] } } },
    { id: 'start', label: 'Start every stopped machine', tone: 'ok', when: s => s.m.some(m => !m.up), run: (s, _c, _r, a) => { s.m.forEach((m, i) => { if (!m.up && (a === '' || i === +a)) { m.up = true; m.heard = s.now; m.role = 'by' } }) } },
    { id: 'freeze', label: 'Freeze the one in charge for 5 s', tone: 'bad', when: s => leaders(s).length > 0 && !s.freeze, run: s => { s.freeze = true } },
  ],
  say: (s, c) => {
    const L = leaders(s), up = s.m.filter(m => m.up).length, f = s.m.findIndex(m => m.up && m.frozen > s.now)
    if (L.length > 1) return `Machines ${L.map(i => NAMES[i]).join(' and ')} both believe they’re in charge.${c.fence ? ' The printer accepts only the newer one.' : ' Both are printing.'}`
    if (!L.length) return c.vote && up < most(c.n) ? `Nobody is in charge. ${up} machine${up === 1 ? ' is' : 's are'} running, and it takes ${most(c.n)} of ${c.n} to agree.` : c.vote && s.cut ? `Nobody is in charge yet. Each side needs ${most(c.n)} of ${c.n} votes.` : up ? 'Nobody is in charge. The others are waiting to be sure.' : 'Every machine is stopped.'
    if (f >= 0) return `Machine ${NAMES[f]} is frozen with a sheet of labels in its hands. ${L[0] === undefined ? '' : `Machine ${NAMES[L[0]]} has taken over.`}`
    if (s.labels.slice(-8).some(l => l.twice)) return 'Some orders now have two labels. The warehouse will send two parcels.'
    if (s.freeze) return 'The one in charge will freeze as it picks up its next sheet.'
    return `Machine ${NAMES[L[0]]} is in charge. It says so three times a second, and the others listen.`
  },
  readouts: s => [
    { name: 'In charge', value: leaders(s).length ? leaders(s).map(i => NAMES[i]).join(' and ') : 'Nobody', tone: leaders(s).length === 1 ? 'ok' : 'bad' }, { name: 'Labels printed twice', value: num(s.twice), tone: s.twice ? 'bad' : 'ok' }, { name: 'Refused by the printer', value: num(s.refused) },
    { name: 'Longest time with nobody', value: `${num(s.worst, 1)} s`, tone: s.worst > 4 ? 'warn' : 'plain' }, { name: 'Changes of leader', value: String(s.changes) },
  ],
  charts: [{ title: 'Machines in charge', floor: 2, limit: { value: 1, label: 'one' }, series: [{ name: 'In charge', get: s => leaders(s).length }] }, { title: 'Orders waiting', floor: 30, series: [{ name: 'Waiting', get: s => Math.max(0, waiting(s)) }] }],
  missions: {
    explore: {
      title: 'Let the spare take over', say: 'Machine A prints the labels. Machine B stands by and listens for A’s regular “I’m here”. **Stop A** and see how B finds out. Then bring A back.',
      setup: { script: [['wait', 20]] },
      tasks: [{ text: 'Stop the machine in charge', done: h => h.used('crash') > 0 }, { text: 'See the other one take over', done: h => h.used('crash') > 0 && h.s.changes > 0 && leaders(h.s).length === 1 }, { text: 'Start the stopped machine, and see it stand by', done: h => h.used('start') > 0 && h.s.m.every(m => m.up) && leaders(h.s).length === 1 && h.s.changes === 1 }],
      hints: ['Use the button, or click the machine.', 'Press play. B waits for two seconds of silence before it acts.', 'Start the stopped machine once B is in charge. It hears B and stays out of the way.'],
      learned: 'The spare can’t see a crash. It only notices **silence**, and it has to decide how much silence is enough. Taking over like this is called failover.',
      solve: [['do', 'crash'], ['wait', 45], ['do', 'start'], ['wait', 30]],
    },
    simulate: {
      title: 'Choose how patient to be', say: 'Three machines vote on who’s in charge. The network has small hiccups of up to 1.2 seconds. A short waiting time replaces a dead machine quickly, **and also replaces a healthy one that coughed**. Find the shortest that stays calm.',
      setup: { cfg: { n: 3, vote: true, wait: 0.6 } },
      tasks: [{ text: 'See the leader change with nothing broken', done: h => h.used('crash') === 0 && h.s.changes > 0 }, { text: 'Go 12 seconds without a change of leader', done: h => h.held(120, s => s.changes === h.s.changes && leaders(s).length === 1) }, { text: 'Then stop the one in charge, and have a new one within 4 seconds', done: h => { const F = h.frames, k = F.findIndex((f, i) => i > 0 && f.t === F[i - 1].t && f.s.m.filter(m => m.up).length < F[i - 1].s.m.filter(m => m.up).length); if (k < 0) return false; const calm = F.slice(0, k).filter(f => f.t > F[k].t - 12); return F[k].t - F[0].t >= 12 && calm.every(f => f.s.changes === F[k].s.changes) && F.slice(k).some(f => leaders(f.s).length === 1 && f.t - F[k].t <= 4) } }],
      hints: ['Let it run at 0.6 seconds for ten seconds or so, and watch who is in charge.', 'The waiting time has to be longer than the longest hiccup, plus the time between two messages.', '1.2 + 0.3 is 1.5 seconds. Try 1.8, wait 12 calm seconds, then stop the one in charge.'],
      learned: 'Silence from a dead machine and silence from a slow network sound the same. A short wait means false alarms; a long one means a longer stop. There’s no setting without either.',
      solve: [['wait', 110], ['set', { wait: 1.8 }], ['wait', 135], ['do', 'crash'], ['wait', 40]],
    },
    break: {
      title: 'Put two machines in charge', say: 'A builder drills through the cable between the rooms. **Nothing has crashed.** A and B are both healthy, both have power, and both can reach the printer. They just can’t hear each other.',
      setup: { cfg: { n: 2, vote: false, wait: 2 }, script: [['wait', 20]] },
      tasks: [{ text: 'Cut the cable', done: h => h.used('cut') > 0 }, { text: 'Get two machines in charge at once', done: h => h.ever(s => leaders(s).length > 1) }, { text: 'Print 15 labels twice', done: h => h.s.twice >= 15 }],
      hints: ['Click the cable, or use the button.', 'B hears nothing. From where it stands, A is dead.', 'Keep playing for ten seconds or so, and watch the labels at the bottom.'],
      learned: 'This is **split brain**. Each machine did exactly what it was told. The rule was wrong: “I can’t hear you” was taken to mean “you’re dead”.',
      solve: [['do', 'cut'], ['wait', 120]],
    },
    fix: {
      title: 'Never two, and still never none', say: 'Same builder, same cable. Make sure only one machine prints, and that somebody does. Start with voting. Then freeze the one in charge: it wakes up five seconds later, **still sure of itself**, with a sheet of labels in its hands.',
      setup: { cfg: { n: 2, vote: false, wait: 2 }, script: [['wait', 20]] },
      tasks: [{ text: 'Cut the cable, and have exactly one machine in charge 4 seconds later', done: h => h.held(40, (s, c) => s.cut && c.vote) && leaders(h.s).length === 1 && h.s.gap === 0 }, { text: 'Freeze the one in charge, and see the printer refuse its old sheet', done: h => h.used('freeze') > 0 && h.s.refused > 0 }, { text: 'Get through both without printing a label twice', done: h => h.used('cut') > 0 && h.used('freeze') > 0 && h.s.refused > 0 && h.s.twice === 0 && leaders(h.s).length === 1 }],
      hints: ['Turn on voting with two machines, then cut the cable. Neither side can get two votes, so everything stops.', 'With three machines, one side of any single cut has two of them. That’s a majority.', 'Voting can’t stop a machine that’s asleep. Let the printer refuse anything from an old leader, then freeze the one in charge.'],
      learned: 'More than half can only exist on one side. That gives you **one leader at most**. A leader that slept through its own replacement still has to be stopped at the door, and that’s called fencing.',
      solve: [['set', { vote: true }], ['set', { n: 3 }], ['set', { fence: true }], ['do', 'cut'], ['wait', 50], ['do', 'mend'], ['wait', 20], ['do', 'freeze'], ['wait', 90]],
    },
  },
  prove: {
    title: 'Run the stockroom unattended', say: 'Mara and Theo are both away for a week. The tests run an ordinary spell with hiccups, a crash, a cut cable and a frozen leader. Orders must never wait long, no label may be printed twice, and the budget is **£150 a month**.',
    start: { n: 2, wait: 0.6, vote: false, fence: false }, hints: ['Count the votes on each side of the cable for two, three and four machines.', 'The waiting time must outlast a hiccup. Then make it no longer than you need.', 'The frozen leader is the case that voting alone doesn’t cover.'],
    checks: c => {
      const test = (ticks: number, script: [number, string][]) => { const f = [1, 2, 3].map(k => run(lab, c, ticks, script, k).at(-1)!.s); return { twice: sum(f.map(s => s.twice)), changes: Math.max(...f.map(s => s.changes)), gap: Math.max(...f.map(s => s.worst)), two: Math.max(...f.map(s => s.two)) } }
      const calm = test(400, []), crash = test(200, [[60, 'crash']]), cut = test(260, [[60, 'cut']]), froze = test(260, [[60, 'freeze']])
      const labels = (x: { twice: number }) => x.twice ? `${x.twice} labels printed twice` : 'no label printed twice'
      return [
        { name: 'An ordinary spell', pass: calm.changes === 0 && !calm.twice, got: `${calm.changes ? `The leader changed ${calm.changes === 1 ? 'once' : calm.changes + ' times'}` : 'The same leader throughout'}, ${labels(calm)}`, want: 'no change and no repeats' },
        { name: 'The leader crashes', pass: crash.gap <= 4 && !crash.twice, got: `Nobody in charge for ${num(crash.gap, 1)} s, ${labels(crash)}`, want: '4 s at most, no repeats' },
        { name: 'The cable is cut', pass: cut.gap <= 4 && !cut.twice && cut.two < 0.05, got: cut.two >= 0.05 ? `Two in charge for ${num(cut.two, 1)} s, ${labels(cut)}` : `Nobody in charge for ${num(cut.gap, 1)} s, ${labels(cut)}`, want: 'never two, never none for more than 4 s' },
        { name: 'The leader freezes', pass: froze.gap <= 4 && !froze.twice, got: `Nobody in charge for ${num(froze.gap, 1)} s, ${labels(froze)}`, want: '4 s at most, no repeats' },
        { name: 'The bill', pass: c.n * 40 <= 150, got: `£${c.n * 40} a month`, want: '£150 at most' },
      ]
    },
    answer: { n: 3, wait: 1.8, vote: true, fence: true }, wrong: [{ n: 2, wait: 1.8, vote: true, fence: true }, { n: 3, wait: 1.8, vote: true, fence: false }, { n: 3, wait: 0.6, vote: true, fence: true }, { n: 3, wait: 1.8, vote: false, fence: true }, { n: 5, wait: 1.8, vote: true, fence: true }],
    questions: [
      { kind: 'number', ask: 'A cluster has 7 machines and needs a majority to work. How many can fail before it stops?', unit: 'machines', answer: 3, within: 0, right: 'Right. A majority of 7 is 4, so 3 can go.', wrong: 'Find the smallest number that is more than half of 7, and take it from 7.' },
      { kind: 'choice', ask: 'You have three machines and someone offers you a fourth, “for safety”. What does it buy a cluster that votes?', options: [{ text: 'It can now lose two machines', why: 'A majority of 4 is 3, so it can still only lose one.' }, { text: 'Nothing: it can still lose only one, and can now split two against two', right: true, why: 'Yes. Go to five if you need to survive two failures.' }, { text: 'Faster votes, because there are more voters', why: 'It needs three votes where it needed two, so if anything it’s slower.' }] },
      { kind: 'choice', ask: 'Eight servers behind a load balancer all serve the same pages and don’t know about each other. One dies. What do the others have to agree on?', options: [{ text: 'Nothing. The balancer stops sending visitors to it', right: true, why: 'Yes. They hold nothing that only one may do, so no leader is needed. Balancing and clustering solve different problems.' }, { text: 'Which of them is the new leader', why: 'Nothing here needs a leader. Any server can answer any visitor.' }, { text: 'Whether they still have a majority', why: 'Seven copies of the same pages can’t contradict each other.' }] },
      { kind: 'order', ask: 'A leader is cut off from the rest of a voting cluster of five. Put what happens in order.', items: ['The leader stops hearing from the others', 'The leader steps down, because it can’t reach a majority', 'The other four give up waiting and vote', 'The new leader starts work with a higher number'], right: 'Right. The old one stops shortly before the others can replace it, so there’s a brief gap and never an overlap.', wrong: 'For safety, the old leader has to stop before a new one can start.' },
    ],
    model: 'Three machines, one in charge. A machine takes over after 1.8 seconds of silence, and only if two of the three agree. That’s longer than any hiccup we’ve seen, so it doesn’t jump at shadows.\n\nIf the cable is cut, one side has two votes and carries on. The other side stops. **We prefer a stopped machine to a second one that thinks it’s in charge.**\n\nEach takeover gets a higher number, and the printer refuses lower ones. That covers a leader that froze and woke up late.\n\n**What we accept:** when a leader fails, nothing prints for two or three seconds. And if two machines fail together, everything stops until one is back.',
    checklist: ['Says how a machine decides that another is gone', 'Says what each side does when they can’t hear each other', 'Stops an old leader that comes back', 'Admits how many failures would stop it'],
    compare: { head: ['Set-up', 'Good for', 'Watch out for'], rows: [['Active-passive, two machines', 'Simple jobs, one spare', 'Can’t tell a dead partner from a cut cable'], ['Voting, three or five', 'Jobs only one may do', 'Stops when the majority is gone'], ['Active-active', 'Work that can be shared out', 'Two machines changing the same thing'], ['Load balancing alone', 'Identical servers with nothing to agree on', 'Gives you no leader and no shared memory']] },
  },
}
export default lab
