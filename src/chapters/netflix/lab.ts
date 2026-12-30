import { clamp, num, run, sum, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// Release night for 8 author films of 90 minutes. The clock starts 18 hours before. Each tick is a quarter of an hour.
// Encoding: one minute of film at quality q takes 0.5 + q machine-minutes, 3 times that for the careful encoder, which needs 30%
// fewer bits for the same picture. Every piece costs 2 more minutes to fetch and join. A machine costs £1 an hour until the work is done.
// Watching: 45,000 homes and 15,000 train passengers in Britain, 15,000 homes in Singapore. A player takes the best version that
// fits in 80% of its line. The Leeds store can send 40 Gbit/s, the sea cable 8, a Leeds edge 250 and a Singapore edge 80.
// An edge has 97 of 100 requests on its own disks. Sending costs £0.05 a GB from the store, £0.01 from an edge, and £150 a night per edge.
const FILMS = 8, LONG = 90, ALL = FILMS * LONG, DT = 0.25, START = -18, FLOOR = 0.4, STORE = 40, SEA = 8, EDGE = [250, 80], HELD = 0.97
const GROUPS = [{ n: 45e3, mid: 15, spread: 0.6 }, { n: 15e3, mid: 1.2, spread: 0.7 }, { n: 15e3, mid: 18, spread: 0.6 }]
const Z = [-1.645, -1.036, -0.674, -0.385, -0.126, 0.126, 0.385, 0.674, 1.036, 1.645]
const LINES = GROUPS.map(g => Z.map(z => g.mid * Math.exp(g.spread * z) * 0.8))
type C = { rungs: number; top: number; careful: boolean; machines: number; piece: number; edges: string }
interface S { t: number; from: number; max: number; begun: Record<string, number>; done: Record<string, number>; jobs: { v: string; m: number; left: number }[]; off: number; back: number; broken: boolean; wasted: number; stall: number[]; pic: number[]; watch: number; store: number; edge: number; night: number; sent: number; hours: number; missed: number; low: number[]; seen: number[]; worst: number }
/** The versions on offer, by quality: evenly spaced steps from the top one down to 0.4. */
const ladder = (c: C) => Array.from({ length: c.rungs }, (_, i) => +(c.rungs === 1 ? c.top : c.top * (FLOOR / c.top) ** (i / (c.rungs - 1))).toFixed(2))
const key = (q: number, c: C) => q + (c.careful ? 'c' : '')
const bits = (v: string) => parseFloat(v) * (v.endsWith('c') ? 0.7 : 1)
const work = (v: string) => (0.5 + parseFloat(v)) * (v.endsWith('c') ? 3 : 1)
const score = (q: number) => (q ? clamp((Math.log(q / 0.25) / Math.log(6 / 0.25)) * 100, 5, 100) : 0)
const crowd = (t: number) => (t < 0 ? 0 : t < 1.5 ? t / 1.5 : t < 3 ? 1 : Math.max(0, 1 - (t - 3) / 3))
const left = (s: S, c: C) => sum(ladder(c).map(q => (ALL - (s.done[key(q, c)] ?? 0)) * work(key(q, c)))) / 60
const ready = (s: S, c: C) => ladder(c).filter(q => (s.done[key(q, c)] ?? 0) >= ALL - 0.01).length
const on = (s: S) => clamp(Math.round(s.back > s.t ? s.off : 0), 0, 60)

type Ask = { g: number; n: number; line: number; have: number[][] }
/** Everyone behind one link shares it. If it's too small, players step down together; if the lowest version doesn't fit, some stop. */
function share(asks: Ask[], cap: number, limit: number[]) {
  const pick = (a: Ask, l: number) => a.have.map(h => { let best = -1; for (let i = 0; i < h.length; i++) if (h[i] <= a.line && h[i] <= l && (best < 0 || h[i] > h[best])) best = i; if (best < 0) for (let i = 0; i < h.length; i++) if (h[i] <= a.line && (best < 0 || h[i] < h[best])) best = i; return best })
  const all = [...new Set(asks.flatMap(a => a.have.flat()))].sort((x, y) => y - x), total = (l: number) => sum(asks.map(a => { const p = pick(a, Math.min(l, limit[a.g])); return sum(p.map((i, f) => (i < 0 ? 0 : a.have[f][i]))) * a.n })) / FILMS / 1000
  let l = Infinity, sum0 = total(l)
  for (const x of all) { if (sum0 <= cap) break; l = x; sum0 = total(l) }
  return { l, play: sum0 > cap ? cap / sum0 : 1, used: Math.min(cap, sum0), pick }
}
function step(s: S, c: C, _r: () => number, now: number) {
  const t = s.t = START + now - s.from
  s.max = Math.max(s.max, c.machines)
  const want = ladder(c).map(q => key(q, c)).reverse() // smallest first, so every film can be shown early
  for (const v of want) { s.begun[v] ??= 0; s.done[v] ??= 0 }
  s.jobs = s.jobs.filter(j => want.includes(j.v) || ((s.begun[j.v] -= j.m), false))
  const free = c.machines - on(s)
  while (s.jobs.length > free) { const j = s.jobs.pop()!; s.begun[j.v] -= j.m }
  if (want.some(v => s.done[v] < ALL - 0.01)) s.hours += free * DT
  for (let i = 0; i < free; i++) {
    let time = DT * 60
    while (time > 0) {
      let j = s.jobs[i]
      if (!j) { const v = want.find(v => s.begun[v] < ALL - 0.01); if (!v) break; const m = Math.min(c.piece, ALL - s.begun[v]); s.begun[v] += m; j = s.jobs[i] = { v, m, left: m * work(v) + 2 } }
      const d = Math.min(time, j.left); j.left -= d; time -= d
      if (j.left < 1e-6) { s.done[j.v] += j.m; s.jobs.splice(i, 1); const v = want.find(v => s.begun[v] < ALL - 0.01); if (v) { const m = Math.min(c.piece, ALL - s.begun[v]); s.begun[v] += m; s.jobs.splice(i, 0, { v, m, left: m * work(v) + 2 }) } else { i--; break } }
    }
    if (s.jobs.length <= i && !want.some(v => s.begun[v] < ALL - 0.01)) break
  }
  if (t >= 0 && s.missed < 0) s.missed = want.length - ready(s, c)
  s.watch = crowd(t); s.stall = [0, 0, 0]; s.pic = [0, 0, 0]; s.store = 0; s.edge = 0
  if (!s.watch) return
  const vs = Object.keys(s.done), have = Array.from({ length: FILMS }, (_, f) => vs.filter(v => s.done[v] >= (f + 1) * LONG - 0.01)), hb = have.map(h => h.map(bits))
  const asks: Ask[] = GROUPS.flatMap((g, i) => LINES[i].map(line => ({ g: i, n: (g.n / 10) * s.watch, line, have: hb })))
  const near = [c.edges !== 'none' && !s.broken, c.edges !== 'none' && !s.broken, c.edges === 'both'], lim = [Infinity, Infinity, Infinity], play = [1, 1, 1], use = (gs: number[], cap: number) => { const p = asks.filter(a => gs.includes(a.g)), r = share(p, cap, lim); for (const g of gs) { lim[g] = Math.min(lim[g], r.l); play[g] *= r.play } return r.used }
  const far = [0, 1, 2].filter(g => !near[g])
  if (near[0]) s.edge += use([0, 1], EDGE[0])
  if (near[2]) s.edge += use([2], EDGE[1])
  s.store = s.edge * (1 - HELD); s.edge *= HELD
  if (far.includes(2)) use([2], SEA)
  if (far.length) s.store += use(far, STORE - s.store)
  const { pick } = share([], 1, lim)
  for (const a of asks) { const p = pick(a, lim[a.g]); for (let f = 0; f < FILMS; f++) { const w = 1 / 10 / FILMS; if (p[f] < 0) s.stall[a.g] += w; else { s.stall[a.g] += w * (1 - play[a.g]); s.pic[a.g] += w * play[a.g] * score(parseFloat(have[f][p[f]])) } } }
  s.night += s.watch * DT; s.sent += ((s.store * 0.05 + s.edge * 0.01) * DT * 3600) / 8
  s.low = s.low.map((x, i) => x + s.watch * DT * s.stall[i]); s.seen = s.seen.map((x, i) => x + s.watch * DT * s.pic[i])
  s.worst = Math.max(s.worst, all(s))
}
const PEOPLE = sum(GROUPS.map(g => g.n)), all = (s: S) => sum(s.stall.map((x, i) => x * GROUPS[i].n)) / PEOPLE
const sites = (c: C) => ({ none: 0, leeds: 1, both: 2 })[c.edges] ?? 0
const bill = (s: S, c: C) => s.hours + s.sent + sites(c) * 150
const clock = (t: number) => { const h = Math.floor(Math.abs(t)), m = Math.round((Math.abs(t) - h) * 60), x = `${h ? h + ' h ' : ''}${m || !h ? m + ' min' : ''}`.trim(); return t < 0 ? `${x} to go` : `${x} in` }

function view(s: S, c: C): Scene {
  const L = ladder(c), live = s.watch > 0, br = c.edges !== 'none' && s.broken, off = on(s), tone = (x: number): Tone => (!live ? 'plain' : x > 0.2 ? 'bad' : x > 0.05 ? 'warn' : 'ok'), people = (i: number) => (live ? (s.stall[i] > 0.005 ? `${Math.round(s.stall[i] * 100)}% can’t play` : 'playing') : 'waiting')
  const cells: SCell[] = L.flatMap(q => Array.from({ length: FILMS }, (_, f) => { const d = clamp(((s.done[key(q, c)] ?? 0) - f * LONG) / LONG, 0, 1); return { t: d > 0 && d < 1 ? `${Math.floor(d * 100)}%` : '', tone: d >= 0.999 ? 'ok' : d > 0 ? 'info' : 'dim', solid: d >= 0.999 } as SCell }))
  const uk = c.edges === 'none' || br ? 'o' : 'e1', sg = c.edges === 'both' ? 'e2' : 'o', full = s.store / STORE
  return {
    h: 510,
    grids: [{ id: 'g', x: 92, y: 52, cols: FILMS, wide: 36, size: 26, title: 'Versions made, for each of the 8 films', cells }],
    texts: [...L.map((q, i) => ({ id: 'q' + i, x: 84, y: 69 + i * 26, t: `${bits(key(q, c)).toFixed(1)} Mbit/s`, align: 'end' as const })), { id: 'clock', x: 20, y: 240, t: clock(s.t), size: 'lg' as const }],
    bars: [{ id: 'p', x: 420, y: 52, w: 280, title: 'Picture, out of 100', max: 100, items: ['Homes, Britain', 'On trains', 'Homes, Singapore'].map((name, i) => ({ name, v: s.pic[i], text: live ? num(s.pic[i]) : '-', tone: (!live ? 'info' : s.pic[i] < 40 ? 'bad' : s.pic[i] < 70 ? 'warn' : 'ok') as Tone })) }],
    nodes: [
      { id: 'm', kind: 'server', x: 70, y: 360, name: `${c.machines - off} encoders`, sub: left(s, c) > 0.1 ? `${num(left(s, c))} machine-hours left` : 'nothing to do', fill: s.jobs.length / Math.max(1, c.machines), tone: off ? 'bad' : 'plain' },
      { id: 'o', kind: 'disk', x: 235, y: 360, name: 'Leeds store', sub: `${num(s.store)} of ${STORE} Gbit/s`, fill: clamp(full, 0, 1), tone: full > 0.95 ? 'bad' : full > 0.7 ? 'warn' : 'plain' },
      { id: 'e1', kind: 'cache', x: 430, y: 270, name: 'Leeds edge', sub: c.edges === 'none' ? 'not built' : br ? 'broken' : 'up to 250 Gbit/s', off: br, tone: c.edges === 'none' ? 'dim' : 'info' }, { id: 'e2', kind: 'cache', x: 430, y: 430, name: 'Singapore edge', sub: c.edges === 'both' ? 'up to 80 Gbit/s' : 'not built', tone: c.edges === 'both' ? 'info' : 'dim' },
      { id: 'h', kind: 'users', x: 645, y: 215, name: 'Homes, Britain', sub: people(0), tone: tone(s.stall[0]) }, { id: 'r', kind: 'phone', x: 645, y: 325, name: 'On trains', sub: people(1), tone: tone(s.stall[1]) }, { id: 's', kind: 'users', x: 645, y: 440, name: 'Homes, Singapore', sub: people(2), tone: tone(s.stall[2]) },
    ],
    links: [{ from: 'm', to: 'o', flow: s.jobs.length ? 1 : 0 }, ...(c.edges !== 'none' ? [{ from: 'o', to: 'e1', cut: br, flow: live ? 0.3 : 0 }] : []), ...(c.edges === 'both' ? [{ from: 'o', to: 'e2', flow: live ? 0.3 : 0 }] : []), ...[['h', uk], ['r', uk], ['s', sg]].map(([to, from]) => ({ from, to, flow: s.watch * 2, tone: (from === 'o' ? (full > 0.95 ? 'bad' : 'warn') : 'info') as Tone }))],
  }
}
const fresh = (from: number): S => ({ t: START, from, max: 0, begun: {}, done: {}, jobs: [], off: 0, back: -99, broken: false, wasted: 0, stall: [0, 0, 0], pic: [0, 0, 0], watch: 0, store: 0, edge: 0, night: 0, sent: 0, hours: 0, missed: -1, low: [0, 0, 0], seen: [0, 0, 0], worst: 0 })
const base: C = { rungs: 4, top: 6, careful: false, machines: 20, piece: 10, edges: 'both' }
const lab: Lab<S, C> = {
  dt: DT, unit: 'h', ms: 170, cfg: base,
  controls: [
    { id: 'rungs', label: 'Versions of each film', kind: 'number', min: 1, max: 6 },
    { id: 'top', label: 'Best picture', kind: 'number', min: 2, max: 12, unit: 'Mbit/s', note: 'Before any saving from careful encoding' },
    { id: 'careful', label: 'Encode carefully', kind: 'toggle', note: '30% fewer bits, 3 times the machine time' },
    { id: 'piece', label: 'Cut films into pieces of', kind: 'number', min: 1, max: 90, unit: 'min', note: '90 means the whole film is one job' },
    { id: 'machines', label: 'Encoding machines', kind: 'number', min: 2, max: 60 },
    { id: 'edges', label: 'Edge servers', kind: 'choice', options: [{ value: 'none', label: 'None' }, { value: 'leeds', label: 'Leeds' }, { value: 'both', label: 'Leeds and Singapore' }] },
  ],
  init: () => fresh(0),
  step, view,
  actions: [
    { id: 'power', label: 'Cut power to half the encoders', tone: 'bad', when: s => s.back <= s.t, run: (s, c) => { s.off = Math.floor(c.machines / 2); s.back = s.t + 2; const lost = s.jobs.splice(0, Math.min(s.off, s.jobs.length)); for (const j of lost) { s.begun[j.v] -= j.m; s.wasted += Math.max(0, j.m * work(j.v) + 2 - j.left) / 60 } } },
    { id: 'edge', label: 'Break the Leeds edge', tone: 'bad', when: (s, c) => !s.broken && c.edges !== 'none', run: s => { s.broken = true } },
    { id: 'next', label: 'Start the countdown to a new release', run: s => fresh(s.t - START + s.from) },
    { id: 'mend', label: 'Mend the Leeds edge', tone: 'ok', when: s => s.broken, run: s => { s.broken = false } },
  ],
  say: (s, c) => s.watch && all(s) > 0.05 ? (s.broken && c.edges !== 'none' ? `The Leeds edge is gone, so Britain is back on the store’s 40 Gbit/s. ${Math.round(all(s) * 100)} in 100 readers can’t play.` : c.edges === 'none' ? 'Everybody shares the Leeds store’s 40 Gbit/s, and Singapore shares one sea cable.' : 'Readers with slow lines can’t play the smallest version there is.') : s.watch && s.broken && c.edges !== 'none' ? 'The Leeds edge is gone. Players have stepped down to smaller versions, and the films go on.' : s.t >= 0 && ready(s, c) < c.rungs ? `The doors are open and ${c.rungs - ready(s, c)} of the versions aren’t finished.` : on(s) ? `Half the encoders are off. ${num(s.wasted)} machine-hours of work were lost.` : s.jobs.length ? `${num(left(s, c))} machine-hours of encoding to go, on ${s.jobs.length} machines.` : s.t <= START ? 'Nothing is encoded yet. Press play to start the machines.' : s.t < 0 ? 'Every version is ready and waiting.' : s.watch ? 'Each player picks the best version its line can carry.' : 'The evening is over.',
  readouts: (s, c) => [{ name: 'Watching', value: num(s.watch * PEOPLE) }, { name: 'Can’t play', value: `${num(all(s) * 100, 1)}%`, tone: all(s) > 0.05 ? 'bad' : 'plain' }, { name: 'Versions ready', value: `${ready(s, c)} of ${c.rungs}`, tone: s.t >= 0 && ready(s, c) < c.rungs ? 'bad' : 'plain' }, { name: 'Sending', value: `${num(s.store + s.edge)} Gbit/s` }, { name: 'Bill so far', value: `£${num(bill(s, c))}` }],
  charts: [
    { title: 'Sending', unit: 'Gbit/s', floor: 50, series: [{ name: 'Edges', get: s => Math.round(s.edge) }, { name: 'Leeds store', get: s => Math.round(s.store) }] },
    { title: 'Readers who can’t play', unit: '%', floor: 20, series: [{ name: 'Can’t play', get: s => +(all(s) * 100).toFixed(1) }] },
  ],
  missions: {
    explore: {
      title: 'Rescue the premiere', say: 'Eight author films have been out for a quarter of an hour. There’s **one version of each**, and one store in Leeds sends it to everybody. Bring the films closer to the readers, then give slow lines something they can play.',
      setup: { cfg: { rungs: 1, edges: 'none', machines: 40 }, script: [['wait', 73]] },
      tasks: [{ text: 'Put edge servers in Leeds and Singapore', done: h => h.c.edges === 'both' }, { text: 'Finish at least 3 versions of every film', done: h => h.c.rungs >= 3 && ready(h.s, h.c) === h.c.rungs }, { text: 'Get below 3 in 100 who can’t play, with 30,000 watching', done: h => h.held(2, s => s.watch * PEOPLE > 30000 && all(s) < 0.03) }],
      hints: ['Watch the picture first: which groups can’t play, and what are they waiting for?', 'Edges fix the shortage of bandwidth. They don’t make a train’s signal any better.', 'Choose both edges, then make 4 versions. The smallest is encoded first and takes about twenty minutes.'],
      learned: 'Two shortages looked the same on screen. **Edge servers** fix a crowded path from the store. **Several versions** fix a slow line at the reader’s end, because the player can pick one that fits.',
      solve: [['wait', 1], ['set', { edges: 'both' }], ['wait', 2], ['set', { rungs: 4 }], ['wait', 12]],
    },
    simulate: {
      title: 'Finish encoding before the doors open', say: 'Careful encoding saves 30% of every bit you’ll send, and takes three times as long. You have **18 hours**. This plan won’t make it. Watch it fail, then start the countdown again with a better one.',
      setup: { cfg: { careful: true, rungs: 5, piece: 90, machines: 34 } },
      tasks: [{ text: 'Open the doors with a version missing', done: h => h.ever(s => s.missed > 0) }, { text: 'Open with every version of every film ready', done: h => h.ever((s, c) => s.missed === 0 && c.careful && c.rungs >= 5 && c.top >= 6) }, { text: 'Do that with 34 machines or fewer', done: h => h.ever((s, c) => s.missed === 0 && s.max <= 34 && c.careful && c.rungs >= 5 && c.top >= 6) }],
      hints: ['Near the end, count the machines with something to do. Most stand idle while a few finish the largest version.', 'One whole film at the best quality is a 29-hour job. Another machine can’t help with it unless you cut it up.', 'Cut the films into 5-minute pieces. Press “Start the countdown to a new release” and try 34 machines.'],
      learned: 'More machines only help if there’s a piece of work for each. Cutting the film up does that. Cut it too fine and the machines spend their time fetching and joining.',
      solve: [['wait', 76], ['set', { piece: 5 }], ['do', 'next'], ['wait', 74]],
    },
    break: {
      title: 'Lose the Leeds edge at the busiest hour', say: 'Release night, and everybody’s watching. Britain is served by the Leeds edge, and there’s only **one version** of each film. Take the edge away. Then try to help by making that one version smaller.',
      setup: { cfg: { rungs: 1 }, script: [['wait', 77]] },
      tasks: [{ text: 'Break the Leeds edge with 50,000 people watching', done: h => h.used('edge') > 0 && h.ever(s => s.broken && s.watch * PEOPLE > 5e4) }, { text: 'Leave over half of all readers unable to play', done: h => h.ever(s => s.broken && all(s) > 0.5) }, { text: 'Make one version at 2 Mbit/s, and still leave a third unable to play', done: h => h.ever((s, c) => s.broken && c.rungs === 1 && c.top === 2 && ready(s, c) === 1 && all(s) > 1 / 3) }],
      hints: ['The busiest time is from an hour and a half to three hours after the doors open.', 'The Leeds store can send 40 Gbit/s. One 6 Mbit/s film fills that with about 6,700 readers.', 'Set Best picture to 2 with one version and let the machines finish it. That takes under two hours.'],
      learned: 'The edge carried eight times what the store can. When it went, the load had nowhere to go. A smaller film helps, but one size can’t suit both a normal night and a bad one.',
      solve: [['wait', 1], ['do', 'edge'], ['wait', 2], ['set', { top: 2 }], ['wait', 9]],
    },
    fix: {
      title: 'Bend instead of breaking', say: 'Plan the night again from the start. You need enough versions to step down through, all of them finished on time **even if the power fails**, and a picture worth paying for while everything works.',
      setup: { cfg: { rungs: 1, piece: 90, machines: 40 }, script: [['wait', 1]] },
      tasks: [{ text: 'Cut the encoders’ power before the release, and still open with 4 or more versions ready', done: h => h.used('power') > 0 && h.ever((s, c) => s.wasted > 0 && s.missed === 0 && c.rungs >= 4) }, { text: 'Give homes in Britain a picture of 85 or more at the busiest hour', done: h => h.ever(s => !s.broken && s.watch > 0.9 && s.pic[0] >= 85) }, { text: 'Break the Leeds edge at the busiest hour, with under 1 in 100 unable to play', done: h => h.held(3, s => s.broken && s.watch > 0.8 && all(s) < 0.01) }],
      hints: ['Set up all the encoding at the start: how many versions, how careful, in what pieces.', 'A train at the edge of a signal gets about 0.3 Mbit/s. Only the careful encoder makes something that small.', 'Try 5 versions, careful, 10-minute pieces and 44 machines. Break the edge about two hours after the doors open.'],
      learned: 'With several versions, less bandwidth means a softer picture for everybody, not a stopped film for most. Small pieces make lost work cheap in the same way.',
      solve: [['set', { rungs: 5 }], ['set', { careful: true }], ['set', { piece: 10 }], ['set', { machines: 44 }], ['wait', 25], ['do', 'power'], ['wait', 54], ['do', 'edge'], ['wait', 5]],
    },
  },
  prove: {
    title: 'Plan the autumn premiere', say: 'The tests run two nights. The first is calm. On the second, half the encoders lose power 13 hours before the doors open, and the Leeds edge dies at the busiest hour. The calm night may cost **£5,300** in all.',
    start: { rungs: 3, piece: 45, machines: 24 }, hints: ['Begin with the train passengers: which setting makes a version small enough for them?', 'Then make sure the encoding is done on time, with room for a power cut.', 'If the bill is too high, look at what’s sent, since that’s nine tenths of it. Is the best picture better than anyone can see?'],
    checks: c => {
      const calm = run(lab, c, 98).at(-1)!, bad = run(lab, c, 98, [[20, 'power'], [80, 'edge']]).at(-1)!.s, s = calm.s, cost = bill(s, c), pic = Math.min(s.seen[0], s.seen[2]) / s.night, train = s.low[1] / s.night, soft = s.seen[1] / s.night
      return [
        { name: 'Ready in time', pass: !bad.missed, got: bad.missed ? `${bad.missed} of ${c.rungs} versions weren’t finished after the power cut` : 'Everything was ready, even after the power cut', want: 'all versions at opening time' },
        { name: 'Homes', pass: pic >= 85, got: `The picture averaged ${num(pic)} in the worse of the two countries`, want: '85 or more' },
        { name: 'Trains', pass: train <= 0.05 && soft >= 38, got: `${num(train * 100)} in 100 passengers couldn’t play, and the picture averaged ${num(soft)}`, want: '5 in 100 at most, and 38 or more' },
        { name: 'The Leeds edge dies', pass: bad.worst <= 0.01, got: `At worst ${num(bad.worst * 100, 1)}% of readers couldn’t play`, want: '1% at most' },
        { name: 'The bill', pass: cost <= 5300, got: `£${num(cost)} for the calm night`, want: '£5,300 at most' },
      ]
    },
    answer: { rungs: 5, top: 5, careful: true, piece: 10, machines: 40, edges: 'both' },
    wrong: [{ rungs: 6, top: 5, careful: false, piece: 10, machines: 40 }, { rungs: 5, top: 5, careful: true, piece: 90, machines: 60 }, { rungs: 5, top: 5, careful: true, piece: 10, machines: 40, edges: 'leeds' }, { rungs: 5, top: 9, careful: true, piece: 10, machines: 60 }, { rungs: 2, top: 5, careful: true, piece: 10, machines: 40 }],
    questions: [
      { kind: 'number', ask: 'A film plays at 4 Mbit/s on average and 25,000 people watch at the same moment. How much must your servers send, in Gbit/s?', unit: 'Gbit/s', answer: 100, within: 0, right: 'Right. 25,000 × 4 Mbit/s = 100,000 Mbit/s, or 100 Gbit/s.', wrong: 'Multiply the viewers by the bits each one takes a second, then divide by 1,000 to get from Mbit to Gbit.' },
      { kind: 'choice', ask: 'Films stop every few minutes for readers in Singapore, at any time of day. Readers in Leeds with the same kind of line are fine. What do you look at first?', options: [{ text: 'Whether there are enough versions', why: 'Leeds plays the same versions on the same kind of line without trouble.' }, { text: 'Where the pieces are served from', right: true, why: 'Yes. Same films, same lines, different place. The path between them is what differs.' }, { text: 'Whether encoding finished', why: 'A missing version would be missing in Leeds as well.' }] },
      { kind: 'choice', ask: 'An encoder that takes three times as long saves 30% of the bits. For which title is it the worst choice?', options: [{ text: 'An audiobook heard once, by four people', right: true, why: 'Yes. The encoding cost is paid once and the saving comes with each play. Four plays never pay it back.' }, { text: 'The film everybody will watch this weekend', why: 'Each play saves a little, and there are tens of thousands of plays.' }, { text: 'A back-catalogue film with a few hundred plays a week', why: 'It’s less urgent, but the plays add up over the years.' }] },
      { kind: 'order', ask: 'A reader presses play. Put the steps in order.', items: ['The shop checks that the reader may watch it in this country', 'The shop answers with the address of the nearest edge', 'The player reads the list of versions', 'The player fetches the first pieces of a small version', 'The player moves up as the line proves fast enough'], right: 'Right. Permission and address come from the shop. Everything after that is between the player and the edge.', wrong: 'The shop decides who and where. The player decides which version, and starts small.' },
    ],
    model: 'Each film is cut into 10-minute pieces and encoded carefully in five versions, from 0.3 to 3.5 Mbit/s. Forty machines finish five hours before the doors open, which leaves room for a power cut.\n\nReaders are served from edges in Leeds and Singapore. The player picks a version for its line and **steps down** when the line gets worse or an edge is lost.\n\n**What it costs:** three times the machine-hours, two edges to look after, and a soft picture for Britain on a night when the Leeds edge fails. We watch the share of readers whose film has stopped, by country and by kind of line.',
    checklist: ['Says what the slowest reader gets', 'Says when encoding must be done, and what happens if it isn’t', 'Says what readers see when an edge fails', 'Gives the bandwidth sum'],
    compare: { head: ['Choice', 'Good for', 'Watch out for'], rows: [['More versions', 'Many kinds of line and screen', 'More to encode and store'], ['Careful encoding', 'Titles played many times', 'Slow; wasted on rare titles'], ['Edge servers', 'Crowds, and readers far away', 'The day one fails, the store is too small'], ['A better top version', 'Large screens on fast lines', 'Bits nobody can see, and a fuller edge']] },
  },
}
export default lab
