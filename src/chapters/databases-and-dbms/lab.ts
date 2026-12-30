import { num, type Lab } from '../../lab/kit.ts'
import type { Scene, SNode, Tone } from '../../scene/types.ts'

// Two tables, really stored and really overwritten. Taking an order means: read the stock, add a row to Orders, and write
// the new stock. A clerk works on a copy taken when they opened it. What reaches the disk depends on five parts of a DBMS,
// each of which can be switched on alone. A power cut stops a save halfway. Nothing here knows which design is "right":
// the check at the bottom adds up the stock from the orders and looks for every order that a clerk was told is saved.
// Sizes are for a shop with 40,000 orders: the whole file is 4 MB, a page of rows 8 KB, a log entry 0.2 KB.
const TITLES = { salt: 'Salt Orchard', fog: 'Fog', rivers: 'Nine Rivers' } as const, BEGAN = { salt: 40, fog: 13, rivers: 11 } as const, MANY = 9
type Book = keyof typeof TITLES
type Who = 'mara' | 'theo'
type C = { save: string; watch: string; log: string; rules: string; who: string; mara: string; theo: string }
interface Order { no: number; book: string; copies: number | string; to: string; tag: string }
interface Files { orders: Order[]; stock: Record<Book, number | string>; ver: Record<Book, number>; whole: number }
interface Clerk { copy: Files | null }
interface S { disk: Files; mara: Clerk; theo: Clerk; told: string[]; torn: boolean; seq: number; saves: number; clean: number; refused: number; waited: number; cut: number; junk: number; stopped: number; leaked: boolean; asked: number; say: string }
const NAME = { mara: 'Mara', theo: 'Theo' } as const, TOWN = { mara: 'York', theo: 'Hull' } as const
const start = (): S => ({
  disk: { orders: [{ no: 1041, book: 'Fog', copies: 1, to: 'Leeds', tag: 'a' }, { no: 1042, book: 'Nine Rivers', copies: 2, to: 'Bath', tag: 'b' }], stock: { salt: 40, fog: 12, rivers: 9 }, ver: { salt: 0, fog: 0, rivers: 0 }, whole: 0 },
  mara: { copy: null }, theo: { copy: null }, told: ['a', 'b'], torn: false, seq: 1042, saves: 0, clean: 0, refused: 0, waited: 0, cut: 0, junk: 0, stopped: 0, leaked: false, asked: 0, say: '',
})
const other = (w: Who): Who => (w === 'mara' ? 'theo' : 'mara')
const less = (v: number | string, n: number) => (typeof v === 'number' ? v - n : '#ERROR')

/** Everything wrong with what is on the disk, found by adding it up. */
function audit(s: S): string[] {
  const out: string[] = [], d = s.disk, on = new Set(d.orders.map(o => o.tag)), gone = s.told.filter(t => !on.has(t)).length
  if (s.torn) out.push('The file stops in the middle')
  if (gone) out.push(`${gone} saved order${gone > 1 ? 's are' : ' is'} missing`)
  for (const k of Object.keys(TITLES) as Book[]) {
    const sold = d.orders.filter(o => o.book === TITLES[k]), n = sold.reduce((a, o) => a + (typeof o.copies === 'number' ? o.copies : NaN), 0)
    if (Number.isNaN(n) || typeof d.stock[k] !== 'number') out.push(`Stock of ${TITLES[k]} can’t be worked out`)
    else if (d.stock[k] !== BEGAN[k] - n && !s.torn) out.push(`${TITLES[k]}: ${d.stock[k]} in stock, but the orders leave ${BEGAN[k] - n}`)
  }
  for (const o of d.orders) if (!Object.values(TITLES).includes(o.book as never)) out.push(`An order for “${o.book}”, which isn’t a book`)
  if (new Set(d.orders.map(o => o.no)).size < d.orders.length) out.push('Two orders have the same number')
  return out
}
const size = (k: number) => (k >= 1000 ? `${+(k / 1000).toFixed(1)} MB` : `${+k.toFixed(1)} KB`)
const kb = (c: C) => (c.save === 'file' || c.log === 'copy' ? 4000 : 8) + (c.log === 'log' ? 0.2 : 0) + (c.rules === 'all' && c.save === 'row' ? 8 : 0)

function open(s: S, c: C, w: Who) {
  if (c.watch === 'lock' && s[other(w)].copy) { s.waited++; s.say = `${NAME[w]} has to wait. ${NAME[other(w)]} has everything locked.`; return }
  s[w].copy = structuredClone(s.disk); s.say = `${NAME[w]} opened it and sees ${s.disk.stock[c[w] as Book]} of ${TITLES[c[w] as Book]}.`
}
/** What this save would leave on the disk. A whole-file save keeps nothing that isn't in the clerk's copy. */
function wanted(s: S, c: C, w: Who, tag: string): Files {
  const mine = s[w].copy!, k = c[w] as Book, base = structuredClone(c.save === 'file' ? mine : s.disk), top = Math.max(...mine.orders.map(o => o.no))
  base.orders.push({ no: c.save === 'file' ? top + 1 : s.seq + 1, book: TITLES[k], copies: 1, to: TOWN[w], tag })
  base.stock[k] = less(mine.stock[k], 1); base.ver = { ...s.disk.ver, [k]: s.disk.ver[k] + 1 }; base.whole = s.disk.whole + 1
  return base
}
const clash = (s: S, c: C, w: Who) => c.watch === 'version' && (c.save === 'file' ? s[w].copy!.whole !== s.disk.whole : s[w].copy!.ver[c[w] as Book] !== s.disk.ver[c[w] as Book])
function save(s: S, c: C, w: Who, power = true) {
  const k = c[w] as Book, tag = `${w}${s.saves + s.refused + s.cut}`
  if (clash(s, c, w)) { s.refused++; s[w].copy = null; s.say = `Refused: ${c.save === 'file' ? 'the file' : TITLES[k]} changed after ${NAME[w]} read it. Nothing was written. Open and try again.`; return }
  const next = wanted(s, c, w, tag)
  if (power) { s.disk = next; s.seq++; s.saves++; s.told.push(tag); s[w].copy = null; s.say = `${NAME[w]} saved an order for ${TITLES[k]} and was told it’s safe.`; return }
  s.cut++; s.mara.copy = s.theo.copy = null
  if (c.log === 'log') { s.disk = next; s.seq++; s.say = 'The power went halfway. The log already held the whole change, so it was finished at restart.' }
  else if (c.log === 'copy') s.say = 'The power went while the new copy was being written. The old copy is untouched, so it’s as if the save never began.'
  else if (c.save === 'file') { next.orders = next.orders.slice(0, 1); s.disk = next; s.torn = true; s.say = 'The power went halfway through writing the file. The first half is new, and the rest isn’t there.' }
  else { next.stock = s.disk.stock; s.disk = next; s.seq++; s.say = 'The power went between two rows. The order was written, and the stock wasn’t.' }
}
/** A slip of the finger, entered straight into the tables. */
function slip(s: S, c: C, what: string) {
  s.junk++
  const d = s.disk, no = s.seq + 1, o: Order = what === 'word' ? { no, book: 'Salt Orchard', copies: 'two', to: 'Leeds', tag: 'w' + s.junk } : what === 'ghost' ? { no, book: 'Fgo', copies: 1, to: 'Bath', tag: 'g' + s.junk } : { no: d.orders.at(-1)!.no, book: 'Nine Rivers', copies: 1, to: 'Bath', tag: 'd' + s.junk }
  const why = what === 'word' ? '“two” isn’t a number' : what === 'ghost' ? 'there’s no book called “Fgo”' : `order ${o.no} already exists`
  if (c.rules === 'all' || (c.rules === 'types' && what === 'word')) { s.stopped++; s.say = `Refused: ${why}.`; return }
  d.orders.push(o); d.whole++; if (what !== 'twice') s.seq++
  if (what === 'word') d.stock.salt = '#ERROR'; if (what === 'twice') d.stock.rivers = less(d.stock.rivers, 1)
  s.say = `Accepted, although ${why}.`
}
const room = (s: S) => s.disk.orders.length < MANY
const toggle = (w: Who) => ({ id: w, label: `${NAME[w]}: open, then save`, when: (s: S) => !s.torn && (s[w].copy !== null || room(s)), run: (s: S, c: C) => { if (s[w].copy) save(s, c, w); else open(s, c, w) } })
/** Plays one order from start to finish, trying again when refused. Returns how many tries it took. */
const retry = (s: S, c: C, w: Who) => { let n = 0; do { n++; if (!s[w].copy) open(s, c, w); if (s[w].copy) { const was = s.saves; save(s, c, w); if (s.saves > was) return n } } while (n < 4); return 99 }

function view(s: S, c: C): Scene {
  const bad = audit(s), file = c.save === 'file', d = s.disk
  const clerk = (w: Who, y: number): SNode => { const k = c[w] as Book, m = s[w].copy; return { id: w, kind: 'user', x: 92, y, name: NAME[w], sub: m ? `${TITLES[k]}: ${m.stock[k]} → ${less(m.stock[k], 1)}` : 'click to open', tone: m ? 'info' : 'plain', act: w } }
  return {
    h: 520,
    nodes: [clerk('mara', 90), clerk('theo', 330), { id: 'f', kind: file ? 'doc' : 'db', x: 270, y: 210, name: file ? 'One shared file' : 'The database', sub: c.log === 'log' ? 'with a log' : c.log === 'copy' ? 'copies itself first' : '', tone: s.torn ? 'bad' : 'plain' }],
    links: (['mara', 'theo'] as const).map(w => ({ from: w, to: 'f', dash: !s[w].copy, tone: s[w].copy ? ('info' as const) : undefined, label: s[w].copy ? 'has a copy' : undefined })),
    tables: [
      { id: 'books', x: 395, y: 40, w: 300, title: 'Books', cols: ['Title', 'In stock'], rows: (Object.keys(TITLES) as Book[]).map(k => [TITLES[k], d.stock[k]]), marks: Object.fromEntries((Object.keys(TITLES) as Book[]).flatMap((k, i) => (bad.some(b => b.includes(TITLES[k])) ? [[`${i},1`, 'bad' as Tone]] : []))) },
      { id: 'orders', x: 395, y: 170, w: 300, title: 'Orders', cols: ['No', 'Book', 'Copies', 'Send to'], rows: [...d.orders.map(o => [o.no, o.book, o.copies, o.to]), ...(s.torn ? [['1▒▒', '▒▒▒▒', '▒', '▒▒▒']] : [])], marks: Object.fromEntries([...d.orders.flatMap((o, i) => [...(typeof o.copies === 'string' ? [[`${i},2`, 'bad' as Tone]] : []), ...(o.book === 'Fgo' ? [[`${i},1`, 'bad' as Tone]] : []), ...(d.orders.some((x, j) => j !== i && x.no === o.no) ? [[`${i},0`, 'bad' as Tone]] : []), ...(s.leaked ? [[`${i},3`, 'bad' as Tone]] : [])]), ...(s.torn ? [[String(d.orders.length), 'bad' as Tone]] : [])]) },
    ],
    texts: [
      { id: 'v', x: 30, y: 455, t: bad.length ? `Doesn’t add up: ${bad[0]}` : 'Everything adds up', size: 'md', tone: bad.length ? 'bad' : 'ok' }, { id: 'v2', x: 30, y: 478, t: bad.length > 1 ? `Also: ${bad.slice(1, 3).join('. ')}${bad.length > 3 ? `, and ${bad.length - 3} more` : ''}` : bad.length ? 'Found by adding up the orders and comparing.' : 'Every saved order is here, and the stock matches the orders.' },
      ...(s.leaked ? [{ id: 'l', x: 30, y: 500, t: 'The temp has read every reader’s address.', tone: 'bad' as const }] : []),
    ],
  }
}
const lost = (s: S) => { const on = new Set(s.disk.orders.map(o => o.tag)); return s.told.filter(t => !on.has(t)).length }
const lab: Lab<S, C> = {
  still: true,
  cfg: { save: 'file', watch: 'none', log: 'none', rules: 'none', who: 'all', mara: 'salt', theo: 'fog' },
  controls: [
    { id: 'mara', label: 'Mara’s next order is for', kind: 'choice', options: [{ value: 'salt', label: 'Salt Orchard' }, { value: 'fog', label: 'Fog' }] },
    { id: 'theo', label: 'Theo’s next order is for', kind: 'choice', options: [{ value: 'salt', label: 'Salt Orchard' }, { value: 'fog', label: 'Fog' }] },
    { id: 'save', label: 'A save writes', kind: 'choice', options: [{ value: 'file', label: 'The whole file' }, { value: 'row', label: 'Only the rows that changed' }], note: 'The storage engine' },
    { id: 'watch', label: 'Two people at once', kind: 'choice', options: [{ value: 'none', label: 'Nobody checks' }, { value: 'lock', label: 'One at a time: lock everything' }, { value: 'version', label: 'Refuse if what you read has changed' }], note: 'Concurrency control' },
    { id: 'log', label: 'Before writing', kind: 'choice', options: [{ value: 'none', label: 'Do nothing' }, { value: 'copy', label: 'Write a full copy, then switch' }, { value: 'log', label: 'Write the change to a log' }], note: 'Recovery' },
    { id: 'rules', label: 'Rules on what can be stored', kind: 'choice', options: [{ value: 'none', label: 'Anything goes' }, { value: 'types', label: 'Numbers must be numbers' }, { value: 'all', label: 'Types, unique numbers, real books' }], note: 'The schema' },
    { id: 'who', label: 'Who can read addresses', kind: 'choice', options: [{ value: 'all', label: 'Anyone' }, { value: 'roles', label: 'Only clerks' }], note: 'Access control' },
  ],
  init: start,
  actions: [
    toggle('mara'), toggle('theo'),
    { id: 'cut', label: 'Cut the power during a save', tone: 'bad', when: s => !!(s.mara.copy ?? s.theo.copy) && !s.torn, run: (s, c) => { save(s, c, s.mara.copy ? 'mara' : 'theo', false) } },
    { id: 'word', label: 'Type “two” for copies', tone: 'bad', when: s => !s.torn && room(s), run: (s, c) => slip(s, c, 'word') },
    { id: 'twice', label: 'Use an order number twice', tone: 'bad', when: s => !s.torn && room(s), run: (s, c) => slip(s, c, 'twice') },
    { id: 'ghost', label: 'Order a book that isn’t there', tone: 'bad', when: s => !s.torn && room(s), run: (s, c) => slip(s, c, 'ghost') },
    { id: 'temp', label: 'Let the temp have a look', run: (s, c) => { s.asked++; if (c.who === 'all') { s.leaked = true; s.say = 'The temp came to count parcels, and can read where every reader lives.' } else s.say = 'The temp sees order numbers and books. Addresses are refused.' } },
    { id: 'clean', label: 'Start with clean tables', tone: 'ok', run: () => ({ ...start(), say: 'Clean tables: two orders, and stock that matches.' }) },
  ],
  view,
  say: s => s.say || 'Two clerks take orders. Click one to open the tables, and again to save.',
  readouts: (s, c) => [
    { name: 'Saved orders missing', value: num(lost(s)), tone: lost(s) ? 'bad' : 'plain' }, { name: 'Written for each save', value: size(kb(c)), tone: kb(c) >= 1000 ? 'warn' : 'plain' }, { name: 'Refused, or made to wait', value: num(s.refused + s.waited) }, { name: 'Bad entries stopped', value: s.junk ? `${s.stopped} of ${s.junk}` : 'none tried', tone: s.junk > s.stopped ? 'bad' : 'plain' },
  ],
  missions: {
    explore: {
      title: 'Take orders, one person at a time', say: 'This is Inkwell’s order file on Priya’s first day: two **tables**, each with **rows** and named **columns**. Take an order with Mara, then one with Theo. Then make a typing slip, and see who notices.',
      tasks: [{ text: 'Save one order from each clerk with everything still adding up', done: h => h.ever(s => s.saves >= 2 && s.told.some(t => t.startsWith('mara')) && s.told.some(t => t.startsWith('theo')) && !audit(s).length) }, { text: 'Break the stock count with a typing slip', done: h => h.ever(s => typeof s.disk.stock.salt === 'string') }, { text: 'Have the same slip refused', done: h => h.ever((s, c) => s.stopped > 0 && c.rules !== 'none') }],
      hints: ['Click Mara to open, and again to save. Then do the same with Theo.', 'A word in a number column ruins every sum that uses it.', 'Change the rules on what can be stored, then type “two” again.'],
      learned: 'A file keeps whatever you type. A **schema** says which tables and columns exist and what may go in them, so a mistake is refused at the door instead of found in March.',
      solve: [['do', 'mara'], ['do', 'mara'], ['do', 'theo'], ['do', 'theo'], ['do', 'word'], ['set', { rules: 'types' }], ['do', 'word']],
    },
    simulate: {
      title: 'Stop writing four megabytes to sell one book', say: 'The file now holds 40,000 orders. To be safe, Theo has it **locked while anyone is in it**, and each save writes all 4 MB. It’s correct, and people queue. Get two clerks working at once, cheaply.',
      setup: { cfg: { watch: 'lock' } },
      tasks: [{ text: 'Make a clerk wait for the other', done: h => h.ever(s => s.waited > 0) }, { text: 'Get a save under 100 KB', done: h => kb(h.c) < 100 }, { text: 'Open with both clerks, then save both orders, with everything adding up', done: h => h.ever((s, c) => s.told.some(t => t.startsWith('mara')) && s.told.some(t => t.startsWith('theo')) && !audit(s).length && c.watch !== 'lock' && kb(c) < 100) && h.ever(s => !!s.mara.copy && !!s.theo.copy) }],
      hints: ['Open with Mara, then try to open with Theo.', 'Selling one book changes two rows. Which setting writes only those?', 'Write only the rows that changed, and refuse if what you read has changed. Then open, open, save, save.'],
      learned: 'A lock on everything is safe and slow. Working on rows lets people pass each other, because two orders for different books don’t touch the same stock.',
      solve: [['do', 'mara'], ['do', 'theo'], ['do', 'mara'], ['set', { save: 'row' }], ['set', { watch: 'version' }], ['do', 'mara'], ['do', 'theo'], ['do', 'mara'], ['do', 'theo']],
    },
    break: {
      title: 'Lose an order that was saved', say: 'Two people have the file open, as they did this morning. Both save. Both are told it worked. **Find the order that isn’t there**, then see what a power cut does to a file that’s half written.',
      tasks: [{ text: 'Make a saved order disappear', done: h => h.ever(s => lost(s) > 0 && !s.torn) }, { text: 'Leave the file half written', done: h => h.ever(s => s.torn) }, { text: 'Let the temp read every address', done: h => h.ever(s => s.leaked) }],
      hints: ['Open with both clerks before either of them saves.', 'Open with a clerk, then cut the power.', 'The temp only came to count parcels. Let them look.'],
      learned: 'The second save put back an old copy of everything, so the first order was gone without an error. This is a **lost update**. A plain file can’t tell that anyone else was there.',
      solve: [['do', 'mara'], ['do', 'theo'], ['do', 'mara'], ['do', 'theo'], ['do', 'temp'], ['do', 'mara'], ['do', 'cut']],
    },
    fix: {
      title: 'Same morning, with a database', say: 'Theo’s first fix is to write only the rows that changed. It saves the orders. **Now have both clerks sell the same book** and look at the stock. Then deal with the power cut.',
      setup: { cfg: { save: 'row', mara: 'fog', theo: 'fog' } },
      tasks: [{ text: 'See the stock go wrong although no order is lost', done: h => h.ever((s, c) => c.save === 'row' && !lost(s) && !s.cut && !s.junk && audit(s).length > 0) }, { text: 'Open with both clerks for the same book, then save both with the stock right', done: h => { const i = h.frames.findIndex(f => f.c.mara === f.c.theo && f.s.mara.copy && f.s.theo.copy && !audit(f.s).length && f.c.watch !== 'none'); return i >= 0 && h.frames.slice(i).some(f => f.s.saves >= h.frames[i].s.saves + 2 && !audit(f.s).length) } }, { text: 'Cut the power during a save and have everything add up', done: h => h.ever((s, c) => s.cut > 0 && !audit(s).length && c.save === 'row') }],
      hints: ['Both clerks read 12 and both write 11. Two books were sold.', 'Press Start with clean tables. Then switch on a check for two people at once.', 'With the log on, open with a clerk and cut the power.'],
      learned: 'Three parts, three failures. Writing rows kept the orders. **Concurrency control** kept the stock. The **log** made two writes behave as one, so a power cut leaves all of a change or none of it.',
      solve: [['do', 'mara'], ['do', 'theo'], ['do', 'mara'], ['do', 'theo'], ['do', 'clean'], ['set', { watch: 'version' }], ['set', { log: 'log' }], ['do', 'mara'], ['do', 'theo'], ['do', 'mara'], ['do', 'theo'], ['do', 'theo'], ['do', 'theo'], ['do', 'mara'], ['do', 'cut']],
    },
  },
  prove: {
    title: 'Give each failure the part that stops it', say: 'Priya hands over a list of five things that went wrong. Set up a database that stops all five. Two clerks must be able to **work at the same time**, and a save may write **100 KB at most**.',
    hints: ['Take the failures one at a time. Each is stopped by a different part.', 'The strictest setting isn’t always the best. A lock on everything makes people wait.', 'A full copy survives a power cut, and writes 4 MB to do it.'],
    checks: c0 => {
      const c = c0, two = { ...c, mara: 'salt', theo: 'fog' }, a = start(); open(a, two, 'mara'); open(a, two, 'theo'); const waited = a.waited > 0; for (const w of ['mara', 'theo'] as const) if (a[w].copy) save(a, two, w)
      const apart = !waited && !a.refused && !audit(a).length
      const one = { ...c, mara: 'fog', theo: 'fog' }, b = start(); open(b, one, 'mara'); open(b, one, 'theo'); const tries = Math.max(retry(b, one, 'mara'), retry(b, one, 'theo')), same = audit(b)
      const p = start(); open(p, two, 'mara'); save(p, two, 'mara', false); const cut = audit(p)
      const j = start(); for (const w of ['word', 'twice', 'ghost']) slip(j, c, w)
      return [
        { name: 'Two clerks, two books', pass: apart, got: waited ? 'Theo had to wait for Mara' : a.refused ? 'One save was refused, though the books were different' : audit(a)[0] ?? 'Both saved at the first try', want: 'both saved, nobody waits' },
        { name: 'Two clerks, one book', pass: !same.length, got: same[0] ?? `Both sold and the stock is right, in ${tries} ${tries > 1 ? 'tries' : 'try'} at most`, want: 'orders and stock agree' },
        { name: 'The power goes during a save', pass: !cut.length, got: cut[0] ?? 'All of the change or none of it', want: 'orders and stock agree' },
        { name: 'Three bad entries', pass: j.stopped === 3, got: `${j.stopped} of 3 refused`, want: '3 of 3' },
        { name: 'The temp', pass: c.who === 'roles', got: c.who === 'roles' ? 'Addresses were refused' : 'Read every address', want: 'no addresses' },
        { name: 'Written for each save', pass: kb(c) <= 100, got: size(kb(c)), want: '100 KB at most' },
      ]
    },
    answer: { save: 'row', watch: 'version', log: 'log', rules: 'all', who: 'roles' },
    wrong: [{ save: 'row', watch: 'lock', log: 'log', rules: 'all', who: 'roles' }, { save: 'row', watch: 'version', log: 'copy', rules: 'all', who: 'roles' }, { save: 'row', watch: 'none', log: 'log', rules: 'all', who: 'roles' }, { save: 'row', watch: 'version', log: 'log', rules: 'types', who: 'roles' }, { save: 'file', watch: 'version', log: 'log', rules: 'all', who: 'roles' }],
    questions: [
      { kind: 'choice', ask: 'An import adds 500 orders, and 3 of them name a book that was deleted last year. Which part of a DBMS can refuse those 3?', options: [{ text: 'The log', why: 'It makes changes survive a crash. It would keep the bad rows just as safely.' }, { text: 'A foreign key in the schema', right: true, why: 'Yes. It says that the book in each order must exist in the Books table.' }, { text: 'Access control', why: 'The importer is allowed to add orders. The trouble is what the orders say.' }] },
      { kind: 'choice', ask: 'Two managers open the same price, £10. One saves £9. A minute later the other saves £12, unaware of the first. The database checks nothing here. What has happened?', options: [{ text: 'A lost update: £9 was overwritten by someone who never saw it', right: true, why: 'Yes. Checking that the row hasn’t changed since it was read would have refused the second save.' }, { text: 'Nothing wrong: the last save should win', why: 'It might be the right price. But nobody decided that, and the first manager believes it’s £9.' }, { text: 'A broken file', why: 'Each save was written whole. The data is valid, and wrong.' }] },
      { kind: 'number', ask: 'A file holds 50,000 rows of 200 bytes. A save rewrites the whole file. How many MB are written to change one row?', unit: 'MB', answer: 10, within: 0.5, right: 'Right. 50,000 × 200 bytes is 10 million bytes, for a change of 200.', wrong: 'Multiply the rows by the bytes in each. A million bytes is about 1 MB.' },
      { kind: 'order', ask: 'Put a safe change in order, as a database with a write-ahead log does it.', items: ['Check the change against the rules', 'Write the change to the log', 'Tell the clerk it’s saved', 'Write the changed pages to the tables'], right: 'Right. Once the log is on the disk the change is safe, so the clerk needn’t wait for the tables.', wrong: 'Nobody is told “saved” before the log is on the disk. The tables can follow later.' },
    ],
    model: 'Orders move from the shared file into a database. The schema has two tables. Copies must be a number, order numbers are unique, and every order names a real book.\n\nClerks can work at the same time. If the stock of a book changed after a clerk read it, their save is refused and they try again. Every change goes to a log before it goes to the tables, so a power cut leaves all of it or none.\n\nThe temp’s account can’t read addresses.\n\n**What it costs:** a server to run and back up, a schema to keep up to date, and now and then a second try.',
    checklist: ['Names the part that stops each failure', 'Says what a refused clerk should do', 'Explains why the log comes first', 'Admits that a database is work to run'],
    compare: { head: ['Part of a DBMS', 'Stops', 'What it costs'], rows: [['Schema and constraints', 'Nonsense, duplicates, orders for nothing', 'Planning changes to the shape of the data'], ['Concurrency control', 'People undoing each other’s work', 'Waiting, or trying again'], ['Log and recovery', 'Half-finished changes after a crash', 'One more write for each change'], ['Access control', 'People reading what they shouldn’t', 'Accounts and roles to look after']] },
  },
}
export default lab
