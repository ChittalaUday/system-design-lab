import { num, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// Every number is counted from real messages. The shop has 50 books by 12 authors. For each style the lab builds the actual
// JSON text, GraphQL query or Protocol Buffers bytes and measures them, before any gzip.
// Each request and its answer also carry about 100 bytes of headers, once HTTP/2 has shrunk them.
// Plain REST: one list, then one call for each author and each rating. HTTP/2 sends those together, so they are one more trip.
// A database query takes 0.5 ms and they run one after another. Trips and speeds: phone 150 ms and 2 Mbit/s; partner 40 ms
// and 20 Mbit/s; warehouse 1 ms and 1 Gbit/s. The warehouse makes 2,000 calls a second.
type C = { client: string; app: string; partner: string; house: string; n: number; batch: boolean; euro: string; wantApp: string; wantPartner: string; wantHouse: string }
interface S { asked: number }
const HEAD = 100, FIELDS = ['title', 'price', 'author', 'stars', 'blurb', 'pages', 'published', 'shelf', 'stock', 'weight'] as const
type F = (typeof FIELDS)[number]
const WHO = { app: { name: 'Phone app', kind: 'phone', rtt: 150, speed: 250, want: 'wantApp' }, partner: { name: 'Partner', kind: 'laptop', rtt: 40, speed: 2500, want: 'wantPartner' }, house: { name: 'Warehouse', kind: 'van', rtt: 1, speed: 125000, want: 'wantHouse' } } as const
type Who = keyof typeof WHO
const BASE = ['The Salt Orchard', 'A Field Guide to Fog', 'Nine Small Rivers', "The Clockmaker's Daughters-in-Law"]
const BLURB = 'A family of salt makers plants an orchard on a marsh, against all advice. Forty years later somebody has to decide whether to let the sea back in. A quiet, funny book about stubbornness, weather and the people who stay.'
const AUTHORS = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, name: `Author ${i + 1}`, country: 'GB', bio: 'Lives by the coast and has written several novels, a book of essays and one very short play. Teaches on Tuesdays.' }))
const BOOKS = Array.from({ length: 50 }, (_, i) => ({ id: 1001 + i, title: BASE[i % 4] + (i > 3 ? `, volume ${Math.floor(i / 4) + 1}` : ''), authorId: (i * 5) % 12 + 1, price: 999 + (i * 137) % 1500, blurb: BLURB, pages: 180 + (i * 37) % 400, published: `20${10 + (i % 15)}-0${1 + (i % 9)}-14`, shelf: `B-${10 + (i % 80)}-${1 + (i % 6)}`, stock: 3 + (i * 7) % 60, weight: 210 + (i * 29) % 500, isbn: String(9780000000000 + i * 7919), cover: `https://img.inkwell.example/covers/${1001 + i}.jpg`, language: 'en' }))
const stars = (id: number) => ({ bookId: id, average: 3 + (id % 20) / 10, count: 12 + (id * 31) % 900 })
type Row = (typeof BOOKS)[number]
const utf = new TextEncoder(), size = (t: string) => utf.encode(t).length

// A small Protocol Buffers writer and reader: whole numbers as varints, text and messages with a length in front.
type Msg = [field: number, value: number | string | Msg][]
const varint = (n: number): number[] => n < 128 ? [n] : [(n & 127) | 128, ...varint(Math.floor(n / 128))]
const encode = (m: Msg): number[] => m.flatMap(([f, v]) => { if (typeof v === 'number') return v ? [...varint(f * 8), ...varint(v)] : []; const b = typeof v === 'string' ? [...utf.encode(v)] : encode(v); return [...varint(f * 8 + 2), ...varint(b.length), ...b] })
/** Reads the numbers in a message. A field that arrives with the wrong wire type is skipped, as real readers do. */
function numbers(b: number[]): Record<number, number> {
  const out: Record<number, number> = {}; let i = 0
  const next = () => { let v = 0, k = 1; for (;;) { const x = b[i++]; v += (x & 127) * k; k *= 128; if (x < 128) return v } }
  while (i < b.length) { const tag = next(), f = Math.floor(tag / 8); if (tag % 8 === 0) out[f] = next(); else { const k = next(); i += k } }
  return out
}
const NUMBER: Record<F, number> = { title: 2, price: 3, author: 4, stars: 5, blurb: 6, pages: 7, published: 8, shelf: 9, stock: 10, weight: 11 }
const plain = (b: Row, f: F): number | string => f === 'author' ? AUTHORS[b.authorId - 1].name : f === 'stars' ? stars(b.id).average : b[f]

interface Cost { style: string; requests: number; trips: number; queries: number; bytes: number; used: number; unused: number; names: number; head: number; ask: string; answer: string; ms: number; fresh: number; price: string; got: F[] }
const styleOf = (c: C, who: Who) => c[who]
const wants = (c: C, who: Who) => c[WHO[who].want].split(',').filter(Boolean) as F[]
/** Build the messages one client needs, and count them. */
function measure(c: C, who: Who): Cost {
  const style = styleOf(c, who), want = wants(c, who), rows = BOOKS.slice(0, c.n), has = (f: F) => want.includes(f), w = WHO[who]
  const euro = c.euro === 'replace' || c.euro === 'add' ? c.euro : 'none', money = (p: number) => ({ amount: p, currency: 'GBP' })
  let requests = 1, trips = 1, queries = 1 + (has('author') ? 1 : 0) + (has('stars') ? 1 : 0), body = 0, used = 0, unused = 0, ask = '', answer = '', price = '-', extra = 0, got: F[] = want
  const val = (v: unknown, need: boolean) => { const k = size(JSON.stringify(v)); if (need) used += k; else unused += k }
  const old = (p: unknown) => `£${((p as number) / 100).toFixed(2)}` // what the client's old code does with the price it finds
  if (style === 'rest') {
    const out = rows.map(b => ({ ...b, price: euro === 'replace' ? money(b.price) : b.price, ...(euro === 'add' ? { money: money(b.price) } : {}) }))
    const text = JSON.stringify(out); body = size(text); ask = `GET /books?limit=${c.n}`; answer = text; got = [...FIELDS].filter(f => (f !== 'author' && f !== 'stars') || has(f))
    for (const b of out) for (const [k, v] of Object.entries(b)) val(v, has(k as F) || k === 'id')
    if (has('author')) for (const id of new Set(rows.map(b => b.authorId))) { const a = AUTHORS[id - 1]; body += size(JSON.stringify(a)); for (const [k, v] of Object.entries(a)) val(v, k === 'name'); requests++; queries++ }
    if (has('author')) queries--
    if (has('stars')) { queries--; for (const b of rows) { const r = stars(b.id); body += size(JSON.stringify(r)); for (const [k, v] of Object.entries(r)) val(v, k === 'average'); requests++; queries++ } }
    if (requests > 1) trips = 2
    price = old(JSON.parse(text)[0].price)
  } else if (style === 'fields') {
    const out = rows.map(b => { const o: Record<string, unknown> = { id: b.id }; for (const f of want) o[f] = f === 'price' && euro === 'replace' ? money(b.price) : plain(b, f); if (has('price') && euro === 'add') o.money = money(b.price); return o })
    const text = JSON.stringify(out); body = size(text); ask = `GET /for-${who}/books?limit=${c.n}`; answer = text
    for (const b of out) for (const [k, v] of Object.entries(b)) val(v, k !== 'money')
    price = old(JSON.parse(text)[0].price)
  } else if (style === 'graphql') {
    const q = `{ books(limit: ${c.n}) { id ${want.map(f => f === 'author' ? 'author { name }' : f === 'stars' ? 'rating { average }' : f).join(' ')} } }`
    ask = `POST /graphql ${JSON.stringify({ query: q })}`; extra = size(JSON.stringify({ query: q }))
    if (euro === 'replace' && has('price')) { answer = JSON.stringify({ errors: [{ message: 'Field "price" of type "Money" must have a selection of subfields.' }] }); body = size(answer); queries = 0; got = []; price = 'nothing: error' }
    else {
      const out = rows.map(b => { const o: Record<string, unknown> = { id: b.id }; for (const f of want) if (f === 'author') o.author = { name: plain(b, f) }; else if (f === 'stars') o.rating = { average: plain(b, f) }; else o[f] = plain(b, f); return o })
      answer = JSON.stringify({ data: { books: out } }); body = size(answer); for (const b of rows) { val(b.id, true); for (const f of want) val(plain(b, f), true) }
      if (!c.batch) queries = 1 + (has('author') ? c.n : 0) + (has('stars') ? c.n : 0)
      price = old(JSON.parse(answer).data.books[0].price)
    }
  } else {
    const one = (b: Row): Msg => [[1, b.id], ...want.map(f => [NUMBER[f], f === 'price' && euro === 'replace' ? [[1, b.price], [2, 'GBP']] as Msg : f === 'stars' ? Math.round(stars(b.id).average * 10) : plain(b, f)] as Msg[number]), ...(has('price') && euro === 'add' ? [[12, [[1, b.price], [2, 'GBP']] as Msg] as Msg[number]] : [])]
    const bytes = encode(rows.map(b => [1, one(b)] as Msg[number])); body = bytes.length + 5; extra = 5 + encode([[1, c.n]]).length
    ask = `/inkwell.Books/ListFor${who[0].toUpperCase() + who.slice(1)}  limit = ${c.n}`; answer = bytes.slice(0, 28).map(x => x.toString(16).padStart(2, '0')).join(' ')
    for (const b of rows) for (const [, v] of one(b)) used += typeof v === 'number' ? varint(v).length : typeof v === 'string' ? size(v) : encode(v).length
    price = old(numbers(encode(one(rows[0])))[NUMBER.price] ?? 0)
  }
  if (!has('price')) price = 'not used'
  const head = requests * HEAD + extra, bytes = body + head
  return { style, requests, trips, queries, bytes, used, unused, names: body - used - unused, head, ask, answer, ms: trips * w.rtt + bytes / w.speed + queries * 0.5, fresh: style === 'fields' || style === 'grpc' ? 3 : 0, price, got }
}
const right = (c: C, who: Who) => { const p = measure(c, who).price; return p === 'not used' || p === `£${(BOOKS[0].price / 100).toFixed(2)}` }
const mbit = (c: C) => (measure(c, 'house').bytes * 8 * 2000) / 1e6
/** Many partners ask for the same page. A GET has an address, so an ordinary web cache can answer after the first. */
const partnerQueries = (c: C) => measure(c, 'partner').queries * (c.partner === 'rest' || c.partner === 'fields' ? 1 : 1000)
const kb = (b: number) => b < 1000 ? `${num(b)} B` : `${num(b / 1000, 1)} KB`
const cut = (t: string, n: number) => t.length > n ? t.slice(0, n - 3) + '...' : t
const STYLE: Record<string, string> = { rest: 'REST, whole records', fields: 'REST, an address per screen', graphql: 'GraphQL', grpc: 'gRPC' }

function view(_s: S, c: C): Scene {
  const who = c.client as Who, m = measure(c, who), w = WHO[who], want = wants(c, who), b = BOOKS[0], ok = right(c, who)
  const rows = FIELDS.map(f => { const here = m.got.includes(f); return [f, here ? cut(f === 'price' ? m.price === 'not used' ? 'sent' : m.price : String(plain(b, f)), 22) : m.price.startsWith('nothing') && want.includes(f) ? 'missing' : '', want.includes(f) ? 'yes' : here ? 'no, wasted' : 'no'] })
  const marks: Record<string, Tone> = {}
  FIELDS.forEach((f, i) => { const here = m.got.includes(f), need = want.includes(f); if (need && (!here || (f === 'price' && !ok))) marks[i] = 'bad'; else if (need) marks[i] = 'ok'; else if (here) marks[i] = 'warn' })
  return {
    h: 520,
    nodes: [{ id: 'c', kind: w.kind, x: 90, y: 60, name: w.name, sub: `${num(m.ms)} ms in all`, tone: ok ? 'plain' : 'bad' }, { id: 'api', kind: 'server', x: 370, y: 60, name: 'Book API', sub: STYLE[m.style] }, { id: 'db', kind: 'db', x: 620, y: 60, name: 'Database', sub: `${m.queries} ${m.queries === 1 ? 'query' : 'queries'}`, tone: m.queries > 10 ? 'bad' : 'plain', stack: Math.min(9, Math.floor(m.queries / 11)) }],
    links: [{ from: 'c', to: 'api', flow: Math.min(3, m.requests / 6 + 0.4), label: `${m.trips} trip${m.trips > 1 ? 's' : ''}, ${m.requests} request${m.requests > 1 ? 's' : ''}` }, { from: 'api', to: 'db', flow: Math.min(3, m.queries / 12 + 0.3), tone: m.queries > 10 ? 'bad' : undefined }],
    tables: [{ id: 'f', x: 30, y: 158, w: 330, title: 'The first book, as this client reads it', cols: ['Field', 'Arrives as', 'Needed?'], rows, marks, act: 'field' }],
    bars: [{ id: 'b', x: 390, y: 178, w: 305, title: `Where the ${num(m.bytes)} bytes go`, max: Math.max(2000, m.used, m.unused, m.names, m.head), items: [{ name: 'Needed values', v: m.used, text: kb(m.used), tone: 'ok' }, { name: 'Unused values', v: m.unused, text: kb(m.unused), tone: 'warn' }, { name: 'Names, marks', v: m.names, text: kb(m.names) }, { name: 'Asking, headers', v: m.head, text: kb(m.head) }] }],
    texts: [{ id: 'click', x: 390, y: 322, t: 'Click a field to add it to this client’s screen,\nor take it away.' }, { id: 'cache', x: 390, y: 372, t: m.style === 'rest' || m.style === 'fields' ? 'Any web cache can keep this answer.' : m.style === 'graphql' ? 'Sent as a POST, so web caches skip it.' : 'Binary, so web caches and browsers\ncan’t read it unaided.', size: 'md' }, { id: 'ask', x: 30, y: 462, t: 'Ask   ' + cut(m.ask, 84), mono: true }, { id: 'ans', x: 30, y: 486, t: 'Get   ' + cut(m.answer, 84), mono: true, tone: ok ? 'plain' : 'bad' }],
  }
}
const styles = ['rest', 'fields', 'graphql', 'grpc'].map(value => ({ value, label: STYLE[value] }))
const lab: Lab<S, C> = {
  still: true,
  cfg: { client: 'app', app: 'rest', partner: 'rest', house: 'rest', n: 20, batch: false, euro: 'none', wantApp: 'title,price,author,stars', wantPartner: 'title,price,blurb,pages,published', wantHouse: 'shelf,stock,weight' },
  controls: [
    { id: 'client', label: 'Who is asking', kind: 'choice', options: [{ value: 'app', label: 'The phone app' }, { value: 'partner', label: 'A partner shop' }, { value: 'house', label: 'The warehouse' }] },
    { id: 'app', label: 'The app talks', kind: 'choice', options: styles, when: c => c.client === 'app' },
    { id: 'partner', label: 'Partners talk', kind: 'choice', options: styles, when: c => c.client === 'partner' },
    { id: 'house', label: 'The warehouse talks', kind: 'choice', options: styles, when: c => c.client === 'house' },
    { id: 'n', label: 'Books in the list', kind: 'number', min: 1, max: 50 },
    { id: 'batch', label: 'Batch the lookups in GraphQL', kind: 'toggle', note: 'Collect the author numbers, then ask once', when: c => [c.app, c.partner, c.house].includes('graphql') },
    { id: 'euro', label: 'Prices need a currency', kind: 'choice', options: [{ value: 'none', label: 'Not yet' }, { value: 'replace', label: 'Change “price” itself' }, { value: 'add', label: 'Add “money” beside “price”' }, { value: 'v2', label: 'Publish a second version' }] },
  ],
  init: () => ({ asked: 0 }),
  actions: [{ id: 'field', label: 'Add or remove a field', hidden: true, run: (s, c, _r, a) => { const who = c.client as Who, k = WHO[who].want, f = FIELDS[+a], w = wants(c, who); c[k] = FIELDS.filter(x => x === f ? !w.includes(x) : w.includes(x)).join(','); s.asked++ } }],
  view,
  say: (_s, c) => { const who = c.client as Who, m = measure(c, who), n = WHO[who].name.toLowerCase()
    if (!right(c, who)) return m.style === 'graphql' ? 'The old query no longer fits the schema, so the whole answer is an error.' : m.style === 'grpc' ? 'The old code doesn’t recognise the new price, so it falls back to zero. Nothing reports an error.' : 'The old code divides an object by 100 and shows £NaN.'
    if (m.style === 'graphql' && m.queries > 10) return `One request became ${m.queries} database queries: one for the list, then one for each lookup.`
    if (m.style === 'rest' && m.requests > 1) return `The list has no author names or stars, so the ${n} makes ${m.requests - 1} more requests.`
    return m.unused > m.used ? `The ${n} throws away ${num((m.unused / m.bytes) * 100)}% of what it receives.` : `The ${n} gets what it needs in ${m.trips === 1 ? 'one trip' : m.trips + ' trips'} and ${kb(m.bytes)}.` },
  readouts: (_s, c) => { const m = measure(c, c.client as Who), broken = (Object.keys(WHO) as Who[]).filter(w => !right(c, w)); return [
    { name: 'Bytes', value: num(m.bytes) }, { name: 'Trips', value: String(m.trips), tone: m.trips > 1 ? 'warn' : 'ok' }, { name: 'Database queries', value: num(m.queries), tone: m.queries > 10 ? 'bad' : 'ok' },
    c.client === 'house' ? { name: 'At 2,000 calls a second', value: `${num(mbit(c), mbit(c) < 100 ? 1 : 0)} Mbit/s` } : { name: 'Time to arrive', value: `${num(m.ms)} ms` }, { name: 'Old code broken', value: broken.length ? broken.map(w => WHO[w].name).join(', ') : 'Nobody’s', tone: broken.length ? 'bad' : 'ok' }] },
  missions: {
    explore: {
      title: 'See what a list of books costs', say: 'The phone app shows twenty books: **title, price, author and stars**. The shop’s REST API sends whole book records. Look at what arrives, then try the other styles.',
      tasks: [{ text: 'Get the list in one trip', done: h => h.c.client === 'app' && measure(h.c, 'app').trips === 1 && wants(h.c, 'app').length >= 4 }, { text: 'Get it with no unused values at all', done: h => h.c.client === 'app' && measure(h.c, 'app').unused === 0 && wants(h.c, 'app').length >= 4 }, { text: 'With GraphQL, add the blurb and see the query change', done: h => h.used('field') > 0 && h.c.app === 'graphql' && wants(h.c, 'app').includes('blurb') }],
      hints: ['The orange rows arrive and are never shown.', 'Change “The app talks” and compare the four bars.', 'Choose GraphQL, then click the blurb row in the table. Read the line that starts with Ask.'],
      learned: 'Plain REST gives everyone the same record. That’s **over-fetching** when it’s too much, and **under-fetching** when you must ask again. In GraphQL, the client writes the list of what it wants.',
      solve: [['set', { app: 'fields' }], ['set', { app: 'grpc' }], ['set', { app: 'graphql' }], ['do', 'field', '4']],
    },
    simulate: {
      title: 'Feed a warehouse 2,000 times a second', say: 'The warehouse’s machines ask for the shelf, stock and weight of **50 books, 2,000 times a second**. Inside the building trips are quick. Bytes are what add up. Bring the traffic down.',
      setup: { cfg: { client: 'house', n: 50 } },
      tasks: [{ text: 'Get under 100 Mbit/s with all 50 books', done: h => h.c.n === 50 && wants(h.c, 'house').length >= 3 && mbit(h.c) < 100 }, { text: 'Get under 20 Mbit/s', done: h => h.c.n === 50 && wants(h.c, 'house').length >= 3 && mbit(h.c) < 20 }],
      hints: ['Whole records carry a blurb and a cover address that no machine reads.', 'Once the unused values are gone, look at “Names, marks”. That’s the word "shelf", fifty times.', 'gRPC sends a number in place of each name, and packs numbers tightly.'],
      learned: 'Both sides share a **schema**, so the message needn’t carry its own field names. That saves bytes and work on every call. The price is that you can’t read it with your eyes.',
      solve: [['set', { house: 'fields' }], ['set', { house: 'graphql' }], ['set', { house: 'grpc' }]],
    },
    break: {
      title: 'Hide a hundred queries, then break old code', say: 'GraphQL gave the app one tidy request. Look at the database side of it with **50 books**. Then prices need a currency, and somebody changes the `price` field itself, while old versions of the app are still out there.',
      setup: { cfg: { client: 'app', app: 'graphql', n: 10 } },
      tasks: [{ text: 'Make one request cause more than 100 queries', done: h => h.ever((_s, c) => measure(c, c.client as Who).requests === 1 && measure(c, c.client as Who).queries > 100) }, { text: 'Change “price” itself and lose the whole answer', done: h => h.ever((_s, c) => c.euro === 'replace' && c.client === 'app' && c.app === 'graphql' && !right(c, 'app')) }, { text: 'Find a style where the old code shows a wrong price and nothing reports an error', done: h => h.ever((_s, c) => c.euro === 'replace' && ['grpc', 'rest', 'fields'].includes(c[c.client as Who]) && !right(c, c.client as Who)) }],
      hints: ['Each book asks for its own author and its own rating.', '1 + 50 + 50 is 101. Now set “Prices need a currency” to change the field.', 'Keep that setting and switch the app to gRPC. Look at the price row.'],
      learned: 'The hidden loop is called the **N+1 problem**. As for the change, a loud error is bad and a silent £0.00 is worse. No style makes it safe to change the meaning of a field that others read.',
      solve: [['set', { n: 50 }], ['set', { euro: 'replace' }], ['set', { app: 'grpc' }]],
    },
    fix: {
      title: 'Change the API without breaking anyone', say: 'Keep GraphQL for the app, with 50 books. Bring the queries down, and give prices a currency **without touching old code**. Some readers won’t update the app until next year.',
      setup: { cfg: { client: 'app', app: 'graphql', house: 'grpc', n: 50, euro: 'replace' } },
      tasks: [{ text: 'Draw 50 books, authors and stars with 3 queries or fewer', done: h => h.c.client === 'app' && h.c.app === 'graphql' && h.c.n === 50 && ['author', 'stars', 'price'].every(f => wants(h.c, 'app').includes(f as F)) && right(h.c, 'app') && measure(h.c, 'app').queries <= 3 }, { text: 'Publish the currency with every old client still right', done: h => (h.c.euro === 'add' || h.c.euro === 'v2') && (Object.keys(WHO) as Who[]).every(w => right(h.c, w)) }, { text: 'Look at a partner’s answer after the change', done: h => h.c.client === 'partner' && (h.c.euro === 'add' || h.c.euro === 'v2') && right(h.c, 'partner') }],
      hints: ['Fifty lookups by number can be one lookup with a list of fifty numbers.', 'Old code ignores a field it has never heard of.', 'Turn on batching, add “money” beside “price”, then choose the partner as the client.'],
      learned: 'Add, don’t change. Old readers ignore what’s new and new readers prefer it. Remove the old field only when you can see that nobody asks for it.',
      solve: [['set', { batch: true }], ['set', { euro: 'add' }], ['set', { client: 'partner' }]],
    },
  },
  prove: {
    title: 'Choose a style for each of three clients', say: 'Pick for the app, the partners and the warehouse. Lists have 50 books. The app team designs **three new screens a month** and doesn’t want to wait for anyone. A thousand partners ask for the same page.',
    start: { app: 'rest', partner: 'graphql', house: 'rest', n: 50, batch: false, euro: 'replace' }, hints: ['One style needn’t serve everybody.', 'What does each client care about: trips, caching or bytes?', 'Use “Who is asking” to see each client’s own setting.'],
    checks: c0 => {
      const c: C = { ...c0, n: 50, wantApp: 'title,price,author,stars', wantPartner: 'title,price,blurb,pages,published', wantHouse: 'shelf,stock,weight' }, a = measure(c, 'app'), broken = (Object.keys(WHO) as Who[]).filter(w => !right(c, w)), pq = partnerQueries(c)
      return [
        { name: 'The app’s list', pass: a.trips === 1 && a.ms < 300, got: `${a.trips} trip${a.trips > 1 ? 's' : ''}, ${num(a.bytes)} bytes, ${num(a.ms)} ms`, want: '1 trip, under 300 ms' },
        { name: 'The app’s queries', pass: a.queries <= 5, got: `${a.queries} for one screen`, want: '5 at most' },
        { name: 'Three new screens', pass: a.fresh === 0, got: a.fresh ? 'The server team must write 3 new answers' : 'The app team needs nobody', want: 'no server work' },
        { name: '1,000 partners, one page', pass: pq <= 10, got: `${num(pq)} database queries`, want: '10 at most' },
        { name: 'The warehouse link', pass: mbit(c) < 20, got: `${num(mbit(c), 1)} Mbit/s`, want: 'under 20 Mbit/s' },
        { name: 'Old code after the price change', pass: !broken.length && c.euro !== 'none', got: c.euro === 'none' ? 'Prices still have no currency' : broken.length ? `Wrong for: ${broken.map(w => WHO[w].name.toLowerCase()).join(', ')}` : 'Every old client is still right', want: 'a currency, and nobody broken' },
      ]
    },
    answer: { app: 'graphql', partner: 'rest', house: 'grpc', batch: true, euro: 'add' },
    wrong: [{ app: 'graphql', partner: 'graphql', house: 'graphql', batch: true, euro: 'add' }, { app: 'rest', partner: 'rest', house: 'rest', euro: 'add' }, { app: 'grpc', partner: 'grpc', house: 'grpc', euro: 'add' }, { app: 'graphql', partner: 'rest', house: 'grpc', batch: false, euro: 'add' }, { app: 'graphql', partner: 'rest', house: 'grpc', batch: true, euro: 'replace' }, { app: 'fields', partner: 'rest', house: 'grpc', euro: 'add' }],
    questions: [
      { kind: 'choice', ask: 'A GraphQL query lists 30 orders, and for each order its reader and its courier. Lookups aren’t batched. How many database queries run?', options: [{ text: '3', why: 'That’s the number once lookups are batched: one for the orders, one for readers, one for couriers.' }, { text: '31', why: 'That covers the list and one lookup per order. Each order has two.' }, { text: '61', right: true, why: 'Yes. One for the list, 30 for readers and 30 for couriers.' }] },
      { kind: 'choice', ask: 'You look after the shared gRPC file. Field 7 was “weight in grams” and nobody uses it now. You need a new field, “height in millimetres”. What do you do?', options: [{ text: 'Rename field 7 to height', why: 'Only the number travels. Old code would read heights as weights, with no error.' }, { text: 'Mark 7 as reserved and give height a new number', right: true, why: 'Yes. Reserving it stops a colleague from using 7 again by mistake.' }, { text: 'Delete field 7 and renumber the rest', why: 'Then every field changes its meaning for old code.' }] },
      { kind: 'number', ask: 'A phone needs 3 trips of 150 ms, then receives 25,000 bytes at 250 bytes a millisecond. How long does it wait?', unit: 'ms', answer: 550, within: 1, right: 'Right. 450 ms of trips and 100 ms of bytes. On a phone, trips usually matter more.', wrong: 'Add the trips (3 × 150) to the time the bytes take (25,000 ÷ 250).' },
      { kind: 'choice', ask: 'A weather office offers one public page per town, updated hourly and read by thousands of unknown programs. Which style fits?', options: [{ text: 'REST', right: true, why: 'Yes. Each town has an address, any program can read it, and web caches answer most of the requests.' }, { text: 'GraphQL', why: 'Everyone wants the same small answer. You’d give up easy caching for choice nobody needs.' }, { text: 'gRPC', why: 'Unknown programs would need your schema and special tools before their first request.' }] },
    ],
    model: 'The app uses GraphQL. It draws a screen in one trip and its team can design new ones alone. Lookups are batched, and we limit how deep and how large a query may be.\n\nPartners use REST. They all want the same pages, so a web cache answers most of them, and anyone can try it with a browser.\n\nThe warehouse uses gRPC. Both ends are ours, the calls are constant, and the messages are a fraction of the size.\n\n**We add fields and never change their meaning.** The price is three styles to know and to look after, so all three are thin layers over the same book service.',
    checklist: ['Names the client before the style', 'Gives a number: trips, bytes or queries', 'Says how an old client survives a change', 'Admits what running more than one style costs'],
    compare: { head: ['Style', 'Good for', 'Watch out for'], rows: [['REST', 'Public APIs, anything worth caching', 'Too much in one answer, too little in the next'], ['GraphQL', 'Many screens with different needs', 'N+1 queries, costly queries, harder caching'], ['gRPC', 'Constant calls between your own services', 'Browsers need a helper; people can’t read it']] },
  },
}
export default lab
