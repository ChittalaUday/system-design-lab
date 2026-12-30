import { clamp, num, poisson, run, sum, type Lab, type Rnd } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// Checkout: 200 readers a second, 60 workers, 0.1 s of its own work for each page. Every page also asks Reviews for stars.
// A healthy call almost always answers inside that 0.1 s. Its slow tail: the chance of taking longer than t is e^(-t / 0.06 s).
// 1 healthy call in 100 fails anyway. A hanging call answers after 8 s, or fails at the timeout, whichever is sooner.
// The worker is held for all of that time. Readers in the queue give up after 5 s.
// The breaker counts answers from the last 5 s, needs 20 of them, and lets a few trial calls through after its wait.
const RATE = 200, WORKERS = 60, OWN = 0.1, HANG = 8, PATIENCE = 5, WIN = 50, MIN = 20, SEC = 10
type C = { timeout: number; back: boolean; breaker: boolean; trip: number; wait: number; trials: number }
interface Job { at: number; end: number; n: number; call: 'ok' | 'fail' | 'skip'; gen: number; hung: boolean }
interface Tick { stars: number; bare: number; lost: number; came: number; calls: number; wait: [number, number][] }
interface S { t: number; bad: 'no' | 'all' | 'half'; until: number; since: number; q: { at: number; n: number }[]; run: Job[]; win: [number, number][]; st: 'closed' | 'open' | 'trial'; at: number; sent: number; good: number; gen: number; opens: number; hist: Tick[]; done: number; lost: number; sick: number }
const busy = (s: S) => sum(s.run.map(r => r.n)), stuck = (s: S) => sum(s.run.filter(r => r.hung).map(r => r.n)), queue = (s: S) => sum(s.q.map(q => q.n))
const share = (s: S) => { const ok = sum(s.win.map(w => w[0])), no = sum(s.win.map(w => w[1])); return ok + no ? no / (ok + no) : 0 }
const last = (s: S, k: 'stars' | 'bare' | 'lost' | 'came' | 'calls') => sum(s.hist.slice(-SEC).map(h => h[k]))
const slow = (s: S) => { const l = s.hist.slice(-SEC).flatMap(h => h.wait).sort((a, b) => a[0] - b[0]), n = sum(l.map(x => x[1])); let a = 0; for (const [w, k] of l) if ((a += k) >= n * 0.99) return w; return s.q.length ? s.t - s.q[0].at : 0 }
const some = (n: number, p: number, rnd: Rnd) => { let k = 0; for (let i = 0; i < n; i++) if (rnd() < p) k++; return k }

function open(s: S, t: number) { s.st = 'open'; s.at = t; s.opens++; s.gen++; s.win = [] }
function step(s: S, c: C, rnd: Rnd, t: number) {
  s.t = t; const h: Tick = { stars: 0, bare: 0, lost: 0, came: poisson(RATE / SEC, rnd), calls: 0, wait: [] }
  if (s.bad !== 'no' && s.until && t >= s.until) { s.bad = 'no'; s.since = t }
  let ok = 0, no = 0
  for (const r of s.run) if (r.end <= t + 1e-6) {
    if (r.call === 'ok') h.stars += r.n; else if (c.back) h.bare += r.n; else h.lost += r.n
    h.wait.push([+(r.end - r.at).toFixed(2), r.n])
    if (r.call === 'skip' || r.gen !== s.gen) continue // answers from before the breaker last changed don't count
    if (s.st === 'trial') { if (r.call === 'fail') s.good = -1e9; else s.good += r.n } else if (r.call === 'ok') ok += r.n; else no += r.n
  }
  s.run = s.run.filter(r => r.end > t + 1e-6)
  if (!c.breaker && s.st !== 'closed') { s.st = 'closed'; s.gen++ }
  if (s.st === 'closed') { s.win = [...s.win.slice(1 - WIN), [ok, no]]; if (c.breaker && sum(s.win.map(w => w[0] + w[1])) >= MIN && share(s) * 100 >= c.trip) open(s, t) }
  else if (s.st === 'trial') { if (s.good < 0) open(s, t); else if (s.good >= c.trials) { s.st = 'closed'; s.gen++; s.win = [] } }
  if (s.st === 'open' && t - s.at >= c.wait - 1e-6) { s.st = 'trial'; s.gen++; s.sent = 0; s.good = 0 }
  if (h.came) s.q.push({ at: t, n: h.came })
  const gone = s.q.filter(q => t - q.at >= PATIENCE); s.q = s.q.filter(q => t - q.at < PATIENCE); h.lost += sum(gone.map(q => q.n)); h.wait.push(...gone.map((q): [number, number] => [PATIENCE, q.n]))
  for (let free = WORKERS - busy(s); free > 0 && s.q.length;) {
    const q = s.q[0], n = Math.min(free, q.n); free -= n; q.n -= n; if (!q.n) s.q.shift()
    const call = s.st === 'closed' ? n : s.st === 'trial' ? Math.min(n, c.trials - s.sent) : 0; if (s.st === 'trial') s.sent += call
    const hang = s.bad === 'all' ? call : s.bad === 'half' ? some(call, 0.5, rnd) : 0, err = some(call - hang, 0.01, rnd), late = some(call - hang - err, Math.exp(-c.timeout / 0.06), rnd), job = { at: q.at, gen: s.gen, hung: false }
    h.calls += call; if (s.bad !== 'no') s.sick += call
    const put = (k: number, more: number, call: Job['call'], hung = false) => { if (k) s.run.push({ ...job, n: k, end: +(t + OWN + more).toFixed(3), call, hung }) }
    put(n - call, 0, 'skip'); put(call - hang - err - late, 0, 'ok'); put(err, 0, 'fail'); put(late, c.timeout, 'fail'); put(hang, Math.min(c.timeout, HANG), c.timeout >= HANG ? 'ok' : 'fail', true)
  }
  s.done += h.stars + h.bare; s.lost += h.lost; s.hist = [...s.hist.slice(1 - SEC), h]
}

const NAME = { closed: 'Closed', open: 'Open', trial: 'Half-open' }
function view(s: S, c: C): Scene {
  const held = stuck(s), work = busy(s) - held, q = queue(s), on = c.breaker, cut = on && s.st === 'open', ill = s.bad !== 'no'
  const tone: Tone = !on ? 'dim' : s.st === 'closed' ? 'ok' : s.st === 'open' ? 'bad' : 'warn'
  return {
    h: 450,
    nodes: [
      { id: 'u', kind: 'users', x: 70, y: 80, name: 'Readers', sub: `${RATE}/s` }, { id: 'w', kind: 'server', x: 260, y: 80, name: 'Checkout', sub: q > 40 ? `${num(q)} waiting` : `${busy(s)} of ${WORKERS} busy`, stack: Math.min(9, Math.ceil(q / 100)), fill: busy(s) / WORKERS, tone: held >= WORKERS * 0.9 ? 'bad' : held > WORKERS / 2 ? 'warn' : 'plain' },
      { id: 'b', kind: 'lock', x: 450, y: 80, name: 'Breaker', tone, sub: !on ? 'none fitted' : s.st === 'open' ? `open, ${Math.max(0, Math.ceil(c.wait - (s.t - s.at)))} s to go` : s.st === 'trial' ? `half-open, ${s.sent} of ${c.trials} sent` : 'closed' },
      { id: 'r', kind: 'db', x: 640, y: 80, name: 'Reviews', sub: s.bad === 'all' ? 'every call hangs' : s.bad === 'half' ? 'half the calls hang' : 'healthy', tone: ill ? 'bad' : 'plain' },
    ],
    links: [{ from: 'u', to: 'w', flow: 1.5 }, { from: 'w', to: 'b', flow: cut ? 0 : 1.2, tone: held > 30 ? 'warn' : undefined }, { from: 'b', to: 'r', flow: clamp(last(s, 'calls') / 80, 0, 2), cut, tone: ill ? 'warn' : undefined }],
    grids: [
      { id: 'pool', x: 40, y: 205, cols: 20, size: 21, title: 'Checkout’s 60 workers', cells: Array.from({ length: WORKERS }, (_, i) => i < held ? { tone: 'bad', solid: true } : i < held + work ? { tone: 'ok' } : { tone: 'plain' }) },
      { id: 'win', x: 40, y: 330, cols: WIN, wide: 12.8, size: 34, title: `What the breaker has heard in the last 5 seconds${on ? '' : ' (it isn’t fitted)'}`, cells: Array.from({ length: WIN }, (_, i) => { const w = s.win[i - WIN + s.win.length], n = w ? w[0] + w[1] : 0; return !n || !on ? { tone: 'dim' } : { tone: w[1] / n >= 0.5 ? 'bad' : w[1] ? 'warn' : 'ok', solid: w[1] / n >= 0.5 } }) },
    ],
    bars: [{ id: 'out', x: 490, y: 205, w: 200, max: 260, title: 'Pages in the last second', items: [{ name: 'With stars', v: last(s, 'stars'), tone: 'ok' }, { name: 'Without', v: last(s, 'bare'), tone: 'warn' }, { name: 'Failed', v: last(s, 'lost'), tone: 'bad' }] }],
    texts: [{ id: 'k1', x: 40, y: 288, t: 'Solid red: stuck waiting for stars. Green: working. Empty: free.' }, { id: 'k2', x: 40, y: 386, t: !on ? 'With no breaker, nothing adds these up.' : s.st === 'closed' ? `${Math.round(share(s) * 100)} in 100 calls failed. It opens at ${c.trip}.` : s.st === 'open' ? 'Open: no calls are made, so there is nothing to hear.' : `Half-open: ${c.trials} trial ${c.trials > 1 ? 'calls decide' : 'call decides'} what happens next.`, size: 'md', tone: on && s.st !== 'closed' ? tone : undefined }],
  }
}
const ail = (bad: S['bad'], secs = 0) => (s: S) => { s.bad = bad; s.since = s.t; s.until = secs ? s.t + secs : 0 }
const good = (s: S) => queue(s) > 100 ? 0 : 1 - last(s, 'lost') / Math.max(1, last(s, 'came'))
const fit: Partial<C> = { timeout: 0.5, back: true, breaker: true, trip: 40, wait: 5, trials: 5 }
const lab: Lab<S, C> = {
  dt: 0.1, ms: 110,
  cfg: { timeout: 10, back: false, breaker: false, trip: 40, wait: 5, trials: 5 },
  controls: [
    { id: 'timeout', label: 'Give up on Reviews after', kind: 'number', min: 0.1, max: 10, step: 0.1, unit: 's' },
    { id: 'back', label: 'Show the page without stars if need be', kind: 'toggle', note: 'Otherwise the reader gets an error' },
    { id: 'breaker', label: 'Fit a circuit breaker', kind: 'toggle' },
    { id: 'trip', label: 'Open when this many calls fail', kind: 'number', min: 5, max: 100, step: 5, unit: '%', when: c => c.breaker },
    { id: 'wait', label: 'Stay open for', kind: 'number', min: 1, max: 60, unit: 's', when: c => c.breaker },
    { id: 'trials', label: 'Trial calls before closing', kind: 'number', min: 1, max: 30, note: 'All must succeed, or it opens again', when: c => c.breaker },
  ],
  init: () => ({ t: 0, bad: 'no', until: 0, since: 0, q: [], run: [], win: [], st: 'closed', at: 0, sent: 0, good: 0, gen: 0, opens: 0, hist: [], done: 0, lost: 0, sick: 0 }),
  step, view,
  actions: [
    { id: 'slow', label: 'Make Reviews hang', tone: 'bad', when: s => s.bad !== 'all', run: ail('all') },
    { id: 'half', label: 'Make half the calls hang', tone: 'bad', when: s => s.bad !== 'half', run: ail('half') },
    { id: 'blip', label: 'Hang for one second', tone: 'bad', when: s => s.bad === 'no', run: ail('all', 1) },
    { id: 'mend', label: 'Mend Reviews', tone: 'ok', when: s => s.bad !== 'no', run: ail('no') },
  ],
  say: (s, c) => {
    if (stuck(s) >= WORKERS * 0.9) return `Checkout is frozen. ${stuck(s)} of its ${WORKERS} workers are waiting for stars, and nobody can pay.`
    if (c.breaker && s.st === 'open') return `The breaker is open. Checkout doesn’t ask for stars, so ${c.back ? 'pages go out without them' : 'every page shows an error at once'}.`
    if (c.breaker && s.st === 'trial') return 'Half-open: a few real calls are finding out whether Reviews is well again.'
    if (queue(s) > 40) return `${num(queue(s))} readers are queuing for a free worker.`
    return s.bad !== 'no' ? stuck(s) ? `Reviews is in trouble. ${stuck(s)} workers are waiting on it.` : 'Reviews is in trouble. The next calls to it will hang.' : 'All is well: pages go out with their stars.'
  },
  readouts: (s, c) => [{ name: 'Breaker', value: c.breaker ? NAME[s.st] : 'None', tone: !c.breaker ? 'dim' : s.st === 'closed' ? 'ok' : s.st === 'open' ? 'bad' : 'warn' }, { name: 'Times it opened', value: String(s.opens) }, { name: 'Slowest 1 in 100', value: `${num(slow(s), 1)} s`, tone: slow(s) > 1 ? 'bad' : 'plain' }, { name: 'Readers lost', value: num(s.lost), tone: s.lost > 100 ? 'bad' : 'plain' }, { name: 'Calls to a sick Reviews', value: num(s.sick) }],
  charts: [
    { title: 'Workers stuck on stars', floor: 60, limit: { value: WORKERS, label: 'all of them' }, series: [{ name: 'Stuck', get: stuck }] },
    { title: 'Pages a second', floor: 250, series: [{ name: 'Served', get: s => last(s, 'stars') + last(s, 'bare') }, { name: 'Failed', get: s => last(s, 'lost') }] },
  ],
  missions: {
    explore: {
      title: 'Meet the three states', say: 'A circuit breaker sits between checkout and the review service and counts failed calls. **Make Reviews hang** and watch what the breaker does. Then mend it.',
      setup: { cfg: fit, script: [['wait', 20]] },
      tasks: [{ text: 'Make the breaker open', done: h => h.s.st === 'open' }, { text: 'See it try again and give up: it opens a second time', done: h => h.s.opens >= 2 }, { text: 'Mend Reviews and get the breaker to close', done: h => h.used('mend') > 0 && h.s.bad === 'no' && h.s.st === 'closed' && h.ever(s => s.st === 'open') }],
      hints: ['Use Make Reviews hang, then press play.', 'While it’s open, a countdown runs. At zero it lets a few trial calls through.', 'Wait for the second opening before you mend it. Then let the countdown finish once more.'],
      learned: '**Closed**: calls go through and are counted. **Open**: no calls at all. **Half-open**: a few trial calls decide which of the two comes next.',
      solve: [['do', 'slow'], ['wait', 90], ['do', 'mend'], ['wait', 65]],
    },
    simulate: {
      title: 'Set the trip point', say: 'Reviews has a one-second hiccup most days, when it restarts. That shouldn’t cost anyone their stars. But when **half its calls hang for good**, the breaker has to open. Find a setting that tells them apart.',
      setup: { cfg: { ...fit, trip: 5 }, script: [['wait', 20]] },
      tasks: [{ text: 'See the breaker open for a mere hiccup', done: h => h.used('blip') > 0 && h.used('half') + h.used('slow') === 0 && h.s.opens > 0 }, { text: 'Ride out a hiccup with the breaker closed for 8 seconds', done: h => { const F = h.frames, i = F.findLastIndex((f, k) => k > 0 && f.s.bad === 'all' && f.s.until > 0 && F[k - 1].s.bad === 'no'); return h.c.breaker && i > 0 && h.s.t - F[i].t >= 8 && F.slice(i).every(f => f.s.st === 'closed' && f.c.breaker) } }, { text: 'Then have it open within 4 seconds of half the calls hanging', done: h => { const F = h.frames, i = F.findLastIndex((f, k) => k > 0 && f.s.bad === 'half' && F[k - 1].s.bad !== 'half'), o = F.findIndex((f, k) => k > i && f.s.st === 'open'); return i > 0 && F[i].s.st === 'closed' && o > 0 && F[o].t - F[i].t <= 4 && F.slice(i, o).every(f => f.c.trip === F[i].c.trip) && F[i].c.trip > 5 } }],
      hints: ['At 5% almost anything opens it. Try Hang for one second.', 'A hiccup spoils one second out of the five it counts. How large a share is that?', 'Try 30%. It’s above a hiccup, and below the half that fails in real trouble.'],
      learned: 'The threshold separates “a bad moment” from “a bad state”. Too low and the breaker causes outages of its own. Too high and it never helps.',
      solve: [['do', 'blip'], ['wait', 75], ['set', { trip: 30 }], ['do', 'blip'], ['wait', 85], ['do', 'half'], ['wait', 45]],
    },
    break: {
      title: 'Let the stars stop the shop', say: 'This is the shop as it was: checkout asks for stars and waits as long as it takes. **Make Reviews hang.** Then try the first thing everyone tries, a timeout of one second.',
      setup: { script: [['wait', 20]] },
      tasks: [{ text: 'Get every worker stuck waiting for stars', done: h => h.ever(s => stuck(s) >= WORKERS) }, { text: 'Lose 500 readers', done: h => h.s.lost - h.frames[0].s.lost >= 500 }, { text: 'Set a timeout of 1 second and see checkout still losing readers 10 seconds later', done: h => !h.c.breaker && h.c.timeout === 1 && h.s.bad === 'all' && h.held(100, (s, c) => c.timeout === 1 && s.bad === 'all') && last(h.s, 'lost') > 20 }],
      hints: ['How long does a worker stay busy when a call takes 8 seconds?', 'Leave it running for ten seconds or so. Readers give up after five.', 'Change Give up on Reviews after to 1 and keep playing. 200 readers a second, each holding a worker for a second, need 200 workers.'],
      learned: 'Reviews didn’t break checkout by failing. It broke it by being **slow**: each waiting call held a worker, and there are only 60. A timeout shortens the wait, but every reader still pays it.',
      solve: [['do', 'slow'], ['wait', 80], ['set', { timeout: 1 }], ['wait', 110]],
    },
    fix: {
      title: 'Sell books without stars', say: 'Same shop, and Reviews is about to hang again. Nobody needs stars to pay. **Keep checkout running** through the trouble, and bring the stars back soon after it ends.',
      setup: { cfg: { timeout: 1 }, script: [['wait', 20]] },
      tasks: [{ text: 'With Reviews hanging, serve 95% of checkouts for 10 seconds', done: h => h.held(100, s => s.bad === 'all' && good(s) >= 0.95) }, { text: 'Keep 99 in 100 readers under 1 second while it hangs', done: h => h.held(60, s => s.bad === 'all' && slow(s) < 1 && good(s) >= 0.95) }, { text: 'Mend Reviews and have stars on 9 pages in 10 within 12 seconds', done: h => { const F = h.frames, i = F.findLastIndex((f, k) => k > 0 && f.s.bad === 'no' && F[k - 1].s.bad === 'all'); return i > 0 && h.s.t - F[i].t <= 12 && last(h.s, 'stars') > 0.9 * last(h.s, 'came') } }],
      hints: ['A fallback makes a failed call harmless, but the reader still waits for the timeout. What stops the calls being made at all?', 'You need all three: a short timeout, a page that works without stars, and the breaker.', 'Try 0.5 seconds, both switches on, open at 30%, stay open for 5 seconds.'],
      learned: 'The three parts do different jobs. The **timeout** notices trouble, the **breaker** stops asking, and the **fallback** gives the reader something useful anyway.',
      solve: [['set', { timeout: 0.5 }], ['set', { back: true }], ['set', { breaker: true }], ['set', { trip: 30 }], ['do', 'slow'], ['wait', 150], ['do', 'mend'], ['wait', 90]],
    },
  },
  prove: {
    title: 'Protect checkout for the sale', say: 'Set the timeout, the fallback and the breaker for checkout. The tests run a normal minute, a hiccup, a full hang and a half hang, and count **how hard you lean on Reviews while it’s ill**.',
    start: { timeout: 1 }, hints: ['Begin with the design that survives the full hang.', 'A short timeout helps, but healthy calls sometimes need 0.2 seconds. Look at the normal minute.', 'Half of the calls hang in one test, so the breaker must open below 50%. If it closes too easily, look at the trial calls.'],
    checks: c => {
      const K = [1, 2], go = (n: number, script: [number, string][], k: number) => run(lab, c, n, script, k), at = (f: { s: S }[], i: number) => f[Math.min(i, f.length - 1)].s
      const calm = Math.min(...K.map(k => { const f = go(400, [], k); return sum(f.map(x => x.s.hist.at(-1)?.stars ?? 0)) / Math.max(1, f.at(-1)!.s.done + f.at(-1)!.s.lost) }))
      const hang = K.map(k => go(k === 1 ? 620 : 670, [[20, 'slow'], [k === 1 ? 420 : 470, 'mend']], k)), half = K.map(k => go(420, [[20, 'half']], k)), rate = (f: { s: S }[]) => { const a = at(f, 20), b = at(f, 420); return (b.done - a.done) / Math.max(1, b.done - a.done + b.lost - a.lost) }
      const blip = Math.max(...K.map(k => go(200, [[50, 'blip']], k).at(-1)!.s.opens)), full = Math.min(...hang.map(rate)), part = Math.min(...half.map(rate)), sick = Math.max(...hang.map(f => f.at(-1)!.s.sick))
      const fooled = Math.max(...half.map(f => f.filter((x, i) => i > 0 && x.s.st === 'closed' && f[i - 1].s.st === 'trial').length))
      const back = Math.max(...hang.map((f, h) => { const m = h ? 470 : 420, i = f.findIndex((x, j) => j > m + 5 && last(x.s, 'stars') > 0.9 * last(x.s, 'came')); return i < 0 ? 99 : (i - m) / SEC }))
      return [
        { name: 'A normal minute', pass: calm >= 0.97, got: `${num(calm * 100, 1)}% of pages had their stars`, want: '97% or more' },
        { name: 'A one-second hiccup', pass: blip === 0 && calm >= 0.9, got: blip ? `The breaker opened ${blip} time${blip > 1 ? 's' : ''}` : 'The breaker stayed closed', want: 'no opening' },
        { name: 'Reviews hangs for 40 seconds', pass: full >= 0.95, got: `${num(full * 100)}% of readers could pay`, want: '95% or more' },
        { name: 'Half the calls hang', pass: part >= 0.95 && fooled <= 1, got: `${num(part * 100)}% of readers could pay${fooled ? `, and the breaker closed too soon ${fooled} time${fooled > 1 ? 's' : ''}` : ''}`, want: '95% or more, with one false recovery at most' },
        { name: 'Pressure on a sick service', pass: sick <= 400, got: `${num(sick)} calls in 45 seconds`, want: '400 at most' },
        { name: 'After the mend', pass: back <= 12, got: back > 20 ? 'Stars didn’t come back in 20 seconds' : `Stars back after ${num(back, 1)} seconds`, want: '12 seconds at most' },
      ]
    },
    answer: { ...fit, trip: 30, wait: 6 }, wrong: [{ timeout: 0.3, back: true }, { ...fit, trip: 60 }, { ...fit, trip: 10 }, { ...fit, trip: 30, back: false }, { ...fit, trip: 30, wait: 30 }, { ...fit, trip: 30, timeout: 10 }, { ...fit, trip: 30, timeout: 0.1 }, { ...fit, trip: 30, wait: 1, trials: 30 }, { ...fit, trip: 30, trials: 1 }],
    questions: [
      { kind: 'number', ask: 'A service has 50 workers and gets 100 requests a second. A call it depends on now takes 2 seconds before timing out. How many workers would it need to keep up with the waiting alone?', unit: 'workers', answer: 200, within: 0, right: 'Right. 100 a second × 2 seconds each is 200 busy at once, and it has 50.', wrong: 'Multiply how many arrive each second by how long each one holds a worker.' },
      { kind: 'choice', ask: 'The card provider’s calls start to time out and the breaker opens. What should checkout do for the reader?', options: [{ text: 'Mark the order as paid and carry on', why: 'Stars can be left out. Payment can’t. That fallback gives books away.' }, { text: 'Keep the basket and say that payment is unavailable for a few minutes', right: true, why: 'Yes. A fallback has to be honest. When nothing can stand in for the real answer, fail quickly and lose nothing.' }, { text: 'Retry until it works', why: 'That’s what the breaker is stopping. Retries hold workers and push a struggling provider harder.' }] },
      { kind: 'choice', ask: 'A breaker opens and closes every few seconds all afternoon. The dependency fails 4 calls in 10. What would you change first?', options: [{ text: 'Ask for more successful trial calls before it closes', right: true, why: 'Yes. One trial call gets lucky 6 times in 10. Ten in a row would succeed less than once in 100.' }, { text: 'Make the wait before half-open shorter', why: 'It would then guess more often, and flap faster.' }, { text: 'Raise the threshold above 40%', why: 'It would stay closed, and 4 readers in 10 would wait for the timeout.' }] },
      { kind: 'order', ask: 'Put the life of a breaker in order, starting from a healthy day.', items: ['Closed: calls pass and results are counted', 'Too many fail, so it opens', 'Calls are refused at once while a timer runs', 'Half-open: a few trial calls go through', 'They succeed, so it closes'], right: 'Right. If a trial call had failed, it would have gone back to open.', wrong: 'It must open before it can be half-open, and trial calls come after the timer.' },
    ],
    model: 'Checkout waits half a second for stars and no longer. If a call fails, the page goes out without them.\n\nThe breaker opens when 30% of calls in five seconds have failed. It stays open for six seconds, then sends five trial calls. A hiccup of one second doesn’t open it, and half the calls hanging does.\n\n**What it costs:** for up to about seven seconds after Reviews recovers, readers see no stars. We raise an alarm whenever the breaker opens, because the shop will look fine and somebody still has to mend Reviews.',
    checklist: ['Says what the reader sees while the breaker is open', 'Has a timeout, and says why that number', 'Says which failures should not open it', 'Tells somebody when it opens'],
    compare: { head: ['Safeguard', 'Good for', 'Watch out for'], rows: [['Timeout', 'Every remote call, always', 'Each caller still waits the full time'], ['Retry', 'A single dropped request', 'Multiplies the load when a service is ill'], ['Circuit breaker', 'Trouble that lasts longer than a moment', 'Needs tuning; can open when it shouldn’t'], ['Separate worker pools', 'Keeping one slow call from using every worker', 'Workers sit idle in each pool'], ['Fallback', 'Extras such as stars and suggestions', 'Must be honest: never for money']] },
  },
}
export default lab
