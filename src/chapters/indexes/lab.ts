import { num, sum, type Lab } from '../../lab/kit.ts'
import type { SCell, SGrid, Scene, Tone } from '../../scene/types.ts'

// Up to 42 real rows, 3 to a page, kept in the order they arrived. Each index is a real B-tree with 4 entries to a page: it’s built by
// inserting the rows one at a time, and searched by walking it. “Pages here” counts the pages those walks touch.
// The same steps are then priced for a full-size table: 50 rows or 200 index entries to a page, so the tree has as many levels as it takes for 200^levels to hold every row.
// To save a row: write its table page, then for every index walk down the levels and write one leaf. (Splits add under 2% at full size and are left out there.)
// Every save is counted as touching every index. That’s true of a new row; for a changed row some databases can skip indexes on columns that stayed the same. A page takes 0.1 ms; the disk manages 100,000 a second. The busy hour has 2,500 saves and 1,200 searches a second.
// The database uses an index only if it starts with the column you ask for. (A real one might also scan part of a “price, author” index for “under £10”; that’s left out.)
const CAP = 4, PER = 3, FAN = 200, ROWS = 50, SAVES = 2500, DISK = 100000
type Col = 'author' | 'price' | 'title'
type Key = (string | number)[]
const BOOKS = `Fog,Hale,12;Orchard,Cole,15;Rivers,Bly,10;Clock,Eyre,9;Salt,Cole,7;Harbour,Dunn,14;Attic,Ash,6;Lantern,Hale,8;Moss,Frost,11;Tide,Bly,13;Ember,Gray,5;Nettle,Dunn,9
Quarry,Ivey,16;Birch,Ash,12;Kettle,Cole,11;Paper,Eyre,7;Violet,Gray,14;Copper,Frost,8;Jetty,Bly,6;Wren,Hale,10;Dusk,Ivey,13;Island,Dunn,12;Gale,Eyre,15;Umber,Cole,8
Larch,Ash,9;Slate,Gray,11;Bramble,Frost,16;Yarrow,Ivey,7;Hollow,Bly,15;Pebble,Hale,5;Cinder,Dunn,10;Marrow,Eyre,12;Thaw,Gray,8;Acorn,Ivey,9;Zephyr,Cole,14;Oxbow,Frost,13
Linnet,Bly,9;Flint,Ash,11;Raven,Hale,6;Dial,Gray,10;Sorrel,Eyre,8;Beacon,Dunn,7`.split(/[;\n]/).map(r => { const [title, author, price] = r.split(','); return { title, author, price: +price } })
const INDEX: { id: 'author' | 'price' | 'title' | 'ap' | 'pa'; name: string; cols: Col[] }[] = [{ id: 'author', name: 'author', cols: ['author'] }, { id: 'title', name: 'title', cols: ['title'] }, { id: 'price', name: 'price', cols: ['price'] }, { id: 'ap', name: 'author, price', cols: ['author', 'price'] }, { id: 'pa', name: 'price, author', cols: ['price', 'author'] }]
// `all` rows match the first column at full size, `some` also match the second. `take` stops early.
const QS: { name: string; col: Col | null; eq?: string; below?: number; take?: number; all: number; some: number; per: number; max: number }[] = [
  { name: 'Books by Cole', col: 'author', eq: 'Cole', all: 40, some: 40, per: 400, max: 50 },
  { name: 'Books by Cole under £10', col: 'author', eq: 'Cole', below: 10, all: 40, some: 8, per: 300, max: 15 },
  { name: 'The three cheapest books', col: 'price', take: 3, all: 3, some: 3, per: 200, max: 10 },
  { name: 'The book called Rivers', col: 'title', eq: 'Rivers', all: 1, some: 1, per: 300, max: 10 },
  { name: 'Titles with “ar” in them', col: null, all: 0, some: 0, per: 0, max: 0 },
]
type C = { q: string; n: string; author: boolean; title: boolean; price: boolean; ap: boolean; pa: boolean; extra: number; rows: number }
interface Page { k: Key[]; c?: number[] }
interface Tree { root: number; pages: Page[] }
interface Step { at: 'index' | 'table'; p: number }
interface S { n: number; q: number; idx: string | null; steps: Step[]; pos: number; found: number[]; save: { index: string; read: number; wrote: number; split: number }[] | null }

const cmp = (a: Key, b: Key) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return a.length - b.length }
/** Insert one key. Returns the pages read on the way down, the pages written, and how many split. */
function insert(t: Tree, key: Key) {
  const path: number[] = [], wrote = new Set<number>(); let p = t.root, split = 0
  for (;;) { path.push(p); const g = t.pages[p]; if (!g.c) break; p = g.c[g.k.filter(s => cmp(s, key) <= 0).length] }
  const leaf = t.pages[p]; leaf.k.splice(leaf.k.filter(k => cmp(k, key) < 0).length, 0, key); wrote.add(p)
  for (let d = path.length - 1; d >= 0; d--) {
    const id = path[d], g = t.pages[id]; if (g.k.length <= CAP) break
    const m = Math.ceil(g.k.length / 2), up = g.k[m], right: Page = g.c ? { k: g.k.slice(m + 1), c: g.c.slice(m + 1) } : { k: g.k.slice(m) }
    g.k = g.k.slice(0, m); if (g.c) g.c = g.c.slice(0, m + 1)
    const r = t.pages.push(right) - 1; split++; wrote.add(id).add(r)
    if (d === 0) { t.root = t.pages.push({ k: [up], c: [id, r] }) - 1; wrote.add(t.root) } else { const u = t.pages[path[d - 1]], i = u.c!.indexOf(id); u.k.splice(i, 0, up); u.c!.splice(i + 1, 0, r); wrote.add(path[d - 1]) }
  }
  return { read: path, wrote: [...wrote], split }
}
const keyOf = (cols: Col[], i: number): Key => [...cols.map(c => BOOKS[i][c]), i]
const build = (cols: Col[], n: number) => { const t: Tree = { root: 0, pages: [{ k: [] }] }; for (let i = 0; i < n; i++) insert(t, keyOf(cols, i)); return t }
const levels = (t: Tree) => { const out: number[][] = [[t.root]]; while (t.pages[out.at(-1)![0]].c) out.push(out.at(-1)!.flatMap(p => t.pages[p].c!)); return out }
const has = (c: C, id: string) => c[id as 'ap']
const cols = (id: string) => INDEX.find(x => x.id === id)!.cols

/** Pages a question reads in the full-size table through this index, or by reading the whole table. */
const height = (n: number) => Math.ceil(Math.log(n) / Math.log(FAN) - 1e-9)
const second = (q: (typeof QS)[0], id: string) => q.below !== undefined && cols(id)[1] === 'price'
const full = (q: (typeof QS)[0], id: string | null, n: number) => (id === null ? n / ROWS : height(n) + (second(q, id) ? q.some : q.all))
/** The database takes the usable index that reads the fewest pages. */
const choose = (c: C, qi: number): string | null => { const q = QS[qi]; return INDEX.filter(x => has(c, x.id) && x.cols[0] === q.col).map(x => x.id).sort((a, b) => full(q, a, 2e6) - full(q, b, 2e6))[0] ?? null }
const pages = (c: C, qi: number) => full(QS[qi], choose(c, qi), +c.n)
const count = (c: C) => INDEX.filter(x => has(c, x.id)).length + c.extra
const savePages = (c: C) => 1 + count(c) * (height(+c.n) + 1)
const busy = (c: C) => (SAVES * savePages(c) + sum(QS.map((q, i) => q.per * pages(c, i)))) / DISK
const quick = (c: C) => QS.every((q, i) => !q.max || pages(c, i) <= q.max)

/** Walk the real tree (or the whole table) and list every page in the order it’s read. */
function walk(c: C, qi: number, n: number): { idx: string | null; steps: Step[]; found: number[] } {
  const q = QS[qi], idx = choose(c, qi), steps: Step[] = [], found: number[] = [], seen = new Set<number>()
  const table = (r: number) => { const p = Math.floor(r / PER); if (!seen.has(p)) { seen.add(p); steps.push({ at: 'table', p }) } }
  const ok = (r: number) => { const b = BOOKS[r]; return q.col === null ? /ar/i.test(b.title) : (q.eq === undefined || b[q.col] === q.eq) && (q.below === undefined || b.price < q.below) }
  if (idx === null) { for (let r = 0; r < n; r++) { table(r); if (ok(r)) found.push(r) } if (q.take) found.sort((a, b) => BOOKS[a].price - BOOKS[b].price).splice(q.take); return { idx, steps, found } }
  const t = build(cols(idx), n), from: Key = q.eq === undefined ? [] : [q.eq], leaves = levels(t).at(-1)!
  let p = t.root; while (t.pages[p].c) { steps.push({ at: 'index', p }); p = t.pages[p].c![t.pages[p].k.filter(s => cmp(s, from) <= 0).length] }
  for (let l = leaves.indexOf(p); l < leaves.length; l++) {
    steps.push({ at: 'index', p: leaves[l] })
    for (const k of t.pages[leaves[l]].k) {
      if (cmp(k, from) < 0) continue
      if ((q.eq !== undefined && k[0] !== q.eq) || (second(q, idx) && +k[1] >= q.below!) || (q.take && found.length >= q.take)) return { idx, steps, found }
      const r = k.at(-1) as number; table(r); if (ok(r)) found.push(r)
    }
  }
  return { idx, steps, found }
}
const start = (s: S, c: C, pos: number) => { const w = walk(c, +c.q, s.n); Object.assign(s, w, { q: +c.q, pos: Math.min(pos, w.steps.length), save: null }) }
const live = (s: S, c: C) => s.steps.length > 0 && s.q === +c.q && s.idx === choose(c, s.q)
const big = (n: number) => (n >= 1e6 ? `${n / 1e6} million` : num(n))
const cut = (t: string, w: number) => t.slice(0, Math.max(1, Math.floor((w + 2) / 6.6)))
const short = (k: Key) => k.slice(0, -1).map(x => (typeof x === 'string' && k.length > 2 ? x.slice(0, 5) : x)).join(' ')

function view(s: S, c: C): Scene {
  const id = choose(c, +c.q), on = live(s, c), done = on ? s.steps.slice(0, s.pos) : [], now = on && s.pos < s.steps.length ? s.steps[s.pos - 1] : undefined, all = on && s.pos >= s.steps.length
  const tone = (at: Step['at'], p: number): Tone => (now?.at === at && now.p === p ? 'warn' : done.some(x => x.at === at && x.p === p) ? 'info' : 'plain'), hit = (r: number) => on && s.found.includes(r) && done.some(x => x.at === 'table' && x.p === Math.floor(r / PER))
  const grids: SGrid[] = [], texts: Scene['texts'] = []
  if (id) {
    const t = build(cols(id), s.n), L = levels(t), leaves = L.at(-1)!, slot = Math.min(110, 690 / leaves.length), w = slot - 5, x0 = 15 + (690 - slot * leaves.length) / 2, mid: Record<number, number> = {}
    leaves.forEach((p, i) => { const x = x0 + i * slot; mid[p] = x + w / 2; grids.push({ id: 'i' + p, x, y: 148, cols: 1, wide: w, size: 18, cells: Array.from({ length: CAP }, (_, j): SCell => { const k = t.pages[p].k[j]; return k ? { t: cut(short(k), w), tone: all && s.found.includes(k.at(-1) as number) ? 'ok' : tone('index', p), solid: now?.at === 'index' && now.p === p } : { tone: 'dim' } }) }) })
    for (let d = L.length - 2; d >= 0; d--) { const room = Math.min(56, (690 / L[d].length - 8) / CAP); L[d].forEach((p, i) => { const g = t.pages[p], cx = sum(g.c!.map(k => mid[k])) / g.c!.length, W = g.k.length * room, x = Math.min(705 - W, Math.max(L[d].length > 1 ? 15 + (i * 690) / L[d].length : 15, cx - W / 2)); mid[p] = x + W / 2; grids.push({ id: 'i' + p, x, y: 148 - (L.length - 1 - d) * 48, cols: g.k.length, wide: room, size: 22, cells: g.k.map(k => ({ t: cut(short(k), room), tone: tone('index', p), solid: now?.at === 'index' && now.p === p })) }) }) }
    texts.push({ id: 'ti', x: 15, y: 20, t: `Index on ${INDEX.find(x => x.id === id)!.name}: ${t.pages.length} ${t.pages.length === 1 ? 'page' : 'pages'}, ${L.length} ${L.length === 1 ? 'level' : 'levels'}`, size: 'md' })
  } else texts.push({ id: 'ti', x: 15, y: 20, t: `No index starts with ${QS[+c.q].col ? `the ${QS[+c.q].col}` : 'what you’re looking for'}.`, size: 'md', tone: 'warn' }, { id: 'tn', x: 15, y: 42, t: 'The database has to read every page of the table.', tone: 'dim' })
  const P = Math.ceil(s.n / PER), w = Math.min(110, 690 / P) - 5
  for (let p = 0; p < P; p++) grids.push({ id: 't' + p, x: 15 + p * (w + 5), y: 272, cols: 1, wide: w, size: 18, cells: Array.from({ length: PER }, (_, j): SCell => { const r = p * PER + j; return r < s.n ? { t: cut(BOOKS[r].title, w), tone: hit(r) ? 'ok' : tone('table', p), solid: hit(r) || (now?.at === 'table' && now.p === p) } : { tone: 'dim' } }) })
  const h = +c.n
  texts.push({ id: 'tt', x: 15, y: 262, t: `The table: ${s.n} books on ${P} ${P === 1 ? 'page' : 'pages'}, in the order they arrived`, size: 'md' }, { id: 'st', x: 705, y: 20, align: 'end', size: 'md', t: s.save ? `Saved: ${sum(s.save.map(x => x.read + x.wrote)) + 1} pages${sum(s.save.map(x => x.split)) ? `, ${sum(s.save.map(x => x.split))} split` : ''}` : on ? `${s.pos} of ${s.steps.length} pages read` : '', tone: 'info' })
  return {
    h: 520, grids, texts,
    tables: [{ id: 'qs', x: 15, y: 368, w: 690, act: 'ask', title: 'Click a question to ask it', cols: ['Question', 'Index it uses', 'Pages here', `Pages at ${big(h)}`, 'Allowed'], rows: QS.map((q, i) => { const x = choose(c, i); return [q.name, x ? INDEX.find(y => y.id === x)!.name : 'none, reads it all', walk(c, i, s.n).steps.length, num(pages(c, i)), q.max || 'any'] }), marks: Object.fromEntries(QS.flatMap((q, i): [string, Tone][] => [...(i === +c.q ? [[String(i), 'info'] as [string, Tone]] : []), ...(q.max ? [[`${i},3`, pages(c, i) <= q.max ? 'ok' : 'bad'] as [string, Tone]] : [])])) }],
  }
}
const lab: Lab<S, C> = {
  still: true, cfg: { q: '3', n: '2000000', author: false, title: false, price: false, ap: false, pa: false, extra: 0, rows: 36 },
  controls: [
    { id: 'q', label: 'Question', kind: 'choice', options: QS.map((q, i) => ({ value: String(i), label: q.name })) },
    ...INDEX.map(x => ({ id: x.id, label: `Index on ${x.name}`, kind: 'toggle' as const })),
    { id: 'extra', label: 'Other indexes, “just in case”', kind: 'number', min: 0, max: 8, note: 'On weight, colour, number of pages and so on' },
    { id: 'n', label: 'Books in the full-size table', kind: 'choice', options: [{ value: '20000', label: '20,000' }, { value: '200000', label: '200,000' }, { value: '2000000', label: '2 million' }, { value: '20000000', label: '20 million' }] },
  ],
  init: c => ({ n: c.rows, q: 0, idx: null, steps: [], pos: 0, found: [], save: null }),
  actions: [
    { id: 'step', label: 'Read the next page', run: (s, c) => { if (!live(s, c) || s.pos >= s.steps.length) start(s, c, 1); else { s.pos++; s.save = null } } },
    { id: 'finish', label: 'Read to the end', run: (s, c) => start(s, c, 1e9) },
    { id: 'save', label: 'Save a book', when: s => s.n < BOOKS.length, run: (s, c) => { s.save = INDEX.filter(x => has(c, x.id)).map(x => { const w = insert(build(x.cols, s.n), keyOf(x.cols, s.n)); return { index: x.name, read: w.read.length, wrote: w.wrote.length, split: w.split } }); s.n++; s.steps = []; s.pos = 0; s.found = [] } },
    { id: 'ask', label: 'Ask a question', hidden: true, run: (s, c, _r, a) => { c.q = a; start(s, c, 1e9) } },
  ],
  view,
  say: (s, c) => { const id = choose(c, +c.q), q = QS[+c.q]; if (s.save) return !s.save.length ? 'With no index, saving a book writes one page.' : s.save.some(x => x.split) ? 'A leaf was full, so it split in two and its parent got a new entry.' : `The book went into the table and into ${s.save.length} ${s.save.length === 1 ? 'index' : 'indexes'}, each in its sorted place.`
    if (!live(s, c)) return id ? 'Read the next page to walk down the tree from the top.' : q.col ? 'Without an index the books could be anywhere, so every page must be read.' : 'A sorted list helps you find how a title starts. It can’t find letters in the middle.'
    if (s.pos < s.steps.length) return s.steps[s.pos - 1].at === 'table' ? (id ? 'The index says which page of the table holds the row.' : 'Checking every row on this page.') : s.pos === 1 ? 'The top page says which page below to read next.' : 'Going down a level. The rest of the tree is never read.'
    return `Found ${s.found.length} after ${s.steps.length} pages. At ${big(+c.n)} books it would take ${num(pages(c, +c.q))}.` },
  readouts: (_s, c) => [{ name: 'Questions in time', value: `${QS.filter((q, i) => q.max && pages(c, i) <= q.max).length} of 4`, tone: quick(c) ? 'ok' : 'bad' }, { name: 'Indexes to keep', value: String(count(c)) }, { name: `Saving a row at ${big(+c.n)}`, value: `${num(savePages(c) * 0.1, 1)} ms, ${savePages(c)} ${savePages(c) === 1 ? 'page' : 'pages'}`, tone: savePages(c) > 20 ? 'bad' : 'plain' }, { name: 'Disk busy, sale hour', value: busy(c) > 10 ? 'over 1,000%' : `${Math.round(busy(c) * 100)}%`, tone: busy(c) > 1 ? 'bad' : 'plain' }],
  missions: {
    explore: {
      title: 'Grow a tree, then walk down it', say: 'Four books, and an index on the title. An index is a sorted copy of one column, cut into pages. Each entry says where its row is. **Save more books** and watch what happens when a page is full.',
      setup: { cfg: { rows: 4, title: true, q: '3' } },
      tasks: [{ text: 'Make a page split, so that the tree has two levels', done: h => levels(build(['title'], h.s.n)).length >= 2 }, { text: 'Keep going until it has three levels', done: h => levels(build(['title'], h.s.n)).length >= 3 }, { text: 'With 30 books or more, find Rivers without reading most of the table', done: h => h.s.n >= 30 && !h.s.save && h.s.idx === 'title' && h.s.q === 3 && h.s.pos >= h.s.steps.length && h.s.steps.length > 0 && h.s.steps.length * 2 <= Math.ceil(h.s.n / PER) }],
      hints: ['Press Save a book. A page holds four entries.', 'Three levels take about 15 books. The tree grows at the top: when the top page splits, a new one is put above it.', 'Save until there are 30 or so books, then press Read the next page until it finds the book.'],
      learned: 'Every leaf is the same number of steps from the top, however the books arrive. A full page splits in two, and that keeps the tree shallow.',
      solve: Array.from({ length: 26 }, () => ['do', 'save'] as ['do', string]).concat(Array.from({ length: 5 }, () => ['do', 'step'] as ['do', string])),
    },
    simulate: {
      title: 'Make four questions quick', say: 'The real shop has 2 million books on 40,000 pages. With no index, each search reads all of them. **Get the four questions within their limits**, with as few indexes as you can. The last question in the list has no limit.',
      setup: { cfg: { q: '0' } },
      tasks: [{ text: 'Bring “Books by Cole” under 50 pages', done: h => pages(h.c, 0) <= 50 }, { text: 'Grow the table to 20 million books, and see that search cost one page more', done: h => h.c.n === '20000000' && choose(h.c, 0) !== null }, { text: 'Get all four in time with 3 indexes', done: h => quick(h.c) && count(h.c) <= 3 }],
      hints: ['Switch on an index that starts with the column in the question.', 'Change the size of the table and watch the fourth column.', 'One index can serve two questions. “author, price” is sorted by author first, so it answers both of the questions about Cole.'],
      learned: 'Ten times the books, one more page: each level multiplies by 200 what the tree can hold. And an index on (author, price) also does the job of one on author.',
      solve: [['set', { ap: true }], ['do', 'ask', '0'], ['set', { n: '20000000' }], ['set', { title: true }], ['set', { price: true }], ['do', 'ask', '1']],
    },
    break: {
      title: 'Add an index for everything', say: 'Searching is quick now, so Theo adds an index for each question he can imagine. It’s sale hour: **2,500 saves a second**, and each save must update every index. See what gives.',
      setup: { cfg: { q: '1', author: true, title: true, price: true } },
      tasks: [{ text: 'Get the disk over 100% busy with every question still in time', done: h => quick(h.c) && busy(h.c) > 1 }, { text: 'Ask a question that reads the whole table, although an index on that column exists', done: h => h.s.q === 4 && h.s.steps.length > 0 && h.c.title && h.s.pos >= h.s.steps.length }, { text: 'Ask for books by Cole with an index that holds the author, and see it not used', done: h => h.c.pa && !h.c.author && !h.c.ap && h.s.q === 0 && h.s.idx === null && h.s.steps.length > 0 && h.s.pos >= h.s.steps.length }],
      hints: ['Turn on “author, price”, then add indexes “just in case” until the disk is full.', 'A title index is sorted by how titles begin. Which question asks about the middle?', 'Turn off “author” and “author, price”, and turn on “price, author”. Then ask for books by Cole.'],
      learned: 'Every index is paid for on every save, used or not. And an index only helps if you know how its first column begins, like finding someone in a phone book by first name.',
      solve: [['set', { ap: true }], ['set', { pa: true }], ['set', { extra: 6 }], ['do', 'ask', '4'], ['set', { author: false }], ['set', { ap: false }], ['do', 'ask', '0']],
    },
    fix: {
      title: 'Throw out what nobody uses', say: 'Eleven indexes, and the sale is crawling. **Bring a save under 1.5 ms** without letting any question miss its limit. Take care: some of these are doing the same job twice.',
      setup: { cfg: { q: '0', author: true, title: true, price: true, ap: true, pa: true, extra: 6 } },
      tasks: [{ text: 'Get the disk under 80% busy with all four questions in time', done: h => quick(h.c) && busy(h.c) < 0.8 }, { text: 'Drop the index on author, and still find Cole’s books in time', done: h => !h.c.author && pages(h.c, 0) <= 50 && h.s.q === 0 && h.s.idx !== null && h.s.pos >= h.s.steps.length && h.s.steps.length > 0 }, { text: 'Save a row in under 1.5 ms with all four in time', done: h => quick(h.c) && savePages(h.c) * 0.1 < 1.5 }],
      hints: ['Start with the ones no question in the table uses.', 'Look at the column “Index it uses”. An index that never appears there is only a cost.', 'Keep title, price, and author with price. Those three cover all four questions.'],
      learned: 'Judge an index by the questions that use it. One that repeats the start of a longer index can nearly always go.',
      solve: [['set', { extra: 0 }], ['set', { pa: false }], ['set', { author: false }], ['do', 'ask', '0']],
    },
  },
  prove: {
    title: 'Choose the indexes for next year', say: 'Plan for **20 million books**. All four questions must stay within their limits, a save may take 1.7 ms, and the disk must be under 80% busy in the sale hour.',
    start: { n: '20000000', author: true, title: true, q: '1' }, hints: ['Look at which questions still read the whole table.', '“Books by Cole under £10” may read 15 pages. Fetching all 40 of Cole’s books to check the price is too many.', 'Three indexes are enough. A fourth makes a save too slow.'],
    checks: c0 => {
      const c = { ...c0, n: '20000000' }, slow = QS.map((q, i) => ({ q, p: pages(c, i) })).filter(x => x.q.max && x.p > x.q.max), ms = savePages(c) * 0.1, b = busy(c), idle = INDEX.filter(x => has(c, x.id) && !QS.some((_, i) => choose(c, i) === x.id)).length + c.extra
      return [
        { name: 'Searches', pass: !slow.length, got: slow.length ? `“${slow[0].q.name}” reads ${num(slow[0].p)} pages${slow.length > 1 ? `, and ${slow.length - 1} more miss their limit` : ''}` : 'All four within their limits', want: slow.length ? `${slow[0].q.max} at most` : 'all four' },
        { name: 'Saving a row', pass: ms <= 1.7, got: `${num(ms, 1)} ms for ${savePages(c)} pages`, want: '1.7 ms at most' },
        { name: 'The sale hour', pass: b < 0.8, got: b > 10 ? 'The disk is asked for over ten times what it can do' : `The disk is ${Math.round(b * 100)}% busy`, want: 'under 80%' },
        { name: 'Unused indexes', pass: idle === 0, got: idle ? `${idle} that no question uses` : 'Every index is used', want: 'none' },
      ]
    },
    answer: { author: false, title: true, price: true, ap: true }, wrong: [{ author: true, title: true, price: true }, { author: false, title: true, pa: true }, { author: true, title: true, price: true, ap: true }, { author: true, title: true, price: true, ap: true, pa: true, extra: 6 }],
    questions: [
      { kind: 'choice', ask: 'An index covers (town, surname). Which search can walk straight to its answer?', options: [{ text: 'Everyone called Okafor', why: 'Surnames are only in order within one town, so Okafors are scattered through the whole index.' }, { text: 'Everyone in Leeds', right: true, why: 'Yes. Town comes first, so all of Leeds sits together.' }, { text: 'Everyone whose surname ends in “son”', why: 'Sorting puts equal beginnings together. Endings could be anywhere.' }] },
      { kind: 'number', ask: 'An index page holds 100 entries. How many levels does a tree need for 1,000,000 rows?', unit: 'levels', answer: 3, within: 0, right: 'Right. 100 × 100 × 100 is a million.', wrong: 'Multiply 100 by itself until you reach a million.' },
      { kind: 'choice', ask: 'A log table gets 20,000 new rows a second, in time order, and is read by date about once a day. Which index fits?', options: [{ text: 'A sparse one: the earliest and latest time in each block of pages', right: true, why: 'Yes. The rows are already in time order, so a few notes per block are enough, and they cost almost nothing to keep.' }, { text: 'A dense B-tree on the time', why: 'It works, and it adds an entry for every one of those 20,000 rows for the sake of one read a day.' }, { text: 'None at all', why: 'Then the daily read goes through everything ever logged.' }] },
      { kind: 'choice', ask: 'A column holds “yes” for 95% of rows. You search for “yes”, and the database ignores the index. Why?', options: [{ text: 'The index is damaged', why: 'It’s fine. It would also be the slow way round.' }, { text: 'Indexes don’t work on text', why: 'They do.' }, { text: 'Fetching nearly every row one by one costs more than reading the table through', right: true, why: 'Yes. An index pays when it picks out few rows. For most of a table, reading it in order is quicker.' }] },
    ],
    model: 'We keep three indexes: **title**, **price**, and **author with price**.\n\nThe third is sorted by author and then by price, so it answers both questions about an author. That’s why the separate author index can go.\n\nEach index costs about five pages on every save at 20 million books. Three make a save 1.6 ms, and a fourth would take us over. Searching inside titles isn’t covered: it needs a text index, and we’ll add one when somebody asks for it often enough. Once a month we list indexes that nothing has used.',
    checklist: ['Names the question behind each index', 'Says what each one costs on a save', 'Explains the order of the columns', 'Says how unused indexes will be found'],
    compare: { head: ['Kind', 'Good for', 'Watch out for'], rows: [['Index on one column', 'Finding few rows by that column', 'Paid for on every save'], ['Index on several columns', 'Filtering by the first, then the next', 'Useless without the first column'], ['Covering index', 'Answering from the index alone', 'Bigger, and more updates'], ['Dense', 'Any column, whatever order the rows are in', 'One entry for every row'], ['Sparse', 'Huge tables already in order', 'Only works if rows really are in order']] },
  },
}
export default lab
