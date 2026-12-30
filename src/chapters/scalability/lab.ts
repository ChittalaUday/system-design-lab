import { Run, clamp, num, poisson, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, SNode, Tone } from '../../scene/types.ts'

// Readers stay a minute and click every 4 s; a bigger crowd takes about 10 s to arrive. A third have a basket. A page costs one
// core 40 ms. Doubling a machine's cores doesn't double its work, because its threads share locks and memory:
// power = n / (1 + 0.02 (n − 1)), so 32 cores do the work of 20. A machine takes 20 s to start or change size, and forgets
// what was in its memory. A click that would wait over 5 s is given up, and the reader leaves. The basket store is a small
// database: 3,000 reads or writes a second, two for each click. It keeps a second copy, so it loses nothing.
// Prices: £5 a month per core, £90 for the store. Baskets are copied across when the shop starts using it.
const STAY = 60, EVERY = 4, WORK = 0.04, BOOT = 20, PATIENCE = 5, STORE = 3000, MAX = 8, BASKET = 1 / 3
type C = { readers: number; n: number; size: string; keep: string; route: string }
/** One server: readers whose basket is here, clicks waiting, seconds until ready (0 = working), cores, share of its power in use. */
interface M { live: number; queue: number; boot: number; cores: number; load: number }
interface H { clicks: number; gave: number; empty: number; wait: number; store: number; shut: boolean }
interface S { m: M[]; lobby: number; hist: H[]; event: string; since: number; lost: number; gave: number; empty: number }
const power = (n: number) => n / (1 + 0.02 * (n - 1)), cap = (n: number) => power(n) / WORK
const cost = (c: C) => c.n * +c.size * 5 + (c.keep === 'store' ? 90 : 0)
const avg = (s: S, k: 'clicks' | 'gave' | 'empty' | 'wait' | 'store') => (s.hist.length ? sum(s.hist.map(h => h[k])) / s.hist.length : 0)
const up = (s: S) => s.m.filter(m => !m.boot), hottest = (s: S) => Math.max(0, ...up(s).map(m => m.load)), inside = (s: S) => s.lobby + sum(s.m.map(m => m.live))
const shut = (s: S) => !up(s).length, calm = (s: S) => s.hist.length > 0 && !shut(s) && !avg(s, 'gave') && avg(s, 'wait') < 0.3
const begin = (s: S, event: string) => { s.event = event; s.since = 0; s.lost = 0; s.gave = 0; s.empty = 0 }
/** Its readers go elsewhere. Their baskets go with them only if they were never in this machine. */
function empty(s: S, m: M, c: C) { if (c.keep === 'memory') s.lost += Math.round(m.live * BASKET); s.lobby += m.live; m.live = 0; m.queue = 0; m.load = 0 }
function restart(s: S, m: M, c: C) { empty(s, m, c); m.boot = BOOT; m.cores = +c.size }

function step(s: S, c: C, rnd: () => number) {
  s.since++
  for (const m of s.m) if (m.boot) m.boot--
  while (s.m.length < c.n) s.m.push({ live: 0, queue: 0, boot: BOOT, cores: +c.size, load: 0 })
  if (s.m.length > c.n) { begin(s, 'shrink'); while (s.m.length > c.n) empty(s, s.m.pop()!, c) }
  // A new size is rolled out one machine at a time. With one machine, that closes the shop.
  const old = s.m.find(m => m.cores !== +c.size); if (old && !s.m.some(m => m.boot)) { begin(s, 'resize'); restart(s, old, c) }
  const on = up(s), k = on.length, here = inside(s)
  s.lobby += poisson(c.readers / STAY + Math.max(0, c.readers * 0.95 - here) / 10, rnd)
  for (const m of s.m) m.live -= Math.min(m.live, poisson(m.live / STAY, rnd))
  const h: H = { clicks: 0, gave: 0, empty: 0, wait: 0, store: 0, shut: !k }
  if (!k) { h.gave = Math.min(s.lobby, poisson(s.lobby / EVERY, rnd)); s.lobby -= h.gave } else {
    on.forEach((m, i) => { const n = Math.floor(s.lobby / (k - i)); m.live += n; s.lobby -= n })
    const all = sum(on.map(m => m.live)), asks = on.map(m => poisson((c.route === 'same' ? m.live : all / k) / EVERY, rnd)), full = STORE / 2 / Math.max(1, sum(on.map((m, i) => Math.min(cap(m.cores), m.queue + asks[i])))), slow = c.keep === 'store' ? Math.min(1, full) : 1
    let done = 0
    on.forEach((m, i) => {
      const can = cap(m.cores) * slow; m.load = (m.load + Math.min(1, (m.queue + asks[i]) / cap(m.cores))) / 2; m.queue += asks[i]
      const did = Math.min(m.queue, can); m.queue -= did; done += did
      const over = Math.max(0, Math.round(m.queue - can * PATIENCE)); m.queue -= over; h.gave += over; m.live -= Math.min(m.live, over)
      h.wait += (m.queue / can) * (asks[i] / Math.max(1, sum(asks))); h.clicks += asks[i]
    })
    // The basket is in one server's memory. Any other server shows an empty one.
    if (c.keep === 'memory' && c.route === 'spread') h.empty = Math.round(h.clicks * (1 - 1 / k) * BASKET)
    if (c.keep === 'store') h.store = (2 * done) / STORE
  }
  s.gave += h.gave; s.empty += h.empty; s.hist = [...s.hist.slice(-4), h]
}

function view(s: S, c: C): Scene {
  const X = (i: number) => 360 + (i - (s.m.length - 1) / 2) * 87, own = c.keep === 'memory', e = avg(s, 'empty'), st = avg(s, 'store'), g = avg(s, 'gave')
  const servers: SNode[] = s.m.map((m, i) => ({ id: 's' + i, kind: 'server', x: X(i), y: 215, name: `Server ${i + 1}`, sub: m.boot ? `back in ${m.boot} s` : own ? `${num(m.live * BASKET)} baskets` : `${Math.round(m.load * 100)}% busy`, fill: m.load, off: m.boot > 0, stack: Math.min(9, Math.ceil(m.queue / (cap(m.cores) / 2))), tone: m.load > 0.97 ? 'bad' : m.load > 0.85 ? 'warn' : 'plain', act: m.boot ? undefined : `crash:${i}` }))
  const alarm: { t: string; tone: Tone } = e ? { t: `${num(e)} empty baskets shown a second`, tone: 'bad' } : g >= 1 ? { t: `${num(g)} readers a second give up`, tone: 'bad' } : s.lost ? { t: `${num(s.lost)} baskets lost`, tone: 'bad' } : { t: 'Every reader finds their basket', tone: 'ok' }
  return {
    h: 520,
    nodes: [
      { id: 'u', kind: 'users', x: 90, y: 56, name: 'Readers', sub: num(inside(s)) }, { id: 'l', kind: 'lb', x: 360, y: 56, name: 'Load balancer', sub: c.route === 'same' ? 'same server each time' : 'any server', tone: shut(s) ? 'bad' : 'plain' }, ...servers,
      { id: 'd', kind: 'db', x: 360, y: 450, name: own ? 'No basket store' : 'Basket store', sub: own ? 'baskets are in the servers' : `${num(inside(s) * BASKET)} baskets, ${Math.round(st * 100)}% busy`, tone: own ? 'dim' : st > 0.95 ? 'bad' : 'info', fill: own ? undefined : clamp(st, 0, 1) },
    ],
    links: [{ from: 'u', to: 'l', flow: clamp(avg(s, 'clicks') / 300, 0.2, 3), label: `${num(avg(s, 'clicks'))} clicks/s` }, ...s.m.map((m, i) => ({ from: 'l', to: 's' + i, flow: m.boot ? 0 : clamp(m.load * 2, 0, 2), cut: m.boot > 0 })), ...(own ? [] : s.m.map((m, i) => ({ from: 's' + i, to: 'd', flow: m.boot ? 0 : clamp(m.load, 0, 1), dash: m.boot > 0 })))],
    texts: [{ id: 'a', x: 706, y: 50, t: alarm.t, tone: alarm.tone, size: 'md', align: 'end' }, { id: 'p', x: 706, y: 70, t: `${c.size} cores each, £${num(cost(c))} a month`, align: 'end' }, { id: 'h', x: 14, y: 500, t: 'Click a server to crash it.' }],
  }
}
const lab: Lab<S, C> = {
  dt: 1, ms: 130,
  cfg: { readers: 900, n: 1, size: '8', keep: 'memory', route: 'spread' },
  controls: [
    { id: 'readers', label: 'Readers in the shop', kind: 'number', min: 100, max: 8000, step: 100 },
    { id: 'n', label: 'Servers', kind: 'number', min: 1, max: MAX, note: 'A new one takes 20 seconds to start' },
    { id: 'size', label: 'Size of each server', kind: 'choice', options: ['2', '4', '8', '16', '32'].map(v => ({ value: v, label: `${v} cores, £${+v * 5}` })), note: 'Changing size means a restart, one server at a time' },
    { id: 'keep', label: 'Baskets are kept in', kind: 'choice', options: [{ value: 'memory', label: 'The server' }, { value: 'store', label: 'A store, £90' }] },
    { id: 'route', label: 'Send each reader to', kind: 'choice', options: [{ value: 'spread', label: 'Any server' }, { value: 'same', label: 'The same one' }] },
  ],
  init: c => ({ m: Array.from({ length: c.n }, () => ({ live: Math.round(c.readers / c.n), queue: 0, boot: 0, cores: +c.size, load: 0 })), lobby: 0, hist: [], event: '', since: 0, lost: 0, gave: 0, empty: 0 }),
  step, view,
  actions: [
    { id: 'crash', label: 'Crash the busiest server', tone: 'bad', when: s => up(s).length > 0, run: (s, c, _r, a) => { const m = a ? s.m[+a] : up(s).sort((x, y) => y.live - x.live)[0]; if (!m || m.boot) return; begin(s, 'crash'); restart(s, m, c) } },
  ],
  say: (s, c) => {
    if (shut(s)) return 'The only server is restarting, so the shop is closed. Anything in its memory is gone.'
    if (avg(s, 'store') > 0.97) return 'The basket store is full. More servers can’t help: they all wait for the same one.'
    if (avg(s, 'empty')) return `The basket is on one server and the next click lands on another. ${num(avg(s, 'empty'))} readers a second see it empty.`
    if (s.lost && s.since < 40) return `${s.event === 'resize' ? 'The machine restarted' : 'A server went'}, and ${num(s.lost)} baskets went with it.`
    const l = up(s).map(m => m.load), hot = Math.max(...l), cool = Math.min(...l)
    if (hot > 0.97 && cool < 0.7) return 'The old server is still full. New readers go to the new one, and the others stay where their basket is.'
    if (hot > 0.97) return avg(s, 'gave') >= 1 ? `The servers are full. ${num(avg(s, 'gave'))} readers a second give up.` : 'The servers are full, and clicks are starting to queue.'
    return `${num(avg(s, 'clicks'))} clicks a second on ${up(s).length * +c.size} cores. The busiest server is ${Math.round(hot * 100)}% busy.`
  },
  readouts: (s, c) => [
    { name: 'Busiest server', value: `${Math.round(hottest(s) * 100)}%`, tone: hottest(s) > 0.97 ? 'bad' : hottest(s) > 0.85 ? 'warn' : 'plain' }, { name: 'Wait for a page', value: `${num(WORK + avg(s, 'wait'), 2)} s`, tone: avg(s, 'wait') > 1 ? 'bad' : 'plain' }, { name: 'Readers giving up', value: `${num(avg(s, 'gave'))}/s`, tone: avg(s, 'gave') >= 1 ? 'bad' : 'plain' }, { name: 'Baskets lost', value: num(s.lost), tone: s.lost ? 'bad' : 'plain' }, { name: 'Cost', value: `£${num(cost(c))} a month` },
  ],
  charts: [
    { title: 'Busiest server', unit: '%', floor: 100, series: [{ name: 'Load', get: s => Math.round(hottest(s) * 100) }] },
    { title: 'Readers let down each second', floor: 20, series: [{ name: 'Gave up', get: s => Math.round(avg(s, 'gave')) }, { name: 'Saw an empty basket', get: s => Math.round(avg(s, 'empty')) }] },
  ],
  missions: {
    explore: {
      title: 'Grow one machine until it stops growing', say: 'Inkwell has one server with 4 cores and baskets in its memory. The easy answer to more readers is **a bigger machine**. Try that first, and watch what happens while it’s being swapped.',
      setup: { cfg: { readers: 300, size: '4' }, script: [['wait', 5]] },
      tasks: [{ text: 'Close the shop by changing the server’s size', done: h => h.used('size') > 0 && h.ever(s => s.event === 'resize' && shut(s)) }, { text: 'Serve 1,500 readers calmly from one server', done: h => h.held(10, (s, c) => c.n === 1 && inside(s) > 1350 && calm(s)) }, { text: 'Fill the biggest server there is', done: h => h.ever((s, c) => c.n === 1 && up(s).some(m => m.cores === 32 && m.load > 0.97)) }],
      hints: ['Change the size and press play. The swap takes 20 seconds.', '1,500 readers make 375 clicks a second. Look at how busy each size gets.', 'Set 32 cores, then raise the readers past 2,000.'],
      learned: 'Scaling **up** needs no change to the shop, so it’s a good first move. It ends: the machine closes to grow, 32 cores did the work of 20, and there’s no bigger one.',
      solve: [['set', { size: '32' }], ['wait', 18], ['set', { readers: 1500 }], ['wait', 60], ['set', { readers: 2600 }], ['wait', 50]],
    },
    simulate: {
      title: 'Find the right number of the right size', say: 'Baskets now live in a store, so servers can be added freely. **4,400 readers** are coming for the summer sale. Two big servers aren’t quite enough. Keep pages quick for **£420 a month**, store included.',
      setup: { cfg: { readers: 4400, n: 2, size: '32', keep: 'store' }, script: [['wait', 3]] },
      tasks: [{ text: 'See pages take over a second on the two big servers', done: h => h.ever((s, c) => c.n <= 2 && avg(s, 'wait') > 1) }, { text: 'Serve everyone within 0.3 seconds, for 10 seconds', done: h => h.held(10, s => calm(s) && inside(s) > 4000) }, { text: 'Do that for £420 a month or less', done: h => h.held(10, (s, c) => calm(s) && inside(s) > 4000 && cost(c) <= 420 && s.m.every(m => m.cores === +c.size)) }],
      hints: ['4,400 readers make 1,100 clicks a second, and a page takes one core 40 ms. That’s 44 cores’ worth of work.', 'A big machine wastes more of its cores. Compare 32 cores with four times 8.', 'Seven servers of 8 cores cost £280, plus £90 for the store.'],
      learned: 'Two machines of 32 cores cost £320 and fell behind. Seven of 8 cost £280 and kept up. Scaling **out** gets more work from each core, as long as the servers don’t need each other.',
      solve: [['wait', 22], ['set', { size: '8' }], ['set', { n: 7 }], ['wait', 110]],
    },
    break: {
      title: 'Empty the baskets by adding a server', say: 'One server is full, so Theo adds a second. It’s the obvious thing to do. **Do what he did**, and read the line under the picture.',
      setup: { cfg: { readers: 900, n: 1 }, script: [['wait', 8]] },
      tasks: [{ text: 'Show at least 25 empty baskets a second', done: h => h.ever(s => avg(s, 'empty') >= 25) }, { text: 'Stop that for 5 seconds with two or more servers, baskets still in the server', done: h => h.held(5, (s, c) => up(s).length > 1 && c.keep === 'memory' && !avg(s, 'empty')) }, { text: 'Lose 50 baskets at once anyway', done: h => h.ever((s, c) => c.keep === 'memory' && c.route === 'same' && s.lost >= 50) }],
      hints: ['Set two servers and wait for the new one to start.', 'If a reader always comes back to the same server, the basket is there.', 'Turn on The same one, then crash a server or take one away.'],
      learned: 'Sending readers back to “their” server, called **sticky sessions**, hides the problem. The new server takes only newcomers, so the old one stays hot. When a server goes, its baskets go too.',
      solve: [['set', { n: 2 }], ['wait', 30], ['set', { route: 'same' }], ['wait', 25], ['do', 'crash'], ['wait', 20]],
    },
    fix: {
      title: 'Make servers that nobody misses', say: 'Three servers, sticky sessions and 1,800 readers. Change the design so that a server can come or go at any moment. **No lost baskets, and nobody giving up.**',
      setup: { cfg: { readers: 1800, n: 3, route: 'same' }, script: [['wait', 8]] },
      tasks: [{ text: 'Crash a server and lose no baskets', done: h => h.used('crash') > 0 && h.ever(s => s.event === 'crash' && s.since >= 5 && !s.lost && !s.empty) }, { text: 'Crash a server and have nobody give up until it’s back', done: h => h.used('crash') > 0 && h.ever(s => s.event === 'crash' && s.since >= BOOT && !s.gave && !s.lost && !s.empty) }, { text: 'Take a server away and lose no baskets', done: h => h.ever(s => s.event === 'shrink' && s.since >= 5 && !s.lost && !s.empty) }],
      hints: ['A basket survives a server only if it was never in the server.', 'Three servers are 85% busy. What do two of them do with the same crowd?', 'Use the store, run four servers, crash one, wait 20 seconds, then go down to three.'],
      learned: 'When servers keep nothing of their own, any one can answer any click. Such servers are called **stateless**. Losing one is then a matter of capacity, so keep one more than you need.',
      solve: [['set', { keep: 'store' }], ['set', { route: 'spread' }], ['set', { n: 4 }], ['wait', 45], ['do', 'crash'], ['wait', 30], ['set', { n: 3 }], ['wait', 10]],
    },
  },
  prove: {
    title: 'Get ready for the summer sale', say: 'The sale brings **5,400 readers**. A server will crash in the middle of it. That night, two servers are switched off. Nobody may lose a basket. Budget: **£660 a month**.',
    start: { readers: 5400, n: 2, size: '32', keep: 'memory', route: 'same' }, hints: ['5,400 readers make 1,350 clicks a second. Work out what one server of each size can do.', 'Size it for the moment a server is missing.', 'Eight servers of 8 cores fall behind when one goes. The next size up needs six.'],
    checks: c0 => {
      const c = { ...c0, readers: 5400 }, runs = [1, 2, 3].map(k => { const r = new Run(lab, { cfg: c }, k); r.tick(40); const normal = r.now.s.gave, busy = hottest(r.now.s), blank = r.now.s.empty; const i = r.i; r.act('crash'); r.tick(BOOT + 10); const crash = r.now.s, slow = Math.max(...r.frames.slice(i).map(f => avg(f.s, 'wait'))); r.set({ n: Math.max(1, c.n - 2), readers: 1000 }); r.tick(20); return { normal, busy, blank, crash, slow, night: r.now.s } })
      const top = (f: (r: (typeof runs)[0]) => number) => Math.max(...runs.map(f)), normal = top(r => r.normal), slow = top(r => r.slow), gave = top(r => r.crash.gave), lost = top(r => r.crash.lost), night = top(r => (r.night.event === 'shrink' ? r.night.lost : 0)), blank = top(r => r.blank)
      return [
        { name: 'The sale', pass: !normal, got: normal ? `${num(normal)} readers gave up in 40 seconds` : `Nobody gave up. The busiest server was ${Math.round(top(r => r.busy) * 100)}% busy`, want: 'nobody gives up' },
        { name: 'Baskets while shopping', pass: !blank, got: blank ? `An empty basket was shown ${num(blank)} times` : 'Always there', want: 'always there' },
        { name: 'A server crashes: baskets', pass: !lost, got: lost ? `${num(lost)} baskets lost` : 'None lost', want: 'none lost' },
        { name: 'A server crashes: readers', pass: !gave && slow <= 1, got: gave ? `${num(gave)} gave up before it was back` : `Nobody gave up. Pages took ${num(slow + WORK, 2)} seconds at worst`, want: 'nobody gives up, and pages within a second' },
        { name: 'Two servers go at night', pass: !night && c.n > 2, got: c.n <= 2 ? 'Too few servers to switch two off' : night ? `${num(night)} baskets lost` : 'None lost', want: 'none lost' },
        { name: 'Budget', pass: cost(c) <= 660, got: `£${num(cost(c))} a month`, want: '£660 at most' },
      ]
    },
    answer: { n: 6, size: '16', keep: 'store', route: 'spread' }, wrong: [{ n: 6, size: '16', keep: 'memory', route: 'same' }, { n: 6, size: '16', keep: 'memory', route: 'spread' }, { n: 8, size: '8', keep: 'store', route: 'spread' }, { n: 4, size: '32', keep: 'store', route: 'spread' }],
    questions: [
      { kind: 'choice', ask: 'A server keeps uploaded pictures on its own disk while they’re being resized. You want to add servers. What do you do first?', options: [{ text: 'Send each reader to the same server', why: 'It works until that server goes, and then the pictures go too.' }, { text: 'Buy a bigger disk', why: 'The pictures would still be on one server that the others can’t see.' }, { text: 'Put the pictures somewhere every server can reach', right: true, why: 'Yes. Files on a server’s disk are state, like a basket in its memory.' }] },
      { kind: 'number', ask: 'Each server can take 300 requests a second. You expect 1,000 a second and want to survive losing one server. How many do you run?', unit: 'servers', answer: 5, within: 0, right: 'Right. Four are needed to carry 1,000, and one more so that four remain.', wrong: 'First find how many carry the load: 1,000 ÷ 300, rounded up. Then allow for one going missing.' },
      { kind: 'choice', ask: 'You go from 6 stateless servers to 12. Traffic served rises by a tenth. What’s the likely reason?', options: [{ text: 'The servers all wait for something they share, such as the database', right: true, why: 'Yes. Adding servers helps until a shared part is full. Then that part has to be scaled.' }, { text: 'The servers are too small', why: 'Then twelve would still do about twice the work of six.' }, { text: 'The load balancer needs sticky sessions', why: 'Stateless servers don’t care who comes. Stickiness would only make the load less even.' }] },
      { kind: 'choice', ask: 'A tool used by eight people in the office runs slowly at month end. It keeps everything in one process. What would you try first?', options: [{ text: 'Rewrite it to run on several servers', why: 'It could take weeks, for eight people and one slow day.' }, { text: 'Move it to a machine twice the size', right: true, why: 'Yes. It’s cheap, quick and needs no new code. The limit is far away, and a short restart at night bothers nobody.' }, { text: 'Add a second copy next to it', why: 'The copies would each have their own version of the data.' }] },
    ],
    model: 'The sale runs on six servers of 16 cores. Baskets live in the store, so any server can answer any click, and none of them is special.\n\nFive servers can carry 5,400 readers. The sixth is there so that one can crash. At night we switch some off.\n\n**What it costs:** £570 a month, and every click now depends on the store. It will be about 90% busy, so it’s the next thing to outgrow. We watch it, and we don’t expect more servers to help once it’s full.',
    checklist: ['Says where the baskets live, and why', 'Sizes for one server missing', 'Names the next thing that will fill up', 'Gives the monthly cost'],
    compare: { head: ['Way to grow', 'Good for', 'Watch out for'], rows: [['Up: a bigger machine', 'Databases, small tools, a first quick fix', 'A restart to grow, one thing to lose, and a top size'], ['Out, with sticky sessions', 'Old programs you can’t change', 'Uneven load; state lost with its server'], ['Out, with shared state', 'Web servers that must grow, shrink and fail', 'The shared store becomes the limit']] },
  },
}
export default lab
