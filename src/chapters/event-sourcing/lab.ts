import { num, rng, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// A points account is a list of events. The balance isn't stored; it's worked out by applying a rule to each event in turn.
// The first third of the events are in an older format that recorded books, not points (10 points a book).
// A snapshot is a balance saved after every N events. It was worked out by whatever rules were in force when it was made,
// and each one starts from the one before. Loading takes the last snapshot, then applies today's rules to what follows.
// Costs: 1 ms to fetch a snapshot, 0.05 ms to fetch and apply an event. Moving the snapshot spacing re-cuts the same chain.
type C = { who: string; every: number; ret: string; old: string; fix: string; mute: boolean }
interface Ev { k: 'E' | 'S' | 'R' | 'C'; v: number; old?: boolean }
interface S { more: Ev[]; eras: [from: number, ret: string, old: string][]; at: number; mail: number }
const make = (n: number, seed: number): Ev[] => { const r = rng(seed); let bal = 0; return Array.from({ length: n }, (_, i) => { const old = i < n / 3, x = r(); if (bal >= 80 && x < 0.3) { bal -= 50; return { k: 'S', v: 50 } } if (i > 3 && bal > 40 && x > 0.82) { bal -= 10; return { k: 'R', v: 10 } } const v = 10 * (1 + Math.floor(r() * 3)); bal += v; return { k: 'E', v, old } }) }
const BASE: Record<string, Ev[]> = { reader: make(48, 11), school: make(4780, 5), a: make(300, 21), b: make(300, 22), c: make(300, 23) }
const NAME: Record<string, string> = { E: 'Earned', S: 'Spent', R: 'Returned', C: 'Corrected' }
const all = (s: S, c: C) => s.more.length ? [...BASE[c.who], ...s.more] : BASE[c.who]
/** What one event does to the balance under a set of rules. */
const effect = (e: Ev, ret: string, old: string) => e.k === 'E' ? (e.old && old === 'skip' ? 0 : e.v) : e.k === 'S' ? -e.v : e.k === 'C' ? e.v : ret === 'sub' ? -e.v : ret === 'add' ? e.v : 0
const hand = (e: Ev) => e.k === 'C' ? 0 : effect(e, 'sub', 'convert')
const prefix = (ev: Ev[], f: (e: Ev, i: number) => number) => { const p = [0]; ev.forEach((e, i) => p.push(p[i] + f(e, i))); return p }
/** Everything the picture and the tests need: the balance after each event as the code sees it, and as it should be. */
function books(s: S, c: C) {
  const ev = all(s, c), era = (i: number) => { let x = s.eras[0]; for (const e of s.eras) if (e[0] <= i) x = e; return x }
  const saved = prefix(ev, (e, i) => effect(e, era(i)[1], era(i)[2])), now = prefix(ev, e => effect(e, c.ret, c.old)), truth = prefix(ev, hand)
  const snap = (k: number) => c.every ? Math.floor(k / c.every) * c.every : 0
  const load = (k: number) => { const j = snap(k); return j ? saved[j] + now[k] - now[j] : now[k] }
  return { ev, truth, load, snap, n: ev.length }
}
const cost = (events: number, snap: boolean) => (snap ? 1 : 0) + events * 0.05
const slowest = (c: C, n: number) => c.every && c.every <= n ? cost(c.every, true) : cost(n, false)
const kept = (c: C, n: number) => c.every ? Math.floor(n / c.every) : 0
const off = (s: S, c: C) => { const b = books(s, c); return b.load(b.n) - b.truth[b.n] }
const pastOk = (s: S, c: C) => { const b = books(s, c); return b.truth.every((t, k) => b.load(k) === t) }
const spot = (s: S, n: number) => Math.min(s.at || n, n)
const parts = (s: S, c: C) => { const b = books(s, c); return b.truth.findIndex((t, k) => b.load(k) !== t) }
const add = (s: S, c: C, e: Ev) => { const n = all(s, c).length, x = s.eras[s.eras.length - 1]; if (x[1] !== c.ret || x[2] !== c.old) s.eras.push([n, c.ret, c.old]); s.more = [...s.more, e]; s.at = 0 }
function repair(s: S, c: C) {
  if (c.fix === 'correct') { const d = -off(s, c); s.mail = 0; if (d) add(s, c, { k: 'C', v: d }) }
  else { s.eras = [[0, c.ret, c.old]]; s.mail = c.mute ? 0 : all(s, c).length; s.at = 0 }
}
const label = (e: Ev, c: C) => e.k === 'R' ? 'r ' + e.v : e.k === 'C' ? (e.v > 0 ? 'c+' : 'c') + e.v : e.k === 'S' ? '-' + e.v : e.old && c.old !== 'rewrite' ? e.v / 10 + ' bk' : '+' + e.v
const reads = (e: Ev, c: C) => e.k === 'E' ? (e.old ? (c.old === 'skip' ? 'finds no points, counts 0' : c.old === 'convert' ? `turns ${e.v / 10} books into ${e.v}` : `was rewritten as +${e.v}`) : `adds ${e.v}`) : e.k === 'S' ? `takes ${e.v}` : e.k === 'C' ? `applies ${e.v}` : c.ret === 'sub' ? `takes ${e.v}` : c.ret === 'add' ? `adds ${e.v}` : 'does nothing'

function view(s: S, c: C): Scene {
  const b = books(s, c), at = spot(s, b.n), j = b.snap(at), big = b.n > 200, per = big ? 75 : 1, shown = big ? 64 : Math.min(b.n, 64), first = big ? 0 : b.n - shown
  const cells: SCell[] = Array.from({ length: shown }, (_, x) => {
    const i = first + x * per, end = Math.min(b.n, i + per), e = b.ev[i], here = at > i && at <= end, saved = c.every > 0 && Math.floor(end / c.every) > Math.floor(i / c.every)
    const tone: Tone = i >= at ? 'dim' : end > j ? 'info' : 'plain'
    return { t: big ? String(end) : label(e, c), act: `at:${end}`, solid: here, tone: here ? 'info' : saved && i < at ? 'ok' : e.k === 'C' ? 'warn' : tone }
  })
  const e = b.ev[at - 1], bal = b.load(at), right = b.truth[at], step = big ? 75 : 1, pts = (f: (k: number) => number): [number, number][] => { const o: [number, number][] = []; for (let k = 0; k <= b.n; k += step) o.push([k, Math.max(0, f(k))]); return o }
  const top = Math.max(100, ...pts(b.load).map(p => p[1]), ...pts(k => b.truth[k]).map(p => p[1]))
  const low = b.truth.some((_, k) => b.load(k) < 0)
  return {
    h: 540,
    grids: [{ id: 'ev', x: 40, y: 34, cols: 16, wide: 40, size: 30, title: big ? 'The school’s 4,780 events, 75 to a square. Click to go back to a moment.' : `Reader 88’s events, oldest first. Click one to see the balance at that moment.`, cells }],
    texts: [{ id: 'key', x: 40, y: 174, t: 'Blue: read for this balance. Green: snapshot saved here.' + (big ? '' : ' “2 bk”: old format, books. “r 10”: a return.') }],
    tables: [
      { id: 'one', x: 40, y: 212, w: 300, title: `Event ${num(at)} of ${num(b.n)}`, cols: ['Part', 'Value'], rows: [['type', NAME[e.k]], ['data', e.k === 'E' && e.old && c.old !== 'rewrite' ? `books: ${e.v / 10}` : `points: ${e.v}`], ['our code', reads(e, c)]] },
      { id: 'sum', x: 370, y: 212, w: 310, title: 'How the balance was worked out', cols: ['Step', 'Result'], rows: [['Start from', j ? `snapshot at ${num(j)}: ${num(bal - (b.load(at) - savedAt(b, j)))}` : 'nothing: 0'], ['Then read', `${num(at - j)} events`], ['Balance', num(bal)], ['By hand', num(right)]], marks: { '2': bal === right ? 'ok' : 'bad' } },
    ],
    plots: [{ id: 'p', x: 76, y: 366, w: 600, h: 130, title: 'Balance after each event' + (low ? ', drawn at 0 when below it' : ''), xlabel: 'event', xmax: b.n, ymax: top, at, series: parts(s, c) < 0 ? [{ name: 'Our code', pts: pts(b.load), tone: 'info' }] : [{ name: 'By hand', pts: pts(k => b.truth[k]), tone: 'ok' }, { name: 'Our code', pts: pts(b.load), tone: 'bad', dash: true }] }],
  }
}
const savedAt = (b: ReturnType<typeof books>, j: number) => b.load(j)

const lab: Lab<S, C> = {
  still: true,
  cfg: { who: 'reader', every: 20, ret: 'sub', old: 'convert', fix: 'replay', mute: false },
  controls: [
    { id: 'who', label: 'Account', kind: 'choice', options: [{ value: 'reader', label: 'Reader 88, 48 events' }, { value: 'school', label: 'A school, 4,780 events' }] },
    { id: 'every', label: 'Save a snapshot every', kind: 'number', min: 0, max: 500, step: 10, unit: 'events', note: '0 means never' },
    { id: 'ret', label: 'When a book is returned, our code will', kind: 'choice', options: [{ value: 'sub', label: 'Take the points back' }, { value: 'add', label: 'Add the points' }, { value: 'skip', label: 'Do nothing' }] },
    { id: 'old', label: 'Events in the old format', kind: 'choice', options: [{ value: 'skip', label: 'Count as 0 points' }, { value: 'convert', label: 'Convert as they are read' }, { value: 'rewrite', label: 'Rewrite them in the store' }] },
    { id: 'fix', label: 'Repair old balances by', kind: 'choice', options: [{ value: 'correct', label: 'Writing a correction event' }, { value: 'replay', label: 'Replaying into new snapshots' }] },
    { id: 'mute', label: 'Send no emails while replaying', kind: 'toggle', when: c => c.fix === 'replay', note: 'Every event normally emails the reader' },
  ],
  init: c => ({ more: [], eras: [[0, c.ret, c.old]], at: 0, mail: 0 }),
  actions: [
    { id: 'buy', label: 'Buy a book: +10', when: s => s.more.length < 16, run: (s, c) => add(s, c, { k: 'E', v: 10 }) },
    { id: 'return', label: 'Return a book', when: s => s.more.length < 16, run: (s, c) => add(s, c, { k: 'R', v: 10 }) },
    { id: 'repair', label: 'Run the repair', tone: 'ok', run: repair },
    { id: 'now', label: 'Back to today', when: s => s.at > 0, run: s => { s.at = 0 } },
    { id: 'at', label: 'Go to a moment', hidden: true, run: (s, c, _r, a) => { const n = all(s, c).length; s.at = +a >= n ? 0 : +a } },
  ],
  view,
  say: (s, c) => {
    const b = books(s, c), at = spot(s, b.n), d = b.load(at) - b.truth[at], j = b.snap(at)
    if (s.mail) return `The replay emailed the reader ${num(s.mail)} times, once for each old event.`
    if (d) return j && b.load(j) !== b.truth[j] ? `The snapshot at event ${num(j)} was already wrong, so the balance is ${num(Math.abs(d))} points too ${d > 0 ? 'high' : 'low'}.` : `The balance is ${num(Math.abs(d))} points too ${d > 0 ? 'high' : 'low'}. The events are right; the code reading them isn’t.`
    if (!pastOk(s, c)) return 'This balance is right, but there are other moments when the same account is wrong. Look where the lines part.'
    return j ? `Our code started from the snapshot at event ${num(j)} and read ${num(at - j)} more.` : `Our code read all ${num(at)} events to work out one number.`
  },
  readouts: (s, c) => { const b = books(s, c), at = spot(s, b.n), j = b.snap(at), d = b.load(at) - b.truth[at]; return [{ name: 'Balance shown', value: num(b.load(at)), tone: d ? 'bad' : 'ok' }, { name: 'Events read', value: num(at - j) }, { name: 'Slowest load', value: `${num(slowest(c, b.n), 1)} ms`, tone: slowest(c, b.n) > 10 ? 'bad' : 'ok' }, { name: 'Snapshots kept', value: num(kept(c, b.n)) }, { name: 'Emails sent again', value: num(s.mail), tone: s.mail ? 'bad' : 'ok' }] },
  missions: {
    explore: {
      title: 'Ask how it got here', say: 'Reader 88 asks why she has the points she has. The shop no longer keeps only the number. It keeps **every event**, and works the number out. Walk through her history.',
      tasks: [{ text: 'Go back to the first moment the balance passed 100', done: h => { const b = books(h.s, h.c), k = b.truth.findIndex(t => t > 100); return h.s.at === k } }, { text: 'Return a book and see a new event, with the old ones unchanged', done: h => h.used('return') > 0 }, { text: 'Work out today’s balance with no snapshots', done: h => h.c.every === 0 && h.s.at === 0 }],
      hints: ['The graph shows the balance after each event. The dashed line marks where you are.', 'Click squares in the first row and watch Balance in the table.', 'Set the snapshot spacing to 0 to make the code read everything.'],
      learned: 'The events are the truth and the balance is only a result. You can ask for the result at any moment, and you can always say why.',
      solve: [['do', 'at', '4'], ['do', 'at', '5'], ['do', 'at', '6'], ['do', 'at', '7'], ['do', 'at', '8'], ['do', 'at', '9'], ['do', 'at', '10'], ['do', 'now'], ['do', 'return'], ['set', { every: 0 }]],
    },
    simulate: {
      title: 'Load a very long history quickly', say: 'A school has bought from Inkwell for years. Its **4,780 events** take 239 ms to read, on every page. Snapshots help, but each one is a saved copy to store and look after. Load any moment in **10 ms** with **40 snapshots or fewer**.',
      setup: { cfg: { who: 'school', every: 0 } },
      tasks: [{ text: 'Bring the slowest load under 100 ms', done: h => h.c.who === 'school' && slowest(h.c, 4780) < 100 }, { text: 'Bring it to 10 ms or less', done: h => h.c.who === 'school' && slowest(h.c, 4780) <= 10 }, { text: 'Do that with 40 snapshots or fewer', done: h => h.c.who === 'school' && slowest(h.c, 4780) <= 10 && kept(h.c, 4780) <= 40 }],
      hints: ['The slowest load happens right before a new snapshot is due.', 'Fetching a snapshot takes 1 ms, which leaves 9 ms for events at 0.05 ms each.', '9 ÷ 0.05 is 180 events. Forty snapshots over 4,780 events means about 120 between them.'],
      learned: 'A snapshot puts a ceiling on the reading, however long the history gets. It’s a shortcut, and you can delete it at any time and make it again.',
      solve: [['set', { every: 500 }], ['set', { every: 100 }], ['set', { every: 150 }]],
    },
    break: {
      title: 'Fix the bug and still be wrong', say: 'A change went out with one wrong line: a returned book now **adds** points. Nobody noticed for months. Make it worse, find where it began, then correct the rule and look at the balance.',
      setup: { cfg: { ret: 'add', every: 20 } },
      tasks: [{ text: 'Get today’s balance at least 40 points further out', done: h => h.ever((s, c) => Math.abs(off(s, c)) >= Math.abs(off(h.frames[0].s, h.frames[0].c)) + 40) }, { text: 'Click the first event after which our code is wrong', done: h => h.ever((s, c) => c.ret === 'add' && s.at > 0 && s.at === parts(s, c)) }, { text: 'Correct the rule, and find today’s balance still wrong', done: h => h.c.ret === 'sub' && h.s.at === 0 && off(h.s, h.c) !== 0 }],
      hints: ['Each return is out by 20: ten points added that should have been taken.', 'Look at the graph for the place where the two lines part. It’s the first “r”.', 'Set the rule to “Take the points back” and go back to today. Then read the first line of the table on the right.'],
      learned: 'The new code is right, but it starts from a balance that the old code saved. Everything **derived** from the events by bad code has to be derived again.',
      solve: [['do', 'return'], ['do', 'return'], ['do', 'at', '22'], ['do', 'at', '24'], ['do', 'now'], ['set', { ret: 'sub' }]],
    },
    fix: {
      title: 'Repair the past without touching it', say: 'Two faults this time. Returns add points, and the newest code **can’t read the old format**, so it counts those events as nothing. Put the balance right today, then on every day before it.',
      setup: { cfg: { ret: 'add', old: 'skip', every: 20, fix: 'correct' } },
      tasks: [{ text: 'Show the right balance today', done: h => h.used('repair') > 0 && !off(h.s, h.c) }, { text: 'Be right at every moment in the past, with every event as it was first written', done: h => pastOk(h.s, h.c) && h.c.old !== 'rewrite' }, { text: 'Do that without sending one old email', done: h => pastOk(h.s, h.c) && h.c.old !== 'rewrite' && h.used('repair') > 0 && h.s.mail === 0 }],
      hints: ['A correction event is quick. Try it, then look at the graph.', 'Correct both rules first. Then the snapshots need making again from the events. Use Undo to take back a correction you don’t need.', 'Set old events to “Convert as they are read”, choose replaying, turn emails off for it and run the repair.'],
      learned: 'The events were right all along, so replaying them with corrected code repairs every balance that ever was. Keep the outside world out of a replay: no emails, no payments.',
      solve: [['set', { ret: 'sub' }], ['set', { old: 'convert' }], ['set', { fix: 'replay' }], ['set', { mute: true }], ['do', 'repair']],
    },
  },
  prove: {
    title: 'Repair every account at Inkwell', say: 'The bad code ran on every account, with snapshots every 20 events. Choose the rules, the repair and the snapshot spacing. The tests run your repair on **three accounts of 300 events**, and time the school’s 4,780.',
    start: { ret: 'add', old: 'skip', every: 20, fix: 'correct', mute: false }, hints: ['Both rules need attention before any repair makes sense.', 'Ask what each repair does to last March’s balance.', 'The school’s account must load in 10 ms with 40 snapshots at most.'],
    checks: c => {
      const done = ['a', 'b', 'c'].map(who => { const x = { ...c, who }, s: S = { more: [], eras: [[0, 'add', 'skip']], at: 0, mail: 0 }; repair(s, x); return { s, x, b: books(s, x) } })
      const today = Math.max(...done.map(d => Math.abs(off(d.s, d.x)))), past = done.reduce((n, d) => n + d.b.truth.filter((t, k) => d.b.load(k) !== t).length, 0), mail = done.reduce((n, d) => n + d.s.mail, 0), ms = slowest(c, 4780), snaps = kept(c, 4780)
      return [
        { name: 'Today’s balances', pass: !today, got: today ? `Out by up to ${num(today)} points` : 'All three are right', want: 'no difference' },
        { name: 'Every earlier moment', pass: !past, got: past ? `Wrong at ${num(past)} of 903 moments` : 'Right at every moment', want: 'none wrong' },
        { name: 'History', pass: c.old !== 'rewrite', got: c.old === 'rewrite' ? '300 old events were changed in the store' : 'No event was changed', want: 'events never change' },
        { name: 'Emails', pass: !mail, got: mail ? `${num(mail)} old emails went out again` : 'None sent', want: 'none' },
        { name: 'The school’s account', pass: ms <= 10 && snaps <= 40, got: `${num(ms, 1)} ms at worst, ${snaps} snapshots`, want: '10 ms, 40 snapshots' },
      ]
    },
    answer: { ret: 'sub', old: 'convert', every: 150, fix: 'replay', mute: true },
    wrong: [{ ret: 'sub', old: 'convert', every: 150, fix: 'correct', mute: true }, { ret: 'sub', old: 'convert', every: 150, fix: 'replay', mute: false }, { ret: 'sub', old: 'rewrite', every: 150, fix: 'replay', mute: true }, { ret: 'sub', old: 'convert', every: 0, fix: 'replay', mute: true }, { ret: 'sub', old: 'skip', every: 150, fix: 'replay', mute: true }],
    questions: [
      { kind: 'choice', ask: 'A clerk recorded a refund of £500 that should have been £50. The refund event is in the store. What do you do?', options: [{ text: 'Change the event to £50', why: 'Statements already sent would no longer match the history, and nobody could see that a mistake was made.' }, { text: 'Add an event that takes back £450, with the reason', right: true, why: 'Yes. Here the event itself was wrong, so replaying can’t help. A new event puts it right and leaves a trail.' }, { text: 'Replay all events', why: 'Replaying repairs bad code. It would read £500 again and give the same answer.' }] },
      { kind: 'number', ask: 'Reading an event takes 0.1 ms and fetching a snapshot takes 2 ms. You save one every 250 events. How long is the slowest load?', unit: 'ms', answer: 27, within: 0.1, right: 'Right. 2 ms for the snapshot and 250 × 0.1 = 25 ms for the events after it.', wrong: 'Add the snapshot fetch to the longest run of events after one.' },
      { kind: 'choice', ask: 'The warehouse wants a new report: how many days each book sat on a shelf, for the last three years. With event sourcing, what do you need?', options: [{ text: 'Nothing new. It can only cover the days from now on', why: 'That’s the case when only the latest stock number is kept.' }, { text: 'A new column on the stock table', why: 'A column starts empty. The past would still be missing.' }, { text: 'New code that reads the old arrival and sale events', right: true, why: 'Yes. The facts were kept, so a question nobody had thought of can still be answered.' }] },
      { kind: 'choice', ask: 'A reader asks you to erase her personal data. Her name and address are inside events that never change. Which plan fits best?', options: [{ text: 'Keep personal data elsewhere, and only her account number in the events', right: true, why: 'Yes. Delete her row and the events no longer say who she was. Encrypting her data with a key you can destroy is the other common way.' }, { text: 'Explain that events can’t be deleted', why: 'The law doesn’t bend for a storage design.' }, { text: 'Hide her from the search page', why: 'The data is still there, so nothing has been erased.' }] },
    ],
    model: 'We keep the points events and never change them. A balance is worked out from the last snapshot plus the events after it, at most 150.\n\nTo repair the damage we corrected the rule for returns and taught the code to convert the old format as it reads. Then we threw away every snapshot and replayed, with emails switched off.\n\nWe didn’t write correction events. They would have fixed today’s number and left every earlier one wrong. **We’d use one if the event itself were wrong.**\n\nThe price is more code, old formats to support for ever, and no quick way to ask a question across all accounts without building a separate view.',
    checklist: ['Says which record is the truth and which are copies', 'Says what happens to snapshots when the code changes', 'Keeps emails and payments out of a replay', 'Says how old event formats are read'],
    compare: { head: ['Way of keeping it', 'Good for', 'Watch out for'], rows: [['Only the latest value', 'Most tables in most systems', 'You can’t say how it got there'], ['Latest value plus an audit log', 'Showing who changed what', 'The two can disagree, and the log is never tested'], ['Events as the only truth', 'Money, stock, anything people dispute', 'Old formats, replays and slow questions across accounts']] },
  },
}
export default lab
