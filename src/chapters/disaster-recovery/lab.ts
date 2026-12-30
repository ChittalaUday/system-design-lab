import { num, poisson, run, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// Time is in hours, half an hour to a tick. The shop takes about 120 orders an hour and starts with 50,000 on file.
// A backup takes half an hour to arrive. Loading one takes 6 hours, and only then do you know if it works; after one
// failure each older backup takes 15 minutes to check. Standby sites differ in what is already there:
//   none: order and set up machines, 12 h. cold: machines waiting, switched off, 4 h. Both must then load a backup.
//   warm: a small running copy of the database, 1 h to grow. hot: a full-size running copy. Both are about a minute behind.
// A live copy repeats everything the main database does, mistakes included.
const DT = 0.5, PER_HOUR = 120, OLD = 50000, LOAD = 6, KEEP = 24, DECIDE = 0.25, SWITCH = 0.1
const SITES = {
  none: { name: 'Nothing waiting', start: 12, live: false, cost: 0 }, cold: { name: 'Cold site', start: 4, live: false, cost: 600 },
  warm: { name: 'Warm site', start: 1, live: true, cost: 2500 }, hot: { name: 'Hot site', start: 0, live: true, cost: 6000 },
}
type C = { site: string; place: string; every: number; drill: number }
interface Backup { at: number; upto: number; good: boolean; away: boolean; seen: '?' | 'ok' | 'bad' }
interface Stage { n: string; h: number; left: number }
interface Event { kind: 'flood' | 'wipe'; lost: number; down: number; away: number; done: boolean; dud: boolean; end: number }
interface S { now: number; live: number; open: boolean; moved: boolean; rot: boolean; b: Backup[]; stages: Stage[]; ev: Event[]; test: { at: number; end: number } | null; drilled: number; found: number; took: number }
const site = (c: C) => SITES[c.site as 'none']
const stage = (n: string, h: number): Stage => ({ n, h, left: h })
const cost = (c: C) => ({ site: site(c).cost, backup: Math.round((720 / c.every) * 2), drill: c.drill ? Math.round((30 / c.drill) * 60) : 0 })
const bill = (c: C) => cost(c).site + cost(c).backup + cost(c).drill
const arrived = (s: S) => s.b.filter(b => b.at + DT <= s.now + 1e-6)
const usable = (s: S, flood: boolean) => arrived(s).filter(b => b.seen !== 'bad' && (!flood || b.away))
/** Orders that would be gone if it happened this minute. It uses the truth, which the shop may not know. */
const risk = (s: S, c: C, kind: Event['kind']) => !s.open ? 0 : kind === 'flood' && !s.moved && site(c).live ? PER_HOUR / 60 : s.live - (usable(s, kind === 'flood').findLast(b => b.good)?.upto ?? 0)
const plan = (c: C, kind: Event['kind']): Stage[] => [
  stage('Notice and decide', DECIDE), ...(kind === 'wipe' ? [] : site(c).start ? [stage(c.site === 'warm' ? 'Grow the small copy' : c.site === 'cold' ? 'Switch the machines on' : 'Find and set up machines', site(c).start)] : []),
  ...(kind === 'wipe' || !site(c).live ? [stage('Load a backup', LOAD)] : []), stage('Send readers there', SWITCH),
]
const last = (s: S) => s.ev.at(-1)
const strike = (s: S, c: C, kind: Event['kind'], rnd: () => number) => {
  const copy = kind === 'flood' && !s.moved && site(c).live
  s.ev = [...s.ev.slice(-5), { kind, lost: copy ? poisson(PER_HOUR / 60, rnd) : 0, down: 0, away: 0, done: false, dud: false, end: 0 }]
  s.stages = plan(c, kind); s.open = false; s.test = null
  if (kind === 'flood') { s.moved = true; s.b = s.b.filter(b => b.away) }
  if (copy) s.live -= last(s)!.lost
}
/** A backup has been loaded. Keep it if it works; otherwise look for an older one. */
function loaded(s: S, i: number) {
  const e = last(s)!, ok = usable(s, false), k = ok.length - 1 - ok.findLastIndex(b => b.good), b = ok.at(-1)
  if (b?.good) { b.seen = 'ok'; e.lost += s.live - b.upto; s.live = b.upto; return }
  if (b && k <= ok.length - 1) { for (const x of ok.slice(-k)) x.seen = 'bad'; e.dud = true; s.stages.splice(i + 1, 0, stage(`Try ${k} older`, k * 0.25), stage('Load an older backup', LOAD)); return }
  for (const x of ok) x.seen = 'bad'
  e.dud = ok.length > 0; e.lost += s.live; s.live = 0
}
function step(s: S, c: C, rnd: () => number, t: number) {
  s.now = t
  const n = poisson(PER_HOUR * DT, rnd), e = last(s)
  s.took = s.open ? n : 0
  if (s.open) s.live += n; else if (e) e.away += n
  let left = DT
  for (let i = 0; !s.open && i < s.stages.length && left > 1e-9; i++) {
    const x = s.stages[i], k = Math.min(left, x.left)
    if (!x.left) continue
    x.left = +(x.left - k).toFixed(4); left -= k; e!.down += k
    if (!x.left && x.n.startsWith('Load')) loaded(s, i)
  }
  if (!s.open && s.stages.every(x => x.left <= 0)) { s.open = true; e!.done = true; e!.end = t }
  if (!s.open) return
  if (t - (s.b.at(-1)?.at ?? -99) >= c.every - 1e-6) s.b = [...s.b, { at: t, upto: s.live, good: !s.rot, away: c.place === 'away', seen: '?' as const }].slice(-KEEP)
  if (c.drill && !s.test && t - s.drilled >= c.drill * 24 - 1e-6) drill(s)
  if (s.test && t >= s.test.end) { const b = s.b.find(b => b.at === s.test!.at); s.test = null; if (b) { b.seen = b.good ? 'ok' : 'bad'; if (!b.good) { s.rot = false; s.found++ } } }
}
const drill = (s: S) => { const b = arrived(s).at(-1); if (b) { s.test = { at: b.at, end: s.now + LOAD }; s.drilled = s.now } }

const hrs = (h: number) => h < 1 ? `${Math.round(h * 60)} min` : `${num(h, h % 1 ? 1 : 0)} h`
function view(s: S, c: C): Scene {
  const p = site(c), stages = s.stages.length ? s.stages : plan(c, 'flood'), now = stages.findIndex(x => x.left > 0), k = cost(c)
  const here = s.b.filter(b => !b.away).length, away = s.b.length - here, rott = s.moved
  const mark = { '?': { t: '?', tone: 'plain' as Tone }, ok: { t: '✓', tone: 'ok' as Tone }, bad: { t: '✕', tone: 'bad' as Tone } }
  const disk = (id: string, x: number, n: number, drowned = false) => ({ id, kind: 'disk' as const, x, y: 176, name: 'Backups', sub: drowned ? 'lost' : n ? `${n} kept` : 'none', tone: (drowned ? 'bad' : n ? 'plain' : 'dim') as Tone, off: drowned })
  return {
    h: 522,
    zones: [{ id: 'zl', x: 16, y: 82, w: 250, h: 170, name: rott ? 'Leeds, under water' : 'Leeds', tone: rott ? 'bad' : 'plain' }, { id: 'zr', x: 454, y: 82, w: 250, h: 170, name: 'Rotterdam' }],
    nodes: [
      { id: 'u', kind: 'users', x: 360, y: 50, name: 'Readers', sub: s.open ? '120 orders/h' : 'turned away', tone: s.open ? 'plain' : 'bad' },
      { id: 'l', kind: 'db', x: 90, y: 176, name: 'Orders', sub: rott ? 'gone' : s.open ? num(s.live) : 'being rebuilt', off: rott, tone: rott ? 'bad' : s.open ? 'ok' : 'warn' }, disk('bl', 205, here, rott),
      { id: 'r', kind: 'db', x: 530, y: 176, name: rott ? 'Orders' : p.name, sub: rott ? (s.open ? num(s.live) : 'being rebuilt') : p.live ? 'copies every order' : c.site === 'cold' ? 'switched off' : 'not ordered yet', tone: rott ? (s.open ? 'ok' : 'warn') : p.live ? 'info' : 'dim' }, disk('br', 650, away),
    ],
    links: [
      { from: 'u', to: 'l', flow: s.open && !rott ? 1.4 : 0, cut: !s.open && !rott, tone: rott ? 'dim' : undefined }, { from: 'u', to: 'r', flow: s.open && rott ? 1.4 : 0, cut: !s.open && rott, tone: rott ? undefined : 'dim', dash: !rott },
    ],
    grids: s.b.length ? [{ id: 'b', x: 36, y: 292, cols: KEEP, size: 27, title: 'Backups, newest on the right. ✓ loaded and worked, ? never tried, ✕ would not load', cells: s.b.map(b => ({ ...mark[b.seen], solid: b.seen !== '?' })) }] : [],
    texts: s.b.length ? [] : [{ id: 'nb', x: 36, y: 304, t: 'No backups exist.', tone: 'bad', size: 'md' }],
    tables: [{ id: 'plan', x: 36, y: 354, w: 330, title: s.stages.length ? (now < 0 ? 'How the shop came back' : 'Getting the shop back') : 'If Leeds flooded now', cols: ['Step', 'Takes', 'Left'], rows: stages.map(x => [x.n, hrs(x.h), s.stages.length ? (x.left ? hrs(x.left) : 'done') : '']), marks: now >= 0 && s.stages.length ? { [now]: 'warn' } : {} }],
    bars: [{ id: 'cost', x: 420, y: 354, w: 270, max: 6000, title: `£${num(bill(c))} a month`, items: [{ name: 'Standby', v: k.site }, { name: 'Backups', v: k.backup }, { name: 'Practice', v: k.drill }].map(i => ({ ...i, text: '£' + num(i.v), tone: 'plain' as Tone })) }],
  }
}
const lab: Lab<S, C> = {
  dt: DT, unit: 'h', ms: 130,
  cfg: { site: 'cold', place: 'same', every: 24, drill: 0 },
  controls: [
    { id: 'site', label: 'Standby in Rotterdam', kind: 'choice', options: Object.entries(SITES).map(([value, s]) => ({ value, label: s.name })) },
    { id: 'place', label: 'Keep backups in', kind: 'choice', options: [{ value: 'same', label: 'Leeds' }, { value: 'away', label: 'Rotterdam' }] },
    { id: 'every', label: 'Back up every', kind: 'number', min: 1, max: 24, unit: 'h' },
    { id: 'drill', label: 'Practise a restore every', kind: 'number', min: 0, max: 14, unit: 'days', note: '0 means never' },
  ],
  init: c => ({ now: 0, live: OLD, open: true, moved: false, rot: false, b: [{ at: -DT, upto: OLD, good: true, away: c.place === 'away', seen: '?' }], stages: [], ev: [], test: null, drilled: 0, found: 0, took: PER_HOUR * DT }),
  step, view,
  actions: [
    { id: 'flood', label: 'Flood Leeds', tone: 'bad', when: s => s.open && !s.moved, run: (s, c, r) => strike(s, c, 'flood', r) },
    { id: 'wipe', label: 'Run a script that deletes every order', tone: 'bad', when: s => s.open, run: (s, c, r) => strike(s, c, 'wipe', r) },
    { id: 'rot', label: 'Break the backup job, quietly', tone: 'bad', when: s => !s.rot, run: s => { s.rot = true } },
    { id: 'try', label: 'Practise a restore now', tone: 'ok', when: s => s.open && !s.test && arrived(s).length > 0, run: drill },
  ],
  say: (s, c) => {
    const e = last(s)
    if (!s.open) return `${s.stages.find(x => x.left > 0)?.n ?? 'Reopening'}. The shop has been closed for ${hrs(e!.down)}.${e!.dud ? ' The newest backup didn’t load.' : ''}`
    if (e && s.now - e.end < 12) return `Open again after ${hrs(e.down)}. ${num(e.lost)} orders are gone for good.`
    if (s.test) return 'Theo is loading the newest backup on a spare machine, to see if it works.'
    if (s.rot) return 'Backups still arrive on time. Something is wrong with them, and nobody has looked.'
    return `The shop is open. ${c.place === 'same' && !s.moved ? 'The backups sit in the same building as the database.' : 'A new backup leaves the building ' + (c.every === 1 ? 'every hour.' : `every ${c.every} hours.`)}`
  },
  readouts: (s, c) => { const e = last(s), ok = s.b.findLast(b => b.seen === 'ok'); return [
    { name: 'Closed for', value: e ? hrs(e.down) : 'Not yet', tone: e && !e.done ? 'bad' : 'plain' }, { name: 'Orders lost', value: e ? num(e.lost) : 'None', tone: e?.lost ? 'bad' : 'plain' },
    { name: 'Orders turned away', value: num(e?.away ?? 0) }, { name: 'Last proven backup', value: ok ? `${hrs(s.now - ok.at)} old` : 'None', tone: ok ? 'ok' : 'warn' }, { name: 'Cost a month', value: '£' + num(bill(c)) },
  ] },
  charts: [
    { title: 'Orders you’d lose if it happened now', floor: 500, series: [{ name: 'Flood', get: (s, c) => risk(s, c, 'flood') }, { name: 'Bad script', get: (s, c) => risk(s, c, 'wipe') }] },
    { title: 'Orders taken an hour', floor: 150, series: [{ name: 'Orders', get: s => s.took / DT }] },
  ],
  missions: {
    explore: {
      title: 'Find out what a backup is worth', say: 'Inkwell backs up every night. A backup only holds what existed when it was made, so **the loss grows all day** until the next one. Watch the first chart, then put the backup to work.',
      setup: { cfg: { place: 'away' } },
      tasks: [{ text: 'Keep the loss from a bad script under 400 orders for 10 hours', done: h => h.held(20, (s, c) => s.open && risk(s, c, 'wipe') < 400) }, { text: 'Practise a restore and prove a backup works', done: h => h.ever(s => s.b.some(b => b.seen === 'ok')) }, { text: 'Delete every order and get the shop open again', done: h => h.used('wipe') > 0 && h.ever(s => s.ev.some(e => e.kind === 'wipe' && e.done)) }],
      hints: ['Press play. The line climbs by about 120 orders an hour and drops when a backup arrives.', 'Set Back up every to 2 hours.', 'Practise a restore takes six hours to finish. So does the real thing.'],
      learned: 'How much you may lose is the **recovery point objective**, or RPO. Backup frequency sets it. How long you may be closed is the **recovery time objective**, or RTO. What’s ready and waiting sets that.',
      solve: [['set', { every: 2 }], ['do', 'try'], ['wait', 24], ['do', 'wipe'], ['wait', 24]],
    },
    simulate: {
      title: 'Meet the promise for the least money', say: 'Mara can live with this after a flood: **open within 12 hours, fewer than 480 orders lost**. She’ll pay up to £1,200 a month. Choose the plan, let half a day pass, then flood Leeds.',
      tasks: [{ text: 'Flood Leeds with a plan that costs £1,200 or less', done: h => h.ever((s, c) => s.ev.some(e => e.kind === 'flood') && bill(c) <= 1200) }, { text: 'Open again within 12 hours', done: h => h.s.ev.some(e => e.kind === 'flood' && e.done && e.down <= 12) }, { text: 'Lose fewer than 480 orders, on that budget', done: h => bill(h.c) <= 1200 && h.s.ev.some(e => e.kind === 'flood' && e.done && e.lost < 480) }],
      hints: ['Where are the backups when Leeds floods? You can drag the timeline back and try again.', 'With nothing waiting, setting up machines takes 12 hours before you load anything.', 'A cold site, backups kept in Rotterdam, one every 3 hours.'],
      learned: 'Work backwards from the promise. The time you may be closed picks the kind of site, and the orders you may lose pick the backup interval. Anything beyond that is money for comfort.',
      solve: [['set', { place: 'away' }], ['set', { every: 3 }], ['wait', 28], ['do', 'flood'], ['wait', 26]],
    },
    break: {
      title: 'Trust a backup nobody has tried', say: 'Backups run every 6 hours and are kept in Rotterdam. On paper that’s a loss of a few hours at most. Now **break the job quietly**, as a changed password or a new database version does, and let a day go by.',
      setup: { cfg: { place: 'away', every: 6 }, script: [['wait', 30]] },
      tasks: [{ text: 'Let four bad backups arrive without anyone noticing', done: h => h.ever(s => s.rot && s.b.filter(b => !b.good && b.seen === '?').length >= 4) }, { text: 'Flood Leeds and find a backup that won’t load', done: h => h.ever(s => s.ev.some(e => e.dud)) }, { text: 'Lose more than 2,500 orders', done: h => h.ever(s => s.ev.some(e => e.done && e.lost > 2500)) }],
      hints: ['After you break the job, new squares still turn up on time. Each is marked with a question mark.', 'Wait 24 hours or so, then flood Leeds.', 'The restore runs for six hours before anyone learns the file is no good. Keep playing.'],
      learned: 'The job ran, the files arrived and the graph was green. Only loading one would have told the truth. **An untested backup is a hope**, and you find out on the worst day.',
      solve: [['do', 'rot'], ['wait', 50], ['do', 'flood'], ['wait', 50]],
    },
    fix: {
      title: 'Survive a flood and a mistake', say: 'Theo bought the best: a **hot site** that copies every order within a minute. Delete the orders first and see what the copy does. Then build a plan that handles a bad script, a quiet failure and a flood.',
      setup: { cfg: { site: 'hot', place: 'same', every: 24 }, script: [['wait', 24]] },
      tasks: [{ text: 'Run the bad script and lose fewer than 360 orders', done: h => h.s.ev.some(e => e.kind === 'wipe' && e.done && e.lost < 360) }, { text: 'Break the backup job and have a practice run catch it', done: h => h.used('rot') > 0 && h.s.found > 0 }, { text: 'Flood Leeds and reopen within 2 hours', done: h => h.s.ev.some(e => e.kind === 'flood' && e.done && e.down <= 2) }],
      hints: ['The live copy obeys the delete too. Only a backup from before the mistake helps.', 'Back up every 2 hours, and practise a restore every day.', 'Give a new setting time to work: let a backup arrive before you run the script.'],
      learned: 'A live copy protects you from losing a building. A backup protects you from losing an argument with your own script. You need both, and a practised restore is what makes the second one real.',
      solve: [['set', { every: 2 }], ['set', { place: 'away' }], ['set', { drill: 1 }], ['do', 'rot'], ['wait', 50], ['do', 'wipe'], ['wait', 20], ['do', 'flood'], ['wait', 8]],
    },
  },
  prove: {
    title: 'Write Inkwell’s recovery plan', say: 'Mara has signed a promise: after a flood, **open within 4 hours with at most 60 orders lost**. After a mistake, lose 3 hours of orders at most, even if the backup job broke days before. The budget is **£4,000 a month**.',
    start: { site: 'cold', place: 'same', every: 24, drill: 0 },
    hints: ['Four hours rules out any plan that loads a backup first.', 'A flood and a mistake need different protection. The tests try both.', 'Hot costs £6,000. See what a warm site leaves in the budget for backups and practice.'],
    checks: c => {
      const after = (ticks: number, script: [number, string][], seed: number) => run(lab, c, ticks, script, seed).at(-1)!.s.ev.at(-1)!
      const flood = [1, 2, 3].map(k => after(100 + k * 5, [[40 + k * 5, 'flood']], k)), bad = [1, 2, 3].map(k => after(90 + k * 7, [[45 + k * 7, 'wipe']], k))
      const quiet = [after(275, [[20, 'rot'], [230, 'wipe']], 1), after(345, [[90, 'rot'], [300, 'wipe']], 2)]
      const m = (l: Event[], f: 'lost' | 'down') => Math.max(...l.map(e => e.done ? e[f] : 99999)), t = m(flood, 'down')
      return [
        { name: 'Leeds floods: time', pass: t <= 4, got: t > 9999 ? 'The shop was still closed after 30 hours' : `Open again after ${hrs(t)}`, want: '4 hours at most' },
        { name: 'Leeds floods: orders', pass: m(flood, 'lost') <= 60, got: `${num(m(flood, 'lost'))} orders lost`, want: '60 at most' },
        { name: 'A script deletes every order', pass: m(bad, 'lost') <= 400, got: `${num(m(bad, 'lost'))} orders lost`, want: '400 at most, about 3 hours' },
        { name: 'The same, 4 days after backups broke', pass: m(quiet, 'lost') <= 400, got: `${num(m(quiet, 'lost'))} orders lost`, want: '400 at most' },
        { name: 'Cost', pass: bill(c) <= 4000, got: `£${num(bill(c))} a month`, want: '£4,000 at most' },
      ]
    },
    answer: { site: 'warm', place: 'away', every: 2, drill: 3 },
    wrong: [{ site: 'hot', place: 'away', every: 2, drill: 3 }, { site: 'warm', place: 'away', every: 2, drill: 0 }, { site: 'warm', place: 'away', every: 12, drill: 3 }, { site: 'cold', place: 'away', every: 1, drill: 1 }],
    questions: [
      { kind: 'number', ask: 'A clinic books 40 appointments an hour and backs up every 6 hours. A backup takes an hour to arrive. How many bookings could one bad delete cost, at worst?', unit: 'bookings', answer: 280, within: 0, right: 'Right. The newest finished backup can be 6 + 1 = 7 hours old, and 7 × 40 is 280.', wrong: 'Ask how old the newest finished backup can be: the interval plus the time it takes to arrive.' },
      { kind: 'choice', ask: 'A tax office may be closed for two days after a disaster, but may not lose a single filing. What does it need most?', options: [{ text: 'A hot site, ready in minutes', why: 'It would reopen quickly, which nobody asked for. A copy that lags a little can still lose the last filings.' }, { text: 'Every filing written in two places before it’s confirmed', right: true, why: 'Yes. No loss means the second copy exists before anyone says “received”. A slow reopening is fine here.' }, { text: 'A cold site with nightly backups', why: 'Two days is enough time, but a night’s backup leaves up to a day of filings behind.' }] },
      { kind: 'choice', ask: 'A bug has been writing wrong prices for three days. You keep a live copy and 24 hourly backups. Why are you stuck?', options: [{ text: 'Every backup you kept was made after the bug started', right: true, why: 'Yes. How far back you keep matters as much as how often you copy. Keep some daily and weekly ones too.' }, { text: 'The live copy is too slow', why: 'It kept up perfectly, wrong prices included.' }, { text: 'Hourly is too rare', why: 'More frequent copies would fill the same short window with more wrong prices.' }] },
      { kind: 'order', ask: 'Leeds is gone and there’s a cold site. Put the recovery in order.', items: ['Decide that Leeds isn’t coming back today', 'Switch on the machines in Rotterdam', 'Load the newest backup and check it', 'Point readers at Rotterdam'], right: 'Right. Readers come last, once there’s something true to show them.', wrong: 'Sending readers over before the data is loaded gives them an empty shop.' },
    ],
    model: 'We promise to reopen within 4 hours of losing Leeds, with at most 60 orders lost. **A warm site in Rotterdam** receives every order within about a minute and takes roughly an hour to grow.\n\nA live copy repeats our mistakes, so we also back up every 2 hours, to Rotterdam. Every third day somebody loads the newest backup on a spare machine and counts the orders.\n\nThis costs about £3,800 a month. A hot site would save an hour and cost £3,500 more, which we don’t need yet. **We watch the age of the last backup we have loaded**, never the age of the last one we made.',
    checklist: ['Gives a time and an amount of data, each with a number', 'Handles losing a building and losing data as two problems', 'Says when a restore is practised, and by whom', 'Admits what the plan won’t cover'],
    compare: { head: ['Plan', 'Good for', 'Watch out for'], rows: [['Backups only', 'Mistakes; systems that may be closed for a day', 'You need machines before you can load anything'], ['Cold site', 'Being closed for hours', 'Everything still waits for the restore'], ['Warm site', 'Reopening in about an hour', 'It’s small until you grow it, so practise that too'], ['Hot site', 'Reopening in minutes', 'Double the bill, and mistakes are copied at once']] },
  },
}
export default lab
