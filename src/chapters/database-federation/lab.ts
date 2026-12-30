import { clamp, num, pct, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// One report service in front of three databases that belong to different teams. One tick is a second.
// Orders has 2,000,000 rows, reviews 300,000 and stock 20,000. Fetching every row takes 20 s, 3 s and 1 s. Asking for this year's
// totals takes 4 s, 2 s and 1 s, because the database does the sums and sends about 20,000 rows. Each database serves two readings at
// full speed and shares itself out beyond that. A sleeping database accepts the question and never answers. A slow one takes 8 times as long.
// The service has 4 workers, and each holds one report from its first question to its last sum. It has 1,000 MB for rows it is holding,
// at 0.2 KB each, and adds up 500,000 rows a second. People give up after 2 minutes. Half the orders database is busy with the shop already.
// A saved copy is a full reading of all three databases, one copy at a time. A real shop would copy only what changed.
const NAMES = ['orders', 'reviews', 'stock'], ROWS = [2000, 300, 20], FULL = [20, 3, 1], SUMS = [4, 2, 1], WORKERS = 4, MEM = 1000, PATIENCE = 120
const KINDS = [{ name: 'Yearly', needs: [0, 1, 2] }, { name: 'Sales', needs: [0] }, { name: 'Stars', needs: [0, 1] }]
type C = { send: string; ask: string; timeout: number; missing: string; copy: number; rate: number }
type Mood = 'up' | 'asleep' | 'slow'
type How = 'todo' | 'asked' | 'ok' | 'gone' | 'copy' | 'zero'
interface Part { d: number; left: number; full: number; waited: number; how: How; age: number }
type Fate = 'complete' | 'dated' | 'labelled' | 'wrong' | 'failed' | 'memory' | 'left'
interface Job { id: number; kind: number; at: number; parts: Part[]; join: number }
interface Done { id: number; kind: number; t: number; took: number; fate: Fate; parts: Part[] }
interface S { t: number; next: number; queue: { id: number; kind: number; at: number }[]; jobs: Job[]; done: Done[]; mood: Mood[]; saved: number[]; copying: { d: number; left: number }[]; tally: Record<Fate, number>; till: number; tills: number[]; since: number }
const held = (s: S, c: C) => c.send === 'all' ? sum(s.jobs.flatMap(j => j.parts.map(p => p.how === 'ok' ? ROWS[p.d] * 0.2 : p.how === 'asked' && p.full ? ROWS[p.d] * 0.2 * (1 - p.left / p.full) : 0))) : 4 * s.jobs.length
const took = (s: S, kind = -1) => pct(s.done.filter(d => (kind < 0 || d.kind === kind) && s.t - d.t <= 60).map(d => d.took), 0.95)
const stuck = (s: S) => s.jobs.filter(j => j.parts.some(p => p.how === 'asked' && s.mood[p.d] === 'asleep')).length
const good = (f: Fate) => f === 'complete' || f === 'dated'

function finish(s: S, j: Job, fate: Fate) { s.jobs = s.jobs.filter(x => x.id !== j.id); s.tally[fate]++; s.done = [...s.done.slice(-39), { id: j.id, kind: j.kind, t: s.t, took: s.t - j.at, fate, parts: j.parts }] }
/** What to do about a database that hasn't answered in time. Without orders there is no report at all, unless a copy exists. */
function missing(s: S, c: C, j: Job, p: Part): boolean {
  if (c.missing === 'copy') { p.how = 'copy'; p.age = s.t - s.saved[p.d]; return true }
  p.how = c.missing === 'blank' ? 'zero' : 'gone'
  if (c.missing === 'fail' || p.d === 0) { finish(s, j, 'failed'); return false }
  return true
}
function step(s: S, c: C, rnd: () => number) {
  s.t++
  for (let n = poisson(c.rate / 60, rnd); n > 0; n--) { const r = rnd(); s.queue.push({ id: s.next++, kind: r < 0.4 ? 0 : r < 0.7 ? 1 : 2, at: s.t }) }
  s.queue = s.queue.filter(q => { if (s.t - q.at < PATIENCE) return true; s.tally.left++; s.done = [...s.done.slice(-39), { ...q, t: s.t, took: PATIENCE, fate: 'left', parts: [] }]; return false })
  if (c.missing === 'copy' && !s.copying.length && s.t - s.since >= c.copy * 60) { s.since = s.t; s.copying = NAMES.map((_, d) => ({ d, left: FULL[d] })) }
  while (s.jobs.length < WORKERS && s.queue.length) { const q = s.queue.shift()!; s.jobs.push({ ...q, join: -1, parts: KINDS[q.kind].needs.map(d => { const w = (c.send === 'all' ? FULL : SUMS)[d]; return { d, left: w, full: w, waited: 0, how: 'todo', age: 0 } }) }) }
  for (const j of s.jobs) for (const p of j.parts) { if (p.how === 'todo') { p.how = 'asked'; if (c.ask === 'turn') break } else if (p.how === 'asked' && c.ask === 'turn') break }
  const busy = NAMES.map((_, d) => s.jobs.filter(j => j.parts.some(p => p.d === d && p.how === 'asked')).length + (s.copying[0]?.d === d ? 1 : 0))
  const pace = busy.map((n, d) => s.mood[d] === 'asleep' ? 0 : 1 / Math.max(1, n / 2) / (s.mood[d] === 'slow' ? 8 : 1))
  const cp = s.copying[0]; if (cp) { cp.left -= pace[cp.d]; if (cp.left <= 0.001) { s.saved[cp.d] = s.t; s.copying.shift() } else if (s.mood[cp.d] === 'asleep') s.copying.shift() }
  for (const j of [...s.jobs]) {
    let on = true
    for (const p of j.parts) if (on && p.how === 'asked') { p.left -= pace[p.d]; p.waited++; if (p.left <= 0.001) p.how = 'ok'; else if (p.waited >= c.timeout) on = missing(s, c, j, p) }
    if (!on || j.parts.some(p => p.how === 'todo' || p.how === 'asked')) continue
    if (j.join < 0) j.join = Math.ceil((c.send === 'all' ? sum(j.parts.map(p => ROWS[p.d])) : 20) / 500)
    else if (--j.join <= 0) finish(s, j, j.parts.some(p => p.how === 'zero') ? 'wrong' : j.parts.some(p => p.how === 'gone') ? 'labelled' : j.parts.some(p => p.how === 'copy') ? 'dated' : 'complete')
  }
  if (held(s, c) > MEM) finish(s, s.jobs.at(-1)!, 'memory')
  s.till = 15 / (1 - Math.min(0.96, 0.5 + 0.12 * busy[0])); s.tills = [...s.tills.slice(-59), s.till]
}
const min = (sec: number) => sec < 60 ? `${sec} s` : `${Math.round(sec / 60)} min`
const cell = (p: Part | undefined) => !p ? '' : p.how === 'ok' ? 'fresh' : p.how === 'copy' ? `${min(p.age)} old` : p.how === 'zero' ? 'shown as 0' : p.how === 'gone' ? 'missing' : p.how === 'asked' ? `waiting ${p.waited} s` : 'not asked yet'
const FATE: Record<Fate, [string, Tone]> = { complete: ['complete', 'ok'], dated: ['complete, dated', 'ok'], labelled: ['incomplete, says so', 'warn'], wrong: ['wrong, says nothing', 'bad'], failed: ['failed', 'bad'], memory: ['out of memory', 'bad'], left: ['reader left', 'bad'] }
function view(s: S, c: C): Scene {
  const now = s.jobs.map(j => ({ j, d: null as Done | null })), rows = [...now, ...s.done.slice(-(8 - now.length)).reverse().map(d => ({ j: null as Job | null, d }))], mem = held(s, c)
  const n = (d: number) => s.jobs.filter(j => j.parts.some(p => p.d === d && p.how === 'asked')).length
  const mood = (d: number) => s.mood[d] === 'asleep' ? 'asleep' : s.mood[d] === 'slow' ? 'slow today' : s.copying[0]?.d === d ? 'being copied' : n(d) ? `${n(d)} reading` : 'free'
  return {
    h: 530,
    nodes: [
      { id: 'u', kind: 'users', x: 60, y: 130, name: 'People', sub: s.queue.length ? `${s.queue.length} waiting` : `${c.rate} reports/min` },
      { id: 'f', kind: 'server', x: 270, y: 130, name: 'Report service', sub: `${num(mem)} of 1,000 MB`, fill: clamp(mem / MEM, 0, 1), tone: mem > 800 ? 'bad' : 'plain', stack: Math.min(6, Math.ceil(s.queue.length / 2)) },
      ...NAMES.map((name, d) => ({ id: `d${d}`, kind: 'db' as const, x: 620, y: 50 + d * 104, name: name[0].toUpperCase() + name.slice(1), sub: mood(d), tone: (s.mood[d] === 'asleep' ? 'dim' : s.mood[d] === 'slow' ? 'warn' : n(d) > 2 ? 'warn' : 'plain') as Tone, act: `sleep:${d}` })),
    ],
    links: [{ from: 'u', to: 'f', flow: 0.6 }, ...NAMES.map((_, d) => ({ from: 'f', to: `d${d}`, label: c.send === 'all' ? `${num(ROWS[d] * 1000)} rows` : 'this year’s totals', dash: s.mood[d] === 'asleep', tone: (s.mood[d] === 'asleep' ? 'dim' : 'plain') as Tone, flow: n(d) && s.mood[d] !== 'asleep' ? (c.send === 'all' ? 3 : 0.8) : 0 }))],
    grids: [{ id: 'w', x: 222, y: 240, cols: 4, size: 24, title: '4 workers', cells: Array.from({ length: WORKERS }, (_, i) => { const j = s.jobs[i]; return !j ? { tone: 'dim' as Tone } : { tone: (j.parts.some(p => p.how === 'asked' && s.mood[p.d] === 'asleep') ? 'bad' : 'info') as Tone, solid: true } }) }],
    texts: [{ id: 'k', x: 340, y: 262, t: stuck(s) ? 'Red: waiting for a sleeper' : 'Blue: working', tone: stuck(s) ? 'bad' : 'dim' }],
    tables: [{ id: 'r', x: 14, y: 318, w: 692, cols: ['Report', 'Orders', 'Reviews', 'Stock', 'Result', 'Took'], rows: rows.length ? rows.map(({ j, d }) => { const x = (j ?? d)!, by = (k: number) => cell(x.parts.find(p => p.d === k)); return [`${KINDS[x.kind].name} #${x.id}`, by(0), by(1), by(2), d ? FATE[d.fate][0] : j!.join >= 0 ? 'adding up' : 'running', min(d ? d.took : s.t - j!.at)] }) : [['none yet', '', '', '', '', '']], marks: Object.fromEntries(rows.flatMap(({ d, j }, i) => d ? [[`${i},4`, FATE[d.fate][1]]] : j!.parts.some(p => p.how === 'asked' && s.mood[p.d] === 'asleep') ? [[`${i},${j!.parts.find(p => p.how === 'asked' && s.mood[p.d] === 'asleep')!.d + 1}`, 'bad' as Tone]] : [])) }],
  }
}
const lab: Lab<S, C> = {
  dt: 1, unit: 's', ms: 120,
  cfg: { send: 'all', ask: 'turn', timeout: 120, missing: 'fail', copy: 10, rate: 3 },
  controls: [
    { id: 'send', label: 'Ask each database for', kind: 'choice', options: [{ value: 'all', label: 'Every row, and add up here' }, { value: 'totals', label: 'Only this year’s totals' }] },
    { id: 'ask', label: 'Ask the databases', kind: 'choice', options: [{ value: 'turn', label: 'One by one' }, { value: 'once', label: 'All at once' }] },
    { id: 'timeout', label: 'Wait for a database at most', kind: 'number', min: 2, max: 120, step: 2, unit: 's' },
    { id: 'missing', label: 'If one doesn’t answer', kind: 'choice', options: [{ value: 'fail', label: 'Fail the whole report' }, { value: 'blank', label: 'Put zeros there' }, { value: 'label', label: 'Leave it out, and say so' }, { value: 'copy', label: 'Use a saved copy, and show its age' }] },
    { id: 'copy', label: 'Save a copy every', kind: 'number', min: 1, max: 20, unit: 'min', when: c => c.missing === 'copy' },
    { id: 'rate', label: 'Reports asked for', kind: 'number', min: 1, max: 20, unit: '/min' },
  ],
  init: c => ({ t: 0, next: 1, queue: [{ id: 0, kind: 0, at: 0 }], jobs: [], done: [], mood: ['up', 'up', 'up'], saved: [0, 0, 0].map(() => -c.copy * 30), copying: [], tally: { complete: 0, dated: 0, labelled: 0, wrong: 0, failed: 0, memory: 0, left: 0 }, till: 30, tills: [], since: -c.copy * 30 }),
  step, view,
  actions: [
    { id: 'nap', label: 'Stock goes to sleep', tone: 'bad', when: s => s.mood[2] !== 'asleep', run: s => { s.mood[2] = 'asleep' } },
    { id: 'drag', label: 'Reviews gets slow', tone: 'bad', when: s => s.mood[1] === 'up', run: s => { s.mood[1] = 'slow' } },
    { id: 'wake', label: 'Everything recovers', tone: 'ok', when: s => s.mood.some(m => m !== 'up'), run: s => { s.mood = ['up', 'up', 'up'] } },
    { id: 'sleep', label: 'Put a database to sleep', hidden: true, run: (s, _c, _r, arg) => { s.mood[+arg] = s.mood[+arg] === 'asleep' ? 'up' : 'asleep' } },
  ],
  say: (s, c) => {
    const z = s.mood.indexOf('asleep'), last = s.done.at(-1), fresh = last && s.t - last.t < 6
    if (stuck(s) === WORKERS) return `All 4 workers are waiting for ${NAMES[z]}. Nobody gets a report, even one that doesn’t need ${NAMES[z]}.`
    if (fresh && last.fate === 'memory') return 'The service held more rows than it has memory for, and dropped a report.'
    if (fresh && last.fate === 'wrong') return 'A report went out with zeros where the missing numbers should be. Nothing on it says so.'
    if (fresh && last.fate === 'left') return 'Someone waited two minutes for a report and closed the page.'
    if (fresh && last.fate === 'failed') return 'One database didn’t answer in time, so a whole report was thrown away.'
    if (z >= 0 && fresh && last.fate === 'dated') return `The ${NAMES[z]} numbers came from the saved copy, and the report says how old they are.`
    if (z >= 0) return `${NAMES[z][0].toUpperCase() + NAMES[z].slice(1)} is asleep. It takes questions and never answers.`
    if (s.jobs.some(j => j.parts.some(p => p.d === 0 && p.how === 'asked')) && c.send === 'all') return 'Two million rows are crossing the network so that the service can add them up.'
    return s.jobs.length ? 'Each database does its own sums, and the service puts the answers side by side.' : 'No report is running.'
  },
  readouts: s => {
    const bad = s.tally.failed + s.tally.memory + s.tally.left
    return [{ name: 'Good reports', value: num(s.tally.complete + s.tally.dated) }, { name: 'Failed or given up', value: num(bad), tone: bad ? 'bad' : 'plain' }, { name: 'Wrong, unmarked', value: num(s.tally.wrong), tone: s.tally.wrong ? 'bad' : 'plain' }, { name: 'Slow reports take', value: `${num(took(s))} s`, tone: took(s) > 20 ? 'bad' : 'plain' }, { name: 'A checkout takes', value: `${num(s.till)} ms`, tone: s.till > 65 ? 'bad' : 'plain' }]
  },
  charts: [
    { title: 'Slow reports take', unit: 's', floor: 20, series: [{ name: 'Yearly', get: s => took(s, 0) }, { name: 'Sales', get: s => took(s, 1) }] },
    { title: 'A checkout takes', unit: 'ms', floor: 80, limit: { value: 65, label: 'Goal' }, series: [{ name: 'Checkout', get: s => s.till }] },
  ],
  missions: {
    explore: {
      title: 'One question, three databases', say: 'Mara wants to know which books sold well, got poor stars and are still on the shelf. **No single database knows.** A report service asks all three and joins the answers. Watch the first report, then make it quicker.',
      tasks: [{ text: 'Let a yearly report finish', done: h => h.ever(s => s.done.some(d => d.kind === 0 && good(d.fate))) }, { text: 'Get a yearly report in 8 seconds or less', done: h => h.ever(s => s.done.some(d => d.kind === 0 && good(d.fate) && d.took <= 8)) }, { text: 'With one database asleep, let a report finish that doesn’t need it', done: h => h.ever(s => s.mood.some((m, k) => m === 'asleep' && s.done.some(d => s.t - d.t < 2 && good(d.fate) && !KINDS[d.kind].needs.includes(k)))) }],
      hints: ['Press play. The table shows what each report is waiting for.', 'Most of the time goes on moving two million rows. The orders database could add them up itself.', 'Choose “Only this year’s totals” and “All at once”. Then put stock to sleep, and ask for more reports until a Sales or Stars one comes.'],
      learned: 'Send the question to the data and bring back the answer. Each database is still its own master, so the ones that work keep working.',
      solve: [['wait', 34], ['set', { send: 'totals' }], ['set', { ask: 'once' }], ['wait', 50], ['set', { rate: 10 }], ['do', 'nap'], ['wait', 45]],
    },
    simulate: {
      title: 'The end of the financial year', say: 'Everybody wants a report today: **14 a minute**. The service still fetches every row, and the orders database also has to serve the checkout. Keep both quick.',
      setup: { cfg: { rate: 14, ask: 'once' }, script: [['wait', 3]] },
      tasks: [{ text: 'See a report dropped, or somebody give up', done: h => h.ever(s => s.tally.memory + s.tally.left > 0) }, { text: 'Keep slow reports at 12 s or less for 40 s', done: h => h.held(40, s => took(s) > 0 && took(s) <= 12) }, { text: 'And the average checkout under 65 ms for that time', done: h => h.held(40, s => took(s) > 0 && took(s) <= 12 && sum(s.tills.slice(-40)) / 40 < 65) }],
      hints: ['Three yearly reports hold about 1,400 MB between them.', 'It’s less work for the orders database to add up its rows than to send them.', 'Ask for totals only. The queue needs a minute or two to clear.'],
      learned: 'Fetching everything makes the middle the bottleneck and loads the databases as well. Pushing the filter and the sums down helps both ends.',
      solve: [['wait', 45], ['set', { send: 'totals' }], ['wait', 230]],
    },
    break: {
      title: 'One of them is asleep', say: 'Stock is on a small server that the warehouse looks after. When it hangs, it accepts the question and never answers. **Only the yearly report needs it.** Find out who else suffers.',
      setup: { cfg: { send: 'totals', ask: 'once', rate: 12, timeout: 120, missing: 'fail' }, script: [['wait', 25]] },
      tasks: [{ text: 'Have all 4 workers waiting for one database', done: h => h.ever(s => stuck(s) === WORKERS) }, { text: 'Make a Sales report take over a minute, though it only needs orders', done: h => h.ever(s => s.done.some(d => d.kind === 1 && d.took > 60) && s.mood[0] === 'up') }, { text: 'Send out a report that’s wrong and doesn’t say so', done: h => h.ever(s => s.tally.wrong > 0) }],
      hints: ['Put stock to sleep and watch the four squares.', 'Each yearly report holds its worker for as long as it waits. How long is that set to?', 'For the last one, choose “Put zeros there” and a short wait. Then look at the stock column.'],
      learned: 'A database that says no is easy to live with. One that says nothing uses up everything that waits for it, and then the healthy parts stop too.',
      solve: [['do', 'nap'], ['wait', 110], ['set', { missing: 'blank' }], ['set', { timeout: 10 }], ['wait', 30]],
    },
    fix: {
      title: 'An honest report', say: 'Stock is asleep again. The accountant can live with yesterday’s stock, **if the page says how old it is**. She can’t live with a zero that isn’t true. The other reports shouldn’t notice anything.',
      setup: { cfg: { send: 'totals', ask: 'once', rate: 12, timeout: 120, missing: 'fail' }, script: [['wait', 20], ['do', 'nap'], ['wait', 40]] },
      tasks: [{ text: 'With stock asleep, keep Sales reports at 15 s or less for 40 s', done: h => h.held(40, s => s.mood[2] === 'asleep' && took(s, 1) > 0 && took(s, 1) <= 15) }, { text: 'Finish 5 yearly reports in a row that show stock and its age', done: h => h.ever(s => { const d = s.done.filter(x => x.kind === 0).slice(-5); return d.length === 5 && d.every(x => x.fate === 'dated') }) }, { text: 'Slow reviews down as well, and have no report fail for 40 s', done: h => h.held(40, s => s.mood[1] === 'slow' && s.mood[2] === 'asleep' && s.done.filter(d => s.t - d.t < 40).every(d => good(d.fate)) && s.done.some(d => s.t - d.t < 40)) }],
      hints: ['Start with the wait. An ordinary answer takes 4 seconds, or a little more when it’s busy.', 'Too short a wait cuts off a database that was going to answer. Too long, and the workers pile up.', 'Wait 10 s, and use a saved copy.'],
      learned: 'Decide in advance what a report is worth with a part missing. Then wait for a limited time, use the last good copy, and print its age.',
      solve: [['set', { timeout: 10 }], ['set', { missing: 'copy' }], ['wait', 130], ['do', 'drag'], ['wait', 110]],
    },
  },
  prove: {
    title: 'The report on a bad Friday', say: 'Set the service up for **12 reports a minute**. During the tests stock falls asleep and reviews becomes slow. The accountant accepts numbers up to 15 minutes old if they’re dated, and the checkout mustn’t notice.',
    start: { send: 'totals', ask: 'turn', timeout: 60, missing: 'label', copy: 10, rate: 12 }, hints: ['How long does a healthy database take on a busy day? Wait a bit longer than that, and no more.', 'Leaving stock out is honest, and the accountant still doesn’t have her number.', 'A copy reads all two million orders. Making one every minute costs the checkout more than the reports do. Try 5 minutes.'],
    checks: c0 => {
      const c = { ...c0, rate: 12 }, seeds = [1, 2, 3], r = seeds.map(k => run(lab, c, 420, [[120, 'nap'], [270, 'drag']], k)), at = (t: number) => r.map(x => x[t].s), end = at(420)
      const bad = (a: S, b: S) => (['failed', 'memory', 'left'] as Fate[]).reduce((n, f) => n + b.tally[f] - a.tally[f], 0), before = sum(seeds.map((_, i) => bad(r[i][0].s, r[i][120].s))), after = sum(seeds.map((_, i) => bad(r[i][120].s, end[i])))
      const all = r.flatMap(x => { const seen = new Map<number, Done>(); for (const f of x) for (const d of f.s.done) seen.set(d.id, d); return [...seen.values()] }), sales = pct(all.filter(d => d.kind === 1 && d.t > 120).map(d => d.took), 0.95), year = all.filter(d => d.kind === 0 && d.t > 130), calm = all.filter(d => d.t <= 120), fresh = calm.filter(d => d.fate === 'complete').length / calm.length * 100
      const lack = year.filter(d => d.fate !== 'complete' && d.fate !== 'dated').length, old = Math.max(0, ...year.flatMap(d => d.parts.map(p => p.age))), till = Math.max(...r.map(x => sum(x.slice(1).map(f => f.s.till)) / (x.length - 1))), lies = sum(end.map(s => s.tally.wrong))
      return [
        { name: 'Before anything breaks', pass: !before && fresh >= 90, got: before ? `${before} reports failed with nothing broken` : `${num(fresh)}% had only fresh numbers`, want: 'no failure, and fresh numbers in 90%' },
        { name: 'Reports that don’t need stock', pass: !after && sales <= 20, got: after ? `${after} reports failed or were given up, and slow Sales reports took ${num(sales)} s` : `Slow Sales reports took ${num(sales)} s`, want: '20 s or less, and none failed' },
        { name: 'The yearly report, with stock asleep', pass: !lack && old <= 900, got: lack ? `${lack} of ${year.length} lacked a number` : `All had their numbers, the oldest ${min(old)} old`, want: 'every number there, 15 min old at most' },
        { name: 'Honesty', pass: !lies, got: lies ? `${lies} reports showed zeros as if they were true` : 'Every gap was marked', want: 'nothing wrong without a mark' },
        { name: 'The checkout', pass: till <= 65, got: `${num(till)} ms on average`, want: '65 ms or less' },
      ]
    },
    answer: { send: 'totals', ask: 'once', timeout: 12, missing: 'copy', copy: 5 },
    wrong: [{ send: 'totals', ask: 'once', timeout: 12, missing: 'blank' }, { send: 'totals', ask: 'once', timeout: 4, missing: 'copy', copy: 5 }, { send: 'totals', ask: 'once', timeout: 12, missing: 'label' }, { send: 'totals', ask: 'once', timeout: 120, missing: 'copy', copy: 5 }, { send: 'totals', ask: 'once', timeout: 12, missing: 'copy', copy: 1 }, { send: 'all', ask: 'once', timeout: 30, missing: 'copy', copy: 5 }],
    questions: [
      { kind: 'number', ask: 'A report needs four databases, and each is up 99% of the time, independently. What percentage of the time can the report be complete?', unit: '%', answer: 96, within: 0.5, right: 'Right. 0.99 multiplied by itself four times is about 0.96. Every source you add lowers it.', wrong: 'All four must be up together. Multiply the four chances.' },
      { kind: 'choice', ask: 'You join 10 readers from one database with their orders in another, which has 50 million rows. What should the middle do?', options: [{ text: 'Fetch both tables, then join', why: 'That moves 50 million rows to use a few dozen.' }, { text: 'Fetch the 10 readers, then ask for the orders of those 10', right: true, why: 'Yes. The small answer goes first and becomes the filter for the big one.' }, { text: 'Ask both databases to join with each other', why: 'They don’t know about each other. That’s the reason there’s something in the middle.' }] },
      { kind: 'choice', ask: 'The reviews team renames a column without telling anybody, and the yearly report stops. Which property of a federation is this the price of?', options: [{ text: 'Autonomy: each database is run by its own team', right: true, why: 'Yes. They’re free to change it. So agree on a view that stays the same, and test it.' }, { text: 'Transparency: it looks like one database', why: 'That hides where the data lives. It made the change a surprise, and it isn’t why the change was possible.' }, { text: 'Heterogeneity: the databases are of different kinds', why: 'It would have happened with three identical databases.' }] },
      { kind: 'choice', ask: 'The same yearly report is now opened 10,000 times a day by publishers. What’s the better plan?', options: [{ text: 'More workers in the report service', why: 'The three databases would still answer the same question 10,000 times.' }, { text: 'A longer timeout', why: 'That helps nobody when the load itself is the trouble.' }, { text: 'Copy the data into one store made for reports', right: true, why: 'Yes. Federation suits questions that are asked now and then. For a busy one, a copy that’s an hour old is cheaper and calmer.' }] },
    ],
    model: 'The service asks all three databases at once, and asks for totals, never for rows. It waits 12 seconds, which is about twice what a busy database needs.\n\nIf one doesn’t answer, the report uses the copy we save every 5 minutes, and prints its age next to the number. **It never prints a zero it isn’t sure of.**\n\nWe turned down failing the whole report, because Sales and Stars don’t need stock. If publishers start to use these reports daily, we’ll load the data into one store instead.',
    checklist: ['Sends the sums to the data', 'Limits the wait, and says why that long', 'Says what the reader sees when a part is missing', 'Knows when a copy in one place would be better'],
    compare: { head: ['Way', 'Good for', 'Watch out for'], rows: [['Federated query', 'Fresh answers, asked now and then', 'As slow as the slowest, as shaky as the shakiest'], ['Saved copy in one store', 'The same reports every day', 'Numbers are behind, and somebody runs the copying'], ['Code that calls each team’s API', 'One screen, a few rows', 'You write the join, the timeouts and the paging'], ['One shared database', 'Small companies', 'Every team waits for every other team']] },
  },
}
export default lab
