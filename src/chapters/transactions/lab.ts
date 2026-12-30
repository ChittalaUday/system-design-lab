import { num, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'
import { isOut, orders, play, type Db, type Level, type Out, type Result, type Step, type Tools, type Tx } from './engine.ts'

// Six pairs of transactions, each written as the shop would write them. The learner chooses who goes next. engine.ts does the rest.
// The state is only the order of moves, so changing a setting replays the same order under the new rules.
// all() runs every possible shuffle of the two programs and counts how they end.
type G = 'none' | 'lock' | 'check'
type Id = 'dirty' | 'repeat' | 'phantom' | 'last' | 'shift' | 'dead'
type C = { story: Id; db: Db; dirtyL: Level; repeatL: Level; phantomL: Level; lastL: Level; shiftL: Level; deadL: Level; lastG: G; shiftG: G; shiftM: G; sorted: boolean; retry: boolean }
interface S { story: string; moves: string }
const LEVELS: Level[] = ['ru', 'rc', 'rr', 'ser'], NAME: Record<Level, string> = { ru: 'read uncommitted', rc: 'read committed', rr: 'repeatable read', ser: 'serializable' }
const p2 = (v: unknown) => '£' + (Number(v) / 100).toFixed(2)
const val = (r: number | string | Out, f: (v: number) => Out) => (isOut(r) ? r : f(+r))
const commit: Step = { sql: 'COMMIT', run: db => db.commit() }
const list = (db: Tools, p: string, f: (v: (number | string)[]) => string): Out => { const r = db.scan(p); return Array.isArray(r) ? { t: f(r) } : r }
const buy = (g: G, id: string): Step[] => g === 'check'
  ? [{ sql: 'UPDATE left−1 WHERE left>0', run: (db, v) => { const r = db.write('left', n => (+n > 0 ? +n - 1 : undefined)); if ('t' in r) v.n = r.t === 'ok' ? 1 : 0; return 't' in r ? { t: v.n ? '1 row' : '0 rows' } : r } }, { sql: 'INSERT order', if: v => v.n === 1, run: db => db.write('order/' + id, () => 1) }, commit]
  : [{ sql: g === 'lock' ? 'SELECT left … FOR UPDATE' : 'SELECT left', run: (db, v) => val(g === 'lock' ? db.hold('left') : db.read('left'), n => { v.n = n; return { t: `${n} left` } }) }, { sql: 'UPDATE left = 0', if: v => +v.n > 0, run: db => db.write('left', () => 0) }, { sql: 'INSERT order', if: v => +v.n > 0, run: db => db.write('order/' + id, () => 1) }, commit]
/** MySQL won't let an UPDATE count rows of the table it is changing, so that choice isn't offered there. */
const guard = (c: C) => (c.db === 'mysql' ? c.shiftM : c.shiftG)
const leave = (g: G, me: string): Step[] => {
  const on = (r: (number | string)[]) => r.filter(x => x === 'on').length
  if (g === 'check') return [{ sql: 'UPDATE me off IF 2 are on', run: (db, v) => { const r = db.scan('shift/'); if (!Array.isArray(r)) return r; if (on(r) < 2) return { t: '0 rows' }; const w = db.write(me, () => 'off'); v.n = 2; return w } }, commit]
  const first: Step = g === 'lock' ? { sql: 'SELECT on … FOR UPDATE', run: (db, v) => { let n = 0; for (const k of ['shift/1', 'shift/2']) { const r = db.hold(k); if (isOut(r)) return r; if (r === 'on') n++ } v.n = n; return { t: `${n} on shift` } } } : { sql: 'SELECT who is on', run: (db, v) => { const r = db.scan('shift/'); if (!Array.isArray(r)) return r; v.n = on(r); return { t: `${v.n} on shift` } } }
  return [first, { sql: 'UPDATE me = off', if: v => +v.n > 1, run: db => db.write(me, () => 'off') }, commit]
}
const move = (from: string, to: string, sorted: boolean): Step[] => { const s: Step[] = [{ sql: `UPDATE ${from} − 1`, run: db => db.write(from, n => +n - 1) }, { sql: `UPDATE ${to} + 1`, run: db => db.write(to, n => +n + 1) }]; if (sorted && from > to) s.reverse(); return [...s, commit] }
interface Story { id: Id; name: string; who: [string, string]; start: Record<string, number | string>; make: (c: C) => [Step[], Step[]]; awkward: (c: C) => string; bad: (r: Result) => string; show: (k: string, v: number | string) => string }
const STORIES: Story[] = [
  { id: 'dirty', name: 'Dirty read: a price that’s taken back', who: ['Mara', 'Reader'], start: { price: 999 }, awkward: () => 'abbbaa',
    make: () => [[{ sql: 'UPDATE price = 1.49', run: db => db.write('price', () => 149) }, { sql: 'ROLLBACK', run: db => db.undo() }], [{ sql: 'SELECT price', run: (db, v) => val(db.read('price'), n => { v.p = n; return { t: p2(n) } }) }, { sql: 'INSERT order', run: (db, v) => db.write('order/1', () => v.p) }, commit]],
    bad: r => (r.rows['order/1'] === 149 ? 'An order was taken at £1.49, a price that never existed' : ''), show: (_k, v) => p2(v) },
  { id: 'repeat', name: 'Non-repeatable read: shown one price, charged another', who: ['Mara', 'Checkout'], start: { price: 999 }, awkward: () => 'baabb',
    make: () => [[{ sql: 'UPDATE price = 14.99', run: db => db.write('price', () => 1499) }, commit], [{ sql: 'SELECT price, show it', run: (db, v) => val(db.read('price'), n => { v.p = n; return { t: p2(n) } }) }, { sql: 'SELECT price, charge it', run: (db, v) => val(db.read('price'), n => { v.q = n; return { t: p2(n) } }) }, commit]],
    bad: r => { const v = r.tx[1].v; return r.tx[1].end === 'done' && v.p !== v.q ? `Shown ${p2(v.p)}, charged ${p2(v.q)}` : '' }, show: (_k, v) => p2(v) },
  { id: 'phantom', name: 'Phantom: an order appears in mid-report', who: ['Reader', 'Report'], start: { 'order/1': 1000, 'order/2': 1000, 'order/3': 1000 }, awkward: () => 'baabb',
    make: () => [[{ sql: 'INSERT order of £10', run: db => db.write('order/4', () => 1000) }, commit], [{ sql: 'SELECT count of orders', run: (db, v) => list(db, 'order/', r => { v.n = r.length; return `${r.length} orders` }) }, { sql: 'SELECT sum of orders', run: (db, v) => list(db, 'order/', r => { v.s = r.reduce<number>((a, b) => a + +b, 0); return p2(v.s) }) }, commit]],
    bad: r => { const v = r.tx[1].v; return r.tx[1].end === 'done' && +v.s !== +v.n * 1000 ? `The report says ${v.n} orders of £10 make ${p2(v.s)}` : '' }, show: (_k, v) => p2(v) },
  { id: 'last', name: 'Lost update: the last signed copy', who: ['Reader A', 'Reader B'], start: { left: 1 }, awkward: () => 'abababab',
    make: c => [buy(c.lastG, 'A'), buy(c.lastG, 'B')], bad: r => (r.rows['order/A'] && r.rows['order/B'] ? 'One signed copy, two orders' : ''), show: (_k, v) => String(v) },
  { id: 'shift', name: 'Write skew: both go home', who: ['Packer 1', 'Packer 2'], start: { 'shift/1': 'on', 'shift/2': 'on' }, awkward: () => 'ababab',
    make: c => [leave(guard(c), 'shift/1'), leave(guard(c), 'shift/2')], bad: r => (r.rows['shift/1'] === 'off' && r.rows['shift/2'] === 'off' ? 'Nobody is left on the Saturday shift' : ''), show: (_k, v) => String(v) },
  { id: 'dead', name: 'Deadlock: stock moved both ways', who: ['To Rotterdam', 'To Leeds'], start: { leeds: 5, rotterdam: 5 }, awkward: () => 'ababab',
    make: c => [move('leeds', 'rotterdam', c.sorted), move('rotterdam', 'leeds', c.sorted)], bad: r => (+r.rows.leeds + +r.rows.rotterdam !== 10 ? 'Copies have vanished' : ''), show: (_k, v) => String(v) },
]
const story = (c: C) => STORIES.find(s => s.id === c.story)!
const level = (c: C, id: Id = c.story) => c[(id + 'L') as 'lastL']
const at = (c: C, moves: string, finish = false) => { const s = story(c); return play(s.make(c), s.start, c.db, level(c), moves, c.retry, finish) }
const moves = (s: S, c: C) => (s.story === c.story ? s.moves : '')
interface Tally { n: number; bad: number; cancel: number; wait: number; lost: number }
const memo = new Map<string, Tally>()
/** Every shuffle there is, each run to the end. */
function all(c: C): Tally {
  const key = JSON.stringify([c.story, c.db, level(c), c.story === 'last' ? c.lastG : guard(c), c.sorted, c.retry]), hit = memo.get(key); if (hit) return hit
  const st = story(c), [a, b] = st.make(c), out = { n: 0, bad: 0, cancel: 0, wait: 0, lost: 0 }
  for (const m of orders(a.length, b.length)) { const r = at(c, m, true); out.n++; if (st.bad(r)) out.bad++; if (r.tx.some(t => t.cancels)) out.cancel++; if (r.tx.some(t => t.waited)) out.wait++; if (r.tx.some(t => t.end === 'cancelled')) out.lost++ }
  memo.set(key, out); return out
}
const over = (r: Result) => r.tx.every(t => t.end)
const saw = (s: S, c: C) => { const r = at(c, moves(s, c)); return { r, bad: over(r) ? story(c).bad(r) : '', cancelled: r.tx.some(t => t.cancels > 0) } }
const STATE: Record<string, string> = { done: 'committed', undone: 'rolled back', cancelled: 'cancelled' }

function view(s: S, c: C): Scene {
  const st = story(c), r = at(c, moves(s, c)), prog = st.make(c), n = all(c), ev = r.events.slice(-11), w = (k: number) => prog[k].length
  const head = (t: Tx, k: number) => `${st.who[k]}: ${t.end ? STATE[t.end] : t.wait ? 'waiting' : t.pc || t.tries > 1 ? (t.tries > 1 ? `try ${t.tries}` : 'active') : 'not started'}`
  const side = (k: number) => ({ id: 'p' + k, x: k ? 368 : 14, y: 34, w: 338, title: head(r.tx[k], k), act: k ? 'goB' : 'goA', cols: ['Step', 'Answer'], rows: prog[k].map((p, i) => [`${i === r.tx[k].pc && !r.tx[k].end ? '▸ ' : '  '}${p.sql}`, r.results[k][i] ?? '']),
    marks: Object.fromEntries(prog[k].flatMap((_, i) => { const x = r.results[k][i]; return x === 'cancelled' ? [[`${i}`, 'bad' as Tone]] : x === 'waiting…' ? [[`${i}`, 'warn' as Tone]] : i === r.tx[k].pc && !r.tx[k].end ? [[`${i}`, 'info' as Tone]] : x === 'committed' ? [[`${i}`, 'ok' as Tone]] : x === 'skipped' ? [[`${i}`, 'dim' as Tone]] : [] })) })
  const keys = Object.keys({ ...r.rows, ...Object.fromEntries(r.tx.flatMap(t => Object.keys(t.dirty).map(k => [k, 0]))) }).slice(0, 5)
  const busy = (k: string) => r.tx.filter(t => k in t.dirty).map(t => st.show(k, t.dirty[k]))[0] ?? '', locked = (k: string) => r.tx.filter(t => t.x.includes(k) || t.sh.some(x => x === k || (x.endsWith('/') && k.startsWith(x)))).map(t => 'AB'[t.id]).join(' ')
  const top = 34 + (Math.max(w(0), w(1)) + 1) * 23 + 26, bars: { name: string; v: number; text: string; tone: Tone }[] = [{ name: 'Go wrong', v: n.bad, text: `${n.bad} of ${n.n}`, tone: 'bad' }, { name: 'Cancel someone', v: n.cancel, text: `${n.cancel} of ${n.n}`, tone: 'warn' }, { name: 'Make someone wait', v: n.wait, text: `${n.wait} of ${n.n}`, tone: 'info' }]
  return {
    h: 520,
    tables: [side(0), side(1), { id: 'd', x: 440, y: top + 14, w: 266, title: 'In the database', cols: ['Row', 'Now', 'Unfinished', 'Lock'], rows: keys.map(k => [k, k in r.rows ? st.show(k, r.rows[k]) : '', busy(k), locked(k)]), marks: Object.fromEntries(keys.flatMap((k, i) => (busy(k) ? [[`${i},2`, 'warn' as Tone]] : []))) }],
    lanes: [{ id: 'l', x: 14, y: top - 10, w: 410, h: 510 - top, span: Math.max(11, ev.length + 0.5), actors: ['A', 'Database', 'B'], msgs: ev.map((e, i) => ({ from: e.who ? 2 : 0, to: 1, t0: i + 0.2, t1: i + 0.75, label: e.out.length > 16 ? (e.out.startsWith('cancelled') ? 'cancelled' : e.out) : e.out, tone: e.tone })) }],
    bars: [{ id: 'b', x: 440, y: Math.max(top + 14 + (keys.length + 1) * 23 + 34, 416), w: 266, title: `All ${n.n} ways to shuffle the steps`, max: n.n, items: bars }],
  }
}
const base: C = { story: 'repeat', db: 'pg', dirtyL: 'rc', repeatL: 'rc', phantomL: 'rc', lastL: 'rc', shiftL: 'rc', deadL: 'rc', lastG: 'none', shiftG: 'none', shiftM: 'none', sorted: false, retry: false }
const add = (s: S, c: C, m: string) => { if (s.story !== c.story) { s.story = c.story; s.moves = '' } s.moves = (s.moves + m).slice(0, 40) }
const ready = (k: 0 | 1) => (s: S, c: C) => { const t = at(c, moves(s, c)).tx[k]; return !t.end && !t.wait }
const go = (k: 0 | 1) => (s: S, c: C) => { if (ready(k)(s, c)) add(s, c, 'ab'[k]) }
/** How an order of moves would end under some settings, without touching the learner's. */
const tally = (c: C, d: Partial<C>) => all({ ...c, ...d })
const CODE = [{ value: 'none', label: 'Read, decide, then write' }, { value: 'lock', label: 'Lock the rows while reading them' }, { value: 'check', label: 'Put the check inside the UPDATE' }]
const lab: Lab<S, C> = {
  still: true, cfg: base,
  controls: [
    { id: 'story', label: 'Two transactions', kind: 'choice', options: STORIES.map(s => ({ value: s.id, label: s.name })) },
    ...STORIES.map(s => ({ id: s.id + 'L', label: 'Isolation level', kind: 'choice' as const, options: LEVELS.map(l => ({ value: l, label: NAME[l][0].toUpperCase() + NAME[l].slice(1) })), when: (c: C) => c.story === s.id })),
    { id: 'db', label: 'Database', kind: 'choice', options: [{ value: 'pg', label: 'PostgreSQL' }, { value: 'mysql', label: 'MySQL' }] },
    { id: 'lastG', label: 'In the code', kind: 'choice', options: CODE, when: c => c.story === 'last' },
    { id: 'shiftG', label: 'In the code', kind: 'choice', options: CODE, when: c => c.story === 'shift' && c.db === 'pg' },
    { id: 'shiftM', label: 'In the code', kind: 'choice', options: CODE.slice(0, 2), when: c => c.story === 'shift' && c.db === 'mysql' },
    { id: 'sorted', label: 'Always change Leeds first', kind: 'toggle', when: c => c.story === 'dead' },
    { id: 'retry', label: 'Run it again if it’s cancelled', kind: 'toggle' },
  ],
  init: c => ({ story: c.story, moves: '' }),
  actions: [
    { id: 'goA', label: 'Next step for A', when: ready(0), run: go(0) },
    { id: 'goB', label: 'Next step for B', when: ready(1), run: go(1) },
    { id: 'play', label: 'Play the awkward shuffle', tone: 'bad', run: (s, c) => { s.story = c.story; s.moves = story(c).awkward(c); for (let i = 0; i < 16; i++) { const t = at(c, s.moves).tx.find(t => !t.end && !t.wait); if (!t) break; s.moves += 'ab'[t.id] } } },
    { id: 'clear', label: 'Clear the steps', when: s => s.moves !== '', run: s => { s.moves = '' } },
  ],
  view,
  say: (s, c) => {
    const st = story(c), { r, bad, cancelled } = saw(s, c), last = r.events.at(-1), w = r.tx.find(t => t.wait)
    if (!last) return 'Nobody has started. Click a side to run its next step.'
    if (bad) return bad + '.'
    if (w) return `${st.who[w.id]} is waiting for a lock that ${st.who[1 - w.id]} holds. It goes on when the other one ends.`
    if (last.out.startsWith('cancelled')) return `The database cancelled ${st.who[last.who]} (${last.out.slice(11)}). ${c.retry ? 'It starts again from the top.' : 'Nothing it did remains.'}`
    if (over(r)) return cancelled ? (c.retry ? 'Both finished, one of them on a later try. The data is right.' : 'One finished and one was cancelled. The data is right, and somebody has to try again.') : 'Both ended, and the data is right.'
    return `${st.who[last.who]}: ${last.sql}. The answer: ${last.out}.`
  },
  readouts: (s, c) => { const { r, bad, cancelled } = saw(s, c), n = all(c); return [{ name: 'This shuffle', value: !over(r) ? 'not finished' : bad ? 'wrong' : cancelled ? 'right, with a cancellation' : 'right', tone: !over(r) ? 'plain' : bad ? 'bad' : 'ok' }, { name: 'Shuffles that go wrong', value: `${n.bad} of ${n.n}`, tone: n.bad ? 'bad' : 'ok' }, { name: 'Shuffles that cancel someone', value: `${n.cancel} of ${n.n}`, tone: n.cancel ? 'warn' : 'plain' }, { name: 'Shuffles that make someone wait', value: `${n.wait} of ${n.n}` }] },
  missions: {
    explore: {
      title: 'Two things at once, one step at a time', say: 'A checkout reads the price twice: once to show it, once to charge it. Mara changes the price in between. **You decide who goes next.** Click either side to run its next step.',
      tasks: [{ text: 'Finish both, with one price shown and another charged', done: h => h.c.story === 'repeat' && !!saw(h.s, h.c).bad }, { text: 'Keep that shuffle and choose a level that shows one price throughout', done: h => { const x = saw(h.s, h.c); return h.c.story === 'repeat' && over(x.r) && !x.bad && h.used('repeatL') > 0 && LEVELS.indexOf(h.c.repeatL) > 1 && /^b+a+b/.test(h.s.moves) } }, { text: 'On MySQL, take an order at a price that was never saved', done: h => h.c.story === 'dirty' && !!saw(h.s, h.c).bad }],
      hints: ['Run one step of the checkout, then both of Mara’s, then the rest of the checkout.', 'Changing the level replays the same shuffle. Try repeatable read.', 'Choose the dirty read story. PostgreSQL never shows unfinished work, whatever the level is called. MySQL does at read uncommitted.'],
      learned: 'At read committed, each statement sees the newest finished work. At repeatable read, the whole transaction sees one moment. Only read uncommitted, on some databases, shows work that isn’t finished.',
      solve: [['do', 'goB'], ['do', 'goA'], ['do', 'goA'], ['do', 'goB'], ['do', 'goB'], ['set', { repeatL: 'rr' }], ['set', { story: 'dirty' }], ['set', { db: 'mysql' }], ['set', { dirtyL: 'ru' }], ['do', 'play']],
    },
    simulate: {
      title: 'Sell one signed copy, once', say: 'Two readers want the last signed copy. There are 70 ways their steps can shuffle, and the bars count how each one ends. A till that **cancels** a reader is nearly as bad as one that oversells.',
      setup: { cfg: { story: 'last' } },
      tasks: [{ text: 'Watch the copy get sold twice', done: h => h.c.story === 'last' && !!saw(h.s, h.c).bad }, { text: 'Reach 0 wrong shuffles by changing only the level', done: h => h.c.story === 'last' && h.c.lastG === 'none' && !all(h.c).bad }, { text: 'Reach 0 wrong with nobody cancelled, on PostgreSQL', done: h => h.c.story === 'last' && h.c.db === 'pg' && !all(h.c).bad && !all(h.c).cancel }],
      hints: ['Play the awkward shuffle at read committed.', 'Go up one level at a time and watch the red and amber bars.', 'The last one needs a change in the code. Go back to read committed, and lock the row while reading it, or let the UPDATE do the check.'],
      learned: 'A stronger level notices the clash and cancels someone. A lock, or a check inside the write, makes the second reader wait and then see the truth. Here the weaker level with better code is the better design.',
      solve: [['do', 'play'], ['set', { lastL: 'rr' }], ['set', { lastL: 'rc' }], ['set', { lastG: 'check' }], ['do', 'play']],
    },
    break: {
      title: 'Find what repeatable read lets through', say: 'It sounds safe, and for reads it is. Saturday needs one packer on shift. Each packer checks that **two are on**, then goes home. Then try the same level on another database.',
      setup: { cfg: { story: 'shift', shiftL: 'rr', lastL: 'rr' } },
      tasks: [{ text: 'At repeatable read, leave nobody on shift', done: h => h.c.story === 'shift' && h.c.shiftL === 'rr' && !!saw(h.s, h.c).bad }, { text: 'At repeatable read, sell the last copy twice', done: h => h.c.story === 'last' && h.c.lastL === 'rr' && !!saw(h.s, h.c).bad }, { text: 'Make two stock moves wait for each other until one is cancelled', done: h => h.c.story === 'dead' && at(h.c, moves(h.s, h.c)).events.some(e => e.out.includes('deadlock')) }],
      hints: ['Let both packers count before either goes home.', 'PostgreSQL notices that the row changed and cancels someone. MySQL’s repeatable read doesn’t.', 'In the deadlock story, let each side take its first row. Then each wants the other’s.'],
      learned: 'The packers changed different rows, so there was no clash to notice. And one level name can mean two different promises. Read your database’s own page.',
      solve: [['do', 'play'], ['set', { story: 'last' }], ['set', { db: 'mysql' }], ['do', 'play'], ['set', { story: 'dead' }], ['set', { db: 'pg' }], ['do', 'play']],
    },
    fix: {
      title: 'Close the last two holes', say: 'Fix the Saturday shift on PostgreSQL, so that **no shuffle goes wrong** and both packers get an answer without calling anyone. Then stop the two stock moves blocking each other.',
      setup: { cfg: { story: 'shift', shiftL: 'rc', deadL: 'rc' } },
      tasks: [{ text: 'Reach 0 wrong shuffles for the shift', done: h => h.c.story === 'shift' && h.c.db === 'pg' && !all(h.c).bad }, { text: 'Do it with nobody left without an answer', done: h => h.c.story === 'shift' && h.c.db === 'pg' && !all(h.c).bad && !all(h.c).lost }, { text: 'Move stock both ways with nobody cancelled in any shuffle', done: h => h.c.story === 'dead' && !all(h.c).bad && !all(h.c).cancel }],
      hints: ['Putting the check inside the UPDATE worked for the signed copy. Try it here and look at the red bar.', 'Serializable cancels one packer in most shuffles. A cancelled transaction can be run again. Locking both rows also works.', 'A deadlock needs two people taking the same things in opposite orders.'],
      learned: 'When a rule covers several rows, use serializable and be ready to run again, or lock every row the rule depends on. When several rows are locked, always take them in the same order.',
      solve: [['set', { shiftG: 'check' }], ['set', { shiftG: 'none' }], ['set', { shiftL: 'ser' }], ['do', 'play'], ['set', { retry: true }], ['set', { story: 'dead' }], ['do', 'play'], ['set', { sorted: true }], ['do', 'play']],
    },
  },
  prove: {
    title: 'Choose a level for each job', say: 'Inkwell runs PostgreSQL. Set a level, and the code, for **all six jobs**: pick each one under Two transactions. The tests try every shuffle. Use the weakest level that’s still right, because stronger ones cost waiting and retries.',
    start: { story: 'last', db: 'pg', dirtyL: 'ser', repeatL: 'ru', phantomL: 'ru', lastL: 'ser', shiftL: 'ru', deadL: 'ser' }, hints: ['Start with the reads. Which jobs read twice and need one moment?', 'At the till, a cancelled reader is a lost sale. Look for an answer at read committed.', 'The shift needs serializable with a second try, or locks on both rows at read committed.'],
    checks: c0 => {
      const c: C = { ...c0, db: 'pg' }, job = (id: Id) => ({ ...c, story: id }), T = STORIES.map(s => ({ s, n: all(job(s.id)) })), wrong = T.filter(x => x.n.bad)
      const rank = (l: Level) => (l === 'ru' ? 1 : LEVELS.indexOf(l)) // PostgreSQL treats the first two as one
      const strong = STORIES.filter(s => LEVELS.some(l => rank(l) < rank(level(c, s.id)) && !tally(job(s.id), { [s.id + 'L']: l }).bad)).map(s => s.name.split(':')[0].toLowerCase())
      const till = all(job('last')), lost = T.filter(x => x.n.lost), dead = all(job('dead')), low = STORIES.filter(s => level(c, s.id) === 'ru')
      return [
        { name: 'Every shuffle is right', pass: !wrong.length, got: wrong.length ? `Goes wrong: ${wrong.map(x => `${x.s.name.split(':')[0].toLowerCase()} (${x.n.bad} of ${x.n.n})`).join(', ')}` : `All ${num(T.reduce((a, x) => a + x.n.n, 0))} shuffles end well`, want: 'nothing wrong in any job' },
        { name: 'No stronger than needed', pass: !strong.length, got: strong.length ? `A weaker level would do for: ${strong.join(', ')}` : 'Each job has the weakest level that works', want: 'the weakest level that is right' },
        { name: 'At the till', pass: !till.cancel, got: `${till.cancel} of ${till.n} shuffles cancel a reader`, want: 'nobody cancelled' },
        { name: 'Nobody left hanging', pass: !lost.length, got: lost.length ? `${lost.map(x => x.s.name.split(':')[0]).join(', ')}: somebody is cancelled and never tried again` : 'Everyone gets an answer', want: 'every cancelled transaction runs again' },
        { name: 'Moving stock', pass: !dead.cancel, got: `${dead.cancel} of ${dead.n} shuffles end in a cancellation`, want: 'none' },
        { name: 'Honest names', pass: !low.length, got: low.length ? 'Some jobs ask for read uncommitted' : 'Nothing asks for unfinished data', want: 'no read uncommitted' },
      ]
    },
    answer: { dirtyL: 'rc', repeatL: 'rr', phantomL: 'rr', lastL: 'rc', lastG: 'check', shiftL: 'rc', shiftG: 'lock', deadL: 'rc', sorted: true, retry: true },
    wrong: [{ dirtyL: 'ser', repeatL: 'ser', phantomL: 'ser', lastL: 'ser', shiftL: 'ser', deadL: 'ser', sorted: true, retry: true }, { dirtyL: 'rc', repeatL: 'rr', phantomL: 'rr', lastL: 'rr', lastG: 'none', shiftL: 'ser', shiftG: 'none', deadL: 'rc', sorted: true, retry: true }, { dirtyL: 'rc', repeatL: 'rr', phantomL: 'rr', lastL: 'rc', lastG: 'check', shiftL: 'rc', shiftG: 'check', deadL: 'rc', sorted: true, retry: true }, { dirtyL: 'rc', repeatL: 'rr', phantomL: 'rr', lastL: 'rc', lastG: 'check', shiftL: 'ser', shiftG: 'none', deadL: 'rc', sorted: true, retry: false }],
    questions: [
      { kind: 'choice', ask: 'Two editors open the same book description, each changes a different sentence, and both save the whole text. The first editor’s change is gone. What happened?', options: [{ text: 'A dirty read', why: 'Neither saw unfinished work. Both read a finished version.' }, { text: 'A phantom', why: 'A phantom is a row that joins the results of a search. There’s only one row here.' }, { text: 'A lost update', right: true, why: 'Yes. Both read the old text, and the second save wrote over the first. A version number checked in the UPDATE would catch it.' }] },
      { kind: 'choice', ask: 'A meeting room mustn’t be booked twice for the same hour. Both transactions look for a clash, find none and insert a booking. On PostgreSQL at repeatable read, what happens?', options: [{ text: 'Both commit, and the room is booked twice', right: true, why: 'Yes. They inserted different rows, so nothing clashed. Use serializable, or a constraint that forbids overlapping times.' }, { text: 'The second is cancelled', why: 'Only if both had changed the same row. Each inserted its own.' }, { text: 'The second waits for the first', why: 'There’s no shared row to wait for.' }] },
      { kind: 'number', ask: 'Transaction A has 3 steps and B has 2. In how many ways can the five steps be shuffled?', unit: 'ways', answer: 10, within: 0, right: 'Right. Choose which 2 of the 5 places are B’s. A test that runs once tries one of the ten.', wrong: 'Each side keeps its own order. Count the ways to choose 2 places out of 5.' },
      { kind: 'order', ask: 'Put the life of a transaction that succeeds in order.', items: ['Active: running its statements', 'Partially committed: the last statement is done, and nothing is safe yet', 'Committed: the log is on disk', 'Terminated: its locks are released'], right: 'Right. A crash before the third step means it never happened.', wrong: 'The result is only safe once it’s on disk, and the database lets go of everything at the end.' },
    ],
    model: 'We run PostgreSQL at **read committed** unless a job needs more. The signed copy is sold with one `UPDATE` that checks and subtracts, so the second reader waits a moment and is told it’s gone.\n\nReports and checkouts that read twice use repeatable read, so they see one moment in time. The shift rule covers several rows, so we lock both of them before counting.\n\nStock moves always change Leeds first. **Every transaction is written so that it can be run again**, because any level may cancel one after a deadlock.\n\nIf we ever move to MySQL, we test all of this again. Its repeatable read makes a different promise.',
    checklist: ['Names the accident each choice prevents', 'Prefers fixing the code to raising the level where that’s simpler', 'Says what happens to a cancelled transaction', 'Names the database, because the levels differ'],
    compare: { head: ['On PostgreSQL', 'Good for', 'Watch out for'], rows: [['Read committed', 'Single statements, and writes that check as they go', 'Reading first and writing later'], ['Repeatable read', 'Reports, and pages that must agree with themselves', 'Rules that cover several rows'], ['Serializable', 'Rules that are hard to lock', 'Cancellations; every caller must be able to retry']] },
  },
}
export default lab
