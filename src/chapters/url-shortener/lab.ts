import { clamp, num, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// One second a tick, at the busiest hour. 100 clicks for every new link. An average second has a third of the traffic, so 40 new links/s, 1.26 billion a year.
// A row is 500 bytes. A shard holds 1 TB and reads 1,000 rows a second; a new link costs it as much as 2 reads. A read takes 6 ms, 1 in 10 takes 15 ms, plus the wait.
// A cache server holds 32 million links and answers 40,000 asks a second. What it can’t answer goes to the database. The cache is assumed warm.
// Popularity is Zipf-like: the link in place r gets 1/r of the clicks of the first. A viral link comes on top, and lives on one cache server and one shard.
// There are 24 redirect servers, 5,000 clicks a second each. They can keep the 1,000 most popular links themselves for some seconds.
// With a 301, browsers keep the answer, and 15 in 100 clicks are repeats that never reach us. A link two years old gets 0.6 of the clicks of one a year old, and so on, for ten years.
// Keys count as random. Keys are never used twice, even after a link is deleted. Prices are assumed: £60, £250 and £700 a month for a redirect server, a cache server and a shard with its copies.
const YEAR = 1.26e9, ROW = 500, TB = 1e12, SERVERS = 24, SRV = 5000, NODE = 40000, HELD = 32e6, SHARD = 1000, REPEAT = 0.15, PEAK = 90000, BADLINK = 200, LAST = 10
type C = { keys: string; len: number; code: string; local: number; cache: number; shards: number; expiry: number; rate: number }
interface Row { all: number; come: number; asks: number; reads: number; srv: number; node: number; hotShard: number; shard: number; right: number; wrong: number; gone: number; away: number; unseen: number; p99: number }
/** live: links stored, by age in years. used: keys handed out, by length. lost: overwritten since the last skip. */
interface S { i: number; year: number; live: number[]; used: Record<string, number>; made: number; broken: number; lost: number; hot: number; post: number; qh: number; q: number; down: number; bad: number; leaks: number; row: Row; log: { key: string; what: string }[] }

const ABC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const b62 = (n: number) => { let out = ''; for (n = Math.floor(n); n > 0; n = Math.floor(n / 62)) out = ABC[n % 62] + out; return out || '0' }
const H = (r: number) => (r < 1 ? 0 : Math.log(r) + 0.5772) // 1 + 1/2 + … + 1/r
const len = (s: S, c: C) => (c.keys === 'counter' ? b62(s.made).length : c.len), space = (s: S, c: C) => 62 ** len(s, c)
const used = (s: S, c: C) => (c.keys === 'counter' ? s.made : s.used[len(s, c)] ?? 0), fill = (s: S, c: C) => clamp(used(s, c) / space(s, c), 0, 1)
const rows = (s: S) => sum(s.live), disk = (s: S) => (rows(s) * ROW) / TB
/** How often a made-up key is somebody’s link. Whoever has one key of a counter knows its neighbours. */
const guess = (s: S, c: C) => (c.keys === 'counter' ? rows(s) / s.made : fill(s, c) * (rows(s) / s.made))
const bill = (c: C) => SERVERS * 60 + c.cache * 250 + c.shards * 700

function make(s: S, c: C, n: number) { // hand out n keys and store the links
  const L = len(s, c), K = space(s, c), was = used(s, c)
  if (c.keys === 'check' || c.keys === 'pool') n = Math.min(n, K - was)
  const now = c.keys === 'hash' ? K - (K - was) * Math.exp(-n / K) : was + n // hashes that land on a taken key replace that link
  const hit = Math.max(0, n - (now - was)); s.used[L] = now; s.live[0] += n - hit; s.made += n; s.broken += hit; s.lost += hit
}
/** Another year needs room on the disks, and for keys that must be unique, unused keys. */
const room = (s: S, c: C) => { const keep = sum(s.live.slice(0, c.expiry - 1)); return s.year < LAST && ((keep + YEAR) * ROW) / TB <= c.shards && (c.keys === 'hash' || c.keys === 'counter' || used(s, c) + YEAR <= space(s, c) * 0.95) }
function skip(s: S, c: C) { s.lost = 0; for (let k = 0; k < 3 && room(s, c); k++) { s.live = [0, ...s.live].slice(0, c.expiry); make(s, c, YEAR); s.year++ } }

function step(s: S, c: C, rnd: () => number) {
  s.i++; s.live = s.live.slice(0, c.expiry)
  if (s.post >= 0) { s.post++; s.hot = s.post < 28 ? Math.min(PEAK, 2000 * 1.24 ** s.post) : s.hot * 0.93; if (s.hot < 500) { s.hot = 0; s.post = -1 } }
  const base = poisson(c.rate, rnd), fresh = c.code === '301' ? 1 - REPEAT : 1, all = base + s.hot, come = all * fresh, fit = Math.min(1, (SERVERS * SRV) / come)
  // Clicks for links that were deleted, or whose key now leads to somebody else’s book.
  const age = Array.from({ length: Math.min(s.year, LAST) }, (_, a) => 0.6 ** a), gone = sum(age.slice(s.live.length)) / sum(age), wrong = (1 - gone) * (s.broken / s.made)
  // A copy in a redirect server helps for links that this server is asked for again within c.local seconds.
  const HN = H(rows(s)), norm = base * fresh * fit, kept = H(Math.min(1000, ((norm / SERVERS) * c.local) / HN)) / HN, asks = norm * (1 - kept)
  const viral = c.local ? Math.min(s.hot * fresh * fit, SERVERS / c.local) : s.hot * fresh * fit
  const hit = c.cache ? clamp((Math.min(1, H(c.cache * HELD) / HN) - kept) / (1 - kept), 0, 1) : 0, n = c.cache, up = s.down ? n - 1 : n
  const each = n ? asks / n : 0, node = up ? each + viral : 0, over = Math.max(0, node - NODE)
  const spillHot = up ? (over * viral) / Math.max(1, node) : viral, spill = up ? over - spillHot : 0, lostNode = asks - each * up
  const cached = Math.max(0, each * up - spill) * hit, tries = c.keys === 'check' ? 1 / Math.max(0.05, 1 - fill(s, c)) : 1, fresh100 = c.rate / 100
  const reads = lostNode + spill + Math.max(0, each * up - spill) * (1 - hit), per = (reads + 2 * fresh100 * tries) / c.shards, hotPer = per + spillHot
  const serve = (q: number, load: number) => { const have = q + load, left = Math.max(0, have - SHARD); return { q: Math.min(SHARD, left), away: Math.max(0, left - SHARD) } } // a click waits a second at most
  const a = serve(s.qh, hotPer), b = serve(s.q, per); s.qh = a.q; s.q = b.q
  const wait = (load: number, q: number) => (q ? q : clamp(load / (SHARD - load), 0, 1000)), away = Math.min(come, a.away + b.away * (c.shards - 1) + come * (1 - fit))
  const lat: [number, number][] = [[1, norm - asks + (s.hot * fresh * fit - viral)], [2, cached + viral - spillHot]]
  for (const [d, p] of [[6, 0.9], [15, 0.1]]) lat.push([1 + d + wait(hotPer, s.qh), p * Math.max(0, reads / c.shards + spillHot - a.away)], [1 + d + wait(per, s.q), p * Math.max(0, (reads / c.shards - b.away) * (c.shards - 1))])
  lat.push([1000, away]); lat.sort((x, y) => x[0] - y[0])
  let acc = 0, p99 = 0; const total = sum(lat.map(x => x[1])); for (const [v, k] of lat) if ((acc += k) >= total * 0.99) { p99 = v; break }
  const ok = (come - away) / all, rest = all ? 1 - (c.code === '301' ? REPEAT : 0) - ok : 0
  s.row = { all, come, asks: asks + viral, reads: reads + spillHot, srv: come / (SERVERS * SRV), node: node / NODE, hotShard: hotPer / SHARD, shard: per / SHARD, right: (ok + 1 - fresh) * (1 - gone - wrong), wrong: (ok + 1 - fresh) * wrong, gone: (ok + 1 - fresh) * gone, away: rest, unseen: 1 - fresh, p99 }
  if (s.down) s.down--
  if (s.bad >= 0) { s.bad++; s.leaks += BADLINK * ((c.local ? fresh * clamp(1 - (s.bad - 0.5) / c.local, 0, 1) : 0) + (1 - fresh)) }
  if (disk(s) <= c.shards && (c.keys === 'hash' || c.keys === 'counter' || fill(s, c) < 0.999)) {
    if (s.i % 3 === 1) { const taken = rnd() < fill(s, c), key = c.keys === 'counter' ? b62(s.made) : Array.from({ length: c.len }, () => ABC[Math.floor(rnd() * 62)]).join(''); s.log = [{ key, what: c.keys === 'counter' ? 'next number' : !taken || c.keys === 'pool' ? 'new' : c.keys === 'hash' ? 'replaced another link' : 'was taken, hashed again' }, ...s.log].slice(0, 4) }
    make(s, c, fresh100)
  }
}

const big = (n: number) => (n >= 1e9 ? `${num(n / 1e9, 1)} billion` : n >= 1e6 ? `${num(n / 1e6, n < 1e7 ? 1 : 0)} million` : num(n)), pc = (v: number) => `${num(v * 100, v > 0 && v < 0.01 ? 1 : 0)}%`
const heat = (v: number): Tone => (v > 1 ? 'bad' : v > 0.85 ? 'warn' : 'info')
const odds = (g: number) => (g >= 0.1 ? `${num(g * 10)} in 10` : g >= 0.01 ? `${num(g * 100)} in 100` : g > 1e-4 ? `${num(g * 10000)} in 10,000` : 'almost none')
function view(s: S, c: C): Scene {
  const r = s.row, f = fill(s, c), d = disk(s) / c.shards, L = len(s, c), cells = Math.floor(f * 100)
  return {
    h: 500,
    nodes: [
      { id: 'u', kind: 'users', x: 65, y: 60, name: 'Readers' }, { id: 'r', kind: 'server', x: 255, y: 60, name: 'Redirect servers', sub: `${SERVERS}, ${c.local ? `keep links ${c.local} s` : 'keep nothing'}`, tone: r.srv > 1 ? 'bad' : 'plain' },
      { id: 'c', kind: 'cache', x: 455, y: 60, name: 'Cache', sub: c.cache ? `${c.cache} server${c.cache > 1 ? 's' : ''}${s.down ? ', 1 down' : ''}` : 'none', off: !c.cache || (c.cache === 1 && s.down > 0), tone: s.down ? 'warn' : r.node > 1 ? 'bad' : 'plain' },
      { id: 'd', kind: 'db', x: 650, y: 60, name: 'Database', sub: `${c.shards} shards`, tone: Math.max(r.hotShard, d) > 1 ? 'bad' : 'plain' },
    ],
    links: [{ from: 'u', to: 'r', flow: clamp(r.come / 15000, 0.3, 3), label: `${num(r.come)}/s` }, { from: 'r', to: 'c', flow: clamp(r.asks / 15000, 0.1, 3), label: `${num(r.asks)}/s` }, { from: 'c', to: 'd', flow: clamp(r.reads / 4000, 0.1, 3), tone: r.hotShard > 1 ? 'bad' : undefined, label: `${num(r.reads)}/s` }],
    bars: [
      { id: 'load', x: 20, y: 165, w: 325, max: 1.25, limit: 1, title: 'How busy or full', items: ([['Redirect servers', r.srv], ['Busiest cache server', r.node], ['Busiest shard', r.hotShard], ['Other shards', r.shard], ['Disks', d]] as [string, number][]).map(([name, v]) => ({ name, v: Math.min(1.25, v), text: pc(v), tone: heat(v) })) },
      { id: 'out', x: 375, y: 165, w: 325, max: 1, title: 'What becomes of the clicks', items: ([['Right book', r.right, 'ok'], ['Wrong book', r.wrong, 'bad'], ['Link gone', r.gone, 'bad'], ['Turned away', r.away, 'bad'], ['Never seen by us', r.unseen, 'warn']] as [string, number, Tone][]).map(([name, v, tone]) => ({ name, v, text: pc(v), tone: v ? tone : 'dim' as Tone })) },
    ],
    tables: [{ id: 'log', x: 20, y: 345, w: 325, title: 'Some of the new links', cols: ['Key', 'Result'], rows: s.log.map(l => [l.key, l.what]), marks: Object.fromEntries(s.log.flatMap((l, i) => (/another|taken/.test(l.what) ? [[String(i), (l.what.startsWith('was') ? 'warn' : 'bad') as Tone]] : []))) }],
    grids: [{ id: 'keys', x: 375, y: 345, cols: 25, size: 13, title: `Keys of ${L} characters: ${f > 0 && f < 0.001 ? 'under 0.1%' : num(f * 100, f < 0.1 ? 1 : 0) + '%'} are taken`, cells: Array.from({ length: 100 }, (_, i) => ({ tone: i < cells || (i === 0 && f > 0) ? (c.keys === 'hash' ? 'warn' : 'info') : 'plain', solid: i < cells })) }],
    texts: [
      { id: 'g', x: 375, y: 418, t: `Guessed keys that open somebody’s link: ${odds(guess(s, c))}`, tone: guess(s, c) > 0.01 ? 'bad' : 'plain' },
      { id: 'b', x: 375, y: 438, t: s.broken >= 1 ? `Links overwritten so far: ${big(s.broken)}` : 'No link was ever overwritten', tone: s.broken >= 1 ? 'bad' : 'plain' },
      { id: 't', x: 375, y: 458, t: s.bad < 0 ? 'No link has been taken down yet' : `Taken down ${s.bad} s ago, ${num(s.leaks)} readers sent there since`, tone: s.leaks > 1000 ? 'bad' : s.bad < 0 ? 'dim' : 'plain' },
    ],
  }
}
const base: C = { keys: 'hash', len: 6, code: '301', local: 0, cache: 2, shards: 7, expiry: 10, rate: 12000 }
const lab: Lab<S, C> = {
  dt: 1, ms: 170, cfg: base,
  controls: [
    { id: 'keys', label: 'Make a key by', kind: 'choice', options: [{ value: 'hash', label: 'Hashing the address and cutting it short' }, { value: 'check', label: 'The same, and again if it’s taken' }, { value: 'counter', label: 'Counting up' }, { value: 'pool', label: 'Taking an unused one from a key service' }] },
    { id: 'len', label: 'Length of a key', kind: 'number', min: 5, max: 8, unit: 'characters', when: c => c.keys !== 'counter' },
    { id: 'code', label: 'Answer with', kind: 'choice', options: [{ value: '301', label: '301, moved for good' }, { value: '302', label: '302, over there for now' }] },
    { id: 'local', label: 'Redirect servers keep popular links for', kind: 'number', min: 0, max: 30, unit: 's' },
    { id: 'cache', label: 'Cache servers', kind: 'number', min: 0, max: 8, note: '£250 a month each' },
    { id: 'shards', label: 'Database shards', kind: 'number', min: 1, max: 14, note: '£700 a month each, 1 TB, with copies' },
    { id: 'expiry', label: 'Delete a link after', kind: 'number', min: 1, max: 10, unit: 'years' },
  ],
  init: c => { const s: S = { i: 0, year: 1, live: [0], used: {}, made: 0, broken: 0, lost: 0, hot: 0, post: -1, qh: 0, q: 0, down: 0, bad: -1, leaks: 0, log: [], row: { all: 0, come: 0, asks: 0, reads: 0, srv: 0, node: 0, hotShard: 0, shard: 0, right: 0, wrong: 0, gone: 0, away: 0, unseen: 0, p99: 0 } }; make(s, c, YEAR); return s },
  step, view,
  actions: [
    { id: 'year', label: 'Skip ahead three years', when: room, run: skip },
    { id: 'viral', label: 'Post a viral link', tone: 'bad', when: s => s.post < 0, run: s => { s.post = 0; s.hot = 2000 } },
    { id: 'bad', label: 'Take a bad link down', run: s => { s.bad = 0; s.leaks = 0 } },
    { id: 'crash', label: 'Crash a cache server', tone: 'bad', when: (s, c) => !s.down && c.cache > 0, run: s => { s.down = 30 } },
  ],
  say: (s, c) => {
    const r = s.row
    if (r.srv > 1) return 'More clicks arrive than the redirect servers can answer.'
    if (r.hotShard > 1 && s.post >= 0) return `The viral link lives on one cache server, and that server is full. The rest falls on one shard, so links that share it fail too.`
    if (r.away > 0.01) return `The shards are asked for more than they can read, and ${num(r.away * 100)} clicks in 100 are turned away.`
    if (s.bad >= 0 && s.bad < 90 && s.leaks > 0) return c.code === '301' ? 'The bad link is gone, but browsers that have seen the 301 go there without asking us.' : s.bad <= c.local ? 'Some redirect servers still hold a copy of the bad link.' : 'Every copy of the bad link has run out.'
    if (s.down) return 'A cache server is down. Its share of the clicks goes to the database until it’s replaced.'
    if (r.gone > 0.005) return `${num(r.gone * 100)} clicks in 100 come from old bookmarks whose links were deleted.`
    if (s.year < LAST && !room(s, c)) return c.keys !== 'hash' && c.keys !== 'counter' && used(s, c) + YEAR > space(s, c) * 0.95 ? `Keys of ${c.len} characters run out within a year. Make them longer to go on.` : 'The disks can’t hold another year of links. Add a shard before you skip ahead.'
    if (s.post >= 0) return `${num(s.hot)} clicks a second are for one link, and every part keeps up.`
    if (c.keys === 'hash' && s.broken >= 1) return `Now and then two addresses get the same key. ${big(s.broken)} old links have been overwritten.`
    return `Year ${s.year}: ${big(rows(s))} links, and each redirect takes a few thousandths of a second.`
  },
  readouts: (s, c) => [{ name: 'Year', value: String(s.year) }, { name: 'Slowest 1 in 100', value: s.row.p99 >= 1000 ? 'no answer' : `${num(s.row.p99)} ms`, tone: s.row.p99 > 30 ? 'bad' : 'ok' }, { name: 'Clicks for the viral link', value: `${num(s.hot)}/s` }, { name: 'Overwritten since the last skip', value: big(s.lost), tone: s.lost >= 1 ? 'bad' : 'ok' }, { name: 'Monthly bill', value: `£${num(bill(c))}` }],
  charts: [
    { title: 'Clicks and answers', unit: '/s', floor: 15000, series: [{ name: 'Clicks', get: s => Math.round(s.row.all) }, { name: 'Sent to the right book', get: s => Math.round(s.row.all * s.row.right) }] },
    { title: 'Slowest 1 in 100', unit: 'ms', floor: 40, limit: { value: 30, label: 'target 30 ms' }, series: [{ name: 'Slowest 1%', get: s => Math.min(120, s.row.p99) }] },
  ],
  missions: {
    explore: {
      title: 'Follow a click through the shop', say: 'A quiet evening, **1,500 clicks a second**. Every click goes to a redirect server, which looks the key up and sends the reader on. There’s no cache yet, and the answer is a 301. Change both and see what it does to the numbers on the way.',
      setup: { cfg: { rate: 1500, cache: 0, shards: 3 }, script: [['wait', 3]] },
      tasks: [{ text: 'Have the database asked for less than a quarter of the clicks', done: h => h.s.i > 3 && h.s.row.reads < h.s.row.come / 4 }, { text: 'Take a bad link down, and see 300 more readers sent there', done: h => h.used('bad') > 0 && h.s.leaks > 300 }, { text: 'See every click, and take down a link with nobody sent there 10 seconds later', done: h => h.used('bad') > 0 && h.c.code === '302' && h.s.row.unseen === 0 && h.s.bad >= 10 && h.s.leaks < 1 }],
      hints: ['One cache server is enough to see the difference.', 'With a 301 the browser keeps the answer. Take the bad link down and wait about 10 seconds.', 'Choose 302 and press Take a bad link down again. If readers still get through, the redirect servers are keeping copies.'],
      learned: 'A few links get most of the clicks, so a small cache does most of the work. A **301** saves you some clicks. It also means you never count them, and can’t call them back.',
      solve: [['wait', 6], ['set', { cache: 1 }], ['wait', 8], ['do', 'bad'], ['wait', 14], ['set', { code: '302' }], ['wait', 4], ['do', 'bad'], ['wait', 14]],
    },
    simulate: {
      title: 'Ten years for the least money', say: 'December: **12,000 clicks and 120 new links a second**, a hundred to one. Three shards and no cache can’t cope. Answer 99 clicks in 100 within **30 ms**, then keep every link for ten years.',
      setup: { cfg: { cache: 0, shards: 3, code: '302', keys: 'pool', len: 7 }, script: [['wait', 6]] },
      tasks: [{ text: 'Answer 99 in 100 within 30 ms for 5 seconds', done: h => h.held(5, s => s.row.p99 > 0 && s.row.p99 <= 30) }, { text: 'Reach year 10 with every link stored, still within 30 ms', done: h => h.s.year === LAST && h.s.live.length === LAST && h.held(5, s => s.row.p99 <= 30) }, { text: 'Do that for £6,700 a month or less', done: h => h.s.year === LAST && h.s.live.length === LAST && bill(h.c) <= 6700 && h.held(5, (s, c) => bill(c) <= 6700 && s.row.p99 <= 30) }],
      hints: ['You can buy reads from shards or from a cache. Compare their prices.', 'A year of links is 1.26 billion rows of 500 bytes. What’s that in terabytes, and in ten years?', 'Seven shards hold ten years. One cache server is all the reads need.'],
      learned: 'The first cache server spares the shards most of their reads, and the eighth hardly shows. After ten years it’s the disks that decide how many shards you need.',
      solve: [['wait', 5], ['set', { shards: 7 }], ['wait', 6], ['set', { cache: 1 }], ['wait', 10], ['do', 'year'], ['wait', 5], ['do', 'year'], ['wait', 5], ['do', 'year'], ['wait', 12]],
    },
    break: {
      title: 'Lose bookmarks in two ways', say: 'Keys are the first **6 characters of a hash**. There are 57 billion of them, which sounds like plenty. And tonight an author with millions of followers will post one of our links.',
      setup: { cfg: { cache: 2, code: '302' }, script: [['wait', 4]] },
      tasks: [{ text: 'Have over 200 million links overwritten', done: h => h.s.broken > 2e8 }, { text: 'Turn away a quarter of all clicks because of one link', done: h => h.s.hot > 0 && h.s.row.away > 0.25 }, { text: 'Run 6 cache servers or more, and still turn a quarter away', done: h => h.c.cache >= 6 && !h.s.down && h.s.hot > 0 && h.s.row.away > 0.25 }],
      hints: ['Let some years pass and watch the taken keys.', 'Post a viral link and wait about 15 seconds for it to grow.', 'While it’s at its peak, raise Cache servers to 6. If it has faded, post another.'],
      learned: 'Two addresses with the same short hash share a key, and the newer one wins. And a cache is split by key, so one very popular link always lands on **one** server, however many you own.',
      solve: [['do', 'year'], ['wait', 8], ['do', 'viral'], ['wait', 24], ['set', { cache: 8 }], ['wait', 10]],
    },
    fix: {
      title: 'Keep every promise on the bookmark', say: 'Theo’s first idea is a longer hash: 7 characters give 62 times as many keys. **Try that, and skip ahead.** Then deal with the viral link in a way that still lets you take a bad link down quickly.',
      setup: { cfg: { cache: 3, code: '302' }, script: [['wait', 4]] },
      tasks: [{ text: 'With 7 characters or more, see three years of hashing overwrite 100,000 links', done: h => h.c.keys === 'hash' && h.c.len >= 7 && h.used('year') > 0 && h.s.lost > 1e5 }, { text: 'Skip ahead with none overwritten, 7 characters at most, and under 1 guess in 100 finding a link', done: h => h.used('year') > 0 && h.s.year > 1 && h.s.lost < 1 && len(h.s, h.c) <= 7 && guess(h.s, h.c) < 0.01 && h.c.keys !== 'hash' }, { text: 'At a viral peak, send 99 clicks in 100 on for 10 seconds', done: h => h.held(10, s => s.hot > 80000 && s.row.away < 0.01) }, { text: 'With those settings, take a bad link down and send under 1,000 readers there', done: h => h.c.local > 0 && h.s.bad > h.c.local && h.s.leaks < 1000 && h.c.code === '302' }],
      hints: ['A hash can always land on a taken key. What would make sure it hasn’t?', 'Counting up never collides, but anyone can guess the next key. A key service hands out unused random ones.', 'Let the redirect servers keep popular links for about 5 seconds. A long time means a removed link lives on.'],
      learned: 'Longer keys make collisions rarer, and only a check makes them impossible. For a viral link, put a copy in **every** redirect server. The seconds you keep it are the seconds you can’t take it back.',
      solve: [['set', { len: 7 }], ['do', 'year'], ['wait', 6], ['set', { keys: 'pool' }], ['do', 'year'], ['wait', 6], ['set', { local: 5 }], ['do', 'viral'], ['wait', 32], ['do', 'bad'], ['wait', 14]],
    },
  },
  prove: {
    title: 'Sign off inkw.ll', say: 'The printer has room for **7 characters** after the slash. The tests let ten years pass, crash a cache server on a December Saturday, post a viral link, and take a bad one down. The budget is **£7,200 a month**.',
    hints: ['Start with the promise: ten years, no key used twice. Which ways of making a key can keep it?', 'Seven shards for ten years of links leaves about £860 a month for the cache.', 'A viral link and a quick takedown pull in opposite directions. A few seconds is enough for the first.'],
    checks: c0 => {
      const c = { ...c0, rate: 12000 }, runs = [1, 2, 3].map(k => run(lab, c, 100, [[0, 'year'], [1, 'year'], [2, 'year'], [10, 'crash'], [50, 'viral'], [70, 'bad']], k).map(f => f.s))
      const most = (f: (s: S[]) => number) => Math.max(...runs.map(f)), end = runs[0].at(-1)!, g = guess(end, c), L = len(end, c)
      const gone = most(r => r.at(-1)!.row.gone), slow = most(r => Math.max(...r.slice(14, 50).map(s => s.row.p99))), away = most(r => Math.max(...r.slice(66, 80).map(s => s.row.away))), leaks = most(r => r.at(-1)!.leaks)
      return [
        { name: 'A bookmark after ten years', pass: end.year === LAST && end.broken < 1 && gone === 0, got: end.year < LAST ? `No room for new links in year ${end.year + 1}` : end.broken >= 1 ? `${big(end.broken)} links lead to somebody else’s book` : gone ? `${num(gone * 100)} clicks in 100 find a deleted link` : 'Every link works', want: 'every link works' },
        { name: 'The key', pass: L <= 7 && g <= 0.01, got: `${L} characters; guesses that find a link: ${odds(g)}`, want: '7 characters at most, 1 guess in 100 at most' },
        { name: 'A cache server crashes', pass: slow <= 30, got: slow >= 1000 ? 'Some clicks got no answer' : `99 in 100 within ${num(slow)} ms`, want: 'within 30 ms' },
        { name: 'A viral link', pass: away <= 0.01, got: `${num(away * 100, away < 0.1 ? 1 : 0)}% of clicks turned away at the peak`, want: '1% at most' },
        { name: 'A bad link', pass: leaks <= 1000, got: `${num(leaks)} readers sent there after the takedown`, want: '1,000 at most in 30 seconds' },
        { name: 'The bill', pass: bill(c) <= 7200, got: `£${num(bill(c))} a month`, want: '£7,200 at most' },
      ]
    },
    answer: { keys: 'pool', len: 7, code: '302', local: 5, cache: 3, shards: 7, expiry: 10 },
    wrong: [{ len: 7, code: '302', local: 5 }, { keys: 'counter', code: '302', local: 5 }, { keys: 'pool', len: 7, code: '302', cache: 3 }, { keys: 'pool', len: 7, local: 5 }, { keys: 'pool', len: 7, code: '302', local: 5, shards: 4, expiry: 5 }],
    questions: [
      { kind: 'number', ask: 'A service makes 50 new links a second, on average, and keeps each for 5 years. A row is 500 bytes. How much disk does one copy need? Take a year as 31.5 million seconds.', unit: 'TB', answer: 3.94, within: 0.25, right: 'Right. 50 × 31.5 million × 5 is about 7.9 billion rows, and 500 bytes each makes 3.9 TB.', wrong: 'Multiply links a second by seconds in 5 years to get the rows. Then multiply by 500 bytes, and divide by a million million.' },
      { kind: 'choice', ask: 'You print a code on a poster. In June it should lead to the summer list, in December to the gift list. How should the short link answer?', options: [{ text: 'With a 301, since the poster won’t change', why: 'The poster stays the same, but the place it leads to doesn’t. Browsers may keep a 301 and go on opening the summer list.' }, { text: 'With a 302, so that readers’ browsers ask each time', right: true, why: 'Yes. The target may change, so each click should come past you.' }, { text: 'Either; it only matters to search engines', why: 'It also decides whether you see repeat clicks, and whether you can change the target.' }] },
      { kind: 'choice', ask: 'A key service gives each server 1,000 unused keys at a time. A server crashes with 600 left. What should happen to those keys?', options: [{ text: 'Nothing. Throw them away', right: true, why: 'Yes. There are 3.5 trillion keys. Finding out which of the 600 were used costs more than they’re worth, and a mistake breaks a link.' }, { text: 'Hand them to the next server', why: 'If the crashed server had used some of them without telling you, two books now share a key.' }, { text: 'Stop making links until the server is back', why: 'Then one crash stops everybody, and there’s no shortage of keys.' }] },
      { kind: 'choice', ask: 'One link gets 90,000 clicks a second and its cache server can answer 40,000. Which change helps most?', options: [{ text: 'Twice as many cache servers', why: 'The link’s key still belongs to one of them. The others stay calm and that one stays full.' }, { text: 'Twice as many shards', why: 'The key belongs to one shard as well.' }, { text: 'A copy of the link in each redirect server for a few seconds', right: true, why: 'Yes. Then 24 servers ask once every few seconds, instead of 90,000 readers every second.' }] },
    ],
    model: 'Keys are 7 random characters, handed out by a key service that has made sure they’re unused. Nothing is ever given out twice, even after a link is deleted. A hash would be easier to run, but 7 characters of it still overwrite over 20 million links in ten years.\n\nWe answer with a 302, so we see each click and can change or remove a link. **That’s a promise to stay up**, because browsers won’t remember for us.\n\nSeven shards hold ten years of links. Three cache servers survive the loss of one. Redirect servers keep popular links for 5 seconds, which makes a viral link harmless. It also means a removed link lives up to 5 seconds longer.',
    checklist: ['Starts from numbers: clicks, links, bytes, years', 'Says how two links can never share a key', 'Gives a reason for 301 or 302', 'Says what happens to one very popular link', 'Names the price of each choice'],
    compare: { head: ['Way to make a key', 'Good for', 'Watch out for'], rows: [['Hash, cut short', 'No shared state; same address, same key', 'Overwrites links unless you check'], ['Hash, check, try again', 'The table’s unique index does the work', 'Extra tries as keys fill up'], ['Counter', 'Never collides; shortest keys', 'Anyone can walk through your links; one counter to keep alive'], ['Key service', 'Unique, and can’t be guessed', 'One more service; some keys are lost in crashes']] },
  },
}
export default lab
