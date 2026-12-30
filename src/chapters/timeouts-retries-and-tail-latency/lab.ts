import { clamp, num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// Checkout calls Payments. Payments finishes 1,000 calls a second, oldest first. Turning a call away costs a tenth of doing it.
// Once started, a call takes 0.1 to 0.4 s, but 3 in 100 get stuck for 2 s (a pause, a lost packet). Stuck calls don't use up Payments.
// A caller who stops waiting doesn't remove its call from the queue. Readers keep arriving whatever happens.
// Calls that arrive in the same tenth of a second and are on the same try are counted together, with their average age.
const CAP = 100, TURN = 0.1, SEC = 10, HICCUP = 20
const TOOK: [number, number][] = [[1, 0.55], [2, 0.3], [3, 0.09], [4, 0.03], [20, 0.03]]
type C = { rate: number; timeout: number; retries: number; wait: string; budget: number; limit: number; skip: boolean }
/** at: when this try was sent. k: earlier tries. w: ticks the reader had already waited. n: how many. */
interface Batch { at: number; k: number; w: number; n: number }
interface Row { first: number; tries: number[]; ok: number; late: number; away: number; lost: number; lat: [number, number][] }
interface S { i: number; q: Batch[]; out: Batch[]; due: Batch[]; down: number; since: number; tokens: number; hist: Row[]; orders: number; lost: number; hurt: number }
const tot = (s: S, f: (r: Row) => number) => s.hist.length ? sum(s.hist.map(f)) * SEC / s.hist.length : 0
const tries = (s: S) => tot(s, r => sum(r.tries)), good = (s: S) => tot(s, r => r.ok), first = (s: S) => tot(s, r => r.first)
/** Of the orders settled in the last second, the share that was paid. Orders still hanging count against it once they’re over a fifth. */
const paid = (s: S) => first(s) ? good(s) / Math.max(good(s) + tot(s, r => r.lost), first(s) * 0.8) : 1
const queued = (s: S) => sum(s.q.map(q => q.n))
/** Of readers whose order was settled, paid or lost. */
const slow = (s: S) => { const l = s.hist.flatMap(h => h.lat).sort((a, b) => a[0] - b[0]), n = sum(l.map(x => x[1])); let a = 0; for (const [v, k] of l) if ((a += k) >= n * 0.99) return v / SEC; return 0 }
const dead = (s: S, c: C) => sum(s.q.filter(q => s.i - q.at >= c.timeout * SEC).map(q => q.n))
const stuck = (s: S) => s.since > 0 && paid(s) < 0.5

function step(s: S, c: C, rnd: () => number) {
  const i = ++s.i, T = Math.round(c.timeout * SEC), part = (x: number) => Math.floor(x) + (rnd() < x % 1 ? 1 : 0)
  const row: Row = { first: poisson(c.rate / SEC, rnd), tries: [0, 0, 0, 0], ok: 0, late: 0, away: 0, lost: 0, lat: [] }
  const again = (b: Batch, from: number) => { // this try failed: try again, or lose the order
    let n = b.k < c.retries ? b.n : 0
    if (c.budget < 300) { n = Math.min(n, Math.floor(s.tokens)); s.tokens -= n }
    row.lost += b.n - n; if (b.n > n) row.lat.push([b.w + i - from, b.n - n])
    const gap = c.wait === 'none' ? 1 : c.wait === 'fixed' ? 5 : 5 * 2 ** b.k, parts = c.wait === 'jitter' ? gap * 2 : 1
    for (let j = 0, left = n; j < parts && left > 0; j++) { const m = Math.min(left, part(left / (parts - j))); left -= m; if (!m) continue; const at = i + (parts > 1 ? j + 1 : gap), same = s.due.find(d => d.at === at && d.k === b.k + 1), w = b.w + at - from; if (same) { same.w = (same.w * same.n + w * m) / (same.n + m); same.n += m } else s.due.push({ at, k: b.k + 1, w, n: m }) }
  }
  s.tokens = Math.min((c.rate * c.budget) / 100, s.tokens + (row.first * c.budget) / 100)
  const come = [{ at: i, k: 0, w: 0, n: row.first }, ...s.due.filter(d => d.at <= i)].filter(b => b.n > 0); s.due = s.due.filter(d => d.at > i)
  let room = Math.max(0, c.limit - queued(s)), left = sum(come.map(b => b.n))
  for (const b of come) { const a = Math.min(b.n, room, part((room * b.n) / left)); left -= b.n; room -= a; row.tries[b.k] += b.n; if (a) { s.q.push({ ...b, n: a }); s.out.push({ ...b, n: a }) } if (b.n > a) { row.away += b.n - a; again({ ...b, n: b.n - a }, i) } }
  if (s.down) { s.down--; if (!s.down) s.since = 1 } else {
    if (s.since) s.since++
    let can = Math.max(0, CAP - row.away * TURN)
    while (s.q.length && can > 0) {
      const b = s.q[0], age = i - b.at
      if (c.skip && age >= T) { const n = Math.min(b.n, Math.ceil(can / TURN)); b.n -= n; can -= n * TURN; row.away += n }
      else {
        const n = Math.min(b.n, Math.ceil(can)), o = s.out.find(x => x.at === b.at && x.k === b.k); b.n -= n; can -= n
        let rest = n
        for (const [d, p] of TOOK) { const m = d === 20 ? rest : Math.min(rest, part(n * p)); rest -= m; if (!m) continue; if (o && age + d <= T) { o.n -= m; row.ok += m; row.lat.push([b.w + age + d, m]) } else row.late += m }
      }
      if (!b.n) s.q.shift()
    }
  }
  for (const o of s.out) if (i - o.at >= T && o.n > 0) { again(o, o.at); o.n = 0 }
  s.out = s.out.filter(o => o.n > 0)
  s.orders += row.first; s.lost += row.lost; s.hurt += row.lost
  s.hist = [...s.hist.slice(-(SEC - 1)), row]
}

function view(s: S, c: C): Scene {
  const q = queued(s), d = dead(s, c), all = tries(s), hot: Tone = s.down ? 'bad' : all > 1000 ? 'bad' : all > 850 ? 'warn' : 'info', cells = 100
  // The queue, oldest first. Each square is 50 calls; red ones have nobody waiting.
  const front: Tone[] = []; let acc = 0; for (const b of s.q) { acc += b.n; const gone = s.i - b.at >= c.timeout * SEC; while (front.length < Math.ceil(acc / 50) && front.length < cells) front.push(gone ? 'bad' : 'ok') }
  return {
    h: 450,
    nodes: [
      { id: 'u', kind: 'users', x: 80, y: 75, name: 'Readers' }, { id: 'c', kind: 'server', x: 300, y: 75, name: 'Checkout', sub: `waits ${c.timeout} s, retries ${c.retries}` },
      { id: 'p', kind: 'server', x: 600, y: 75, name: 'Payments', sub: s.down ? `paused, ${num(s.down / SEC, 1)} s left` : `${num(all / 10)}% of what it can do`, off: s.down > 0, tone: hot, fill: clamp(all / 1000, 0, 1), act: s.down ? undefined : 'hiccup' },
    ],
    links: [{ from: 'u', to: 'c', flow: 1.3, label: `${num(first(s))} orders/s` }, { from: 'c', to: 'p', flow: clamp(all / 600, 0, 3), tone: hot === 'info' ? undefined : hot, label: `${num(all)} tries/s` }],
    grids: [{ id: 'q', x: 70, y: 185, cols: 25, size: 23, title: `Queue at Payments, oldest first: ${num(q)} calls, 50 to a square`, cells: Array.from({ length: cells }, (_, i) => ({ tone: i * 50 >= c.limit ? 'dim' : front[i] ?? 'plain', solid: !!front[i], t: front[i] === 'bad' ? '×' : undefined })) }],
    texts: [{ id: 'key', x: 70, y: 294, t: d ? `Red ×: the caller has stopped waiting, but the call is still in line (${num(d)})` : q > 25 ? 'Green: somebody is still waiting for the answer' : 'The queue is empty', tone: d ? 'bad' : 'dim' }],
    bars: [
      { id: 'tries', x: 70, y: 335, w: 275, max: 1500, title: 'Tries arriving each second', items: ['First try', 'Second', 'Third', 'Fourth'].map((name, k) => { const v = tot(s, r => r.tries[k]); return { name, v, text: num(v), tone: k ? 'warn' as Tone : 'info' as Tone } }) },
      { id: 'work', x: 375, y: 335, w: 275, max: 1500, title: 'What came of them', items: [{ name: 'Paid in time', v: good(s), text: num(good(s)), tone: 'ok' }, { name: 'Done too late', v: tot(s, r => r.late), text: num(tot(s, r => r.late)), tone: 'bad' }, { name: 'Turned away', v: tot(s, r => r.away), text: num(tot(s, r => r.away)), tone: 'warn' }, { name: 'Orders lost', v: tot(s, r => r.lost), text: num(tot(s, r => r.lost)), tone: 'bad' }] },
    ],
  }
}
const calm = (over: Partial<C>) => ({ rate: 750, timeout: 1, retries: 3, wait: 'none', budget: 300, limit: 5000, skip: false, ...over })
const lab: Lab<S, C> = {
  dt: 0.1, ms: 90,
  cfg: calm({}),
  controls: [
    { id: 'rate', label: 'Orders', kind: 'number', min: 100, max: 1000, step: 50, unit: '/s' },
    { id: 'timeout', label: 'Give up on a try after', kind: 'number', min: 0.1, max: 3, step: 0.1, unit: 's' },
    { id: 'retries', label: 'Extra tries', kind: 'number', min: 0, max: 3 },
    { id: 'wait', label: 'Wait before trying again', kind: 'choice', options: [{ value: 'none', label: 'Don’t wait' }, { value: 'fixed', label: 'Half a second' }, { value: 'double', label: 'Double it each time' }, { value: 'jitter', label: 'Double it, at random' }], when: c => c.retries > 0 },
    { id: 'budget', label: 'Retry budget', kind: 'number', min: 10, max: 300, step: 10, unit: '% of orders', note: 'Past this, Checkout fails the order at once. 300% is no limit.', when: c => c.retries > 0 },
    { id: 'limit', label: 'Longest queue at Payments', kind: 'number', min: 100, max: 5000, step: 100, unit: 'calls', note: 'When it’s full, new calls are turned away' },
    { id: 'skip', label: 'Skip calls nobody waits for', kind: 'toggle', note: 'Checkout sends its deadline along' },
  ],
  init: () => ({ i: 0, q: [], out: [], due: [], down: 0, since: 0, tokens: 0, hist: [], orders: 0, lost: 0, hurt: 0 }),
  step, view,
  actions: [{ id: 'hiccup', label: 'Pause Payments for 2 seconds', tone: 'bad', when: s => !s.down, run: s => { s.down = HICCUP; s.since = 0; s.hurt = 0 } }],
  say: (s, c) => s.down ? 'Payments has paused. Calls keep arriving and join the queue.' : stuck(s) ? `The pause ended ${num(s.since / SEC)} s ago, and ${Math.round(paid(s) * 100)} in 100 orders get paid. ${dead(s, c) > queued(s) / 2 ? 'Payments is working through calls that nobody is waiting for.' : 'New tries keep it full.'}` : tries(s) > 1000 ? 'More tries are arriving than Payments can finish.' : tot(s, r => r.away) > 20 ? 'Payments is turning some calls away so that the rest are answered in time.' : dead(s, c) ? 'The queue still holds calls whose callers have left, but it’s shrinking.' : `Payments is keeping up. ${num(Math.max(0, tries(s) - first(s)))} tries a second are repeats.`,
  readouts: s => [{ name: 'Orders paid', value: `${num(paid(s) * 100, 0)}%`, tone: paid(s) < 0.9 ? 'bad' : 'ok' }, { name: 'Extra work from retries', value: `${num(first(s) ? Math.max(0, tries(s) / first(s) - 1) * 100 : 0)}%`, tone: tries(s) > first(s) * 1.5 ? 'bad' : 'plain' }, { name: 'Slowest 1 in 100', value: slow(s) ? `${num(slow(s), 1)} s` : 'waiting', tone: slow(s) > 1 ? 'warn' : 'plain' }, { name: 'Lost since the last pause', value: num(s.hurt), tone: s.hurt > 1000 ? 'bad' : 'plain' }],
  charts: [
    { title: 'Tries and paid orders', unit: '/s', floor: 1500, limit: { value: 1000, label: 'Payments can do 1,000' }, series: [{ name: 'Tries', get: s => Math.round(tries(s)) }, { name: 'Paid', get: s => Math.round(good(s)) }] },
    { title: 'Slowest 1 in 100', unit: 's', floor: 2, series: [{ name: 'Slowest 1%', get: slow }] },
  ],
  missions: {
    explore: {
      title: 'Give a failed payment another chance', say: 'Payments is healthy, yet about **3 calls in 100 get stuck** and never answer in time. Checkout tries once and gives up. Let it try again, then pause Payments and watch the queue.',
      setup: { cfg: calm({ rate: 400, retries: 0 }), script: [['wait', 15]] },
      tasks: [{ text: 'Get at least 98% of orders paid for 3 seconds', done: h => h.c.retries > 0 && h.held(30, s => first(s) > 0 && paid(s) >= 0.98) }, { text: 'Pause Payments and find calls in line that nobody is waiting for', done: h => h.used('hiccup') > 0 && dead(h.s, h.c) > 100 }, { text: 'Watch it recover: 95% paid, a second or more after the pause', done: h => h.held(10, s => s.since > 10 && paid(s) >= 0.95) }],
      hints: ['The setting is called Extra tries.', 'One extra try is enough. Two stuck calls in a row are rare.', 'With one extra try, press Pause Payments and wait. A red × is a call whose caller has left.'],
      learned: 'A stuck call is usually bad luck, so a second try nearly always works. But a caller that gives up leaves its old call in the queue, and Payments will still do that work.',
      solve: [['set', { retries: 1 }], ['wait', 45], ['do', 'hiccup'], ['wait', 75]],
    },
    simulate: {
      title: 'Choose how long to wait', say: 'It’s a Saturday: **800 orders a second**. Checkout waits 2.5 seconds before it tries again, so unlucky readers wait too. Shorten the wait to help them. Go too short, and Checkout gives up on calls that were about to answer.',
      setup: { cfg: calm({ rate: 800, timeout: 2.5, retries: 2, limit: 300 }) },
      tasks: [{ text: 'Give up so early that retries add 30% extra work', done: h => h.ever(s => s.hist.length >= SEC && tries(s) > first(s) * 1.3) }, { text: 'Get the slowest 1 in 100 under 0.75 s for 2 seconds', done: h => h.held(20, s => paid(s) > 0.9 && slow(s) < 0.75) }, { text: 'Do that with less than 10% extra work', done: h => h.held(20, s => paid(s) > 0.9 && slow(s) < 0.75 && tries(s) < first(s) * 1.1) }],
      hints: ['Payments answers most calls in 0.1 to 0.4 seconds.', 'Try 0.1 first and watch the tries climb. Then raise it a step at a time.', 'Just above the slowest normal answer is the place to be: 0.4 seconds.'],
      learned: 'Look at how long the other side normally takes, and set the timeout a little above its slow end. Readers then wait for a second try only when the first is truly stuck.',
      solve: [['wait', 15], ['set', { timeout: 0.1 }], ['wait', 25], ['set', { timeout: 0.4 }], ['wait', 60]],
    },
    break: {
      title: 'Turn two seconds into an outage', say: 'An ordinary Friday: **750 orders a second**, a quarter of Payments standing idle, three extra tries. Pause Payments for two seconds. Then keep watching after the pause has ended.',
      setup: { cfg: calm({}), script: [['wait', 20]] },
      tasks: [{ text: 'Pause Payments', done: h => h.used('hiccup') > 0 }, { text: 'See under half of orders paid 8 seconds after the pause ended', done: h => h.s.since > 80 && paid(h.s) < 0.5 }, { text: 'End it by changing the settings: 95% paid for a second', done: h => h.ever(s => s.since > 80 && paid(s) < 0.5) && h.held(10, s => s.since > 80 && paid(s) >= 0.95) }],
      hints: ['Nothing is wrong with Payments after two seconds. Look at what it’s working on.', 'Fewer tries must arrive than Payments can finish, and the queue has to get shorter than Checkout’s patience.', 'Set Extra tries to 0 and let the queue drain, which takes about 17 seconds. A shorter queue limit does it faster.'],
      learned: 'The pause ended, but the overload fed itself: late answers cause retries, and retries make answers late. This is a **metastable failure**. It stays until somebody cuts the load.',
      solve: [['do', 'hiccup'], ['wait', 105], ['set', { retries: 0 }], ['set', { limit: 500 }], ['wait', 75]],
    },
    fix: {
      title: 'Survive the same two seconds', say: 'Theo’s first idea is to wait longer between tries, by a random amount. **Test it with a pause.** Then find what does end the storm, and lose as few orders as you can.',
      setup: { cfg: calm({}), script: [['wait', 20]] },
      tasks: [{ text: 'Use “Double it, at random” and see the storm last 6 seconds anyway', done: h => h.c.wait === 'jitter' && h.s.since > 60 && paid(h.s) < 0.5 }, { text: 'Get 95% paid within 8 seconds of a pause ending', done: h => h.held(5, s => s.since > 0 && s.since <= 80 && paid(s) >= 0.95) }, { text: 'Lose fewer than 1,200 orders to one pause, giving up after 1 s or less', done: h => h.c.timeout <= 1 && h.s.since > 80 && paid(h.s) >= 0.95 && h.s.hurt < 1200 }],
      hints: ['Waiting moves retries later. New readers keep coming, so just as many tries arrive each second.', 'Payments can do 1,000 calls a second and Checkout waits 1 second. How long can the queue be before every answer is late?', 'Set the longest queue to 500. Skipping calls nobody waits for clears the old queue sooner. Then pause again.'],
      learned: 'A short queue keeps the answers useful, so work turns into paid orders again. The growing, random wait then lets most orders outlive the pause. Neither does it alone.',
      solve: [['set', { wait: 'jitter' }], ['do', 'hiccup'], ['wait', 85], ['set', { limit: 500 }], ['set', { skip: true }], ['wait', 70], ['do', 'hiccup'], ['wait', 105]],
    },
  },
  prove: {
    title: 'Make a hiccup stay a hiccup', say: 'Set Checkout and Payments up for the anniversary. The tests run a normal day at 750 orders a second, pause Payments there, then pause it again at **900 a second**, when there’s little room to catch up.',
    start: calm({}), hints: ['Start with the queue: a call that waits longer than Checkout’s patience is wasted.', 'At 900 a second there’s room for only 100 repeats. Unlimited retries hold it down for 9 seconds or more.', 'A tiny budget recovers fastest, but gives up on orders that a later try would have saved. Look between 10% and 300%.'],
    checks: c0 => {
      const seeds = [1, 2, 3], day = seeds.map(k => run(lab, { ...c0, rate: 750 }, 300, [[180, 'hiccup']], k)), rush = seeds.map(k => run(lab, { ...c0, rate: 900 }, 340, [[100, 'hiccup']], k))
      const lost = Math.max(...day.map(f => (1000 * f[180].s.lost) / f[180].s.orders)), tail = Math.max(...day.map(f => sum(f.slice(20, 180).map(x => slow(x.s))) / 160)), hurt = Math.max(...day.map(f => f.at(-1)!.s.hurt))
      const back = Math.max(...rush.map(f => { const i = f.findIndex((x, i) => x.s.since > 0 && i + 10 < f.length && f.slice(i, i + 10).every(y => paid(y.s) >= 0.95)); return i < 0 ? 99 : f[i].s.since / SEC }))
      return [
        { name: 'A normal day', pass: lost <= 1, got: `${num(lost, 1)} orders in 1,000 were lost`, want: '1 in 1,000 at most' },
        { name: 'The unlucky reader', pass: tail > 0 && tail <= 1.5, got: tail ? `The slowest 1 in 100 took ${num(tail, 1)} s` : 'Nobody was paid', want: '1.5 s at most' },
        { name: 'A pause at 750 a second', pass: hurt <= 1200, got: `${num(hurt)} orders were lost`, want: '1,200 at most' },
        { name: 'A pause at 900 a second', pass: back <= 7, got: back > 90 ? 'It never recovered' : `Back to normal after ${num(back, 1)} s`, want: 'within 7 seconds' },
      ]
    },
    answer: { timeout: 0.5, retries: 3, wait: 'jitter', budget: 100, limit: 200, skip: true },
    wrong: [{ timeout: 0.5, wait: 'jitter' }, { timeout: 0.5, wait: 'jitter', budget: 10, limit: 200, skip: true }, { timeout: 0.5, wait: 'jitter', limit: 500, skip: true }, { timeout: 0.5, retries: 0, limit: 200, skip: true }],
    questions: [
      { kind: 'number', ask: 'A page calls service A, A calls B, and B calls a database. Each makes up to 3 tries. The database is failing. How many calls can one page view cause there?', unit: 'calls', answer: 27, within: 0, right: 'Right. 3 × 3 × 3 = 27. That’s why only one layer should retry.', wrong: 'Each layer multiplies the one above: the page’s 3 tries each cause 3 from A, and so on.' },
      { kind: 'choice', ask: 'A network fault lasted a minute and is fixed. An hour later the stock service is still at 100% and every call times out. What do you do first?', options: [{ text: 'Look for a second network fault', why: 'It’s possible, but a service that is busy with repeats looks exactly like this with no fault at all.' }, { text: 'Raise the callers’ timeout', why: 'It may help the few that are nearly done. It also keeps more calls waiting at a full service.' }, { text: 'Cut the calls reaching it, then let them back in slowly', right: true, why: 'Yes. The overload feeds itself. It needs a moment with less load than it can handle.' }] },
      { kind: 'number', ask: 'A search asks 50 machines and waits for all of them. Each is slow 1 time in 100. What share of searches hits at least one slow machine?', unit: '%', answer: 39.5, within: 1.5, right: 'Right. 1 − 0.99⁵⁰ is about 39%. A rare event on one machine is a common one for the page.', wrong: 'Work out the chance that all 50 are quick: 0.99 multiplied by itself 50 times. The rest are slow.' },
      { kind: 'choice', ask: 'Which of these calls can a program retry without any other precaution?', options: [{ text: 'Read the price of a book', right: true, why: 'Yes. Reading twice changes nothing.' }, { text: 'Take £14.99 from a card', why: 'The first call may have worked and only the answer got lost. It needs a key that marks both as the same payment.' }, { text: 'Add one to a stock count', why: 'If the first call worked, the second adds one again.' }] },
    ],
    model: 'Checkout gives up on a try after half a second, a little above the slowest normal answer. It tries three more times, waiting longer each time and by a random amount. Retries may add up to 100% of orders, and no more.\n\nPayments keeps at most 200 calls in line, which is a fifth of a second of work. It turns the rest away at once and skips calls whose deadline has passed. **An answer that comes too late is worth nothing.**\n\nIn a two-second pause we still lose about 1,000 orders. A smaller budget recovers sooner and loses more. We watch tries per order: above 1.2, somebody is woken up.',
    checklist: ['Says where the timeout came from', 'Limits retries in total, as well as per call', 'Says what happens to calls that don’t fit', 'Admits which orders are still lost'],
    compare: { head: ['Safeguard', 'Good for', 'Watch out for'], rows: [['Timeout', 'Freeing the caller', 'Too short causes the overload it was meant to stop'], ['Growing, random wait', 'Outliving a short fault; no crowds', 'Sends as many retries, only later'], ['Retry budget', 'A hard ceiling on extra load', 'Gives up on orders during real faults'], ['Short queue', 'Answers that arrive in time', 'Turns callers away; they need a sensible reply'], ['Deadline sent along', 'Skipping wasted work', 'Doesn’t reduce what arrives']] },
  },
}
export default lab
