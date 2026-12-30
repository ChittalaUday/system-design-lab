import { clamp, num, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// Inkwell puts 2,000,000 books online, 300 pages each. A scanned page is 500 KB, a page of plain text 2 KB. Three copies of every file.
// Distance: Leeds to Leeds 10 ms there and back, Leeds to Singapore 170 ms. A new connection costs 2 round trips (TCP, then TLS 1.3),
// and its first data trips carry 14.6 KB, then double each time. An open connection has already grown. Reader's line: 50 Mbit/s.
// Traffic: 60 pages per reader per day, busiest moment 4 times the average (an evening hump). The real day differs from the estimate by up to 7%.
// Prices and disk speeds are round guesses: good enough to choose with, not to order with. The line is one total for all sites.
type C = { sheet: string; readers: number; reader: string; format: string; store: string; copy: boolean; pieces: number; reuse: boolean; disks: number; link: number; work: boolean }
interface S { day: { key: string; size: number; load: number } | null; slip: boolean[] }
const BOOKS = 2e6, PAGES = 300, EACH = 60, PEAK = 4, FAR = 170, NEAR = 10, LINE = 50, GOAL = 200, SPARE = 0.8
const KB: Record<string, number> = { scan: 500, text: 2 }
const STORE: Record<string, { name: string; many: string; kind: 'disk' | 'cache' | 'db'; tb: number; reads: number; cost: number; ms: number; mbs: number }> = {
  hdd: { name: 'Hard disk', many: 'hard disks', kind: 'disk', tb: 20, reads: 70, cost: 350, ms: 12, mbs: 200 },
  ssd: { name: 'SSD', many: 'SSDs', kind: 'db', tb: 8, reads: 20000, cost: 900, ms: 0.1, mbs: 2000 },
  ram: { name: 'Memory', many: 'memory servers', kind: 'cache', tb: 1, reads: 100000, cost: 7000, ms: 0.0001, mbs: 10000 },
}
/** Where the time goes when one page is opened. */
function turn(c: C, reader = c.reader) {
  const rtt = reader === 'far' && !c.copy ? FAR : NEAR, piece = KB[c.format] / c.pieces, u = STORE[c.store]
  let w = c.reuse ? 1e9 : 14.6, trips = 0
  for (let i = 0; i < c.pieces; i++) { let left = piece; do { left -= w; w *= 2; trips++ } while (left > 0) }
  const open = c.reuse ? 0 : 2 * rtt, fetch = trips * rtt, read = c.pieces * u.ms + KB[c.format] / u.mbs, send = (KB[c.format] * 8) / LINE
  return { rtt, trips, open, fetch, read, send, all: open + fetch + read + send }
}
/** What the library needs. size and load are how far the real day was from the estimate. */
function need(c: C, size = 1, load = 1) {
  const u = STORE[c.store], stored = (BOOKS * PAGES * KB[c.format] * 3 * (c.copy ? 2 : 1) * size) / 1e9, avg = (c.readers * 1000 * EACH * load) / 86400
  const reads = avg * PEAK * c.pieces, mean = (avg * KB[c.format] * size * 8) / 1e6, peak = mean * PEAK
  return { stored, reads, mean, peak, space: stored / u.tb / SPARE, heads: reads / u.reads / SPARE, disks: Math.ceil(Math.max(stored / u.tb, reads / u.reads) / SPARE), link: Math.ceil(peak / SPARE) }
}
function outcome(c: C, size: number, load: number) {
  const n = need(c, size, load), u = STORE[c.store], full = n.stored / (c.disks * u.tb), busy = n.reads / (c.disks * u.reads), line = n.peak / c.link
  return { ...n, full, busy, line, missing: Math.max(0, 1 - 1 / full), refused: Math.max(0, 1 - 1 / Math.max(busy, line)), works: Math.max(full, busy, line) <= 0.95 }
}
const near2 = (c: C) => { const n = need(c); return { disks: c.disks <= 2 * n.disks, link: c.link <= 2 * n.link } }
const key = (c: C) => [c.readers, c.format, c.store, c.copy, c.pieces, c.disks, c.link].join()
const day = (s: S, c: C) => (s.day && s.day.key === key(c) ? outcome(c, s.day.size, s.day.load) : null)
const good = (s: S, c: C) => { const d = day(s, c), n = near2(c); return !!d?.works && n.disks && n.link }
const bill = (c: C) => c.disks * STORE[c.store].cost
const ms = (v: number) => (!v ? 'none' : v >= 1000 ? `${num(v / 1000, 2)} s` : v >= 10 ? `${num(v)} ms` : v >= 0.1 ? `${num(v, 1)} ms` : 'under 0.1 ms')
const tb = (v: number) => (v >= 1 ? `${num(v)} TB` : `${num(v * 1000)} GB`)
const share = (v: number) => `${v > 0 && v < 0.01 ? 'under 1' : num(v * 100)}%`
/** The evening hump: 96 quarter hours, average 1, highest 4. */
const HOURS = (() => { const w = Array.from({ length: 97 }, (_, i) => 0.1167 + Math.exp(-(((i / 4 - 20.5) / 2.2) ** 2))), m = w.reduce((a, b) => a + b, 0) / 97; return w.map((v, i) => [i / 4, v / m] as [number, number]) })()

// Theo's working, line by line. Clicking a line makes a slip in it, or puts it right.
const WORK = [
  { q: 'One book', ok: '300 × 500 KB = 150 MB', no: '300 × 500 KB = 150 KB', note: 'Megabytes were written down as kilobytes.' },
  { q: 'Copies', ok: '3 of each file', no: '1 of each file', note: 'The spare copies were forgotten.' },
  { q: 'Pages a day', ok: '500,000 × 60 = 30 M', no: '500,000 × 60 = 300 M', note: 'A zero slipped in.' },
  { q: 'Busiest moment', ok: '4 × the average', no: 'same as the average', note: 'The evening was forgotten.' },
  { q: 'Line', ok: 'bytes × 8 = bits', no: 'bytes read as bits', note: 'Lines are sold in bits, files are counted in bytes.' },
]
function plan(slip: boolean[]) {
  const stored = 2e6 * (slip[0] ? 150e3 : 150e6) * (slip[1] ? 1 : 3) / 1e12, pages = (slip[2] ? 300e6 : 30e6) / 86400 * (slip[3] ? 1 : PEAK)
  return { /* Theo sizes disks by space alone */ disks: Math.max(1, Math.ceil(stored / 20 / SPARE)), link: Math.max(1, Math.ceil((pages * 500e3 * (slip[4] ? 1 : 8)) / 1e9 / SPARE)), stored }
}

function view(s: S, c: C): Scene {
  const u = STORE[c.store]
  if (c.sheet === 'turn') {
    const t = turn(c), far = c.reader === 'far', bar = (name: string, v: number) => ({ name, v, text: ms(v), tone: 'info' as Tone })
    return {
      nodes: [{ id: 'r', kind: 'phone', x: 80, y: 110, name: far ? 'Reader in Singapore' : 'Reader in Leeds' }, { id: 'w', kind: 'server', x: 370, y: 110, name: 'Page server', sub: far && c.copy ? 'Singapore' : 'Leeds' }, { id: 'd', kind: u.kind, x: 620, y: 110, name: u.name, sub: far && c.copy ? 'second set of copies' : 'three copies' }],
      links: [{ from: 'r', to: 'w', flow: 200 / t.all, label: `${t.trips + (c.reuse ? 0 : 2)} ${t.trips === 1 && c.reuse ? 'trip' : 'trips'} × ${t.rtt} ms`, tone: t.rtt * t.trips > 300 ? 'warn' : undefined }, { from: 'w', to: 'd', flow: 1, label: c.pieces > 1 ? `${c.pieces} reads` : '1 read' }],
      bars: [{ id: 'b', x: 40, y: 245, w: 640, title: 'Opening one page, piece by piece', max: Math.max(t.all, GOAL * 1.2), limit: GOAL, items: [bar('Opening a connection', t.open), bar('Waiting for the distance', t.fetch), bar(`Reading from ${u.name === 'SSD' ? 'SSD' : u.name.toLowerCase()}`, t.read), bar('Sending the bytes', t.send), { name: 'All together', v: t.all, text: ms(t.all), tone: t.all > GOAL ? 'warn' : 'ok' }] }],
      texts: [{ id: 'g', x: 40, y: 400, t: `The dashed line is Mara’s limit: ${GOAL} ms. ${c.format === 'scan' ? 'A scanned page is 500 KB.' : 'A page of plain text is 2 KB.'}` }],
    }
  }
  const d = day(s, c), per = Math.ceil(c.disks / 75), n = Math.ceil(c.disks / per), used = d ? Math.min(1, d.full) : 0, top = d ? Math.max(c.link, d.peak) : c.link
  const table = c.work
    ? { id: 'facts', x: 24, y: 40, w: 330, title: 'Theo’s working. Click a line to slip.', cols: ['Step', 'What he wrote'], act: 'slip', rows: WORK.map((w, i) => [w.q, s.slip[i] ? w.no : w.ok]), marks: Object.fromEntries(s.slip.flatMap((x, i) => (x ? [[String(i), 'warn' as Tone]] : []))) }
    : { id: 'facts', x: 24, y: 40, w: 330, title: 'What we know', cols: ['Fact', 'Value'], rows: [['Books', '2 million'], ['Pages in a book', '300'], ['One page', `${KB[c.format]} KB`], ['Copies of each file', c.copy ? '3 in each of 2 places' : '3'], ['Readers a day', num(c.readers * 1000)], ['Pages each', '60'], ['Busiest moment', '4 × the average'], [`One ${u.name === 'Memory' ? 'memory server' : u.name === 'SSD' ? 'SSD' : 'hard disk'}`, `${u.tb} TB, ${num(u.reads)} reads/s`]] }
  return {
    h: 520, tables: [table],
    grids: [{ id: 'units', x: 392, y: 40, cols: 15, size: 20, title: `${num(c.disks)} ${c.disks === 1 && c.store !== 'ssd' ? u.many.slice(0, -1) : u.many}${per > 1 ? `, ${per} to a square` : ''}`, cells: Array.from({ length: n }, (_, i) => ({ tone: !d ? 'plain' as Tone : i < used * n - 0.5 || (i === 0 && used > 0.02) ? (d.full > 0.95 ? 'bad' as Tone : 'info' as Tone) : 'dim' as Tone, solid: !!d && (i < used * n - 0.5 || (i === 0 && used > 0.02)) })) }],
    texts: [
      { id: 'a', x: 392, y: 172, size: 'md', tone: d && d.full > 0.95 ? 'bad' : 'plain', t: !d ? 'Not open yet. What will it need?' : d.missing ? `No room for ${share(d.missing)} of the books` : `${tb(d.stored)} stored: ${share(d.full)} full` },
      { id: 'b', x: 392, y: 194, size: 'md', tone: d && d.busy > 0.95 ? 'bad' : 'plain', t: d ? `${num(d.reads)} reads/s at the peak: ${share(d.busy)} busy` : '' },
      { id: 'c', x: 392, y: 216, size: 'md', tone: d && d.line > 0.95 ? 'bad' : 'plain', t: d ? `${num(d.peak, d.peak < 10 ? 1 : 0)} Gbit/s sent at the peak` : '' },
      { id: 'e', x: 392, y: 238, t: c.work ? (s.slip.some(Boolean) ? WORK[s.slip.indexOf(true)].note : 'No slips in his working.') : d && !near2(c).disks ? 'More than twice what it needed.' : '' },
    ].filter(t => t.t) as Scene['texts'],
    plots: [{ id: 'p', x: 66, y: 318, w: 620, h: 150, title: d ? 'Gbit/s through the day, against the line you bought' : 'The line you bought, Gbit/s', xlabel: 'hour', xmax: 24, ymax: top * 1.15, series: [{ name: `${c.link} bought`, pts: [[0, c.link], [24, c.link]], dash: true, tone: d && d.line > 0.95 ? 'bad' : 'plain' }, ...(d ? [{ name: '', pts: HOURS.map(([h, v]) => [h, v * d.mean] as [number, number]), tone: 'info' as Tone }] : [])] }],
  }
}
const base: C = { sheet: 'turn', readers: 500, reader: 'near', format: 'scan', store: 'hdd', copy: false, pieces: 1, reuse: false, disks: 10, link: 2, work: false }
const turnOnly = (c: C) => c.sheet === 'turn', buyOnly = (c: C) => c.sheet !== 'turn' && !c.work, free = (c: C) => !c.work
const lab: Lab<S, C> = {
  still: true, cfg: base,
  controls: [
    { id: 'sheet', label: 'Look at', kind: 'choice', options: [{ value: 'turn', label: 'One page' }, { value: 'buy', label: 'What to buy' }] },
    { id: 'reader', label: 'The reader is in', kind: 'choice', options: [{ value: 'near', label: 'Leeds' }, { value: 'far', label: 'Singapore' }], when: turnOnly },
    { id: 'readers', label: 'Readers a day', kind: 'number', min: 100, max: 3000, step: 100, unit: 'thousand', when: buyOnly },
    { id: 'format', label: 'Send each page as', kind: 'choice', options: [{ value: 'scan', label: 'Scan' }, { value: 'text', label: 'Plain text' }], when: free },
    { id: 'store', label: 'Keep the pages on', kind: 'choice', options: [{ value: 'hdd', label: 'Hard disk' }, { value: 'ssd', label: 'SSD' }, { value: 'ram', label: 'Memory' }], when: free },
    { id: 'copy', label: 'Keep a full set in Singapore too', kind: 'toggle', note: 'Doubles what is stored', when: free },
    { id: 'reuse', label: 'Use a connection that’s already open', kind: 'toggle', when: turnOnly },
    { id: 'pieces', label: 'Pieces per page, fetched one after another', kind: 'number', min: 1, max: 10, when: turnOnly },
    { id: 'disks', label: 'Storage units to buy', kind: 'number', min: 1, max: 600, when: buyOnly },
    { id: 'link', label: 'Line to buy', kind: 'number', min: 1, max: 80, unit: 'Gbit/s', when: buyOnly },
  ],
  init: () => ({ day: null, slip: WORK.map(() => false) }),
  actions: [
    { id: 'open', label: 'Open the library for a day', when: (_s, c) => c.sheet === 'buy', run: (s, c, rnd) => { s.day = { key: key(c), size: 0.93 + rnd() * 0.14, load: 0.93 + rnd() * 0.14 } } },
    { id: 'slip', label: 'Slip in one line', hidden: true, when: (_s, c) => c.work, run: (s, c, _r, a) => { s.slip = s.slip.map((x, i) => (i === +a ? !x : x)); const p = plan(s.slip); c.disks = clamp(p.disks, 1, 600); c.link = clamp(p.link, 1, 80) } },
  ],
  view,
  say: (s, c) => {
    if (c.sheet === 'turn') { const t = turn(c), parts = [['Distance', t.open + t.fetch], ['The store', t.read], ['Sending the bytes', t.send]] as [string, number][], [who, v] = parts.sort((a, b) => b[1] - a[1])[0]; return `${who} takes ${share(v / t.all)} of the time. ${t.all > GOAL ? 'Work on that first.' : 'The page opens within Mara’s limit.'}` }
    const d = day(s, c)
    if (!d) return c.work ? 'This is the list Theo’s working leads to. Open the library to test it.' : 'Work out what the library needs, set it, then open for a day.'
    if (d.missing) return `The storage filled up. ${share(d.missing)} of the books have no room.`
    if (d.refused) return `${share(d.refused)} of page turns were refused at the busiest moment, because the ${d.line > d.busy ? 'line was' : `${STORE[c.store].many} were`} full.`
    return good(s, c) ? 'It worked, with less than twice what was needed.' : 'It worked, and much of what was bought sat idle.'
  },
  readouts: (s, c) => { const t = turn(c, 'far'), d = day(s, c), q = 'open to see'; return [{ name: 'First page in Singapore', value: ms(t.all), tone: t.all > GOAL ? 'warn' : 'ok' }, { name: 'Storage bill', value: `£${num(bill(c))}` }, { name: 'Books without room', value: d ? share(d.missing) : q, tone: d ? (d.missing ? 'bad' : 'ok') : 'dim' }, { name: 'Refused at the peak', value: d ? share(d.refused) : q, tone: d ? (d.refused ? 'bad' : 'ok') : 'dim' }] },
  missions: {
    explore: {
      title: 'Follow one page across the world', say: 'A page turn is a few round trips, one or more reads and some bytes. Mara wants it done in **200 ms**, about the time in which a click feels answered. See which part takes the time, for whom.',
      tasks: [{ text: 'Open a page from Singapore', done: h => h.used('reader') > 0 && h.c.reader === 'far' }, { text: 'Move the pages to memory and see how little a reader in Singapore gains', done: h => h.c.reader === 'far' && h.c.store === 'ram' }, { text: 'Make a page take over 2 seconds', done: h => turn(h.c).all > 2000 }, { text: 'Open one in Singapore within 200 ms', done: h => h.c.reader === 'far' && h.used('reader') > 0 && turn(h.c).all <= GOAL }],
      hints: ['Change where the reader is, then change the store. Compare the bars.', 'Every piece fetched one after another costs a full trip. Try ten.', 'Fewer trips means an open connection, one piece, and either a smaller page or a shorter distance.'],
      learned: 'A hard disk costs milliseconds. A trip to Singapore costs 170 of them, and nobody can sell you a faster one. **Count the trips first**, then shorten them.',
      solve: [['set', { reader: 'far' }], ['set', { store: 'ram' }], ['set', { pieces: 10 }], ['set', { pieces: 1 }], ['set', { reuse: true }], ['set', { copy: true }]],
    },
    simulate: {
      title: 'Buy the disks before you open', say: 'Mara wants every book online, as scans. Use the facts on the left to **estimate the hard disks and the line**, with a fifth to spare. Then open for a day. You’re right if nothing is refused and you bought less than twice what it needed.',
      setup: { cfg: { sheet: 'buy' } },
      tasks: [{ text: 'Open for a day', done: h => h.used('open') > 0 }, { text: 'Get both within a factor of 2 for 500,000 readers', done: h => h.c.readers === 500 && good(h.s, h.c) }, { text: 'Do it again for 2 million readers', done: h => h.c.readers === 2000 && good(h.s, h.c) }],
      hints: ['One book is 300 × 500 KB = 150 MB. Two million of them, three times over, is 900 TB. A day has 86,400 seconds; 100,000 is close enough.', '30 million pages a day is about 350 a second, so 1,400 at the busiest. Each is 0.5 MB, which is 4 Mbit.', 'For 500,000 readers: 57 disks and 7 Gbit/s. With four times the readers, check the reads: each disk manages 70 a second.'],
      learned: 'With 500,000 readers you buy disks for **space**. With 2 million you buy them for **reads**. Work out every limit, then buy for the largest.',
      solve: [['do', 'open'], ['set', { disks: 57, link: 7 }], ['do', 'open'], ['set', { readers: 2000 }], ['do', 'open'], ['set', { disks: 100, link: 28 }], ['do', 'open']],
    },
    break: {
      title: 'Be wrong by a factor of a thousand', say: 'Here is Theo’s working for 500,000 readers. It’s right. **Put a slip in it**, open the library and see what each kind of mistake looks like from outside. The shopping list follows the working.',
      setup: { cfg: { sheet: 'buy', work: true, disks: 57, link: 7 } },
      tasks: [{ text: 'Open with a list that has room for less than 1 book in 20', done: h => (day(h.s, h.c)?.missing ?? 0) > 0.95 }, { text: 'Open with a line that copes at noon and fails in the evening', done: h => { const d = day(h.s, h.c); return !!d && d.line > 1 && d.mean < h.c.link } }, { text: 'Open with a list that breaks nothing and rents over four times the line it needs', done: h => { const d = day(h.s, h.c); return !!d?.works && h.c.link > 4 * need(h.c).link } }],
      hints: ['Click a line of the working to slip, and click it again to put it right.', 'Kilobytes for megabytes is a factor of 1,000. Bytes for bits is 8. The evening is 4.', 'For the last one, slip in the number of pages a day.'],
      learned: 'Most bad estimates are a unit or a zero, not bad arithmetic. The ones that are too small show up on the first evening. The ones that are **too big work perfectly**, so nobody looks.',
      solve: [['do', 'slip', '0'], ['do', 'open'], ['do', 'slip', '0'], ['do', 'slip', '3'], ['do', 'open'], ['do', 'slip', '3'], ['do', 'slip', '2'], ['do', 'open']],
    },
    fix: {
      title: 'Make it quick in Singapore, and still fit', say: 'The list is right, and the first page in Singapore takes 1.7 seconds. Theo’s first idea is faster disks. **Get it under 200 ms**, then make sure the library still fits what you bought.',
      setup: { cfg: { sheet: 'turn', reader: 'far', pieces: 4, disks: 57, link: 7 } },
      tasks: [{ text: 'Try Theo’s idea: put the pages on SSD', done: h => h.c.store === 'ssd' }, { text: 'Open the first page in Singapore within 200 ms', done: h => turn(h.c, 'far').all <= GOAL }, { text: 'Open the library for a day with that design, within a factor of 2', done: h => turn(h.c, 'far').all <= GOAL && good(h.s, h.c) }],
      hints: ['Look at which bar is long before and after the SSD.', 'You can shorten the trip with a second set in Singapore, or need fewer trips and fewer bytes with plain text.', 'Four pieces also mean four reads, and hard disks are slow at those. Ask for one piece. A second set doubles the storage: 113 hard disks, then open.'],
      learned: 'The faster disk saved 50 ms of 1,700. Moving the pages closer saved nearly all of it, and doubled the storage bill. **Spend where the time is**, then work the sums again.',
      solve: [['set', { store: 'ssd' }], ['set', { store: 'hdd' }], ['set', { copy: true }], ['set', { pieces: 1 }], ['set', { sheet: 'buy' }], ['do', 'open'], ['set', { disks: 113 }], ['do', 'open']],
    },
  },
  prove: {
    title: 'Put Inkwell’s library online', say: 'The publishers insist on **scans, as printed**. Expect 500,000 readers a day, in Leeds and Singapore. Choose the design and the shopping list, with at most **£60,000** for storage. The tests use a day that runs 7% over your estimate.',
    start: { sheet: 'buy', pieces: 4, disks: 45, link: 2 },
    hints: ['Settle where the pages live before you count disks.', 'Look at both sheets. Pieces per page and the open connection are on the first.', 'Two sets of scans come to 1,800 TB. Leave a fifth spare, and remember 8 bits to the byte.'],
    checks: c0 => {
      const c = { ...c0, readers: 500 }, d = outcome(c, 1.07, 1.07), n = need(c), slow = Math.max(turn(c, 'near').all, turn(c, 'far').all), over = near2(c)
      return [
        { name: 'As printed', pass: c.format === 'scan', got: c.format === 'scan' ? 'Readers see scans' : 'Readers see plain text', want: 'scans' },
        { name: 'First page', pass: slow <= GOAL, got: `The slower city waits ${ms(slow)}`, want: `${GOAL} ms at most, in Leeds and in Singapore` },
        { name: 'Room and reads', pass: Math.max(d.full, d.busy) <= 0.95, got: d.missing ? `${share(d.missing)} of the books don’t fit` : `Storage ${share(d.full)} full and ${share(d.busy)} busy at the peak`, want: '95% at most on both' },
        { name: 'The evening', pass: d.line <= 0.95, got: d.line > 1 ? `The line could carry only ${share(1 / d.line)} of the peak` : `The line was ${share(d.line)} full at the peak`, want: '95% at most' },
        { name: 'Not twice too much', pass: over.disks && over.link, got: `${num(c.disks)} units where ${num(n.disks)} would do, and ${c.link} Gbit/s where ${n.link} would do`, want: 'at most double of each' },
        { name: 'Storage bill', pass: bill(c) <= 60000, got: `£${num(bill(c))}`, want: '£60,000 at most' },
      ]
    },
    answer: { copy: true, disks: 120, link: 8, pieces: 1, reuse: true }, wrong: [{ copy: true, disks: 57, link: 8, pieces: 1, reuse: true }, { store: 'ssd', copy: true, disks: 285, link: 8, pieces: 1, reuse: true }, { copy: false, disks: 60, link: 8, pieces: 1, reuse: true }, { copy: true, disks: 120, link: 2, pieces: 1, reuse: true }, { format: 'text', disks: 30, link: 1, pieces: 1, reuse: true }],
    questions: [
      { kind: 'number', ask: 'You must copy 3 TB to Rotterdam over a line of 1 Gbit/s. How many hours does it take, if the line is all yours?', unit: 'hours', answer: 6.7, within: 0.8, right: 'Right. 3 TB is 24,000 Gbit, so 24,000 seconds. That’s 6 hours 40 minutes.', wrong: 'Turn bytes into bits first: 3 TB × 8 = 24 Tbit. At 1 Gbit a second that’s 24,000 seconds.' },
      { kind: 'choice', ask: 'A page makes 12 database calls, one after another, each to a database in the same building. In Singapore the page server is moved next to the reader, but the database stays in Leeds. What happens?', options: [{ text: 'It gets faster, because the server is closer', why: 'One trip got shorter. Twelve others got 170 ms longer.' }, { text: 'It takes about two seconds', right: true, why: 'Yes. Twelve trips of 170 ms. The chatty part now crosses the world.' }, { text: 'Nothing changes, the work is the same', why: 'The work is the same. The distance between the workers isn’t.' }] },
      { kind: 'choice', ask: 'A new shelf of data is 2 TB and must answer 7,000 small random reads a second. A hard disk holds 20 TB and manages 70 reads a second. How many do you need?', options: [{ text: 'One, because 2 TB fits', why: 'It fits, and then 99 reads in 100 have to wait.' }, { text: 'Seven', why: '7,000 divided by 70 is 100, not 7. This is where a slipped zero hides.' }, { text: 'About a hundred, so look at SSD instead', right: true, why: 'Yes. Here reads set the number, not space, and one SSD would do the work of all of them.' }] },
      { kind: 'number', ask: 'A service handles 40 million requests a day, and its busiest moment is 3 times the average. Roughly how many a second should it be ready for?', unit: '/s', answer: 1390, within: 250, right: 'Right. 40 million ÷ 86,400 is about 460, and three times that is about 1,400.', wrong: 'Divide by the seconds in a day (86,400, or 100,000 if you’re in a hurry), then multiply by 3.' },
    ],
    model: 'We estimate 150 MB a book. Two million books, three copies, in Leeds and again in Singapore, come to 1,800 TB. With a fifth spare that’s 113 hard disks of 20 TB, so we buy 120, for about £42,000.\n\nReaders turn 30 million pages a day: about 350 a second, or 1,400 on a busy evening. That’s 5.6 Gbit/s, so we rent 8. The disks need only a sixth of their reads for it, so space is the limit.\n\n**A trip to Singapore is 170 ms and we can’t buy a faster one**, so the pages go there. If the budget were smaller, we would keep only popular books there, and fetch the next page while the reader is on this one.',
    checklist: ['Shows the working, with units on every line', 'Uses the busiest moment, not the average', 'Says which limit decides: space, reads or the line', 'Names the assumption most likely to be wrong'],
    compare: { head: ['Design', 'Good for', 'Watch out for'], rows: [['Everything in one city', 'Cheap storage, one place to change', '170 ms per trip for the far half of your readers'], ['A full set in each city', 'Quick for everyone', 'Pays for every book twice, read or not'], ['Popular books only, close by', 'Most of the speed for little storage', 'Rare books are slow; needs a way to choose'], ['Fetch the next page ahead', 'Hides the distance after the first page', 'Sends pages nobody turns to']] },
  },
}
export default lab
