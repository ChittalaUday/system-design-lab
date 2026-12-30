import { num, type Lab } from '../../lab/kit.ts'
import type { STable, Scene, Tone } from '../../scene/types.ts'

// A tiny relational database with real rows. The switches decide which tables exist; the rows are then joined and split again to fit.
// Every change runs on those rows: a rename is UPDATE … WHERE name = 'old name', an insert needs its whole key, a delete removes rows and whatever only they knew.
// The normal form isn’t looked up. It’s worked out for each table from the dependencies in FDS, by finding the keys and testing every group of columns.
// Load: the book page needs title, price and publisher name; an order page (100 a second) needs town, title and price paid.
// Each table a page touches is one lookup, and the database manages 10,000 lookups a second. No cache.
type Col = 'order' | 'reader' | 'town' | 'book' | 'title' | 'price' | 'pub' | 'pname' | 'paid'
type Row = Partial<Record<Col, string>>
type C = { orders: boolean; readers: boolean; books: boolean; pubs: boolean; paid: boolean; copy: 'none' | 'pub' | 'title'; sync: 'none' | 'night' | 'same'; views: string }
interface Def { id: string; name: string; key: Col[]; cols: Col[] }
interface S { defs: Def[]; rows: Record<string, Row[]>; name: number; hits: string[]; changed: number; did: string; refused: boolean; lost: string[]; receipts: Record<string, string>; note: string }

const HEAD: Record<Col, string> = { order: 'Order', reader: 'Reader', town: 'Town', book: 'Book', title: 'Title', price: 'Price', pub: 'Pub', pname: 'Publisher', paid: 'Paid' }
const FDS: [Col[], Col[]][] = [[['order'], ['reader']], [['reader'], ['town']], [['book'], ['title', 'price', 'pub']], [['pub'], ['pname']], [['order', 'book'], ['paid']]]
const NAMES = ['Tern Books', 'Tern & Vale', 'Vale House'], LIMIT = 10000, ORDERS = 100
const WIDE: Row[] = `101|R1|Leeds|B1|The Salt Orchard|£14.99|P1|Tern Books|£14.99
101|R1|Leeds|B2|A Field Guide to Fog|£9.99|P2|Moth Press|£9.99
102|R2|Ely|B1|The Salt Orchard|£14.99|P1|Tern Bks|£14.99
103|R3|Rotterdam|B3|Nine Small Rivers|£8.99|P1|Tern Books|£8.99
104|R1|Leeds|B3|Nine Small Rivers|£8.99|P1|Tern Books Ltd|£8.99
104|R1|Leeds|B2|A Field Guide to Fog|£9.99|P2|Moth Press|£9.99
105|R4|Hull|B4|Daughters-in-Law|£11.99|P3|Old Mill|£11.99
106|R2|Ely|B1|The Salt Orchard|£14.99|P1|Tern Books|£9.99`.split('\n').map(l => { const v = l.split('|'); return Object.fromEntries((['order', 'reader', 'town', 'book', 'title', 'price', 'pub', 'pname', 'paid'] as Col[]).map((k, i) => [k, v[i]])) })

/** The tables this design has. */
function shape(c: C): Def[] {
  const O: Col[] = ['reader', ...(c.readers ? [] : ['town' as Col])], B: Col[] = ['title', 'price', 'pub', ...(c.pubs ? [] : ['pname' as Col])]
  const out: Def[] = [{ id: 'lines', name: c.orders || c.books ? 'Order lines' : c.readers || c.pubs ? 'Orders and more' : 'One table for everything', key: ['order', 'book'], cols: ['order', ...(c.orders ? [] : O), 'book', ...(c.books ? (c.copy === 'title' ? ['title' as Col] : []) : B), ...(c.paid ? ['paid' as Col] : [])] }]
  if (c.orders) out.push({ id: 'orders', name: 'Orders', key: ['order'], cols: ['order', ...O] })
  if (c.readers) out.push({ id: 'readers', name: 'Readers', key: ['reader'], cols: ['reader', 'town'] })
  if (c.books) out.push({ id: 'books', name: 'Books', key: ['book'], cols: ['book', ...B, ...(c.pubs && c.copy === 'pub' ? ['pname' as Col] : [])] })
  if (c.pubs) out.push({ id: 'pubs', name: 'Publishers', key: ['pub'], cols: ['pub', 'pname'] })
  return out
}
const keyOf = (d: Def, r: Row) => d.key.map(k => r[k]).join('+')
const HOME: Record<Col, string[]> = { order: [], book: [], paid: ['lines'], reader: ['orders', 'lines'], town: ['readers', 'orders', 'lines'], title: ['books', 'lines'], price: ['books', 'lines'], pub: ['books', 'lines'], pname: ['pubs', 'books', 'lines'] }
/** Where a column really lives. Any other table holding it has a copy. */
const home = (defs: Def[], col: Col) => HOME[col].map(id => defs.find(d => d.id === id)).find(d => d?.cols.includes(col))
/** Add to a row everything the other tables know about it. */
function extend(defs: Def[], rows: S['rows'], r: Row): Row {
  const out = { ...r }
  for (let i = 0; i < 3; i++) for (const d of defs) if (d.key.every(k => out[k])) { const m = rows[d.id].find(x => keyOf(d, x) === keyOf(d, out)); if (m) for (const k of d.cols) if (!out[k] || home(defs, k) === d) out[k] = m[k] }
  return out
}
const most = (v: string[]) => [...new Set(v)].sort((a, b) => v.filter(x => x === b).length - v.filter(x => x === a).length)[0]
/** Join the old tables and split them into the new ones. Where copies disagree, the commonest value wins. A row without its whole key can’t be kept. */
function rebuild(from: Def[], rows: S['rows'], to: Def[]): S['rows'] {
  if (JSON.stringify(from) === JSON.stringify(to)) return rows
  const all = from.flatMap(d => rows[d.id].map(r => extend(from, rows, r)))
  return Object.fromEntries(to.map(d => {
    const was = from.find(x => x.id === d.id), groups = new Map<string, Row[]>()
    for (const r of all) if (d.key.every(k => r[k])) groups.set(keyOf(d, r), [...(groups.get(keyOf(d, r)) ?? []), r])
    return [d.id, [...groups].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, g]) => { const old = was && rows[d.id].find(r => keyOf(d, r) === k); return Object.fromEntries(d.cols.map(col => [col, old?.[col] ?? most(g.map(r => r[col] ?? (col === 'paid' ? r.price : undefined)).filter(x => x !== undefined) as string[])])) as Row })]
  }))
}
const now = (s: S, c: C) => { const defs = shape(c); return { defs, rows: rebuild(s.defs, s.rows, defs) } }
const facts = (s: S, c: C) => { const { defs, rows } = now(s, c), all = defs.flatMap(d => rows[d.id].map(r => extend(defs, rows, r))); return { books: new Set(all.map(r => r.title).filter(Boolean) as string[]), readers: new Set(all.map(r => r.reader).filter(Boolean) as string[]) } }
/** Every name publisher P1 goes by, in any table. */
function names(s: S, c: C) { const { defs, rows } = now(s, c); return [...new Set(defs.flatMap(d => (d.cols.includes('pname') ? rows[d.id].filter(r => (d.cols.includes('pub') ? r.pub === 'P1' : false)).map(r => r.pname!) : [])))] }
const wrongReceipts = (s: S, c: C) => { const { defs, rows } = now(s, c); return rows.lines.filter(r => { const x = extend(defs, rows, r); return s.receipts[`${r.order}+${r.book}`] !== (c.paid ? x.paid : x.price) }).length }

const closure = (x: Col[]) => { const o = new Set(x); for (let i = 0; i < 4; i++) for (const [l, r] of FDS) if (l.every(k => o.has(k))) r.forEach(k => o.add(k)); return o }
const seen: Record<string, 1 | 2 | 3> = {}
/** Highest normal form up to the third, from the dependencies alone. */
function form(cols: Col[]): 1 | 2 | 3 {
  const id = cols.join(); if (seen[id]) return seen[id]
  const sets = Array.from({ length: 2 ** cols.length - 1 }, (_, i) => cols.filter((_, j) => ((i + 1) >> j) & 1)).sort((a, b) => a.length - b.length), keys: Col[][] = []
  for (const x of sets) { const c = closure(x); if (cols.every(k => c.has(k)) && !keys.some(k => k.every(q => x.includes(q)))) keys.push(x) }
  const free = cols.filter(k => !keys.some(x => x.includes(k))) // columns in no key
  const part = sets.some(x => keys.some(k => x.length < k.length && x.every(q => k.includes(q))) && free.some(k => closure(x).has(k)))
  const via = sets.some(x => { const c = closure(x); return !cols.every(k => c.has(k)) && free.some(k => !x.includes(k) && c.has(k)) })
  return (seen[id] = part ? 1 : via ? 2 : 3)
}
const lowest = (c: C) => Math.min(...shape(c).map(d => form(d.cols)))
/** Fewest tables that can be joined to get these columns, starting from one that holds the key you have. */
function tables(c: C, start: Col, want: Col[]) {
  const defs = shape(c); let best = 9
  for (let m = 1; m < 2 ** defs.length; m++) for (const first of defs) {
    const pick = defs.filter((_, i) => (m >> i) & 1); if (pick.length >= best || !pick.includes(first) || !first.cols.includes(start)) continue
    const have = new Set(first.cols), left = pick.filter(d => d !== first)
    for (let i = 0; i < 4; i++) for (const d of left) if (d.key.every(k => have.has(k))) d.cols.forEach(k => have.add(k))
    if (left.every(d => d.key.every(k => have.has(k))) && want.every(k => have.has(k))) best = pick.length
  }
  return best
}
const bookPage = (c: C) => tables(c, 'book', ['title', 'price', 'pname']), orderPage = (c: C) => tables(c, 'order', ['town', 'title', c.paid ? 'paid' : 'price'])
const busy = (c: C) => (+c.views * bookPage(c) + ORDERS * orderPage(c)) / LIMIT

const load = (s: S, c: C) => { const n = now(s, c); s.rows = structuredClone(n.rows); s.defs = n.defs; s.hits = []; s.changed = 0; s.refused = false; s.lost = [] }
const set = (s: S, d: Def, i: number, col: Col, v: string) => { s.rows[d.id][i][col] = v; s.hits.push(`${d.id}:${i},${d.cols.indexOf(col)}`); s.changed++ }
const rows1 = (n: number) => `${n} ${n === 1 ? 'row' : 'rows'}`
function rename(s: S, c: C) {
  load(s, c); const old = NAMES[s.name], next = NAMES[++s.name], at = home(s.defs, 'pname')!
  s.rows[at.id].forEach((r, i) => { if (r.pname === old) set(s, at, i, 'pname', next) })
  if (c.sync === 'same') copies(s, at)
  const n = names(s, c).length; s.did = 'rename'
  s.note = `${rows1(s.changed)} changed. ${n > 1 ? `Publisher P1 now goes by ${n} names.` : `P1 is ${next} everywhere.`}`
}
/** Bring every copied publisher name into line with its home. */
function copies(s: S, at: Def) { for (const d of s.defs) if (d !== at && d.cols.includes('pname')) s.rows[d.id].forEach((r, i) => { const v = extend(s.defs, s.rows, { pub: r.pub }).pname!; if (r.pname !== v) set(s, d, i, 'pname', v) }) }
function add(s: S, c: C) {
  load(s, c); s.did = 'add'; const d = s.defs.find(x => x.id === 'books')
  if (!d) { s.refused = true; s.note = 'Refused. A row here needs an order number, and nobody has ordered Low Water yet.'; return }
  const full = extend(s.defs, s.rows, { pub: 'P2' }), row: Row = { book: 'B5', title: 'Low Water', price: '£12.99', pub: 'P2', pname: full.pname ?? 'Moth Press' }
  s.rows.books.push(Object.fromEntries(d.cols.map(k => [k, row[k]]))); s.hits = [`books:${s.rows.books.length - 1}`]; s.changed = 1; s.note = 'Low Water is in the catalogue, before anyone has bought it.'
}
function sign(s: S, c: C) {
  load(s, c); s.did = 'sign'; if (!s.rows.pubs) { s.refused = true; s.note = 'Refused. There’s no table for publishers, and Fern Row has no books here yet.'; return }
  s.rows.pubs.push({ pub: 'P4', pname: 'Fern Row' }); s.hits = [`pubs:${s.rows.pubs.length - 1}`]; s.changed = 1; s.note = 'Fern Row is on file, before its first book arrives.'
}
function cancel(s: S, c: C) {
  load(s, c); const a = facts(s, c); for (const id of ['lines', 'orders']) if (s.rows[id]) { const n = s.rows[id].length; s.rows[id] = s.rows[id].filter(r => r.order !== '105'); s.changed += n - s.rows[id].length }
  const b = facts(s, c); s.lost = [...[...a.books].filter(x => !b.books.has(x)), ...[...a.readers].filter(x => !b.readers.has(x)).map(x => `reader ${x}`)]; s.did = 'cancel'
  s.note = `Order 105 is gone${s.lost.length ? `, and so is all we knew about ${s.lost.join(' and ')}` : '. The book and the reader are still there'}.`
}
function raise(s: S, c: C) {
  load(s, c); const d = home(s.defs, 'price')!; s.rows[d.id].forEach((r, i) => { if (r.book === 'B1') set(s, d, i, 'price', '£16.99') }); s.did = 'raise'; const w = wrongReceipts(s, c)
  s.note = `The Salt Orchard is £16.99 now. ${w ? `${w} old ${w === 1 ? 'receipt no longer shows' : 'receipts no longer show'} what was paid.` : 'Old receipts still show what was paid.'}`
}
const init = (c: C): S => { const d0 = shape({ ...c, orders: false, readers: false, books: false, pubs: false, paid: true, copy: 'none' }), defs = shape(c); return { defs, rows: structuredClone(rebuild(d0, { lines: WIDE }, defs)), name: 0, hits: [], changed: 0, did: '', refused: false, lost: [], receipts: Object.fromEntries(WIDE.map(r => [`${r.order}+${r.book}`, r.paid!])), note: '' } }

function view(s: S, c: C): Scene {
  const { defs, rows } = now(s, c), same = JSON.stringify(defs) === JSON.stringify(s.defs), many = names(s, c).length > 1, right = NAMES[s.name], out: STable[] = []
  let x = 15, y = 62, tall = 0
  for (const d of defs) {
    const w = d.cols.reduce((a, k) => a + Math.max(HEAD[k].length + (d.key.includes(k) ? 2 : 0), ...rows[d.id].map(r => (r[k] ?? '').length)) * 7 + 18, 0), h = (rows[d.id].length + 1) * 23
    if (x > 15 && x + w > 705) { x = 15; y += tall + 44; tall = 0 }
    const marks: Record<string, Tone> = {}; rows[d.id].forEach((r, i) => { if (many && d.cols.includes('pname') && r.pub === 'P1' && r.pname !== right) marks[`${i},${d.cols.indexOf('pname')}`] = 'bad' }); if (same) for (const q of s.hits) if (q.startsWith(d.id + ':')) marks[q.slice(d.id.length + 1)] = 'ok'
    out.push({ id: d.id, x, y, title: `${d.name} (${form(d.cols)}NF)`, cols: d.cols.map(k => HEAD[k] + (d.key.includes(k) ? ' •' : '')), rows: rows[d.id].map(r => d.cols.map(k => r[k] ?? '')), marks }); x += w + 24; tall = Math.max(tall, h)
  }
  return { h: 500, tables: out, texts: [{ id: 'k', x: 15, y: 20, t: '• marks the key: the columns that pick out one row', tone: 'dim' }, ...(many ? [{ id: 'm', x: 705, y: 20, align: 'end' as const, t: `P1 is called: ${names(s, c).join(', ')}`, tone: 'bad' as Tone }] : [])] }
}
const TIDY = { orders: true, readers: true, books: true, pubs: true }
const lab: Lab<S, C> = {
  still: true, cfg: { orders: false, readers: false, books: false, pubs: false, paid: true, copy: 'none', sync: 'none', views: '1500' },
  controls: [
    { id: 'orders', label: 'Give orders their own table', kind: 'toggle', note: 'Which reader placed it' },
    { id: 'readers', label: 'Give readers their own table', kind: 'toggle', note: 'Where they live' },
    { id: 'books', label: 'Give books their own table', kind: 'toggle', note: 'Title, today’s price, publisher' },
    { id: 'pubs', label: 'Give publishers their own table', kind: 'toggle', note: 'Their name' },
    { id: 'paid', label: 'Keep the price each reader paid', kind: 'toggle', note: 'Otherwise a receipt shows today’s price' },
    { id: 'copy', label: 'Copy something on purpose', kind: 'choice', options: [{ value: 'none', label: 'Nothing' }, { value: 'pub', label: 'Publisher’s name onto each book' }, { value: 'title', label: 'Title onto each order line' }], when: c => c.books },
    { id: 'sync', label: 'Who keeps the copy right?', kind: 'choice', options: [{ value: 'none', label: 'Whoever remembers' }, { value: 'night', label: 'A job, every night' }, { value: 'same', label: 'The same transaction' }], when: c => c.books && c.copy !== 'none' },
    { id: 'views', label: 'Book pages a second', kind: 'choice', options: [{ value: '1500', label: '1,500, a normal day' }, { value: '6000', label: '6,000, sale day' }] },
  ],
  init, view,
  actions: [
    { id: 'rename', label: 'Rename the publisher', when: s => s.name < NAMES.length - 1, run: rename },
    { id: 'add', label: 'List a new book', when: s => !(s.rows.books ?? []).some(r => r.book === 'B5'), run: add },
    { id: 'sign', label: 'Sign a new publisher', when: s => !(s.rows.pubs ?? []).some(r => r.pub === 'P4'), run: sign },
    { id: 'cancel', label: 'Cancel order 105', when: s => s.rows.lines.some(r => r.order === '105'), run: cancel },
    { id: 'raise', label: 'Raise a price', run: raise },
    { id: 'night', label: 'Let a night pass', when: (_s, c) => c.sync === 'night' && c.copy === 'pub' && c.books && c.pubs, run: (s, c) => { load(s, c); copies(s, home(s.defs, 'pname')!); s.did = 'night'; s.note = `The nightly job corrected ${rows1(s.changed)}.` } },
  ],
  say: (s, c) => s.note || (lowest(c) === 3 ? 'Every column depends on the key of its own table, and on nothing else.' : lowest(c) === 2 ? 'Some column depends on another column that isn’t a key.' : 'Some columns depend on only part of the key, so their values are repeated.'),
  readouts: (s, c) => { const n = names(s, c).length, w = wrongReceipts(s, c); return [{ name: 'Lowest normal form', value: `${lowest(c)}NF`, tone: lowest(c) === 3 ? 'ok' : 'plain' }, { name: 'Names for publisher P1', value: String(n), tone: n > 1 ? 'bad' : 'ok' }, { name: 'Wrong receipts', value: String(w), tone: w ? 'bad' : 'ok' }, { name: 'Database busy', value: `${Math.round(busy(c) * 100)}%, ${bookPage(c)} ${bookPage(c) === 1 ? 'table' : 'tables'} a page`, tone: busy(c) > 1 ? 'bad' : busy(c) > 0.7 ? 'warn' : 'plain' }] },
  missions: {
    explore: {
      title: 'Three ordinary days, one bad table', say: 'Everything about every order is in one table. Look down the Publisher column first: somebody typed those by hand. Now **do what a shop does**: rename a publisher, list a new book, cancel an order.',
      setup: { cfg: {} },
      tasks: [{ text: 'Rename the publisher, and find it still has more than one name', done: h => h.s.name > 0 && names(h.s, h.c).length > 1 }, { text: 'Try to list a book nobody has ordered yet', done: h => h.s.refused && h.s.did === 'add' }, { text: 'Cancel an order, and lose a book along with it', done: h => h.s.lost.some(x => !x.startsWith('reader')) }],
      hints: ['The rename changes every row that says “Tern Books”, letter for letter.', 'Press List a new book, and read the message under the table.', 'Order 105 is the only one for Daughters-in-Law. Cancel it and look for the book.'],
      learned: 'These have names: an update anomaly, an insertion anomaly and a deletion anomaly. All three come from keeping facts about different things in one row.',
      solve: [['do', 'rename'], ['do', 'add'], ['do', 'cancel']],
    },
    simulate: {
      title: 'Give each fact one home', say: 'Ask of each column: what does it tell you about? A title is about a book. A town is about a reader. **Move each one to a table of its own kind**, and watch the normal form in brackets.',
      setup: { cfg: {} },
      tasks: [{ text: 'Reach 2NF: nothing depends on only part of a key', done: h => lowest(h.c) >= 2 }, { text: 'Reach 3NF: nothing depends on a column that isn’t a key', done: h => lowest(h.c) === 3 }, { text: 'Rename the publisher by changing a single row', done: h => h.s.did === 'rename' && h.s.changed === 1 && names(h.s, h.c).length === 1 && JSON.stringify(h.s.defs) === JSON.stringify(shape(h.c)) }],
      hints: ['The big table’s key is order and book together. Which columns need only the order? Which need only the book?', 'A town depends on the reader, who isn’t the key of an order. A publisher’s name depends on the publisher.', 'With all four tables pulled out, press Rename the publisher.'],
      learned: 'In 3NF every column says something about the key of its table, and about nothing else. A change then has one place to go.',
      solve: [['set', { orders: true }], ['set', { books: true }], ['set', { readers: true }], ['set', { pubs: true }], ['do', 'rename']],
    },
    break: {
      title: 'Too tidy, then too careless', say: 'Theo likes the clean tables so much that he removes Paid too: “The price is on the book already.” Then sale day comes. **Find what goes wrong** with too few copies, and with a careless one.',
      setup: { cfg: TIDY },
      tasks: [{ text: 'Change what an old receipt says a reader paid', done: h => !h.c.paid && h.s.did === 'raise' && wrongReceipts(h.s, h.c) > 0 }, { text: 'Get the database over 100% busy with every table in 3NF', done: h => lowest(h.c) === 3 && busy(h.c) > 1 }, { text: 'Copy the publisher’s name onto each book, then leave an old name behind', done: h => h.c.copy === 'pub' && h.c.pubs && h.c.books && h.s.did === 'rename' && names(h.s, h.c).length > 1 }],
      hints: ['Switch off “Keep the price each reader paid”, then raise a price.', 'Set the book pages to 6,000 a second. Each one looks in two tables.', 'Choose to copy the publisher’s name, leave “Whoever remembers”, and rename the publisher.'],
      learned: 'Paid and Price look alike, and they’re different facts: one is about a sale, the other about today. A real copy is a choice, and somebody has to keep it right.',
      solve: [['set', { paid: false }], ['do', 'raise'], ['set', { views: '6000' }], ['set', { copy: 'pub' }], ['do', 'rename']],
    },
    fix: {
      title: 'One copy, on purpose', say: 'Sale day: 6,000 book pages a second, and the database can’t keep up. The titles have been copied onto the order lines, which hasn’t helped. **Choose the copy that does help**, and decide who keeps it right.',
      setup: { cfg: { ...TIDY, copy: 'title', views: '6000' } },
      tasks: [{ text: 'Get the database under 70% busy, with publishers still in a table of their own', done: h => busy(h.c) < 0.7 && h.c.pubs && h.c.views === '6000' }, { text: 'Rename the publisher with the copies right straight away', done: h => h.s.did === 'rename' && h.c.copy === 'pub' && h.c.pubs && h.c.books && names(h.s, h.c).length === 1 }, { text: 'Raise a price, and keep every receipt right', done: h => h.s.did === 'raise' && h.c.copy === 'pub' && h.c.paid && wrongReceipts(h.s, h.c) === 0 }],
      hints: ['Which page is asked for most, and which table does it visit for a single word?', 'The name must change in both places or in neither.', 'Use “The same transaction”, rename, then raise a price.'],
      learned: 'The Books table is back in 2NF, on purpose. A rename now writes three rows instead of one, perhaps once a year. In return, thousands of reads a second do half the work.',
      solve: [['set', { copy: 'pub' }], ['set', { sync: 'same' }], ['do', 'rename'], ['do', 'raise']],
    },
  },
  prove: {
    title: 'Design the tables for sale day', say: 'We’ll run a week on your design: a rename, a new book, a new publisher, a cancelled order, a price rise, and **6,000 book pages a second**. Nothing may be lost or contradict itself, and the database must stay under 70% busy.',
    start: { orders: true, books: true, views: '6000' }, hints: ['Give each kind of thing its own table first: orders, readers, books, publishers.', 'Then find the page that’s asked for most, and save it one lookup.', 'Copy the publisher’s name onto each book, in the same transaction. Keep the price paid.'],
    checks: c0 => {
      const c = { ...c0, views: '6000' }, run = (f: (s: S, c: C) => void) => { const s = init(c); f(s, c); return s }, r = names(run(rename), c), a = run(add), p = run(sign), x = run(cancel), w = wrongReceipts(run(raise), c), b = busy(c)
      return [
        { name: 'After the rename', pass: r.length === 1, got: r.length === 1 ? 'One name everywhere' : `P1 is called ${r.join(', ')}`, want: 'one name at once' },
        { name: 'A new book and a new publisher', pass: !a.refused && !p.refused, got: a.refused ? 'The book was refused: it needs an order number' : p.refused ? 'The publisher was refused: there’s no table for it' : 'Both on file', want: 'both on file' },
        { name: 'A cancelled order', pass: !x.lost.length, got: x.lost.length ? `Lost ${x.lost.join(' and ')}` : 'Only the order went', want: 'nothing else lost' },
        { name: 'Old receipts', pass: w === 0, got: w ? `${w} show the wrong price` : 'All show what was paid', want: 'none changed' },
        { name: 'Sale day', pass: b < 0.7, got: `${num(b * LIMIT)} lookups a second, ${Math.round(b * 100)}% busy`, want: 'under 70%' },
      ]
    },
    answer: { ...TIDY, paid: true, copy: 'pub', sync: 'same' }, wrong: [{ ...TIDY }, { ...TIDY, copy: 'pub', sync: 'night' }, { ...TIDY, copy: 'title', sync: 'same' }, { ...TIDY, paid: false, copy: 'pub', sync: 'same' }, { orders: false, books: false }, { ...TIDY, readers: false, copy: 'pub', sync: 'same' }, { ...TIDY, pubs: false }],
    questions: [
      { kind: 'choice', ask: 'A table of class bookings has the key (pupil, class). Its other columns are the pupil’s birthday and the mark. What’s wrong?', options: [{ text: 'The mark depends on both parts of the key', why: 'It should. A mark is about one pupil in one class.' }, { text: 'The birthday depends on the pupil alone', right: true, why: 'Yes. It’s repeated for every class the pupil takes. That breaks 2NF.' }, { text: 'The key has two columns', why: 'That’s allowed, and often right.' }] },
      { kind: 'order', ask: 'Put the steps in the order you’d take them.', items: ['Put one value in each cell', 'Move out what depends on only part of the key', 'Move out what depends on a column that isn’t a key', 'Measure the busiest reads', 'Copy one value on purpose, and say who keeps it right'], right: 'Right. That’s 1NF, 2NF and 3NF. Then you measure, and copy only what the numbers ask for.', wrong: 'Start with 1NF, then parts of a key, then columns that aren’t keys. A copy comes last, once you’ve measured a need for it.' },
      { kind: 'choice', ask: 'An invoice stores the customer’s address, which is also in the customer table. Should you remove it from the invoice?', options: [{ text: 'Yes, it’s a duplicate', why: 'When the customer moves, every old invoice would change address.' }, { text: 'No, it records where this invoice was sent', right: true, why: 'Yes. It’s a different fact that happened to have the same value on the day.' }, { text: 'Yes, and link to the customer instead', why: 'The link leads to where they live now, which may not be where this was sent.' }] },
      { kind: 'number', ask: 'A comment count is stored on each article. It’s read 3,000 times a second and changes 2 times a second. Counting afresh costs 40 lookups; the stored count costs 1. How many lookups a second does it save on reads?', unit: 'lookups', answer: 117000, within: 0, right: 'Right: 3,000 × 39. Against that, two extra writes a second is a good trade.', wrong: 'Each read saves 40 − 1 lookups. Multiply by the reads a second.' },
    ],
    model: 'We keep five tables: order lines, orders, readers, books and publishers. Each is in **3NF**, except books.\n\nBooks also holds a **copy of the publisher’s name**. The book page needs it 6,000 times a second, and without the copy that’s a second lookup each time. The publishers table is still where the name lives. A rename changes it there and on every book in the same transaction.\n\nThat makes a rename slower for a publisher with thousands of books. It happens about once a year. We considered a nightly job, but the shop would show the old name for up to a day.\n\nThe price paid stays on the order line. It’s a fact about the sale.',
    checklist: ['Says which table each fact lives in', 'Names the busy read that justifies the copy', 'Says how the copy is kept right, and what that costs', 'Tells a copy apart from a fact about the past'],
    compare: { head: ['Choice', 'Gives you', 'Costs you'], rows: [['One wide table', 'Every read in one place', 'Anomalies: changes missed, facts lost'], ['Tables in 3NF', 'One place for each change', 'Joins on every read'], ['A copy, same transaction', 'Quick reads, never out of step', 'Slower writes'], ['A copy, updated later', 'Quick reads and quick writes', 'Out of date for a while'], ['A cache', 'Tables stay as they are', 'Another system, also out of date for a while']] },
  },
}
export default lab
