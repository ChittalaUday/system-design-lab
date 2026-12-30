import { num, pct, poisson, run, sum, type Frame, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// The phone's home screen needs 14 answers in three steps: 1, then 5 that depend on it, then 8. A phone round trip takes
// 150 ms, and a phone sends at most 6 calls at once, so 14 separate calls take 4 round trips (1, 5, 6 and 2 calls).
// A service answers in 20 ms plus a random extra of 30 ms on average; a slow one takes 3 s more.
// Each gateway server has one core and room for 150 open requests. A request costs 1 ms of core time to check and pass
// on; a combined screen adds 0.15 ms for each call inside; refusing one costs 0.1 ms. After 3 s in the queue people leave.
// The website makes 600 calls a second to any service except Reviews. Partners make 300 to Price and Stock.
// For separate calls, a screen's wait is taken as four times the gateway's wait at the moment it opens.
const H = 0.1, RTT = 0.15, ROOM = 150, LEAVE = 3, WEB = 600, PART = 300, RUSH = 4000, SLOW = 3, REVIEWS = 8, STEPS = [[0], [1, 2, 3, 4, 5], [6, 7, 8, 9, 10, 11, 12, 13]], ROUNDS = [[0], [1, 2, 3, 4, 5], [6, 7, 8, 9, 10, 11], [12, 13]]
const NAMES = ['Reader', 'Basket', 'Points', 'Chart', 'New books', 'For you', 'Price', 'Stock', 'Reviews', 'Covers', 'Offers', 'Orders', 'Events', 'Notices']
type C = { phones: number; combine: string; servers: number; cut: number; miss: string; cap: number; split: boolean }
type Q = [kind: 'screen' | 'call' | 'web' | 'part', n: number, at: number]
interface Tick { times: number[]; net: number; wait: number; svc: number; gap: number; fail: number; shown: number; web: number; cpu: number[]; refused: number }
interface S { t: number; q: Q[][]; rel: number[][]; used: number[]; soon: number[]; tokens: number; slow: { i: number; until: number }; rush: number; down: number; failed: number; gaps: number; shown: number; refused: number; hist: Tick[] }
const recent = (s: S) => s.hist.slice(-10)
const p95 = (s: S) => pct(recent(s).flatMap(h => h.times), 0.95) * 1000
const webWait = (s: S) => Math.max(0, ...recent(s).map(h => h.web))
const cpu = (s: S, g: number) => { const h = recent(s); return sum(h.map(x => x.cpu[g])) / Math.max(1, h.length) }
const servers = (c: C, g: number) => (g === 0 ? c.servers : c.split ? 1 : 0)
const total = (c: C) => c.servers + (c.split ? 2 : 0)
const up = (s: S, c: C, g: number) => servers(c, g) - (g === 0 && s.t < s.down ? 1 : 0)
const ms = (v: number) => v < 1000 ? `${num(v)} ms` : `${num(v / 1000, 1)} s`

function step(s: S, c: C, rnd: () => number, t: number) {
  s.t = t
  const from = t - H, late = t < s.slow.until ? s.slow.i : -1, cut = c.cut / 1000, h: Tick = { times: [], net: 0, wait: 0, svc: 0, gap: 0, fail: 0, shown: 0, web: 0, cpu: [0, 0, 0], refused: 0 }
  const call = (i: number): [number, boolean] => { const x = 0.02 - 0.03 * Math.log(1 - rnd()) + (i === late ? SLOW : 0); return x > cut ? [cut, true] : [x, false] }
  const together = (steps: number[][], oneByOne = false): [number, boolean] => { let time = 0, miss = false; for (const g of steps) { let m = 0; for (const i of g) { const [x, bad] = call(i); m = oneByOne ? m + x : Math.max(m, x); miss ||= bad } time += m } return [time, miss] }
  const seen = (net: number, wait: number, svc: number, miss: boolean) => { h.times.push(net + wait + svc); h.net += net; h.wait += wait; h.svc += svc; if (miss && c.miss === 'fail') h.fail++; else { h.shown++; if (miss) h.gap++ } }
  const gone = (n: number) => { h.fail += n; for (let i = 0; i < Math.min(n, 40); i++) h.times.push(LEAVE + RTT) }
  if (!c.split) for (const g of [1, 2]) { s.q[0].push(...s.q[g]); s.q[g] = []; s.used[g] = 0; s.rel[g] = [] }
  const budget = [0, 1, 2].map(g => up(s, c, g) * H), G = (g: number) => (c.split ? g : 0)
  // Who turns up in this tick.
  const screens = poisson(c.phones * H, rnd), head = s.q[0][0], wait = head ? from - head[2] : 0
  if (c.combine === 'none') {
    for (let i = 0; i < screens; i++) { if (wait >= LEAVE - H) { gone(1); continue } const [x, bad] = together(ROUNDS); seen(4 * RTT, 4 * wait, x, bad) }
    ROUNDS.forEach((r, k) => { s.soon[k * 2] = (s.soon[k * 2] ?? 0) + r.length * screens })
  } else if (screens) s.q[0].push(['screen', screens, from])
  const calls = s.soon.shift() ?? 0; if (calls) s.q[0].push(['call', calls, from])
  s.q[G(1)].push(['web', poisson(WEB * H, rnd), from])
  let ask = poisson((t < s.rush ? RUSH : PART) * H, rnd)
  if (c.cap) { s.tokens = Math.min(c.cap, s.tokens + c.cap * H); const ok = Math.min(ask, Math.floor(s.tokens)); s.tokens -= ok; h.refused = ask - ok; budget[G(2)] -= h.refused * 0.0001; ask = ok }
  s.q[G(2)].push(['part', ask, from])
  for (const g of c.split ? [0, 1, 2] : [0]) {
    s.used[g] -= s.rel[g].shift() ?? 0
    const all = budget[g], room = up(s, c, g) * ROOM, q = s.q[g]
    while (q.length && budget[g] > 0 && s.used[g] < room) {
      const e = q[0]; if (!e[1]) { q.shift(); continue }
      e[1]--; const w = Math.max(0, from - e[2])
      let hold = 0
      if (e[0] === 'screen') { const [x, bad] = c.combine === 'seq' ? together(STEPS, true) : together(STEPS); hold = x; budget[g] -= 0.001 + 14 * 0.00015; seen(RTT, w, x, bad) }
      else { const i = e[0] === 'web' ? (x => x >= REVIEWS ? x + 1 : x)(Math.floor(rnd() * 13)) : e[0] === 'part' ? 6 + Math.floor(rnd() * 2) : Math.floor(rnd() * 14); hold = call(i)[0]; budget[g] -= 0.001; if (e[0] === 'web') h.web = Math.max(h.web, w) }
      const k = Math.min(59, Math.max(0, Math.ceil(hold / H) - 1)); for (let i = s.rel[g].length; i <= k; i++) s.rel[g].push(0); s.rel[g][k]++; s.used[g]++
    }
    for (const e of q) if (from - e[2] >= LEAVE) { if (e[0] === 'screen') gone(e[1]); if (e[0] === 'web') h.web = LEAVE; e[1] = 0 }
    const old = q.find(e => e[0] === 'web' && e[1]); if (old) h.web = Math.max(h.web, from - old[2])
    s.q[g] = q.filter(e => e[1] > 0)
    h.cpu[g] = all > 0 ? Math.min(1, Math.max(0, (up(s, c, g) * H - Math.max(0, budget[g])) / (up(s, c, g) * H))) : 1
  }
  s.failed += h.fail; s.gaps += h.gap; s.shown += h.shown; s.refused += h.refused
  s.hist = [...s.hist.slice(-9), h]
}
const waiting = (s: S, g: number) => sum(s.q[g].map(e => e[1]))

function view(s: S, c: C): Scene {
  const gate = (g: number, y: number, name: string) => { const busy = cpu(s, g), n = up(s, c, g), full = s.used[g] / Math.max(1, n * ROOM), w = waiting(s, g), tone: Tone = w > 30 ? 'bad' : busy > 0.85 || full > 0.85 ? 'warn' : 'plain'; return { id: 'g' + g, kind: 'lb' as const, x: 290, y, name, sub: n < 1 ? 'no server left' : w > 30 ? `${num(w)} waiting` : full > 0.85 ? 'no room left' : `${n} server${n === 1 ? '' : 's'}, ${Math.round(busy * 100)}% busy`, fill: Math.max(busy, Math.min(1, full)), stack: Math.min(9, Math.ceil(w / 60)), tone, off: n < 1 } }
  const late = s.t < s.slow.until ? s.slow.i : -1, rush = s.t < s.rush, h = recent(s), n = Math.max(1, sum(h.map(x => x.times.length))), part = (k: 'net' | 'wait' | 'svc') => (sum(h.map(x => x[k])) / n) * 1000, p = p95(s), wait = webWait(s)
  const cells: SCell[] = NAMES.map((t, i) => ({ t, tone: i === late ? 'bad' : i === 0 ? 'info' : i < 6 ? 'ok' : 'plain', act: `slow:${i}` })), top = Math.max(600, part('net'), part('wait'), part('svc'))
  return {
    nodes: [
      { id: 'ph', kind: 'phone', x: 70, y: 75, name: 'Phones', sub: `${num(c.phones)} screens/s` }, { id: 'web', kind: 'laptop', x: 70, y: 225, name: 'Website', sub: wait > 0.3 ? `waits ${ms(wait * 1000)}` : `${WEB} calls/s`, tone: wait > 0.3 ? 'bad' : 'plain' }, { id: 'pa', kind: 'box', x: 70, y: 375, name: 'Partners', sub: `${num(rush ? RUSH : PART)} calls/s`, tone: rush ? 'warn' : 'plain' },
      ...(c.split ? [gate(0, 75, 'Phone gateway'), gate(1, 225, 'Web gateway'), gate(2, 375, 'Partner gateway')] : [gate(0, 225, 'Gateway')]),
    ],
    links: [{ from: 'ph', to: 'g0', flow: c.combine === 'none' ? 3 : 0.8, label: c.combine === 'none' ? '14 calls' : '1 call', tone: c.combine === 'none' ? 'warn' : undefined }, { from: 'web', to: c.split ? 'g1' : 'g0', flow: 1 }, { from: 'pa', to: c.split ? 'g2' : 'g0', flow: rush ? 3 : 0.7, tone: rush ? 'warn' : undefined, label: sum(h.map(x => x.refused)) ? 'some refused' : undefined }],
    grids: [{ id: 'svc', x: 440, y: 50, cols: 2, wide: 125, size: 28, title: 'Services. Click one to slow it.', cells }],
    texts: [{ id: 'k', x: 440, y: 264, t: 'Blue first, then green, then the rest.' }, { id: 'time', x: 440, y: 314, t: p ? `The phone’s screen: ${ms(p)}` : 'No screens yet', size: 'md', tone: p > 1000 ? 'bad' : 'plain' }],
    bars: [{ id: 'where', x: 440, y: 330, w: 255, max: top, items: [{ name: 'Mobile network', v: part('net'), text: ms(part('net')) }, { name: 'Gateway queue', v: part('wait'), text: ms(part('wait')), tone: part('wait') > 200 ? 'bad' : 'info' }, { name: 'Services', v: part('svc'), text: ms(part('svc')) }] }],
  }
}
type HH = { frames: Frame<S, C>[]; s: S }
/** A fault of this kind is running now, began at least n seconds ago, and `ok` has held from one second after it began. */
const during = (h: HH, k: 'slow' | 'rush', n: number, ok: (s: S, c: C) => boolean) => { const on = (s: S) => s.t < (k === 'slow' ? s.slow.until : s.rush); let i = h.frames.length - 1; if (!on(h.frames[i].s)) return false; while (i > 0 && on(h.frames[i - 1].s)) i--; const t0 = h.frames[i].t; return h.frames.at(-1)!.t - t0 >= n && h.frames.slice(i).every(f => f.t < t0 + 1 || ok(f.s, f.c)) }
const failShare = (s: S) => { const h = recent(s), f = sum(h.map(x => x.fail)); return f / Math.max(1, f + sum(h.map(x => x.shown))) }
const lab: Lab<S, C> = {
  dt: H, ms: 110,
  cfg: { phones: 300, combine: 'par', servers: 3, cut: 5000, miss: 'fail', cap: 0, split: false },
  controls: [
    { id: 'phones', label: 'Phones opening the app', kind: 'number', min: 20, max: 600, step: 20, unit: '/s' },
    { id: 'combine', label: 'To draw one screen', kind: 'choice', options: [{ value: 'none', label: 'The phone makes 14 calls' }, { value: 'seq', label: 'Gateway makes them one by one' }, { value: 'par', label: 'Gateway makes them side by side' }] },
    { id: 'servers', label: 'Gateway servers', kind: 'number', min: 1, max: 8 },
    { id: 'cut', label: 'Stop waiting for a service after', kind: 'number', min: 50, max: 5000, step: 50, unit: 'ms' },
    { id: 'miss', label: 'If one answer is missing', kind: 'choice', options: [{ value: 'fail', label: 'Show an error' }, { value: 'gap', label: 'Show the screen with a gap' }] },
    { id: 'cap', label: 'Limit partners to', kind: 'number', min: 0, max: 3000, step: 100, unit: 'calls/s', note: '0 means no limit' },
    { id: 'split', label: 'A gateway for each front end', kind: 'toggle', note: 'Adds one server for the website and one for partners' },
  ],
  init: () => ({ t: 0, q: [[], [], []], rel: [[], [], []], used: [0, 0, 0], soon: [], tokens: 0, slow: { i: -1, until: 0 }, rush: 0, down: 0, failed: 0, gaps: 0, shown: 0, refused: 0, hist: [] }),
  step, view,
  actions: [
    { id: 'slow', label: 'Slow Reviews for 10 s', tone: 'bad', run: (s, _c, _r, a) => { s.slow = { i: a ? +a : REVIEWS, until: s.t + 10 } } },
    { id: 'rush', label: 'A partner copies the catalogue', tone: 'bad', run: s => { s.rush = s.t + 8 } },
    { id: 'crash', label: 'Crash a gateway server', tone: 'bad', when: s => s.t >= s.down, run: s => { s.down = s.t + 8 } },
  ],
  say: (s, c) => {
    const late = s.t < s.slow.until ? NAMES[s.slow.i] : '', w = waiting(s, 0) > 30, room = s.used[0] > 0.85 * up(s, c, 0) * ROOM
    return up(s, c, 0) < 1 ? 'The only gateway server is down, so nothing gets in.'
      : late && room ? `${late} is slow. The gateway’s places are full of requests waiting for it, so everyone else queues.`
      : w && s.t < s.rush ? 'One partner is keeping the gateway busy, and phones queue behind it.'
      : w && room ? 'The gateway’s places are all taken, though its core has time to spare. New requests queue outside.'
      : w ? 'The gateway can’t keep up with the calls. They’re queuing.'
      : late && failShare(s) > 0.5 ? `${late} is slow. Every screen needs it, so every screen fails.`
      : late && sum(recent(s).map(h => h.gap)) ? `${late} is slow. Screens appear without it.`
      : late ? `${late} is slow, and each screen waits for it.`
      : sum(recent(s).map(h => h.refused)) ? 'Partners are over their limit. The extra calls are refused at the door.'
      : c.combine === 'none' ? 'Most of the phone’s time goes on trips across the mobile network.' : 'The phone asks once. The gateway collects the answers inside, where trips are short.'
  },
  readouts: (s, c) => { const f = failShare(s), h = recent(s), g = sum(h.map(x => x.gap)) / Math.max(1, sum(h.map(x => x.shown))); return [
    { name: 'Phone screen, 95 in 100', value: ms(p95(s)), tone: p95(s) > 1000 ? 'bad' : p95(s) < 600 ? 'ok' : 'plain' }, { name: 'Screens that failed', value: `${num(f * 100, f < 0.1 ? 1 : 0)}%`, tone: f > 0.01 ? 'bad' : 'ok' }, { name: 'Screens with a gap', value: `${num(g * 100, g < 0.1 ? 1 : 0)}%`, tone: g > 0.1 ? 'warn' : 'plain' },
    { name: 'Website waits', value: ms(webWait(s) * 1000), tone: webWait(s) > 0.3 ? 'bad' : 'ok' }, { name: 'Gateway servers paid for', value: num(total(c)) } ] },
  charts: [
    { title: 'Phone screen, 95 in 100', unit: 'ms', floor: 1000, series: [{ name: 'Time', get: p95 }] },
    { title: 'Gateway', unit: '%', floor: 100, series: [{ name: 'Core busy', get: s => Math.round(cpu(s, 0) * 100) }, { name: 'Places taken', get: (s, c) => Math.round(Math.min(1, s.used[0] / Math.max(1, up(s, c, 0) * ROOM)) * 100) }] },
  ],
  missions: {
    explore: {
      title: 'Draw one screen with fewer trips', say: 'The new app asks fourteen services for its home screen. Each step crosses a mobile network, and **every trip takes 150 ms**. Look at where the time goes, then let the gateway do the collecting.',
      setup: { cfg: { phones: 60, combine: 'none', servers: 3 }, script: [['wait', 15]] },
      tasks: [{ text: 'Let the gateway collect the answers for the phone', done: h => h.held(10, (_s, c) => c.combine !== 'none') }, { text: 'Keep the screen under 600 ms for 2 seconds', done: h => h.held(20, s => p95(s) > 0 && p95(s) < 600) }, { text: 'Slow one service, and see the whole screen wait over 2 seconds', done: h => h.used('slow') > 0 && p95(h.s) > 2000 }],
      hints: ['Compare the three bars under the services.', 'The gateway can make calls one after another, or side by side. The second is much quicker.', 'Click any service, then press play.'],
      learned: 'Combining calls doesn’t make the services faster. It moves the back-and-forth to a place where a trip takes almost nothing. The screen is now as slow as the slowest service on it.',
      solve: [['set', { combine: 'seq' }], ['wait', 20], ['set', { combine: 'par' }], ['wait', 35], ['do', 'slow'], ['wait', 25]],
    },
    simulate: {
      title: 'Pay for fewer gateways', say: 'The app is a hit: **500 screens a second**. With 14 calls each, the gateway checks 7,000 calls a second before the website sends any. Keep the screen quick with as few servers as you can.',
      setup: { cfg: { phones: 500, combine: 'none', servers: 4 } },
      tasks: [{ text: 'See the gateway’s core over 95% busy', done: h => h.ever(s => s.hist.length > 5 && cpu(s, 0) > 0.95) }, { text: 'Keep the screen under 600 ms for 4 seconds', done: h => h.held(40, (s, c) => c.phones >= 500 && p95(s) > 0 && p95(s) < 600) }, { text: 'Do that with 3 servers or fewer', done: h => h.held(40, (s, c) => c.phones >= 500 && p95(s) > 0 && p95(s) < 600 && total(c) <= 3) }],
      hints: ['Every call has to be checked: who is it, and may they?', 'One combined call is checked once. The calls inside cost far less.', 'Combine side by side, then take servers away until the queue starts.'],
      learned: 'Fourteen calls carry fourteen lots of overhead. Combined, the same screen costs the gateway about a quarter as much.',
      solve: [['wait', 25], ['set', { combine: 'par' }], ['wait', 75], ['set', { servers: 3 }], ['wait', 60]],
    },
    break: {
      title: 'Close the website with a slow star rating', say: 'All traffic goes through one gateway. The website’s pages **don’t use Reviews**. Make Reviews slow and see who suffers.',
      setup: { cfg: { phones: 300, combine: 'par', servers: 3, cut: 5000 }, script: [['wait', 15]] },
      tasks: [{ text: 'Slow Reviews', done: h => h.used('slow') > 0 && h.ever(s => s.slow.i === REVIEWS) }, { text: 'Make the website wait more than a second', done: h => h.ever(s => webWait(s) > 1) }, { text: 'Fail 200 phone screens', done: h => h.s.failed - h.frames[0].s.failed >= 200 }],
      hints: ['Press play and watch the second line on the Gateway chart.', 'The core has little to do. What runs out is places for open requests.', '300 screens a second, each waiting 3 seconds, need 900 places. Three servers have 450.'],
      learned: 'Everything passes through the gateway, so whatever fills it stops everyone. It wasn’t busy. It was **full of people waiting**.',
      solve: [['do', 'slow'], ['wait', 110]],
    },
    fix: {
      title: 'Keep one bad guest from filling the room', say: 'Reviews will be slow again, and one partner copies the whole catalogue at **4,000 calls a second**. Get the phones through both, with **5 servers at most**.',
      setup: { cfg: { phones: 300, combine: 'par', servers: 3, cut: 5000 }, script: [['wait', 15]] },
      tasks: [{ text: 'With Reviews slow for 5 seconds, keep screens under 1 second and 99% of them shown', done: h => during(h, 'slow', 5, s => p95(s) < 1000 && failShare(s) < 0.01) }, { text: 'With the partner copying for 5 seconds, keep screens under 1 second and the website’s wait under 0.3', done: h => during(h, 'rush', 5, (s, c) => p95(s) < 1000 && failShare(s) < 0.01 && webWait(s) < 0.3 && total(c) <= 5) }],
      hints: ['How long is a star rating worth waiting for? And what should the screen do without it?', 'Give up on a service after about 300 ms and leave a gap.', 'For the partner, either limit it at the door or give each front end its own gateway. Look at the cost of each.'],
      learned: 'A time limit protects the gateway from slow services, and a rate limit or a separate gateway protects guests from each other. Each guards against something the other can’t.',
      solve: [['set', { cut: 300 }], ['set', { miss: 'gap' }], ['do', 'slow'], ['wait', 60], ['set', { cap: 500 }], ['do', 'rush'], ['wait', 60]],
    },
  },
  prove: {
    title: 'Open the gateway for the app’s launch', say: 'Set it up for 300 screens a second. The tests run a normal day, slow Reviews, set a partner loose and crash a gateway server. **5 servers at most.**',
    start: { phones: 300, combine: 'seq', servers: 3, cut: 5000, miss: 'fail', cap: 0, split: false }, hints: ['Start with the normal day: one trip, and calls side by side.', 'A time limit that’s too short leaves gaps on a good day as well.', 'Partners normally make 300 calls a second. A limit below that punishes them for nothing.'],
    checks: c0 => {
      const c = { ...c0, phones: 300 }, seeds = [1, 2], go = (ticks: number, script: [number, string][]) => seeds.map(k => run(lab, c, ticks, script, k)), worst = (r: Frame<S, C>[][], from: number, f: (s: S) => number) => Math.max(...r.map(x => { const v = x.slice(from).map(y => f(y.s)); return pct(v, 0.95) }))
      const calm = go(120, []), slow = go(110, [[20, 'slow']]), rush = go(90, [[20, 'rush']]), crash = go(90, [[20, 'crash']]), day = worst(calm, 30, p95), gaps = Math.max(...calm.map(f => { const s = f.at(-1)!.s; return (s.gaps + s.failed) / Math.max(1, s.shown + s.failed) })), refused = Math.max(...calm.map(f => f.at(-1)!.s.refused / (PART * 12)))
      const sw = worst(slow, 30, p95), sf = worst(slow, 30, failShare), rw = worst(rush, 30, p95), rv = worst(rush, 30, webWait), cw = worst(crash, 30, p95)
      return [
        { name: 'A normal day', pass: day < 600, got: `The screen took ${ms(day)}`, want: 'under 600 ms, 95 in 100' },
        { name: 'Nothing missing', pass: gaps < 0.02 && refused < 0.02, got: refused >= 0.02 ? `${num(refused * 100)}% of partners’ calls were refused` : `${num(gaps * 100, 1)}% of screens failed or had a gap`, want: 'under 2% on a normal day' },
        { name: 'Reviews is slow', pass: sw < 1000 && sf < 0.01, got: `Screens took ${ms(sw)}, ${num(sf * 100)}% failed`, want: 'under 1 s, under 1% failed' },
        { name: 'A partner’s rush', pass: rw < 1000 && rv < 0.3, got: `Screens took ${ms(rw)}, the website waited ${ms(rv * 1000)}`, want: 'under 1 s and 300 ms' },
        { name: 'A gateway server dies', pass: cw < 1000, got: `Screens took ${ms(cw)}`, want: 'under 1 s' },
        { name: 'Cost', pass: total(c) <= 5, got: `${total(c)} servers`, want: '5 at most' },
      ]
    },
    answer: { combine: 'par', servers: 4, cut: 350, miss: 'gap', cap: 500 },
    wrong: [{ combine: 'par', servers: 5, cut: 5000, miss: 'gap', cap: 500 }, { combine: 'par', servers: 4, cut: 350, miss: 'fail', cap: 500 }, { combine: 'par', servers: 4, cut: 100, miss: 'gap', cap: 500 }, { combine: 'par', servers: 5, cut: 350, miss: 'gap', cap: 0 }, { combine: 'none', servers: 5, cut: 350, miss: 'gap', cap: 500 }, { combine: 'par', servers: 4, cut: 350, miss: 'gap', cap: 200 }, { combine: 'par', servers: 1, cut: 350, miss: 'gap', cap: 500, split: true }],
    questions: [
      { kind: 'number', ask: 'A gateway receives 200 requests a second, and each stays open for 2.5 seconds waiting for a slow service. How many places are taken?', unit: 'places', answer: 500, within: 0, right: 'Right. 200 × 2.5 = 500 are open at any moment. Cut the wait to 0.5 seconds and it’s 100.', wrong: 'Multiply how many arrive each second by how long each one stays.' },
      { kind: 'choice', ask: 'The rule “orders over £30 ship free” is written in the phone gateway. The website’s gateway needs it too. Where should it live?', options: [{ text: 'Copied into both gateways', why: 'They’ll drift apart. One day the phone says free and the website says £3.' }, { text: 'In the delivery service, behind both', right: true, why: 'Yes. A gateway should gather and shape answers. Rules of the business belong to one service.' }, { text: 'In the app itself', why: 'Then every old version of the app keeps its own rule for ever.' }] },
      { kind: 'choice', ask: 'Which job suits a gateway least?', options: [{ text: 'Checking who the caller is', why: 'It’s a good fit. Every request needs it, and doing it once saves each service the work.' }, { text: 'Refusing callers who are over their limit', why: 'Refusing at the door is the cheapest place to do it.' }, { text: 'Deciding whether a refund is allowed', right: true, why: 'Yes. That needs the order, the rules and a record of the decision. It belongs to a service that owns refunds.' }] },
      { kind: 'choice', ask: 'The phone team waits two weeks for the gateway team to add a field to a screen. What does a gateway per front end change?', options: [{ text: 'The phone team can own its gateway and add the field itself', right: true, why: 'Yes. That’s the main reason for it. The price is one more thing to run, and some code in two places.' }, { text: 'It makes the gateway faster', why: 'Each does the same work as before. Speed isn’t the reason.' }, { text: 'It removes the need for a gateway team', why: 'Shared parts such as sign-in and limits still need one owner.' }] },
    ],
    model: 'The app makes one call. Its gateway checks who is asking, calls the services side by side and sends back one answer shaped for the phone.\n\nNo service may hold a screen for more than 350 ms. If one is late we show the screen with a gap where it would be. Partners get 500 calls a second and are told clearly when they go over.\n\nWe run four servers, so losing one is harmless. **The gateway holds no business rules.**\n\nThe price is another hop, another thing to deploy, and a place where one mistake reaches everyone. If the phone and website teams start waiting for each other, we’ll give each its own.',
    checklist: ['Says what the client no longer has to do', 'Gives a time limit, and what a missing answer looks like', 'Says how one caller is kept from hurting others', 'Says what must never live in the gateway'],
    compare: { head: ['Way in', 'Good for', 'Watch out for'], rows: [['Clients call services directly', 'A website with a few services', 'Many trips, and every service open to the world'], ['One gateway for everyone', 'One set of checks and limits', 'All eggs in one basket; teams queue to change it'], ['A gateway per front end', 'Phones and websites that want different things', 'Repeated code, and more to run']] },
  },
}
export default lab
