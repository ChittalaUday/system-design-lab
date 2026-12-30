import type { Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// "Design a library" can mean four different things here (`world`). The learner never sees which, and has five questions.
// Every visit makes 30 requests, and every request makes 3 database queries. Peak is a multiple of the average second.
// One server handles 500 requests a second. A database handles 3,000 queries a second, with a copy that also answers reads
// 12,000, split into shards 40,000. A design keeps 30% spare at the busiest second. Searching without a search engine
// reads 2,000,000 titles a second, and half a second is the longest wait allowed. One disk holds 4 TB and its machine
// sends 2 Gbit/s. A nightly backup can lose a day. A second place is copied to as things are written.
// Prices are Inkwell's own round numbers, in pounds a month. Showing a design runs the sums below and nothing else.
type C = { world: string; asked: string; servers: number; store: string; files: string; ledger: boolean; search: boolean; backup: string }
interface S { shown: string; shows: number; talk: string; scale: number }
interface World { visits: number; peak: number; items: number; mb: number; reads: number; limited: boolean; wide: boolean; closes: boolean; lose: number; budget: number; answers: string[] }
export const ASK = ['What will people do with it?', 'How many people, and how often?', 'When is it busiest?', 'How many things, and how big?', 'Can two people have the same one?', 'Where are the readers?', 'May it close for an hour?', 'How much may we lose if it breaks?', 'Which language should we write it in?', 'Should it have a wish list?']
/** What each answer decides. Shown after the question is asked. */
const HELPS = ['That says which parts are needed at all. The numbers are still missing.', 'With the busiest time, that gives you the number of servers and the kind of database.', 'With the number of visits, that gives you the busiest second, and so the servers and the database.', 'That decides where the files live, and whether reading every title is quick enough.', 'If a copy can run out, something has to check before every loan.', 'Distance decides whether the files need to be near the reader.', 'If it may never close, no part can stand alone.', 'That decides the backup.', 'Either answer gives the same drawing. The question is still spent.', 'It’s good to know what to leave out. The drawing stays the same, and the question is spent.']
const LIMIT = 5, VISIT = 30, QUERIES = 3, SPARE = 1.3, DAY = 86400, IDLE = ['Whichever you like.', 'Perhaps one day. Leave it out for now.']
const W: Record<string, World> = {
  town: { visits: 300, peak: 5, items: 20000, mb: 0.1, reads: 1, limited: true, wide: false, closes: true, lose: 24, budget: 750, answers: ['Look up a paper book, then borrow it at the desk.', '3,000 members. About 300 visits a day.', 'Saturday morning, five times the average.', '20,000 books, with a small photo of each cover.', 'No. There’s one copy of most books.', 'All in one town.', 'Yes. The desk has paper cards.', 'A day of loans. We could type them in again.'] },
  ebook: { visits: 400000, peak: 10, items: 2e6, mb: 5, reads: 1, limited: true, wide: true, closes: false, lose: 1, budget: 3600, answers: ['Find an e-book, borrow it and read it on a phone.', '4 million members. 400,000 visits a day.', 'Sunday evening, ten times the average.', '2 million e-books, about 5 MB each.', 'No. We pay for each copy we lend.', 'Everywhere, from Chile to Japan.', 'Never. It’s always evening somewhere.', 'An hour of loans at most.'] },
  archive: { visits: 500, peak: 3, items: 5e7, mb: 20, reads: 10, limited: false, wide: false, closes: true, lose: 0, budget: 31500, answers: ['Search old newspapers and look at the scans.', 'About 500 visits a day, by historians.', 'Weekday mornings, three times the average.', '50 million pages, 20 MB each.', 'Yes. Anyone may look at any page.', 'Nearly all in one country.', 'Yes. The papers are a century old. They can wait.', 'Nothing. The paper is crumbling. This is the copy.'] },
  schools: { visits: 540000, peak: 12, items: 30000, mb: 5, reads: 1, limited: false, wide: false, closes: false, lose: 24, budget: 2500, answers: ['Open a schoolbook on a tablet, in class.', '900,000 pupils. 540,000 visits a school day.', 'Monday at nine, twelve times the average.', '30,000 schoolbooks, about 5 MB each.', 'Yes. The licence covers every pupil.', 'All in one country.', 'No. Lessons would stop.', 'A day of notes at most.'] },
}
export const STORE: Record<string, { name: string; q: number; cost: number }> = { db: { name: 'One database', q: 3000, cost: 300 }, replica: { name: 'With a copy', q: 12000, cost: 900 }, shards: { name: 'Shards', q: 40000, cost: 3000 } }
const n = (v: number) => Math.round(v).toLocaleString('en'), gbp = (v: number) => `£${n(v)}`, size = (tb: number) => tb >= 1 ? `${n(tb)} TB` : `${n(tb * 1000)} GB`
const world = (c: C, k = 1) => { const w = W[c.world]; return { ...w, visits: w.visits * k, budget: w.budget * (k > 1 ? 3 : 1) } }
/** The estimate: the sums a person would do on paper. */
export function estimate(c: C, k = 1) {
  const w = world(c, k), rps = (w.visits * VISIT * w.peak) / DAY, tb = (w.items * w.mb) / 1e6, served = (w.visits * w.reads * w.mb * 30) / 1e6
  return { rps, queries: rps * QUERIES, tb, served, gbit: (w.visits * w.reads * w.mb * 8 * w.peak) / DAY / 1000, scan: w.items / 2e6 }
}
export function cost(c: C, k = 1) {
  const e = estimate(c, k), files = c.files === 'disk' ? 50 : e.tb * 20 + e.served * 10 + (c.files === 'cdn' ? 500 : 0)
  return c.servers * 80 + STORE[c.store].cost + files + (c.ledger ? 150 : 0) + (c.search ? 400 : 0) + (c.backup === 'night' ? 50 : c.backup === 'away' ? 200 + e.tb * 10 : 0)
}
const few = (have: number, need: number) => have >= need ? ', which leaves too little to spare' : ''
interface Need { id: string; row: number; node: string; pass: boolean; why: string }
/** Every need, and whether this design meets it. `why` is what Mara says when it doesn't. */
export function judge(c: C, k = 1): Need[] {
  const w = world(c, k), e = estimate(c, k), room = c.servers * 500, q = STORE[c.store].q, lost = c.backup === 'none' ? Infinity : c.backup === 'night' ? 24 : 0
  return [
    { id: 'servers', row: 2, node: 'servers', pass: room >= e.rps * SPARE, why: `At the busiest second ${n(e.rps)} requests arrive. These servers can take ${n(room)}${few(room, e.rps)}.` },
    { id: 'store', row: 2, node: 'store', pass: q >= e.queries * SPARE, why: `The busiest second needs ${n(e.queries)} database queries. This can answer ${n(q)}${few(q, e.queries)}.` },
    { id: 'files', row: 3, node: 'files', pass: c.files !== 'disk' || (e.tb <= 4 && e.gbit <= 2), why: e.tb > 4 ? `There are ${size(e.tb)} of files, and one disk holds 4 TB.` : `Everybody opens a book at once. That’s ${e.gbit.toFixed(1)} Gbit a second from a machine that can send 2.` },
    { id: 'search', row: 3, node: 'search', pass: c.search || e.scan <= 0.5, why: `Looking through ${n(w.items)} titles one by one takes ${e.scan.toFixed(0)} second${e.scan >= 1.5 ? 's' : ''}. People give up.` },
    { id: 'ledger', row: 4, node: 'store', pass: c.ledger || !w.limited, why: 'Two people borrowed the same copy, because nothing checks whether it’s already out.' },
    { id: 'near', row: 5, node: 'files', pass: c.files === 'cdn' || !w.wide, why: 'A reader in Chile waits for every book to cross an ocean. The files live in one place.' },
    { id: 'open', row: 6, node: 'servers', pass: w.closes || (c.servers > 1 && c.store !== 'db' && c.files !== 'disk'), why: 'One machine broke and the library closed. This library may not close.' },
    { id: 'lose', row: 7, node: 'backup', pass: lost <= w.lose || (lost === 0), why: lost > 24 ? 'The disk broke and there was no second copy of anything.' : 'The backup is from last night. Everything since then is gone, and that’s more than we may lose.' },
  ]
}
const design = (c: C) => [c.servers, c.store, c.files, c.ledger, c.search, c.backup].join()
const list = (c: C) => c.asked.split('').map(Number), left = (c: C) => LIMIT - c.asked.length, useful = (c: C) => list(c).filter(i => i < 8).length
const bad = (s: S, c: C) => judge(c, s.scale).filter(x => !x.pass), over = (s: S, c: C) => cost(c, s.scale) > world(c, s.scale).budget
const fresh = (s: S, c: C) => s.shown === `${design(c)}x${s.scale}`, accepted = (s: S, c: C) => fresh(s, c) && !bad(s, c).length && !over(s, c)
/** Parts that could go and leave every need met. */
const extra = (s: S, c: C) => ([['a search engine', { search: false }, c.search], ['a loan check', { ledger: false }, c.ledger], ['shards', { store: 'replica' }, c.store === 'shards'], ['a copy of the database', { store: 'db' }, c.store === 'replica'], ['a CDN', { files: 'object' }, c.files === 'cdn'], ['object storage', { files: 'disk' }, c.files === 'object'], ['a second place', { backup: 'night' }, c.backup === 'away'], ['one of the servers', { servers: c.servers - 1 }, c.servers > 1]] as [string, Partial<C>, boolean][]).filter(([, d, on]) => on && judge({ ...c, ...d }, s.scale).every(x => x.pass)).map(x => x[0])

function view(s: S, c: C): Scene {
  const w = W[c.world], asked = list(c), now = fresh(s, c), fails = now ? bad(s, c) : [], lacks = (id: string) => fails.some(f => f.node === id), hurt = (id: string): Tone => lacks(id) ? 'bad' : now ? 'ok' : 'plain', say = [...w.answers, ...IDLE]
  if (s.scale > 1) say[1] = 'Five times as many: 2 million visits a day.'
  const cdn = c.files === 'cdn', copies = c.backup !== 'none'
  return {
    h: 560,
    tables: [{ id: 'ask', x: 12, y: 32, w: 696, title: `Mara says: “Design a library.” Click a question to ask it. ${left(c)} left.`, cols: ['Question', 'Her answer'.padEnd(50, '\u00a0')], act: 'ask', rows: ASK.map((q, i) => [q, asked.includes(i) ? say[i] : fails.some(f => f.row === i) ? 'You didn’t ask, and it mattered.' : '']), marks: Object.fromEntries(ASK.flatMap((_, i) => fails.some(f => f.row === i) ? [[String(i), 'bad' as Tone]] : asked.includes(i) ? [[String(i), (i > 7 ? 'dim' : 'info') as Tone]] : [])) }],
    nodes: [
      { id: 'u', kind: 'users', x: 60, y: 430, name: 'Readers' },
      { id: 'servers', kind: 'server', x: 205, y: 365, name: c.servers === 1 ? '1 server' : `${c.servers} servers`, stack: c.servers > 1 ? Math.min(3, c.servers) : undefined, tone: hurt('servers') },
      { id: 'store', kind: 'db', x: 370, y: 365, name: STORE[c.store].name, sub: c.ledger ? 'checks each loan' : 'no loan check', stack: c.store === 'db' ? undefined : c.store === 'replica' ? 2 : 3, tone: hurt('store') },
      { id: 'files', kind: c.files === 'disk' ? 'disk' : 'box', x: 370, y: 500, name: c.files === 'disk' ? 'One disk' : 'Object storage', sub: 'covers and books', tone: hurt('files') },
      ...(cdn ? [{ id: 'cdn', kind: 'cloud' as const, x: 205, y: 500, name: 'CDN', sub: 'near readers', tone: hurt('files') }] : []),
      ...(c.search || lacks('search') ? [{ id: 'search', kind: 'doc' as const, x: 545, y: 365, name: 'Search engine', sub: c.search ? 'an index' : 'missing', tone: hurt('search'), off: !c.search }] : []),
      ...(copies || lacks('backup') ? [{ id: 'backup', kind: 'disk' as const, x: 650, y: 500, name: c.backup === 'away' ? 'Second place' : 'Backup', sub: c.backup === 'none' ? 'missing' : c.backup === 'night' ? 'every night' : 'copied at once', tone: hurt('backup'), off: !copies }] : []),
    ],
    links: [{ from: 'u', to: 'servers', arrow: true }, { from: 'servers', to: 'store', arrow: true }, ...(cdn ? [{ from: 'u', to: 'cdn', arrow: true }, { from: 'cdn', to: 'files', arrow: true }] : [{ from: 'servers', to: 'files', arrow: true }]), ...(c.search ? [{ from: 'store', to: 'search', arrow: true }] : []), ...(copies ? [{ from: 'files', to: 'backup', arrow: true, dash: true }, { from: 'store', to: 'backup', arrow: true, dash: true }] : [])],
  }
}
const base: C = { world: 'town', asked: '', servers: 2, store: 'db', files: 'disk', ledger: false, search: false, backup: 'none' }
const video = { servers: 12, store: 'shards', files: 'cdn', ledger: true, search: true, backup: 'away' }, small = { servers: 1, store: 'db', files: 'disk', ledger: true, search: false, backup: 'night' }
const lab: Lab<S, C> = {
  still: true, cfg: base,
  controls: [
    { id: 'servers', label: 'Servers', kind: 'number', min: 1, max: 40, note: 'Each takes 500 requests a second, for £80' },
    { id: 'store', label: 'Database', kind: 'choice', options: [{ value: 'db', label: 'One, 3,000 queries a second, £300' }, { value: 'replica', label: 'With a copy, 12,000, £900' }, { value: 'shards', label: 'Split into shards, 40,000, £3,000' }] },
    { id: 'files', label: 'Keep the files on', kind: 'choice', options: [{ value: 'disk', label: 'One disk, up to 4 TB, £50' }, { value: 'object', label: 'Object storage, priced by the TB' }, { value: 'cdn', label: 'Object storage and a CDN, £500 more' }] },
    { id: 'ledger', label: 'Check that a copy is free', kind: 'toggle', note: '£150' }, { id: 'search', label: 'Search engine', kind: 'toggle', note: '£400' },
    { id: 'backup', label: 'Backup', kind: 'choice', options: [{ value: 'none', label: 'None' }, { value: 'night', label: 'Every night, £50' }, { value: 'away', label: 'A second place, £200 and £10 a TB' }] },
  ],
  init: () => ({ shown: '', shows: 0, talk: '', scale: 1 }),
  actions: [
    { id: 'show', label: 'Show it to Mara', tone: 'ok', run: (s, c) => { s.shown = `${design(c)}x${s.scale}`; s.shows++; s.talk = '' } },
    { id: 'grow', label: 'Five times the readers', tone: 'bad', when: (s, c) => c.world === 'ebook' && s.scale === 1, run: s => { s.scale = 5; s.talk = '' } },
    { id: 'ask', label: 'Ask a question', hidden: true, when: (_s, c) => left(c) > 0, run: (s, c, _r, a) => { if (!c.asked.includes(a)) { c.asked += a; s.talk = design(c) } } },
  ],
  view,
  say: (s, c) => {
    if (s.talk === design(c)) return HELPS[list(c).at(-1)!]
    if (!fresh(s, c)) return s.scale > 1 && s.shown.startsWith(`${design(c)}x`) ? 'Five times the readers. Show Mara the same drawing to see what gives out.' : !c.asked ? 'You know three words so far. Anything you draw now is a guess.' : 'Press Show it to Mara when each part answers something she said.'
    const f = bad(s, c), x = extra(s, c), more = f.length > 1 ? ` That’s one of ${f.length} problems.` : ''
    return f.length ? f[0].why + more : over(s, c) ? `It does everything, and costs ${gbp(cost(c, s.scale))} against a budget of ${gbp(world(c, s.scale).budget)}.${x.length ? ` Mara asks what ${x[0]} would be for.` : ''}` : x.length ? `Mara would build it. She does ask what ${x[0]} is for.` : 'Mara would build it. Every part answers one of her needs.'
  },
  readouts: (s, c) => { const e = estimate(c, s.scale), a = list(c), b = world(c, s.scale).budget, v = cost(c, s.scale); return [
    { name: 'Busiest second', value: a.includes(1) && a.includes(2) ? `${e.rps < 10 ? e.rps.toFixed(1) : n(e.rps)} requests` : a.includes(1) || a.includes(2) ? 'half known' : 'unknown' }, { name: 'Files to keep', value: a.includes(3) ? size(e.tb) : 'unknown' },
    { name: 'Cost a month', value: a.includes(3) || c.files === 'disk' && c.backup !== 'away' ? gbp(v) : 'depends on the files', tone: a.includes(3) && v > b ? 'bad' : 'plain' }, { name: 'Budget', value: gbp(b) }, { name: 'Questions left', value: String(left(c)) },
  ] },
  missions: {
    explore: {
      title: 'Three words from Mara', say: 'Mara says “Design a library”, and waits. Theo has already drawn the one from a video he saw. **Click questions to ask her**, then change the drawing until she’d build it.',
      setup: { cfg: { ...video, world: 'town' } },
      tasks: [{ text: 'Work out how busy the busiest second is', done: h => list(h.c).includes(1) && list(h.c).includes(2) }, { text: 'Show Mara a design that costs more than she has', done: h => h.ever((s, c) => fresh(s, c) && over(s, c)) }, { text: 'Show her one she would build', done: h => accepted(h.s, h.c) }],
      hints: ['Two answers are needed for the busiest second: how many people come, and when they come together.', 'Press Show it to Mara with Theo’s drawing. Then compare each part with what she told you.', 'One server, one database and one disk are enough for a town. Keep the loan check, and a nightly backup.'],
      learned: 'The drawing from the video was a good answer to another question. **A part belongs in a design when you can name the requirement it serves.**',
      solve: [['do', 'ask', '1'], ['do', 'ask', '2'], ['do', 'show'], ['do', 'ask', '3'], ['do', 'ask', '4'], ['set', { servers: 1 }], ['set', { store: 'db' }], ['set', { files: 'disk' }], ['set', { search: false }], ['do', 'ask', '7'], ['set', { backup: 'night' }], ['do', 'show']],
    },
    simulate: {
      title: 'The same three words', say: 'Another day, another candidate, and Mara says “Design a library” again. **She’s thinking of a different one.** Theo’s small design from last time is on the board. Her budget is a clue. Find out where the money has to go.',
      setup: { cfg: { ...small, world: 'archive' } },
      tasks: [{ text: 'Work out how much there is to keep', done: h => list(h.c).includes(3) }, { text: 'Find a need that a nightly backup can’t meet', done: h => h.ever((s, c) => fresh(s, c) && c.backup === 'night' && bad(s, c).some(f => f.id === 'lose')) || list(h.c).includes(7) }, { text: 'Show her a design she would build, with a question to spare', done: h => accepted(h.s, h.c) && left(h.c) > 0 }],
      hints: ['Number of things times size of each. The readout does the sum once you’ve asked.', 'Ask what may be lost. Then compare it with what each backup can lose.', 'One server and one database are plenty. The files go to object storage with a second place, and 50 million pages need a search engine.'],
      learned: 'Here nearly all the cost is storage, and the traffic is tiny. **A rough estimate tells you which part deserves the thinking**, before you’ve drawn anything.',
      solve: [['do', 'ask', '0'], ['do', 'ask', '3'], ['set', { files: 'object' }], ['set', { search: true }], ['do', 'show'], ['do', 'ask', '7'], ['set', { backup: 'away' }], ['set', { ledger: false }], ['do', 'show']],
    },
    break: {
      title: 'Answer first, ask later', say: 'A candidate in a hurry hears “library”, thinks of the one in town and starts drawing. **Show Mara the design without asking anything**, and count what goes wrong. Then see that not every question helps.',
      setup: { cfg: { ...small, world: 'ebook' } },
      tasks: [{ text: 'Show a design before asking a single question', done: h => h.ever((s, c) => s.shows > 0 && !c.asked) }, { text: 'Be wrong in at least five ways at once', done: h => h.ever((s, c) => fresh(s, c) && bad(s, c).length >= 5) }, { text: 'Spend a question on something that changes nothing', done: h => /[89]/.test(h.c.asked) }],
      hints: ['Press Show it to Mara now.', 'The red rows are the questions that would have warned you.', 'Two of the ten questions leave every part of the drawing as it was.'],
      learned: 'Nothing was wrong with the design. It was the answer to a question Mara hadn’t asked. **A good question is one where two possible answers lead to two different drawings.**',
      solve: [['do', 'show'], ['do', 'ask', '8'], ['do', 'ask', '1']],
    },
    fix: {
      title: 'Then make it five times bigger', say: 'It’s the same library, and this time you get to ask. Design it. Then expect the interviewer’s favourite next line: **five times the readers, for three times the money**. Find what gives out.',
      setup: { cfg: { ...small, world: 'ebook' } },
      tasks: [{ text: 'Show Mara a design she would build for today’s readers', done: h => h.ever((s, c) => s.scale === 1 && accepted(s, c)) }, { text: 'Grow it, and show her that same design again to see what gives out', done: h => h.ever((s, c) => s.scale > 1 && fresh(s, c) && bad(s, c).some(f => f.id === 'servers' || f.id === 'store')) }, { text: 'Show a design she would build at the new size', done: h => h.s.scale > 1 && accepted(h.s, h.c) }],
      hints: ['Ask about people, the busiest time, sizes, where they are and what may be lost. The rest can be worked out by showing it.', 'Press Five times the readers, then Show it to Mara. Two parts are too small.', 'About 7,000 requests a second with 30% spare is over 9,000. Divide by 500 for the servers. A copied database can’t keep up, so split it.'],
      learned: 'Adding servers was easy, and it only moved the queue to the database. **Name the next bottleneck before somebody asks**, with the number at which it arrives.',
      solve: [['do', 'ask', '1'], ['do', 'ask', '2'], ['do', 'ask', '3'], ['do', 'ask', '5'], ['do', 'ask', '7'], ['set', { servers: 4 }], ['set', { store: 'replica' }], ['set', { files: 'cdn' }], ['set', { search: true }], ['set', { backup: 'away' }], ['do', 'show'], ['do', 'grow'], ['do', 'show'], ['set', { servers: 19 }], ['do', 'show'], ['set', { store: 'shards' }], ['do', 'show']],
    },
  },
  prove: {
    title: 'A library you haven’t met', say: 'Mara says “Design a library” once more, and it’s none of the ones so far. You have **five questions and £2,500 a month**. Ask by clicking the table, then set the design. The questions you asked are graded too.',
    start: { ...base, world: 'schools', servers: 1 },
    hints: ['Four of your five questions must be ones that can change the drawing.', 'Visits a day, times 30 requests, times the peak, divided by 86,400 seconds. Then add 30%.', 'If everybody opens a 5 MB book in the same few minutes, can one machine send them all?'],
    checks: c => {
      const e = estimate(c), all = judge(c), ok = (...ids: string[]) => all.filter(x => ids.includes(x.id)).find(x => !x.pass), w = W[c.world], v = cost(c), line = (f: Need | undefined, good: string) => f ? f.why : good
      const busy = ok('servers', 'store'), files = ok('files', 'search', 'near', 'ledger'), open = ok('open'), lose = ok('lose')
      return [
        { name: 'Questions that change the design', pass: useful(c) >= 4 && c.asked.length <= LIMIT, got: `${useful(c)} asked`, want: 'at least 4 of your 5' },
        { name: 'The busiest second', pass: !busy, got: line(busy, `${n(e.rps)} requests a second, with room to spare`), want: 'servers and database keep 30% spare' },
        { name: 'Everybody opens a book', pass: !files, got: line(files, `${e.gbit.toFixed(1)} Gbit a second goes out without a queue`), want: 'files fit, and leave fast enough' },
        { name: 'One machine breaks', pass: !open, got: line(open, 'Another took over, and lessons went on'), want: 'the library stays open' },
        { name: 'A bad day for the data', pass: !lose, got: line(lose, c.backup === 'away' ? 'Nothing was lost' : 'Less than a day of notes was lost'), want: 'a day at most' },
        { name: 'The budget', pass: v <= w.budget, got: `${gbp(v)} a month`, want: `${gbp(w.budget)} at most` },
      ]
    },
    answer: { asked: '12367', servers: 6, store: 'replica', files: 'object', ledger: false, search: false, backup: 'night' },
    wrong: [{ asked: '12367', servers: 6, store: 'replica', files: 'cdn', search: true, backup: 'night' }, { asked: '12367', ...small }, { asked: '12367', servers: 6, store: 'replica', files: 'disk', backup: 'night' }, { asked: '89', servers: 6, store: 'replica', files: 'object', backup: 'night' }],
    questions: [
      { kind: 'choice', ask: 'You’re asked to design parking for a city. Which question changes the design most?', options: [{ text: 'Should the app be blue or green?', why: 'Either answer gives you the same system.' }, { text: 'Must two drivers never be sold the same space?', right: true, why: 'Yes. If a space can be reserved, you need one place that decides who has it. If the app only shows how full a street is, a rough count will do.' }, { text: 'Will we use the cloud?', why: 'It’s worth knowing later. The parts and their connections come out much the same.' }] },
      { kind: 'number', ask: 'A recipe site has 2 million visits a day. Each makes 20 requests, and the busiest second is four times the average. About how many requests is that? Use 100,000 seconds for a day.', unit: 'requests a second', answer: 1600, within: 260, right: 'Right. 40 million requests over 100,000 seconds is 400, and four times that is 1,600. With 86,400 seconds it’s 1,850. The design is the same.', wrong: 'Multiply visits by requests, divide by 100,000, then multiply by the peak.' },
      { kind: 'order', ask: 'You have 45 minutes. Put the work in order.', items: ['Ask what it must do, and agree what to leave out', 'Estimate traffic and storage', 'Sketch the data and the few calls people make', 'Draw the main parts and follow one request through them', 'Go deep on the riskiest part', 'Say what breaks first as it grows'], right: 'Right. Each step uses what the one before found out.', wrong: 'Start with what it must do. You can’t choose the riskiest part before you’ve drawn the parts.' },
      { kind: 'choice', ask: 'Halfway through, the interviewer says “Interesting. Why did you split the database?” Which reply is best?', options: [{ text: '“Large companies do it.”', why: 'They had a reason. The interviewer is asking for yours.' }, { text: '“You’re right, I’ll take it out.”', why: 'It was a question. Giving in at once says there was never a reason.' }, { text: '“Shards are faster.”', why: 'One shard is no faster than one database. Splitting buys room, and makes questions across all the data harder.' }, { text: '“We need 27,000 queries a second and a copied one stops at 12,000. If traffic were a third of this, I wouldn’t.”', right: true, why: 'Yes. It gives the number, the limit and the point where the decision would change.' }] },
    ],
    model: 'You said schoolbooks on tablets, for 900,000 pupils, all opening them on Monday at nine. That’s about 2,250 requests in the busiest second, so six servers, and a database with a copy.\n\nThe books are only 150 GB. **Storage isn’t the problem; sending them all at once is.** That’s 3 Gbit a second, too much for one machine, so they go in object storage.\n\nLessons can’t stop, so nothing stands alone. A nightly backup is enough, because you can bear to lose a day of notes.\n\nI left out shards, a search engine and a CDN. If you sell this abroad, I’d add the CDN first. I didn’t ask about loans. I’m assuming that every pupil may open every book. Is that right?',
    checklist: ['Links each part to something Mara said', 'Shows the sum behind the busiest second', 'Says what was left out, and when to add it', 'Names an assumption and checks it'],
    compare: { head: ['The library', 'What decides the design', 'What it doesn’t need'], rows: [['A town’s paper books', 'One copy, one borrower', 'Nearly everything in the video'], ['E-books, worldwide', 'Distance, licences, never closing', 'Shards, until it grows'], ['Scanned newspapers', '1,000 TB, and losing none of it', 'More than one server'], ['Schoolbooks', 'Everyone at nine on Monday', 'Shards, search, a CDN']] },
  },
}
export default lab
