import { clamp, num, type Lab, type Rnd } from '../../lab/kit.ts'
import type { SPlot, Scene, Tone } from '../../scene/types.ts'

// Each server has 10 workers, and one request is 8 ms of its own work: 1,250 a second for a server alone.
// Working together adds two waits, and both grow as workers get busy:
//   queueing for something shared (the stock lock): SIG x (N - 1) of the request's own time
//   keeping every server's copy in agreement:       KAP x N x (N - 1) of it
// Fully busy, that is the Universal Scalability Law: X(N) = 1250 N / (1 + SIG (N - 1) + KAP N (N - 1)).
// Ways to change it: a shorter lock; one topic instead of everyone telling everyone (a little more to share, far less to agree on);
// or groups of 8 servers that share nothing, where 1 request in 5 needs a second look in another group (20% more work).
// A load test is off by about 2%. Readers give up after 5 seconds.
const ALONE = 1250, WORKERS = 10, OWN = WORKERS / ALONE, ROOM = 16, GIVEUP = 5, DT = 0.5
type C = { room: string; rate: number; n: number; size: number; guess: number; lock: string; chat: string; hunt: boolean }
interface S { q: number; inside: number; time: number; served: number; lost: number; busy: number; mean: [number, number][]; pts: [number, number][]; tests: number; seen: { guess: number; n: number; x: number } | null }
const coef = (c: C) => ({ sig: (c.lock === 'short' ? 0.005 : 0.0169) + (c.chat === 'topic' ? 0.012 : 0), kap: c.chat === 'topic' ? 0.0002 : 0.00235 })
const usl = (n: number, a: number, s: number, k: number) => (a * n) / (1 + s * (n - 1) + k * n * (n - 1))
/** What n servers manage when they are all busy. */
const power = (c: C, n = c.n) => { const { sig, kap } = coef(c); if (c.chat !== 'groups') return usl(n, ALONE, sig, kap); const full = Math.floor(n / 8), rest = n % 8; return full * usl(8, ALONE / 1.2, sig, kap) + (rest ? usl(rest, ALONE / 1.2, sig, kap) : 0) }
const parts = (c: C, n = c.n) => { const { sig, kap } = coef(c), g = c.chat === 'groups' ? Math.min(8, n) : n, own = OWN * (c.chat === 'groups' ? 1.2 : 1); return { own, lock: own * sig * (g - 1), agree: own * kap * g * (g - 1) } }

function step(s: S, c: C) {
  const cap = power(c), p = parts(c), extra = (WORKERS * c.n) / cap - p.own // seconds of waiting per request when everyone is busy
  // Busy workers u: rate x (own + u x extra) = u x workers. This is Little's law, used to find u.
  const free = WORKERS * c.n - c.rate * extra, u = free <= 0 ? 1 : Math.min(1, (c.rate * p.own) / free), full = u >= 1 || s.q > 0, busy = full ? 1 : u
  const can = cap * DT, come = c.rate * DT, out = Math.min(s.q + come, full ? can : come)
  s.q = Math.max(0, s.q + come - out)
  const gone = Math.max(0, s.q - cap * GIVEUP); s.q -= gone; s.lost += gone
  s.busy = busy; s.served = out / DT; s.time = p.own + busy * extra + s.q / cap
  s.inside = s.q + busy * WORKERS * c.n
  s.mean = [...s.mean.slice(-9), [s.inside, s.served * s.time]]
}
/** Least squares on N / X, which the law makes a straight sum of three terms. Relative errors, no negative terms. */
function fit(pts: [number, number][], two = false): { a: number; s: number; k: number } | null {
  if (new Set(pts.map(p => p[0])).size < (two ? 2 : 3)) return null
  const solve = (use: number[]) => {
    const row = (n: number) => [1, n - 1, n * (n - 1)].filter((_, i) => use.includes(i)), m = use.length, A = Array.from({ length: m }, () => Array(m + 1).fill(0))
    for (const [n, x] of pts) { const r = row(n), w = (x / n) ** 2, y = n / x; for (let i = 0; i < m; i++) { for (let j = 0; j < m; j++) A[i][j] += w * r[i] * r[j]; A[i][m] += w * r[i] * y } }
    for (let i = 0; i < m; i++) { const d = A[i][i]; if (Math.abs(d) < 1e-18) return null; for (let j = i; j <= m; j++) A[i][j] /= d; for (let k = 0; k < m; k++) if (k !== i) { const f = A[k][i]; for (let j = i; j <= m; j++) A[k][j] -= f * A[i][j] } }
    const out = [0, 0, 0]; use.forEach((u, i) => (out[u] = A[i][m])); return out
  }
  let use = two ? [0, 1] : [0, 1, 2], r = solve(use)
  while (r && use.length > 1 && use.some(u => r![u] < 0)) { use = use.filter(u => u === 0 || r![u] >= 0); r = solve(use) }
  return r && r[0] > 0 ? { a: 1 / r[0], s: r[1] / r[0], k: r[2] / r[0] } : null
}
const best = (f: { s: number; k: number }) => (f.k > 1e-6 ? Math.sqrt(Math.max(0, 1 - f.s) / f.k) : 999)
/** Fits again without each test in turn: how far the prediction moves shows how much to trust it. */
const range = (pts: [number, number][], n: number) => { const v = pts.map((_, i) => fit(pts.filter((_, j) => j !== i))).filter(f => !!f).map(f => usl(n, f!.a, f!.s, f!.k)); return v.length === pts.length && v.length > 3 ? [Math.min(...v), Math.max(...v)] : null }
const k = (v: number) => num(Math.round(v / 100) * 100)
const ms = (v: number) => (v >= 1 ? `${num(v, 1)} s` : `${num(v * 1000, v < 0.02 ? 1 : 0)} ms`)
const avg = (s: S, i: 0 | 1) => (s.mean.length ? s.mean.reduce((a, x) => a + x[i], 0) / s.mean.length : 0)

function view(s: S, c: C): Scene {
  if (c.room === 'test') {
    const f = fit(s.pts), am = fit(s.pts, true), r = range(s.pts, c.n), top = Math.max(16000, ...s.pts.map(p => p[1] * 1.3), f ? usl(c.n, f.a, f.s, f.k) * 1.2 : 0), xs = Array.from({ length: 48 }, (_, i) => i + 1)
    const line = (name: string, g: (n: number) => number, tone: Tone, dash = false) => ({ name, dash, tone, pts: xs.map(n => [n, g(n)] as [number, number]).filter(p => p[1] <= top) })
    const plot: SPlot = { id: 'p', x: 60, y: 44, w: 630, h: 240, title: 'What each test managed, and the curves through them', xlabel: 'servers', xmax: 48, ymax: top, at: c.n, series: [
      ...(f ? [line('a straight line', n => f.a * n, 'dim', true)] : []), ...(am ? [line(f ? 'lock only (Amdahl)' : '', n => usl(n, am.a, am.s, 0), 'warn', true)] : []), ...(f ? [line('lock and agreement (USL)', n => usl(n, f.a, f.s, f.k), 'info')] : []),
      ...s.pts.map((p, i) => ({ name: '\u200b'.repeat(i + 1), tone: 'plain' as Tone, pts: [[p[0] - 0.45, p[1]], [p[0] + 0.45, p[1]]] as [number, number][] })), { name: '\u200b'.repeat(20), tone: 'bad', pts: [[c.n - 0.8, c.guess * 1000], [c.n + 0.8, c.guess * 1000]] }] }
    return {
      plots: [plot],
      tables: [{ id: 't', x: 24, y: 352, title: s.pts.length ? 'Tests so far' : 'No tests yet. The test room has 16 machines.', cols: ['Servers', ...s.pts.map(p => String(p[0]))], rows: [['Handled', ...s.pts.map(p => num(Math.round(p[1])))]] }],
      texts: [{ id: 'a', x: 24, y: 426, size: 'md', t: f ? `The curve’s guess for ${c.n} servers: ${k(usl(c.n, f.a, f.s, f.k))} a second${r ? `. Leave out any one test: ${k(r[0])} to ${k(r[1])}` : ''}.` : 'Test three different sizes to draw a curve.' }, { id: 'b', x: 24, y: 448, size: 'md', tone: s.seen ? (Math.abs(s.seen.guess / s.seen.x - 1) <= 0.1 ? 'ok' : 'bad') : 'plain', t: s.seen ? `You said ${k(s.seen.guess)}. ${s.seen.n} servers managed ${k(s.seen.x)}.` : f && best(f) < 100 ? `It tops out near ${num(best(f))} servers.` : f ? 'It never tops out, as far as these tests can tell.' : 'Red mark: your prediction.' }],
    }
  }
  const p = parts(c), cap = power(c), extra = WORKERS * c.n / cap - p.own, tot = p.lock + p.agree || 1, wait = s.q / cap, over = s.q > 0
  const cells = Array.from({ length: 48 }, (_, i) => (i < c.n ? { tone: (over ? 'bad' : s.busy > 0.85 ? 'warn' : 'ok') as Tone, solid: s.busy > 0.5, t: c.chat === 'groups' ? String.fromCharCode(65 + Math.floor(i / 8)) : '' } : { tone: 'dim' as Tone }))
  const rows = [{ name: 'Its own work', v: p.own }, { name: 'Waiting for the lock', v: (s.busy * extra * p.lock) / tot }, { name: 'Agreeing with the others', v: (s.busy * extra * p.agree) / tot }, { name: 'Queueing at the door', v: wait }]
  const big = rows.reduce((a, b) => (b.v > a.v ? b : a))
  return {
    nodes: [{ id: 'r', kind: 'users', x: 76, y: 110, name: 'Readers', sub: `${num(c.rate)}/s`, stack: 0 }, { id: 'l', kind: 'lock', x: 640, y: 80, name: 'Stock lock', sub: c.lock === 'short' ? 'held briefly' : 'one at a time', tone: rows[1] === big ? 'warn' : 'plain' }, { id: 'a', kind: c.chat === 'topic' ? 'queue' : 'server', x: 640, y: 196, name: c.chat === 'topic' ? 'One topic' : c.chat === 'groups' ? 'Only its group' : 'Every other server', sub: `told about each sale`, tone: rows[2] === big ? 'warn' : 'plain' }],
    grids: [{ id: 'g', x: 190, y: 66, cols: 12, size: 30, title: `${c.n} ${c.n === 1 ? 'server' : 'servers'}, ${num(s.busy * 100)}% busy`, cells }],
    bars: [{ id: 'b', x: 24, y: 290, w: 400, title: `One request: ${ms(s.time)}`, max: Math.max(0.03, big.v), items: rows.map(r => ({ name: r.name, v: r.v, text: r.v ? ms(r.v) : 'none', tone: (r === big && r !== rows[0] ? 'warn' : 'info') as Tone })) }],
    texts: [{ id: 'q', x: 190, y: 214, size: 'md', tone: over ? 'bad' : 'plain', t: over ? `${num(s.q)} requests queueing outside` : 'Nobody is queueing' }, { id: 'h', x: 462, y: 284, size: 'md', t: 'Little’s law' }, { id: 'i', x: 462, y: 312, size: 'lg', t: s.mean.length ? `${num(avg(s, 0))} inside` : '…' }, { id: 'j', x: 462, y: 336, t: s.mean.length ? `${num(s.served)} a second × ${num(s.time, 4)} s\n= ${num(avg(s, 1))}` : 'Press play' }, { id: 'm', x: 462, y: 384, t: 'Counted, and multiplied. They agree\nwhenever the shop is steady.' }],
  }
}
const base: C = { room: 'shop', rate: 4000, n: 8, size: 4, guess: 20, lock: 'whole', chat: 'all', hunt: false }
const inShop = (c: C) => c.room === 'shop'
const lab: Lab<S, C> = {
  dt: DT, ms: 100, cfg: base,
  controls: [
    { id: 'room', label: 'Look at', kind: 'choice', options: [{ value: 'shop', label: 'The shop' }, { value: 'test', label: 'Test room' }], when: c => !c.hunt },
    { id: 'rate', label: 'Requests arriving', kind: 'number', min: 1000, max: 30000, step: 500, unit: '/s', when: inShop },
    { id: 'size', label: 'Machines in the next test', kind: 'number', min: 1, max: ROOM, when: c => c.room === 'test' },
    { id: 'n', label: 'Servers in the shop', kind: 'number', min: 1, max: 48 },
    { id: 'guess', label: 'You predict they will manage', kind: 'number', min: 2, max: 40, step: 0.5, unit: 'thousand/s', when: c => c.room === 'test' },
    { id: 'lock', label: 'Hold the stock lock', kind: 'choice', options: [{ value: 'whole', label: 'Whole order' }, { value: 'short', label: 'Briefly' }] },
    { id: 'chat', label: 'After a sale, tell', kind: 'choice', options: [{ value: 'all', label: 'Every other server, one by one' }, { value: 'topic', label: 'One shared topic' }, { value: 'groups', label: 'Only the 8 servers in the same group' }] },
  ],
  init: () => ({ q: 0, inside: 0, time: OWN, served: 0, lost: 0, busy: 0, mean: [], pts: [], tests: 0, seen: null }),
  step: (s, c) => { step(s, c) },
  view,
  actions: [
    { id: 'test', label: 'Load-test that many', when: (_s, c) => c.room === 'test', run: (s, c, rnd) => { const noise = 1 + 0.02 * Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.283 * rnd()); s.tests++; s.pts = [...s.pts.slice(-8), [c.size, power(c, c.size) * noise] as [number, number]].sort((a, b) => a[0] - b[0]); s.seen = null } },
    { id: 'clear', label: 'Throw the tests away', when: s => s.pts.length > 0, run: s => { s.pts = []; s.tests = 0; s.seen = null } },
    { id: 'buy', label: 'Buy the servers and see', when: (s, c) => c.room === 'test' && !c.hunt && s.pts.length > 0, run: (s, c) => { s.seen = { guess: c.guess * 1000, n: c.n, x: power(c) } } },
  ],
  say: (s, c) => {
    if (c.room === 'test') { const f = fit(s.pts); return s.seen ? `${c.n === s.seen.n ? 'Those' : 'The'} ${s.seen.n} servers managed ${k(s.seen.x)} a second.` : !s.pts.length ? 'Choose a number of machines and load-test them.' : !f ? 'Two sizes fit almost any curve. Test a third.' : f.k > 1e-6 ? 'The curve bends down: beyond its top, more servers do less.' : 'So far, these tests only show a lock. Larger tests would show whether the curve turns.' }
    if (s.q > 0) return power(c, c.n + 4) < power(c) ? `The shop manages ${k(power(c))} a second. More servers would manage less.` : `The shop manages ${k(power(c))} a second, and ${num(c.rate)} arrive.`
    return s.busy > 0.85 ? 'The shop keeps up, with little to spare.' : 'The shop keeps up.'
  },
  readouts: (s, c) => c.room === 'test' ? [{ name: 'Tests run', value: String(s.tests) }, { name: 'Your prediction', value: `${k(c.guess * 1000)}/s for ${c.n}` }, { name: 'Curve tops out at', value: (() => { const f = fit(s.pts); return !f ? 'not yet known' : best(f) < 100 ? `${num(best(f))} servers` : 'no top seen' })() }] : [{ name: 'Answer time', value: ms(s.time), tone: s.time > 0.1 ? 'bad' : 'plain' }, { name: 'Requests inside', value: num(s.inside), tone: s.q > 0 ? 'bad' : 'plain' }, { name: 'Handled', value: `${num(s.served)}/s` }, { name: 'Per server', value: `${num(s.served / c.n)}/s` }, { name: 'Gave up', value: num(s.lost), tone: s.lost > 0 ? 'bad' : 'plain' }],
  charts: [
    { title: 'Requests a second', floor: 5000, series: [{ name: 'Handled', get: s => Math.round(s.served) }, { name: 'Arriving', get: (_s, c) => c.rate }] },
    { title: 'Requests inside', floor: 100, series: [{ name: 'Inside', get: s => Math.round(s.inside) }] },
  ],
  missions: {
    explore: {
      title: 'Count who is inside', say: 'How many requests are in the shop at once? You never have to count them. **Arrivals a second × seconds each one stays** gives the number. Change the crowd and the servers, and check it.',
      setup: { script: [['wait', 6]] },
      tasks: [{ text: 'Get over 60 requests inside with nobody queueing', done: h => h.ever(s => s.inside > 60 && s.q === 0) }, { text: 'Let a queue build until over 10,000 are inside', done: h => h.ever(s => s.inside > 10000) }, { text: 'Clear the queue without sending readers away: 8,000 or more arriving', done: h => h.ever(s => s.inside > 10000) && h.c.rate >= 8000 && h.s.q === 0 && h.s.mean.length > 5 }],
      hints: ['Raise the arrivals to 7,000 a second and press play.', 'Eight servers manage 8,000 a second. Send more than that.', 'Give the shop 16 servers and let it catch up.'],
      learned: 'This is **Little’s law**: number inside = arrivals × time. It holds for shops, queues and warehouses. If answers take twice as long, twice as many requests are inside, using memory and connections.',
      solve: [['set', { rate: 7000 }], ['wait', 12], ['set', { rate: 10000 }], ['wait', 24], ['set', { n: 16 }], ['wait', 60]],
    },
    simulate: {
      title: 'Predict 32 servers from a room of 16', say: 'Eight servers did 8,000 a second and sixteen did 11,000. Mara wants to know about **32 before she pays for them**. Your test room has 16 machines, and each test takes an hour. Use **6 tests or fewer**.',
      setup: { cfg: { room: 'test', n: 32, guess: 22 } },
      tasks: [{ text: 'Test at least 3 different sizes', done: h => new Set(h.s.pts.map(p => p[0])).size >= 3 }, { text: 'Draw a curve that tops out below 32 servers', done: h => { const f = fit(h.s.pts); return !!f && best(f) < 32 } }, { text: 'Predict within 10%, then buy them and see', done: h => !!h.s.seen && h.s.seen.n === 32 && h.s.tests <= 6 && Math.abs(h.s.seen.guess / h.s.seen.x - 1) <= 0.1 }],
      hints: ['Small tests show the straight part, large ones show the bend. You need both.', 'Tests at both ends say the most. Try 1, 8 and 16, each of them twice.', 'Read what the blue curve says for 32, and set your prediction to that. It’s near 10,000.'],
      learned: 'Doubling the servers would have **lost** 600 requests a second. Three numbers describe the curve: how fast one server is, how much must queue for something shared, and how much effort goes into agreeing.',
      solve: [['set', { size: 1 }], ['do', 'test'], ['do', 'test'], ['set', { size: 8 }], ['do', 'test'], ['do', 'test'], ['set', { size: 16 }], ['do', 'test'], ['do', 'test'], ['set', { guess: 9.5 }], ['do', 'buy']],
    },
    break: {
      title: 'Add servers until it falls over', say: 'It’s the evening of the sale: **10,500 a second** on 20 servers, and it’s tight. Somebody says the usual thing. Add servers.',
      setup: { cfg: { rate: 10500, n: 20 }, script: [['wait', 10]] },
      tasks: [{ text: 'Start a queue by adding servers', done: h => h.c.n > 20 && h.c.rate === 10500 && h.s.q > 100 }, { text: 'Get each request to spend longer agreeing than working', done: h => parts(h.c).agree > parts(h.c).own && h.c.n > 20 && h.s.busy >= 1 }, { text: 'Make readers give up, and then stop it with fewer servers', done: h => h.ever(s => s.lost > 0) && h.c.rate >= 10500 && h.s.q === 0 && h.s.lost > 0 && h.c.n < h.frames.reduce((a, f) => Math.max(a, f.c.n), 0) }],
      hints: ['Go to 32 servers and watch what is handled each second.', 'Agreeing grows with the square of the servers. Try 48.', 'When readers have started giving up, go back to 20 or so and wait.'],
      learned: 'Each new server brought ten workers, and gave every other server one more to talk to. Past the top of the curve the talking costs more than the workers bring. **The cure for overload made it worse**, and the way out was to take servers away.',
      solve: [['set', { n: 32 }], ['wait', 20], ['set', { n: 48 }], ['wait', 50], ['set', { n: 20 }], ['wait', 130]],
    },
    fix: {
      title: 'Change the shape, not the size', say: 'Next year’s sale is **15,000 a second**, and no number of servers reaches it. Theo wants to shorten the lock, because everyone complains about the lock. Look at the bars before you agree.',
      setup: { cfg: { rate: 15000, n: 32 }, script: [['wait', 10]] },
      tasks: [{ text: 'Try Theo’s idea, and see readers still queueing', done: h => h.used('lock') > 0 && h.ever((s, c) => c.lock === 'short' && c.chat === 'all' && c.rate >= 15000 && s.q > 0) }, { text: 'Serve 15,000 a second for 5 seconds with nobody queueing', done: h => h.held(10, (s, c) => c.rate >= 15000 && s.q === 0) }, { text: 'Do it with 24 servers or fewer', done: h => h.held(10, (s, c) => c.rate >= 15000 && s.q === 0 && c.n <= 24) }],
      hints: ['Set the lock to Briefly and watch the queue. Which bar is still long?', 'The long bar is agreeing with the others. Change whom a server tells.', 'With one shared topic, or with groups, bring the servers down to 24.'],
      learned: 'The lock was the famous problem and the small one. At 32 servers, agreement cost four times as much. Find out **which term is large at your size** before you spend a month on the other.',
      solve: [['set', { lock: 'short' }], ['wait', 16], ['set', { chat: 'topic' }], ['wait', 50], ['set', { n: 24 }], ['wait', 20]],
    },
  },
  prove: {
    title: 'Plan the sale without a rehearsal', say: 'The sale will bring **18,000 a second**, with a tenth to spare. You may buy up to **30 servers**. You have only the test room, with 16 machines, so choose a design, test it small, and **write down what the full size will manage**.',
    start: { room: 'test', hunt: true, n: 32, guess: 20 },
    hints: ['Test the design as it is first. Where does the curve top out?', 'Every change of design needs new tests: throw the old ones away.', 'You need a curve that passes 20,000 before 30 servers and is still climbing there. Set the prediction from the blue curve.'],
    checks: c => {
      const x = power(c), later = power(c, Math.min(72, Math.round(c.n * 1.5))) / x, one = (WORKERS * c.n) / x, off = Math.abs((c.guess * 1000) / x - 1)
      return [
        { name: 'The sale', pass: x >= 20000, got: `${c.n} servers manage ${k(x)} a second`, want: '18,000 and a tenth to spare: 20,000' },
        { name: 'Your prediction', pass: off <= 0.1, got: `You said ${k(c.guess * 1000)}, which is ${num(off * 100)}% off`, want: 'within 10%' },
        { name: 'A request at full load', pass: one <= 0.018, got: ms(one), want: '18 ms at most' },
        { name: 'Next year', pass: later >= 1.12, got: `Half as many servers again would change it by ${later >= 1 ? '+' : ''}${num((later - 1) * 100)}%`, want: 'at least 12% more' },
        { name: 'Servers', pass: c.n <= 30, got: `${c.n}`, want: '30 at most' },
      ]
    },
    answer: { lock: 'short', chat: 'topic', n: 28, guess: 21.5 }, wrong: [{ n: 20, guess: 11.5 }, { lock: 'short', n: 30, guess: 12 }, { chat: 'topic', lock: 'whole', n: 30, guess: 18.5 }, { lock: 'short', chat: 'topic', n: 28, guess: 35 }, { lock: 'short', chat: 'groups', n: 40, guess: 35.5 }],
    questions: [
      { kind: 'number', ask: 'A shop handles 600 requests a second, and each takes 0.25 seconds. How many are inside at once, on average?', unit: 'requests', answer: 150, within: 1, right: 'Right. 600 × 0.25 = 150. That’s also the least number of workers it needs, if each handles one at a time.', wrong: 'Little’s law: arrivals a second × seconds each one stays.' },
      { kind: 'number', ask: 'One twentieth of a job can’t be shared out. However many machines you use, how many times faster can it get?', unit: 'times', answer: 20, within: 0.5, right: 'Right. The twentieth that can’t be shared still takes its time, even if the rest took none. That’s Amdahl’s law.', wrong: 'Imagine endless machines, so the shared part takes no time. What’s left is 1/20 of the original.' },
      { kind: 'choice', ask: 'Tests at 1, 2 and 3 machines lie on a perfectly straight line. A colleague concludes that 60 machines will do 60 times the work. What do you say?', options: [{ text: 'Fine, three points prove a line', why: 'They prove a line up to 3. Both waits are tiny there.' }, { text: 'Test larger sizes: at 3, the bend is smaller than the noise', right: true, why: 'Yes. The agreement term grows with N squared. It’s almost nothing at 3 and may be everything at 60.' }, { text: 'Repeat the same three tests more often', why: 'You’d know the straight part very well, and still nothing about the bend.' }] },
      { kind: 'choice', ask: 'Two services both level off at 10 servers. In A, throughput then stays flat. In B, it falls. What does that suggest?', options: [{ text: 'A waits for something shared; B also spends time agreeing', right: true, why: 'Yes. A shared part sets a ceiling. Only the cost of keeping in step makes the curve turn down.' }, { text: 'A has slower machines than B', why: 'Speed moves the whole curve up or down. It doesn’t change its shape.' }, { text: 'B was measured badly', why: 'Falling throughput is common and real. Measure again, and look for what the servers tell each other.' }] },
    ],
    model: 'We tested the design at 1, 8 and 16 machines, twice each, and fitted a curve. As it stood, it topped out near 20 servers at about 11,000 a second, so no purchase could reach 18,000.\n\nMost of the loss was servers telling each other about sales. We send those through one topic, and hold the stock lock only while counting. Tested again, the curve gives **about 21,700 a second for 28 servers**, and it’s still climbing.\n\nThe price: a stock count can be a moment old on some servers, so the lock still decides who gets the last copy. The curve is a prediction, so we’ll measure at 20 and at 24 as we add servers, and stop if a point falls below it.',
    checklist: ['Gives the prediction as a number, before testing at full size', 'Says which wait is the large one, and how it knows', 'Says where the curve tops out', 'Says what would show the prediction to be wrong'],
    compare: { head: ['Law', 'What it tells you', 'Watch out for'], rows: [['Little: inside = rate × time', 'How many workers, connections or places you need', 'Needs a steady state: averages over a while'], ['Amdahl: a shared part sets a ceiling', 'The most you can ever gain', 'Never predicts that adding machines makes things worse'], ['Universal Scalability Law', 'Where the curve tops out, from a few small tests', 'It’s a fit. Limits that switch on at a size, such as a connection cap, aren’t in it']] },
  },
}
export default lab
