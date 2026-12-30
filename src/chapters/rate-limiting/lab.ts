import { clamp, num, run, sum, type Lab, type Rnd } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// Two callers go through three gateways in turn: a robot at a steady rate, and a keen reader whose app sends 20 requests at
// once every 2.5 s or so (8 a second on average). Each caller has a limit of its own, stated per 5 seconds.
// Shared counts live in a store 2.5 ms away. "Read, then write back" takes two trips, and whoever writes last wins.
// "One atomic step" takes one trip. A saved-up burst is 150 requests in 30 ms just before a window ends, and 150 just after.
// Memory: 8 bytes for each number the rule has to keep.
const W = 5, SEC = 10, N = W * SEC, HOP = 2.5, GATES = 3, PAGE = 20, BURST = 150
type C = { alg: string; limit: number; burst: number; store: string; robot: number }
interface Rule { w: number; c: number; p: number; log: number[]; lv: number; last: number }
interface Bin { pass: number; no: number }
interface S { t: number; key: string; robot: Rule[]; reader: Rule[]; rr: number; next: number; owe: number; plan: { edge: number; sent: number } | null; hist: { a: Bin; b: Bin }[]; due: number[][]; delay: number; most: number; sharp: number; spent: number; refused: number; asked: number }
const fresh = (t = 0): Rule => ({ w: Math.floor(t / W), c: 0, p: 0, log: [], lv: 0, last: t })
const pick = { fixed: 1, log: 1, counter: 1, token: 1, leaky: 1 }
const bucket = (c: C) => c.alg === 'token' || c.alg === 'leaky'

/** Ask one rule about one request at time t. Changes the rule; returns the delay in seconds, or -1 for "refused". */
function ask(r: Rule, c: C, t: number): number {
  const w = Math.floor(t / W + 1e-9), rate = c.limit / W
  if (c.alg === 'none') return 0
  if (c.alg === 'fixed' || c.alg === 'counter') {
    if (w !== r.w) { r.p = w === r.w + 1 ? r.c : 0; r.c = 0; r.w = w }
    const used = c.alg === 'fixed' ? r.c : r.p * (1 - (t / W - w)) + r.c // the counter assumes the last window was evenly spread
    if (used + 1 > c.limit + 1e-9) return -1
    r.c++; return 0
  }
  if (c.alg === 'log') { r.log = r.log.filter(x => x > t - W); if (r.log.length >= c.limit) return -1; r.log.push(+t.toFixed(4)); return 0 }
  r.lv = Math.max(0, r.lv - (t - r.last) * rate); r.last = t // both buckets: a level that drains at a steady rate
  if (r.lv + 1 > c.burst + 1e-9) return -1
  r.lv++; return c.alg === 'leaky' ? (r.lv - 1) / rate : 0
}
const copy = (r: Rule): Rule => ({ ...r, log: [...r.log] })
/** Requests at the given times, from one caller, all judged with the chosen way of counting. */
function serve(s: S, c: C, who: 'robot' | 'reader', times: number[], done: (delay: number) => void) {
  const mine = s[who], late: { at: number; r: Rule }[] = []
  for (const t of times) {
    const g = c.store === 'local' ? s.rr++ % GATES : 0
    if (c.store !== 'race' || c.alg === 'none') { done(ask(mine[g], c, t)); continue }
    while (late.length && late[0].at <= t) mine[0] = late.shift()!.r
    const r = copy(mine[0]), d = ask(r, c, t); if (d >= 0) late.push({ at: t + (2 * HOP) / 1000, r }); done(d)
  }
  if (late.length) mine[0] = late.at(-1)!.r
}
const window = (s: S, k: 'a' | 'b' = 'a', n = N) => sum(s.hist.slice(-n).map(h => h[k].pass))
const quiet = (s: S) => !!s.plan
function step(s: S, c: C, rnd: Rnd, t: number) {
  const key = c.alg + c.store, t0 = t - 1 / SEC
  if (key !== s.key) { const n = c.store === 'local' ? GATES : 1; s.robot = Array.from({ length: n }, () => fresh(t0)); s.reader = Array.from({ length: n }, () => fresh(t0)); s.key = key }
  s.t = t; const w = Math.floor(t0 / W + 1e-6), at: number[] = [], page: number[] = []
  if (Math.abs(t0 / W - Math.round(t0 / W)) < 1e-6) s.spent = 0
  if (s.plan) {
    const p = s.plan, spray = () => { for (let i = 0; i < BURST; i++) at.push(t0 + 0.05 + (i * 0.03) / BURST) }
    if (!p.sent && t0 >= p.edge - 0.2 - 1e-6) { spray(); p.sent = 1; s.most = 0; s.sharp = 0 } else if (p.sent && t0 >= p.edge - 1e-6) { spray(); s.plan = null }
  } else { s.owe += c.robot / SEC; const k = Math.floor(s.owe); s.owe -= k; for (let i = 0; i < k; i++) at.push(t0 + ((i + 0.5) * 0.1) / k); if (k) s.spent = w + 1 }
  if (t0 >= s.next - 1e-6) { for (let i = 0; i < PAGE; i++) page.push(t0 + 0.002 + i * 0.004); s.next = +(t0 + 2 + rnd()).toFixed(1) }
  const h = { a: { pass: 0, no: 0 }, b: { pass: 0, no: 0 } }, now = s.due.shift() ?? [0, 0]; let wait = 0
  const put = (k: 0 | 1, bin: Bin) => (d: number) => { if (d < 0) { bin.no++; return } const j = Math.floor(d * SEC); if (!j) now[k]++; else { while (s.due.length < j) s.due.push([0, 0]); s.due[j - 1][k]++ } if (k) wait = Math.max(wait, d) }
  serve(s, c, 'robot', at, put(0, h.a)); serve(s, c, 'reader', page, put(1, h.b))
  h.a.pass = now[0]; h.b.pass = now[1]; s.hist = [...s.hist.slice(1 - N), h]
  if (page.length) { s.delay = wait * 1000 + (c.alg === 'none' || c.store === 'local' ? 0 : c.store === 'race' ? 2 * HOP : HOP); s.asked += PAGE; s.refused += h.b.no }
  s.most = Math.max(s.most, window(s)); s.sharp = Math.max(s.sharp, window(s, 'a', 5))
}
const kept = (c: C) => ({ none: 0, fixed: 16, log: 8 * c.limit, counter: 24, token: 16, leaky: 16 })[c.alg as keyof typeof pick] ?? 0
const ALG: Record<string, string> = { none: 'No limit', fixed: 'Fixed window', log: 'Sliding log', counter: 'Sliding window counter', token: 'Token bucket', leaky: 'Leaky bucket' }
/** What the rule itself believes, without changing it. */
const believes = (s: S, c: C) => {
  if (s.key !== c.alg + c.store) return 0
  return sum(s.robot.map(r0 => { const r = copy(r0), w = Math.floor(s.t / W + 1e-9); if (c.alg === 'fixed') return r.w === w ? r.c : 0; if (c.alg === 'counter') return r.w === w ? r.p * (1 - (s.t / W - w)) + r.c : r.w === w - 1 ? r.c * (1 - (s.t / W - w)) : 0; if (c.alg === 'log') return r.log.filter(x => x > s.t - W).length; return Math.max(0, r.lv - (s.t - r.last) * (c.limit / W)) }))
}
function view(s: S, c: C): Scene {
  const got = window(s), over = got > c.limit * 1.1 && c.alg !== 'none', shared = c.store !== 'local' && c.alg !== 'none', last = s.hist.slice(-5), rob = sum(last.map(h => h.a.pass)) * 2, no = sum(last.map(h => h.a.no)) * 2
  const cell = (k: 'a' | 'b', i: number): SCell => { const h = s.hist[i - N + s.hist.length]?.[k]; return !h || !(h.pass + h.no) ? { tone: 'dim' } : h.pass && h.no ? { tone: 'warn', solid: true } : { tone: h.no ? 'bad' : 'ok', solid: true } }
  const own = believes(s, c), seen = c.alg === 'token' ? c.burst * s.robot.length - own : own, edge = Math.ceil((W - (s.t % W)) * 10 - 1e-6) / 10
  return {
    h: 530,
    nodes: [
      { id: 'r', kind: 'laptop', x: 70, y: 110, name: 'Robot', sub: quiet(s) ? 'saving up' : `${c.robot}/s`, tone: quiet(s) ? 'warn' : 'plain' }, { id: 'u', kind: 'phone', x: 70, y: 270, name: 'Keen reader', sub: '20 at a time' },
      ...[0, 1, 2].map(i => ({ id: 'g' + i, kind: 'lb' as const, x: 270, y: 65 + i * 115, name: `Gate ${i + 1}`, sub: c.alg === 'none' ? 'no rule' : c.store === 'local' ? 'counts alone' : '' })),
      { id: 'k', kind: 'cache', x: 455, y: 295, name: 'Shared count', tone: shared ? 'info' : 'dim', off: false, sub: !shared ? 'not used' : c.store === 'race' ? 'read, then write' : 'one step' },
      { id: 's', kind: 'shop', x: 640, y: 150, name: 'Shop', sub: `${num(rob + sum(last.map(h => h.b.pass)) * 2)}/s arrive`, tone: over ? 'bad' : 'plain' },
    ],
    links: [...[0, 1, 2].flatMap(i => [{ from: 'r', to: 'g' + i, flow: quiet(s) ? 0 : clamp(c.robot / 40, 0, 2) }, { from: 'u', to: 'g' + i }, { from: 'g' + i, to: 's', flow: clamp(rob / 40, 0, 2), tone: (over ? 'bad' : undefined) as Tone | undefined }]), ...(shared ? [0, 1, 2].map(i => ({ from: 'g' + i, to: 'k', dash: true, tone: 'info' as Tone })) : [])],
    bars: [{ id: 'm', x: 40, y: 390, w: 640, max: Math.max(300, c.limit * 2), limit: c.alg === 'none' ? undefined : c.limit, title: 'The robot in the last 5 seconds (dashed: the limit)', items: [{ name: c.alg === 'none' ? 'No rule is counting' : c.alg === 'token' ? `Tokens left, of ${c.burst * s.robot.length}` : c.alg === 'leaky' ? `Queued in the bucket, of ${c.burst * s.robot.length}` : 'What the rule counted', v: seen, text: num(Math.floor(seen + 1e-6)), tone: 'info' }, { name: 'What really got through', v: got, tone: over ? 'bad' : 'ok' }] }],
    grids: [{ id: 'tape', x: 90, y: 468, cols: N, wide: 11.8, size: 22, cells: [...Array.from({ length: N }, (_, i) => cell('a', i)), ...Array.from({ length: N }, (_, i) => cell('b', i))] }],
    texts: [{ id: 'ta', x: 40, y: 483, t: 'Robot' }, { id: 'tb', x: 40, y: 505, t: 'Reader' }, { id: 'key', x: 90, y: 526, t: `Green: let in. Red: refused. Amber: some of each.${c.alg === 'fixed' || c.alg === 'counter' ? ` This window ends in ${edge.toFixed(1)} s.` : no && c.alg !== 'none' ? ` ${num(no)} robot requests a second refused.` : ''}` }],
  }
}
const sinceBurst = (h: { frames: { t: number; s: S; c: C }[] }) => { const F = h.frames, i = F.findLastIndex((f, k) => k > 0 && f.s.plan === null && F[k - 1].s.plan !== null); return i < 0 ? [] : F.slice(Math.max(0, i - 3)) }
const lab: Lab<S, C> = {
  dt: 0.1, ms: 90,
  cfg: { alg: 'none', limit: 100, burst: 20, store: 'atomic', robot: 40 },
  controls: [
    { id: 'alg', label: 'Rule', kind: 'choice', options: Object.entries(ALG).map(([value, label]) => ({ value, label })) },
    { id: 'limit', label: 'Limit for each caller, per 5 seconds', kind: 'number', min: 50, max: 200, step: 5, when: c => c.alg !== 'none' },
    { id: 'burst', label: 'Bucket size', kind: 'number', min: 1, max: 60, unit: 'requests', note: 'How much may arrive at once', when: bucket },
    { id: 'store', label: 'How the gates count', kind: 'choice', options: [{ value: 'local', label: 'Each gate counts alone' }, { value: 'race', label: 'Shared: read, then write back' }, { value: 'atomic', label: 'Shared: one atomic step' }], when: c => c.alg !== 'none' },
    { id: 'robot', label: 'Robot’s speed', kind: 'number', min: 0, max: 100, step: 5, unit: '/s' },
  ],
  init: () => ({ t: 0, key: '', robot: [fresh()], reader: [fresh()], rr: 0, next: 1, owe: 0, plan: null, hist: [], due: [], delay: 0, most: 0, sharp: 0, spent: 0, refused: 0, asked: 0 }),
  step, view,
  actions: [
    { id: 'edge', label: 'Robot saves up, then bursts', tone: 'bad', when: s => !s.plan, run: s => { const w = Math.floor(s.t / W + 1e-6); s.plan = { edge: (w + (s.spent || W - (s.t % W) < 0.5 ? 2 : 1)) * W, sent: 0 }; s.most = 0; s.sharp = 0 } },
    { id: 'clear', label: 'Reset the records', run: s => { s.most = 0; s.sharp = 0; s.refused = 0; s.asked = 0 } },
  ],
  say: (s, c) => {
    const got = window(s), no = sum(s.hist.slice(-10).map(h => h.b.no))
    if (quiet(s)) return s.plan!.sent ? 'The first burst has gone. The second follows as the next window opens.' : `The robot is quiet. It will send ${BURST} requests just before a window ends, and ${BURST} just after.`
    if (c.alg === 'none') return `Nothing is counted. The robot sends ${c.robot} requests a second and all of them reach the shop.`
    if (got > c.limit * 1.1) return `${num(got)} robot requests got through in 5 seconds. The limit says ${c.limit}.`
    if (no) return `The reader’s app sent 20 requests at once and ${no} were refused.`
    if (c.alg === 'leaky' && s.delay > 200) return `The bucket lets requests out one at a time. The reader’s last one waited ${num(s.delay)} ms.`
    return got ? `The robot is held to ${num(got)} in 5 seconds.` : 'The robot has sent nothing for 5 seconds.'
  },
  readouts: (s, c) => [{ name: 'Robot, last 5 s', value: num(window(s)), tone: c.alg !== 'none' && window(s) > c.limit * 1.1 ? 'bad' : 'plain' }, { name: 'Most in any 5 s', value: num(s.most) }, { name: 'Reader refused', value: `${num(s.refused)} of ${num(s.asked)}`, tone: s.refused ? 'bad' : 'plain' }, { name: 'Reader’s delay', value: `${num(s.delay, s.delay < 10 ? 1 : 0)} ms`, tone: s.delay > 200 ? 'bad' : 'plain' }, { name: 'A million callers', value: `${num(kept(c))} MB` }],
  charts: [
    { title: 'Robot, any 5 seconds', floor: 200, series: [{ name: 'Let through', get: s => window(s) }, { name: 'Limit', get: (_s, c) => c.alg === 'none' ? 0 : c.limit }] },
    { title: 'Robot, sharpest half-second', floor: 50, series: [{ name: 'Let through', get: s => window(s, 'a', 5) }] },
  ],
  missions: {
    explore: {
      title: 'Hold the robot to a limit', say: 'A price-comparison robot sends 40 requests a second, five times as many as the shop’s keenest reader. The rule for everyone will be **100 requests in 5 seconds**. Try the rules, and watch what each does to the reader.',
      setup: { script: [['wait', 55]] },
      tasks: [{ text: 'Hold the robot to about 100 in 5 seconds, for 3 seconds', done: h => h.c.alg !== 'none' && h.held(30, (s, c) => c.alg !== 'none' && window(s) <= 105) }, { text: 'Make the reader’s app wait more than half a second', done: h => h.c.alg === 'leaky' && h.ever((s, c) => c.alg === 'leaky' && s.delay > 500) }, { text: 'Refuse part of the reader’s page', done: h => bucket(h.c) && sum(h.s.hist.slice(-30).map(x => x.b.no)) > 0 }],
      hints: ['Choose any rule and let it run for a few seconds.', 'A leaky bucket lets requests out one at a time, at a steady pace. A page of 20 has to queue.', 'With either bucket, make it smaller than the 20 requests a page sends.'],
      learned: 'All the rules agree on the average. They differ on what happens to requests that arrive **together**: let them in, make them wait or turn them away.',
      solve: [['set', { alg: 'fixed' }], ['wait', 130], ['set', { alg: 'leaky' }], ['wait', 45], ['set', { burst: 8 }], ['wait', 40]],
    },
    simulate: {
      title: 'Size a token bucket', say: 'The catalogue can stand **100 requests from one caller in any 5 seconds**, and no more. The reader’s app needs 20 at once. Find a refill limit and a bucket size that respect both, even when the robot saves up.',
      setup: { cfg: { alg: 'token', burst: 5, limit: 100, robot: 60 }, script: [['wait', 60]] },
      tasks: [{ text: 'Go 8 seconds without refusing the reader', done: h => h.held(80, s => sum(s.hist.slice(-1).map(x => x.b.no)) === 0) }, { text: 'Let the robot save up and see it get more than 110 through', done: h => h.used('edge') > 0 && sinceBurst(h).some(f => window(f.s) > 110) }, { text: 'Keep a saved-up burst to 100, with no reader refused', done: h => { const F = sinceBurst(h); return F.length > 55 && F.every(f => window(f.s) <= 101 && f.s.hist.at(-1)!.b.no === 0) } }],
      hints: ['A page is 20 requests, so a bucket of 5 must refuse some.', 'After a quiet spell the bucket is full. The robot gets the whole bucket and then the refill as well.', 'Bucket + refill must stay within 100. With 20 in the bucket, that leaves 80.'],
      learned: 'In any stretch of time a token bucket lets through at most **one full bucket plus the refill**. Those are two separate choices: how fast on average, and how much at once.',
      solve: [['set', { burst: 20 }], ['wait', 85], ['do', 'edge'], ['wait', 150], ['set', { limit: 80 }], ['do', 'edge'], ['wait', 165]],
    },
    break: {
      title: 'Slip twice the limit past the gates', say: 'Now play the robot’s owner. The shop uses a **fixed window**: count to 100, start again every five seconds. Get far more than that through. Then attack the way the three gates count.',
      setup: { cfg: { alg: 'fixed', robot: 0 }, script: [['wait', 12]] },
      tasks: [{ text: 'Get 180 or more through a shared fixed window in 5 seconds', done: h => h.ever((s, c) => c.alg === 'fixed' && c.store === 'atomic' && window(s) >= 180) }, { text: 'Get 220 through a rule that shares its count by reading, then writing back', done: h => { const F = sinceBurst(h); return F.length > 0 && F.every(f => f.c.store === 'race' && f.c.alg !== 'none') && F.some(f => window(f.s) >= f.c.limit * 2.2) } }, { text: 'Let each gate count alone, and get 180 through at a steady speed', done: h => h.held(20, (s, c) => c.store === 'local' && c.alg !== 'none' && c.limit === 100 && window(s) >= 180) && !h.s.plan && h.c.robot > 0 }],
      hints: ['The count goes back to zero at the edge of a window. What if you’re at the gate at that moment?', 'Choose the sliding log with “read, then write back” and burst again. Requests that arrive in the same few milliseconds all read the same number.', 'Three gates that each allow 100 allow 300. Set the robot to 60 a second.'],
      learned: 'Two different holes. A fixed window forgets everything at its edge. And **reading a number, then writing it back** loses counts when many requests do it together. At a slow, steady speed neither shows.',
      solve: [['do', 'edge'], ['wait', 60], ['set', { alg: 'log' }], ['set', { store: 'race' }], ['do', 'edge'], ['wait', 90], ['set', { store: 'local' }], ['set', { robot: 60 }], ['wait', 80]],
    },
    fix: {
      title: 'One limit, however many gates', say: 'The shop has moved to a token bucket, but each gate still keeps its own. Hold the robot to 100 in any 5 seconds, **steady or saved up**, and don’t refuse the reader.',
      setup: { cfg: { alg: 'token', store: 'local', robot: 60 }, script: [['wait', 60]] },
      tasks: [{ text: 'Hold the steady robot to 105 for 5 seconds', done: h => h.held(50, s => !s.plan && window(s) <= 105) && h.c.robot >= 40 }, { text: 'Hold a saved-up burst to 105', done: h => { const F = sinceBurst(h); return F.length > 55 && F.every(f => window(f.s) <= 105) } }, { text: 'Do that without refusing any of the reader’s requests', done: h => { const F = sinceBurst(h); return F.length > 55 && F.every(f => window(f.s) <= 105 && f.s.hist.at(-1)!.b.no === 0) } }],
      hints: ['The gates have to share one count.', 'Sharing with a read and a write looks fine until the burst. The check and the update must be one step.', 'Atomic, 80 per 5 seconds, a bucket of 20.'],
      learned: 'Distributed limits need one place that counts and one step that both checks and adds. The price is a short trip to that place on every request, and a decision about what to do when it’s down.',
      solve: [['set', { store: 'race' }], ['wait', 60], ['do', 'edge'], ['wait', 130], ['set', { store: 'atomic' }], ['set', { limit: 80 }], ['do', 'edge'], ['wait', 165]],
    },
  },
  prove: {
    title: 'Set the limit for the whole shop', say: 'Pick a rule, its numbers and a way of counting for all three gates. The robot will flood and it will save up. A million callers have to fit in **100 MB**.',
    start: { alg: 'fixed', store: 'local', robot: 60 }, hints: ['Rule out what the burst gets past, then what makes the reader wait.', 'An exact log of every request is hard to beat, and hard to pay for.', 'A bucket lets through its size plus its refill. Both have to fit under the limit.'],
    checks: c0 => {
      const c = { ...c0, robot: 60 }, K = [1, 2], calm = K.map(k => run(lab, c, 260, [], k)), wild = K.map(k => run(lab, c, 330, [[60, 'edge']], k))
      const flood = Math.max(...calm.map(f => Math.max(...f.slice(110).map(x => window(x.s))))), save = Math.max(...wild.map(f => f.at(-1)!.s.most)), all = [...calm, ...wild].map(f => f.at(-1)!.s), no = sum(all.map(s => s.refused)), asked = sum(all.map(s => s.asked)), wait = Math.max(...[...calm, ...wild].flatMap(f => f.map(x => x.s.delay)))
      return [
        { name: 'A steady flood', pass: flood <= 105, got: `${num(flood)} got through in the worst 5 seconds`, want: '105 at most' },
        { name: 'A saved-up burst', pass: save <= 105, got: `${num(save)} got through in the worst 5 seconds`, want: '105 at most' },
        { name: 'The keen reader', pass: no / asked <= 0.01, got: no ? `${num((no / asked) * 100, 1)}% of requests refused` : 'Never refused', want: '1% at most' },
        { name: 'Waiting', pass: wait <= 50, got: `${num(wait, 1)} ms added at worst`, want: '50 ms at most' },
        { name: 'Memory for a million callers', pass: kept(c) <= 100, got: `${num(kept(c))} MB`, want: '100 MB at most' },
      ]
    },
    answer: { alg: 'token', limit: 80, burst: 20, store: 'atomic' }, wrong: [{ alg: 'fixed', store: 'atomic' }, { alg: 'log', store: 'atomic' }, { alg: 'counter', store: 'atomic' }, { alg: 'leaky', store: 'atomic', limit: 80 }, { alg: 'token', store: 'race', limit: 80 }, { alg: 'token', store: 'atomic', limit: 100, burst: 40 }, { alg: 'token', store: 'atomic', limit: 80, burst: 5 }],
    questions: [
      { kind: 'number', ask: 'A token bucket holds 50 and refills at 10 a second. A caller has been quiet for an hour. What is the most it can get through in the next 20 seconds?', unit: 'requests', answer: 250, within: 0, right: 'Right. 50 saved up, plus 20 × 10 while it runs.', wrong: 'It starts with a full bucket, and the refill goes on for all 20 seconds.' },
      { kind: 'choice', ask: 'The store that holds the counts goes down for a minute. What should the gates of a bookshop do?', options: [{ text: 'Refuse everyone until it’s back', why: 'That turns a broken limiter into a closed shop. It can be right for something like password attempts.' }, { text: 'Let requests in, with a rough limit in each gate’s own memory, and raise an alarm', right: true, why: 'Yes. For a shop, a loose limit for a minute costs less than no sales. A local limit still stops the worst.' }, { text: 'Wait for the store to answer', why: 'Every request would hang on a part whose job is to protect them.' }] },
      { kind: 'choice', ask: 'You limit by IP address. A university writes in: all its students are refused. Why?', options: [{ text: 'Students read too much', why: 'Each of them may read very little.' }, { text: 'IP addresses change too often to be counted', why: 'That would let people through, not keep them out.' }, { text: 'They share one public address, so they share one limit', right: true, why: 'Yes. Count by account or API key where you can, and keep a much higher limit by address for strangers.' }] },
      { kind: 'order', ask: 'Put the steps of an atomic token-bucket check in order.', items: ['Read the tokens left and when they were last updated', 'Add the tokens earned since then, up to the bucket’s size', 'Take one token if there is one', 'Save the new number and the time', 'Answer yes, or 429 with a time to retry'], right: 'Right. The first four must run as one step, or two gates will spend the same token.', wrong: 'You can’t take a token before you’ve worked out how many there are now.' },
    ],
    model: 'Every caller gets a token bucket: 80 requests per 5 seconds, and 20 at once so that an app can load a page. In any 5 seconds that’s 100 at most.\n\nThe three gates share the buckets in Redis. The check and the update run as **one script**, so two gates can’t spend the same token. It costs about 2.5 ms a request and 16 bytes a caller.\n\nWhoever is over the limit gets a 429 and is told when to come back. If Redis is down we fall back to a rough limit in each gate, and an alarm rings. We’ll write to the robot’s owner as well, and offer a daily price file.',
    checklist: ['Says who is being counted: address, account or key', 'Gives both the average and the most at once', 'Says how several gates agree on one count', 'Says what a refused caller is told, and what happens if the store is down'],
    compare: { head: ['Rule', 'Good for', 'Watch out for'], rows: [['Fixed window', 'Quotas by the day; very cheap', 'Twice the limit across an edge'], ['Sliding log', 'Exact limits on small numbers', 'Keeps every request in memory'], ['Sliding window counter', 'Close to exact at two numbers a caller', 'Assumes the last window was even'], ['Token bucket', 'Apps and APIs that send in bursts', 'Lets a full bucket plus the refill through'], ['Leaky bucket', 'Feeding something that needs a steady pace', 'Makes honest bursts wait']] },
  },
}
export default lab
