import { clamp, num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// 48 servers in three places. Orders are shared equally among the servers in use. A server can do 200 orders a minute; more than that fails.
// Changing version takes a server out for 30 s. Rolling back changes 8 servers every 15 s. 2 orders in 1,000 fail whatever you do.
// Release 42 comes in four kinds: fine; fails 1 order in 10; fails 3 in 10 once it has run for 8 minutes; fails 15 in 1,000 (gift cards).
// The watcher compares the new version’s failures with the old one’s over the last 5 minutes, once it has seen 200 orders.
// A dead server keeps getting orders until it has missed health checks for the set time. Healthy servers miss 1 check in 50.
const N = 48, PER = 50, OUT = 3, BACK = 8, BASE = 0.002, MIN = 4, LEAK = 32, WATCH = 20, PLACES = ['Leeds', 'Rotterdam', 'Singapore']
type C = { orders: number; kind: string; canary: number; bake: number; batch: number; auto: boolean; limit: number; check: number }
interface V { v: number; wait: number; age: number; dead: boolean; miss: number; off: number }
interface Row { n: number; fail: number; nn: number; ne: number; on: number; oe: number }
interface S { f: V[]; phase: 'idle' | 'canary' | 'rolling' | 'done' | 'back'; clock: number; took: number; hist: Row[]; hurt: number; over: number; why: string; peak: number; quiet: number; since: number; kind: string; tried: number; watched: number }
/** The extra share of orders a server on release 42 fails. The kind is fixed when it ships. */
const bad = (s: S, age: number) => s.kind === 'broken' ? 0.1 : s.kind === 'leak' ? (age > LEAK ? 0.3 : 0) : s.kind === 'gift' ? 0.015 : 0
const on = (s: S) => s.f.filter(x => x.v).length
const recent = (s: S, k = MIN) => s.hist.slice(-k)
const failing = (s: S) => { const h = recent(s), n = sum(h.map(x => x.n)); return n ? sum(h.map(x => x.fail)) / n : 0 }
const rates = (s: S) => { const nn = sum(s.hist.map(h => h.nn)), old = sum(s.hist.map(h => h.on)); return { nn, neu: nn ? sum(s.hist.map(h => h.ne)) / nn : 0, old: old >= 200 ? sum(s.hist.map(h => h.oe)) / old : BASE } }
const change = (x: V, v: number) => { x.v = v; x.wait = OUT; x.age = 0 }

function step(s: S, c: C, rnd: () => number) {
  // The release itself.
  const waiting = s.f.filter(x => !x.v && !x.dead)
  s.clock++; s.since++
  if (s.phase === 'canary' && s.clock >= OUT + c.bake * MIN) { s.phase = 'rolling'; s.watched = (s.clock - OUT) / MIN }
  else if (s.phase === 'rolling') { waiting.slice(0, c.batch).forEach(x => change(x, 1)); if (waiting.length <= c.batch) { s.phase = 'done'; s.took = s.clock / MIN; s.clock = 0 } }
  else if (s.phase === 'back') { s.f.filter(x => x.v).slice(0, BACK).forEach(x => change(x, 0)); if (!on(s)) s.phase = 'idle' }
  if (c.auto && ['canary', 'rolling', 'done'].includes(s.phase)) { const r = rates(s); if (r.nn >= 200 && r.neu - r.old > c.limit / 100) { s.why = `It was failing ${num(r.neu * 100, 1)}% of orders against ${num(r.old * 100, 1)}%.`; s.phase = 'back'; s.clock = 0 } }
  s.peak = Math.max(s.peak, on(s))
  // Health checks.
  const gone = Math.max(1, Math.round(c.check / 15))
  for (const x of s.f) { x.miss = x.dead || rnd() < 0.02 ? x.miss + 1 : 0; if (x.miss >= gone) x.off = 8; else if (x.off) x.off--; if (x.wait) x.wait--; else if (x.v && !x.dead) x.age++ }
  // One quarter-minute of orders.
  const use = s.f.filter(x => !x.off && !x.wait), want = c.orders / MIN, each = use.length ? want / use.length : 0, row: Row = { n: 0, fail: 0, nn: 0, ne: 0, on: 0, oe: 0 }
  let hurt = 0
  if (!use.length) { row.n = row.fail = hurt = Math.round(want); s.over += hurt }
  for (const x of use) {
    const n = poisson(each, rnd); row.n += n
    if (x.dead) { row.fail += n; hurt += n; continue }
    const full = Math.max(0, n - Math.max(PER, each <= PER ? n : PER)), did = n - full, base = Math.min(did, poisson(did * BASE, rnd)), extra = x.v ? Math.min(did - base, poisson(did * bad(s, x.age), rnd)) : 0
    row.fail += full + base + extra; hurt += full + extra; s.over += full
    if (x.v) { row.nn += did; row.ne += base + extra } else { row.on += did; row.oe += base }
  }
  s.hurt += hurt; s.quiet = row.fail / Math.max(1, row.n) < 0.01 ? s.quiet + 1 : 0
  s.hist = [...s.hist.slice(-(WATCH - 1)), row]
}
const fresh = (s: S) => { s.hurt = 0; s.over = 0; s.quiet = 0; s.since = 0 }
const STAGE = { idle: 'No release running', canary: 'Canary', rolling: 'Reaching the rest', done: 'Everywhere', back: 'Rolling back' }
function view(s: S, c: C): Scene {
  const r = rates(s), n = on(s), fail = failing(s), trying = Math.max(0, s.clock - OUT) / MIN
  return {
    h: 495,
    nodes: [{ id: 'u', kind: 'users', x: 360, y: 48, name: 'Readers', sub: `${num(c.orders)} orders a minute` }, ...PLACES.map((p, i) => ({ id: 'z' + i, kind: 'lb' as const, x: 130 + i * 230, y: 182, name: p, sub: `${s.f.slice(i * 16, i * 16 + 16).filter(x => !x.off && !x.wait).length} in use` }))],
    links: PLACES.map((_, i) => ({ from: 'u', to: 'z' + i, flow: 1 })),
    grids: PLACES.map((_, z) => ({ id: 'g' + z, x: 50 + z * 230, y: 248, cols: 8, size: 26, wide: 20, cells: Array.from({ length: 16 }, (_, k) => { const i = z * 16 + k, x = s.f[i], sick = !!x.v && bad(s, x.age) > 0; return { t: x.dead ? '×' : x.wait ? '·' : x.v ? '42' : '41', act: x.dead ? undefined : `kill:${i}`, solid: !!x.v && !x.wait && !x.dead, tone: (x.dead ? 'bad' : x.wait || x.off ? 'dim' : x.v ? (sick ? 'bad' : 'info') : 'plain') as Tone } }) })),
    texts: [
      { id: 'k', x: 360, y: 320, align: 'middle', t: 'Filled: release 42, red if it’s failing orders. Dot: restarting. ×: dead. Click a server to switch it off.' },
      { id: 'st', x: 50, y: 362, size: 'md', t: s.phase === 'canary' ? `Canary: ${num(trying, 1)} of ${c.bake} minutes watched` : s.phase === 'done' ? `Everywhere, after ${num(s.took, 1)} minutes` : s.phase === 'idle' && s.why ? 'Release 42 was withdrawn' : STAGE[s.phase], tone: s.phase === 'back' || (s.phase === 'idle' && s.why) ? 'warn' : 'plain' },
      ...(s.why && s.phase !== 'canary' && s.phase !== 'rolling' ? [{ id: 'why', x: 50, y: 382, t: s.why }] : []),
    ],
    bars: [
      { id: 'roll', x: 50, y: 402, w: 290, max: N, items: [{ name: 'On release 42', v: n, text: `${n} of ${N}` }, { name: 'Orders lost', v: Math.min(N, (s.hurt / 3000) * N), text: num(s.hurt), tone: s.hurt > 300 ? 'bad' : 'warn' }] },
      { id: 'cmp', x: 400, y: 370, w: 270, max: 10, limit: c.auto ? clamp(r.old * 100 + c.limit, 0, 10) : undefined, title: c.auto ? 'Failing orders; dashed: roll back above' : 'Failing orders, last 5 minutes', items: [{ name: 'Release 41', v: r.old * 100, text: `${num(r.old * 100, 1)}%` }, { name: 'Release 42', v: r.nn ? r.neu * 100 : 0, text: r.nn ? `${num(r.neu * 100, 1)}%` : 'not seen', tone: r.neu * 100 > 1 ? 'bad' : 'info' }, { name: 'All, last minute', v: fail * 100, text: `${num(fail * 100, 1)}%`, tone: fail > 0.01 ? 'bad' : 'info' }] },
    ],
  }
}
const base: C = { orders: 6000, kind: 'fine', canary: 0, bake: 5, batch: 8, auto: false, limit: 2, check: 30 }
const lab: Lab<S, C> = {
  dt: 0.25, unit: ' min', ms: 130, cfg: base,
  controls: [
    { id: 'kind', label: 'Release 42', kind: 'choice', options: [{ value: 'fine', label: 'Works' }, { value: 'broken', label: 'Fails 1 order in 10' }, { value: 'leak', label: 'Fails after 8 minutes' }, { value: 'gift', label: 'Fails only gift cards' }] },
    { id: 'canary', label: 'Try it first on', kind: 'number', min: 0, max: 12, unit: 'servers' },
    { id: 'bake', label: 'Watch those for', kind: 'number', min: 1, max: 20, unit: 'min', when: c => c.canary > 0 },
    { id: 'batch', label: 'Then change, every 15 s,', kind: 'number', min: 1, max: 24, unit: 'servers' },
    { id: 'auto', label: 'Roll back by itself', kind: 'toggle', note: 'Compares release 42 with release 41' },
    { id: 'limit', label: 'Roll back if failures rise by', kind: 'number', min: 0.1, max: 5, step: 0.1, unit: 'in 100', when: c => c.auto },
    { id: 'check', label: 'Drop a silent server after', kind: 'number', min: 15, max: 180, step: 15, unit: 's' },
    { id: 'orders', label: 'Orders', kind: 'number', min: 2000, max: 9000, step: 500, unit: '/min' },
  ],
  init: c => ({ f: Array.from({ length: N }, () => ({ v: 0, wait: 0, age: 0, dead: false, miss: 0, off: 0 })), phase: 'idle', clock: 0, took: 0, hist: [], hurt: 0, over: 0, why: '', peak: 0, quiet: 0, since: 0, kind: c.kind, tried: 0, watched: 0 }),
  step, view,
  actions: [
    { id: 'ship', label: 'Ship release 42', when: s => s.phase === 'idle' || s.phase === 'done', run: (s, c) => { fresh(s); for (const x of s.f) if (x.v) { x.v = 0; x.age = 0 } s.hist = s.hist.map(h => ({ ...h, nn: 0, ne: 0 })); s.why = ''; s.took = 0; s.clock = 0; s.peak = 0; s.kind = c.kind; s.tried = c.canary; s.watched = 0; s.phase = c.canary ? 'canary' : 'rolling'; s.f.filter(x => !x.dead).slice(0, c.canary).forEach(x => change(x, 1)) } },
    { id: 'undo', label: 'Roll back now', when: s => on(s) > 0 && s.phase !== 'back', run: s => { s.phase = 'back'; s.clock = 0; s.why = 'Somebody pressed the button.' } },
    { id: 'kill', label: 'Switch off one server', tone: 'bad', when: s => s.f.some(x => !x.dead), run: (s, _c, rnd, a) => { fresh(s); const live = s.f.map((x, i) => (x.dead ? -1 : i)).filter(i => i >= 0), i = a ? +a : live[Math.floor(rnd() * live.length)]; if (s.f[i]) s.f[i].dead = true } },
    { id: 'zone', label: 'Cut off Rotterdam', tone: 'bad', when: s => s.f.slice(16, 32).some(x => !x.dead), run: s => { fresh(s); for (const x of s.f.slice(16, 32)) x.dead = true } },
    { id: 'heal', label: 'Bring dead servers back', tone: 'ok', when: s => s.f.some(x => x.dead), run: s => { for (const x of s.f) if (x.dead) { x.dead = false; x.wait = OUT; x.miss = 0; x.off = 0 } } },
  ],
  say: (s, c) => { const f = failing(s), dead = s.f.filter(x => x.dead && !x.off).length; return dead ? `${dead === 1 ? 'A dead server is' : `${dead} dead servers are`} still being sent orders, and every one is lost.` : s.over > 50 && f > 0.01 ? 'Too few servers are in use for this many orders.' : s.phase === 'back' ? `Going back to release 41. ${s.why}` : f > 0.01 ? (c.auto ? 'Release 42 is failing orders. The watcher needs to see enough of them.' : 'Release 42 is failing orders, and nobody has told the rollout to stop.') : s.phase === 'canary' ? `${c.canary} servers have release 42. The other ${N - c.canary} show what normal looks like.` : s.phase === 'rolling' ? 'Release 42 is spreading.' : s.phase === 'done' ? 'Release 42 is everywhere.' : s.f.some(x => x.dead) ? 'The dead servers are out of use, and the others carry their orders.' : s.why ? 'Every server is back on release 41.' : 'All is calm. That’s the time to test what happens when something breaks.' },
  readouts: (s) => [{ name: 'Failing now', value: `${num(failing(s) * 100, 1)}%`, tone: failing(s) > 0.01 ? 'bad' : 'ok' }, { name: 'Lost since the last event', value: num(s.hurt), tone: s.hurt > 300 ? 'bad' : 'plain' }, { name: 'Most servers on 42', value: `${s.peak} of ${N}` }, { name: 'Release', value: s.phase === 'done' ? `took ${num(s.took, 1)} min` : s.phase === 'idle' ? (s.why ? 'withdrawn' : 'not started') : STAGE[s.phase].toLowerCase() }],
  charts: [
    { title: 'Failing orders', unit: '%', floor: 5, series: [{ name: 'Failing', get: s => +(100 * (s.hist.length ? s.hist.at(-1)!.fail / Math.max(1, s.hist.at(-1)!.n) : 0)).toFixed(2) }] },
    { title: 'Servers on release 42', floor: 48, series: [{ name: 'Servers', get: on }] },
  ],
  missions: {
    explore: {
      title: 'Break one thing on purpose', say: 'Priya has a question nobody can answer: **what happens when a server dies?** The shop has spare room, it’s ten on a Tuesday morning and everyone is awake. Guess first, then switch one off and count.',
      setup: { cfg: { check: 180 }, script: [['wait', 8]] },
      tasks: [{ text: 'Switch off one server and lose more than 150 orders', done: h => h.used('kill') > 0 && h.s.hurt > 150 }, { text: 'Change a setting so that losing a server costs under 60', done: h => h.used('kill') > 0 && h.s.f.some(x => x.dead) && h.s.since >= 12 && h.s.hurt < 60 }, { text: 'Cut off Rotterdam and be under 1% failing within 2 minutes', done: h => h.s.f.filter(x => x.dead).length >= 16 && h.s.since <= 8 && h.s.quiet >= 2 }],
      hints: ['Click any server, or use the button. Then press play and watch the failing orders.', 'The dead server keeps getting orders until it has been silent for 180 seconds. That’s a long time.', 'Set “Drop a silent server after” to 30 s. Bring the dead ones back, and try again.'],
      learned: 'A **chaos test** is an experiment: say what should happen, break one small thing, and compare. The dead server was no surprise. Sending it orders for three minutes was.',
      solve: [['do', 'kill', '20'], ['wait', 20], ['do', 'heal'], ['set', { check: 30 }], ['wait', 10], ['do', 'kill', '37'], ['wait', 14], ['do', 'zone'], ['wait', 12]],
    },
    simulate: {
      title: 'Ship quickly at Christmas', say: 'Release 42 is good, and it’s December: **7,500 orders a minute**. Every server that’s changing version is out for 30 seconds, and the others must carry its share. Find how fast you can go.',
      setup: { cfg: { orders: 7500, batch: 16 }, script: [['wait', 6]] },
      tasks: [{ text: 'Ship so fast that 200 orders are lost to full servers', done: h => h.s.over > 200 }, { text: 'Reach all 48 servers in 4 minutes or less, losing under 20 orders', done: h => h.s.phase === 'done' && h.s.took <= 4 && h.s.clock > 4 && h.s.hurt < 20 }, { text: 'Do it with a canary first, in 10 minutes or less', done: h => h.s.phase === 'done' && h.s.tried > 0 && h.s.took <= 10 && h.s.clock > 4 && h.s.hurt < 20 }],
      hints: ['Press Ship release 42 with the settings you’re given.', '7,500 orders need 38 servers at 200 each. So at most 10 can be out at once, and each is out for two steps.', 'Change 4 or 5 servers at a time. For the last task, try it first on 2 servers and watch them for 5 minutes.'],
      learned: 'A rollout borrows capacity from the shop. The busier it is, the fewer servers can change at once, so big releases wait for a quiet hour.',
      solve: [['do', 'ship'], ['wait', 12], ['set', { batch: 4 }], ['do', 'ship'], ['wait', 22], ['set', { canary: 2 }], ['do', 'ship'], ['wait', 45]],
    },
    break: {
      title: 'Ship it on a Friday', say: 'It’s ten to five. Release 42 passed its tests. It also fails **1 order in 10**, which nobody knows yet. Ship it the way the shop always has: to everyone, as fast as it goes.',
      setup: { cfg: { kind: 'broken' }, script: [['wait', 8]] },
      tasks: [{ text: 'Reach all 48 servers', done: h => h.s.peak === N && h.s.phase === 'done' }, { text: 'Lose 1,000 orders', done: h => h.s.hurt >= 1000 }, { text: 'Roll back, and wait until every server is on 41 again', done: h => h.used('undo') > 0 && h.s.hurt >= 1000 && h.s.phase === 'idle' && on(h.s) === 0 }],
      hints: ['Press Ship release 42 and watch the grid turn.', 'Do nothing for two minutes. That’s how long it takes somebody to look at a graph on a good day.', 'Press Roll back now. Keep watching: the orders don’t stop failing at once.'],
      learned: 'Ninety seconds to reach everyone means ninety seconds to hurt everyone. The number of readers a mistake can reach is its **blast radius**, and here it was all of them.',
      solve: [['do', 'ship'], ['wait', 16], ['do', 'undo'], ['wait', 14]],
    },
    fix: {
      title: 'Catch the one that waits', say: 'Theo adds a **canary**: four servers first, three minutes of watching, and an automatic way back. This release **leaks memory** and only fails after eight minutes. See what the canary misses, then catch it.',
      setup: { cfg: { kind: 'leak', canary: 4, bake: 3, auto: true, limit: 1 }, script: [['wait', 8]] },
      tasks: [{ text: 'See the leak pass a canary and reach 40 servers', done: h => h.s.kind === 'leak' && h.s.tried > 0 && h.s.peak >= 40 }, { text: 'Have it withdrawn by itself, after losing fewer than 200 orders', done: h => h.s.kind === 'leak' && h.c.auto && h.s.phase === 'idle' && !!h.s.why && h.s.peak <= 12 && h.s.hurt < 200 }, { text: 'With the same safeguards, get a release that works to everyone in 20 minutes', done: h => h.s.kind === 'fine' && h.s.tried > 0 && h.c.auto && h.s.watched >= 8 && h.s.phase === 'done' && h.s.took <= 20 }],
      hints: ['Ship it once as it is. The rollback works, but look at how many servers had it.', 'A canary only shows what goes wrong while you’re watching.', 'Watch for 10 minutes. Then set Release 42 to “Works” and ship again.'],
      learned: 'A canary trades time for safety. Watch for as long as your slowest kind of failure takes to show, and keep watching after it’s everywhere.',
      solve: [['do', 'ship'], ['wait', 52], ['set', { bake: 10 }], ['do', 'ship'], ['wait', 52], ['set', { kind: 'fine' }], ['do', 'ship'], ['wait', 56]],
    },
  },
  prove: {
    title: 'Make Friday boring', say: 'Write the shop’s release rules. The tests ship all four kinds of release 42, then cut off Rotterdam. The good one must reach everyone **within 20 minutes**, because one day the release will be the repair.',
    start: { ...base, batch: 12, check: 60 }, hints: ['Three of the four releases must be stopped, and the good one mustn’t be.', 'The gift card bug raises failures by 1.5 in 100. Set the trigger below that, but not so low that chance sets it off.', 'Servers miss a health check now and then. If you drop them at the first miss, there may be too few left when a whole place goes.'],
    checks: c0 => {
      const go = (kind: string, seeds = [1, 2, 3]) => seeds.map(k => run(lab, { ...c0, kind, orders: 6000 }, 130, [[20, 'ship']], k).at(-1)!.s), good = go('fine'), most = (a: S[]) => Math.max(...a.map(s => s.hurt)), stopped = good.filter(s => s.phase !== 'done' || s.why).length, took = Math.max(...good.map(s => s.took))
      const b = most(go('broken')), l = most(go('leak')), gift = most(go('gift')), z = Math.max(...[1, 2, 3].map(k => run(lab, { ...c0, orders: 6000 }, 60, [[20, 'zone']], k).at(-1)!.s.hurt))
      return [
        { name: 'The good release', pass: !stopped && took <= 20 && most(good) < 50, got: stopped ? 'It was still not everywhere, or was withdrawn by mistake' : most(good) >= 50 ? `It lost ${num(most(good))} orders to full servers` : `Everywhere in ${num(took, 1)} minutes`, want: '20 minutes, fewer than 50 orders lost' },
        { name: 'Fails 1 order in 10', pass: b <= 150, got: `${num(b)} orders lost`, want: '150 at most' },
        { name: 'Fails after 8 minutes', pass: l <= 200, got: `${num(l)} orders lost`, want: '200 at most' },
        { name: 'Fails only gift cards', pass: gift <= 60, got: `${num(gift)} orders lost`, want: '60 at most' },
        { name: 'Rotterdam goes dark', pass: z <= 1200, got: `${num(z)} orders lost in 10 minutes`, want: '1,200 at most' },
      ]
    },
    answer: { canary: 3, bake: 11, batch: 6, auto: true, limit: 0.9, check: 30 },
    wrong: [{ canary: 3, bake: 3, batch: 6, auto: true, limit: 0.9, check: 30 }, { canary: 3, bake: 11, batch: 6, auto: true, limit: 2, check: 30 }, { canary: 3, bake: 11, batch: 6, auto: true, limit: 0.9, check: 15 }, { canary: 12, bake: 20, batch: 1, auto: true, limit: 0.1, check: 30 }],
    questions: [
      { kind: 'choice', ask: 'A canary gets 1% of traffic for an hour and shows nothing wrong. Released to all, the database slows to a crawl. What did the canary miss?', options: [{ text: 'It ran for too short a time', why: 'An hour is long enough for most things. This fault depends on how many servers have the change.' }, { text: 'Load that only appears when everyone has the change', right: true, why: 'Yes. At 1%, a query that costs ten times more is hardly noticed. Go up in steps, such as 1%, 10%, 50%, and watch shared parts at each.' }, { text: 'Errors on the new version', why: 'There were none to see on 1%. The harm shows up in the database, and only at scale.' }] },
      { kind: 'number', ask: 'A bad release fails 1 order in 20. Your canary gets 2% of 10,000 orders a minute and is stopped after 6 minutes. How many orders are lost?', unit: 'orders', answer: 60, within: 0, right: 'Right. 200 orders a minute for 6 minutes is 1,200, and 1 in 20 of those is 60. At full size it would be 3,000.', wrong: 'Find the orders the canary handles in 6 minutes, then take 1 in 20.' },
      { kind: 'choice', ask: 'A release renames a database column. Why can’t you roll it back?', options: [{ text: 'Rollbacks take too long', why: 'Speed isn’t the trouble here.' }, { text: 'Canaries don’t test databases', why: 'They can. But the canary and the old servers share one database.' }, { text: 'The old version looks for a column that’s gone', right: true, why: 'Yes. Add the new column first, write both, move the readers over, and remove the old one a release later. Each step can be undone.' }] },
      { kind: 'order', ask: 'Put a chaos test in order.', items: ['Say which number shows that readers are fine', 'Predict that it won’t change', 'Break one small thing, with a stop button ready', 'Compare, and fix what surprised you'], right: 'Right. Without the first two it’s only breaking things.', wrong: 'It’s an experiment: a measure, a prediction, then the smallest change that tests it.' },
    ],
    model: 'Every release goes to three servers first, in Leeds, and is watched for 11 minutes. Then six servers change every 15 seconds. If the new version fails 0.9 in 100 orders more than the old one, it’s withdrawn without asking anybody.\n\n**A good release takes 14 minutes instead of two.** For a repair in the middle of an outage, two people may agree to skip the wait.\n\nServers are dropped after two missed health checks. Once a month, on a Tuesday morning, we switch something off and see whether all of this still works.',
    checklist: ['Limits how many readers a bad release can reach', 'Says what is compared, and for how long', 'Says who or what presses the button', 'Admits how much slower a good release gets'],
    compare: { head: ['Way to release', 'Good for', 'Watch out for'], rows: [['All at once', 'Quick; nothing runs twice', 'Everyone meets the bug together'], ['Rolling, a few at a time', 'No spare servers needed', 'Two versions run side by side; rolling back is as slow'], ['Blue and green', 'Switching back in a second', 'Twice the servers; everyone still moves at once'], ['Canary', 'Meeting the bug with few readers', 'Slower; needs enough traffic to judge'], ['Feature flag', 'Switching one thing off without a release', 'Old flags pile up and need clearing']] },
  },
}
export default lab
