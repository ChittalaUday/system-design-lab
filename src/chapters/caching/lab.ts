import { clamp, num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// 40 books; the few at the front get most of the visits. The catalogue answers 20 questions at once, 200 ms each.
// Readers give up after 5 seconds.
const N = 40, SLOTS = 20, TOOK = 0.2, SEC = 10, PATIENCE = 5
const CUM = (() => { let a = 0; const w = Array.from({ length: N }, (_, i) => (a += 1 / (i + 1))); return w.map(x => x / a) })()
type C = { rate: number; size: number; ttl: number; jitter: boolean; share: boolean; drop: boolean }
interface Q { b: number; at: number; k: number; n: number; v: number; end: number }
interface S { e: ({ x: number; v: number; u: number } | null)[]; ver: number[]; q: Q[]; run: Q[]; hist: { hit: number; all: number; old: number; k: number; busy: number; lat: [number, number][] }[]; oldFor: number }
const last = (s: S) => s.hist.slice(-SEC)
const hitRate = (s: S) => { const h = last(s), n = sum(h.map(x => x.all)); return n ? sum(h.map(x => x.hit)) / n : 0 }
const busy = (s: S) => { const h = last(s); return h.length ? sum(h.map(x => x.busy)) / h.length : 0 }
const waiting = (s: S) => sum(s.q.map(q => q.k))
const slow = (s: S) => { const l = last(s).flatMap(h => h.lat).sort((a, b) => a[0] - b[0]), n = sum(l.map(x => x[1])); let a = 0; for (const [ms, k] of l) if ((a += k) >= n * 0.99) return ms; return 0 }
const stale = (s: S) => sum(last(s).map(h => h.old))

function step(s: S, c: C, rnd: () => number, t: number) {
  const lat: [number, number][] = []
  for (const r of s.run) if (r.end <= t + 1e-6) { lat.push([Math.round((t - r.at) * 1000), r.n]); if (c.size) s.e[r.b] = { x: t + c.ttl * (c.jitter ? 0.75 + rnd() / 2 : 1), v: r.v, u: t } }
  s.run = s.run.filter(r => r.end > t + 1e-6)
  const all = poisson(c.rate / SEC, rnd), fresh = s.e.map(e => !!e && e.x > t)
  const left = s.q.filter(q => t - q.at >= PATIENCE)
  if (left.length) { lat.push([PATIENCE * 1000, sum(left.map(q => q.n))]); s.q = s.q.filter(q => t - q.at < PATIENCE) }
  const mine: Q[] = []
  let hit = 0, old = 0
  for (let i = 0; i < all; i++) {
    const r = rnd(); let b = 0; while (CUM[b] < r) b++
    if (fresh[b]) { hit++; s.e[b]!.u = t; if (s.e[b]!.v < s.ver[b]) old++; continue }
    const same = mine[b] ?? (c.share ? s.run.find(q => q.b === b) ?? s.q.find(q => q.b === b) : undefined)
    if (same) { same.n++; if (!c.share) same.k++; mine[b] = same } else s.q.push(mine[b] = { b, at: t, k: 1, n: 1, v: 0, end: 0 })
  }
  if (hit) lat.push([2, hit])
  let free = SLOTS - sum(s.run.map(r => r.k))
  while (free > 0 && s.q.length) { const q = s.q[0], k = Math.min(free, q.k), n = k === q.k ? q.n : Math.round((q.n * k) / q.k); s.run.push({ ...q, k, n, v: s.ver[q.b], end: t + TOOK }); q.k -= k; q.n -= n; free -= k; if (!q.k) s.q.shift() }
  for (let b = 0; b < N; b++) if (s.e[b] && s.e[b]!.x <= t) s.e[b] = null
  while (s.e.filter(Boolean).length > c.size) { let w = -1; for (let b = 0; b < N; b++) if (s.e[b] && (w < 0 || s.e[b]!.u < s.e[w]!.u || (s.e[b]!.u === s.e[w]!.u && b > w))) w = b; s.e[w] = null }
  if (old) s.oldFor += 1 / SEC
  s.hist = [...s.hist.slice(-(SEC - 1)), { hit, all, old, k: all - hit, busy: 1 - free / SLOTS, lat }]
}

function view(s: S, c: C, t: number): Scene {
  const b = busy(s), w = waiting(s), hr = hitRate(s), hot: Tone = w > 60 ? 'bad' : b > 0.8 ? 'warn' : 'info'
  return {
    nodes: [
      { id: 'u', kind: 'users', x: 70, y: 330, name: 'Readers', sub: num(c.rate) + '/s' }, { id: 'w', kind: 'server', x: 250, y: 330, name: 'Shop' },
      { id: 'c', kind: 'cache', x: 250, y: 112, name: 'Cache', sub: c.size ? `${s.e.filter(Boolean).length} of ${c.size} books` : 'empty', off: !c.size, tone: hr > 0.9 ? 'ok' : 'plain', act: c.size ? 'wipe' : undefined },
      { id: 'd', kind: 'db', x: 590, y: 330, name: 'Catalogue', sub: w ? `${num(w)} waiting` : `${Math.round(b * 100)}% busy`, fill: clamp(b, 0, 1), stack: Math.min(9, Math.ceil(w / 20)), tone: hot },
    ],
    links: [{ from: 'u', to: 'w', flow: 1.5 }, { from: 'w', to: 'c', flow: hr * 2, tone: 'ok', label: c.size ? `${Math.round(hr * 100)}% found` : '' }, { from: 'w', to: 'd', flow: clamp((1 - hr) * 3, 0, 3), tone: hot === 'info' ? undefined : hot, label: `${num(sum(last(s).map(h => h.k)))} misses/s` }],
    grids: [{ id: 'shelf', x: 350, y: 62, cols: 10, size: 32, title: 'On the shelf (1 is the bestseller)', cells: s.e.map((e, i) => ({ t: String(i + 1), act: e ? `expire:${i}` : undefined, solid: !!e, tone: s.run.some(r => r.b === i) || s.q.some(r => r.b === i) ? 'warn' : !e ? 'dim' : e.v < s.ver[i] ? 'bad' : 'ok' })) }],
    texts: [{ id: 'key', x: 350, y: 212, t: stale(s) ? 'Red: an old price is being shown' : 'Green: cached. Amber: on its way. Click to expire.', tone: stale(s) ? 'bad' : 'dim' }],
  }
}
const expire = (s: S, b: number) => { s.e[b] = null }
const lab: Lab<S, C> = {
  dt: 0.1, ms: 110,
  cfg: { rate: 900, size: 32, ttl: 20, jitter: false, share: false, drop: false },
  controls: [
    { id: 'rate', label: 'Visits', kind: 'number', min: 100, max: 4000, step: 100, unit: '/s' },
    { id: 'size', label: 'Cache size', kind: 'number', min: 0, max: 40, unit: 'books' },
    { id: 'ttl', label: 'Keep each copy for', kind: 'number', min: 1, max: 60, unit: 's' },
    { id: 'jitter', label: 'Vary that time a little', kind: 'toggle', note: 'So copies don’t all expire together' },
    { id: 'share', label: 'Share one lookup', kind: 'toggle', note: 'Readers who miss together wait for one answer' },
    { id: 'drop', label: 'Delete the copy when a price changes', kind: 'toggle' },
  ],
  init: () => ({ e: Array(N).fill(null), ver: Array(N).fill(0), q: [], run: [], hist: [], oldFor: 0 }),
  step, view,
  actions: [
    { id: 'expire', label: 'Expire the bestseller', tone: 'bad', when: s => s.e.some(Boolean), run: (s, _c, _r, a) => expire(s, +a || 0) },
    { id: 'wipe', label: 'Restart the cache', tone: 'bad', when: s => s.e.some(Boolean), run: s => { s.e = s.e.map(() => null) } },
    { id: 'price', label: 'Change the bestseller’s price', run: (s, c) => { s.ver[0]++; s.oldFor = 0; if (c.drop) expire(s, 0) } },
  ],
  say: (s, c) => waiting(s) > 60 ? `${num(waiting(s))} lookups are queued at the catalogue. Many of them ask for the same book.` : stale(s) ? 'Readers are being shown the old price. The cached copy hasn’t expired yet.' : !c.size ? 'There is no cache. Every visit goes to the catalogue.' : busy(s) > 0.8 ? 'The catalogue is nearly full.' : `${Math.round(hitRate(s) * 100)} in 100 visits are answered from the shelf.`,
  readouts: s => [{ name: 'Found in cache', value: `${Math.round(hitRate(s) * 100)}%`, tone: hitRate(s) > 0.9 ? 'ok' : 'plain' }, { name: 'Catalogue busy', value: `${Math.round(busy(s) * 100)}%`, tone: busy(s) > 0.8 ? 'bad' : 'plain' }, { name: 'Slowest 1 in 100', value: `${num(slow(s))} ms`, tone: slow(s) > 1000 ? 'bad' : 'plain' }, { name: 'Old prices shown', value: `${num(stale(s))}/s`, tone: stale(s) ? 'bad' : 'plain' }],
  charts: [
    { title: 'Lookups waiting', floor: 50, series: [{ name: 'Waiting', get: waiting }] },
    { title: 'Found in cache', unit: '%', floor: 100, series: [{ name: 'Hit rate', get: s => Math.round(hitRate(s) * 100) }] },
  ],
  missions: {
    explore: {
      title: 'Put a shelf in front of the catalogue', say: 'The shop has no cache, so every visit asks the catalogue. It can answer 100 a second. **Give the shop a cache** and watch where the visits go.',
      setup: { cfg: { rate: 300, size: 0 }, script: [['wait', 20]] },
      tasks: [{ text: 'Make room for at least 20 books', done: h => h.c.size >= 20 }, { text: 'Find 90% of visits in the cache for 3 seconds', done: h => h.held(30, s => hitRate(s) >= 0.9) }, { text: 'Clear the queue at the catalogue', done: h => h.c.size > 0 && h.t > 2 && waiting(h.s) === 0 }],
      hints: ['The setting is called Cache size.', 'A cache starts empty. Press play and give it a few seconds to fill.', 'With room for all 40 books almost nothing misses.'],
      learned: 'A cache only has to hold the popular things. Visits are uneven, so a small shelf catches most of them.',
      solve: [['set', { size: 40 }], ['wait', 120]],
    },
    simulate: {
      title: 'Find the smallest cache that copes', say: 'It’s the week before Christmas and visits have reached **2,000 a second**. Memory costs money. Keep the catalogue calm with as little of it as you can.',
      setup: { cfg: { rate: 2000, size: 10, ttl: 30, share: true } },
      tasks: [{ text: 'See the catalogue more than 80% busy', done: h => h.ever(s => busy(s) > 0.8) }, { text: 'Keep it under 60% busy for 5 seconds', done: h => h.held(50, s => busy(s) < 0.6) }, { text: 'Do that with room for 36 books or fewer', done: h => h.c.size <= 36 && h.held(50, (s, c) => busy(s) < 0.6 && c.size <= 36) }],
      hints: ['Run it first with 10 books and look at the catalogue.', 'The catalogue’s work depends on what the cache misses, not on what it finds.', 'Try 32, then go up or down.'],
      learned: 'Going from 80% found to 95% found cuts the catalogue’s work to a quarter. The last few points are worth more than the first fifty.',
      solve: [['wait', 40], ['set', { size: 35 }], ['wait', 120]],
    },
    break: {
      title: 'Make every reader ask at once', say: 'The Salt Orchard is on every front page: **4,000 visits a second**. All is calm, because the cache answers. Take one copy away and see what happens. Then take them all.',
      setup: { cfg: { rate: 4000, size: 40, ttl: 60 }, script: [['set', { share: true }], ['wait', 30], ['set', { share: false }], ['wait', 5]] },
      tasks: [{ text: 'Expire the bestseller', done: h => h.used('expire') > 0 }, { text: 'Get more than 100 lookups waiting', done: h => h.ever(s => waiting(s) > 100) }, { text: 'Restart the cache and make 1 reader in 100 wait over 3 seconds', done: h => h.used('wipe') > 0 && h.ever(s => slow(s) > 3000) }],
      hints: ['Click number 1 on the shelf, or use the button.', 'Press play after each fault. The queue takes a moment to form.', 'Restarting the cache empties all 40 places at once.'],
      learned: 'The catalogue needs 0.2 seconds to answer. In that time hundreds of readers asked the same question, and it had to answer every one. This is called a **cache stampede**.',
      solve: [['do', 'expire'], ['wait', 25], ['do', 'wipe'], ['wait', 80]],
    },
    fix: {
      title: 'Ask once, and never show an old price', say: 'Same crowd. Make the shop survive a cache restart. Then change a price: nobody should see the old one for more than a second.',
      setup: { cfg: { rate: 4000, size: 40, ttl: 60 }, script: [['set', { share: true }], ['wait', 30], ['set', { share: false }], ['wait', 5]] },
      tasks: [{ text: 'Restart the cache with fewer than 50 lookups ever waiting', done: h => h.used('wipe') > 0 && h.frames.some((f, i) => i > 0 && f.t === h.frames[i - 1].t && f.s.e.every(e => !e) && h.t - (f.t - h.frames[0].t) > 1.5 && h.frames.slice(i).every(g => waiting(g.s) < 50)) }, { text: 'Change the bestseller’s price', done: h => h.used('price') > 0 }, { text: 'Show the new price within a second', done: h => h.used('price') > 0 && h.s.e[0]?.v === h.s.ver[0] && h.s.ver[0] > 0 && h.s.oldFor <= 1 && !stale(h.s) }],
      hints: ['A thousand readers want one answer. How many of them need to ask?', 'Turn on Share one lookup before you restart the cache.', 'The cached copy lives for 60 seconds. Something has to remove it when the price changes.'],
      learned: 'Sharing one lookup turns thousands of questions into one per book. Deleting the copy when the truth changes keeps it honest, and the expiry time stays as a safety net.',
      solve: [['set', { share: true }], ['set', { drop: true }], ['do', 'wipe'], ['wait', 25], ['do', 'price'], ['wait', 20]],
    },
  },
  prove: {
    title: 'Get Inkwell through launch night', say: 'Set up the cache for 4,000 visits a second. The tests run a normal minute, expire the bestseller, restart the cache and change a price. Memory for **36 books at most**.',
    start: { rate: 4000, size: 12, ttl: 5 }, hints: ['Start with what survives a restart, then look at size.', 'The tests check how old a price can get.', 'Books that don’t fit are looked up again and again. Sharing lookups limits how much that costs.'],
    checks: c0 => {
      const c = { ...c0, rate: 4000 }, seeds = [1, 2, 3]
      const calm = Math.max(...seeds.map(k => { const f = run(lab, c, 400, [], k).slice(100); return sum(f.map(x => busy(x.s))) / f.length }))
      const peak = (a: string) => Math.max(...seeds.map(k => Math.max(...run(lab, c, 240, [[200, a]], k).slice(200).map(f => waiting(f.s)))))
      const one = peak('expire'), all = peak('wipe'), old = Math.max(...seeds.map(k => run(lab, c, 420, [[100, 'price']], k).at(-1)!.s.oldFor))
      return [
        { name: 'A normal minute', pass: calm < 0.6, got: `The catalogue was ${Math.round(calm * 100)}% busy`, want: 'under 60%' },
        { name: 'The bestseller expires', pass: one < 50, got: `${num(one)} lookups waited at worst`, want: 'under 50' },
        { name: 'The cache restarts', pass: all < 50, got: `${num(all)} lookups waited at worst`, want: 'under 50' },
        { name: 'A price changes', pass: old <= 1, got: old ? `The old price was shown for ${num(old, 1)} seconds` : 'Nobody saw the old price', want: '1 second at most' },
        { name: 'Memory', pass: c.size <= 36, got: `Room for ${c.size} books`, want: '36 at most' },
      ]
    },
    answer: { size: 36, ttl: 40, jitter: true, share: true, drop: true }, wrong: [{ size: 36, ttl: 40, jitter: true, drop: true, share: false }, { size: 36, ttl: 40, share: true, drop: false }, { size: 12, ttl: 40, share: true, drop: true }, { size: 40, ttl: 40, share: true, drop: true }],
    questions: [
      { kind: 'number', ask: 'A page gets 5,000 visits a second and the cache finds 98% of them. How many reach the database each second?', unit: '/s', answer: 100, within: 1, right: 'Right. 2% of 5,000 is 100. At 99% it would be 50.', wrong: 'Work from the misses: 100% − 98% = 2% of 5,000.' },
      { kind: 'choice', ask: 'You add a cache and copies last ten minutes. Support says customers see old stock levels. What do you change first?', options: [{ text: 'Delete the copy whenever stock changes', right: true, why: 'Yes. The writer knows the moment the copy became wrong.' }, { text: 'Make the cache bigger', why: 'Size decides how much is found. The copies would be just as old.' }, { text: 'Cut the time to one second', why: 'It limits how old a copy gets, but every popular item is then fetched again each second.' }] },
      { kind: 'choice', ask: 'The cache restarts and the database falls over. Which change would have helped most?', options: [{ text: 'A longer expiry time', why: 'A restart removes every copy, whatever its expiry time.' }, { text: 'Letting one request per item through while the others wait', right: true, why: 'Yes. The database then sees one question per item, however large the crowd.' }, { text: 'Varying expiry times', why: 'That stops copies expiring together. A restart removes them all together anyway.' }] },
      { kind: 'order', ask: 'Put a cache-aside read in order.', items: ['Look in the cache', 'Miss, so ask the database', 'Store a copy with an expiry time', 'Return the answer'], right: 'Right. The shop does the fetching; the cache only stores.', wrong: 'The cache comes first, and the copy is stored once there is something to store.' },
    ],
    model: 'The shop looks in the cache first and asks the catalogue on a miss. Copies last 40 seconds, give or take a quarter, so they don’t expire together. Only one lookup per book runs at a time.\n\nWhen a price changes we save it, then delete the copy. If that delete fails, a reader could see the old price for up to about 50 seconds. **That is why the expiry time stays.**\n\nWe watch the share of visits found and the queue at the catalogue. If the cache is lost, the catalogue sees at most one question per book.',
    checklist: ['Says how old a cached value may be', 'Says what happens when the cache is empty', 'Says what happens when a value changes', 'Names one number to watch'],
    compare: { head: ['Way of writing', 'Good for', 'Watch out for'], rows: [['Cache-aside', 'Reading far more than writing', 'Old copies unless you delete them'], ['Write-through', 'Reading things just written', 'Slower writes; stores things nobody reads'], ['Write-back', 'Many writes to the same thing', 'Losing writes if the cache dies']] },
  },
}
export default lab
