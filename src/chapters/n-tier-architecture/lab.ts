import { clamp, num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene, SLink, SNode, SZone, Tone } from '../../scene/types.ts'

// Three jobs: draw the page (3 ms of processor time), apply the rules (20 ms for an order, 2 ms for an account page, 100 ms for a
// gift search), read or write data (5 ms). Ordinary pages only need drawing. For every 100 visits to them there are 5 orders and
// 5 account pages, plus 8 gift searches while the finder is open. The layout decides which jobs share processors.
// A machine has 4 processors (8 when one big machine does everything). Each trip between machines adds 1 ms. Readers leave after 3 seconds.
// An intruder on a page machine copies 1,000 customers a second once they hold the database password. If the password isn't
// there but the database can be reached, they guess it in 8 seconds: it's a dictionary word.
// Not modelled: page machines running out of connections while they wait for a slow rules tier.
type C = { rate: number; tiers: string; web: number; app: number; direct: boolean; wall: boolean }
interface Job { at: number; kind: number; i: number; k: number }
interface S { q: Job[]; debt: number[]; gift: boolean; spy: boolean; guess: number; rows: number; hist: { used: number[]; in: number[]; lost: number[]; refused: number }[] }
const SEC = 10, PATIENCE = 3, CUSTOMERS = 40000, GUESS = 8
const three = (c: C) => c.tiers === '3'
const pool = (c: C, stage: number) => (c.tiers === '1' ? 0 : c.tiers === '2' ? (stage === 2 ? 2 : 0) : stage)
const cores = (c: C, p: number) => (c.tiers === '1' ? 8 : p === 2 ? 4 : p === 1 ? c.app * 4 : c.web * 4)
const COST = [3, 20, 5]
/** The jobs a request needs, in order: [stage, ms]. Jobs on the same machine are done in one go, by one worker. */
const jobs = (c: C, kind: number): [number, number][] => kind === 0 ? [[0, 3]] : kind === 1 ? [[0, 3], [1, COST[1]], [2, 5]] : kind === 2 ? (three(c) && c.direct ? [[0, 3], [2, 5]] : [[0, 3], [1, 2], [2, 5]]) : [[0, 3], [1, 100], [2, 5]]
const path = (c: C, kind: number) => jobs(c, kind).reduce<[number, number][]>((a, [st, ms]) => { const l = a.at(-1); if (l && pool(c, l[0]) === pool(c, st)) l[1] += ms; else a.push([st, ms]); return a }, [])
const cost = (c: C) => (c.tiers === '1' ? 330 : c.tiers === '2' ? c.web * 130 + 200 : c.web * 40 + c.app * 120 + 200)
/** Is the database's password, or the data itself, on the machine that draws pages? */
const exposed = (c: C) => !three(c) || c.direct
const reach = (c: C) => !three(c) || !c.wall
const win = (s: S, n = SEC) => s.hist.slice(-n)
const busy = (s: S, c: C, stage: number) => { const h = win(s); return h.length ? sum(h.map(x => x.used[pool(c, stage)])) / h.length : 0 }
const share = (s: S, a: number[], n = SEC) => { const h = win(s, n), all = sum(h.flatMap(x => a.map(k => x.in[k]))); return all ? clamp(sum(h.flatMap(x => a.map(k => x.lost[k]))) / all, 0, 1) : 0 }
const PAGES = [0], REST = [1, 2, 3]
const waiting = (s: S, stage?: number, c?: C) => sum(s.q.map(j => (stage === undefined || path(c!, j.kind)[j.i]?.[0] === stage ? j.k : 0)))
const calm = (s: S) => s.hist.length >= SEC && !sum(win(s).flatMap(h => h.lost))

function step(s: S, c: C, rnd: () => number, t: number) {
  const lost = [0, 0, 0, 0], h = { used: [0, 0, 0], in: [1, 0.05, 0.05, s.gift ? 0.08 : 0].map(f => poisson((c.rate * f) / SEC, rnd)), lost, refused: 0 }
  // They arrive mixed, not all of one kind and then all of the next.
  for (let part = 0; part < 4; part++) h.in.forEach((all, kind) => { const k = Math.floor((all * (part + 1)) / 4) - Math.floor((all * part) / 4); if (k) s.q.push({ at: t, kind, i: 0, k }) })
  const left = [0, 1, 2].map(p => (cores(c, p) * 1000) / SEC - s.debt[p]), full = left.map(l => l)
  for (let n = 0; n < s.q.length; n++) {
    const j = s.q[n], go = path(c, j.kind), at = go[j.i]
    if (!at) { j.k = 0; continue } // the layout changed under it
    if (t - j.at >= PATIENCE) { lost[j.kind] += j.k; j.k = 0; continue }
    // The page machine tries the database itself, and the network says no.
    if (at[0] === 2 && j.kind === 2 && three(c) && c.direct && c.wall) { lost[2] += j.k; h.refused += j.k; j.k = 0; continue }
    const p = pool(c, at[0]); if (left[p] <= 0) continue
    const k = Math.min(j.k, Math.ceil(left[p] / at[1])); left[p] -= k * at[1]; j.k -= k
    if (j.i + 1 < go.length) s.q.push({ ...j, i: j.i + 1, k })
  }
  s.q = s.q.filter(j => j.k > 0)
  s.debt = left.map(l => Math.max(0, -l)); h.used = left.map((l, p) => clamp((full[p] - Math.max(0, l)) / full[p], 0, 1))
  if (s.spy) { if (reach(c) && !exposed(c)) s.guess = Math.min(GUESS, s.guess + 1 / SEC); if (reach(c) && (exposed(c) || s.guess >= GUESS)) s.rows = Math.min(CUSTOMERS, s.rows + 1000 / SEC) }
  s.hist = [...s.hist.slice(-29), h]
}
const pc = (x: number) => `${Math.round(x * 100)}%`
const heat = (b: number): Tone => (b > 0.97 ? 'bad' : b > 0.85 ? 'warn' : 'plain')
const copying = (s: S, c: C) => s.spy && reach(c) && (exposed(c) || s.guess >= GUESS)

function view(s: S, c: C): Scene {
  const w = busy(s, c, 0), a = busy(s, c, 1), d = busy(s, c, 2), bent = 230
  const zone = (id: string, x: number, x2: number, name: string, tone?: Tone): SZone => ({ id, x, y: 66, w: x2 - x, h: 200, name, tone })
  const zones = c.tiers === '1' ? [zone('z', 156, 704, 'One big machine', heat(w))] : c.tiers === '2' ? [zone('z', 156, 510, 'Page machines, which also apply the rules', heat(w)), zone('zd', 548, 704, 'Database machine', heat(d))] : [zone('z', 156, 318, 'Page machines', heat(w)), zone('za', 344, 510, 'Rules machines', heat(a)), zone('zd', 548, 704, 'Database machine', heat(d))]
  const row = (id: string, x: number, n: number, b: number) => ({ id, x, y: 94, cols: n, size: 20, cells: Array.from({ length: n }, (): SCell => ({ tone: heat(b) === 'plain' ? 'info' : heat(b), solid: b > 0.5 })) })
  const nodes: SNode[] = [
    { id: 'u', kind: 'users', x: 62, y: 184, name: 'Readers', sub: `${num(c.rate)}/s` },
    { id: 'w', kind: 'server', x: 236, y: 184, name: 'Draw pages', sub: `${pc(w)} busy`, fill: w, stack: Math.min(9, Math.ceil(waiting(s, 0, c) / 200)), tone: s.spy ? 'bad' : heat(w) },
    { id: 'a', kind: 'server', x: 426, y: 184, name: 'Apply rules', sub: `${pc(a)} busy`, fill: a, stack: Math.min(9, Math.ceil(waiting(s, 1, c) / 40)), tone: heat(a) },
    { id: 'd', kind: 'db', x: 626, y: 184, name: 'Keep data', sub: `${pc(d)} busy`, fill: d, tone: copying(s, c) ? 'bad' : heat(d) },
  ]
  if (s.spy) nodes.push({ id: 'spy', kind: 'user', x: 236, y: 350, name: 'Intruder', sub: 'on a page machine', tone: 'bad' })
  const links: SLink[] = [{ from: 'u', to: 'w', flow: 1.5 }, { from: 'w', to: 'a', flow: s.gift ? 1.5 : 0.6 }, { from: 'a', to: 'd', flow: 0.6 }]
  if (s.spy) links.push({ from: 'spy', to: 'w', tone: 'bad', arrow: true })
  const deny = three(c) && c.wall
  if (copying(s, c)) links.push({ from: 'w', to: 'd', bend: bent, tone: 'bad', flow: 2, label: '1,000 records/s' })
  else if (deny) links.push({ from: 'w', to: 'd', bend: bent, cut: true, label: c.direct ? 'account pages blocked' : 'no way through' })
  else if (three(c) && c.direct) links.push({ from: 'w', to: 'd', bend: bent, flow: 0.6, label: 'account pages ask' })
  else if (three(c)) links.push({ from: 'w', to: 'd', bend: bent, dash: true, tone: s.spy ? 'warn' : undefined, label: s.spy ? 'guessing passwords' : 'open, but unused' })
  const where = c.tiers === '1' ? 'The data itself is on the machine that faces the internet.' : exposed(c) ? 'The page machines hold the database password.' : 'Only the rules machines hold the database password.'
  return {
    zones, nodes, links,
    grids: c.tiers === '1' ? [row('gw', 170, 1, w)] : c.tiers === '2' ? [row('gw', 170, c.web, w), row('gd', 562, 1, d)] : [row('gw', 170, c.web, w), row('ga', 358, c.app, a), row('gd', 562, 1, d)],
    texts: [{ id: 'key', x: 360, y: 426, align: 'middle', t: where, tone: exposed(c) ? 'warn' : 'ok', size: 'md' }, ...(s.spy ? [{ id: 'rows', x: 360, y: 448, align: 'middle' as const, t: s.rows ? `${num(s.rows)} of ${num(CUSTOMERS)} customer records copied` : !reach(c) ? 'The intruder can ask the rules machines what any page can ask, and no more.' : `${num(GUESS - s.guess, 1)} seconds until the password is guessed`, tone: (s.rows ? 'bad' : 'dim') as Tone, size: 'md' as const }] : [])],
  }
}
const surge = (c: Partial<C>, seed: number, spy = false) => run(lab, c, 220, [[10, 'gift'], ...(spy ? [[20, 'break'] as [number, string]] : [])], seed)
const lab: Lab<S, C> = {
  dt: 0.1, ms: 100,
  cfg: { rate: 1500, tiers: '2', web: 2, app: 1, direct: false, wall: false },
  controls: [
    { id: 'tiers', label: 'Split the work across', kind: 'choice', options: [{ value: '1', label: '1 tier' }, { value: '2', label: '2 tiers' }, { value: '3', label: '3 tiers' }] },
    { id: 'web', label: 'Page machines', kind: 'number', min: 1, max: 6, note: '£40 a month, or £130 if they apply the rules too', when: c => c.tiers !== '1' },
    { id: 'app', label: 'Rules machines', kind: 'number', min: 1, max: 6, note: '£120 a month. They need a lot of memory', when: three },
    { id: 'direct', label: 'Account pages ask the database themselves', kind: 'toggle', note: 'Skips the rules tier', when: three },
    { id: 'wall', label: 'Only rules machines may reach the database', kind: 'toggle', note: 'Enforced by the network', when: three },
    { id: 'rate', label: 'Visits to ordinary pages', kind: 'number', min: 200, max: 3000, step: 100, unit: '/s' },
  ],
  init: () => ({ q: [], debt: [0, 0, 0], gift: false, spy: false, guess: 0, rows: 0, hist: [] }),
  step, view,
  actions: [
    { id: 'gift', label: 'Open the gift finder', when: s => !s.gift, run: s => { s.gift = true } },
    { id: 'shut', label: 'Close the gift finder', when: s => s.gift, run: s => { s.gift = false } },
    { id: 'break', label: 'Break into a page machine', tone: 'bad', when: s => !s.spy, run: s => { s.spy = true; s.guess = 0; s.rows = 0 } },
    { id: 'evict', label: 'Throw the intruder out', tone: 'ok', when: s => s.spy, run: s => { s.spy = false; s.guess = 0; s.rows = 0 } },
  ],
  say: (s, c) => copying(s, c) ? `The intruder has the password and is copying customers. ${num(s.rows)} so far.` : s.spy && reach(c) ? 'There is no password on the page machine, but the database answers it. The intruder is guessing.' : s.spy ? 'The intruder has a page machine, and nothing there opens the database.'
    : sum(win(s).map(h => h.refused)) ? 'Account pages are failing. They ask the database directly, and the network refuses.' : share(s, PAGES) > 0.02 ? 'Ordinary pages are failing. They wait in the same queue as the gift searches.' : share(s, REST) > 0.02 ? 'Orders and searches are failing at the rules tier. Ordinary pages don’t need it, so they’re fine.' : busy(s, c, 1) > 0.97 ? 'The rules have run out of processor time, and work is piling up.' : s.gift ? 'The gift finder is open and everything is keeping up.' : 'Quiet. Each request is drawn, checked and answered within a few milliseconds.',
  readouts: (s, c) => [{ name: 'Ordinary pages lost', value: pc(share(s, PAGES)), tone: share(s, PAGES) > 0.01 ? 'bad' : 'ok' }, { name: 'Orders and searches lost', value: pc(share(s, REST)), tone: share(s, REST) > 0.01 ? 'bad' : 'ok' }, { name: 'One order, no queue', value: `${sum(COST) + (c.tiers === '1' ? 0 : c.tiers === '2' ? 2 : 4)} ms` }, { name: 'Machines', value: `£${num(cost(c))} a month` }, { name: 'Records copied', value: num(s.rows), tone: s.rows ? 'bad' : 'plain' }],
  charts: [
    { title: 'Processors busy', unit: '%', floor: 100, series: [{ name: 'Pages', get: (s, c) => Math.round(busy(s, c, 0) * 100) }, { name: 'Rules', get: (s, c) => Math.round(busy(s, c, 1) * 100) }] },
    { title: 'Requests waiting', floor: 200, series: [{ name: 'Waiting', get: s => waiting(s) }] },
  ],
  missions: {
    explore: {
      title: 'Redraw the lines between the machines', say: 'Every page needs up to three jobs: **draw it, apply the rules, keep the data**. The jobs never change here. What changes is which of them share a machine. Start with one machine and split it.',
      setup: { cfg: { tiers: '1', rate: 1000 }, script: [['wait', 15]] },
      tasks: [{ text: 'Open the gift finder and fill the one machine', done: h => h.c.tiers === '1' && h.s.gift && h.ever(s => s.hist.at(-1)!.used[0] >= 0.99 && s.gift) }, { text: 'Give the database a machine of its own', done: h => h.used('tiers') > 0 && h.frames.some(f => f.c.tiers !== '1') }, { text: 'Split into 3 tiers so that the rules are full while the pages stay under 60% busy', done: h => three(h.c) && h.held(10, (s, c) => three(c) && busy(s, c, 1) > 0.95 && busy(s, c, 0) < 0.6) }],
      hints: ['Press Open the gift finder, then play.', 'The first control chooses how many tiers there are.', 'With 3 tiers, keep one rules machine and leave the gift finder open.'],
      learned: 'The jobs are **layers**: a way to organise code. The machines are **tiers**: a way to run it. Once a job has its own machines, it can only exhaust its own machines.',
      solve: [['do', 'gift'], ['wait', 25], ['set', { tiers: '2' }], ['wait', 20], ['set', { tiers: '3' }], ['wait', 30]],
    },
    simulate: {
      title: 'Buy the right machine', say: 'December: 1,500 visits a second and the gift finder is open. There are three tiers, one machine in each, and it isn’t enough. **Add machines where the work is**, and spend £800 a month at most.',
      setup: { cfg: { tiers: '3', web: 1, app: 1, rate: 1500 }, script: [['do', 'gift']] },
      tasks: [{ text: 'See a tier run out of processors', done: h => h.ever((s, c) => s.hist.length > 5 && Math.max(busy(s, c, 0), busy(s, c, 1)) > 0.95) }, { text: 'Lose nobody for 5 seconds', done: h => h.held(50, calm) }, { text: 'Do that for £800 or less', done: h => h.held(50, (s, c) => calm(s) && cost(c) <= 800) }],
      hints: ['Watch the two lines in the first chart.', 'Page machines are cheap and nearly enough. Rules machines are where the gift searches go.', 'Work out the rules: 120 searches a second at 100 ms each is 12 processors, and a machine has 4. Orders come on top.'],
      learned: 'Splitting into tiers didn’t create any speed. The same work needs the same processors. It let you **buy only the kind you were short of**, and size each machine for its job.',
      solve: [['wait', 20], ['set', { web: 2 }], ['wait', 20], ['set', { app: 4 }], ['wait', 130]],
    },
    break: {
      title: 'Let one job sink the others, and one hole reach the data', say: 'Two tiers: the page machines also apply the rules, so their templates hold the **database password**. Open the gift finder, which most readers will never use. Then break into a page machine.',
      setup: { cfg: { tiers: '2', web: 2, rate: 1500 }, script: [['wait', 15]] },
      tasks: [{ text: 'Lose 1 in 4 visits to ordinary pages', done: h => h.ever(s => share(s, PAGES) > 0.25) }, { text: 'Let an intruder copy 5,000 customer records', done: h => h.s.rows >= 5000 }],
      hints: ['Ordinary pages need 3 ms. See what happens when they queue behind work that needs 100.', 'Readers wait 3 seconds before they leave, so give it a little time.', 'Open the gift finder, play for 5 seconds, then break in and play for 6 more.'],
      learned: 'Whatever shares a machine shares its fate. A slow search took the home page with it, and a hole in the least trusted code opened the most precious data.',
      solve: [['do', 'gift'], ['wait', 60], ['do', 'break'], ['wait', 60]],
    },
    fix: {
      title: 'Put the rules between the pages and the data', say: 'Same shop, same rush. Rearrange it so the gift finder can’t take the ordinary pages down, then let the intruder back in. **Watch what three tiers alone don’t stop.**',
      setup: { cfg: { tiers: '2', web: 2, app: 2, rate: 1500, direct: true }, script: [['do', 'gift'], ['wait', 20]] },
      tasks: [{ text: 'Lose no ordinary pages for 5 seconds with the gift finder open', done: h => h.held(50, (s, c) => s.gift && !win(s).some(x => x.lost[0]) && busy(s, c, 0) < 0.9) }, { text: 'Lose nobody at all for 3 seconds', done: h => h.held(30, s => s.gift && calm(s)) }, { text: 'Keep every record safe for 10 seconds with an intruder on a page machine', done: h => h.held(100, s => s.spy && s.rows === 0) }],
      hints: ['Three tiers first. Then see which one is short of machines.', 'If records are still leaking, ask which machine holds the password.', 'Turn off the shortcut for account pages, have the network refuse page machines, use 4 rules machines, then break in.'],
      learned: 'A tier protects data only if it’s the **one way in**. That takes two things: no password on the page machines, and a network that refuses them anyway.',
      solve: [['set', { tiers: '3' }], ['set', { app: 4 }], ['wait', 60], ['set', { direct: false }], ['set', { wall: true }], ['wait', 40], ['do', 'break'], ['wait', 105]],
    },
  },
  prove: {
    title: 'Lay out Inkwell for the Christmas rush', say: 'Choose the tiers and the machines. The tests run 1,500 visits a second, open the gift finder, and put an intruder on a page machine. Budget: **£800 a month**.',
    start: { tiers: '2', web: 2, app: 1, rate: 1500 }, hints: ['Settle the layout before you count machines.', 'Ordinary pages need about 5 processors in total. The rules need about 14.', 'If account pages fail, something is asking the database that isn’t allowed to.'],
    checks: c0 => {
      const c = { ...c0, rate: 1500 }, runs = [1, 2, 3].map(k => surge(c, k)), at = (a: number[]) => Math.max(...runs.map(f => { const h = f.slice(60).map(x => x.s.hist.at(-1)!); return sum(h.flatMap(x => a.map(k => x.lost[k]))) / sum(h.flatMap(x => a.map(k => x.in[k]))) }))
      const p = at(PAGES), o = at([1, 3]), acc = at([2]), rows = surge(c, 4, true).at(-1)!.s.rows
      return [
        { name: 'Ordinary pages', pass: p < 0.01, got: `${num(p * 100, 1)}% gave up while the gift finder was open`, want: 'under 1%' },
        { name: 'Orders and gift searches', pass: o < 0.01, got: `${num(o * 100, 1)}% gave up`, want: 'under 1%' },
        { name: 'Account pages', pass: acc < 0.01, got: `${num(acc * 100, 1)}% failed`, want: 'under 1%' },
        { name: 'The intruder', pass: rows === 0, got: rows ? `${num(rows)} customer records copied in 20 seconds` : 'No records copied in 20 seconds', want: 'none' },
        { name: 'Budget', pass: cost(c) <= 800, got: `£${num(cost(c))} a month`, want: '£800 at most' },
      ]
    },
    answer: { tiers: '3', web: 2, app: 4, direct: false, wall: true }, wrong: [{ tiers: '2', web: 6 }, { tiers: '3', web: 2, app: 4, direct: true }, { tiers: '3', web: 2, app: 4, direct: false, wall: false }, { tiers: '3', web: 2, app: 4, direct: true, wall: true }, { tiers: '3', web: 2, app: 2, wall: true }, { tiers: '3', web: 6, app: 6, wall: true }],
    questions: [
      { kind: 'choice', ask: 'A three-tier shop has its page code, rules and database on three machines. Every rules function only passes the call along to the database. What has the middle tier bought?', options: [{ text: 'Faster pages, because the work is spread out', why: 'It adds a trip. The work of passing a call along is extra, not shared.' }, { text: 'One place to guard the data, at the price of an extra trip', right: true, why: 'Yes. That may be worth it. If nobody needs the guard, two tiers would be quicker and cheaper.' }, { text: 'Nothing can go down any more', why: 'There are now three things in a row that must all be up.' }] },
      { kind: 'number', ask: 'Search needs 50 ms of processor time and arrives 200 times a second. How many 4-processor machines does it need at the very least?', unit: 'machines', answer: 3, within: 0, right: 'Right. 200 × 0.05 s is 10 processors of work a second. Two machines have 8, so it takes 3.', wrong: '200 × 0.05 seconds is the processor time used each second. Divide by 4 and round up.' },
      { kind: 'choice', ask: 'The page tier is at 30% and the rules tier at 98%. Pages that need the rules are slow. What do you do?', options: [{ text: 'Add page machines', why: 'They’d send the same work to the same full tier.' }, { text: 'Merge the tiers so the idle processors help', why: 'They would, for a while. Then the next slow job takes the ordinary pages down too.' }, { text: 'Add rules machines', right: true, why: 'Yes. They hold no data of their own, so adding one is quick.' }] },
      { kind: 'choice', ask: 'Two people run a small internal tool for thirty colleagues. Which layout first?', options: [{ text: 'One machine, with the code in clear layers', right: true, why: 'Yes. Layers cost nothing to run, and they make a later split possible.' }, { text: 'Three tiers, to be ready', why: 'They’d look after three machines and a network for thirty users.' }, { text: 'One machine, with queries wherever they’re needed', why: 'It works today. Splitting it later means finding every query.' }] },
    ],
    model: 'We run three tiers: two page machines, four rules machines and one database. Only the rules machines hold the password, and the network refuses anyone else.\n\nThe gift finder can fill the rules tier. When it does, orders suffer but ordinary pages don’t. **We scale the rules tier first**, because it’s where the processor time goes.\n\nWe turned down two tiers with bigger machines. It costs more here, and a hole in a page template would open every customer record. What we pay is two more trips per order, about 2 ms, and one more tier to deploy and watch.',
    checklist: ['Says which tier is scaled, and why that one', 'Says what an intruder on a page machine can reach', 'Says who may talk to the database, and what enforces it', 'Admits what the extra tier costs'],
    compare: { head: ['Layout', 'Good for', 'Watch out for'], rows: [['One tier', 'Small tools and first versions', 'Everything competes, and nothing can be scaled alone'], ['Two tiers', 'A modest site, or desktop apps on a shared database', 'Rules and the password live with the pages'], ['Three tiers', 'Public sites with private data', 'More trips, more machines, and a middle that may only pass calls along'], ['More than three', 'A job with very different needs, such as search', 'Each extra stop is another thing that must be up']] },
  },
}
export default lab
