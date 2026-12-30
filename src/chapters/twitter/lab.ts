import { clamp, num, poisson, run, sum, type History, type Lab, type Rnd } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// The evening peak. 20 million members, in four kinds of author. Followers and follows add up: a reader follows 40 friends,
// 2 of the 8,000 critics, 1 of the 100 publishers, and 45 in 100 readers follow the novelist.
// Copying: a worker writes 25,000 feed entries a second. Reading: 10 store machines answer 5,000 lookups a second each, about 6 ms
// apiece. One author’s posts sit on one machine. After the novelist posts, twice as many readers open their feed, fading over a minute.
// 60 in 100 members visited this month. A returning reader, or one who scrolls past the end of a feed, is served by asking every author.
// Bill per month: £150 a worker, £3 a GB of feed (20 bytes an entry, 3 copies), £100 for each extra copy of the big authors’ posts.
const KINDS = [{ fans: 40, posts: 300, each: 40 }, { fans: 5e3, posts: 5, each: 2 }, { fans: 2e5, posts: 0.1, each: 1 }, { fans: 9e6, posts: 0, each: 0.45 }]
const ALL = sum(KINDS.map(k => k.each)), WORKER = 25e3, POOL = 50e3, ONE = 5e3, LOOK = 6, GIVE = 3, MEMBERS = 20e6
type C = { limit: string; workers: number; first: boolean; copies: number; active: boolean; keep: number; reads: number }
interface S { q: [number, number][][]; lag: number; now: number; posted: number; by: number; reach: number; took: number; pool: number; hot: number; k: number; load: number; hotLoad: number; reads: number; fail: number; made: number; worst: number; slowest: number }
const pushed = (c: C, i: number) => KINDS[i].fans <= +c.limit
const some = (c: C) => (c.active ? 0.6 : 1)
const bill = (c: C) => c.workers * 150 + (c.copies - 1) * 100 + Math.round(+c.limit ? ((MEMBERS * some(c) * c.keep * 20 * 3) / 1e9) * 3 : 0)
const backlog = (s: S) => sum(s.q.flat().map(j => j[1]))
/** 99th percentile of the slowest of k lookups, in ms, when the store is this busy, plus the time spent queueing. */
const slowest = (k: number, load: number, queue: number) => (-LOOK / (1 - Math.min(load, 0.97))) * Math.log(1 - 0.99 ** (1 / Math.max(k, 0.01))) + queue * 1000
const p99 = (s: S) => Math.max(slowest(s.k, s.load, s.pool / POOL), s.hotLoad ? slowest(0.45, s.hotLoad, s.hot / ONE) : 0)

function step(s: S, c: C, rnd: Rnd, t: number) {
  s.now = t
  // Writing: each post becomes one entry in every follower's feed, unless its author is over the limit.
  KINDS.forEach((k, i) => { const n = k.posts && pushed(c, i) ? poisson(k.posts, rnd) * k.fans * some(c) : 0; if (n) { const q = s.q[i], l = q.at(-1); if (q.length > 250 && l) l[1] += n; else q.push([t, n]) } })
  let room = c.workers * WORKER
  s.made = 0; s.lag = 0
  while (room > 0) {
    let i = -1
    for (let k = 0; k < 4; k++) if (s.q[k].length && (i < 0 || (!c.first && s.q[k][0][0] < s.q[i][0][0]))) i = k
    if (i < 0) break
    const j = s.q[i][0], n = Math.min(room, j[1]); j[1] -= n; room -= n; s.made += n
    if (i === 0) s.lag = Math.max(s.lag, t - j[0])
    if (i === 3) { s.reach += n / some(c); if (s.took < 0 && s.reach > 8.99e6) s.took = t - s.posted }
    if (j[1] <= 0) s.q[i].shift()
  }
  if (s.q[0].length) s.lag = Math.max(s.lag, t - s.q[0][0][0])
  // Reading: one lookup for the reader's own feed, and one for each author they follow whose posts aren't copied.
  const crowd = s.posted < 0 ? 0 : Math.exp(-(t - s.posted) / 60)
  s.reads = poisson(c.reads * (1 + crowd), rnd)
  const pull = sum(KINDS.map((k, i) => (pushed(c, i) ? 0 : k.each))), own = +c.limit ? 1 : 0, miss = own ? Math.exp(-c.keep / 100) + (c.active ? 0.005 : 0) : 0
  s.k = own + pull
  const looks = s.reads * (s.k + miss * ALL), hot = pushed(c, 3) ? 0 : (looks - s.reads * 0.45) / 10 + (s.reads * 0.45) / c.copies
  s.load = looks / POOL; s.hotLoad = hot / ONE
  s.pool = Math.max(0, s.pool + looks - POOL); s.hot = Math.max(0, s.hot + hot - ONE)
  const over = Math.max(0, s.pool - GIVE * POOL) / looks, overHot = hot ? Math.max(0, s.hot - GIVE * ONE) / hot : 0
  s.pool = Math.min(s.pool, GIVE * POOL); s.hot = Math.min(s.hot, GIVE * ONE)
  s.fail = Math.round(s.reads * Math.min(1, over + 0.45 * overHot))
  s.worst = Math.max(s.worst, s.lag); s.slowest = Math.max(s.slowest, p99(s))
}

const span = (v: number) => (v >= 60 ? `${Math.floor(v / 60)} min ${Math.round(v % 60)} s` : `${Math.round(v)} s`)
const big = (v: number) => (v >= 1e6 ? num(v / 1e6, 1) + 'M' : v >= 1e4 ? num(v / 1e3) + 'K' : num(v))
function view(s: S, c: C): Scene {
  const wait = backlog(s), pull = !pushed(c, 3), late: Tone = s.lag > 30 ? 'bad' : s.lag > 5 ? 'warn' : 'ok', hotTone: Tone = s.hotLoad > 1 ? 'bad' : s.hotLoad > 0.8 ? 'warn' : 'info', poolTone: Tone = s.load > 1 ? 'bad' : s.load > 0.8 ? 'warn' : 'plain'
  const seen = s.posted < 0 ? 0 : pull ? 90 : Math.floor(s.reach / 1e5 + 1e-6)
  return {
    h: 500,
    nodes: [
      { id: 'a', kind: 'users', x: 70, y: 75, name: 'Authors', sub: '305 posts a second' }, { id: 'n', kind: 'user', x: 70, y: 235, name: 'The novelist', sub: '9M followers', act: 'post' },
      { id: 'q', kind: 'queue', x: 235, y: 75, name: 'Copies to make', sub: big(wait), stack: clamp(Math.ceil(wait / 4e5), 0, 5), tone: wait ? late : 'plain' }, { id: 'w', kind: 'server', x: 395, y: 75, name: `${c.workers} workers`, sub: `${big(s.made)} a second`, fill: s.made / (c.workers * WORKER) },
      { id: 'f', kind: 'cache', x: 560, y: 75, name: 'Ready-made feeds', sub: +c.limit ? `${num((MEMBERS * some(c) * c.keep * 60) / 1e9)} GB` : 'none', tone: +c.limit ? 'plain' : 'dim' },
      { id: 'h', kind: 'db', x: 290, y: 235, name: 'The novelist’s posts', sub: pull ? `${c.copies} ${c.copies > 1 ? 'copies' : 'copy'}` : 'asked for rarely', fill: pull ? clamp(s.hotLoad, 0, 1) : undefined, tone: pull ? hotTone : 'dim' },
      { id: 'p', kind: 'db', x: 470, y: 315, name: 'All posts', sub: `${Math.round(s.load * 100)}% busy`, fill: clamp(s.load, 0, 1), tone: poolTone },
      { id: 'r', kind: 'users', x: 650, y: 235, name: 'Readers', sub: `${num(s.reads)} feeds/s`, tone: s.fail ? 'bad' : 'plain' },
    ],
    links: [
      { from: 'a', to: 'q', flow: +c.limit ? 1.2 : 0 }, { from: 'q', to: 'w', flow: s.made ? 1.5 : 0 }, { from: 'w', to: 'f', flow: s.made ? 1.5 : 0 }, { from: 'f', to: 'r', flow: +c.limit ? 1.2 : 0 },
      pull ? { from: 'n', to: 'h', tone: 'info' } : { from: 'n', to: 'q', tone: s.q[3].length ? 'warn' : 'dim', flow: s.q[3].length ? 1 : 0 },
      ...(pull ? [{ from: 'h', to: 'r', flow: 1.5, tone: hotTone, label: `${big(s.reads * 0.45)}/s` }] : []), { from: 'p', to: 'r', flow: clamp(s.load * 2, 0.2, 3), tone: poolTone === 'plain' ? undefined : poolTone },
    ],
    grids: [{ id: 'g', x: 30, y: 395, cols: 30, size: 22, title: s.posted < 0 ? 'The novelist’s followers. Each square is 100,000 people.' : pull ? 'Who can see the novelist’s post. Each square is 100,000 people.' : `Copied to ${big(s.reach)} of the novelist’s 9M followers`, cells: Array.from({ length: 90 }, (_, i) => ({ tone: i < seen ? (pull ? 'info' : 'ok') : 'dim', solid: i < seen })) }],
    texts: [{ id: 'k', x: 30, y: 482, t: s.posted < 0 ? 'Click the novelist to post.' : pull ? 'Blue: nothing was copied. The post is fetched when a reader opens their feed.' : 'Green: the post is in their feed.' + (c.active ? ' Members who haven’t visited this month are looked up when they return.' : '') }],
  }
}
const base: C = { limit: '1e9', workers: 4, first: false, copies: 1, active: false, keep: 800, reads: 6000 }
const calm = (s: S) => p99(s) <= 200 && !s.fail
/** True 40 seconds after a post, if the condition held for all of them. */
const after = (h: History<S, C>, ok: (s: S, c: C) => boolean) => { const n = h.s.now - h.s.posted; return h.used('post') > 0 && n >= 40 && n <= 90 && h.held(n - 1, ok) }
const lab: Lab<S, C> = {
  dt: 1, ms: 130, cfg: base,
  controls: [
    { id: 'limit', label: 'Copy a post into every follower’s feed', kind: 'choice', options: [{ value: '1e9', label: 'Always' }, { value: '1e6', label: 'Up to 1 million followers' }, { value: '1e5', label: 'Up to 100,000 followers' }, { value: '1e3', label: 'Up to 1,000 followers' }, { value: '0', label: 'Never' }], note: 'Other posts are fetched when a reader opens their feed' },
    { id: 'workers', label: 'Copy workers', kind: 'number', min: 1, max: 20 },
    { id: 'first', label: 'Copy small authors’ posts first', kind: 'toggle' },
    { id: 'copies', label: 'Copies of big authors’ posts', kind: 'number', min: 1, max: 8, when: c => +c.limit < 9e6 },
    { id: 'active', label: 'Skip members away for a month', kind: 'toggle', note: '40 in 100 members' },
    { id: 'keep', label: 'Entries kept in each feed', kind: 'number', min: 100, max: 800, step: 100 },
    { id: 'reads', label: 'Feeds opened', kind: 'number', min: 1000, max: 10000, step: 500, unit: '/s' },
  ],
  init: () => ({ q: [[], [], [], []], lag: 0, now: 0, posted: -1, by: 0, reach: 0, took: -1, pool: 0, hot: 0, k: 1, load: 0, hotLoad: 0, reads: 0, fail: 0, made: 0, worst: 0, slowest: 0 }),
  step, view,
  actions: [{ id: 'post', label: 'Let the novelist post', tone: 'bad', run: (s, c) => { s.posted = s.now; s.by = c.workers; s.reach = 0; s.took = pushed(c, 3) ? -1 : 0; s.q[3] = pushed(c, 3) ? [[s.now, KINDS[3].fans * some(c)]] : [] } }],
  say: (s, c) => s.fail ? `${num(s.fail)} feeds a second don’t load. ${s.hotLoad > 1 ? 'One machine holds the novelist’s posts, and everybody wants them.' : 'Too many lookups for the store.'}` : s.lag > 5 ? `A friend’s post now takes ${span(s.lag)} to arrive. It’s queued behind the novelist’s nine million copies.` : s.q[3].length ? `The novelist’s post is still being copied. ${big(9e6 * some(c) - s.reach * some(c))} feeds to go.` : p99(s) > 200 ? 'Feeds load, but slowly.' : +c.limit ? 'Posts are copied into feeds as they’re written, so opening a feed is quick.' : 'Nothing is copied. Every feed is put together when it’s opened.',
  readouts: (s, c) => [{ name: 'A friend’s post arrives in', value: span(Math.max(s.lag, 1)), tone: s.lag > 5 ? 'bad' : 'plain' }, { name: 'Slowest 1 in 100 feeds', value: `${num(p99(s))} ms`, tone: p99(s) > 200 ? 'bad' : 'plain' }, { name: 'Feeds that fail', value: `${num(s.fail)}/s`, tone: s.fail ? 'bad' : 'plain' }, { name: 'Lookups for each feed', value: num(s.k, 1) }, { name: 'Bill', value: `£${num(bill(c))} a month` }],
  charts: [
    { title: 'Copies still to make', unit: 'M', floor: 1, series: [{ name: 'Copies', get: s => +(backlog(s) / 1e6).toFixed(2) }] },
    { title: 'Slowest 1 in 100 feeds', unit: 'ms', floor: 300, limit: { value: 200, label: 'target' }, series: [{ name: 'Time', get: s => Math.round(p99(s)) }] },
  ],
  missions: {
    explore: {
      title: 'Stop building every feed from scratch', say: 'Opening a feed means asking for the latest posts of about 43 authors. At 6,000 feeds a second the store can’t keep up. **Copy posts into feeds as they’re written** instead, and watch where the work goes.',
      setup: { cfg: { limit: '0' }, script: [['wait', 6]] },
      tasks: [{ text: 'Start copying posts into feeds', done: h => +h.c.limit > 0 }, { text: 'Load 99 in 100 feeds within 200 ms, for 15 seconds', done: h => h.held(15, (s, c) => +c.limit > 0 && calm(s)) }, { text: 'See the workers make 60,000 copies in a second', done: h => h.ever(s => s.made >= 6e4) }],
      hints: ['The first setting decides whose posts are copied.', 'Choose Always, then press play and give the store a few seconds to clear its queue.', 'A publisher posts every ten seconds or so, and each post is 200,000 copies.'],
      learned: 'Work moved from reading to writing. 305 posts a second become over 50,000 copies, and in return each feed is a single lookup. This is **push**, or fan-out on write.',
      solve: [['set', { limit: '1e9' }], ['wait', 60]],
    },
    simulate: {
      title: 'Run a normal evening for less', say: 'No novelist tonight. The feeds are quick and cost **£3,780 a month**. Most of that is memory. Find out how little you need before readers notice.',
      setup: { cfg: { workers: 6 }, script: [['wait', 5]] },
      tasks: [{ text: 'Run 10 good seconds for under £2,000 a month', done: h => h.held(10, (s, c) => bill(c) < 2000 && calm(s) && s.lag <= 5) }, { text: 'Run 40 good seconds for under £1,000', done: h => h.held(40, (s, c) => bill(c) < 1000 && calm(s) && s.lag <= 5) }, { text: 'Save too much, and make feeds slow or friends’ posts late', done: h => h.ever((s, c) => bill(c) < 3780 && (p99(s) > 200 || s.lag > 5)) }],
      hints: ['Good means feeds under 200 ms and friends’ posts within 5 seconds.', 'Four in ten members haven’t visited for a month. Few readers scroll past 300 entries.', 'Skip the absent members, keep 200 or 300 entries and use 2 or 3 workers. Then try 100 entries.'],
      learned: 'Feeds are copies, so you can keep fewer and shorter ones and rebuild the rest from the posts. Go too short and the readers who scroll on send all that work back to the store.',
      solve: [['set', { active: true }], ['set', { keep: 300 }], ['set', { workers: 2 }], ['wait', 50], ['set', { keep: 100 }], ['wait', 15]],
    },
    break: {
      title: 'Let the novelist speak', say: 'She has nine million followers, and one post from her is **nine million copies**. Let her post, then watch how long a friend’s post takes to arrive. Then try the obvious fix: more workers.',
      setup: { script: [['wait', 8]] },
      tasks: [{ text: 'Let the novelist post', done: h => h.used('post') > 0 }, { text: 'Make a friend’s post take over a minute', done: h => h.ever(s => s.lag > 60) }, { text: 'Let her post with 8 workers or more, and still make friends wait 30 seconds', done: h => h.ever(s => s.by >= 8 && s.lag > 30 && s.now - s.posted > 20) }],
      hints: ['Use the button, or click the novelist.', 'Four workers make 100,000 copies a second. Do the sum for nine million.', 'Set 8 workers, wait for the queue to empty, then let her post again.'],
      learned: 'One popular author held up everyone else, because all copies share one queue. Twice the workers halves the wait, and they sit idle the rest of the day.',
      solve: [['do', 'post'], ['wait', 95], ['set', { workers: 8 }], ['wait', 45], ['do', 'post'], ['wait', 48]],
    },
    fix: {
      title: 'Mix push and pull', say: 'Friends’ posts must arrive within 5 seconds, **even when she posts**. Her own post should reach everybody within 30 seconds. Watch the store as well: work you don’t do when writing comes back when reading.',
      setup: { cfg: { workers: 6 }, script: [['wait', 5]] },
      tasks: [{ text: 'Let her post, with friends’ posts within 5 seconds for the next 40', done: h => after(h, s => s.lag <= 5) }, { text: 'Get her post to all nine million within 30 seconds', done: h => h.used('post') > 0 && h.s.took >= 0 && h.s.took <= 30 }, { text: 'Do both with every feed under 200 ms, for less than £2,500 a month', done: h => after(h, (s, c) => s.lag <= 5 && calm(s) && bill(c) < 2500 && s.took >= 0 && s.took <= 30) }],
      hints: ['Copying small posts first saves the friends. How long do her own followers wait then?', 'Don’t copy her posts at all. Set the limit to 1 million followers and let her post again.', 'Now one machine gets every request for her posts. Give it copies, and save on memory to pay for them.'],
      learned: 'Push for the many authors with few followers, **pull for the few with many**. The pulled posts are then the most wanted rows in the shop, so keep several copies of them.',
      solve: [['set', { first: true }], ['do', 'post'], ['wait', 45], ['set', { limit: '1e6' }], ['set', { copies: 4 }], ['set', { active: true }], ['set', { keep: 400 }], ['wait', 5], ['do', 'post'], ['wait', 45]],
    },
  },
  prove: {
    title: 'Design the book-club feed', say: 'The tests run an evening peak in which the novelist posts, then answers a fan 50 seconds later. The budget is **£2,000 a month**.',
    start: { workers: 6, reads: 6000 }, hints: ['Decide first who gets copied. Everything else follows from that.', 'Each step down in the limit saves copies and adds lookups to every feed.', 'If feeds are slow only after she posts, look at the machine with her posts. If they’re always slow, look at the entries kept.'],
    checks: c0 => {
      const c = { ...c0, reads: 6000 }, runs = [1, 2, 3].map(k => run(lab, c, 200, [[60, 'post'], [110, 'post']], k)), ends = runs.map(f => f.at(-1)!.s)
      const lag = Math.max(...ends.map(s => s.worst)), slow = Math.max(...ends.map(s => s.slowest)), fail = Math.max(...runs.map(f => sum(f.map(x => x.s.fail)))), took = Math.max(...runs.flatMap(f => [f[110].s.took < 0 ? 999 : f[110].s.took, f.at(-1)!.s.took < 0 ? 999 : f.at(-1)!.s.took])), cost = bill(c)
      return [
        { name: 'A friend’s post', pass: lag <= 5, got: `The slowest took ${span(Math.max(1, lag))}`, want: '5 seconds at most' },
        { name: 'The novelist’s post', pass: took <= 30, got: took > 900 ? 'It hadn’t reached everybody before her next one' : took ? `It reached everybody in ${span(took)}` : 'Every follower could see it at once', want: '30 seconds at most' },
        { name: 'Opening a feed', pass: slow <= 200, got: `The slowest 1 in 100 took ${num(slow)} ms`, want: '200 ms at most' },
        { name: 'Feeds that failed', pass: !fail, got: `${num(fail)} failed`, want: 'none' },
        { name: 'The bill', pass: cost <= 2000, got: `£${num(cost)} a month`, want: '£2,000 at most' },
      ]
    },
    answer: { limit: '1e6', workers: 3, copies: 4, active: true, keep: 400 },
    wrong: [{ workers: 3, first: true, active: true, keep: 400 }, { limit: '1e6', workers: 3, copies: 1, active: true, keep: 400 }, { limit: '1e3', workers: 3, copies: 8, active: true, keep: 300 }, { limit: '1e6', workers: 3, copies: 4, active: true, keep: 100 }, { limit: '1e6', workers: 6, copies: 8, active: false, keep: 800 }],
    questions: [
      { kind: 'number', ask: 'An author with 60,000 followers posts. Your workers have 300,000 copies a second to spare. How long until the last follower has it, in milliseconds?', unit: 'ms', answer: 200, within: 1, right: 'Right. 60,000 ÷ 300,000 is a fifth of a second. Copying is fine at this size.', wrong: 'Divide the followers by the copies a second, then turn seconds into milliseconds.' },
      { kind: 'choice', ask: 'A company chat has 300 staff, and everybody follows everybody. Which feed would you build first?', options: [{ text: 'A mix, with a limit at 100 followers', why: 'Two paths to build and test, for a load that one database wouldn’t notice.' }, { text: 'Pull: ask the posts table when someone opens the feed', right: true, why: 'Yes. One indexed query over a small table is quick, and there’s nothing to keep in step.' }, { text: 'Push, with a queue and workers', why: 'It works, but it’s a second store and a queue to look after for 300 people.' }] },
      { kind: 'choice', ask: 'You stop copying posts by authors with over a million followers. Feeds then get slow only in the minute after one of them posts. What’s the likely cause?', options: [{ text: 'The copy workers have too much to do', why: 'They have less to do now. These posts skip them.' }, { text: 'Feeds are too short', why: 'That would slow down some readers all day long.' }, { text: 'One machine holds that author’s posts, and every reader asks it at once', right: true, why: 'Yes. It’s a hot key. Several copies, or a small cache on each feed server, spread it out.' }] },
      { kind: 'choice', ask: 'A reader deletes a post. It has been copied into 40 feeds. What’s the simplest correct design?', options: [{ text: 'Feeds hold only the post’s ID, and a missing post is left out when the feed is shown', right: true, why: 'Yes. The post lives in one place, so deleting or editing it happens once.' }, { text: 'Search all 40 feeds and remove the text', why: 'It works for 40. For nine million it’s another flood of writes, and some will fail.' }, { text: 'Wait for the entry to fall off the end', why: 'The reader asked for it to be gone, and a quiet feed can take weeks.' }] },
    ],
    model: 'Posts by authors with up to a million followers are **copied into feeds** as they’re written. For anyone larger, readers fetch the posts when they open their feed, and the two lists are merged by time.\n\nFeeds hold 400 post IDs, only for members seen in the last month. Three workers make the copies. The big authors’ posts have four copies, because everybody asks for the same ones.\n\n**What it costs:** two ways to do one thing, a slower first visit for members who come back after a month, and a limit somebody has to review as authors grow.',
    checklist: ['Says who is copied and who is fetched', 'Says why the limit is where it is', 'Says what happens in the minute after a big post', 'Names what is stored once, and what is only a copy'],
    compare: { head: ['Way', 'Good for', 'Watch out for'], rows: [['Push: copy when written', 'Many readers, small audiences', 'One big author floods the queue'], ['Pull: gather when opened', 'Few readers, or huge audiences', 'Slow feeds; many lookups each time'], ['Both, split by followers', 'A few giants among millions', 'Two paths; hot rows for the giants']] },
  },
}
export default lab
