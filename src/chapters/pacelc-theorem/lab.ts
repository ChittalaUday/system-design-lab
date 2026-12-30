import { clamp, num, run, type Lab } from '../../lab/kit.ts'
import type { SDot, Scene, Tone } from '../../scene/types.ts'

// One number, "copies of The Salt Orchard left", kept on 3 or 5 machines. Half a millisecond a tick.
// A message takes 0.5 ms inside a city and 7.5 ms between Leeds and Rotterdam, one way, and sometimes half a millisecond more.
// One writer in Leeds saves a new version every 10 ms, or as soon as the last one is confirmed. A checkout makes 8 such writes in a row.
// Launch day: each city makes 400 stock checks and 200 page views a second. Every question goes to all copies and waits for the first few replies.
// A copy with a slow disk needs 20 ms more to save. Anything unanswered after 60 ms has failed.
const DT = 0.5, NEAR = 0.5, FAR = 7.5, SLOW = 20, LIMIT = 60, STEPS = 8, CHECKS = 0.4, PAGES = 0.2
const SITES: Record<string, number[]> = { '3': [0, 0, 1], '5': [0, 0, 0, 1, 1] }
type C = { n: string; w: number; r: number; page: number; repair: boolean }
interface Part { a: number; b: number; v: number; late: boolean }
/** k: a write, a stock check or a page view. base and top are what this reader is owed: the last confirmed write, and the newest value already shown. */
interface Op { k: 'w' | 'c' | 'p'; f: number; at: number; v: number; base: number; top: number; p: Part[]; ph: number; has: boolean[]; done: boolean }
interface S { rep: number[]; slow: boolean[]; off: boolean[]; cut: boolean; ops: Op[]; ver: number; sure: number; top: number; next: number; lat: Record<string, number[]>; old: number; back: number; checks: number; pold: number; fail: number; failed: number[]; when: number }
const site = (c: C) => SITES[c.n]
const N = (c: C) => site(c).length
const W = (c: C) => Math.min(c.w, N(c)), R = (c: C) => Math.min(c.r, N(c)), P = (c: C) => Math.min(c.page, N(c))
const avg = (s: S, k: string) => { const l = s.lat[k]; return l?.length ? l.reduce((a, b) => a + b, 0) / l.length : 0 }
const checkout = (s: S) => avg(s, 'w0') * STEPS
const overlap = (c: C) => W(c) + R(c) > N(c)

function step(s: S, c: C, rnd: () => number, t: number) {
  const where = site(c), n = N(c)
  const trip = (f: number, i: number) => (where[i] === f ? NEAR : FAR) + (rnd() < 0.5 ? DT : 0)
  const reach = (f: number, i: number) => !s.off[i] && !(s.cut && where[i] !== f)
  const start = (k: Op['k'], f: number, v: number) => s.ops.push({ k, f, at: t, v, base: s.sure, top: s.top, ph: 1, done: false, has: Array(n).fill(false), p: where.map((_, i) => ({ a: t + trip(f, i), b: 0, v: -1, late: false })) })
  if (!s.ops.some(o => o.k === 'w' && !o.done) && t >= s.next) { start('w', 0, ++s.ver); s.next = t + 10 }
  for (const f of [0, 1]) { if (rnd() < CHECKS * DT) start('c', f, -1); if (rnd() < PAGES * DT) start('p', f, -1) }
  // Writes land first, then reads, so a reader never misses something that arrived in the same instant.
  for (const saving of [true, false]) for (const o of s.ops) if ((o.k === 'w' || o.ph === 2) === saving) o.p.forEach((m, i) => {
    if (m.b || m.a > t + 1e-6) return
    if (!reach(o.f, i)) { m.b = Infinity; return }
    if (saving && s.slow[i] && !m.late) { m.late = true; m.a += SLOW; return }
    if (saving) s.rep[i] = Math.max(s.rep[i], o.v)
    m.v = s.rep[i]; m.b = t + trip(o.f, i)
  })
  // An answer goes out early; what is still on its way to the other copies keeps going.
  const over = (o: Op) => { o.done = true }
  const finish = (o: Op) => {
    const key = o.k + o.f
    s.lat[key] = [...(s.lat[key] ?? []).slice(o.k === 'w' ? -3 : -11), t - o.at]
    if (o.k === 'w') s.sure = o.v
    else if (o.k === 'p') { if (o.v < o.base) s.pold++ }
    else { s.checks++; if (o.v < o.base) { s.old++; s.when = t } else if (o.v < o.top) { s.back++; s.when = t } s.top = Math.max(s.top, o.v) }
    over(o)
  }
  for (const o of s.ops) if (!o.done) {
    const back = o.p.map((m, i) => ({ ...m, i })).filter(m => m.b && m.b <= t + 1e-6).sort((a, b) => a.b - b.b)
    if (o.k === 'w') { if (back.length >= W(c)) finish(o) }
    else if (o.ph === 1) {
      const need = o.k === 'c' ? R(c) : P(c)
      if (back.length >= need) {
        const got = back.slice(0, need); o.v = Math.max(...got.map(m => m.v)); for (const m of got) if (m.v >= o.v) o.has[m.i] = true
        // Before answering, make sure any later check must meet a copy that has this value.
        if (o.k === 'c' && c.repair && o.has.filter(Boolean).length < n - R(c) + 1) { o.ph = 2; o.p = where.map((_, i) => ({ a: t + trip(o.f, i), b: 0, v: -1, late: false })) } else finish(o)
      }
    } else { for (const m of back) o.has[m.i] = true; if (o.has.filter(Boolean).length >= n - R(c) + 1) finish(o) }
    if (!o.done && t - o.at >= LIMIT) { s.fail++; s.failed[o.f]++; s.when = t; over(o) }
  }
  s.ops = s.ops.filter(o => !o.done || ((o.k === 'w' || o.ph === 2) && o.p.some(m => !m.b)))
}
const COPY = (c: C, i: number) => `${site(c)[i] ? 'Rotterdam' : 'Leeds'} ${site(c).slice(0, i + 1).filter(x => x === site(c)[i]).length}`
function view(s: S, c: C, t: number): Scene {
  const where = site(c), n = N(c), xs = n === 3 ? [150, 290, 570] : [90, 200, 310, 520, 640], newest = Math.max(...s.rep.slice(0, n))
  const dots: SDot[] = s.ops.filter(o => o.k === 'w').flatMap(w => w.p.flatMap((m, i) => { const far = where[i] ? FAR : NEAR; return m.b === Infinity ? [] : m.b ? (m.b > t ? [{ id: `b${w.v}-${i}`, from: `c${i}`, to: 'l', p: clamp(1 - (m.b - t) / far, 0, 1), tone: 'ok' as Tone }] : []) : m.late ? [] : [{ id: `a${w.v}-${i}`, from: 'l', to: `c${i}`, p: clamp(1 - (m.a - t) / far, 0, 1), tone: 'info' as Tone }] }))
  const rows: [string, string][] = [['One write', 'w0'], ['Stock check, Leeds', 'c0'], ['Stock check, Rotterdam', 'c1'], ['Page, Leeds', 'p0'], ['Page, Rotterdam', 'p1']]
  return {
    h: 500,
    zones: [{ id: 'z0', x: 14, y: 12, w: 372, h: 276, name: 'Leeds' }, { id: 'z1', x: 440, y: 12, w: 266, h: 276, name: 'Rotterdam' }],
    nodes: [
      ...where.map((_, i) => ({ id: 'c' + i, kind: 'db' as const, x: xs[i], y: 215, name: COPY(c, i), sub: s.off[i] ? 'stopped' : s.slow[i] ? `v${s.rep[i]}, slow disk` : `v${s.rep[i]}`, off: s.off[i], tone: (s.slow[i] ? 'warn' : s.rep[i] === newest ? 'ok' : 'plain') as Tone, act: `disk:${i}` })),
      { id: 'l', kind: 'shop', x: 200, y: 72, name: 'Shop', sub: 'checks, pages and sales' }, { id: 'r', kind: 'shop', x: 575, y: 72, name: 'Shop', sub: 'checks and pages' },
    ],
    links: [...where.map((f, i) => ({ from: 'l', to: 'c' + i, cut: s.cut && f === 1 && i === n - 1, dash: s.cut && f === 1 })), ...where.map((f, i) => ({ from: 'r', to: 'c' + i, dash: s.cut && f === 0 }))],
    dots,
    bars: [{ id: 'b', x: 30, y: 326, w: 400, title: 'Average wait', max: 32, items: rows.map(([name, k]) => ({ name, v: avg(s, k), text: s.lat[k]?.length ? `${avg(s, k).toFixed(1)} ms` : 'none yet', tone: (avg(s, k) > 10 ? 'warn' : 'info') as Tone })) }],
    grids: [{ id: 'q', x: 490, y: 326, cols: n, size: 30, wide: 190 / n, title: `W + R ${overlap(c) ? '>' : '≤'} N: ${W(c)} + ${R(c)}, ${n}`, cells: [...where.map((_, i) => ({ t: i < W(c) ? 'W' : '', tone: (i < W(c) ? 'info' : 'dim') as Tone })), ...where.map((_, i) => ({ t: i >= n - R(c) ? 'R' : '', tone: (i >= n - R(c) ? 'warn' : 'dim') as Tone }))] }],
    texts: [{ id: 'k', x: 490, y: 408, t: overlap(c) ? 'At worst they still share\na copy, so a check meets\nthe last confirmed sale.' : 'They may share no copy,\nso a check can miss a\nconfirmed sale.', tone: overlap(c) ? 'dim' : 'bad' }],
  }
}
const steady = (h: { held: (n: number, ok: (s: S, c: C) => boolean) => boolean; frames: { s: S }[] }, n: number, get: (s: S) => number) => h.frames.length > n && get(h.frames.at(-1)!.s) === get(h.frames[h.frames.length - 1 - n].s)
const lab: Lab<S, C> = {
  dt: DT, unit: 'ms', ms: 90,
  cfg: { n: '3', w: 3, r: 1, page: 1, repair: false },
  controls: [
    { id: 'n', label: 'Copies (N)', kind: 'choice', options: [{ value: '3', label: '3 copies' }, { value: '5', label: '5 copies' }] },
    { id: 'w', label: 'A write waits for (W)', kind: 'number', min: 1, max: 5, unit: 'copies' },
    { id: 'r', label: 'A stock check waits for (R)', kind: 'number', min: 1, max: 5, unit: 'copies' },
    { id: 'page', label: 'A page view waits for', kind: 'number', min: 1, max: 5, unit: 'copies' },
    { id: 'repair', label: 'Pass it on before answering', kind: 'toggle', note: 'A check that finds a new value first makes sure enough copies have it' },
  ],
  init: () => ({ rep: Array(5).fill(0), slow: Array(5).fill(false), off: Array(5).fill(false), cut: false, ops: [], ver: 0, sure: 0, top: 0, next: 0, lat: {}, old: 0, back: 0, checks: 0, pold: 0, fail: 0, failed: [0, 0], when: -99 }),
  // More copies means new copies: they start with the newest value and nothing in flight.
  step: (s, c, rnd, t) => { if (s.ops.some(o => o.p.length !== N(c))) { s.ops = []; s.rep = s.rep.map(() => s.ver); s.sure = s.ver } step(s, c, rnd, t) },
  view,
  actions: [
    { id: 'disk', label: 'Slow the disk of Leeds 2', tone: 'bad', run: (s, _c, _r, a) => { const i = a === '' ? 1 : +a; s.slow[i] = !s.slow[i]; s.off[i] = false } },
    { id: 'stop', label: 'Stop Leeds 2', tone: 'bad', when: s => !s.off[1], run: s => { s.off[1] = true; s.slow[1] = false } },
    { id: 'cut', label: 'Cut Rotterdam off', tone: 'bad', when: s => !s.cut, run: s => { s.cut = true } },
    { id: 'mend', label: 'Mend everything', tone: 'ok', when: s => s.cut || s.off.some(Boolean) || s.slow.some(Boolean), run: s => { s.cut = false; s.off = s.off.map(() => false); s.slow = s.slow.map(() => false) } },
  ],
  say: (s, c) => {
    if (s.cut && W(c) > site(c).filter((f, i) => !f && !s.off[i]).length) return 'Rotterdam is cut off, and Leeds hasn’t enough copies to confirm a write alone. Nothing can be sold anywhere.'
    if (s.cut) return R(c) > site(c).filter(f => f).length ? 'Rotterdam is cut off. Leeds sells as usual, and stock checks in Rotterdam get no answer.' : 'Rotterdam is cut off. It still answers, from copies that are falling behind.'
    if (s.back && overlap(c) && !c.repair) return `${num(s.back)} ${s.back === 1 ? 'check has' : 'checks have'} shown an older number than somebody had already seen, although W + R is more than N.`
    if (!overlap(c)) return s.old ? `${num(s.old)} stock ${s.old === 1 ? 'check has' : 'checks have'} missed a sale that was already confirmed.` : 'A stock check may ask only copies that haven’t heard about the last sale.'
    if (c.repair && avg(s, 'c0') > 6) return 'The copies disagree, so a check in Leeds passes the new value on to Rotterdam before it answers.'
    if (W(c) <= site(c).filter(f => !f).length && avg(s, 'w0') > 10) return 'Leeds can’t confirm a write quickly on its own any more, so every write waits for Rotterdam.'
    return W(c) > site(c).filter(f => !f).length ? `Every write waits for Rotterdam. A checkout makes ${STEPS} of them, one after another.` : 'A write is confirmed by copies in Leeds. Rotterdam hears about it 8 ms later.'
  },
  readouts: s => [{ name: `A checkout, ${STEPS} writes`, value: `${num(checkout(s))} ms`, tone: checkout(s) > 30 ? 'warn' : 'ok' }, { name: 'Checks that missed a sale', value: num(s.old), tone: s.old ? 'bad' : 'plain' }, { name: 'Checks that went backwards', value: num(s.back), tone: s.back ? 'bad' : 'plain' }, { name: 'Old pages', value: num(s.pold) }, { name: 'No answer in 60 ms', value: num(s.fail), tone: s.fail ? 'bad' : 'plain' }],
  charts: [
    { title: 'A checkout takes', unit: ' ms', floor: 40, limit: { value: 30, label: 'Goal' }, series: [{ name: 'Checkout', get: s => Math.round(checkout(s)) }] },
    { title: 'Wrong stock checks', floor: 5, series: [{ name: 'Missed a sale', get: s => s.old }, { name: 'Went backwards', get: s => s.back }] },
  ],
  missions: {
    explore: {
      title: 'Nothing is broken, and it’s slow', say: 'Every link works. Each write still waits for **all three copies**, and one of them is across the North Sea. A checkout makes 8 writes. Change how many copies a write and a check wait for.',
      setup: { script: [['wait', 60]] },
      tasks: [{ text: 'Get a checkout under 30 ms', done: h => checkout(h.s) > 0 && checkout(h.s) < 30 }, { text: 'See a stock check miss a sale that was confirmed', done: h => h.ever(s => s.old > 0) }, { text: 'Keep checkouts under 30 ms and run 60 ms with no check missing a sale', done: h => h.held(120, s => checkout(s) < 30) && steady(h, 120, s => s.old) }],
      hints: ['Waiting for two copies means the two nearest. Both are in Leeds.', 'Now a check that asks one copy in Rotterdam can get old news. Let it run.', 'If a write reaches 2 of 3 and a check asks 2 of 3, they must share one. Set both to 2.'],
      learned: 'There was no fault and you still had to choose: wait for the far copy, or risk an old answer. That’s the **else** in PACELC.',
      solve: [['set', { w: 2 }], ['wait', 90], ['set', { r: 2 }], ['wait', 150]],
    },
    simulate: {
      title: 'Give each question its own answer', say: 'Now there are five copies: three in Leeds and two in Rotterdam. **Stock checks must never miss a confirmed sale.** Pages only have to be quick. Find settings where both cities are happy.',
      setup: { cfg: { n: '5', w: 5, r: 1, page: 5 }, script: [['wait', 70]] },
      tasks: [{ text: 'Get a checkout under 30 ms', done: h => checkout(h.s) > 0 && checkout(h.s) < 30 }, { text: 'Show pages in Rotterdam in under 3 ms', done: h => avg(h.s, 'p1') > 0 && avg(h.s, 'p1') < 3 }, { text: 'Do both for 50 ms, with no check missing a sale and Leeds checks under 5 ms', done: h => h.held(100, (s, c) => overlap(c) && checkout(s) < 30 && avg(s, 'p1') < 3 && avg(s, 'c0') < 5) && steady(h, 100, s => s.old) }],
      hints: ['How many copies can confirm a write without leaving Leeds?', 'If a write waits for 3 of 5, how many must a check ask so that the two groups always meet?', 'A page can ask a single copy. It may be a sale or two behind, and that’s allowed.'],
      learned: 'The setting belongs to the question, not to the database. A stock check in Rotterdam still costs a trip to Leeds, and a page there costs nothing.',
      solve: [['set', { w: 3 }], ['set', { r: 3 }], ['set', { page: 1 }], ['wait', 230]],
    },
    break: {
      title: 'Break the famous rule', say: 'Two and two is more than three, so every check meets the last confirmed sale. People conclude that this behaves like a single copy. **Slow the disk of one Leeds copy** and watch two readers disagree about time.',
      setup: { cfg: { n: '3', w: 2, r: 2 }, script: [['wait', 40]] },
      tasks: [{ text: 'See 2 checks go backwards while W + R is more than N', done: h => h.ever((s, c) => s.back >= 2 && overlap(c)) }, { text: 'Cut Rotterdam off and see a check there get no answer', done: h => h.used('cut') > 0 && h.s.failed[1] > 0 }, { text: 'See Leeds confirm 3 more sales during the cut', done: h => h.used('cut') > 0 && h.s.cut && (() => { const f = h.frames.find(x => x.s.cut); return !!f && h.s.sure - f.s.sure >= 3 })() }],
      hints: ['Click the copy called Leeds 2, or use the button. Then press play.', 'One reader meets the copy that has the new number. The next meets two that don’t, because the write is still on its way.', 'Checks give up after 60 ms, so give the cut some time.'],
      learned: 'Overlap protects a write that has **finished**. While a write is on its way, one reader can see the new value and the next can see the old one. So W + R > N isn’t enough to behave like one copy.',
      solve: [['do', 'disk'], ['wait', 160], ['do', 'cut'], ['wait', 150]],
    },
    fix: {
      title: 'Never go backwards', say: 'Leeds 2 still has its slow disk. Make stock checks behave as if there were **one copy**: never missing a sale, never going back in time. It has to survive losing a copy too.',
      setup: { cfg: { n: '3', w: 2, r: 2 }, script: [['do', 'disk'], ['wait', 60]] },
      tasks: [{ text: 'Run 60 ms on the slow disk with no check wrong', done: h => h.held(120, s => s.slow.some(Boolean)) && steady(h, 120, s => s.old + s.back) && (h.c.repair && overlap(h.c) || R(h.c) === N(h.c)) }, { text: 'Stop that copy, and keep everybody answered for 70 ms', done: h => h.held(140, s => s.off[1]) && steady(h, 140, s => s.fail) && steady(h, 140, s => s.old + s.back) && overlap(h.c) && h.c.repair }, { text: 'Mend it and get a checkout under 30 ms', done: h => h.used('mend') > 0 && !h.s.off[1] && !h.s.slow[1] && h.c.repair && overlap(h.c) && checkout(h.s) < 30 }],
      hints: ['Asking all three copies would do it. Then stop one of them and see.', 'The trouble is a reader who has seen a value that few copies hold. What could that reader do before answering?', 'Turn on Pass it on before answering, and keep 2 and 2.'],
      learned: 'The reader helps to finish the write before saying what it saw. Later readers then have to meet it. It costs a second trip, but only when the copies disagree.',
      solve: [['set', { repair: true }], ['wait', 170], ['do', 'stop'], ['wait', 160], ['do', 'mend'], ['wait', 130]],
    },
  },
  prove: {
    title: 'Set the numbers for an ordinary Tuesday', say: 'No cut today, only distance. Checkouts must be quick, **stock checks must behave like one copy**, and pages must be instant in both cities. The tests also slow a disk and stop a machine.',
    start: { n: '3', w: 3, r: 1, page: 2, repair: false }, hints: ['Which copies can a Leeds write wait for without crossing the sea?', 'Pages and stock checks don’t need the same setting.', 'W + R > N is needed, and it isn’t the whole answer.'],
    checks: c => {
      const seeds = [1, 2], calm = seeds.map(k => run(lab, c, 260, [], k).at(-1)!.s), slow = [1, 2, 3].map(k => run(lab, c, 400, [[20, 'disk']], k).at(-1)!.s), stop = seeds.map(k => run(lab, c, 300, [[20, 'stop']], k).at(-1)!.s)
      const buy = Math.max(...calm.map(checkout)), old = slow.reduce((a, s) => a + s.old, 0), back = slow.reduce((a, s) => a + s.back, 0), page = Math.max(...calm.flatMap(s => [avg(s, 'p0'), avg(s, 'p1')])), here = Math.max(...calm.map(s => avg(s, 'c0'))), fail = stop.reduce((a, s) => a + s.fail, 0)
      return [
        { name: 'A checkout', pass: buy < 30, got: `8 writes take ${num(buy)} ms`, want: 'under 30 ms' },
        { name: 'No missed sale', pass: !old, got: old ? `${old} checks missed a confirmed sale` : 'Every check knew about every confirmed sale', want: 'none' },
        { name: 'Never backwards', pass: !back, got: back ? `${back} checks showed an older number than one already seen` : 'No check went back in time', want: 'none' },
        { name: 'Pages', pass: page < 3, got: `A page waits ${num(page, 1)} ms in the slower city`, want: 'under 3 ms' },
        { name: 'Stock checks in Leeds', pass: here < 5, got: `${num(here, 1)} ms on average`, want: 'under 5 ms' },
        { name: 'One machine stops', pass: !fail, got: fail ? `${fail} requests got no answer` : 'Everyone was answered', want: 'no failures' },
      ]
    },
    answer: { n: '3', w: 2, r: 2, page: 1, repair: true }, wrong: [{ w: 2, r: 2, page: 1, repair: false }, { w: 2, r: 1, page: 1, repair: false }, { w: 3, r: 1, page: 1, repair: true }, { w: 1, r: 3, page: 1, repair: false }, { w: 2, r: 2, page: 2, repair: true }, { n: '5', w: 3, r: 2, page: 1, repair: true }],
    questions: [
      { kind: 'number', ask: 'There are 5 copies and a write waits for 4. How many must a read ask, at least, to be sure of meeting a confirmed write?', unit: 'copies', answer: 2, within: 0, right: 'Right. One copy may have missed the write, so two can’t both have.', wrong: 'Up to 5 − 4 copies may not have the write. Ask one more than that.' },
      { kind: 'choice', ask: 'A database keeps selling on both sides of a cut and sorts it out later. On normal days it answers from the nearest copy. What is it in PACELC terms?', options: [{ text: 'PC/EC', why: 'That one refuses during a cut and waits on normal days, so it’s the opposite on both counts.' }, { text: 'PA/EL', right: true, why: 'Yes. In a partition it chooses availability; else, it chooses latency.' }, { text: 'PA/EC', why: 'The first half is right. On normal days, though, answering from the nearest copy puts latency first.' }] },
      { kind: 'choice', ask: 'With W + R > N, two checkouts both read “1 left” and both write “0 left”. What went wrong?', options: [{ text: 'The groups didn’t overlap', why: 'They did. Both checkouts read the newest number there was.' }, { text: 'A disk was slow', why: 'It can happen with perfect disks. Nothing here was late.' }, { text: 'Reading and then writing are two steps, and quorums don’t join them', right: true, why: 'Yes. To take the last copy safely you need one step that checks and writes together, such as a compare-and-set or a transaction.' }] },
      { kind: 'choice', ask: 'Leeds and Rotterdam are 15 ms apart, there and back. A page in Rotterdam makes 20 reads, one after another, each needing an answer from Leeds. What helps most?', options: [{ text: 'Decide which of the 20 may be slightly old, and read those locally', right: true, why: 'Yes. Most of what’s on a page can be a moment behind, and each one saves 15 ms.' }, { text: 'Faster machines in Leeds', why: 'The time goes on the journey, not on the work.' }, { text: 'A wider cable', why: 'More bandwidth carries more at once. It doesn’t bring Leeds nearer.' }] },
    ],
    model: 'We keep three copies: two in Leeds, in separate halls, and one in Rotterdam. A sale waits for two copies, which are normally the two in Leeds, so a checkout takes about 15 ms instead of about 130.\n\nStock checks ask two copies, and pass a new value on before showing it. Pages ask one and may be a moment behind.\n\n**What it costs:** for about 8 ms after a sale, it exists only in Leeds. If all of Leeds were lost in that moment, so would the sale be. Stock checks from Rotterdam take 15 ms, because they have to ask Leeds.',
    checklist: ['Separates a normal day from a day with a cut', 'Chooses per operation', 'Knows that W + R > N isn’t the whole promise', 'Says what could be lost with the nearest copies only'],
    compare: { head: ['On a normal day', 'Good for', 'Watch out for'], rows: [['Wait for every copy', 'Reads that are fast anywhere', 'The slowest or a stopped copy blocks every write'], ['Wait for a majority', 'Stock, orders, balances', 'Readers far from the majority pay for the trip'], ['Wait for the nearest', 'Pages, reviews, history', 'Old answers, and writes lost with one machine']] },
  },
}
export default lab
