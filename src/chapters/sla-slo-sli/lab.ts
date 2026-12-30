import { clamp, num, poisson, run, sum, type Lab, type Rnd } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// One tick is 10 minutes. The shop serves 6,000 pages in an average tick: 1,200 at 5 in the morning, 10,800 at 5 in the afternoon.
// A healthy page takes 0.25 s; 2 in 10,000 fail anyway. A good page is one that works and takes less than 1 s.
// Faults: a broken database fails 30% of pages after 5 s. A slow query makes 0.8% of pages take 4 s. A hiccup fails 3% of pages for one tick.
// The error budget is the bad share the target allows over 30 days of traffic. Burn rate = bad share ÷ allowed share, so 1 uses it up in exactly 30 days.
// An alarm rings while the burn over its window is above its line. With the second look on, the newest twelfth of the window (at least one tick) must be above it too.
// "Servers up" and "average time" can only judge a whole tick as good or bad. The servers never stop answering a ping in this lab.
// The publisher's contract (SLA) promises 99.5% a month. History before the start is three healthy days.
const HOUR = 6, KEEP = 432, MONTH = 4320, PAGES = 6000, BASE = 0.0002, SLA = 0.995
type C = { sli: string; slo: string; fast: number; fastWin: number; slow: number; slowWin: number; short: boolean }
type Fault = 'no' | 'big' | 'slow' | 'blip'
interface S { t: number; fault: Fault; n: number[]; bad: number[]; avg: number[]; all: number; hurt: number; ticks: number; dull: number; fast: boolean; slow: boolean; rang: number; fastN: number; slowN: number }

const make = (tick: number, fault: Fault, rnd: Rnd): [number, number, number] => {
  const hour = (8 + tick / HOUR) % 24, n = poisson(PAGES * (1 - 0.8 * Math.cos(((hour - 5) / 24) * 6.283185)), rnd)
  const err = poisson(n * (BASE + (fault === 'big' ? 0.3 : fault === 'blip' ? 0.03 : 0)), rnd), late = fault === 'slow' ? poisson(n * 0.008, rnd) : 0
  return [n, err + late, (0.25 * (n - err - late) + 5 * err + 4 * late) / n]
}
const allowed = (c: C) => 1 - +c.slo / 100
const share = (s: S, c: C, k: number) => c.sli === 'up' ? 0 : c.sli === 'avg' ? s.avg.slice(-k).filter(a => a > 1).length / k : sum(s.bad.slice(-k)) / sum(s.n.slice(-k))
const burn = (s: S, c: C, k: number) => share(s, c, k) / allowed(c)
const near = (hours: number) => Math.max(1, Math.round(hours * HOUR / 12))
const hot = (s: S, c: C, line: number, hours: number) => line > 0 && burn(s, c, hours * HOUR) > line && (!c.short || burn(s, c, near(hours)) > line)
const spent = (s: S, c: C) => (c.sli === 'up' ? 0 : c.sli === 'avg' ? s.dull / MONTH : s.hurt / (PAGES * MONTH)) / allowed(c)
const normal = (c: C) => c.sli === 'good' ? BASE / allowed(c) : 0
const lasts = (s: S, c: C) => { const b = burn(s, c, HOUR); return b < 0.01 ? Infinity : Math.max(0, 1 - spent(s, c)) * 720 / b }

function step(s: S, c: C, rnd: Rnd, t: number) {
  const tick = Math.round(t * HOUR), [n, bad, avg] = make(tick, s.fault, rnd)
  s.t = t; s.n.push(n); s.bad.push(bad); s.avg.push(+avg.toFixed(3)); for (const a of [s.n, s.bad, s.avg]) if (a.length > KEEP) a.shift()
  s.all += n; s.hurt += bad; s.ticks++; if (avg > 1) s.dull++
  if (s.fault === 'blip') s.fault = 'no'
  const f = hot(s, c, c.fast, c.fastWin), w = hot(s, c, c.slow, c.slowWin)
  if (f && !s.fast) { s.rang++; s.fastN++ } if (w && !s.slow) { s.rang++; s.slowN++ }
  s.fast = f; s.slow = w
}

const clock = (t: number) => { const m = Math.round((8 + t) * 60); return `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][Math.floor(m / 1440) % 7]} ${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
const pc = (x: number, d = 2) => `${num(x * 100, d)}%`
const FAULT: Record<Fault, [string, Tone]> = { no: ['nothing is wrong', 'plain'], big: ['30% of pages fail', 'bad'], slow: ['0.8% of pages crawl', 'warn'], blip: ['a hiccup', 'warn'] }
const long = (h: number) => (h < 24 ? `${h} h` : `${num(h / 24, h % 24 ? 1 : 0)} day${h === 24 ? '' : 's'}`), soon = (h: number) => (near(h) < HOUR ? `${near(h) * 10} min` : `${num(near(h) / HOUR, near(h) % HOUR ? 1 : 0)} h`)
function view(s: S, c: C): Scene {
  const left = clamp(1 - spent(s, c), 0, 1), sq = Math.ceil(left * 100 - 1e-9), meter = (name: string, line: number, k: number) => { const b = burn(s, c, k); return { name, v: line ? Math.min(1.5, b / line) : 0, text: line ? num(b, b < 10 ? 1 : 0) : 'off', tone: (line && b > line ? 'bad' : line ? 'info' : 'dim') as Tone } }
  const off = c.sli === 'up', bads = s.bad.slice(-144), ns = s.n.slice(-144)
  return {
    h: 545,
    nodes: [
      { id: 'u', kind: 'users', x: 70, y: 105, name: 'Readers', sub: `${num(s.n.at(-1)! / 10)} pages/min` }, { id: 'w', kind: 'shop', x: 270, y: 105, name: 'Inkwell', sub: FAULT[s.fault][0], tone: FAULT[s.fault][1] },
      { id: 'f', kind: 'phone', x: 600, y: 52, name: 'Fast alarm', sub: !c.fast ? 'switched off' : s.fast ? 'ringing' : 'quiet', tone: !c.fast ? 'dim' : s.fast ? 'bad' : 'ok' },
      { id: 's', kind: 'doc', x: 600, y: 160, name: 'Slow alarm', sub: !c.slow ? 'switched off' : s.slow ? 'look at this today' : 'quiet', tone: !c.slow ? 'dim' : s.slow ? 'warn' : 'ok' },
    ],
    links: [{ from: 'u', to: 'w', flow: clamp(s.n.at(-1)! / 5000, 0.2, 2) }, { from: 'w', to: 'f', cut: off, dash: !s.fast, flow: s.fast ? 2 : 0, tone: s.fast ? 'bad' : undefined }, { from: 'w', to: 's', cut: off, dash: !s.slow, flow: s.slow ? 1 : 0, tone: s.slow ? 'warn' : undefined }],
    tables: [{ id: 'q', x: 30, y: 250, w: 330, title: 'Is the shop fast? The last hour says', cols: ['Asked', 'Measures', 'Answer'], rows: [['Theo', 'servers up', '100%'], ['Mara', 'average time', `${num(sum(s.avg.slice(-HOUR).map((a, i) => a * s.n.slice(-HOUR)[i])) / sum(s.n.slice(-HOUR)), 2)} s`], ['Priya', 'good pages', pc(1 - sum(s.bad.slice(-HOUR)) / sum(s.n.slice(-HOUR)))]], marks: { [c.sli === 'up' ? '0' : c.sli === 'avg' ? '1' : '2']: 'info' } }],
    bars: [{ id: 'm', x: 400, y: 250, w: 290, max: 1.5, limit: 1, title: 'Burn rate, and each alarm’s line', items: [meter(`Fast: ${long(c.fastWin)}`, c.fast, c.fastWin * HOUR), ...(c.short ? [meter(`  last ${soon(c.fastWin)}`, c.fast, near(c.fastWin))] : []), meter(`Slow: ${long(c.slowWin)}`, c.slow, c.slowWin * HOUR), ...(c.short ? [meter(`  last ${soon(c.slowWin)}`, c.slow, near(c.slowWin))] : [])] }],
    grids: [
      { id: 'd', x: 36, y: 392, cols: 72, size: 20, wide: 9, title: `The last 24 hours, 10 minutes a square. It’s ${clock(s.t)}`, cells: bads.map((b, i) => { const r = b / ns[i]; return r > 0.02 ? { tone: 'bad', solid: true } : r > 0.004 ? { tone: 'warn', solid: true } : { tone: 'ok' } }) },
      { id: 'b', x: 36, y: 472, cols: 50, size: 14, wide: 13, title: `Error budget for 30 days at ${c.slo}%: ${num(left * 100, left > 0.99 && left < 1 ? 1 : 0)}% is left`, cells: Array.from({ length: 100 }, (_, i) => (i < sq ? { tone: 'info' } : { tone: 'bad', solid: true })) },
    ],
    texts: [{ id: 'n', x: 36, y: 522, t: c.sli === 'good' ? `A month with nothing wrong would use ${num(normal(c) * 100)}% of it.` : c.sli === 'avg' ? 'This only counts 10-minute stretches with an average above 1 s.' : 'This only counts time when no server answers. It hasn’t happened.', size: 'md', tone: normal(c) > 1 ? 'bad' : undefined }],
  }
}
const ail = (f: Fault) => (s: S) => { s.fault = f }
const fit: Partial<C> = { sli: 'good', slo: '99.9', fast: 14, fastWin: 1, slow: 2, slowWin: 24, short: true }
const lab: Lab<S, C> = {
  dt: 1 / HOUR, unit: 'h', ms: 130,
  cfg: { sli: 'good', slo: '99.9', fast: 14, fastWin: 1, slow: 2, slowWin: 24, short: true },
  controls: [
    { id: 'sli', label: 'Measure', kind: 'choice', options: [{ value: 'up', label: 'Servers up' }, { value: 'avg', label: 'Average time' }, { value: 'good', label: 'Good pages' }], note: 'Good: it works, in under 1 second' },
    { id: 'slo', label: 'Target for 30 days', kind: 'choice', options: ['99', '99.5', '99.9', '99.95', '99.99'].map(v => ({ value: v, label: `${v}%` })), note: 'The contract with the publisher says 99.5%' },
    { id: 'fast', label: 'Fast alarm: ring above a burn rate of', kind: 'number', min: 0, max: 40, note: '0 switches it off. It rings Theo’s phone, day or night' },
    { id: 'fastWin', label: 'Fast alarm looks back', kind: 'number', min: 1, max: 6, unit: 'h', when: c => c.fast > 0 },
    { id: 'slow', label: 'Slow alarm: ring above a burn rate of', kind: 'number', min: 0, max: 20, step: 0.5, note: '0 switches it off. It leaves a note for the working day' },
    { id: 'slowWin', label: 'Slow alarm looks back', kind: 'number', min: 6, max: 72, step: 6, unit: 'h', when: c => c.slow > 0 },
    { id: 'short', label: 'Take a second look at the newest minutes', kind: 'toggle', note: 'The last twelfth of the time must be bad as well' },
  ],
  init: (_c, rnd) => { const h = Array.from({ length: KEEP }, (_, i) => make(i - KEEP + 1 + 1440, 'no', rnd)); return { t: 0, fault: 'no', n: h.map(x => x[0]), bad: h.map(x => x[1]), avg: h.map(x => +x[2].toFixed(3)), all: 0, hurt: 0, ticks: 0, dull: 0, fast: false, slow: false, rang: 0, fastN: 0, slowN: 0 } },
  step, view,
  actions: [
    { id: 'big', label: 'Break the database', tone: 'bad', when: s => s.fault !== 'big', run: ail('big') },
    { id: 'query', label: 'Ship a slow query', tone: 'bad', when: s => s.fault !== 'slow', run: ail('slow') },
    { id: 'blip', label: 'Have a 10-minute hiccup', tone: 'bad', when: s => s.fault === 'no', run: ail('blip') },
    { id: 'mend', label: 'Mend it', tone: 'ok', when: s => s.fault === 'big' || s.fault === 'slow', run: ail('no') },
  ],
  say: (s, c) => {
    const L = lasts(s, c), run = spent(s, c) >= 1 ? ' The budget for the month is gone.' : L > 700 ? '' : ` At this rate the budget is gone in ${L < 48 ? `${num(L, L < 10 ? 1 : 0)} hours` : `${num(L / 24)} days`}.`
    if (s.fast) return s.fault === 'no' ? 'The phone is ringing, and nothing is wrong now.' : `The phone is ringing.${run}`
    if (s.fault === 'big') return `Nearly a third of pages fail, and ${c.sli === 'up' ? 'every server says it’s up' : 'the phone is quiet'}.`
    if (s.slow) return s.fault === 'no' ? 'The slow alarm is still on, and nothing is wrong now.' : `A note is on Theo’s desk.${run}`
    if (s.fault === 'slow') return c.sli === 'good' ? `8 readers in 1,000 wait four seconds. No alarm yet.${run}` : '8 readers in 1,000 wait four seconds. This measure doesn’t see them.'
    return s.fault === 'blip' ? 'The next 10 minutes will be rough.' : 'The shop is healthy. A few pages in 10,000 fail, as always.'
  },
  readouts: (s, c) => { const L = lasts(s, c), left = 1 - spent(s, c); return [
    { name: 'Readers let down', value: num(s.hurt), tone: s.hurt > 1000 ? 'bad' : 'plain' }, { name: 'Good pages so far', value: s.all ? pc(1 - s.hurt / s.all) : '–', tone: s.all && 1 - s.hurt / s.all < SLA ? 'bad' : 'plain' },
    { name: 'Error budget left', value: pc(Math.max(0, left), 0), tone: left <= 0 ? 'bad' : left < 0.5 ? 'warn' : 'plain' }, { name: 'At this rate it lasts', value: L > 700 ? 'the month' : L < 48 ? `${num(L, L < 10 ? 1 : 0)} h` : `${num(L / 24)} days`, tone: L < 48 ? 'bad' : L < 400 ? 'warn' : 'plain' }, { name: 'Alarms so far', value: num(s.rang) },
  ] },
  charts: [
    { title: 'Burn rate, capped at 20', floor: 20, limit: { value: 1, label: 'just lasts' }, series: [{ name: 'Fast alarm’s window', get: (s, c) => Math.min(20, burn(s, c, c.fastWin * HOUR)) }, { name: 'Slow alarm’s', get: (s, c) => Math.min(20, burn(s, c, c.slowWin * HOUR)) }] },
    { title: 'Error budget left', unit: '%', floor: 100, series: [{ name: 'Left', get: (s, c) => Math.max(0, 1 - spent(s, c)) * 100 }] },
  ],
  missions: {
    explore: {
      title: 'Three answers to one question', say: 'Is the shop fast? Theo says the **servers are up**. Mara quotes the **average time**. Priya counts **good pages**. The alarms listen to whichever you choose. Break things and see who notices.',
      setup: { cfg: { ...fit, sli: 'up' }, script: [['wait', 12]] },
      tasks: [{ text: 'Use Theo’s measure, break the database, and let 5,000 readers down without an alarm', done: h => h.used('big') > 0 && h.c.sli === 'up' && h.s.rang === 0 && h.s.hurt - h.frames[0].s.hurt >= 5000 }, { text: 'Get an alarm out of Mara’s average', done: h => h.c.sli === 'avg' && h.s.fast && h.s.fault === 'big' }, { text: 'Mend it, ship the slow query, and find the measure that sees it while the average stays under 0.5 s', done: h => { const i = h.frames.findLastIndex((f, k) => k > 0 && f.s.fault === 'slow' && h.frames[k - 1].s.fault !== 'slow'); return i > 0 && h.s.fault === 'slow' && h.s.slow && h.s.avg.at(-1)! < 0.5 && h.t > 0 && h.frames.slice(i).some(f => !f.s.slow) } }],
      hints: ['Break the database, press play, and look at the three rows in the table.', 'Change Measure to Average time while the database is still broken.', 'Mend it and wait for both alarms to go quiet. Then ship the slow query, choose Good pages, and give it half a day.'],
      learned: 'A **service level indicator** (SLI) is the number you judge the shop by. Up isn’t the same as working, and an average hides the few who wait. **Good pages ÷ all pages** sees both.',
      solve: [['do', 'big'], ['wait', 6], ['set', { sli: 'avg' }], ['wait', 3], ['do', 'mend'], ['wait', 16], ['do', 'query'], ['set', { sli: 'good' }], ['wait', 60]],
    },
    simulate: {
      title: 'Choose a target you can keep', say: 'The **target** sets the budget: 99.9% allows 1 bad page in 1,000. The contract with the publisher says 99.5%, so you want to hear about trouble well before that. How strict can you be before a healthy shop looks ill?',
      setup: { cfg: { ...fit, slo: '99.5', slow: 1, slowWin: 24 }, script: [['wait', 12]] },
      tasks: [{ text: 'Set a target so strict that an alarm rings while nothing is wrong', done: h => h.used('slo') > 0 && h.used('big') + h.used('query') + h.used('blip') === 0 && (h.s.fast || h.s.slow) }, { text: 'Find the strictest target at which a normal month uses less than a quarter of the budget, and stay quiet for 6 hours', done: h => h.used('slo') > 0 && h.held(36, (s, c) => c.slo === '99.9' && c.sli === 'good' && !s.fast && !s.slow && s.fault === 'no' && c.slow > 0) }, { text: 'At that target, ship the slow query and have an alarm ring with 90% of the budget left', done: h => h.c.slo === '99.9' && h.c.sli === 'good' && h.s.fault === 'slow' && (h.s.fast || h.s.slow) && spent(h.s, h.c) <= 0.1 }],
      hints: ['Two pages in 10,000 fail on a good day. Which target allows only one?', 'The line under the budget squares says how much a normal month would use.', 'At 99.95% a normal month uses 40%. At 99.9% it uses 20%. Stay there for 6 hours, then ship the query and wait.'],
      learned: 'A **service level objective** (SLO) is a target you set for yourself. It needs room below it for bad days, and room above the contract so you hear first. Perfect is a target you miss every month.',
      solve: [['set', { slo: '99.99' }], ['wait', 6], ['set', { slo: '99.9' }], ['wait', 40], ['do', 'query'], ['wait', 50]],
    },
    break: {
      title: 'Cry wolf, then sleep through it', say: 'There’s one alarm, looking back one hour, and it rings whenever the budget burns **twice as fast** as it should. Theo is woken by every hiccup. **Turn it down until he can sleep**, and see what that costs.',
      setup: { cfg: { ...fit, fast: 2, slow: 0, short: false }, script: [['wait', 12]] },
      tasks: [{ text: 'Wake Theo twice for hiccups that are over when he looks', done: h => h.used('blip') >= 2 && h.used('big') + h.used('query') === 0 && h.s.fastN >= 2 }, { text: 'Raise the line until a hiccup doesn’t ring', done: h => { const F = h.frames, i = F.findLastIndex((f, k) => k > 0 && f.s.fault === 'blip' && F[k - 1].s.fault !== 'blip'); return i > 0 && h.c.fast > 2 && F.length - i > 7 && F.slice(i).every(f => !f.s.fast && f.c.fast > 2) } }, { text: 'With that line, let a slow query eat a fifth of the budget in silence', done: h => { const F = h.frames, i = F.findLastIndex((f, k) => k > 0 && f.s.fault === 'slow' && F[k - 1].s.fault !== 'slow'); return i > 0 && h.c.fast > 0 && h.s.fault === 'slow' && spent(h.s, h.c) - spent(F[i].s, F[i].c) >= 0.2 && F.slice(i).every(f => !f.s.fast && !f.s.slow) } }],
      hints: ['Have a hiccup, wait an hour for the alarm to stop, and have another.', 'Watch the top bar during a hiccup. It climbs to about 5. Put the line well above that.', 'Set the line to 14 and ship the slow query. It burns at about 8, for ever. Give it most of a day.'],
      learned: 'One line can’t do both jobs. Low, it rings for things that are already over. High, it never hears a **slow burn**, which can spend the month’s budget in four days.',
      solve: [['do', 'blip'], ['wait', 9], ['do', 'blip'], ['wait', 9], ['set', { fast: 14 }], ['do', 'blip'], ['wait', 9], ['do', 'query'], ['wait', 135]],
    },
    fix: {
      title: 'Two alarms, two looks', say: 'Theo keeps the fast alarm at 14. Add a **slow alarm** that catches the slow query, and don’t let it shout for a day about something that’s been mended.',
      setup: { cfg: { ...fit, slow: 0, short: false }, script: [['wait', 12]] },
      tasks: [{ text: 'Break the database with the slow alarm on, and be told within 20 minutes', done: h => { const F = h.frames, i = F.findLastIndex((f, k) => k > 0 && f.s.fault === 'big' && F[k - 1].s.fault !== 'big'); return i > 0 && h.c.slow > 0 && h.s.fast && !F[i].s.fast && h.s.t - F[i].t <= 0.34 } }, { text: 'Mend it, and have both alarms quiet within 3 hours', done: h => { const F = h.frames, i = F.findLastIndex((f, k) => k > 0 && f.s.fault === 'no' && F[k - 1].s.fault === 'big'); return i > 0 && F[i].s.fast && h.c.slow > 0 && h.c.fast > 0 && !h.s.fast && !h.s.slow && h.s.t - F[i].t <= 3.01 && F.slice(i).every(f => f.c.slow > 0 && f.c.fast > 0) } }, { text: 'Ship the slow query and hear about it before it has used a tenth of the budget', done: h => { const F = h.frames, i = F.findLastIndex((f, k) => k > 0 && f.s.fault === 'slow' && F[k - 1].s.fault !== 'slow'); return i > 0 && !F[i].s.slow && h.s.slow && h.s.fault === 'slow' && spent(h.s, h.c) - spent(F[i].s, F[i].c) <= 0.1 } }],
      hints: ['The slow query burns at about 8. The slow alarm’s line has to be under that, and it can look back a whole day.', 'After the mend, the last 24 hours still contain the bad half hour. What should an alarm also check before it goes on ringing?', 'Set the slow alarm to 2 over 24 hours and switch on the second look.'],
      learned: 'The **long** window says it matters. The **short** one says it’s still going on. A fast alarm wakes somebody, and a slow one can wait for the morning.',
      solve: [['set', { slow: 2 }], ['set', { short: true }], ['do', 'big'], ['wait', 3], ['do', 'mend'], ['wait', 24], ['do', 'query'], ['wait', 50]],
    },
  },
  prove: {
    title: 'Promise, target and alarm', say: 'Choose the measure, the target and both alarms. The tests break the database for half an hour, ship a slow query, and run three ordinary days with a hiccup in each. **The phone should ring once.**',
    start: { sli: 'avg', slo: '99.5', slow: 0, short: false, fast: 4 }, hints: ['Start with the measure. If it can’t see the slow query, no alarm can.', 'The target has to be stricter than the contract, with room for a normal month under it.', 'A hiccup reaches about 5 over an hour. The slow query burns at about 8. Put one line above both and the other below both, over a longer time.'],
    checks: c => {
      const K = [1, 2], go = (n: number, script: [number, string][], k: number) => run(lab, c, n, script, k), first = (f: { s: S }[], a: number, ok: (s: S) => boolean) => { const i = f.findIndex((x, j) => j > a && ok(x.s)); return i < 0 ? Infinity : i }
      const at = (k: number) => 24 + k * 30, big = K.map(k => go(at(k) + 160, [[at(k), 'big'], [at(k) + 3, 'mend']], k)), told = Math.max(...big.map(f => first(f, f.findIndex(x => x.s.fault === 'big'), s => s.fast) - f.findIndex(x => x.s.fault === 'big'))) * 10
      const rest = (get: (s: S) => boolean) => Math.max(...big.map(f => { const m = f.findLastIndex(x => x.s.fault === 'big') + 1, l = f.findLastIndex(x => get(x.s)); return Math.max(0, l - m + 1) / HOUR })), phone = rest(s => s.fast), note = rest(s => s.slow)
      const slow = K.map(k => { const f = go(at(k) + 130, [[at(k), 'query']], k), a = f.findIndex(x => x.s.fault === 'slow'), i = first(f, a, s => s.fast || s.slow); return i > 1e6 ? 9 : (f[i].s.hurt - f[a].s.hurt) / (PAGES * MONTH * allowed(c)) }), cost = Math.max(...slow)
      const calm = Math.max(...K.map(k => go(432, [[40 + k, 'blip'], [190, 'blip'], [335 - k, 'blip']], k).at(-1)!.s.rang)), use = BASE / allowed(c)
      return [
        { name: 'The database breaks', pass: told <= 20, got: told > 1e6 ? 'The phone never rang' : `The phone rang after ${num(told)} minutes`, want: '20 minutes at most' },
        { name: 'A slow query', pass: cost <= 0.1, got: cost >= 9 ? 'No alarm in 21 hours' : `An alarm after ${pc(cost, 1)} of the budget had gone`, want: '10% at most' },
        { name: 'Three days with a hiccup each', pass: calm === 0 && c.sli !== 'up' && c.fast > 0, got: c.sli === 'up' || !c.fast ? 'Quiet, but this phone never rings' : calm ? `${calm} false alarm${calm > 1 ? 's' : ''}` : 'No alarm', want: 'no alarm' },
        { name: 'After the mend', pass: told < 1e6 && phone <= 0.5 && note <= 7, got: told > 1e6 ? 'Nothing had rung' : `The phone rang on for ${num(phone * 60)} minutes, the note stayed for ${note > 24 ? 'over 24' : num(note, 1)} hours`, want: '30 minutes and 7 hours at most' },
        { name: 'The target', pass: +c.slo / 100 > SLA && use <= 0.25, got: +c.slo / 100 <= SLA ? `${c.slo}% is no stricter than the contract` : `A normal month uses ${num(use * 100)}% of the budget`, want: 'stricter than 99.5%, and 25% at most' },
      ]
    },
    answer: fit, wrong: [{ ...fit, sli: 'up' }, { ...fit, sli: 'avg' }, { ...fit, slow: 0 }, { ...fit, fast: 0 }, { ...fit, short: false }, { ...fit, fast: 3 }, { ...fit, slo: '99.5' }, { ...fit, slo: '99.99' }, { ...fit, slow: 10 }, { ...fit, slow: 1, slowWin: 6 }],
    questions: [
      { kind: 'number', ask: 'Your target is 99.9% over 30 days. For the last hour, 1.44% of requests have failed. If that goes on, how many hours will a full error budget last?', unit: 'hours', answer: 50, within: 1, right: 'Right. The target allows 0.1%, so you’re burning 14.4 times too fast, and 720 ÷ 14.4 is 50.', wrong: 'Divide the bad share by the share the target allows. That’s the burn rate. Then divide the 720 hours in 30 days by it.' },
      { kind: 'choice', ask: 'A small service for booksellers gets 10 requests an hour, with a target of 99.9%. One request fails. What does a burn-rate alarm do?', options: [{ text: 'Nothing, because one failure is too few to count', why: 'The sum doesn’t know that. It sees 10% bad against 0.1% allowed.' }, { text: 'It sees a burn rate of 100 and rings the phone', right: true, why: 'Yes. With little traffic, each failure is a large share. Look back further, add test requests, or pick a target that suits so few.' }, { text: 'It waits for the end of the month', why: 'A burn-rate alarm works on its own windows, and the last hour looks terrible.' }] },
      { kind: 'choice', ask: 'With ten days of the month left, the error budget is used up. What does that call for?', options: [{ text: 'Raise the budget so the number looks right again', why: 'Changing the target after the fact means there never was one.' }, { text: 'Pay the publisher', why: 'That’s for breaking the contract, which is looser. The target exists so that you act before then.' }, { text: 'Hold back risky releases and work on what broke', right: true, why: 'Yes. New versions are the usual way to break things. The agreement was made in advance, so nobody has to argue about it now.' }] },
      { kind: 'order', ask: 'Put these from loosest to strictest, for a shop that’s run well.', items: ['What the contract promises, with money behind it', 'The target the team sets itself', 'What the shop measures in a normal month', 'Perfect'], right: 'Right. Each gap has a use: one is your warning, the other is your room for accidents.', wrong: 'The contract should be the easiest to keep, and the target should sit between it and what you normally manage.' },
    ],
    model: 'We count a page as good if it works and takes less than a second. The target is 99.9% of pages over 30 days. The contract with the publisher says 99.5%, so we hear about trouble long before it costs money.\n\nThe fast alarm looks back an hour and rings the phone at a burn rate of 14. The slow alarm looks back a day and leaves a note at a burn rate of 2. Both also check the newest minutes, so they stop soon after the mend.\n\n**What it costs:** a slow query can run for up to ten hours on a quiet night before the note appears, and it lets down about 1,700 readers whenever it starts. And when the budget is gone, we stop shipping new versions, even if Mara has announced one.',
    checklist: ['Says what counts as good, from the reader’s side', 'Keeps the target stricter than the contract', 'Has one alarm for fast trouble and one for slow', 'Says what changes when the budget runs out'],
    compare: { head: ['Alarm', 'Good for', 'Watch out for'], rows: [['Any bad 10 minutes', 'Hearing at once', 'Rings for things that are over'], ['One long window', 'Few false alarms', 'Goes on ringing after the mend'], ['One high burn rate', 'Outages', 'Deaf to a slow leak'], ['Fast and slow, each with a second look', 'Both kinds, and it stops soon', 'More numbers to choose and explain'], ['Processor above 90%', 'Finding a cause', 'Readers may not be affected at all']] },
  },
}
export default lab
