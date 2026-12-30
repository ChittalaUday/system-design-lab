import { num, poisson, run, type Lab, type Rnd } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// The library looks up prices, one request at a time, in order. The old one takes 10 ms (5 to 15). The new one takes 1 ms (0.5 to 1.5),
// and every 6 to 10 seconds it stops for 0.6 s to rebuild its index. The shop's readers arrive at random, whether or not anyone has been answered,
// and leave after 5 s. The test talks to its own copy of the library, which stops at the same moments. Three ways to send requests:
//   closed: each connection sends, waits for the answer, sends again at once.
//   paced:  a timetable says when each request is due, and the first free connection sends it. If all are waiting, it goes out late.
//   open:   each request goes out when it is due, and never waits for an answer to another.
// The timetable is evenly spaced, or random like the readers.
// Times go into a histogram whose steps are 12% wide, so a reported time can be up to 12% high.
const DT = 0.2, STALL = 0.6, GIVEUP = 5, CELLS = 60, LO = 0.4, GROW = Math.log(1.12), BINS = 86
type C = { lib: string; load: string; users: number; rate: number; clock: string; gaps: string; report: string; secs: number }
interface H { n: number; sum: number; max: number; slow: number; b: number[] }
interface S { key: string; from: number; stop: number; back: number; freeT: number; freeL: number; next: number[]; due: number; test: H; live: H; strip: [number, number, number, number, number][]; forced: number; done: boolean }
const empty = (): H => ({ n: 0, sum: 0, max: 0, slow: 0, b: Array(BINS).fill(0) })
const add = (h: H, ms: number) => { h.n++; h.sum += ms; h.max = Math.max(h.max, ms); if (ms > 100) h.slow++; h.b[Math.min(BINS - 1, Math.max(0, Math.ceil(Math.log(ms / LO) / GROW)))]++ }
const at = (h: H, q: number) => { if (!h.n) return 0; let a = 0; for (let i = 0; i < BINS; i++) if ((a += h.b[i]) >= h.n * q - 1e-9) return Math.min(h.max, LO * Math.exp(i * GROW)); return h.max }
const REPORT: Record<string, { name: string; get: (h: H) => number }> = { avg: { name: 'average', get: h => (h.n ? h.sum / h.n : 0) }, p50: { name: 'median', get: h => at(h, 0.5) }, p99: { name: '99th percentile', get: h => at(h, 0.99) }, max: { name: 'worst', get: h => h.max } }
const said = (s: S, c: C) => REPORT[c.report].get(s.test)
const real = (s: S) => at(s.live, 0.99)
const key = (c: C) => [c.lib, c.load, c.load === 'open' ? 0 : c.users, c.rate, c.load === 'paced' ? c.clock : 0, c.load === 'closed' ? 0 : c.gaps, c.secs].join()
const begin = (s: S, c: C, t: number) => {
  Object.assign(s, { key: key(c), from: t, freeT: t, freeL: t, test: empty(), live: empty(), done: false, due: t, next: Array(c.users).fill(t) })
}

function step(s: S, c: C, rnd: Rnd, t: number) {
  const t0 = t - DT
  if (s.key !== key(c)) begin(s, c, t0)
  if (s.forced) { s.stop = t0; s.back = t0 + STALL; s.forced = 0 }
  if (s.back <= t0) { s.stop = s.back + 6 + rnd() * 4; s.back = s.stop + STALL }
  const mean = c.lib === 'new' ? 0.001 : 0.01, stalls = c.lib === 'new'
  /** When a request that reaches the library at \`a\` is finished. */
  const serve = (a: number, free: number) => { const go = Math.max(a, free), end = go + mean * (0.5 + rnd()); return stalls && go < s.back && end > s.stop ? (go >= s.stop ? s.back + (end - go) : end + STALL) : end }
  let worstT = -1, sentT = 0, worstL = -1, sentL = 0
  const on = !s.done
  const test = (a: number, clock: number) => { const f = serve(a, s.freeT), ms = (f - clock) * 1000; s.freeT = f; if (on) { add(s.test, ms); worstT = Math.max(worstT, ms); sentT++ } return f }
  while (on) {
    let u = 0; for (let i = 1; i < s.next.length; i++) if (s.next[i] < s.next[u]) u = i // the first free connection
    const due = c.load === 'closed' ? s.next[u] : s.due, a = c.load === 'paced' ? Math.max(due, s.next[u]) : due
    if (a >= t) break
    if (c.load === 'open' && s.freeT - a > GIVEUP) { add(s.test, GIVEUP * 1000); worstT = GIVEUP * 1000; sentT++ } else s.next[u] = test(a, c.load === 'paced' && c.clock === 'sent' ? a : due)
    s.due += (c.gaps === 'even' ? 1 : -Math.log(1 - rnd())) / c.rate
  }
  const n = poisson(c.rate * DT, rnd), when = Array.from({ length: n }, () => t0 + rnd() * DT).sort((a, b) => a - b)
  for (const a of when) { let ms = GIVEUP * 1000; if (s.freeL - a <= GIVEUP) { const f = serve(a, s.freeL); s.freeL = f; ms = (f - a) * 1000 } add(s.live, ms); worstL = Math.max(worstL, ms); sentL++ }
  s.strip = [...s.strip.slice(-(CELLS - 1)), [stalls && s.stop < t && s.back > t0 ? 1 : 0, sentT ? worstT : -1, sentT, worstL, sentL]]
  if (t - s.from >= c.secs - 1e-6) s.done = true
}
const ms = (v: number) => (v >= 1000 ? `${num(v / 1000, 1)} s` : v >= 20 ? `${num(v)} ms` : `${num(v, 1)} ms`)
const lie = (s: S, c: C) => s.test.n > 50 && s.live.n > 50 && real(s) > 2 * said(s, c)
const cell = (v: number): SCell => (v < 0 ? { tone: 'dim' } : v > 100 ? { tone: 'bad', solid: true } : { tone: 'info', solid: true })
const NAMES: Record<string, string> = { closed: 'Send, wait, send again', paced: 'On a timetable, but wait', open: 'On a timetable, never wait' }

function view(s: S, c: C, t: number): Scene {
  const stalled = c.lib === 'new' && s.stop < t && s.back > t - DT, pad = (k: number) => Array.from({ length: CELLS - s.strip.length }, () => ({ tone: 'dim' as Tone })).concat(s.strip.map(x => (k === 0 ? { tone: x[0] ? 'bad' as Tone : 'ok' as Tone, solid: !!x[0] } : cell(x[k])) as any))
  const last = s.strip.slice(-5), perT = last.reduce((a, x) => a + x[2], 0) / Math.max(1, last.length) / DT, keys = ['avg', 'p50', 'p99', 'max'], rows = keys.map(k => [REPORT[k].name[0].toUpperCase() + REPORT[k].name.slice(1), s.test.n ? ms(REPORT[k].get(s.test)) : '…', s.live.n ? ms(REPORT[k].get(s.live)) : '…'])
  return {
    nodes: [{ id: 't', kind: 'laptop', x: 90, y: 62, name: 'The test', sub: s.done ? 'finished' : `${num(perT)} sent a second` }, { id: 'b', kind: 'box', x: 360, y: 62, name: c.lib === 'new' ? 'New library' : 'Old library', sub: stalled ? 'rebuilding its index' : 'answering', tone: stalled ? 'bad' : 'plain' }, { id: 'r', kind: 'users', x: 630, y: 62, name: 'Readers', sub: `${c.rate} arrive a second` }],
    links: [{ from: 't', to: 'b', flow: s.done || (stalled && c.load !== 'open') ? 0 : 1.5, label: c.load === 'open' ? '' : `${c.users} ${c.users === 1 ? 'connection' : 'connections'}` }, { from: 'r', to: 'b', flow: c.rate / 40 }],
    grids: [{ id: 'g0', x: 30, y: 152, cols: CELLS, wide: 11, size: 16, title: 'The library, over the last 12 seconds. Red: stopped.', cells: pad(0) }, { id: 'g1', x: 30, y: 200, cols: CELLS, wide: 11, size: 24, title: 'What the test sent. Red: over 100 ms. Empty: it sent nothing.', cells: pad(1) }, { id: 'g2', x: 30, y: 256, cols: CELLS, wide: 11, size: 24, title: 'What readers sent.', cells: pad(3) }],
    tables: [{ id: 'm', x: 30, y: 320, w: 390, title: 'Answer times', cols: ['', 'The test says', 'Readers felt'], rows: [...rows, ['Over 100 ms', `${num(s.test.slow)} of ${num(s.test.n)}`, `${num(s.live.slow)} of ${num(s.live.n)}`]], marks: { [String(keys.indexOf(c.report))]: 'info' } }],
    texts: [{ id: 'h', x: 450, y: 335, t: 'The report', size: 'sm' }, { id: 'a', x: 450, y: 360, t: s.test.n ? `${REPORT[c.report].name[0].toUpperCase()}${REPORT[c.report].name.slice(1)}: ${ms(said(s, c))}` : 'Nothing measured yet', size: 'lg', tone: lie(s, c) ? 'warn' : 'plain' }, { id: 'b2', x: 450, y: 392, t: s.live.n ? `1 reader in 100 waits over ${ms(real(s))}` : '', size: 'md' }, { id: 'c', x: 450, y: 416, t: lie(s, c) ? `${num(real(s) / Math.max(0.1, said(s, c)))} times what the report says` : s.test.n > 50 ? 'The report and the readers agree' : '', tone: lie(s, c) ? 'bad' : 'ok', size: 'md' }].filter(x => x.t) as Scene['texts'],
  }
}
/** What readers feel doesn't depend on the test, so it's worked out once and kept. */
const felt: Record<string, number> = {}
const readers = (lib: string, rate: number, k: number) => (felt[`${lib} ${rate} ${k}`] ??= real(run(lab, { ...base, lib, rate, load: 'open', secs: 5 }, 900, [], k + 50).at(-1)!.s))
const base: C = { lib: 'old', load: 'closed', users: 1, rate: 40, clock: 'sent', gaps: 'random', report: 'avg', secs: 30 }
const enough = (s: S, sec: number, t: number) => t - s.from >= sec
const lab: Lab<S, C> = {
  dt: DT, ms: 90, cfg: base,
  controls: [
    { id: 'lib', label: 'Library', kind: 'choice', options: [{ value: 'old', label: 'Old' }, { value: 'new', label: 'New' }] },
    { id: 'load', label: 'How the test sends requests', kind: 'choice', options: Object.entries(NAMES).map(([value, label]) => ({ value, label })) },
    { id: 'users', label: 'Connections in the test', kind: 'number', min: 1, max: 50, when: c => c.load !== 'open' },
    { id: 'clock', label: 'Start the clock when the request', kind: 'choice', options: [{ value: 'sent', label: 'was sent' }, { value: 'due', label: 'was due' }], when: c => c.load === 'paced' },
    { id: 'gaps', label: 'Space the timetable', kind: 'choice', options: [{ value: 'even', label: 'Evenly' }, { value: 'random', label: 'At random' }], when: c => c.load !== 'closed' },
    { id: 'rate', label: 'Readers, and the timetable', kind: 'number', min: 10, max: 150, step: 5, unit: '/s', note: 'A test that sends, waits and sends again ignores this' },
    { id: 'report', label: 'Report the', kind: 'choice', options: [{ value: 'avg', label: 'Average' }, { value: 'p50', label: 'Median' }, { value: 'p99', label: '99th percentile' }, { value: 'max', label: 'Worst' }] },
    { id: 'secs', label: 'Measure for', kind: 'number', min: 5, max: 120, step: 5, unit: 's' },
  ],
  init: (c, rnd) => { const from = 1 + rnd() * 7, s: S = { key: '', from: 0, stop: from, back: from + STALL, freeT: 0, freeL: 0, next: [], due: 0, test: empty(), live: empty(), strip: [], forced: 0, done: false }; begin(s, c, 0); return s },
  step, view,
  actions: [
    { id: 'again', label: 'Measure again', run: s => { s.key = '' } },
    { id: 'stall', label: 'Make the library stop now', tone: 'bad', when: (_s, c) => c.lib === 'new', run: s => { s.forced = 1 } },
  ],
  say: (s, c) => {
    const x = s.strip.at(-1)
    if (!x) return 'Press play. The test and the readers use the same library.'
    if (x[0] && !s.done && c.load !== 'open') return `The library has stopped. The test is waiting for ${c.users === 1 ? 'one answer' : `${c.users} answers`}, so it sends nothing. Readers keep coming.`
    if (x[0]) return 'The library has stopped. Readers keep coming, and they all wait.'
    if (c.lib === 'old' && c.rate >= 95) return 'More readers arrive than the old library can answer, and the queue only grows.'
    if (s.done && lie(s, c)) return `The report says ${ms(said(s, c))}. One reader in a hundred waited over ${ms(real(s))}.`
    return lie(s, c) ? 'The report looks fine. Compare it with what readers felt.' : s.done ? 'The test is over. Its report matches what readers felt.' : 'The test is running.'
  },
  readouts: (s, c) => [{ name: `Report: ${REPORT[c.report].name}`, value: s.test.n ? ms(said(s, c)) : '…', tone: lie(s, c) ? 'warn' : 'plain' }, { name: 'Readers’ 99th percentile', value: s.live.n ? ms(real(s)) : '…', tone: real(s) > 200 ? 'bad' : 'plain' }, { name: 'Slow ones the test saw', value: num(s.test.slow) }, { name: 'Slow ones readers had', value: num(s.live.slow), tone: s.live.slow > 20 ? 'bad' : 'plain' }, { name: 'Test time', value: s.done ? 'finished' : `of ${c.secs} s` }],
  charts: [{ title: 'Slowest answer: the test', unit: ' ms', floor: 100, series: [{ name: 'The test', get: s => Math.max(0, Math.round(s.strip.at(-1)?.[1] ?? 0)) }] }, { title: 'Slowest answer: readers', unit: ' ms', floor: 100, series: [{ name: 'Readers', get: s => Math.max(0, Math.round(s.strip.at(-1)?.[3] ?? 0)) }] }],
  missions: {
    explore: {
      title: 'Reproduce “ten times faster”', say: 'The new library’s page shows this test: one connection sends a request, waits, and sends the next. It reports the **average**. Run it on both libraries, and keep an eye on the readers.',
      tasks: [{ text: 'Measure the old library for 10 seconds', done: h => h.frames.some(f => f.c.lib === 'old' && f.c.report === 'avg' && f.s.test.n > 200 && enough(f.s, 10, f.t)) }, { text: 'Measure an average at least 8 times lower with the new one', done: h => h.c.lib === 'new' && h.c.report === 'avg' && h.s.test.n > 2000 && said(h.s, h.c) < 1.3 }, { text: 'Find a number in the same test that shows the trouble', done: h => h.c.lib === 'new' && h.c.report === 'max' && said(h.s, h.c) > 300 }],
      hints: ['Press play for ten seconds or more, then change the library.', 'Watch the three strips when the library turns red.', 'Change what is reported. One of the four numbers is about 600 ms.'],
      learned: 'The claim is true: the average is ten times lower. In a test of thousands of quick answers, **a few terrible ones disappear**. Readers don’t live in the average.',
      solve: [['wait', 60], ['set', { lib: 'new' }], ['wait', 100], ['set', { report: 'max' }], ['wait', 10]],
    },
    simulate: {
      title: 'Find what the old library can really take', say: 'Mara expects more readers. The page says the old library manages 100 a second at 10 ms each. **Find the highest rate** at which 99 in 100 readers get an answer within 100 ms.',
      setup: { cfg: { rate: 40, secs: 30 } },
      tasks: [{ text: 'See the test still report about 10 ms while readers wait over a second', done: h => h.c.load === 'closed' && h.c.lib === 'old' && h.s.test.n > 200 && said(h.s, h.c) < 15 && real(h.s) > 1000 }, { text: 'Use a test that notices, and see it report over a second too', done: h => h.c.load !== 'closed' && h.c.lib === 'old' && h.s.test.n > 200 && said(h.s, h.c) > 1000 }, { text: 'Finish a 30-second test at 65 a second or more, with a 99th percentile under 100 ms', done: h => h.c.load === 'open' && h.c.lib === 'old' && h.c.report === 'p99' && h.c.rate >= 65 && h.s.done && h.c.secs >= 30 && said(h.s, h.c) < 100 }],
      hints: ['Raise the readers to 120 a second and leave the test as it is.', 'The test sends the next request only after an answer, so it slows down exactly when the library does. Choose one that never waits.', 'Try 70 a second, on a timetable that never waits, and report the 99th percentile.'],
      learned: 'A test that waits for answers can’t overload anything: it slows down to suit the thing it measures. It calls 100 a second fine. Readers don’t slow down, and at 100 a second the queue never empties.',
      solve: [['set', { rate: 120 }], ['wait', 60], ['set', { load: 'open' }], ['wait', 60], ['set', { rate: 65 }], ['set', { report: 'p99' }], ['wait', 152]],
    },
    break: {
      title: 'Hide the stop from a careful-looking test', say: 'This test is honest: it says half a second, and so do the readers. Now **make it lie**. Keep the real rate, keep 30 seconds, keep the 99th percentile. Change only how it sends.',
      setup: { cfg: { lib: 'new', load: 'open', report: 'p99' }, script: [['wait', 60]] },
      tasks: [{ text: 'Use a timetable that waits for answers', done: h => h.c.load === 'paced' }, { text: 'Finish a 30-second test that reports under 10 ms', done: h => h.c.load === 'paced' && h.c.report === 'p99' && h.c.lib === 'new' && h.c.secs >= 30 && h.s.done && said(h.s, h.c) < 10 }, { text: 'Leave at least 10 slow readers for each slow request in the report', done: h => h.c.load !== 'open' && h.c.lib === 'new' && h.s.live.slow > 40 && h.s.live.slow >= 10 * h.s.test.slow }],
      hints: ['Look at the middle strip while the library is stopped. What does the test send?', 'With one connection, one request waits. The others that were due go out later, and their clocks start later.', 'Timetable that waits, 1 connection, clock from when it was sent. Let the 30 seconds finish.'],
      learned: 'The library and the test **coordinated**: when one stopped, so did the other. About 24 requests were due during each stop. One was measured. This is called **coordinated omission**, and very respectable tools do it.',
      solve: [['set', { load: 'paced' }], ['wait', 152]],
    },
    fix: {
      title: 'Count the wait that nobody measured', say: 'Theo suggests a longer test. Try it. Then make the report agree with the readers, while **still using connections that wait for answers**, as most tools must. Then choose a library.',
      setup: { cfg: { lib: 'new', load: 'paced', report: 'p99' }, script: [['wait', 30]] },
      tasks: [{ text: 'Test for twice as long and get the same wrong answer', done: h => h.s.done && h.c.secs >= 60 && h.c.lib === 'new' && h.c.load === 'paced' && said(h.s, h.c) < 10 }, { text: 'Report the readers’ 99th percentile to within a third', done: h => h.c.lib === 'new' && h.c.load === 'paced' && h.c.report === 'p99' && h.s.test.n > 600 && real(h.s) > 200 && Math.abs(said(h.s, h.c) / real(h.s) - 1) < 0.34 }, { text: 'With that test, show a library that keeps 99 in 100 readers under 100 ms', done: h => h.c.load === 'paced' && h.c.clock === 'due' && h.c.report === 'p99' && h.s.test.n > 600 && h.c.rate >= 40 && real(h.s) < 100 && said(h.s, h.c) < 100 }],
      hints: ['Set the time to 60 seconds and let it finish. The share of slow requests is the same in a long test.', 'A request that was due at 12.0 and sent at 12.6 has already waited 0.6 seconds.', 'Start the clock when the request was due. Then measure the old library the same way.'],
      learned: 'Start each clock when the request **should** have been sent. The burst after the stop then carries the waiting it caused. Measured like that, at 40 a second, the slower library is the better one for readers.',
      solve: [['set', { secs: 60 }], ['wait', 302], ['set', { clock: 'due' }], ['wait', 100], ['set', { lib: 'old' }], ['wait', 100]],
    },
  },
  prove: {
    title: 'Design Inkwell’s house benchmark', say: 'Every library will be judged by this test, so it has to find **what 1 reader in 100 waits**, with any library, on quiet days and busy ones. You have **a minute** for each run. The tests compare your report with the readers.',
    start: { lib: 'new', load: 'closed', users: 10, gaps: 'even', report: 'avg', secs: 10 },
    hints: ['Which of the four numbers is about 1 reader in 100?', 'Whatever way you send, the clock must include the time a request spent waiting to be sent.', 'If a steady library still looks too good, look at the spacing. Real readers bunch up, and a bunch makes a queue.'],
    checks: c0 => {
      const go = (lib: string, rate: number, k: number) => { const c = { ...c0, lib, rate }, f = run(lab, c, Math.ceil(c0.secs / DT) + 1, [], k).at(-1)!; return { said: said(f.s, c), real: readers(lib, rate, k) } }
      const judge = (name: string, lib: string, rate: number) => { const r = [1, 2, 3].map(k => go(lib, rate, k)), off = (x: { said: number; real: number }) => Math.max(x.said / x.real, x.real / x.said), w = r.reduce((a, b) => (off(b) > off(a) ? b : a)); return { name, pass: off(w) <= 1.5, got: `The report said ${ms(w.said)}; 1 reader in 100 waited over ${ms(w.real)}`, want: 'within a factor of 1.5, every time' } }
      const a = [1, 2, 3].every(k => go('old', 40, k).said < go('new', 40, k).said)
      return [
        judge('A library that stops', 'new', 40), judge('A steady library', 'old', 40), judge('A steady library, twice the readers', 'old', 80),
        { name: 'The choice at 40 a second', pass: a, got: a ? 'It prefers the old library, and so do readers' : 'It prefers the new library, and readers don’t', want: 'the one readers prefer, in every run' },
        { name: 'Time', pass: c0.secs <= 60, got: `${c0.secs} seconds a run`, want: '60 at most' },
      ]
    },
    answer: { load: 'paced', clock: 'due', gaps: 'random', users: 10, report: 'p99', secs: 60 }, wrong: [{ load: 'paced', clock: 'sent', gaps: 'random', users: 1, report: 'p99', secs: 60 }, { load: 'closed', users: 10, report: 'p99', secs: 60 }, { load: 'paced', clock: 'due', gaps: 'even', users: 10, report: 'p99', secs: 60 }, { load: 'open', gaps: 'random', report: 'avg', secs: 60 }, { load: 'open', gaps: 'random', report: 'p99', secs: 120 }],
    questions: [
      { kind: 'number', ask: 'A test sends 50 requests a second from one connection that waits for answers. The service freezes for 2 seconds. How many requests were due during the freeze?', unit: 'requests', answer: 100, within: 1, right: 'Right. 50 × 2 = 100 were due. A test that starts its clock on sending would record one of them as slow.', wrong: 'Count what the timetable says, not what the connection managed: 50 a second for 2 seconds.' },
      { kind: 'choice', ask: 'Four servers each report a 99th percentile: 80, 90, 85 and 900 ms. What’s the 99th percentile of the whole shop?', options: [{ text: 'About 289 ms, the average of the four', why: 'Percentiles can’t be averaged. This number describes no reader at all.' }, { text: 'You can’t tell from these four numbers', right: true, why: 'Yes. You need the counts behind them. Merge the histograms, then read off the percentile.' }, { text: '900 ms, the worst of the four', why: 'It might be close, if that server gets a good share of readers. If it gets few, it’s far too high.' }] },
      { kind: 'choice', ask: 'Two hundred members of staff use an internal tool. Each asks, reads the answer for a while, then asks again. Which test fits best?', options: [{ text: '200 connections that wait for an answer, then pause, then ask again', right: true, why: 'Yes. Here the crowd is fixed, and people do wait for the tool. A test that waits is the honest one.' }, { text: 'A fixed rate that never waits', why: 'That suits a public site, where new people arrive whatever happens to the others. These 200 can’t become 2,000.' }, { text: 'One connection, as fast as it can', why: 'It never lets two people ask at once.' }] },
      { kind: 'choice', ask: 'A benchmark asks for the same book 100,000 times and reports 0.2 ms. What have you measured?', options: [{ text: 'The best the shop can do for a typical reader', why: 'A typical reader asks for some other book.' }, { text: 'The time to read from the database', why: 'Only the first request did that, if any did.' }, { text: 'The cache, holding one book', right: true, why: 'Yes. Use the real mix of books. Then popular ones hit the cache and the rest don’t.' }] },
    ],
    model: 'Our test sends requests at the shop’s real rate, spaced at random as readers are. Its ten connections do wait for answers, so **each clock starts when the request was due**, not when it was sent. It runs for a minute, which covers several of the library’s stops, and reports the 99th percentile, with the worst beside it.\n\nWith this test the new library shows 1 ms for most requests and about half a second for 1 in 100. The old one keeps 1 in 100 near 40 ms, so at 40 a second we stay with it.\n\nThat could change. Near 100 a second the old library can’t keep up at all. We’ll test again when we pass 60.',
    checklist: ['Says how requests are sent, and why that matches the readers', 'Reports a percentile and the worst, not only an average', 'Says at what rate the choice was made, and when to look again', 'Would tell a colleague enough to repeat it'],
    compare: { head: ['Way to test', 'Good for', 'Watch out for'], rows: [['Send, wait, send again', 'The highest throughput; a fixed group of users', 'Says nothing about waiting. Slows down when the system does'], ['Timetable, clock from sending', 'Nothing that the next row doesn’t do better', 'Leaves out the worst waits and looks careful'], ['Timetable, clock from the due time', 'Real rates with ordinary connections', 'Needs a tool that supports it'], ['Never wait for answers', 'Public sites, where strangers keep arriving', 'Needs many connections, or a strong test machine']] },
  },
}
export default lab
