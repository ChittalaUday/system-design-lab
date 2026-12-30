import { clamp, num, run, type Lab, type Rnd } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// One server answers 100 requests a second, in 80 ms when idle, and slower as it fills: 80 / (1 - busy).
// The shop adds servers to stay 60% busy; a new one takes 3 minutes to start. Each opens 20 database connections, of 240 allowed.
// Requests queue for up to 10 seconds, then readers give up. Everyday load is 200/s, a big sale 600/s. A server has 3 GB of memory:
// 0.7 GB for the program, 0.3 GB of caches that fill in the first hours, and the rest free. Out of memory means 20 minutes to come back.
// A test is always 60 steps; a longer test has longer steps, cut into slices of half a minute or more.
const EVERY = 200, SALE = 600, GOAL = 900, ONE = 100, CONN = 240, STEPS = 60, FREE = 2000, SLOW = 500
type C = { shape: string; release: string; hunt: boolean; min: number; restart: string; trend: boolean } & Record<string, string | number | boolean>
interface T { shape: string; P: number; H: number; trend: boolean }
interface S { test: T | null; i: number; min: number; n: number; pend: [number, number][]; down: number; q: number; leaked: number; age: number; mem: number; half: number; since: number; load: number; lat: number; worst: number; lost: number; crashes: number; brk: number; why: string; done: boolean; trace: [number, number][]; past: { shape: string; release: string; H: number; P: number; pass: boolean; brk: number; worst: number; restart: string }[] }
/** What each release got wrong. Learners see only the letters. */
const FAULT: Record<string, { base?: number; boot?: number; per?: number; leak?: number; endless?: boolean }> = { now: {}, a: { boot: 12 }, b: { leak: 52 }, c: { per: 30 }, d: { base: 600 }, e: { endless: true } }
const SHAPES = [['load', 'Load'], ['stress', 'Stress'], ['spike', 'Spike'], ['soak', 'Soak'], ['breakpoint', 'Breakpoint']] as const
const RULE: Record<string, string> = { load: 'Climb to the expected load and hold it. Once that settles, nobody may be turned away or wait half a second.', stress: 'Push past the limit, then stop. The shop must be well again 5 minutes later.', spike: 'Jump in an instant. The shop has 5 minutes to catch up.', soak: 'Hold a load for a long time. Nothing may fail, however late.', breakpoint: 'Climb until it breaks. It must reach 900 a second first.' }
const LENGTHS = [['0', 'Leave it out'], ['0.25', '15 minutes'], ['1', '1 hour'], ['3', '3 hours'], ['10', '10 hours'], ['24', '24 hours'], ['240', '10 days']]
const label = (H: number) => LENGTHS.find(l => +l[0] === H)![1]
const planned = (t: T, x: number) => t.shape === 'soak' ? t.P : t.shape === 'breakpoint' ? EVERY + (t.P - EVERY) * x
  : t.shape === 'spike' ? (x >= 0.2 && x < 0.75 ? t.P : EVERY) : t.shape === 'load' ? EVERY + (t.P - EVERY) * clamp(x < 0.5 ? x / 0.2 : (1 - x) / 0.1, 0, 1)
  : EVERY + (t.P - EVERY) * clamp(x < 0.5 ? x / 0.15 : (0.6 - x) / 0.05, 0, 1)
const conns = (c: C) => FAULT[c.release].per ?? 20
const useful = (s: S, c: C) => Math.min(s.n, Math.floor(CONN / conns(c)))
const fresh = (min: number): S => ({ test: null, i: 0, min: 0, n: Math.max(min, 4), pend: [], down: 0, q: 0, leaked: 0, age: 0, mem: 700, half: 0, since: 0, load: EVERY, lat: 160, worst: 0, lost: 0, crashes: 0, brk: 0, why: '', done: false, trace: [], past: [] })

function step(s: S, c: C, rnd: Rnd) {
  const t = s.test
  if (!t || s.done) return
  const f = FAULT[c.release], boot = f.boot ?? 3, dur = t.H, cuts = clamp(Math.ceil(dur / 0.5), 1, 40), d = dur / cuts // minutes
  s.i++; s.worst = 0
  for (let k = 0; k < cuts; k++) {
    s.min += d; s.age += d / 60
    const x = (s.i - 1 + (k + 1) / cuts) / STEPS, L = planned(t, x) * (0.98 + rnd() * 0.04)
    // servers: ask for enough to be 60% busy, wait for them to start, let extra ones go slowly
    s.n += s.pend.filter(p => p[0] <= s.min).reduce((a, p) => a + p[1], 0); s.pend = s.pend.filter(p => p[0] > s.min)
    const want = clamp(Math.ceil((L + s.q / 60) / 60), c.min, 20), coming = s.pend.reduce((a, p) => a + p[1], 0)
    if (want > s.n + coming) s.pend.push([s.min + boot, want - s.n - coming]); else if (want < s.n && !s.q) s.n = Math.max(want, s.n - Math.max(1, Math.round(d / 5)))
    // memory of the servers that have been up all along
    if (f.leak) s.leaked += (L / Math.max(1, s.n)) * d * 60 * f.leak / 1e6
    const daily = c.restart !== 'none' && Math.floor(s.min / 1440) > Math.floor((s.min - d) / 1440)
    if (daily) { s.leaked = 0; s.age = 0; s.since = s.min; if (c.restart === 'together') s.down = boot }
    if (s.leaked + 300 * (1 - Math.exp(-s.age)) > FREE + 300) { s.crashes++; s.down = 20; s.leaked = 0; s.age = 0; s.since = s.min }
    // requests: a queue of work, served at the rate of the servers that have a connection
    const cap = Math.max(1, (useful(s, c) - (daily && c.restart === 'rolling' ? 1 : 0)) * ONE), dead = Math.min(s.down, d)
    s.down -= dead
    let lost = dead * 60 * L
    const live = (d - dead) * 60, wait0 = s.q / cap
    s.q = Math.max(0, s.q + (L - cap) * live)
    if (!f.endless && s.q > cap * 10) { lost += s.q - cap * 10; s.q = cap * 10 }
    if (f.endless && wait0 > 10) lost += Math.min(cap, L + s.q) * live // answers for readers who have gone
    s.q = Math.min(s.q, 5e6)
    const bad = dead > 0 ? 1 : clamp(lost / (L * live), 0, 1), wait = s.q / cap
    s.lat = Math.min(10000, Math.min(5000, (f.base ?? 80) / (1 - Math.min(0.985, L / cap))) + wait * 1000)
    s.load = L; s.lost += lost; s.worst = Math.max(s.worst, bad)
    // the rules of this test
    const now = `${ago(s.min)}`
    if (!s.why) {
      if (t.shape === 'load' && x > 0.42 && x < 0.9 || t.shape === 'soak' && x > 0.05) { if (bad > 0.01) s.why = `${num(bad * 100)}% turned away ${now}`; else if (s.lat > SLOW) s.why = `Answers took ${num(s.lat)} ms ${now}` }
      if (t.shape === 'spike' && x < 0.75 && s.min > 0.2 * dur * 60 + 5 && x > 0.2 && (bad > 0.01 || s.lat > 1000)) s.why = 'Still failing 5 minutes after the jump'
      if (t.shape === 'stress' && s.min > 0.6 * dur * 60 + 5 && (bad > 0.01 || s.lat > 1000)) s.why = 'Still failing 5 minutes after the load had gone'
      if (t.shape === 'breakpoint' && (bad > 0.01 || s.lat > 1000)) { s.brk = Math.round(L / 10) * 10; s.done = true; if (L < GOAL) s.why = `Broke at ${num(s.brk)}/s, short of ${GOAL}` }
    }
    if (s.done) break
  }
  s.mem = 700 + 300 * (1 - Math.exp(-s.age)) + s.leaked + (rnd() - 0.5) * 16
  if (s.i === STEPS / 2) s.half = s.mem
  s.trace = [...s.trace.slice(-STEPS), [s.load, s.down > 0 ? 0 : useful(s, c) * ONE]]
  if (s.i >= STEPS) s.done = true
  if (s.done) {
    // The careful soak: does memory climb so fast that it fills before the next restart, or within two weeks?
    const hours = Math.min(s.min / 2, s.min - s.since) / 60, slope = (s.mem - (s.since > s.min / 2 ? 700 : s.half)) / Math.max(0.1, hours)
    if (t.shape === 'soak' && t.trend && !s.why && slope * (c.restart === 'none' ? 336 : 24) > FREE) s.why = `Memory climbs ${num(slope, 1)} MB an hour: full in about ${num(Math.max(1, (3000 - s.mem) / slope / 24))} ${(3000 - s.mem) / slope / 24 < 1.5 ? 'day' : 'days'}`
    s.past = [...s.past.slice(-7), { shape: t.shape, release: c.release, H: t.H, P: t.P, pass: !s.why, brk: s.brk, worst: Math.max(0, ...[s.lost / Math.max(1, s.min * 60 * EVERY)]), restart: c.restart }]
  }
}
const ago = (m: number) => (m < 120 ? `after ${num(m)} minutes` : m < 2880 ? `after ${num(m / 60)} hours` : `on day ${Math.floor(m / 1440) + 1}`)
const clock = (m: number) => (m < 120 ? `${num(m)} min` : m < 2880 ? `${num(m / 60, 1)} h` : `day ${Math.ceil(m / 1440)}`)
const pick = (c: C): T => ({ shape: c.shape, P: +c[c.shape + 'P'], H: +c[c.shape + 'H'], trend: c.trend })
const start = (s: S, c: C) => { const past = s.past; Object.assign(s, fresh(c.min), { past, test: pick(c) }) }
const passed = (s: S) => s.done && !s.why
const SECRET = 'Release '

function view(s: S, c: C): Scene {
  const t = s.test ?? pick(c), live = !!s.test, u = useful(s, c), coming = s.pend.reduce((a, p) => a + p[1], 0), dead = s.down > 0
  const top = Math.max(1200, t.P * 1.1), plan = Array.from({ length: 121 }, (_, i) => [i / 2, planned(t, i / 120)] as [number, number])
  const cells: SCell[] = Array.from({ length: 20 }, (_, i) => i < s.n ? (dead ? { tone: 'bad', t: 'x' } : i < u ? { tone: 'ok', solid: true } : { tone: 'bad', t: '!' }) : i < s.n + coming ? { tone: 'warn', t: '…' } : { tone: 'dim' })
  const verdict: [string, Tone] = !live ? ['Ready to start', 'dim'] : s.why ? ['Failed', 'bad'] : s.done ? ['Passed', 'ok'] : ['Running', 'info']
  return {
    plots: [{ id: 'p', x: 60, y: 44, w: 630, h: 130, title: `${SHAPES.find(x => x[0] === t.shape)![1]} test, ${t.H ? label(t.H) : 'left out'}: requests a second`, xlabel: live ? `now: ${clock(s.min)} of ${label(t.H)}` : 'time', xmax: STEPS, ymax: top, at: live ? s.i : undefined, series: [{ name: 'planned load', pts: plan, dash: true, tone: 'plain' }, ...(s.trace.length > 1 ? [{ name: 'the shop can serve', pts: s.trace.map((v, i) => [i + 1, v[1]] as [number, number]), tone: 'ok' as Tone }] : [])] }],
    nodes: [{ id: 'l', kind: 'laptop', x: 76, y: 272, name: 'Load tester', sub: `${num(s.load)}/s` }, { id: 'w', kind: 'server', x: 270, y: 272, name: 'Shop', sub: dead ? 'every server is down' : `${s.n} up${coming ? `, ${coming} starting` : ''}`, off: dead, fill: dead ? 0 : clamp(s.load / Math.max(1, u * ONE), 0, 1), stack: Math.min(9, Math.ceil(s.q / Math.max(1, u * ONE))), tone: s.worst > 0.01 ? 'bad' : 'plain' }, { id: 'd', kind: 'db', x: 460, y: 272, name: 'Database', sub: `${Math.min(CONN, s.n * conns(c))} of ${CONN} connections`, fill: clamp((s.n * conns(c)) / CONN, 0, 1), tone: s.n > u ? 'bad' : 'plain' }],
    links: [{ from: 'l', to: 'w', flow: live && !s.done ? clamp(s.load / 300, 0.3, 3) : 0, tone: s.worst > 0.01 ? 'bad' : undefined, label: s.worst > 0.01 ? `${num(Math.max(1, s.worst * 100))}% lost` : '' }, { from: 'w', to: 'd', flow: live && !s.done && !dead ? clamp(s.load / 300, 0.3, 3) : 0 }],
    grids: [{ id: 'g', x: 40, y: 372, cols: 10, size: 26, title: 'Servers', cells }],
    bars: [{ id: 'b', x: 345, y: 372, w: 345, title: 'One server', max: 1.1, limit: 1, items: [{ name: 'Memory', v: s.mem / 3000, text: `${num(s.mem / 1000, 2)} of 3 GB`, tone: s.mem > 2600 ? 'bad' : 'info' }, { name: 'Answer', v: Math.min(1.1, s.lat / SLOW), text: s.lat >= 10000 ? 'over 10 s' : `${num(s.lat)} of ${SLOW} ms`, tone: s.lat > SLOW ? 'bad' : 'info' }] }],
    texts: [{ id: 'v', x: 560, y: 262, t: verdict[0], tone: verdict[1], size: 'lg' }, { id: 'y', x: 560, y: 284, t: wrap(s.brk && !s.why ? `Broke at ${num(s.brk)} a second` : s.why || (live ? 'against its rule' : 'Press Start the test'), 25) }, { id: 'k', x: 40, y: 442, t: 'Filled: working. Dots: starting. !: no database connection.' }],
  }
}
const wrap = (t: string, n: number) => { const out = ['']; for (const w of t.split(' ')) if ((out.at(-1) + ' ' + w).length > n) out.push(w); else out[out.length - 1] = (out.at(-1) + ' ' + w).trim(); return out.join('\n') }
const base: C = { shape: 'load', release: 'now', hunt: false, min: 4, restart: 'none', trend: false, loadP: 600, loadH: '1', stressP: 1500, stressH: '1', spikeP: 600, spikeH: '1', soakP: 200, soakH: '10', breakpointP: 2000, breakpointH: '0.25' }
const shop = (c: C) => !c.hunt
const lab: Lab<S, C> = {
  dt: 1, ms: 110, unit: 'steps', cfg: base,
  controls: [
    { id: 'release', label: 'Version to test', kind: 'choice', options: [{ value: 'now', label: 'Today’s shop, known to be good' }, ...['a', 'b', 'c', 'd', 'e'].map(v => ({ value: v, label: SECRET + v.toUpperCase() }))], when: c => c.hunt },
    { id: 'shape', label: 'Test', kind: 'choice', options: SHAPES.map(([value, l]) => ({ value, label: l })) },
    ...SHAPES.flatMap(([id, l]) => [
      { id: id + 'P', label: id === 'breakpoint' ? 'Climb to' : `Load in the ${l.toLowerCase()} test`, kind: 'number' as const, min: 200, max: 2000, step: 50, unit: '/s', note: RULE[id], when: (c: C) => c.shape === id },
      { id: id + 'H', label: 'How long', kind: 'choice' as const, options: LENGTHS.map(([value, x]) => ({ value, label: x })), when: (c: C) => c.shape === id },
    ]),
    { id: 'trend', label: 'Fail a soak if memory keeps climbing', kind: 'toggle', note: 'Compares the end with the middle of the test' },
    { id: 'min', label: 'Servers always ready', kind: 'number', min: 1, max: 16, when: shop },
    { id: 'restart', label: 'Restart servers every night', kind: 'choice', options: [{ value: 'none', label: 'Never' }, { value: 'together', label: 'All at once' }, { value: 'rolling', label: 'One by one' }], when: shop },
  ],
  init: c => fresh(c.min),
  step, view,
  actions: [{ id: 'start', label: 'Start the test', tone: 'ok', when: (_s, c) => +c[c.shape + 'H'] > 0, run: start }],
  say: (s, c) => !s.test ? RULE[c.shape] : s.down > 0 ? (s.crashes ? 'The servers started together, so they ran out of memory together.' : 'Every server is restarting at once. Nobody can shop.') : s.done ? (s.why ? `${s.why}. That’s what this test is for.` : s.brk ? `The shop broke at ${num(s.brk)} requests a second.` : `Nothing broke in ${label(s.test.H)}.${s.test.shape === 'soak' && s.test.trend ? ' Memory stayed level.' : ''}`) : s.n > useful(s, c) ? `${s.n - useful(s, c)} new servers can’t get a database connection.` : s.pend.length ? 'More servers are starting. Until they’re ready, the old ones take it all.' : s.worst > 0.01 ? 'The queue is full of requests whose readers have gone.' : s.why ? 'It has failed its rule already. The rest of the test shows whether it gets better.' : 'The shop is keeping up.',
  readouts: s => [{ name: 'Test', value: s.test ? clock(s.min) : 'not started' }, { name: 'Turned away so far', value: num(s.lost), tone: s.lost > 100 ? 'bad' : 'plain' }, { name: 'Answer time', value: s.lat >= 10000 ? 'over 10 s' : `${num(s.lat)} ms`, tone: s.lat > SLOW ? 'bad' : 'plain' }, { name: 'Servers up', value: s.down > 0 ? '0' : String(s.n) }, { name: 'Tests run', value: s.past.length ? s.past.slice(-3).map(p => (p.pass ? 'pass' : 'fail')).join(', ') : 'none' }],
  charts: [
    { title: 'Requests turned away', unit: '%', floor: 20, series: [{ name: 'Worst moment', get: s => Math.round(s.worst * 100) }] },
    { title: 'Memory in one server', unit: ' GB', floor: 3, limit: { value: 3, label: 'full' }, series: [{ name: 'Memory', get: s => +(s.mem / 1000).toFixed(2) }] },
  ],
  missions: {
    explore: {
      title: 'Same crowd, different arrival', say: 'A sale brings **600 requests a second**. A load test climbs there gently. A spike test gets there in an instant. Run both and compare.',
      tasks: [{ text: 'Pass a load test at 600 a second', done: h => h.s.past.some(p => p.shape === 'load' && p.P >= 600 && p.pass) }, { text: 'See over a quarter of requests turned away in a spike to 600', done: h => h.ever(s => s.test?.shape === 'spike' && s.test.P === 600 && s.worst > 0.25) }, { text: 'Take the same spike and turn nobody away', done: h => h.s.done && h.s.test?.shape === 'spike' && h.s.test.P >= 600 && h.s.lost < 1 }],
      hints: ['Press Start the test, then play. Watch how the green line follows the load.', 'Choose Spike under Test and start again. New servers need three minutes.', 'Only servers that are already running can meet an instant jump. 600 a second needs more than six.'],
      learned: 'The same number of requests can pass one test and fail another. A gentle climb gives new servers time to start. **A spike only meets what is already there.**',
      solve: [['do', 'start'], ['wait', 60], ['set', { shape: 'spike' }], ['do', 'start'], ['wait', 60], ['set', { min: 8 }], ['do', 'start'], ['wait', 60]],
    },
    simulate: {
      title: 'Find the number where it breaks', say: 'Mara asks how many requests the shop can take. Climb until it breaks. **A quick climb gives a quick answer, and it may be the wrong one.** Then hold the highest load you trust.',
      setup: { cfg: { shape: 'breakpoint' } },
      tasks: [{ text: 'Break the shop with a climb', done: h => h.s.past.some(p => p.brk > 0) }, { text: 'Find a breaking point above 1,000 a second', done: h => h.s.past.some(p => p.brk > 1000) }, { text: 'Pass a load test at 950 a second or more', done: h => h.s.past.some(p => p.shape === 'load' && p.P >= 950 && p.pass) }],
      hints: ['Start the breakpoint test and look at the servers when it fails. Are more of them on the way?', 'In 15 minutes the load outruns the new servers. Climb over 1 or 3 hours.', 'Near the limit, answers get slow before anything fails. Try a load test at 950.'],
      learned: 'The true limit is the database’s 240 connections: 12 servers, whatever the shop starts. The quick climb found a different limit, the time a server takes to start. **Ask which part broke**, not only when.',
      solve: [['do', 'start'], ['wait', 60], ['set', { breakpointH: '3' }], ['do', 'start'], ['wait', 60], ['set', { shape: 'load' }], ['set', { loadP: 950 }], ['do', 'start'], ['wait', 60]],
    },
    break: {
      title: 'Wait for the ninth day', say: 'This release remembers a little about every request: **52 bytes each**, for ever. It passed Monday’s load test. Run that test yourself, then hold an ordinary day’s load for longer.',
      setup: { cfg: { release: 'b' } },
      tasks: [{ text: 'Pass a load test at 600 a second for an hour', done: h => h.s.past.some(p => p.shape === 'load' && p.P >= 600 && p.H >= 1 && p.pass) }, { text: 'Pass a soak of 10 hours', done: h => h.s.past.some(p => p.shape === 'soak' && p.H === 10 && p.pass) }, { text: 'Lose every server at the same moment', done: h => h.ever(s => s.crashes > 0) }],
      hints: ['The first test is ready. Start it.', 'Switch to Soak. At 200 a second for 10 hours, look at how far the memory bar moves.', 'Hold it for 10 days and watch the memory chart.'],
      learned: 'Four servers started together, shared the work evenly and filled up together. A leak counts **requests**, so a short test can’t show it, however hard it pushes. And the load balancer had nowhere left to send anyone.',
      solve: [['do', 'start'], ['wait', 60], ['set', { shape: 'soak' }], ['do', 'start'], ['wait', 60], ['set', { soakH: '240' }], ['do', 'start'], ['wait', 60]],
    },
    fix: {
      title: 'Survive the leak, then catch it early', say: 'Theo’s quick fix is to restart everything at midnight. Try it. Then find a kinder way to get through **10 days**. Last, nobody can wait ten days before each release: catch the same leak in **a day or less**.',
      setup: { cfg: { release: 'b', shape: 'soak', soakH: '240' } },
      tasks: [{ text: 'Restart all at once each night and see what readers see', done: h => h.ever((s, c) => c.restart === 'together' && s.worst >= 0.99) }, { text: 'Pass a 10-day soak', done: h => h.s.past.some(p => p.shape === 'soak' && p.H === 240 && p.pass) }, { text: 'Catch the leak in a soak of 24 hours or less, with no restarts', done: h => h.s.past.some(p => p.shape === 'soak' && p.H <= 24 && !p.pass && p.restart === 'none') }],
      hints: ['Set the restart to All at once, start the 10-day soak and watch the chart.', 'If one server restarts at a time, three keep working.', 'You don’t need to see it die. You need to see it climb. Turn restarts off and make a climbing memory count as a failure.'],
      learned: 'Restarting one by one hides the leak well enough to sleep. **Watching the slope** finds it in hours: you measure where memory is heading, and don’t wait for it to arrive. Then someone can remove the 52 bytes.',
      solve: [['set', { restart: 'together' }], ['do', 'start'], ['wait', 60], ['set', { restart: 'rolling' }], ['do', 'start'], ['wait', 60], ['set', { restart: 'none' }], ['set', { trend: true }], ['set', { soakH: '10' }], ['do', 'start'], ['wait', 60]],
    },
  },
  prove: {
    title: 'Write the test plan for every release', say: 'Releases A to E each hide **one fault**. Set the load and length of all five tests, so that every bad release is stopped and today’s good shop passes. The whole plan must fit in **24 hours**. Pick a release and try a test before you commit.',
    start: { hunt: true, loadP: 200, loadH: '1', stressP: 600, stressH: '0.25', spikeP: 300, spikeH: '1', soakP: 200, soakH: '1', breakpointP: 1000, breakpointH: '0.25' },
    hints: ['Ask what each test needs before it can say anything. A stress test must go past the limit, about 1,200. A spike must be a jump that the servers can’t already hold.', 'If today’s shop fails, the test is unfair: a climb too quick, or a soak that ends while caches are still filling.', 'Try load 600 for 1 hour, stress 1,500 for 1 hour, spike 600 for 1 hour, soak 10 hours with the memory rule, and climb to 2,000 over 3 hours.'],
    checks: c0 => {
      const plan = SHAPES.map(x => x[0]).filter(x => +c0[x + 'H'] > 0), hours = plan.reduce((a, x) => a + +c0[x + 'H'], 0)
      const caught = (release: string) => plan.filter(shape => [1, 2].some(k => run(lab, { ...c0, release, shape, min: 4, restart: 'none' }, STEPS + 1, [[0, 'start']], k).at(-1)!.s.why))
      const ok = caught('now'), names: [string, string][] = [['a', 'servers that start slowly'], ['b', 'a memory leak'], ['c', 'too many database connections'], ['d', 'one slow query'], ['e', 'a queue without an end']]
      return [
        { name: 'Today’s good shop', pass: !ok.length, got: ok.length ? `Stopped by mistake, by: ${ok.join(', ')}` : 'It passed every test', want: 'no false alarm' },
        ...names.map(([r, what]) => { const by = caught(r).filter(x => !ok.includes(x)); return { name: `Release ${r.toUpperCase()}`, pass: by.length > 0, got: by.length ? `Stopped by: ${by.join(', ')}. It had ${what}` : 'It went out to readers', want: 'stopped by at least one fair test' } }),
        { name: 'Time', pass: hours <= 24, got: `${num(hours, hours % 1 ? 2 : 0)} hours of tests`, want: '24 at most' },
      ]
    },
    answer: { loadP: 600, stressP: 1500, stressH: '1', spikeP: 600, soakH: '10', trend: true, breakpointP: 2000, breakpointH: '3' },
    wrong: [{ loadP: 600, stressP: 1500, stressH: '1', spikeP: 600, soakH: '10', trend: false, breakpointP: 2000, breakpointH: '3' }, { loadP: 600, stressP: 1500, stressH: '1', spikeP: 600, soakH: '240', breakpointP: 2000, breakpointH: '3' }, { loadP: 600, stressP: 1500, stressH: '1', spikeP: 600, soakH: '10', trend: true, breakpointP: 2000, breakpointH: '0.25' }, { loadP: 600, stressP: 900, stressH: '1', spikeP: 600, soakH: '10', trend: true, breakpointP: 2000, breakpointH: '3' }, { loadP: 600, stressP: 1500, stressH: '1', spikeP: 600, soakH: '1', trend: true, breakpointP: 2000, breakpointH: '3' }],
    questions: [
      { kind: 'choice', ask: 'A ticket site sells out in the first minute after 10:00. Which test should worry its engineers most?', options: [{ text: 'A soak at the average load', why: 'It finds leaks and full disks. Nothing in it looks like 10:00.' }, { text: 'A spike from almost nothing to the full crowd', right: true, why: 'Yes. No new server can start in time, so only what is already running counts.' }, { text: 'A breakpoint test over three hours', why: 'It gives an honest limit, but one that needs three hours to reach.' }] },
      { kind: 'number', ask: 'A service leaks 100 bytes a request. Each server handles 40 requests a second and has 3.5 GB free. After how many days is it full?', unit: 'days', answer: 10.1, within: 0.6, right: 'Right. 3.5 GB ÷ 100 bytes is 35 million requests, and 40 a second makes 3.5 million a day.', wrong: 'Find the requests it can survive: 3,500,000,000 ÷ 100. Then divide by 40 × 86,400.' },
      { kind: 'choice', ask: 'In a stress test at twice the limit, a third of requests fail. Ten minutes after the load stops, half still fail. What did you learn?', options: [{ text: 'Nothing, because it was overloaded on purpose', why: 'The failures during the push were expected. The ones afterwards weren’t.' }, { text: 'The limit is too low, so add servers', why: 'More servers move the limit. They don’t explain why it stays broken with an ordinary load.' }, { text: 'It doesn’t recover by itself, so a short overload becomes a long outage', right: true, why: 'Yes. That’s the question a stress test asks. Look for old work it is still busy with.' }] },
      { kind: 'choice', ask: 'The load test passes against a test database with 200 books. The real one has two million. What’s the trouble?', options: [{ text: 'None: the number of requests is the same', why: 'Requests are half of it. The other half is how much each one has to look through.' }, { text: 'Queries that read every row are quick on 200 rows', right: true, why: 'Yes. A missing index hides until the table is large. Test with data of the real size and shape.' }, { text: 'The test database is slower', why: 'It may be quicker or slower. With 200 books it has almost nothing to do.' }] },
    ],
    model: 'Every release goes through five tests in about 16 hours, overnight. Each has a question and a rule for failing.\n\nLoad: 600 a second for an hour. Stress: 1,500, then check it’s well five minutes later. Spike: 200 to 600 in an instant. Breakpoint: climb for three hours, slowly enough for servers to start. Soak: ten hours at an ordinary load, and **it fails if memory is still climbing**.\n\nWe can’t afford ten days, so we look at the slope. We also run today’s good shop through the plan each month, because a test that stops good releases will soon be ignored.',
    checklist: ['Every test has a question it answers', 'Says what counts as failing, before it runs', 'Says how a slow fault is caught in a short time', 'Names what the plan would still miss'],
    compare: { head: ['Test', 'Question it answers', 'Easy mistake'], rows: [['Load', 'Does it cope with the day we expect?', 'Using tiny data, or one book for everyone'], ['Stress', 'Does it recover after too much?', 'Stopping the test when the load stops'], ['Spike', 'Does it cope before help arrives?', 'Calling a two-minute climb a spike'], ['Soak', 'What builds up?', 'Ending it while caches are still warming'], ['Breakpoint', 'Where is the limit, and which part is it?', 'Climbing faster than the system can grow']] },
  },
}
export default lab
