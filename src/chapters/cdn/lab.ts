import { num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { SLink, SNode, Scene, Tone } from '../../scene/types.ts'

// One tick is a minute. Readers look at 240 covers an ordinary minute, ten times that in a busy hour. There are 240 covers, and the
// nth is asked for in proportion to 1/n. Our server in Leeds can send 300 pictures a minute; beyond that, pictures arrive broken.
// Readers go to the nearest place that has pictures: one of our cities, or Leeds itself. Page and picture take about ten there-and-back trips.
// A city without a fresh copy fetches one, over a connection that's already open: two trips. Readers who want the same cover meanwhile wait for that one.
// With a shield, cities ask one shared copy in London first, and only that asks Leeds. A copy's age counts from when it left Leeds.
// 40% of visits are by someone who saw the same cover before, on average an hour ago. If their phone still keeps it, nobody is asked.
// While a wrong cover is live, earlier copies of the right one aren't counted as old.
// "Clear" empties the cities and the shield. Nothing can empty a phone. With new names, the page asks for the current picture by its own name.
// Bill per month: £20 a city, £20 for the shield, and £20 for each 1,000 GB the cities send. A picture is 300 kB.
const N = 240, CAP = 300, RATE = 240, BACK = 0.4, GAP = 60, SPAN = 10
const REGION = ['Britain', 'North America', 'Southeast Asia', 'Australia'], SHARE = [0.4, 0.3, 0.1, 0.2], CITY = ['London', 'New York', 'Singapore', 'Sydney']
const HOME = [15, 95, 185, 285], NEAR = [[10, 80, 170, 270], [90, 25, 230, 210], [180, 240, 20, 95], [280, 210, 100, 15]], FETCH = [8, 78, 170, 275]
const POP = (() => { const w = Array.from({ length: N }, (_, i) => 1 / (i + 1)), a = sum(w); return w.map(x => x / a) })()
// Typed arrays, because the state is copied every tick and these copy fast.
const list = (v: number) => new Float64Array(N).fill(v)
type C = { where: string; keep: string; phone: string; shield: boolean; names: boolean }
interface Min { all: number; own: number; ask: number; broke: number; old: number; ownOld: number; sent: number; lat: number[]; n: number[] }
interface S { now: number; got: Float64Array[]; till: Float64Array[]; changed: Float64Array; stale: Float64Array[]; told: [number, number][]; busy: boolean; mis: boolean; was: 'wrong' | 'old'; old: number; broke: number; redo: number; h: Min[] }
const OPEN: Record<string, number[]> = { none: [], syd: [3], lon: [0], both: [0, 3], all: [0, 1, 2, 3] }
/** Which city serves a region, or -1 for our own server. */
const serves = (c: C, r: number) => OPEN[c.where].reduce((b, p) => NEAR[r][p] < (b < 0 ? HOME[r] : NEAR[r][b]) ? p : b, -1)

function step(s: S, c: C, rnd: () => number, t: number) {
  s.now = t
  if (s.told.at(-1)![1] !== +c.phone) s.told = [...s.told.slice(-9), [t, +c.phone]]
  const m: Min = { all: 0, own: 0, ask: 0, broke: 0, old: 0, ownOld: 0, sent: 0, lat: [0, 0, 0, 0], n: [0, 0, 0, 0] }
  const fresh = (p: number, b: number) => s.till[p][b] > t && (!c.names || s.got[p][b] > s.changed[b])
  const jobs: { r: number; b: number; k: number; p: number }[] = []
  for (let r = 0; r < 4; r++) for (let b = 0, p = serves(c, r); b < N; b++) {
    const all = poisson(RATE * (s.busy ? 10 : 1) * SHARE[r] * POP[b], rnd); if (!all) continue
    m.all += all
    let k = all
    for (let i = 0; i < all; i++) if (rnd() < BACK) {
      const seen = t + GAP * Math.log(1 - rnd()), rule = s.told.findLast(x => x[0] <= seen)?.[1] ?? s.told[0][1], old = seen <= s.stale[r][b], count = old && !(s.mis && !b)
      if (t - seen < rule && !(c.names && old)) { k--; m.own++; if (count) { m.old++; m.ownOld++ } }
    }
    if (k) jobs.push({ r, b, k, p })
  }
  // Who has to ask further back? Each city asks once per cover, however many readers want it.
  const city = new Set(jobs.filter(j => j.p >= 0 && !fresh(j.p, j.b)).map(j => j.p * N + j.b)), back = new Set([...city].map(x => x % N).filter(b => !fresh(4, b)))
  m.ask = sum(jobs.filter(j => j.p < 0).map(j => j.k)) + (c.shield ? back.size : city.size)
  const luck = Math.min(1, CAP / m.ask), put = (p: number, b: number, got: number, till: number) => { s.got[p][b] = got; s.till[p][b] = till }
  if (c.shield) for (const b of back) if (rnd() < luck) put(4, b, t, t + +c.keep)
  for (const x of city) { const p = Math.floor(x / N), b = x % N; if (c.shield) { if (fresh(4, b)) put(p, b, s.got[4][b], s.till[4][b]) } else if (rnd() < luck) put(p, b, t, t + +c.keep) }
  for (const { r, b, k, p } of jobs) {
    const lost = p < 0 ? sum(Array.from({ length: k }, () => rnd() < luck ? 0 : 1)) : fresh(p, b) ? 0 : k
    m.broke += lost; if (lost === k) continue
    const old = p >= 0 && s.got[p][b] <= s.changed[b]
    if (old) { m.old += k; s.stale[r][b] = t }
    if (p >= 0) m.sent += k
    m.n[r] += k - lost; m.lat[r] += (k - lost) * (p < 0 ? 10 * HOME[r] : 10 * NEAR[r][p] + (city.has(p * N + b) ? 2 * FETCH[p] : 0))
  }
  s.old += m.old; s.broke += m.broke; s.h = [...s.h.slice(-(SPAN - 1)), m]
}
const total = (s: S, f: (m: Min) => number) => sum(s.h.map(f)), mean = (s: S, f: (m: Min) => number) => s.h.length ? total(s, f) / s.h.length : 0
const wait = (s: S, r: number) => { const n = total(s, m => m.n[r]); return n ? total(s, m => m.lat[r]) / n / 1000 : 0 }
const asks = (s: S) => s.h.at(-1)?.ask ?? 0
const bill = (c: C, sent: number) => 20 * OPEN[c.where].length + (c.shield ? 20 : 0) + sent * 43200 * 0.0003 * 0.02
const change = (s: S, b: number) => { s.changed[b] = s.now; for (const r of s.stale) r[b] = s.now }
const clear = (s: S, b: number) => { for (const p of s.till) p[b] = 0 }

function view(s: S, c: C): Scene {
  const X = [82, 262, 456, 638], open = OPEN[c.where], use = [0, 1, 2, 3].map(r => serves(c, r)), ask = asks(s), lost = s.h.at(-1)?.broke ?? 0
  const cover = (p: number) => s.till[p][0] <= s.now ? 'no copy' : s.got[p][0] <= s.changed[0] ? c.names ? 'old name, unused' : `${s.was} cover` : s.mis ? 'wrong cover' : 'right cover'
  const rows = [['Our server', s.mis ? 'wrong cover' : 'right cover'], ...(c.shield && open.length ? [['Shield', cover(4)]] : []), ...open.map(p => [CITY[p], cover(p)])]
  const nodes: SNode[] = [
    ...REGION.map((name, r) => ({ id: 'r' + r, kind: 'users', x: X[r], y: r === 3 ? 76 : 44, name, sub: s.h.length ? `waits ${num(wait(s, r), 1)} s` : '', tone: wait(s, r) > 2 ? 'warn' : 'plain' }) as SNode),
    ...open.map(p => ({ id: 'c' + p, kind: 'cache', x: X[p], y: 222, name: CITY[p], sub: `${s.till[p].filter(x => x > s.now).length} covers`, tone: 'plain' }) as SNode),
    ...(c.shield && open.length ? [{ id: 'h', kind: 'cache', x: 368, y: 300, name: 'Shield', sub: `${s.till[4].filter(x => x > s.now).length} covers` } as SNode] : []),
    { id: 'o', kind: 'server', x: 390, y: 432, name: 'Our server, Leeds', sub: `${num(ask)} of ${CAP} a minute`, fill: Math.min(1, ask / CAP), tone: lost ? 'bad' : ask > CAP * 0.8 ? 'warn' : 'plain' },
  ]
  const links: SLink[] = [
    ...use.map((p, r) => ({ from: 'r' + r, to: p < 0 ? 'o' : 'c' + p, flow: 0.5 + SHARE[r] * 3, tone: (p < 0 && lost ? 'bad' : 'ok') as Tone })),
    ...open.map(p => ({ from: 'c' + p, to: c.shield ? 'h' : 'o', dash: true, flow: s.h.at(-1) && ask ? 0.8 : 0, tone: (lost ? 'bad' : 'plain') as Tone })),
    ...(c.shield && open.length ? [{ from: 'h', to: 'o', dash: true, flow: ask ? 0.8 : 0, tone: (lost ? 'bad' : 'plain') as Tone }] : []),
  ]
  return {
    h: 500, nodes, links, tables: [{ id: 't', x: 14, y: 326, w: 214, title: 'The Salt Orchard', cols: ['Where', 'Has'], rows, marks: Object.fromEntries(rows.flatMap((r, i) => r[1].startsWith('wrong') || r[1].startsWith('old cover') ? [[`${i}`, 'bad' as Tone]] : [])) }],
    bars: [{ id: 'b', x: 520, y: 400, w: 186, title: 'Old covers shown, a minute', max: Math.max(20, s.h.at(-1)?.old ?? 0), items: [{ name: 'by cities', v: (s.h.at(-1)?.old ?? 0) - (s.h.at(-1)?.ownOld ?? 0), tone: 'bad' }, { name: 'by phones', v: s.h.at(-1)?.ownOld ?? 0, tone: 'warn' }] }] }
}
const minute = (s: S) => s.h.at(-1)
const lab: Lab<S, C> = {
  dt: 1, unit: 'min', ms: 110,
  cfg: { where: 'none', keep: '60', phone: '0', shield: false, names: false },
  controls: [
    { id: 'where', label: 'Cities with copies', kind: 'choice', options: [{ value: 'none', label: 'None' }, { value: 'syd', label: 'Sydney' }, { value: 'lon', label: 'London' }, { value: 'both', label: 'London and Sydney' }, { value: 'all', label: 'All four' }], note: '£20 a month each' },
    { id: 'keep', label: 'A city keeps a copy for', kind: 'choice', options: [{ value: '5', label: '5 minutes' }, { value: '60', label: '1 hour' }, { value: '1440', label: '1 day' }], when: c => c.where !== 'none' },
    { id: 'phone', label: 'A reader’s phone keeps it for', kind: 'choice', options: [{ value: '0', label: 'No time' }, { value: '60', label: '1 hour' }, { value: '1440', label: '1 day' }] },
    { id: 'shield', label: 'Shield in front of our server', kind: 'toggle', note: 'Cities ask it first. £20 a month', when: c => c.where !== 'none' },
    { id: 'names', label: 'New name for every new picture', kind: 'toggle', note: 'The page asks for salt-orchard.v2.jpg, then v3' },
  ],
  init: c => ({ now: 0, got: Array.from({ length: 5 }, () => list(-1)), till: Array.from({ length: 5 }, () => list(0)), changed: list(-1e6), stale: Array.from({ length: 4 }, () => list(-1e6)), told: [[-1e6, +c.phone]], busy: false, mis: false, was: 'old', old: 0, broke: 0, redo: -1, h: [] }),
  step, view,
  actions: [
    { id: 'right', label: 'Upload the right cover', tone: 'ok', when: s => s.mis, run: s => { change(s, 0); s.mis = false; s.was = 'wrong'; s.old = 0 } },
    { id: 'wrong', label: 'Upload a wrong cover', tone: 'bad', when: s => !s.mis, run: s => { change(s, 0); clear(s, 0); s.mis = true; s.was = 'old'; s.old = 0 } },
    { id: 'clear', label: 'Clear this cover from every city', when: (_s, c) => c.where !== 'none', run: s => { clear(s, 0) } },
    { id: 'empty', label: 'Clear everything from every city', tone: 'bad', when: (_s, c) => c.where !== 'none', run: s => { for (let b = 0; b < N; b++) clear(s, b) } },
    { id: 'redo', label: 'Redesign all 240 covers', run: s => { for (let b = 0; b < N; b++) change(s, b); s.mis = false; s.was = 'old'; s.old = 0; s.broke = 0; s.redo = s.busy ? s.now : -1 } },
    { id: 'busy', label: 'Start a busy hour', tone: 'bad', when: s => !s.busy, run: s => { s.busy = true } },
    { id: 'calm', label: 'End the busy hour', tone: 'ok', when: s => s.busy, run: s => { s.busy = false } },
  ],
  say: (s, c) => {
    const m = minute(s)
    if (!m) return 'Press play. Readers in four parts of the world start asking for covers.'
    if (m.broke) return `Our server was asked for ${num(m.ask)} pictures this minute and can send ${CAP}. The rest arrived broken.`
    if (m.old) return m.old === m.ownOld ? `Our server is right and so are the cities. ${m.old} readers saw the ${s.was} cover because their own phone had kept it.` : `Our server has the right cover. ${m.old} readers were shown the ${s.was} one, from copies that haven’t run out yet.`
    if (s.mis) return 'The wrong cover is live, and copies of it are spreading.'
    if (c.where === 'none') return 'Every picture comes from Leeds, however far away the reader is.'
    const far = [0, 1, 2, 3].filter(r => serves(c, r) < 0)
    return far.length ? `${far.map(r => REGION[r]).join(' and ')} still get${far.length === 1 ? 's' : ''} every picture from Leeds.` : `Copies answered ${m.ask > m.all * 0.1 ? 'most readers' : 'nearly everyone'}. Our server was asked for ${num(m.ask)} of ${num(m.all)} pictures.`
  },
  readouts: (s, c) => { const far = [0, 1, 2, 3].reduce((a, r) => wait(s, r) > wait(s, a) ? r : a, 0); return [
    { name: `Longest wait, ${REGION[far]}`, value: `${num(wait(s, far), 1)} s`, tone: wait(s, far) > 1.2 ? 'warn' : 'ok' }, { name: 'Asked of our server', value: `${num(minute(s)?.ask ?? 0)} a minute`, tone: (minute(s)?.ask ?? 0) > CAP ? 'bad' : 'plain' },
    { name: 'Broken pictures', value: num(s.broke), tone: s.broke ? 'bad' : 'ok' }, { name: 'Old covers shown', value: num(s.old), tone: s.old ? 'bad' : 'ok' }, { name: 'Bill at this rate', value: `£${num(bill(c, mean(s, m => m.sent)))} a month` },
  ] },
  charts: [{ title: 'Asked of our server, a minute', floor: 320, limit: { value: CAP, label: 'most it can send' }, series: [{ name: 'Pictures', get: asks }] }, { title: 'Old covers, a minute', floor: 40, series: [{ name: 'All', get: s => minute(s)?.old ?? 0 }, { name: 'From phones', get: s => minute(s)?.ownOld ?? 0 }] }],
  missions: {
    explore: {
      title: 'Bring the covers closer', say: 'Every cover comes from one server in Leeds. A reader in Australia waits **nearly three seconds** for the page and its pictures. Keep copies in Sydney, watch the wait, and then look at how much work is left for the server.',
      setup: { script: [['wait', 12]] },
      tasks: [{ text: 'Keep copies in Sydney', done: h => h.c.where === 'syd' || h.c.where === 'both' || h.c.where === 'all' }, { text: 'Get Australia’s wait under half a second', done: h => h.t >= 5 && wait(h.s, 3) < 0.5 }, { text: 'Get our server down to 60 pictures a minute for 5 minutes', done: h => h.held(5, s => asks(s) < 60) }],
      hints: ['Choose Sydney under “Cities with copies”, then press play.', 'The first reader in Sydney still waits for a fetch. The ones after that don’t. Give it ten minutes or so.', 'Seven readers in ten are in Britain and North America. Which city is nearest to them?'],
      learned: 'Distance is paid on every trip, so a copy nearby saves all of them. The copies that help your **server** most are the ones near most of your readers, even if that’s next door to the server.',
      solve: [['set', { where: 'syd' }], ['wait', 30], ['set', { where: 'both' }], ['wait', 30]],
    },
    simulate: {
      title: 'Decide how long to keep them', say: 'A copy that runs out has to be fetched again. Get our server down to **15 pictures a minute** and the bill under **£95**. The art team changes covers all the time, so nothing may be kept longer than an hour, in a city or on a phone.',
      setup: { cfg: { where: 'both', keep: '5', phone: '0' }, script: [['wait', 20]] },
      tasks: [{ text: 'Keep our server under 15 pictures a minute for 30 minutes', done: h => h.held(30, s => asks(s) < 15) }, { text: 'Do that with a bill under £95 and nothing kept longer than an hour', done: h => h.held(30, (s, c) => asks(s) < 15 && !s.busy && c.where !== 'none' && c.keep !== '1440' && c.phone !== '1440') && bill(h.c, mean(h.s, m => m.sent)) < 95 }, { text: 'Get through 20 minutes of a busy hour without a broken picture', done: h => h.used('busy') > 0 && h.held(20, s => s.busy && s.broke === 0) }],
      hints: ['Watch the number under our server. At 5 minutes, unpopular covers run out before anyone asks again.', 'Most of the bill is for sending pictures. Who else could keep one, so that it isn’t sent at all?', 'Keep copies for an hour in the cities and an hour on phones. Then start the busy hour.'],
      learned: 'One hour does nearly all the work that a day would. In the busy hour, ten times the readers barely touched the server: **popular things are the easiest to answer from a copy**.',
      solve: [['set', { keep: '60', phone: '60' }], ['wait', 70], ['do', 'busy'], ['wait', 25]],
    },
    break: {
      title: 'Try to take a picture back', say: 'An hour ago somebody uploaded the wrong cover for **The Salt Orchard**. Copies are kept for a day. Put the right one on our server and see what readers get. Then try the obvious remedy, clearing everything, at the worst possible moment.',
      setup: { cfg: { where: 'both', keep: '1440', phone: '1440' }, script: [['wait', 30], ['do', 'wrong'], ['wait', 60]] },
      tasks: [{ text: 'Upload the right cover', done: h => h.used('right') > 0 }, { text: 'See 100 readers get the wrong one after that', done: h => h.used('right') > 0 && h.s.was === 'wrong' && h.s.old >= 100 }, { text: 'Clear everything in a busy hour, and break 100 pictures', done: h => h.used('empty') > 0 && h.s.broke >= 100 }],
      hints: ['The table at the bottom left shows which cover each place has.', 'Upload the right cover and keep playing for ten minutes.', 'Start the busy hour, let it run for a few minutes, then clear everything from every city.'],
      learned: 'Correcting the original corrects nothing that’s already been copied. And clearing every copy sends **all the readers to your server at once**, which is what the copies were there to prevent.',
      solve: [['do', 'right'], ['wait', 20], ['do', 'busy'], ['wait', 10], ['do', 'empty'], ['wait', 15]],
    },
    fix: {
      title: 'Change a cover everywhere, at once', say: 'The wrong cover is up again. This time clear **only that one**, and watch who still gets it. Then find a way to change a picture that doesn’t depend on anybody forgetting the old one, and that survives a full redesign.',
      setup: { cfg: { where: 'both', keep: '1440', phone: '1440' }, script: [['wait', 30], ['do', 'wrong'], ['wait', 60]] },
      tasks: [{ text: 'Upload the right cover and clear it from the cities, and still see the wrong one', done: h => h.used('right') > 0 && h.used('clear') > 0 && h.s.till[0][0] > 0 && h.s.got[0][0] > h.s.changed[0] && (minute(h.s)?.ownOld ?? 0) > 0 }, { text: 'Go 15 minutes without anyone seeing the wrong cover', done: h => h.used('right') > 0 && h.held(15, s => !s.mis && s.h.at(-1)!.old === 0) }, { text: 'Redesign every cover in a busy hour, with no old and no broken pictures for 10 minutes', done: h => h.used('redo') > 0 && h.s.redo >= 0 && h.s.now - h.s.redo >= 10 && h.s.busy && h.s.old === 0 && h.s.broke === 0 }],
      hints: ['You can clear the cities. Look at the chart: who shows the wrong cover now?', 'If the picture has a new name, the old one can stay wherever it is. Nobody asks for it.', 'With new names, a redesign means that every city needs every cover at once. A shield turns those into one request each. If a try goes wrong, turn it on and redesign again.'],
      learned: 'You can’t recall a copy from someone’s phone. **Give each version its own name**, and old copies stop mattering. Then make sure your server can survive a day when every name is new.',
      solve: [['do', 'right'], ['do', 'clear'], ['wait', 10], ['set', { names: true }], ['wait', 18], ['set', { shield: true }], ['wait', 5], ['do', 'busy'], ['wait', 5], ['do', 'redo'], ['wait', 15]],
    },
  },
  prove: {
    title: 'Send covers to the whole world', say: 'Choose for a normal month. The tests time an ordinary day, correct a wrong cover, and redesign all 240 covers in the middle of a busy hour. If you don’t use new names, they clear the old copies for you. The budget is **£110 a month**.',
    start: { where: 'lon', keep: '60', phone: '1440', shield: false, names: false }, hints: ['Look at the longest wait first. Which region has it, and what’s near them?', 'Every city costs £20, and so does every picture that a phone could have kept.', 'The redesign test asks for every cover at once from every city. Something should stand between them and our server.'],
    checks: c => {
      const seeds = [1, 2], after = (f: { s: S }[], t: number) => f.map(x => x.s).filter(s => s.now > t).map(s => s.h.at(-1)!), add = (a: Min[], f: (m: Min) => number) => sum(a.map(f))
      const day = seeds.flatMap(k => after(run(lab, c, 220, [], k), 120)), waits = [0, 1, 2, 3].map(r => add(day, m => m.lat[r]) / Math.max(1, add(day, m => m.n[r])) / 1000), far = waits.indexOf(Math.max(...waits)), share = add(day, m => m.ask) / add(day, m => m.all), cost = bill(c, add(day, m => m.sent) / day.length)
      const old = add(seeds.flatMap(k => after(run(lab, c, 130, [[20, 'wrong'], [80, 'right'], [80, 'clear']], k), 85)), m => m.old), broke = add(seeds.flatMap(k => after(run(lab, c, 90, [[50, 'busy'], [65, 'redo'], ...(c.names ? [] : [[65, 'empty'] as [number, string]])], k), 50)), m => m.broke)
      return [
        { name: 'Every region, on an ordinary day', pass: waits[far] <= 1.2, got: `${REGION[far]} waits longest, ${num(waits[far], 2)} s`, want: '1.20 s at most' },
        { name: 'Work left for our server', pass: share <= 0.1, got: `${num(share * 100)}% of all pictures`, want: '10% at most' },
        { name: 'Correcting a wrong cover', pass: old === 0, got: old ? `${num(old / 2)} readers still saw it after the first 5 minutes` : 'nobody saw it after the first 5 minutes', want: 'nobody after 5 minutes' },
        { name: 'A redesign in a busy hour', pass: broke === 0, got: broke ? `${num(broke / 2)} broken pictures` : 'no broken pictures', want: 'none' },
        { name: 'The bill', pass: cost <= 110, got: `£${num(cost)} a month`, want: '£110 at most' },
      ]
    },
    answer: { where: 'both', keep: '1440', phone: '1440', shield: true, names: true }, wrong: [{ where: 'both', keep: '1440', phone: '1440', shield: true, names: false }, { where: 'both', keep: '1440', phone: '0', shield: true, names: false }, { where: 'both', keep: '1440', phone: '1440', shield: false, names: true }, { where: 'all', keep: '1440', phone: '1440', shield: true, names: true }, { where: 'both', keep: '5', phone: '1440', shield: true, names: true }],
    questions: [
      { kind: 'number', ask: 'Copies answer 95% of requests. After a change to the site they answer 90%. How many times as many requests does your own server get?', unit: 'times', answer: 2, within: 0, right: 'Right. What’s left over went from 5% to 10%. A small slip in the share answered by copies is a big change behind them.', wrong: 'Your server gets what the copies don’t answer. Compare 5% with 10%.' },
      { kind: 'choice', ask: 'A page that starts with “Hello, Mara” and lists her orders is sent with a header that lets any cache keep it for ten minutes. What’s the danger?', options: [{ text: 'Mara may see an old greeting for ten minutes', why: 'That’s a small matter next to what other people may see.' }, { text: 'Mara’s phone will run out of space', why: 'A page is small, and phones clear old copies themselves.' }, { text: 'The next reader who asks may be given Mara’s page', right: true, why: 'Yes. A shared copy goes to anyone who asks for that address. Personal pages need “private” or “no-store”.' }] },
      { kind: 'choice', ask: 'Each version of a picture has its own name and is kept for a year. The page that shows them is itself kept by the CDN for a day. You upload a new version. What do readers get?', options: [{ text: 'The old picture, for up to a day', right: true, why: 'Yes. The copied page still asks for the old name. The page that hands out names must be short-lived, or be checked each time.' }, { text: 'The new picture, because it has a new name', why: 'Only if they get a page that mentions the new name.' }, { text: 'A broken picture', why: 'The old name still works. That’s the point of keeping old versions around.' }] },
      { kind: 'order', ask: 'A cover is asked for in Sydney for the first time today. There’s a shield. Put the steps in order.', items: ['The reader’s phone asks the copy in Sydney', 'Sydney has nothing, and asks the shield', 'The shield has nothing, and asks the shop’s server', 'The picture comes back, and both keep a copy', 'The next reader in Sydney gets it straight away'], right: 'Right. One slow answer, and then quick ones until the copy runs out.', wrong: 'Follow the request outwards from the reader. Each place asks the next only when it has no copy.' },
    ],
    model: 'We keep covers in London and Sydney. Sydney is for speed: Australia’s wait goes from nearly three seconds to a fifth of one. London is for our server, because most of our readers are near it.\n\nEvery version of a cover gets **its own name**, so it can be kept for a day anywhere, even on phones. To change a picture we change the page that names it. Nobody has to forget anything.\n\nA shield stands in front of our server, because a redesign makes every city ask for everything at once.\n\n**What we turned down:** New York and Singapore. They’d save those readers over half a second, and we can’t afford them yet. **What we accept:** the page itself still comes from us each time, and it has to be right.',
    checklist: ['Puts copies near the readers, and says which readers', 'Says how long copies live and who can clear them', 'Changes a picture without relying on anyone forgetting the old one', 'Protects the server when all the copies are cold'],
    compare: { head: ['Way to change a picture', 'Reaches', 'Price'], rows: [['Wait for copies to run out', 'Everyone, in time', 'As long as the longest copy lives'], ['Clear one address', 'The cities, in seconds', 'Phones keep theirs'], ['Clear everything', 'The cities, in seconds', 'Every reader lands on your server'], ['A new name', 'Everyone, at once', 'The page has to be fresh, and the new copies start cold']] },
  },
}
export default lab
