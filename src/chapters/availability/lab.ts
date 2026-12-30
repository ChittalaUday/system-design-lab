import { num, rng, sum, type Cfg, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene, SNode, Tone } from '../../scene/types.ts'

// Six parts in a row; the shop is open when all six work. Each machine runs for 3,996 hours on average before it fails
// (random, no memory), and is mended in `repair` hours, give or take half. At 4 hours that makes it 99.9% available.
// Two machines can share a job in two ways. A spare takes over 5 minutes after the first one fails. Two at once need no
// switch, and cost half as much again as a spare: the third share pays for keeping them identical. A building loses
// power about once in 3 years, for 6 hours, and takes every machine inside with it.
const LIFE = 3996, SWITCH = 5 / 60, POWER = 3 * 8766, DARK = 6, YEAR = 8766, TICK = 336, STRIP = 40
const PARTS = [['dns', 'DNS', 10], ['link', 'Network link', 40], ['lb', 'Load balancer', 20], ['web', 'Shop server', 80], ['db', 'Database', 160], ['pay', 'Card payments', 60]] as const
const MODES = ['one', 'spare', 'both'] as const, COPIES = { one: 1, spare: 2, both: 2 }, PRICE = { one: 1, spare: 2, both: 3 }
type Mode = (typeof MODES)[number]
type C = { part: string; dns: string; link: string; lb: string; web: string; db: string; pay: string; rooms: boolean; repair: number }
/** harm: hours closed by the last power cut, or -1. up/next: is each machine working, and when does that change. duty: which machine a pair is using. sw: when a switch ends. */
interface S { now: number; up: boolean[][]; next: number[][]; room: boolean[]; roomNext: number[]; duty: number[]; sw: number[]; open: boolean; key: string; time: number; closed: number; times: number; blame: number[]; covered: number; dark: number; harm: number; at: number; when: number; strip: number[][] }
const mode = (c: C, i: number) => c[PARTS[i][0]] as Mode
const cost = (c: C) => sum(PARTS.map((p, i) => p[2] * PRICE[mode(c, i)])) + (c.rooms ? 100 : 0) + 600 / c.repair
const single = (c: C) => LIFE / (LIFE + c.repair)
/** The sum on paper: 1 − (1 − A)ⁿ for each group, multiplied together. It assumes that failures have nothing to do with each other. */
const paper = (c: C) => PARTS.reduce((a, _, i) => a * (1 - (1 - single(c)) ** COPIES[mode(c, i)]), 1)
const measured = (s: S) => (s.time ? 1 - s.closed / s.time : 1), years = (s: S) => s.time / YEAR
const perYear = (s: S) => (s.time ? s.closed / years(s) : 0), timesPerYear = (s: S) => (s.time ? s.times / years(s) : 0)
const works = (s: S, c: C, i: number, j: number) => s.up[i][j] && s.room[c.rooms ? j : 0]
const serving = (s: S, c: C, i: number) => { const m = mode(c, i); return m === 'one' ? works(s, c, i, 0) : m === 'both' ? works(s, c, i, 0) || works(s, c, i, 1) : !s.sw[i] && works(s, c, i, s.duty[i]) }
const life = (mean: number, rnd: () => number) => -mean * Math.log(1 - rnd()), mend = (mean: number, rnd: () => number) => mean * (0.5 + rnd())
const key = (c: C) => PARTS.map((_, i) => mode(c, i)).join() + c.rooms + c.repair
/** Figures belong to the design they were measured on. */
const same = (s: S, c: C) => s.key === key(c), since = (s: S, c: C) => (same(s, c) ? years(s) : 0)
const fresh = (s: S) => { s.time = s.closed = s.times = s.covered = s.dark = 0; s.harm = -1; s.blame = s.blame.map(() => 0) }

/** Works out what serves now, starting a switch where a spare is needed. */
function settle(s: S, c: C) {
  for (let i = 0; i < 6; i++) if (mode(c, i) === 'spare' && !s.sw[i] && !works(s, c, i, s.duty[i]) && works(s, c, i, 1 - s.duty[i])) s.sw[i] = s.now + SWITCH
  const open = PARTS.every((_, i) => serving(s, c, i))
  if (s.open && !open) s.times++
  s.open = open
}
/** Jumps from event to event until `to`. Used by the lab a fortnight at a time, and by the tests for centuries. */
function advance(s: S, c: C, rnd: () => number, to: number, mark: number[] = []) {
  settle(s, c)
  for (;;) {
    let at = to, what = -1
    for (let i = 0; i < 6; i++) { for (let j = 0; j < 2; j++) if (s.next[i][j] < at) { at = s.next[i][j]; what = i * 2 + j } if (s.sw[i] && s.sw[i] < at) { at = s.sw[i]; what = 20 + i } }
    for (let r = 0; r < 2; r++) if (s.roomNext[r] < at) { at = s.roomNext[r]; what = 30 + r }
    const gone = at - s.now; s.time += gone
    if (!s.open) { s.closed += gone; for (let i = 0; i < 6; i++) if (!serving(s, c, i)) { s.blame[i] += gone; mark[i] = Math.max(mark[i] ?? 0, 2) + gone } }
    s.now = at
    if (what < 0) return
    if (what < 20) {
      const i = what >> 1, j = what & 1, up = (s.up[i][j] = !s.up[i][j]); s.next[i][j] = at + (up ? life(LIFE, rnd) : mend(c.repair, rnd))
      if (!up && j < COPIES[mode(c, i)] && mode(c, i) !== 'one' && works(s, c, i, 1 - j)) { s.covered++; mark[i] = Math.max(mark[i] ?? 0, 1) }
    } else if (what < 30) { const i = what - 20; s.sw[i] = 0; s.duty[i] = 1 - s.duty[i] } else { const r = what - 30, up = (s.room[r] = !s.room[r]); s.roomNext[r] = at + (up ? life(POWER, rnd) : mend(DARK, rnd)); if (!r) { if (up) s.harm = s.closed - s.at; else { s.dark++; s.at = s.closed; s.when = s.now } } }
    settle(s, c)
  }
}
const init = (c: C, rnd: () => number): S => ({ now: 0, up: PARTS.map(() => [true, true]), next: PARTS.map(() => [life(LIFE, rnd), life(LIFE, rnd)]), room: [true, true], roomNext: [life(POWER, rnd), life(POWER, rnd)], duty: PARTS.map(() => 0), sw: PARTS.map(() => 0), open: true, key: key(c), time: 0, closed: 0, times: 0, blame: PARTS.map(() => 0), covered: 0, dark: 0, harm: -1, at: 0, when: 0, strip: [] })

const span = (h: number) => (h >= 1 ? `${num(h, 1)} h` : `${num(h * 60)} min`)
const pc = (a: number) => (a >= 1 ? '100%' : `${(Math.floor(a * 1e6) / 1e4).toFixed(a > 0.9995 ? 4 : a > 0.99 ? 3 : 2)}%`)
const label = { one: 'on its own', spare: 'with a spare', both: 'two at once' }

function view(s: S, c: C): Scene {
  const X = (i: number) => 62 + i * 119, n2 = PARTS.map((_, i) => mode(c, i)), down = (i: number, j: number) => !works(s, c, i, j)
  const kind = ['doc', 'cloud', 'lb', 'server', 'db', 'key'] as const
  const nodes: SNode[] = PARTS.flatMap(([id, name], i) => {
    const pick: Tone = c.part === id ? 'info' : 'plain', top: SNode = { id, kind: kind[i], x: X(i), y: 70, name, sub: down(i, 0) ? 'broken' : n2[i] === 'one' ? 'on its own' : n2[i] === 'both' ? 'serving' : s.duty[i] ? 'now the spare' : 'serving', tone: pick, off: down(i, 0), act: `cycle:${i}` }
    return n2[i] === 'one' ? [top] : [top, { id: id + 2, kind: kind[i], x: X(i), y: 200, name, sub: down(i, 1) ? 'broken' : n2[i] === 'both' ? 'serving too' : s.duty[i] ? 'serving' : 'spare', tone: pick === 'info' ? 'info' : n2[i] === 'both' ? 'plain' : 'dim', off: down(i, 1), act: `cycle:${i}` }]
  })
  const cells: SCell[] = PARTS.flatMap((_, i) => Array.from({ length: STRIP }, (_, k) => { const v = s.strip[k]?.[i]; return v === undefined ? { tone: 'dim' as const } : v > 2.2 ? { tone: 'bad' as const, solid: true } : v >= 2 ? { tone: 'warn' as const, solid: true } : v ? { tone: 'info' as const, solid: true } : { tone: 'plain' as const } }))
  const p = (1 - paper(c)) * YEAR, m = same(s, c) ? perYear(s) : 0
  return {
    h: 500,
    zones: c.rooms ? [{ id: 'z1', x: 4, y: 4, w: 712, h: 124, name: 'Building one', tone: s.room[0] ? undefined : 'bad' }, { id: 'z2', x: 4, y: 134, w: 712, h: 124, tone: s.room[1] ? undefined : 'bad' }] : [{ id: 'z1', x: 4, y: 4, w: 712, h: 254, name: s.room[0] ? 'One building' : 'One building, no power', tone: s.room[0] ? undefined : 'bad' }],
    nodes,
    links: [...PARTS.slice(1).map(([id], i) => ({ from: PARTS[i][0], to: id, flow: s.open ? 0.6 : 0 })), ...PARTS.filter((_, i) => n2[i] !== 'one').map(([id]) => ({ from: id, to: id + 2, dash: c[id] === 'spare' }))],
    grids: [{ id: 'strip', x: 112, y: 292, cols: STRIP, wide: 15, size: 16, title: 'What each part did. One square is two weeks.', cells }],
    texts: [...(c.rooms ? [{ id: 'b2', x: 122, y: 153, t: 'Building two', align: 'middle' as const, tone: s.room[1] ? undefined : 'bad' as const }] : []), ...PARTS.map(([id, name], i) => ({ id: 't' + id, x: 12, y: 304 + i * 16, t: name })), { id: 'key', x: 112, y: 406, t: 'Red: closed the shop. Amber: closed it for a few minutes. Blue: failed, and nobody noticed.' }],
    bars: [{ id: 'b', x: 12, y: 438, w: 696, title: 'Time closed in a year', items: [{ name: 'On paper', v: p, text: `${span(p)} = ${pc(paper(c))}`, tone: 'info' }, { name: 'Measured', v: m, text: since(s, c) ? `${span(m)} = ${pc(measured(s))}` : 'press play', tone: m > p * 1.5 && m - p > 0.2 ? 'bad' : 'plain' }] }],
  }
}
const all = (m: Mode) => Object.fromEntries(PARTS.map(p => [p[0], m])) as Pick<C, 'dns' | 'link' | 'lb' | 'web' | 'db' | 'pay'>
const lab: Lab<S, C> = {
  dt: 2, unit: 'weeks', ms: 110,
  cfg: { part: 'dns', ...all('one'), rooms: false, repair: 4 },
  controls: [
    { id: 'part', label: 'Part to change', kind: 'choice', options: PARTS.map(p => ({ value: p[0], label: p[1] })) },
    ...PARTS.map(p => ({ id: p[0], label: `${p[1]}, £${p[2]} a month each`, kind: 'choice' as const, options: MODES.map(m => ({ value: m, label: { one: 'One', spare: 'Spare', both: 'Two at once' }[m] })), note: 'A spare takes over in 5 minutes. Two at once cost three times one, with no gap.', when: (c: C) => c.part === p[0] })),
    { id: 'rooms', label: 'Put second copies in another building', kind: 'toggle', note: '£100 a month for the line between them' },
    { id: 'repair', label: 'Mend a broken machine in', kind: 'number', min: 1, max: 12, unit: 'hours', note: 'Faster means paying people to be on call: £600 a month ÷ hours' },
  ],
  init,
  step: (s, c, rnd) => {
    if (s.key !== key(c)) { s.key = key(c); fresh(s); s.sw = s.sw.map(() => 0); s.duty = s.duty.map((d, i) => (mode(c, i) === 'spare' ? d : 0)) }
    const mark: number[] = Array(6).fill(0); advance(s, c, rnd, s.now + TICK, mark); s.strip = [...s.strip.slice(-(STRIP - 1)), mark.map(v => +v.toFixed(2))]
  },
  actions: [
    { id: 'power', label: 'Cut the power to building one', tone: 'bad', when: s => s.room[0], run: s => { s.room[0] = false; s.roomNext[0] = s.now + DARK; s.dark++; s.at = s.closed; s.when = s.now } },
    { id: 'fail', label: 'Break the chosen part', tone: 'bad', when: (s, c) => { const i = PARTS.findIndex(p => p[0] === c.part); return s.up[i][s.duty[i]] }, run: (s, c) => { const i = PARTS.findIndex(p => p[0] === c.part), j = s.duty[i]; s.up[i][j] = false; s.next[i][j] = s.now + c.repair; if (mode(c, i) !== 'one' && s.up[i][1 - j]) s.covered++ } },
    { id: 'cycle', label: 'Change this part', hidden: true, run: (_s, c, _r, a) => { const id = PARTS[+a][0]; if (c.part === id) c[id] = MODES[(MODES.indexOf(c[id] as Mode) + 1) % 3]; else c.part = id } },
  ],
  view,
  say: (s, c) => {
    if (!s.room[0]) return c.rooms ? 'Building one has no power. Second copies in the other building carry on.' : 'The building has no power. Every copy inside it is off, first and second alike.'
    if (!since(s, c)) return `Six parts in a row${PARTS.some((_, i) => mode(c, i) !== 'one') ? '' : `, each up ${pc(single(c))} of the time`}. On paper the shop is open ${pc(paper(c))} of the time.`
    const w = s.blame.indexOf(Math.max(...s.blame)), y = num(years(s), 1)
    if (s.harm > 2 && s.now - s.when < 1500) return 'The power cut closed the shop for hours. No copy was anywhere else.'
    return s.closed ? `In ${y} years the shop closed ${num(s.times)} time${s.times === 1 ? '' : 's'}, for ${span(s.closed)} in all. ${PARTS[w][1]}, ${label[mode(c, w)]}, cost the most.` : `In ${y} years with this design the shop hasn’t closed.`
  },
  readouts: (s, c) => [
    { name: 'Open, on paper', value: pc(paper(c)) }, { name: 'Open, measured', value: since(s, c) ? pc(measured(s)) : 'not yet', tone: since(s, c) && measured(s) < paper(c) - 0.0004 ? 'bad' : 'plain' }, { name: 'Times closed', value: since(s, c) ? `${num(timesPerYear(s), 1)} a year` : 'not yet' }, { name: 'Failures nobody noticed', value: num(s.covered) }, { name: 'Cost', value: `£${num(cost(c))} a month` },
  ],
  charts: [{ title: 'Hours closed a year, so far', floor: 1, series: [{ name: 'Measured', get: perYear }, { name: 'On paper', get: (_s, c) => (1 - paper(c)) * YEAR }] }],
  missions: {
    explore: {
      title: 'Watch six good parts let you down', say: 'Every part is up 99.9% of the time, and the shop needs all six. **Run a year and count the red squares.** Then give one part a second machine and see what changes.',
      tasks: [{ text: 'Run the shop for two years', done: h => h.ever((s, c) => since(s, c) >= 2) }, { text: 'Give any part a second machine', done: h => PARTS.some((_, i) => mode(h.c, i) !== 'one') }, { text: 'See a machine fail while the shop stays open', done: h => h.ever((s, c) => same(s, c) && s.covered > 0 && PARTS.some((_, i) => mode(c, i) === 'both')) }],
      hints: ['Press play. A year is 52 weeks.', 'Click a part once to choose it, and again to change it.', 'A spare still closes the shop for 5 minutes. Set the part to Two at once and run on, or use Break the chosen part.'],
      learned: 'Parts in a row multiply: six at 99.9% make 99.4%, or two days closed a year. Parts side by side help each other, because both must be broken at once.',
      solve: [['wait', 60], ['do', 'cycle', '4'], ['set', { db: 'both' }], ['wait', 20], ['do', 'fail'], ['wait', 60]],
    },
    simulate: {
      title: 'Keep the promise for the least money', say: 'Mara promised the publisher **99.9%**, which allows 8.8 hours closed a year. Theo’s idea is to mend everything within the hour. Test that first, then find a design for **£850 a month or less**.',
      tasks: [{ text: 'Mend in 1 hour, run 2 years and see how far off it is', done: h => h.ever((s, c) => c.repair === 1 && since(s, c) >= 2) }, { text: 'Measure 99.9% over 4 years with one design', done: h => h.ever((s, c) => since(s, c) >= 4 && measured(s) >= 0.999) }, { text: 'Do that for £850 a month or less', done: h => h.ever((s, c) => since(s, c) >= 4 && measured(s) >= 0.999 && cost(c) <= 850) }],
      hints: ['One part on its own at 99.9% uses up all 8.8 hours by itself.', 'When a part has a spare, how much does it matter how quickly the broken one is mended?', 'Give all six a spare and mend in 6 hours or more. Changing the design starts the measuring again.'],
      learned: 'Once every part has a spare, slow mending is cheap: the shop closes only if the second machine breaks before the first is back. Spares bought more than haste did.',
      solve: [['set', { repair: 1 }], ['wait', 60], ['set', { repair: 8 }], ...PARTS.map(p => ['set', { [p[0]]: 'spare' }] as ['set', Cfg]), ['wait', 115]],
    },
    break: {
      title: 'Lose both copies at once', say: 'Everything has a spare now, and Theo’s sum gives **99.9994%**: about three minutes a year. He has already told Mara. Run it for a few years, then find out what the sum left out.',
      setup: { cfg: { ...all('spare') } },
      tasks: [{ text: 'Measure ten times more closed time than the sum allows, over 3 years', done: h => h.ever((s, c) => since(s, c) >= 3 && 1 - measured(s) > 10 * (1 - paper(c)) && PARTS.every((_, i) => mode(c, i) !== 'one')) }, { text: 'Close the shop for hours with one power cut', done: h => h.used('power') > 0 && h.ever((s, c) => same(s, c) && s.harm > 2 && PARTS.every((_, i) => mode(c, i) !== 'one')) }, { text: 'Pay for two at once everywhere, and close it with a power cut again', done: h => h.used('power') > 0 && h.ever((s, c) => same(s, c) && s.harm > 2 && PARTS.every((_, i) => mode(c, i) === 'both')) }],
      hints: ['Let it run for 3 years, about 160 weeks. Look at the two bars.', 'Cut the power, then step forward once.', 'Click each part twice to reach Two at once. Leave the second building switched off.'],
      learned: 'The sum assumes that failures are strangers to each other. Copies in one building share its power, its network and its mistakes. The spares also need 5 minutes to take over, every time.',
      solve: [['wait', 85], ['do', 'power'], ['wait', 5], ...PARTS.map(p => ['set', { [p[0]]: 'both' }] as ['set', Cfg]), ['wait', 5], ['do', 'power'], ['wait', 5]],
    },
    fix: {
      title: 'Four nines, honestly', say: 'The publisher now wants **99.99%**: 53 minutes a year. Start with the building. When that isn’t enough, see what is left on the strip and pay for that alone. **£1,200 a month at most.**',
      setup: { cfg: { ...all('spare') }, script: [['wait', 30]] },
      tasks: [{ text: 'Cut the power and close for less than 15 minutes', done: h => h.used('power') > 0 && h.ever((s, c) => same(s, c) && s.harm >= 0 && s.harm < 0.25) }, { text: 'Measure 99.99% over 5 years with one design', done: h => h.ever((s, c) => since(s, c) >= 5 && measured(s) >= 0.9999) }, { text: 'Do that for £1,200 a month or less', done: h => h.ever((s, c) => since(s, c) >= 5 && measured(s) >= 0.9999 && cost(c) <= 1200) }],
      hints: ['A power cut can’t reach a machine in another building.', 'Each part with a spare fails about twice a year and closes the shop for 5 minutes. Six of them make 66 minutes.', 'Two at once costs least on the cheap parts: DNS, the network link and the load balancer.'],
      learned: 'With the big failures covered, the small ones decide. Removing the 5-minute switch from three cheap parts was enough, and the database could keep its spare.',
      solve: [['set', { rooms: true }], ['wait', 40], ['do', 'power'], ['wait', 5], ['set', { dns: 'both' }], ['set', { link: 'both' }], ['set', { lb: 'both' }], ['wait', 135]],
    },
  },
  prove: {
    title: 'Sign the publisher’s contract', say: 'The contract says **99.99%**, no more than **8 closings a year**, and no long outage if a building goes dark. The tests run your design for 4,000 years. Budget: **£1,150 a month**.',
    start: { ...all('spare') }, hints: ['Find out which failure costs the most minutes. Six spares cost 66 minutes a year in switches alone.', 'Every closing counts, even one of 5 minutes. Two at once has none.', 'Three cheap parts at two at once, a second building, and mending in 4 hours comes to £1,060.'],
    checks: c => {
      const Y = 2000, runs = [1, 2].map(k => { const r = rng(k * 77), s = init(c, r); advance(s, c, r, Y * YEAR); return s }), min = (sum(runs.map(s => s.closed)) / 2 / Y) * 60, times = sum(runs.map(s => s.times)) / 2 / Y
      const dark = [3, 4, 5].map(k => { const r = rng(k), s = init(c, r); s.room[0] = false; s.roomNext[0] = DARK; settle(s, c); advance(s, c, r, DARK); return s.closed }).sort((a, b) => a - b)[1]
      return [
        { name: 'Time closed', pass: min <= 52.6, got: `${span(min / 60)} a year, which is ${pc(1 - min / 60 / YEAR)}`, want: '53 minutes a year, 99.99%' },
        { name: 'Closings', pass: times <= 8, got: `The shop closed ${num(times, 1)} times a year`, want: '8 a year at most' },
        { name: 'Building one loses power', pass: dark <= 0.25, got: dark < 0.01 ? 'The shop stayed open' : `Closed for ${span(dark)}`, want: '15 minutes at most' },
        { name: 'Budget', pass: cost(c) <= 1150, got: `£${num(cost(c))} a month`, want: '£1,150 at most' },
      ]
    },
    answer: { ...all('spare'), dns: 'both', link: 'both', lb: 'both', rooms: true, repair: 4 }, wrong: [{ ...all('spare'), rooms: true }, { ...all('both'), rooms: false }, { ...all('both'), rooms: true }, { ...all('spare'), rooms: true, repair: 1 }, { ...all('one'), rooms: true, repair: 1 }],
    questions: [
      { kind: 'number', ask: 'A page needs a server (99.9%), a database (99.9%) and a search service (99.5%), all at once. How available is the page, in percent?', unit: '%', answer: 99.3, within: 0.02, right: 'Right. 0.999 × 0.999 × 0.995 = 0.9930. It’s worse than the worst part.', wrong: 'Parts that are all needed multiply: 0.999 × 0.999 × 0.995.' },
      { kind: 'number', ask: 'One server is up 99% of the time. Two of them stand side by side, fail independently, and either can do the work. How available is the pair, in percent?', unit: '%', answer: 99.99, within: 0.001, right: 'Right. Both are down 0.01 × 0.01 = 0.0001 of the time, so the pair is up 99.99%.', wrong: 'Work out how often both are down at once: 0.01 × 0.01. Take that from 1.' },
      { kind: 'choice', ask: 'Service A fails once a year for 8 hours. Service B fails 480 times a year for a minute. Both are 99.9% available. Which should run a two-hour live reading?', options: [{ text: 'Either, because the availability is the same', why: 'Availability adds up the closed time. It doesn’t say how it is cut up.' }, { text: 'Service B, because it recovers in a minute', why: 'It fails more than once a day on average, so an interruption during any one reading is quite likely.' }, { text: 'Service A, because it seldom fails', right: true, why: 'Yes. That’s reliability: how long it runs without a fault. A will almost certainly get through two hours.' }] },
      { kind: 'choice', ask: 'Two copies of a server run in different buildings. A new version with a bug is installed on both at noon, and both stop. What does the sum for parallel parts say about this?', options: [{ text: 'Nothing, because it assumes the copies fail for separate reasons', right: true, why: 'Yes. A shared cause breaks the assumption. Install on one first, and wait.' }, { text: 'That it’s a one in a million event', why: 'It would be if the failures were unrelated. They had the same cause.' }, { text: 'That a third copy would have helped', why: 'It would have been given the same version.' }] },
    ],
    model: 'We promise 99.99%. Every part has a second machine in another building, so one power cut can’t reach both.\n\nDNS, the network link and the load balancer run two at once, with no gap when one fails. The shop server, the database and the payment provider have a spare that takes over in 5 minutes. That’s about seven short closings and 40 minutes a year.\n\n**What it costs:** £1,060 a month, against £520 for one of each. We didn’t pay for two databases at once, because its spare costs us only 11 minutes a year.\n\nThe sum assumes unrelated failures. A bad release reaches both copies, so we install on one side first.',
    checklist: ['Multiplies the parts that are all needed', 'Says what the copies still share', 'Counts the time a spare needs to take over', 'Gives the price of the last nine'],
    compare: { head: ['Approach', 'When a machine fails', 'Good for', 'Watch out for'], rows: [['One machine, mended fast', 'Closed until it’s mended', 'Parts that can wait', 'Every failure is an outage'], ['High availability: a spare', 'Closed for seconds or minutes', 'Most parts of most systems', 'A spare nobody has tested'], ['Fault tolerance: two at once', 'Nobody notices', 'Cheap parts, or lives and money', 'Price, and faults both copies share']] },
  },
}
export default lab
