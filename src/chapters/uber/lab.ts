import { clamp, num, poisson, run, sum, type History, type Lab, type Rnd } from '../../lab/kit.ts'
import type { SPlot, Scene, Tone } from '../../scene/types.ts'

// One city, 18 by 12 km, seen from above. A tick is half a minute. Vans carry the week's popular books, drive 24 km/h, and need
// 3 minutes at the door. On an ordinary afternoon 60 readers an hour ask for a van. When the festival ends, 160 more ask within
// half an hour or so, and 15,000 phones open the map. Readers give up after 75 minutes.
// The location service is shared by 200 such cities, 8,000 vans in all. It can do 8,000 units of work a second. Storing a position
// is 1 unit; opening a cell is 0.1; comparing a van is 0.05. Open maps search again every 5 seconds.
// Two matching servers work side by side, and each needs about a second between looking and booking.
// Not modelled: drivers who say no, traffic, and streets (a road is taken to be 1.3 times the straight line).
const W = 18, HI = 12, DT = 0.5, STEP = (24 / 60) * DT, DOOR = 3, HALL = { x: 12.5, y: 7 }, ROAD = 1.3, CAN = 8000, FLEET = 8000, HOUR = 60, QUIT = 75, TRAIL = 40
type C = { vans: number; cell: string; every: number; latest: boolean; claim: boolean; batch: boolean }
interface Van { x: number; y: number; to: number; tx: number; ty: number; door: number; trail: number[] }
interface Req { id: number; x: number; y: number; at: number; u: number; van: number; second: boolean }
interface S { t: number; vans: Van[]; reqs: Req[]; id: number; end: number; behind: number; age: number; load: number; cells: number; seen: number; twice: number; ok: number; late: number; gone: number; km: number; trips: number; oldest: number; peak: number; most: number }
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) * ROAD
const waiting = (s: S) => s.reqs.filter(r => r.van < 0 || r.second).length
/** Of the readers whose hour is up or whose book has come, the share served in time. */
const served = (s: S) => { const n = s.ok + s.late + s.gone + s.reqs.filter(r => s.t - r.at > HOUR).length; return n ? s.ok / n : 1 }

/** Opens the cells around a point, ring by ring, until it has met 3 free vans. Returns those vans and the work it took. */
function search(free: { v: number; x: number; y: number }[], at: { x: number; y: number }, size: number) {
  const nx = W / size, ny = HI / size, cx = Math.floor(clamp(at.x, 0, W - 0.01) / size), cy = Math.floor(clamp(at.y, 0, HI - 0.01) / size)
  let cells = 0, got: typeof free = []
  for (let ring = 1; ring < 40; ring++) {
    const x0 = Math.max(0, cx - ring), x1 = Math.min(nx - 1, cx + ring), y0 = Math.max(0, cy - ring), y1 = Math.min(ny - 1, cy + ring)
    cells = (x1 - x0 + 1) * (y1 - y0 + 1)
    got = free.filter(f => { const x = Math.floor(clamp(f.x, 0, W - 0.01) / size), y = Math.floor(clamp(f.y, 0, HI - 0.01) / size); return x >= x0 && x <= x1 && y >= y0 && y <= y1 })
    if (got.length >= 3 || cells >= nx * ny) break
  }
  return { cells, got }
}
const spot = (rnd: Rnd) => ({ x: rnd() * W, y: rnd() * HI })
const put = (n: number, rnd: Rnd): Van[] => Array.from({ length: n }, () => { const p = spot(rnd), to = spot(rnd); return { ...p, to: -1, tx: to.x, ty: to.y, door: 0, trail: [p.x, p.y] } })

function step(s: S, c: C, rnd: Rnd, t: number) {
  s.t = t
  const since = s.end < 0 ? 1e9 : t - s.end, size = +c.cell
  if (s.vans.length < c.vans) s.vans.push(...put(c.vans - s.vans.length, rnd))
  while (s.vans.length > c.vans) { const v = s.vans.length - 1; s.vans.pop(); for (const r of s.reqs) if (r.van === v) { r.van = -1; r.second = false } }
  // New requests
  for (let k = poisson((60 / 60) * DT, rnd); k > 0; k--) s.reqs.push({ id: s.id++, ...spot(rnd), at: t, u: rnd() * 30, van: -1, second: false })
  for (let k = since < 90 ? poisson(16 * Math.exp(-since / 10) * DT, rnd) : 0; k > 0; k--) { const a = rnd() * 6.283, d = 0.5 + rnd() * 3.5; s.reqs.push({ id: s.id++, x: clamp(HALL.x + Math.cos(a) * d, 0.2, W - 0.2), y: clamp(HALL.y + Math.sin(a) * d, 0.2, HI - 0.2), at: t, u: rnd() * 30, van: -1, second: false }) }
  // The location service: positions coming in, searches going out
  const back = clamp(Math.round(s.age / 60 / DT), 0, TRAIL - 1), free = s.vans.flatMap((v, i) => { const j = Math.max(0, v.trail.length / 2 - 1 - back) * 2; return v.to < 0 ? [{ v: i, x: v.trail[j], y: v.trail[j + 1] }] : [] })
  const look = [0, 1, 2, 3, 4, 5].map(i => search(s.vans.map((v, i) => ({ v: i, x: v.x, y: v.y })), i ? { x: 1.5 + ((i * 7) % 16), y: 1 + ((i * 5) % 10) } : HALL, size))
  s.cells = sum(look.map(l => l.cells)) / 6; s.seen = sum(look.map(l => l.got.length)) / 6
  const maps = 2000 + 15000 * Math.exp(-since / 25), asks = (maps / 5) * (s.cells * 0.1 + s.seen * 0.05), saves = FLEET / c.every
  s.load = (asks + saves) / CAN
  if (c.latest) { s.behind = 0; s.age = Math.min(1200, Math.max(c.every, FLEET / Math.max(1, CAN - asks))) }
  else { s.behind = clamp(s.behind + (asks + saves - CAN) * DT * 60, 0, CAN * 1200); s.age = c.every + s.behind / CAN }
  s.oldest = Math.max(s.oldest, s.age); s.peak = Math.max(s.peak, s.load); s.most = Math.max(s.most, c.vans)
  // Driving
  s.vans.forEach((v, i) => {
    if (v.door > 0) { v.door -= DT; if (v.door <= 0) { const r = s.reqs.find(r => r.id === v.to); if (r) { if (t - r.at <= HOUR) s.ok++; else s.late++ } s.reqs = s.reqs.filter(r => r.id !== v.to); for (const r of s.reqs) if (r.van === i) { r.van = -1; r.second = false; r.u = 0 } v.to = -1; const p = spot(rnd); v.tx = p.x; v.ty = p.y } }
    else {
      const d = far(v, { x: v.tx, y: v.ty }), m = v.to < 0 ? STEP / 3 : STEP
      if (v.to >= 0) s.km += Math.min(m, d)
      if (d <= m) { v.x = v.tx; v.y = v.ty; if (v.to >= 0) v.door = DOOR; else { const p = spot(rnd); v.tx = p.x; v.ty = p.y } } else { v.x += ((v.tx - v.x) * m) / d; v.y += ((v.ty - v.y) * m) / d }
    }
    v.trail = [...v.trail.slice(-(TRAIL - 1) * 2), v.x, v.y]
  })
  // Matching. A server sees the other one's booking only a second later, unless each van has to be claimed first.
  const done: { v: number; u: number; by: number }[] = [], open = s.reqs.filter(r => r.van < 0).sort((a, b) => a.u - b.u || a.at - b.at)
  const book = (r: Req, v: number) => { r.van = v; const taken = s.vans[v].to >= 0; if (taken) { r.second = true; s.twice++ } else { const w = s.vans[v]; w.to = r.id; w.tx = r.x; w.ty = r.y; s.trips++ } done.push({ v, u: r.u, by: r.id % 2 }) }
  const sees = (r: Req) => free.filter(f => !done.some(d => d.v === f.v && (c.claim || d.by === r.id % 2 || Math.abs(d.u - r.u) >= 1)))
  const lag = s.load > 1 && asks > CAN ? 0.5 : 1 // searches themselves can't keep up
  if (c.batch) {
    for (const r of open) r.u = 0
    const pairs = open.flatMap(r => free.map(f => ({ r, f, cost: far(r, f) - (t - r.at) * 0.15 }))).sort((a, b) => a.cost - b.cost)
    for (const p of pairs) if (p.r.van < 0 && rnd() < lag && sees(p.r).includes(p.f)) book(p.r, p.f.v)
  } else for (const r of open) { if (rnd() > lag) continue; const f = search(sees(r), r, size).got.sort((a, b) => far(r, a) - far(r, b))[0]; if (f) book(r, f.v) }
  for (const r of s.reqs) r.u = 0
  const quit = s.reqs.filter(r => (r.van < 0 || r.second) && t - r.at > QUIT); s.gone += quit.length; if (quit.length) s.reqs = s.reqs.filter(r => !quit.includes(r))
}
const age = (v: number) => (v >= 90 ? `${num(v / 60, 1)} min` : `${num(v)} s`)

function view(s: S, c: C): Scene {
  const size = +c.cell, line: [number, number][] = [], series: SPlot['series'] = [], add = (pts: [number, number][], tone: Tone, dash = false) => series.push({ name: ' '.repeat(series.length + 1), pts, tone, dash })
  for (let x = 0; x <= W + 0.01; x += size) line.push(...((x / size) % 2 < 0.5 ? [[x, 0], [x, HI]] : [[x, HI], [x, 0]]) as [number, number][])
  add(line, 'dim', true)
  const across: [number, number][] = []
  for (let y = 0; y <= HI + 0.01; y += size) across.push(...((y / size) % 2 < 0.5 ? [[0, y], [W, y]] : [[W, y], [0, y]]) as [number, number][])
  add(across, 'dim', true)
  add([[HALL.x - 0.5, HALL.y - 0.4], [HALL.x + 0.5, HALL.y - 0.4], [HALL.x + 0.5, HALL.y + 0.2], [HALL.x, HALL.y + 0.6], [HALL.x - 0.5, HALL.y + 0.2], [HALL.x - 0.5, HALL.y - 0.4]], 'plain')
  for (const v of s.vans) { const a = 0.2; if (v.to >= 0 && !v.door) add([[v.x, v.y], [v.tx, v.ty]], 'info', true); add([[v.x - a, v.y - a], [v.x + a, v.y - a], [v.x + a, v.y + a], [v.x - a, v.y + a], [v.x - a, v.y - a]], v.to < 0 ? 'ok' : 'info') }
  for (const r of s.reqs.slice(0, 150)) { const a = 0.17, tone: Tone = s.t - r.at > 45 ? 'bad' : 'warn'; if (r.second) add([[r.x - a, r.y - a], [r.x + a, r.y + a], [r.x, r.y], [r.x - a, r.y + a], [r.x + a, r.y - a]], 'bad'); else if (r.van < 0) add([[r.x, r.y - a * 1.4], [r.x + a * 1.4, r.y], [r.x, r.y + a * 1.4], [r.x - a * 1.4, r.y], [r.x, r.y - a * 1.4]], tone) }
  const w = waiting(s), full: Tone = s.load > 1 ? 'bad' : s.load > 0.85 ? 'warn' : 'plain', seconds = s.reqs.filter(r => r.second).length
  return {
    plots: [{ id: 'map', x: 42, y: 34, w: 474, h: 316, title: `The city in cells of ${c.cell} km`, xlabel: 'km', xmax: W, ymax: HI, series }],
    nodes: [
      { id: 'l', kind: 'server', x: 628, y: 82, name: 'Location service', sub: `${num(Math.min(9.99, s.load) * 100)}% of its limit`, fill: clamp(s.load, 0, 1), tone: full },
      { id: 'm', kind: 'lb', x: 628, y: 228, name: '2 matching servers', sub: `${w} readers waiting`, stack: clamp(Math.ceil(w / 12), 0, 9), tone: w > 40 ? 'warn' : 'plain' },
      { id: 'b', kind: 'db', x: 628, y: 365, name: 'Bookings', sub: c.claim ? 'one claim for each van' : `${s.twice} vans booked twice`, tone: c.claim ? 'ok' : s.twice ? 'bad' : 'plain' },
    ],
    links: [{ from: 'l', to: 'm', flow: 1, label: `${age(s.age)} old`, tone: s.age > 60 ? 'bad' : undefined, arrow: true }, { from: 'm', to: 'b', flow: w ? 1 : 0.4, arrow: true, label: c.claim ? 'claim' : 'book' }],
    texts: [{ id: 'k1', x: 42, y: 394, t: 'Green square: a free van. Blue: a van on its way, with its route.\nHouse: the festival hall. Diamond: a reader waiting, red after 45 minutes.' }, ...(seconds ? [{ id: 'k2', x: 42, y: 432, t: `Red cross: ${seconds} promised a van that’s going to somebody else.`, tone: 'bad' as Tone }] : [])],
  }
}
/** True once this many minutes have passed since the festival ended, if the condition held for all of them. */
const after = (h: History<S, C>, min: number, ok: (s: S, c: C) => boolean) => h.used('end') > 0 && h.s.t - h.s.end >= min && h.frames.filter(f => f.s.t > h.s.end && f.s.t <= h.s.end + min).every(f => ok(f.s, f.c))
const base: C = { vans: 40, cell: '1', every: 2, latest: false, claim: false, batch: false }
const lab: Lab<S, C> = {
  dt: DT, unit: 'min', ms: 110, cfg: base,
  controls: [
    { id: 'cell', label: 'Side of a map cell', kind: 'choice', options: ['0.5', '1', '2', '3', '6'].map(v => ({ value: v, label: v + ' km' })) },
    { id: 'every', label: 'Each van reports its position every', kind: 'number', min: 1, max: 60, unit: 's' },
    { id: 'latest', label: 'Keep only a van’s newest report', kind: 'toggle', note: 'Off: reports wait in line and are stored in order' },
    { id: 'claim', label: 'Claim a van before promising it', kind: 'toggle', note: 'One step in the database: book it only if it’s still free' },
    { id: 'batch', label: 'Match in small batches', kind: 'toggle', note: 'Look at all waiting readers and free vans together' },
    { id: 'vans', label: 'Vans in this city', kind: 'number', min: 10, max: 80 },
  ],
  init: (c, rnd) => ({ t: 0, vans: put(c.vans, rnd), reqs: [], id: 0, end: -1, behind: 0, age: c.every, load: 0, cells: 0, seen: 0, twice: 0, ok: 0, late: 0, gone: 0, km: 0, trips: 0, oldest: 0, peak: 0, most: 0 }),
  step, view,
  actions: [{ id: 'end', label: 'End the festival', tone: 'bad', run: s => { Object.assign(s, { end: s.t, twice: 0, ok: 0, late: 0, gone: 0, km: 0, trips: 0, oldest: 0, peak: 0, most: 0 }) } }],
  say: (s, c) => { const two = s.reqs.filter(r => r.second).length; return s.age > 60 ? `Reports wait in line at the location service. The map shows vans where they were ${age(s.age)} ago.` : two ? `${two} readers were promised a van that’s on its way to somebody else.` : s.load > 1 ? 'More work arrives at the location service than it can do.' : waiting(s) > 40 ? `${waiting(s)} readers are waiting, and every van is busy.` : s.end >= 0 && s.t - s.end < 20 ? 'The hall is emptying. Requests come from all around it.' : waiting(s) > 3 ? `${waiting(s)} readers are waiting for a van to come free.` : 'Each reader gets a free van from the cells nearby.' },
  readouts: (s, c) => [{ name: 'Waiting for a van', value: num(waiting(s)) }, { name: 'Booked twice', value: num(s.twice), tone: s.twice ? 'bad' : 'plain' }, { name: 'Served within the hour', value: `${num(served(s) * 100)}%`, tone: served(s) < 0.9 ? 'bad' : 'plain' }, { name: 'One search opens', value: `${num(s.cells)} cells, ${num(s.seen)} vans` }, { name: 'Vans cost', value: `£${num(c.vans * 18)} an hour` }],
  charts: [
    { title: 'Readers waiting for a van', floor: 20, series: [{ name: 'Waiting', get: waiting }] },
    { title: 'Age of the positions', unit: 's', floor: 60, series: [{ name: 'Age', get: s => Math.round(s.age) }] },
  ],
  missions: {
    explore: {
      title: 'Find a van without asking them all', say: 'The city is cut into square **cells**, and the service keeps a list of vans for each. To find a van it opens the cells around the reader, ring by ring. Try the smallest and the largest cells and read what one search costs.',
      setup: { cfg: { claim: true, every: 10 }, script: [['wait', 6]] },
      tasks: [{ text: 'Make one search open more than 60 cells', done: h => h.ever(s => s.cells > 60) }, { text: 'Make one search look at more than 30 vans', done: h => h.ever(s => s.seen > 30) }, { text: 'Find a size that opens under 12 cells and looks at under 20 vans, for 5 minutes', done: h => h.held(10, s => s.cells < 12 && s.seen < 20) }, { text: 'Bring 8 readers their books', done: h => h.s.ok >= 8 }],
      hints: ['The numbers are under “One search opens”. Change the cell size, then press play.', 'Tiny cells are mostly empty, so the search has to open many. Huge cells hold half the fleet.', 'Try 2 or 3 km.'],
      learned: 'A cell should be about as large as the area you usually need to search. Too small and you open empty boxes; too large and you’re back to checking every van.',
      solve: [['set', { cell: '0.5' }], ['wait', 6], ['set', { cell: '6' }], ['wait', 6], ['set', { cell: '2' }], ['wait', 40]],
    },
    simulate: {
      title: 'Serve the festival with fewer vans', say: 'A van costs £18 an hour. With 60 of them, everybody gets a book within the hour, even when the festival ends. Mara would like to pay for **35**. What would have to change?',
      setup: { cfg: { vans: 60, cell: '2', every: 10, latest: true, claim: true }, script: [['wait', 20]] },
      tasks: [{ text: 'End the festival with 35 vans or fewer', done: h => h.used('end') > 0 && h.s.end >= 0 && h.s.most > 0 && h.s.most <= 35 }, { text: 'See more than 50 readers waiting', done: h => h.ever(s => waiting(s) > 50) }, { text: 'After 75 minutes, have served 97 in 100 within the hour with 35 vans or fewer', done: h => h.used('end') > 0 && h.s.t - h.s.end >= 75 && h.s.most <= 35 && served(h.s) >= 0.97 }],
      hints: ['Press “End the festival” again to start a new count.', 'When every van is busy, the longest-waiting reader gets the next free one, even across the city. Look at the routes.', 'Turn on Match in small batches. It compares all waiting readers with all free vans before it decides.'],
      learned: 'Choosing one reader at a time sends vans across the city and back. Looking at a small group at once shortens the average trip by almost half, and a shorter trip is a van you don’t have to buy.',
      solve: [['set', { vans: 35 }], ['set', { batch: true }], ['do', 'end'], ['wait', 160]],
    },
    break: {
      title: 'Empty the festival hall', say: 'The novelist’s evening is over. Hundreds of people open the app within minutes, and **two matching servers** work side by side. Watch who gets promised which van, and how old the positions become.',
      setup: { script: [['wait', 30]] },
      tasks: [{ text: 'End the festival', done: h => h.used('end') > 0 }, { text: 'Promise 10 vans to two readers at once', done: h => h.used('end') > 0 && h.ever(s => s.end >= 0 && s.twice >= 10) }, { text: 'Let the positions get 5 minutes old', done: h => h.ever(s => s.age > 300) }],
      hints: ['Press play after you end the festival. The trouble builds up over the next 15 minutes.', 'Both servers see the same free van, and both book it. Look for the red crosses.', 'The location service gets more work than it can do, so reports wait in line. Give it 20 minutes.'],
      learned: 'Two faults, one cause: things were true when read and false when used. Two servers **looked, then booked**. And positions arrived in perfect order, long after they mattered.',
      solve: [['do', 'end'], ['wait', 70]],
    },
    fix: {
      title: 'One reader, one van, right now', say: 'Same evening, same city. Promise each van once. Keep the map honest. Then get the books delivered with the **40 vans** you have.',
      setup: { script: [['wait', 30]] },
      tasks: [{ text: 'End the festival and go 20 minutes without promising a van twice', done: h => after(h, 20, s => !s.twice) }, { text: 'Keep the positions under 30 seconds old for those 20 minutes', done: h => after(h, 20, s => s.age < 30) }, { text: 'After 75 minutes, have served 97 in 100 within the hour with 40 vans', done: h => h.used('end') > 0 && h.s.t - h.s.end >= 75 && h.s.most <= 40 && !h.s.twice && served(h.s) >= 0.97 }],
      hints: ['Ending the festival again starts a fresh count, so you can try several designs.', 'The database can book a van only if it’s still free. The slower server is told no, and takes the next van.', 'A van’s old position is worthless once a newer one exists. Reporting every 10 seconds and larger cells save the rest. For the last task, look at how readers and vans are paired.'],
      learned: 'Claim, then promise: **one step that checks and books** can’t be split by another server. For positions the opposite is right. Only the newest counts, so throw the rest away.',
      solve: [['set', { claim: true }], ['set', { latest: true }], ['set', { every: 10 }], ['set', { cell: '2' }], ['set', { batch: true }], ['do', 'end'], ['wait', 155]],
    },
  },
  prove: {
    title: 'Run Inkwell’s same-hour courier', say: 'The tests run three festival evenings. The fleet may have **36 vans at most**, and the location service must stay within its limit at the worst moment.',
    start: {}, hints: ['Nothing else counts while a van can be promised twice.', 'The location service’s work is reports plus searches. You can make both cheaper.', 'With 36 vans there’s no room for long empty drives. Match readers and vans together.'],
    checks: c => {
      const ends = [1, 2, 3].map(k => run(lab, c, 210, [[40, 'end']], k).at(-1)!.s), twice = sum(ends.map(s => s.twice)), old = Math.max(...ends.map(s => s.oldest)), peak = Math.max(...ends.map(s => s.peak)), time = Math.min(...ends.map(served))
      return [
        { name: 'One reader, one van', pass: !twice, got: twice ? `${num(twice)} times, a van was promised to a second reader` : 'No van was promised twice', want: 'none' },
        { name: 'Honest map', pass: old <= 20, got: `Positions were up to ${age(old)} old`, want: '20 s at most' },
        { name: 'Location service', pass: peak <= 1, got: `At worst it was asked for ${num(peak * 100)}% of what it can do`, want: '100% at most' },
        { name: 'Within the hour', pass: time >= 0.96, got: `${num(time * 100)} in 100 on the worst evening`, want: '96 in 100' },
        { name: 'Fleet', pass: c.vans <= 36, got: `${c.vans} vans, £${num(c.vans * 18)} an hour`, want: '36 at most' },
      ]
    },
    answer: { vans: 35, cell: '2', every: 10, latest: true, claim: true, batch: true },
    wrong: [{ vans: 35, cell: '2', every: 10, latest: true, claim: false, batch: true }, { vans: 35, cell: '2', every: 10, latest: true, claim: true, batch: false }, { vans: 35, cell: '1', every: 2, latest: true, claim: true, batch: true }, { vans: 35, cell: '2', every: 45, latest: true, claim: true, batch: true }, { vans: 60, cell: '2', every: 10, latest: true, claim: true, batch: false }],
    questions: [
      { kind: 'choice', ask: 'Two servers each read “van 12 is free” and then each write “van 12 goes to my reader”. Which change makes this safe?', options: [{ text: 'Read again, straight before writing', why: 'It makes the gap smaller. Another server can still slip into it.' }, { text: 'Write “van 12 goes to my reader, if it’s still free” and check that it worked', right: true, why: 'Yes. The database does the check and the write as one step, so only one of the two can succeed.' }, { text: 'Keep the list of free vans in a faster store', why: 'Speed makes a clash rarer. On a busy evening rare still happens.' }] },
      { kind: 'number', ask: '30,000 couriers report their position every 6 seconds. How many writes a second is that?', unit: '/s', answer: 5000, within: 0, right: 'Right. 30,000 ÷ 6 = 5,000. Reporting every 12 seconds halves it.', wrong: 'Divide the couriers by the seconds between two reports.' },
      { kind: 'choice', ask: 'The location service falls behind by a minute. Its queue holds ten reports from each van. What do you do with them?', options: [{ text: 'Store them all in order, so that nothing is lost', why: 'You’d spend the busiest minutes writing positions nobody needs. A trip record can be kept elsewhere.' }, { text: 'Add workers until the queue is empty', why: 'It helps, but nine writes in ten would still be of no use to anyone.' }, { text: 'Keep the newest for each van and drop the others', right: true, why: 'Yes. A position replaces the one before it. Orders and payments don’t, so never treat those this way.' }] },
      { kind: 'choice', ask: 'A server claims a van for a reader and then crashes before it tells anybody. What should happen?', options: [{ text: 'Nothing. The van stays claimed, to be safe', why: 'Then every crash takes a van off the road until someone notices.' }, { text: 'The claim runs out after a short time, and the van is free again', right: true, why: 'Yes. A claim with an end time heals itself. Confirming the trip makes it permanent.' }, { text: 'Another server takes over all of its claims at once', why: 'It may not have crashed, only paused. Two servers would then act on the same claim.' }] },
    ],
    model: 'The city is cut into cells of 2 km. Vans report every 10 seconds, and we keep only the newest report. That leaves the location service room for the evening the festival ends.\n\nEvery few seconds we match all waiting readers with all free vans, so vans drive to somebody nearby. A match becomes a promise only after **one conditional write claims the van**. A claim runs out by itself if nobody confirms it.\n\n**What it costs:** a reader waits a few seconds longer for an answer, and may see a van up to 10 seconds behind where it is. We watch the number of vans promised twice. It should be nought, always.',
    checklist: ['Says how one van can’t be promised twice', 'Says what happens to a claim after a crash', 'Says how old a position may be', 'Says what is dropped when the service is too busy'],
    compare: { head: ['Choice', 'Good for', 'Watch out for'], rows: [['Look, then book', 'One server, few requests', 'Two servers promise the same van'], ['Claim with a conditional write', 'Anything there’s only one of', 'The loser must try again'], ['Nearest van at once', 'Quiet afternoons', 'Long empty drives when it’s busy'], ['Small batches', 'Busy evenings', 'A few seconds’ wait; more to explain']] },
  },
}
export default lab
