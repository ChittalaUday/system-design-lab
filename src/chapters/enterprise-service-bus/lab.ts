import { clamp, num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { Kind, SCell, Scene, SGrid, SNode, Tone } from '../../scene/types.ts'

// Months in the life of a bus, in working days. Five systems send 1,800 messages a day through it. Nine rules sit in the bus or with
// the teams that need them. A program is released whole: a change takes half a day to write, plus 0.15 days to test for every
// rule in the same program. The bus can only test one release at a time, however many people work on it.
// A faulty rule takes down the program it lives in for 0.1 days plus 0.1 for every rule there. In the bus, that stops every message.
// In a team's own program, it stops only the messages that use the rule. One release in about 80 is faulty for every rule it holds.
// A rule that several teams need, moved out, becomes one copy in each. Each team gets to its copy within 4 days, and while the copies
// differ, 3 in 10 of the messages that use the rule fail.
type C = { pick: string; inside: string; people: number; copies: number }
const RULES = [
  { id: 'R', name: 'routing', users: [0, 1, 2, 3, 4], rate: 0.02, touch: 1 }, { id: 'A', name: 'addresses', users: [0, 1, 2], rate: 0.02, touch: 0.8 }, { id: 'C', name: 'currency', users: [0, 1, 3], rate: 0.02, touch: 0.2 },
  { id: 'G', name: 'gift wrap', users: [0], rate: 0.2, touch: 0.1 }, { id: 'F', name: 'free delivery', users: [0], rate: 0.16, touch: 0.6 }, { id: 'T', name: 'trade discount', users: [1], rate: 0.1, touch: 0.1 },
  { id: 'P', name: 'picking order', users: [2], rate: 0.05, touch: 0.6 }, { id: 'L', name: 'refund limit', users: [3], rate: 0.05, touch: 0.05 }, { id: 'E', name: 'email wording', users: [4], rate: 0.2, touch: 0.6 },
]
const ALL = RULES.map(r => r.id).join(''), OWNED = RULES.filter(r => r.users.length === 1), SHARED = RULES.filter(r => r.users.length > 1)
const TEAMS: { name: string; kind: Kind }[] = [{ name: 'Shop', kind: 'shop' }, { name: 'Partners', kind: 'users' }, { name: 'Warehouse', kind: 'van' }, { name: 'Accounts', kind: 'doc' }, { name: 'Mailer', kind: 'laptop' }]
interface Job { r: string; at: number; from: number; end: number; ask: number }
interface S { t: number; ask: number; q: Job[]; jobs: Job[]; slot: number; teams: Job[][]; open: { ask: number; at: number; left: number; r: string; drift: boolean }[]; down: number; why: string; saved: boolean; faults: { r: string; end: number }[]; risk: number[]; waits: number[]; made: number; lost: number; mixed: number; hist: number[] }
const rule = (id: string) => RULES.find(r => r.id === id)!
const within = (c: C, id: string) => c.inside.includes(id)
const local = (c: C, team: number) => RULES.filter(r => !within(c, r.id) && r.users.includes(team))
const writeAndTest = (n: number) => 0.5 + 0.15 * n, outage = (n: number) => 0.1 + 0.1 * n
const DT = 0.25, PER = 1800
const isDown = (s: S) => s.down > s.t
const waiting = (s: S) => s.q.length + s.jobs.length
const wait = (s: S) => (s.waits.length ? sum(s.waits) / s.waits.length : 0)
const drifting = (s: S) => s.open.filter(o => o.drift)
const failing = (s: S) => (isDown(s) ? 1 : clamp(sum(s.faults.map(f => rule(f.r).touch)) + 0.3 * sum(drifting(s).map(o => rule(o.r).touch)), 0, 1))
const fail = (s: S, c: C, r: string) => { if (within(c, r)) { s.down = Math.max(s.down, s.t + outage(c.inside.length)); s.why = rule(r).name } else s.faults.push({ r, end: s.t + outage(local(c, rule(r).users[0]).length) }) }

function ask(s: S, c: C, r: string, rnd: () => number) {
  const users = rule(r).users, id = ++s.ask
  if (within(c, r)) { s.q.push({ r, at: s.t, from: s.t, end: 0, ask: id }); return }
  s.open.push({ ask: id, at: s.t, left: users.length, r, drift: false })
  for (const u of users) s.teams[u].push({ r, at: s.t, from: s.t + (users.length > 1 ? rnd() * 4 : 0), end: 0, ask: id })
}
const finish = (s: S, at: number) => { s.waits = [...s.waits.slice(-11), s.t - at] }
function step(s: S, c: C, rnd: () => number, t: number) {
  s.t = t
  for (const r of RULES) for (let k = poisson(r.rate * DT, rnd); k > 0; k--) if (s.q.length < 60) ask(s, c, r.id, rnd)
  // The bus: a few people, one release at a time.
  for (const j of s.jobs.filter(j => j.end <= t)) { finish(s, j.at); s.risk[5] += 0.0125 * c.inside.length; if (s.risk[5] >= 1) { s.risk[5]--; fail(s, c, within(c, j.r) ? j.r : c.inside[0] ?? j.r) } }
  s.jobs = s.jobs.filter(j => j.end > t)
  while (s.jobs.length < c.people && s.q.length) { const j = s.q.shift()!; j.end = Math.max(t + 0.5, s.slot) + writeAndTest(c.inside.length) - 0.5; s.slot = j.end; s.jobs.push(j) }
  // Each team: its own program, one change at a time.
  s.teams.forEach((q, i) => {
    const j = q.find(j => j.end > 0)
    if (j && j.end <= t) {
      q.splice(q.indexOf(j), 1); s.made++; s.risk[i] += 0.0125 * local(c, i).length
      if (s.risk[i] >= 1) { s.risk[i]--; if (!within(c, j.r)) fail(s, c, j.r) }
      const o = s.open.find(o => o.ask === j.ask)
      if (o) { o.left--; if (!o.left) { finish(s, o.at); s.open = s.open.filter(x => x !== o) } else o.drift = true }
    }
    if (!q.some(j => j.end > 0)) { const n = q.filter(j => j.from <= t).sort((a, b) => a.from - b.from)[0]; if (n) n.end = t + writeAndTest(local(c, i).length) }
  })
  s.faults = s.faults.filter(f => f.end > t)
  const bad = failing(s) * PER * DT; s.lost += bad; s.mixed += isDown(s) ? 0 : Math.min(1, 0.3 * sum(drifting(s).map(o => rule(o.r).touch))) * PER * DT
  s.hist = [...s.hist.slice(-39), failing(s)]
}
/** Moving a rule takes its waiting changes along. */
function move(s: S, c: C, r: string, rnd: () => number) {
  const out = within(c, r), moved = [...s.q.filter(j => j.r === r).map(j => j.at), ...s.open.filter(o => o.r === r).map(o => o.at)]
  c.inside = RULES.filter(x => (x.id === r ? !out : within(c, x.id))).map(x => x.id).join(''); c.pick = r
  s.q = s.q.filter(j => j.r !== r); s.open = s.open.filter(o => o.r !== r); s.teams = s.teams.map(q => q.filter(j => j.r !== r)); s.faults = s.faults.filter(f => f.r !== r)
  for (const at of moved) { ask(s, c, r, rnd); if (out) s.open.at(-1)!.at = at; else s.q.at(-1)!.at = at }
}
const chip = (s: S, id: string, team: number): SCell => {
  const r = rule(id), q = team < 0 ? [...s.jobs, ...s.q] : s.teams[team], n = q.filter(j => j.r === id).length, going = (team < 0 ? s.jobs : q.filter(j => j.end > 0)).some(j => j.r === id)
  const bad = team < 0 ? isDown(s) && s.why === r.name : s.faults.some(f => f.r === id) || drifting(s).some(o => o.r === id)
  return { t: r.name + (n ? ` ·${n}` : ''), act: `move:${id}`, solid: bad, tone: bad ? 'bad' : going ? 'warn' : r.users.length > 1 ? 'info' : 'plain' }
}
function view(s: S, c: C): Scene {
  const down = isDown(s), X = [80, 220, 360, 500, 640], tone: Tone = down ? 'bad' : 'plain'
  const nodes: SNode[] = [{ id: 'bus', kind: 'lb', x: 360, y: 150, name: 'Bus', off: down, tone: 'info', stack: down ? 0 : Math.min(9, waiting(s)) }]
  const grids: SGrid[] = c.inside ? [{ id: 'in', x: 35, y: 42, cols: 5, wide: 130, size: 25, cells: [...c.inside].map(id => chip(s, id, -1)) }] : []
  TEAMS.forEach((t, i) => {
    const mine = local(c, i), sick = s.faults.some(f => rule(f.r).users[0] === i) || drifting(s).some(o => rule(o.r).users.includes(i))
    nodes.push({ id: 't' + i, kind: t.kind, x: X[i], y: 300, name: t.name, tone: sick ? 'bad' : down ? 'warn' : 'plain', sub: down ? 'cut off' : sick ? 'some fail' : 'working' })
    if (mine.length) grids.push({ id: 'g' + i, x: X[i] - 65, y: 362, cols: 1, wide: 130, size: 25, cells: mine.map(r => chip(s, r.id, i)) })
  })
  return { h: 500, nodes, grids, zones: [{ id: 'z', x: 20, y: 12, w: 680, h: 200, name: `The bus: one program, ${c.inside.length} rule${c.inside.length === 1 ? '' : 's'}, released as a whole`, tone }], texts: [{ id: 'wait', x: 425, y: 138, size: 'md', tone: down ? 'bad' : 'plain', t: down ? 'Stopped' : `${waiting(s)} change${waiting(s) === 1 ? '' : 's'} waiting` }, { id: 'two', x: 425, y: 158, t: c.copies > 1 ? 'Two copies running, same rules' : 'One copy running' }], links: TEAMS.map((_, i) => ({ from: 'bus', to: 't' + i, flow: 0.9, cut: down })) }
}
const ownedOut = OWNED.map(r => r.id).join(''), shared = SHARED.map(r => r.id).join('')
const lab: Lab<S, C> = {
  dt: DT, unit: 'days', ms: 130,
  cfg: { pick: 'G', inside: ALL, people: 1, copies: 1 },
  controls: [
    { id: 'pick', label: 'Rule', kind: 'choice', options: RULES.map(r => ({ value: r.id, label: `${r.name[0].toUpperCase()}${r.name.slice(1)}, needed by ${r.users.length === 5 ? 'all' : r.users.map(u => TEAMS[u].name.toLowerCase()).join(', ')}` })), note: 'Or click a rule in the picture to move it' },
    { id: 'people', label: 'People who can change the bus', kind: 'number', min: 1, max: 4 },
    { id: 'copies', label: 'Copies of the bus running', kind: 'number', min: 1, max: 2, note: 'Both run the same rules' },
  ],
  init: () => ({ t: 0, ask: 0, q: [], jobs: [], slot: 0, teams: [[], [], [], [], []], open: [], down: 0, why: '', saved: false, faults: [], risk: [0, 0, 0, 0, 0, 0], waits: [], made: 0, lost: 0, mixed: 0, hist: [] }),
  step, view,
  actions: [
    { id: 'swap', label: 'Move this rule out, or back in', run: (s, c, rnd) => move(s, c, c.pick, rnd) },
    { id: 'move', label: 'Move a rule', hidden: true, run: (s, c, rnd, a) => move(s, c, a, rnd) },
    { id: 'faulty', label: 'Ship a faulty gift-wrap rule', tone: 'bad', run: (s, c) => fail(s, c, 'G') },
    { id: 'fault', label: 'Ship a faulty rule', tone: 'bad', hidden: true, run: (s, c, _r, a) => fail(s, c, a) },
    { id: 'crash', label: 'Crash a bus machine', tone: 'bad', run: (s, c) => { if (c.copies < 2) { s.down = Math.max(s.down, s.t + 0.5); s.why = 'its machine' } else if (!isDown(s)) s.saved = true } },
    { id: 'currency', label: 'Ask for a currency change', run: (s, c, rnd) => ask(s, c, 'C', rnd) },
  ],
  say: (s, c) => {
    const d = drifting(s)[0], old = s.q[0]
    if (isDown(s)) return s.why === 'its machine' ? 'The bus’s only machine has died. Nothing gets through until it’s replaced.' : `A fault in the ${s.why} rule has stopped the whole bus, and every message with it.`
    if (d) return `The teams have different versions of the ${rule(d.r).name} rule. Some of the messages between them fail.`
    if (s.faults.length) return `The ${rule(s.faults[0].r).name} rule is faulty, but only messages that use it fail. Everything else goes through.`
    if (waiting(s) >= 5) return `${waiting(s)} changes wait for ${c.people === 1 ? 'the one person who can' : 'the few people who can'} touch the bus. The oldest was asked for ${num(s.t - (old ?? s.jobs[0]).at)} days ago.`
    return c.inside.length > 6 ? `${c.inside.length} rules sit in the bus, and changing any of them means testing the lot.` : c.inside.length ? 'Teams change their own rules. The bus carries messages and does what everyone shares.' : 'The bus only carries messages. Each team has its own copy of everything.'
  },
  readouts: (s, c) => [{ name: 'A change goes live in', value: s.waits.length ? `${num(wait(s), 1)} days` : 'no changes yet', tone: wait(s) > 4 ? 'bad' : wait(s) > 2 ? 'warn' : 'plain' }, { name: 'Waiting for the bus', value: num(waiting(s)), tone: waiting(s) >= 5 ? 'bad' : 'plain' }, { name: 'Messages failing now', value: `${Math.round(failing(s) * 100)}%`, tone: failing(s) ? 'bad' : 'ok' }, { name: 'Failed so far', value: num(s.lost) }, { name: 'One bus release takes', value: `${num(writeAndTest(c.inside.length), 1)} days` }],
  charts: [
    { title: 'Changes waiting for the bus', floor: 5, series: [{ name: 'Waiting', get: waiting }] },
    { title: 'Messages failing', unit: '%', floor: 100, series: [{ name: 'Failing', get: s => Math.round(failing(s) * 100) }] },
  ],
  missions: {
    explore: {
      title: 'Wait for the one person who knows the bus', say: 'Every rule in the company lives in the bus, and only Theo changes it. A number beside a rule means changes are waiting. **Let them pile up**, then give a team one of its own rules back.',
      tasks: [{ text: 'See 6 changes waiting for the bus', done: h => h.ever(s => waiting(s) >= 6) }, { text: 'Move out a rule that only one team needs', done: h => OWNED.some(r => !within(h.c, r.id)) }, { text: 'Let that team make a change by itself', done: h => h.s.made > 0 && OWNED.some(r => !within(h.c, r.id)) }],
      hints: ['Play for a month or so. Each bus release takes almost two days.', 'Click gift wrap. Only the shop needs it.', 'Its waiting changes move along with it. Play on for a day or two.'],
      learned: 'Each rule in the bus makes every other change slower, because they’re all tested and released together. The queue isn’t at the machine. It’s at the person.',
      solve: [['wait', 110], ['do', 'move', 'G'], ['wait', 20]],
    },
    simulate: {
      title: 'Move only what earns its move', say: 'Moving a rule costs its team a fortnight, so choose well. Get changes live in **2 days on average** by moving out three rules at most.',
      setup: { script: [['wait', 60]] },
      tasks: [{ text: 'Move out a rule', done: h => h.c.inside.length < 9 }, { text: 'Get changes live within 2 days on average, for 10 days', done: h => h.t > 20 && h.held(40, s => s.waits.length >= 8 && wait(s) <= 2) }, { text: 'Do that with 6 rules or more still in the bus', done: h => h.t > 20 && h.held(40, (s, c) => s.waits.length >= 8 && wait(s) <= 2 && c.inside.length >= 6) }],
      hints: ['Which rules have the numbers beside them again and again?', 'Marketing changes its mind more often than the tax office.', 'Move out gift wrap, free delivery and email wording, then give the queue time to clear.'],
      learned: 'What matters is how often a rule **changes**, not how important it is. Three rules out of nine caused two thirds of the queue.',
      solve: [['do', 'move', 'G'], ['do', 'move', 'F'], ['do', 'move', 'E'], ['wait', 230]],
    },
    break: {
      title: 'Stop the company with gift wrap', say: 'The bus is the one thing every message passes through. Theo has an answer: run **two copies** of it. Find out what that protects against, and what it doesn’t.',
      setup: { script: [['wait', 6]] },
      tasks: [{ text: 'Crash the only bus machine and stop every message', done: h => h.used('crash') > 0 && h.ever((s, c) => isDown(s) && c.copies === 1 && s.why === 'its machine') }, { text: 'Crash a machine without losing a message', done: h => h.ever(s => s.saved) }, { text: 'With two copies, stop every message anyway', done: h => h.ever((s, c) => c.copies === 2 && isDown(s) && s.why !== 'its machine') }],
      hints: ['Crash the machine first, with one copy, and let it recover.', 'Once it’s back, set the copies to 2 and crash a machine again.', 'Both copies run the same rules. Ship a faulty gift-wrap rule.'],
      learned: 'A second copy protects against a broken **machine**. It has the same **rules**, so it breaks in the same way at the same moment.',
      solve: [['do', 'crash'], ['wait', 8], ['set', { copies: 2 }], ['do', 'crash'], ['wait', 8], ['do', 'faulty'], ['wait', 4]],
    },
    fix: {
      title: 'Give the rules back, but not all of them', say: 'Now make the company survive a faulty gift-wrap rule. It’s tempting to empty the bus completely. Try a **currency change** when three teams each have a copy, then decide what stays.',
      setup: { cfg: { copies: 1 }, script: [['wait', 6]] },
      tasks: [{ text: 'Ship a faulty gift-wrap rule while 4 in 5 messages still go through', done: h => h.used('faulty') > 0 && h.ever(s => !isDown(s) && s.faults.some(f => f.r === 'G') && failing(s) <= 0.2) }, { text: 'See messages fail because copies of a rule differ', done: h => h.ever(s => drifting(s).length > 0) }, { text: 'Make a currency change without that happening, with gift wrap still outside the bus', done: h => h.used('currency') > 0 && h.frames.some((f, i) => i > 0 && f.t === h.frames[i - 1].t && f.s.q.length > h.frames[i - 1].s.q.length && f.s.q.at(-1)!.r === 'C' && h.s.t > f.t + 0.5 && ![...h.s.q, ...h.s.jobs].some(j => j.r === 'C')) && !within(h.c, 'G') && !drifting(h.s).length }],
      hints: ['A rule can only stop what shares a program with it. Move gift wrap to the shop.', 'Blue rules are needed by several teams. Move currency out as well, ask for a change, and watch the three copies.', 'Move currency back into the bus, ask for another change and play until it’s done.'],
      learned: 'Rules that belong to **one team** go home with it. What everyone must agree on stays in one place. A bus that only carries and translates is a small, dull program, which is what you want in the middle.',
      solve: [['do', 'move', 'G'], ['do', 'faulty'], ['wait', 6], ['do', 'move', 'C'], ['do', 'currency'], ['wait', 34], ['do', 'move', 'C'], ['wait', 60], ['do', 'currency'], ['wait', 50]],
    },
  },
  prove: {
    title: 'Decide what belongs in the bus', say: 'Place all nine rules and set up the bus. The tests run three months of ordinary changes, ship each team’s rule **with a fault in it**, crash a machine and change the currency rule.',
    start: { inside: ALL, people: 1, copies: 1 }, hints: ['Ask of each rule: how many teams need it?', 'Plain rules belong to one team. Blue rules are shared.', 'A second copy of the bus handles the machine. It does nothing for the rules.'],
    checks: c => {
      const seeds = [1, 2, 3], long = seeds.map(k => run(lab, c, 360, [], k)), avg = sum(long.map(f => { const w = [120, 160, 200, 240, 280, 320, 360].map(i => wait(f[i].s) + Math.max(0, waiting(f[i].s) - 3)); return sum(w) / w.length })) / 3
      const worst = Math.max(...OWNED.map(r => { const f = run(lab, c, 5, [[4, `fault:${r.id}`]], 1); return failing(f.at(-1)!.s) })), culprit = OWNED.find(r => within(c, r.id))
      const crash = run(lab, c, 5, [[4, 'crash']], 1).at(-1)!.s, cur = Math.max(...seeds.map(k => run(lab, c, 80, [[4, 'currency']], k).at(-1)!.s.mixed))
      return [
        { name: 'Ordinary changes', pass: avg <= 1.5, got: avg > 10 ? 'The queue for the bus kept growing' : `Live after ${num(avg, 1)} days on average`, want: '1.5 days or less' },
        { name: 'A faulty rule', pass: worst <= 0.6, got: worst === 1 ? `A fault in ${culprit?.name ?? 'one rule'} stopped every message` : `At worst ${Math.round(worst * 100)}% of messages failed`, want: 'never every message' },
        { name: 'A crashed machine', pass: !isDown(crash), got: isDown(crash) ? 'Every message stopped' : 'Nobody noticed', want: 'no message lost' },
        { name: 'A currency change', pass: cur < 1, got: cur >= 1 ? `${num(cur)} messages failed while copies differed` : 'Changed once, in one place', want: 'no message lost' },
      ]
    },
    answer: { inside: shared, people: 1, copies: 2 }, wrong: [{ inside: ALL, people: 4, copies: 2 }, { inside: '', people: 1, copies: 2 }, { inside: shared, copies: 1 }, { inside: shared + 'TPL', copies: 2 }, { inside: ownedOut, copies: 2 }],
    questions: [
      { kind: 'number', ask: 'Eight systems all need to exchange messages. Each system needs an adapter for every other system it talks to. How many adapters is that, and how many with a bus? Give the difference.', unit: 'adapters', answer: 48, within: 0, right: 'Right. 8 × 7 = 56 without a bus, and 8 with one. The difference is 48.', wrong: 'Without a bus, each of the 8 has 7 adapters. With one, each of the 8 has a single adapter.' },
      { kind: 'choice', ask: 'The bus team is always busy, so management adds three people. Changes are hardly any faster. Why?', options: [{ text: 'The new people are slow', why: 'Maybe at first. The limit would still be there when they’ve learned everything.' }, { text: 'All rules are released together, one release at a time', right: true, why: 'Yes. People can write side by side, but they wait in line to test and release the same program.' }, { text: 'The bus machine is too small', why: 'It handles the messages well. The line is made of changes, not messages.' }] },
      { kind: 'choice', ask: 'Which of these belongs in a shared middle?', options: [{ text: 'Working out which readers get a birthday discount', why: 'One team owns that. In the middle, it would hold up everybody else’s changes.' }, { text: 'Turning an old supplier’s file format into the shop’s standard message', right: true, why: 'Yes. It carries no opinion about the business, rarely changes, and everyone would have to repeat it.' }, { text: 'Deciding whether an order may be refunded', why: 'That’s a business rule with an owner. Put it with accounts.' }] },
      { kind: 'choice', ask: 'You’re told that a message broker is “the same as an ESB”. What’s the main difference?', options: [{ text: 'A broker is quicker', why: 'It often is, but that’s a result, not the difference.' }, { text: 'An ESB can’t store messages', why: 'Most can.' }, { text: 'A broker carries messages; an ESB also transforms them and decides what happens next', right: true, why: 'Yes. The trouble in this chapter comes from that extra part, not from having something in the middle.' }] },
    ],
    model: 'We keep the bus, and make it dull. It carries messages, routes them and translates two shared formats: addresses and currency. **Six business rules go home** to the teams that own them, and each team releases its own.\n\nWe run two copies, because the bus is still on every path. That covers a dead machine. It doesn’t cover a bad release of the bus itself, so we keep that program small and change it rarely, about once a month.\n\nWe turned down emptying it completely. Three teams would each hold a copy of the currency rule, and messages would fail whenever the copies differed. **If a new rule is proposed for the bus, someone must name two teams that need it.**',
    checklist: ['Says what may live in the bus, as a rule others can apply', 'Names an owner for each rule that leaves', 'Says what still fails if the bus itself is wrong', 'Explains why more people or more machines isn’t enough'],
    compare: { head: ['Shape', 'Good for', 'Watch out for'], rows: [['Direct links between systems', 'Two or three systems', 'The number of links grows with the square of the systems'], ['A bus with the rules inside', 'Joining old packages nobody can change', 'Every change and every fault meets in the middle'], ['A plain broker, rules with the teams', 'Teams that own their software', 'Shared formats need an agreement, and someone to look after it']] },
  },
}
export default lab
