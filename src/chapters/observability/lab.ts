import { num, rng, type Lab } from '../../lab/kit.ts'
import type { SBars, SLanes, Scene, STable, Tone } from '../../scene/types.ts'

// One busy hour: 60,000 orders, of which about 1 in 500 never reaches the warehouse and logs no error. Each case has one cause,
// and the orders are generated from it. Everything on screen is counted from those orders, using only what the shop collects.
// Bill: each order comes with 100 page requests (144 million requests a day). Full traces 2 kB a request, logs 0.2 to 0.9 kB,
// £0.30 per GB taken in, £6 a month per 1,000 metric series, £150 a month to hold traces until the order's outcome is known.
const ORDERS = 60000, LIMIT = 4, ROWS = 3, STAGES = ['Checkout', 'Stock', 'Payments', 'Queue', 'Warehouse']
type C = { by: string; labels: string; logs: string; head: number; tail: boolean; gap: boolean; guess: string; case: number }
interface O { no: number; server: string; release: string; pay: string; place: string; app: string; basket: string; minute: string; end: string; slow: string; size: number; u: number }
type Field = 'server' | 'release' | 'pay' | 'place' | 'app' | 'basket' | 'minute'
type Raw = { server: number; size: number; pay: string; place: string; app: string; m: number }
const HOW: Record<string, { name: string; hit: (o: Raw) => number; end: number; slow: string }> = {
  disk: { name: 'Server 3 loses some of what it saves', hit: o => (o.server === 3 ? 0.012 : 0), end: 0, slow: '' },
  gift: { name: 'Release 42 breaks some gift cards', hit: o => (o.server > 4 && o.pay === 'gift card' ? 0.1 : 0), end: 2, slow: '' },
  basket: { name: 'Baskets over 20 books are too big to queue', hit: o => (o.size > 20 ? 1 : 0), end: 3, slow: '' },
  batch: { name: 'A report at 20 past slows Payments', hit: o => (o.m >= 20 && o.m < 25 ? 0.024 : 0), end: 2, slow: 'Payments' },
  stock: { name: 'Rotterdam’s stock check times out', hit: o => (o.place === 'Rotterdam' ? 0.008 : 0), end: 1, slow: 'Stock' },
  wallet: { name: 'The phone app drops wallet payments', hit: o => (o.app === 'phone' && o.pay === 'wallet' ? 0.025 : 0), end: 0, slow: '' },
  memory: { name: 'Server 5 runs out of memory', hit: o => (o.server === 5 ? 0.012 : 0), end: 0, slow: 'Checkout' },
  release: { name: 'Release 42 loses orders of every kind', hit: o => (o.server > 4 ? 0.006 : 0), end: 0, slow: '' },
}
const CASES = ['disk', 'basket', 'gift', 'batch', 'stock', 'wallet'], KEYS = Object.keys(HOW)
const VALUES: Record<Field, string[]> = { server: ['1', '2', '3', '4', '5', '6'], release: ['41', '42'], pay: ['card', 'wallet', 'gift card'], place: ['Leeds', 'Rotterdam', 'Singapore'], app: ['web', 'phone'], minute: ['0 to 9', '10 to 19', '20 to 29', '30 to 39', '40 to 49', '50 to 59'], basket: ['1 to 5', '6 to 20', 'over 20'] }
const WORD: Record<Field, string> = { server: 'server', release: 'release', pay: 'way of paying', place: 'place', app: 'app', minute: 'minute of the hour', basket: 'basket size' }
interface Hour { all: Record<Field, Record<string, number>>; lost: O[] }
const memo = new Map<string, Hour>()
function hour(cause: string, seed: number): Hour {
  const key = cause + seed, old = memo.get(key); if (old) return old
  const r = rng(seed * 977 + KEYS.indexOf(cause) * 131), all = Object.fromEntries(Object.entries(VALUES).map(([k, v]) => [k, Object.fromEntries(v.map(x => [x, 0]))])) as Hour['all'], lost: O[] = [], how = HOW[cause]
  const pick = (a: [string, number][]) => { let x = r(); for (const [v, p] of a) if ((x -= p) < 0) return v; return a[0][0] }
  for (let i = 0; i < ORDERS; i++) {
    const server = 1 + Math.floor(r() * 6), b = r(), size = b < 0.86 ? 1 + Math.floor(r() * 5) : b < 0.998 ? 6 + Math.floor(r() * 15) : 21 + Math.floor(r() * 30), m = Math.floor((i / ORDERS) * 60)
    const raw: Raw = { server, size, m, pay: pick([['card', 0.74], ['wallet', 0.2], ['gift card', 0.06]]), place: pick([['Leeds', 0.65], ['Rotterdam', 0.25], ['Singapore', 0.1]]), app: pick([['web', 0.6], ['phone', 0.4]]) }
    const f = { server: String(server), release: server > 4 ? '42' : '41', pay: raw.pay, place: raw.place, app: raw.app, minute: VALUES.minute[Math.floor(m / 10)], basket: size > 20 ? 'over 20' : size > 5 ? '6 to 20' : '1 to 5' }
    for (const k of Object.keys(f) as Field[]) all[k][f[k]]++
    const x = r(), mine = x < how.hit(raw), stray = !mine && r() < 0.0001 // a little unrelated loss, as in any system
    if (mine || stray) lost.push({ ...f, no: 40000 + i, size, u: r(), end: STAGES[stray ? Math.floor(r() * 4) : how.end], slow: stray ? '' : how.slow })
  }
  const h = { all, lost }; memo.set(key, h); return h
}
const today = (c: C) => hour(CASES[c.case], 1)
// What is collected, and what it costs.
const canCount = (c: C, f: string) => c.logs === 'event' || (c.labels !== 'none' && (['server', 'release', 'minute'].includes(f) || (c.labels !== 'few' && ['pay', 'place', 'app'].includes(f))))
/** Lost orders whose trace was kept. If nothing marks an order as lost, nobody can pick these out. */
const kept = (c: C, h: Hour) => c.gap ? h.lost.filter(o => o.u < c.head / 100 || c.tail) : []
const series = (c: C) => 50 * (c.labels === 'none' ? 1 : c.labels === 'few' ? 6 : 6 * 3 * 3 * 2 * (c.labels === 'reader' ? 2000 : 1)) // 5 services, 10 measures each; 200,000 readers, 1 in 100 seen with each mix
const GB = (0.144 * 1000 * 30) // GB a month for each kB a request
const bill = (c: C) => ({ metrics: (series(c) / 1000) * 6, logs: GB * 0.3 * (c.logs === 'text' ? 0.2 : c.logs === 'id' ? 0.25 : 0.9), traces: GB * 0.3 * 2 * (c.head / 100) + (c.tail ? 150 : 0) })
const cost = (c: C) => { const b = bill(c); return b.metrics + b.logs + b.traces }

interface S { asked: number; show: { kind: 'none' | 'count' | 'logs' | 'lost' | 'trace'; by?: Field; no?: number }; notes: string[]; ruled: string[]; solved: boolean; seen: string[] }
const per = (h: Hour, f: Field) => VALUES[f].map(v => ({ v, n: h.lost.filter(o => o[f] === v).length, rate: (1000 * h.lost.filter(o => o[f] === v).length) / Math.max(1, h.all[f][v]) }))
const note = (s: S, t: string) => { s.asked++; s.notes = [...s.notes, `${s.asked}. ${t}`].slice(-5) }

function view(s: S, c: C): Scene {
  const h = today(c), k = kept(c, h), q = s.show, tr = q.kind === 'trace' ? h.lost.find(o => o.no === q.no) : undefined, arrived = ORDERS - h.lost.length
  const nodes = ['Readers', ...STAGES].map((name, i) => ({ id: name, kind: (['users', 'server', 'server', 'server', 'queue', 'van'] as const)[i], x: 62 + i * 119, y: 52, name, tone: (tr && tr.end === name ? 'bad' : 'plain') as Tone, stack: name === 'Queue' ? 2 : undefined, act: undefined }))
  const links = nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id, flow: 1 }))
  const texts: NonNullable<Scene['texts']> = [{ id: 'gap', x: 360, y: 128, align: 'middle', size: 'md', tone: c.gap ? 'warn' : 'dim', t: c.gap ? `${num(ORDERS)} orders placed, ${num(arrived)} reached the warehouse. ${h.lost.length} are missing.` : `${num(ORDERS)} orders placed. 0 errors reported. Every light is green.` }]
  const bars: SBars[] = [], tables: STable[] = [], lanes: SLanes[] = []
  const say = (t: string) => texts.push({ id: 'say', x: 360, y: 250, align: 'middle', size: 'md', t, tone: 'dim' })
  if (q.kind === 'none') say('Ask a question to see something here.')
  if (q.kind === 'count' && q.by) {
    if (!canCount(c, q.by)) say(`Orders aren’t counted by ${WORD[q.by]}. Nobody collects it.`)
    else if (!c.gap) say(`Errors by ${WORD[q.by]}: 0 everywhere. Lost orders raise no error.`)
    else { const p = per(h, q.by), top = Math.max(...p.map(x => x.rate)); bars.push({ id: 'by', x: 130, y: 185, w: 460, max: Math.max(8, top), title: `Lost in every 1,000 orders, by ${WORD[q.by]}`, items: p.map(x => ({ name: x.v, v: x.rate, text: `${num(x.rate, 1)} (${x.n})`, tone: x.rate > 4 ? 'bad' : 'info' })) }) }
  }
  if (q.kind === 'logs') {
    if (c.logs === 'text') tables.push({ id: 'log', x: 60, y: 185, title: 'Lines containing “error” or “fail”', cols: ['Service', 'Line'], rows: [['Checkout', 'login failed: wrong password'], ['Stock', 'retry ok after failed connect'], ['Checkout', 'image upload error: file too big'], ['Payments', 'card declined by bank']] })
    else if (!c.gap) say('Every line has an order number. Nobody knows which orders to look for.')
    else { const n = STAGES.map(e => h.lost.filter(o => o.end === e).length); bars.push({ id: 'last', x: 130, y: 185, w: 460, title: 'Last service to log each missing order', items: STAGES.map((e, i) => ({ name: e, v: n[i], text: String(n[i]), tone: n[i] > 30 ? 'bad' : 'info' })) }) }
  }
  if (q.kind === 'lost') {
    if (!c.gap) say('No order is marked as lost, so there’s nothing to list.')
    else if (!k.length) say(`${c.head}% of requests were traced. None of the kept traces is a lost order.`)
    else tables.push({ id: 'lost', x: 40, y: 185, w: 640, title: `Lost orders with a trace: ${k.length} of ${h.lost.length}. Choose one to open it.`, act: 'open', cols: ['Order', 'Server', 'Release', 'Paid by', 'Place', 'App', 'Books', 'Minute'], rows: k.slice(0, ROWS).map(o => [o.no, o.server, o.release, o.pay, o.place, o.app, o.size, Math.floor(((o.no - 40000) / ORDERS) * 60)]) })
  }
  if (tr) {
    const at = STAGES.indexOf(tr.end), msgs: SLanes['msgs'] = [], bs: SLanes['bars'] = []; let t = 0.2
    for (let i = 0; i <= at; i++) { const long = tr.slow === STAGES[i] ? 5 : 0.7; bs.push({ actor: i, t0: t, t1: t + long, tone: long > 1 ? 'bad' : 'ok', label: long > 1 ? '3 s, then nothing' : i === at ? 'last seen here' : '' }); t += long; if (i < at) { msgs.push({ from: i, to: i + 1, t0: t, t1: t + 0.6, label: 'ok', tone: 'ok' }); t += 0.6 } }
    if (at < 4 && !tr.slow) msgs.push({ from: at, to: at + 1, t0: t + 0.2, t1: t + 1, label: 'never sent', lost: true })
    lanes.push({ id: 'tr', x: 40, y: 150, w: 640, h: 215, span: 7.5, actors: STAGES, msgs, bars: bs })
    texts.push({ id: 'trt', x: 360, y: 384, align: 'middle', t: `Order ${tr.no}: server ${tr.server}, release ${tr.release}, ${tr.pay}, ${tr.place}, ${tr.app}, ${tr.size} books` })
  }
  const b = bill(c), n = num(cost(c))
  texts.push({ id: 'nb', x: 40, y: 418, t: `Notebook, case ${c.case + 1} of ${CASES.length}`, size: 'md' }, ...(s.notes.length ? s.notes : ['Nothing yet.']).map((t, i) => ({ id: 'n' + i, x: 40, y: 438 + i * 18, t, mono: false })))
  texts.push({ id: 'bill', x: 680, y: 418, t: `Collecting this costs £${n} a month`, size: 'md', align: 'end', tone: cost(c) > 700 ? 'warn' : 'plain' }, { id: 'b2', x: 680, y: 438, align: 'end', t: `metrics £${num(b.metrics)}, logs £${num(b.logs)}, traces £${num(b.traces)}` })
  return { h: 530, nodes, links, texts, bars, tables, lanes }
}
/** The detective used for grading. It asks up to four of the questions this design can answer, each time the one that best splits the suspects still standing, and names a cause only when one is left. */
function detective(c: C, truth: string, seed = 2): { found: boolean; asked: number } {
  const real = hour(truth, seed), ref = Object.fromEntries(KEYS.map(k => [k, hour(k, 3)])), score = Object.fromEntries(KEYS.map(k => [k, 0]))
  if (!c.gap) return { found: false, asked: 0 }
  const fields = (Object.keys(VALUES) as Field[]).filter(f => canCount(c, f)), rows = kept(c, real).slice(0, ROWS), ends = (h: Hour) => [...STAGES.map(e => h.lost.filter(o => o.end === e).length)]
  const share = (h: Hour, f: keyof O, v: string) => (h.lost.filter(o => o[f] === v).length + 0.5) / (h.lost.length + 3)
  const stray = (o: O) => (Object.keys(VALUES) as Field[]).reduce((u, f) => (u * real.all[f][o[f]]) / ORDERS, o.slow ? 0.001 : 0.25) // about 1 lost order in 15 has nothing to do with the case
  type Q = { split: (a: string, b: string) => number; like: (k: string) => number }
  const count = (get: (h: Hour) => number[]): Q => { const R = Object.fromEntries(KEYS.map(k => [k, get(ref[k]).map(x => x + 0.7)])), got = get(real); return { split: (a, b) => R[a].reduce((t, x, i) => t + (Math.sqrt(x) - Math.sqrt(R[b][i])) ** 2, 0), like: k => got.reduce((t, n, i) => t + n * Math.log(R[k][i]) - R[k][i], 0) } }
  const qs: Q[] = fields.map(f => count(h => per(h, f).map(x => x.n)))
  if (c.logs !== 'text') qs.push(count(ends))
  const F: (keyof O)[] = ['server', 'release', 'pay', 'place', 'app', 'basket', 'minute', 'end', 'slow']
  if (rows.length) qs.push({ split: (a, b) => rows.length * F.reduce((t, f) => t + [...new Set([...ref[a].lost, ...ref[b].lost].map(o => String(o[f])))].reduce((u, v) => u + (Math.sqrt(share(ref[a], f, v)) - Math.sqrt(share(ref[b], f, v))) ** 2, 0), 0), like: k => rows.reduce((t, o) => t + Math.log(0.93 * F.reduce((u, f) => u * share(ref[k], f, String(o[f])), 1) + 0.07 * stray(o)), 0) })
  let left = KEYS, asked = 0
  while (left.length > 1 && asked < LIMIT && qs.length) {
    const worth = (q: Q) => Math.min(...left.flatMap((a, i) => left.slice(i + 1).map(b => q.split(a, b)))) + 0.05 * left.reduce((t, a, i) => t + left.slice(i + 1).reduce((u, b) => u + Math.min(12, q.split(a, b)), 0), 0)
    let best = 0; qs.forEach((q, i) => { if (worth(q) > worth(qs[best])) best = i })
    const [q] = qs.splice(best, 1); asked++
    for (const k of KEYS) score[k] += q.like(k)
    const top = Math.max(...KEYS.map(k => score[k])); left = KEYS.filter(k => score[k] > top - 7)
  }
  return { found: left.length === 1 && left[0] === truth, asked }
}

const lab: Lab<S, C> = {
  still: true, cfg: { by: 'server', labels: 'many', logs: 'id', head: 1, tail: true, gap: true, guess: 'memory', case: 0 },
  controls: [
    { id: 'by', label: 'Count lost orders by', kind: 'choice', options: (Object.keys(VALUES) as Field[]).map(f => ({ value: f, label: WORD[f][0].toUpperCase() + WORD[f].slice(1) })) },
    { id: 'guess', label: 'Suspect', kind: 'choice', options: ['memory', 'wallet', 'basket', 'release', 'disk', 'stock', 'gift', 'batch'].map(k => ({ value: k, label: HOW[k].name })) },
    { id: 'gap', label: 'Compare orders placed with orders received', kind: 'toggle', note: 'Marks an order as lost if the warehouse hasn’t seen it in a minute' },
    { id: 'labels', label: 'Metrics are split by', kind: 'choice', options: [{ value: 'none', label: 'Nothing, totals only' }, { value: 'few', label: 'Server, release and time' }, { value: 'many', label: 'Also payment, place and app' }, { value: 'reader', label: 'Also each reader' }] },
    { id: 'logs', label: 'Logs are written as', kind: 'choice', options: [{ value: 'text', label: 'Free text' }, { value: 'id', label: 'Text with the order number' }, { value: 'event', label: 'One full record per request' }] },
    { id: 'head', label: 'Keep a trace of', kind: 'number', min: 0, max: 100, unit: '% of requests', note: 'Chosen by chance, before anyone knows how it ends' },
    { id: 'tail', label: 'Also keep traces that end badly', kind: 'toggle', note: 'Slow ones, and any marked as lost' },
  ],
  init: () => ({ asked: 0, show: { kind: 'none' }, notes: [], ruled: [], solved: false, seen: [] }),
  actions: [
    { id: 'count', label: 'Ask the metrics', run: (s, c) => { const f = c.by as Field, h = today(c); s.show = { kind: 'count', by: f }; if (!canCount(c, f)) return note(s, `Metrics by ${WORD[f]}: not collected.`); if (!c.gap) return note(s, `Metrics by ${WORD[f]}: no errors anywhere.`); s.seen.push(f); const p = per(h, f), hi = p.filter(x => x.rate > 4), lo = p.filter(x => x.rate <= 4); note(s, hi.length ? `By ${WORD[f]}: ${hi.map(x => `${x.v} loses ${num(x.rate, 1)} in 1,000`).join(', ')}${lo.length ? `. The rest: ${num(Math.min(...lo.map(x => x.rate)), 1)} to ${num(Math.max(...lo.map(x => x.rate)), 1)}` : ''}.` : `By ${WORD[f]}: nothing stands out.`) } },
    { id: 'logs', label: 'Search the logs', run: (s, c) => { s.show = { kind: 'logs' }; if (c.logs === 'text') return note(s, 'Logs: errors, but none about a missing order.'); if (!c.gap) return note(s, 'Logs: no way to tell which orders are missing.'); s.seen.push('end'); const n = STAGES.map(e => [e, today(c).lost.filter(o => o.end === e).length] as const).sort((a, b) => b[1] - a[1])[0]; note(s, `Logs: ${n[1]} of ${today(c).lost.length} lost orders were last seen at ${n[0]}.`) } },
    { id: 'lost', label: 'List lost orders with a trace', run: (s, c) => { const k = kept(c, today(c)); s.show = { kind: 'lost' }; if (k.length) s.seen.push('lost'); note(s, !c.gap ? 'Traces: some were kept, but none is marked as lost.' : `Traces: ${k.length} of ${today(c).lost.length} lost orders were kept.`) } },
    { id: 'name', label: 'Name the suspect', tone: 'ok', when: s => !s.solved, run: (s, c) => { if (c.guess === CASES[c.case]) { s.solved = true; s.notes = [...s.notes, `Solved: ${HOW[c.guess].name}.`].slice(-5) } else { s.ruled.push(c.guess); note(s, `Checked “${HOW[c.guess].name}”. It isn’t that.`) } } },
    { id: 'next', label: 'Take the next case', run: (_s, c) => { c.case = (c.case + 1) % CASES.length; return { asked: 0, show: { kind: 'none' }, notes: [], ruled: [], solved: false, seen: [] } } },
    { id: 'open', label: 'Open a trace', hidden: true, when: (s, c) => s.show.kind === 'lost' && kept(c, today(c)).length > 0, run: (s, c, _r, a) => { const o = kept(c, today(c))[+a || 0]; if (o) { s.show = { kind: 'trace', no: o.no }; s.seen.push('trace') } } },
  ],
  view,
  say: (s, c) => s.solved ? `Case closed with ${s.asked} questions: ${HOW[CASES[c.case]].name}.` : !c.gap ? 'Nothing is marked as wrong, because nobody compares what went in with what came out.' : s.asked > LIMIT ? 'That’s more than four questions. The answer still counts, but a Sunday night is short.' : s.show.kind === 'trace' ? 'One order, followed through every service it touched.' : s.show.kind === 'none' ? `${today(c).lost.length} orders are missing. Where would you look first?` : 'One clue. What would tell the remaining suspects apart?',
  readouts: (s, c) => [{ name: 'Questions asked', value: `${s.asked} of ${LIMIT}`, tone: s.asked > LIMIT ? 'warn' : 'plain' }, { name: 'Lost orders with a trace', value: c.gap ? `${kept(c, today(c)).length} of ${today(c).lost.length}` : 'nobody knows', tone: c.gap ? 'plain' : 'warn' }, { name: 'Metric series', value: num(series(c)), tone: series(c) > 1e6 ? 'bad' : 'plain' }, { name: 'Monthly bill', value: `£${num(cost(c))}`, tone: cost(c) > 700 ? 'warn' : 'ok' }],
  missions: {
    explore: {
      title: 'Follow one missing order', say: 'In the busiest hour, 60,000 orders were placed and **131 never reached the warehouse**. Nothing reported an error. You have good tools today: count, list, open one, then name the cause.',
      tasks: [{ text: 'Count lost orders by server', done: h => h.s.seen.includes('server') }, { text: 'List lost orders and open the trace of one', done: h => h.s.seen.includes('trace') }, { text: 'Name the cause', done: h => h.s.solved }],
      hints: ['Choose Server under “Count lost orders by”, then press Ask the metrics.', 'Press List lost orders with a trace, then click a row.', 'One server loses far more than the rest. Pick the suspect that explains it and press Name the suspect.'],
      learned: '**Metrics** say how much and roughly where. A **trace** says what happened to one order. You go from one to the other: narrow it down with counts, then look at a single case.',
      solve: [['do', 'count'], ['do', 'lost'], ['do', 'open', '0'], ['set', { guess: 'disk' }], ['do', 'name']],
    },
    simulate: {
      title: 'Pay for the evidence, not the noise', say: 'Priya opens the bill: **£3,790 a month**. The shop keeps a trace of every request and a full record of each one, and 499 in 500 of them say “fine”. Cut it without losing the ones that matter.',
      setup: { cfg: { labels: 'many', logs: 'event', head: 100, tail: false, case: 3 } },
      tasks: [{ text: 'Bring the bill under £700 a month', done: h => cost(h.c) < 700 }, { text: 'Under £700, keep a trace of at least 100 lost orders', done: h => cost(h.c) < 700 && kept(h.c, today(h.c)).length >= 100 }, { text: 'Do both with the order number in every log line', done: h => cost(h.c) < 700 && kept(h.c, today(h.c)).length >= 100 && h.c.logs !== 'text' }],
      hints: ['Traces cost the most. Move that slider first and watch how many lost orders survive.', 'Choosing by chance keeps 1% of everything, so it keeps 1% of what you’re looking for.', 'Keep 1% by chance, turn on “Also keep traces that end badly”, and use text logs with the order number.'],
      learned: 'Choosing at the start is cheap and blind. Choosing at the end keeps nearly every order that went wrong and a small share of the rest. It costs a waiting room, where traces sit until the outcome is known.',
      solve: [['set', { head: 1 }], ['set', { tail: true }], ['set', { logs: 'id' }]],
    },
    break: {
      title: 'Search with the wrong tools', say: 'This is how the shop looked a month ago: free-text logs, 1% of traces, and metrics that count errors. Orders are vanishing again. **Try to find one.** Then try Theo’s idea of splitting the metrics by reader.',
      setup: { cfg: { labels: 'few', logs: 'text', head: 1, tail: false, gap: false, case: 1 } },
      tasks: [{ text: 'Search the logs and find nothing about a missing order', done: h => h.used('logs') > 0 && h.s.show.kind === 'logs' && h.c.logs === 'text' }, { text: 'Compare orders placed with orders received, then list the lost ones: fewer than 5 have a trace', done: h => h.c.gap && h.s.show.kind === 'lost' && kept(h.c, today(h.c)).length < 5 }, { text: 'Split the metrics by reader and pass a million series', done: h => series(h.c) > 1e6 }],
      hints: ['Press Search the logs. Read the lines it finds.', 'Turn on “Compare orders placed with orders received”, then list the lost orders.', 'The last choice under “Metrics are split by” adds one set of series for every reader. Look at the bill.'],
      learned: 'A silent failure leaves no error to search for. And each new label multiplies the number of series. This is **cardinality**: a label with 200,000 values belongs in traces and logs, where it costs one field.',
      solve: [['do', 'logs'], ['set', { gap: true }], ['do', 'lost'], ['set', { labels: 'reader' }]],
    },
    fix: {
      title: 'Name the cause in four questions', say: 'A new case, and the same poor tools. Theo’s first idea is to keep traces that end badly. **See why that isn’t enough.** Then spend under £700 a month and solve it. A wrong name costs a question.',
      setup: { cfg: { labels: 'few', logs: 'text', head: 1, tail: false, gap: false, case: 2 } },
      tasks: [{ text: 'Keep traces that end badly, ask for the lost orders, and find none marked', done: h => h.c.tail && !h.c.gap && h.s.show.kind === 'lost' }, { text: 'For under £700, have at least 100 lost orders with a trace', done: h => h.c.gap && cost(h.c) < 700 && kept(h.c, today(h.c)).length >= 100 }, { text: 'Name the cause of a case in four questions or fewer', done: h => h.s.solved && h.s.asked <= LIMIT }],
      hints: ['An order that vanishes doesn’t end badly as far as anyone knows. Something has to notice that it never arrived.', 'If two servers look bad, ask what those two share. If one way of paying looks bad too, look for a suspect that needs both.', 'Servers 5 and 6 both run release 42, and gift cards are lost far more than cards. Used up your questions? Take the next case.'],
      learned: 'First define “worked” from the reader’s side: the order arrived. With that, a failure that nobody reports can be counted, kept and split until one suspect is left.',
      solve: [['set', { tail: true }], ['do', 'lost'], ['set', { gap: true }], ['set', { labels: 'many' }], ['do', 'count'], ['set', { by: 'pay' }], ['do', 'count'], ['set', { guess: 'gift' }], ['do', 'name']],
    },
  },
  prove: {
    title: 'Decide what Inkwell collects', say: 'You won’t be there next time. Choose what to collect, for **£700 a month at most**. The tests plant six different faults, and a detective gets four questions for each. It names a cause only when no other suspect fits.',
    start: { labels: 'few', logs: 'text', head: 1, tail: false, gap: false }, hints: ['Somebody has to notice before anybody can investigate.', 'Support gets an order number from the reader. What has to be stored for every order to answer?', 'Full records are the best evidence and cost too much for every request.'],
    checks: c => {
      const seeds = [2, 4], got = CASES.map(k => seeds.map(x => detective(c, k, x))), ok = got.filter(g => g.every(x => x.found)).length, worst = CASES.filter((_, i) => !got[i].every(x => x.found)).map(k => HOW[k].name), traced = c.gap ? Math.min(...CASES.map(k => kept(c, hour(k, 2)).length)) : 0
      return [
        { name: 'The alarm', pass: c.gap, got: c.gap ? 'Lost orders are counted a minute after they’re placed' : '1 order in 500 vanished and nobody was told', want: 'a signal that lost orders set off' },
        { name: 'Six hidden faults', pass: ok === 6, got: `${ok} of 6 named${worst.length && worst.length < 6 ? `. Missed: “${worst[0]}”` : ''}`, want: 'all six, in four questions each' },
        { name: 'Look inside a lost order', pass: traced >= 20, got: `At least ${traced} lost orders an hour have a trace`, want: '20 or more' },
        { name: 'A reader rings up', pass: c.logs !== 'text' || c.head === 100, got: c.logs !== 'text' ? 'Any order can be looked up by its number' : 'Most orders can’t be looked up by number', want: 'every order, lost or not' },
        { name: 'The bill', pass: cost(c) <= 700, got: `£${num(cost(c))} a month`, want: '£700 at most' },
      ]
    },
    answer: { labels: 'many', logs: 'id', head: 1, tail: true, gap: true },
    wrong: [{ labels: 'many', logs: 'id', head: 1, tail: true, gap: false }, { labels: 'many', logs: 'id', head: 5, tail: false, gap: true }, { labels: 'reader', logs: 'id', head: 1, tail: true, gap: true }, { labels: 'many', logs: 'event', head: 0, tail: false, gap: true }],
    questions: [
      { kind: 'number', ask: 'A metric is split by 6 servers, 5 kinds of page and 4 ways of paying. How many series is that at most?', unit: 'series', answer: 120, within: 0, right: 'Right. Labels multiply: 6 × 5 × 4 = 120. Add 50,000 readers and it’s six million.', wrong: 'Every mix of values is its own series, so multiply the three numbers.' },
      { kind: 'choice', ask: 'Servers 5 and 6 both fail more often than the others. What do you ask next?', options: [{ text: 'What do those two have in common?', right: true, why: 'Yes. Two machines failing alike usually share something: a release, a setting, a rack.' }, { text: 'Is server 5’s disk full?', why: 'That would explain one of them.' }, { text: 'Which readers were on them?', why: 'Readers are spread across all servers at random. They won’t explain a difference between machines.' }] },
      { kind: 'choice', ask: 'Which of these should wake somebody at night?', options: [{ text: 'One server’s processor is at 90%', why: 'It may be doing its job well. It’s useful to look at once something hurts readers.' }, { text: 'A log line contains the word “error”', why: 'Some always do. People soon learn to ignore an alarm like that.' }, { text: '2 in 100 orders placed haven’t arrived', right: true, why: 'Yes. Readers are being hurt, whatever the cause turns out to be.' }] },
      { kind: 'order', ask: 'Put an investigation in a sensible order.', items: ['See that orders are going missing', 'Split the count until one group stands out', 'Open the trace of one order from that group', 'Fix it and watch the count fall'], right: 'Right. From the whole, to a group, to one case, and back to the whole.', wrong: 'Start with the number that shows readers are hurt, and finish by checking the same number.' },
    ],
    model: 'We count every order twice: when it’s placed and when the warehouse has it. **If one is missing after a minute, that’s a failure,** whether or not anything reported an error. That number has the alarm on it.\n\nMetrics are split by server, release, time, payment, place and app. We never split by reader. Every log line carries the order number, so support can look up any order.\n\nWe trace 1% of requests by chance and keep all traces of lost and slow orders. It costs about £530 a month. The price is that a normal request from last week probably has no trace.',
    checklist: ['Defines success from the reader’s side', 'Says how a failure with no error is noticed', 'Says what is thrown away, and who decides', 'Has a limit on labels'],
    compare: { head: ['Signal', 'Good for', 'Watch out for'], rows: [['Metrics', 'How much, since when, which group; alarms', 'Every label multiplies the cost'], ['Logs', 'Looking up one thing by its number', 'Free text can’t be counted or joined'], ['Traces', 'Where one request went and where it waited', 'Too many to keep; choose which'], ['Full records', 'Questions nobody thought of in advance', 'Costly for every request']] },
  },
}

export default lab
