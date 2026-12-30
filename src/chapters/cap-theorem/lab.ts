import { num, poisson, run, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// Two sites and one title that can't be reprinted. Half a second a tick.
// Leeds gets a buyer every 4 seconds and 6 page views a second; Rotterdam a buyer every 6 seconds and 4 views a second.
// A healthy link answers within a tick (really about 15 ms). A slow one takes 2 seconds there and back. A cut one loses everything.
// A site can't see which of those it has. It only knows whether an answer came before it stopped waiting.
const DT = 0.5, BUY = [0.25, 0.16], VIEW = [6, 4], SITE = ['Leeds', 'Rotterdam']
type C = { sell: string; share: number; read: string; wait: number; stock: number }
interface M { k: 'buy' | 'read'; f: number; n: number; at: number; due: number; back: boolean; ok: boolean }
interface Tally { ok: number; all: number }
/** own: copies this site may sell alone. told: the other site's sales, as last heard. since: counted from the last cut. */
interface S { link: string; own: number[]; sold: number[]; told: number[]; news: { to: number; n: number; due: number }[]; m: M[]; held: number[]; since: { cut: boolean; sold: number[]; away: number[]; old: number[]; err: number[]; views: number[]; from: number }; hist: Tally[][]; stock: number; t: number; rule: string }
const both = (c: C) => c.sell === 'both'
const left = (s: S) => s.stock - s.sold[0] - s.sold[1]
const over = (s: S) => Math.max(0, -left(s))
const shown = (s: S, f: number) => Math.max(0, s.stock - s.sold[f] - s.told[f])
const delay = (s: S) => (s.link === 'slow' ? 2 : 0)
const waiting = (s: S, f: number) => s.m.filter(m => m.f === f).reduce((a, m) => a + m.n, 0)
const answered = (s: S, f: number) => { const h = s.hist.slice(-12), a = h.reduce((x, y) => x + y[f].all, 0); return a ? (100 * h.reduce((x, y) => x + y[f].ok, 0)) / a : 100 }
const zero = () => ({ cut: false, sold: [0, 0], away: [0, 0], old: [0, 0], err: [0, 0], views: [0, 0], from: 0 })
const rule = (c: C) => `${c.sell} ${c.stock} ${c.sell === 'share' ? c.share : ''}`
const fresh = (c: C) => { const r = c.sell === 'share' ? Math.round((c.stock * c.share) / 100) : 0; return [c.stock - r, r] }

function step(s: S, c: C, rnd: () => number, t: number) {
  s.t = t
  const now: Tally[] = [{ ok: 0, all: 0 }, { ok: 0, all: 0 }], up = s.link !== 'cut', d = delay(s)
  const answer = (f: number, n: number, ok: boolean) => { now[f].all += n; if (ok) now[f].ok += n }
  const sale = (f: number) => { s.sold[f]++; s.since.sold[f]++; s.news.push({ to: 1 - f, n: 1, due: t + d / 2 }); answer(f, 1, true) }
  const none = (f: number) => { const real = left(s) > 0; if (real) s.since.away[f]++; answer(f, 1, !real) }
  if (up) { s.own[0] += s.held[0]; s.own[1] += s.held[1]; s.held = [0, 0] }
  /** Moves every message as far as it can get by now. Nothing moves on a cut link. */
  const post = () => {
    if (!up) return
    for (let again = true; again;) {
      again = false
      for (const m of s.m) if (m.due <= t + 1e-6 && m.n) {
        if (!m.back) { m.back = again = true; m.due += d / 2; if (m.k === 'buy' && s.own[1 - m.f] > 0) { s.own[1 - m.f]--; m.ok = true } }
        else { if (m.k === 'read') { answer(m.f, m.n, true); s.since.views[m.f] += m.n } else if (m.ok) sale(m.f); else none(m.f); m.n = 0 }
      }
      s.m = s.m.filter(m => m.n)
    }
    for (const n of s.news) if (n.due <= t + 1e-6) s.told[n.to] += n.n
    s.news = s.news.filter(n => n.due > t + 1e-6)
  }
  post()
  for (const f of [0, 1]) {
    for (let n = poisson(BUY[f] * DT, rnd); n > 0; n--) {
      if (both(c)) { if (shown(s, f) > 0) sale(f); else answer(f, 1, true) }
      else if (s.own[f] > 0) { s.own[f]--; sale(f) }
      else if (c.sell === 'leeds' && f === 0) answer(f, 1, true) // Leeds decides, so it knows there are none
      else s.m.push({ k: 'buy', f, n: 1, at: t, due: t + d / 2, back: false, ok: false })
      post()
    }
    const views = poisson(VIEW[f] * DT, rnd)
    if (!views) continue
    // The newest number is known to Leeds alone only if Leeds decides every sale. Otherwise each site must ask the other.
    if (c.read === 'ask' && !(c.sell === 'leeds' && f === 0)) s.m.push({ k: 'read', f, n: views, at: t, due: t + d / 2, back: false, ok: false })
    else { answer(f, views, true); s.since.views[f] += views; if (!(c.sell === 'leeds' && f === 0) && shown(s, f) !== Math.max(0, left(s))) s.since.old[f] += views }
  }
  post()
  for (const m of s.m) if (t - m.at >= c.wait - 1e-6) { if (m.k === 'buy') { none(m.f); if (m.ok) s.held[1 - m.f]++ } else { answer(m.f, m.n, false); s.since.err[m.f] += m.n } m.n = 0 }
  s.m = s.m.filter(m => m.n)
  s.hist = [...s.hist.slice(-11), now]
}
const LINK: Record<string, [string, Tone]> = { up: ['15 ms', 'ok'], slow: ['2 seconds', 'warn'], cut: ['no answer', 'bad'] }
function view(s: S, c: C): Scene {
  const n = s.stock, [a, b] = s.sold, wide = n > 30 ? 30 : n, at = 360 - (Math.max(wide, 14) * 21) / 2
  const cells: SCell[] = Array.from({ length: n }, (_, i) => { const l = i < a, r = i >= n - b; return l && r ? { tone: 'bad', solid: true, t: '!' } : l ? { tone: 'info', solid: true } : r ? { tone: 'warn', solid: true } : { tone: 'dim', t: c.sell === 'share' && i >= n - b - s.own[1] ? 'R' : c.sell === 'share' && i < a + s.own[0] ? 'L' : undefined } })
  const site = (f: number) => { const w = waiting(s, f), p = answered(s, f); return [
    { id: 'u' + f, kind: 'users' as const, x: f ? 640 : 80, y: 100, name: 'Readers', sub: w ? `${w} waiting` : 'being served', tone: (w > 8 ? 'warn' : 'plain') as Tone, stack: 0 },
    { id: 'd' + f, kind: 'db' as const, x: f ? 470 : 250, y: 100, name: `Shows ${shown(s, f)} left`, sub: `${Math.round(p)}% answered`, tone: (p < 95 ? 'bad' : shown(s, f) !== Math.max(0, left(s)) ? 'warn' : 'ok') as Tone }] }
  const [lt, tone] = LINK[s.link], x = s.since
  return {
    zones: [{ id: 'z0', x: 14, y: 14, w: 300, h: 160, name: 'Leeds' }, { id: 'z1', x: 406, y: 14, w: 300, h: 160, name: 'Rotterdam' }],
    nodes: [...site(0), ...site(1)],
    links: [{ from: 'u0', to: 'd0', flow: 1.5 }, { from: 'u1', to: 'd1', flow: 1 }, { from: 'd0', to: 'd1', cut: s.link === 'cut', tone, flow: s.link === 'up' ? 1.5 : 0.4, label: lt, act: s.link === 'cut' ? 'mend' : 'cut' }],
    grids: [{ id: 'g', x: at, y: 222, cols: Math.max(1, wide), size: 21, title: `${n} ${n === 1 ? 'copy' : 'copies'} of A Field Guide to Fog`, cells }],
    texts: [{ id: 'k', x: at, y: 284, t: over(s) ? `Red: ${over(s)} ${over(s) === 1 ? 'copy' : 'copies'} sold twice.` : 'Blue: sold in Leeds. Amber: in Rotterdam.', tone: over(s) ? 'bad' : 'dim', size: 'md' }],
    tables: [{ id: 't', x: 40, y: 330, w: 640, title: x.cut ? `Since the link was cut, ${num(s.t - x.from, 0)} seconds ago` : 'Since the start', cols: ['Site', 'Sold', 'Buyers turned away', 'Pages with an old number', 'Pages that failed'], rows: [0, 1].map(f => [SITE[f], x.sold[f], x.away[f], x.old[f], x.err[f]]), marks: Object.fromEntries([0, 1].flatMap(f => [...(x.away[f] ? [[`${f},2`, 'bad']] : []), ...(x.old[f] ? [[`${f},3`, 'warn']] : []), ...(x.err[f] ? [[`${f},4`, 'bad']] : [])])) }],
  }
}
const cutFor = (s: S, sec: number) => s.since.cut && s.t - s.since.from >= sec
const lab: Lab<S, C> = {
  dt: DT, ms: 130,
  cfg: { sell: 'leeds', share: 20, read: 'ask', wait: 3, stock: 40 },
  controls: [
    { id: 'sell', label: 'Who may sell a copy?', kind: 'choice', options: [{ value: 'leeds', label: 'Leeds decides every sale' }, { value: 'both', label: 'Each site sells from its own count' }, { value: 'share', label: 'Each site gets copies of its own' }], note: 'Changing this starts the shelf again' },
    { id: 'share', label: 'Copies given to Rotterdam', kind: 'number', min: 0, max: 100, step: 5, unit: '%', when: c => c.sell === 'share', note: 'A site that runs out can borrow, if it can reach the other' },
    { id: 'read', label: 'The number on the page', kind: 'choice', options: [{ value: 'ask', label: 'Must be the newest' }, { value: 'own', label: 'This site’s own count will do' }] },
    { id: 'wait', label: 'Wait for the other site for', kind: 'number', min: 1, max: 10, unit: 's' },
    { id: 'stock', label: 'Copies on the shelf', kind: 'number', min: 1, max: 60, note: 'Changing this starts the shelf again' },
  ],
  init: c => ({ link: 'up', own: fresh(c), sold: [0, 0], told: [0, 0], news: [], m: [], held: [0, 0], since: zero(), hist: [], stock: c.stock, t: 0, rule: rule(c) }),
  // Copies are shared out once, so a new rule for selling means a new shelf.
  step: (s, c, rnd, t) => { if (s.rule !== rule(c)) { const cut = s.link === 'cut'; Object.assign(s, { ...lab.init(c, rnd), link: s.link }); s.since = { ...zero(), cut, from: cut ? t : 0 } } step(s, c, rnd, t) },
  view,
  actions: [
    { id: 'cut', label: 'Cut the link', tone: 'bad', when: s => s.link !== 'cut', run: s => { s.link = 'cut'; s.since = { ...zero(), cut: true, from: s.t } } },
    { id: 'slow', label: 'Make the link slow', tone: 'bad', when: s => s.link === 'up', run: s => { s.link = 'slow' } },
    { id: 'mend', label: 'Mend the link', tone: 'ok', when: s => s.link !== 'up', run: s => { s.link = 'up' } },
  ],
  say: (s, c) => {
    if (over(s)) return s.link === 'cut' ? `${over(s)} more ${over(s) === 1 ? 'copy has' : 'copies have'} been sold than exist, and neither site knows yet.` : `The sites have compared notes. ${over(s)} ${over(s) === 1 ? 'reader has' : 'readers have'} to be told their book doesn’t exist.`
    if (s.link === 'cut') { if (left(s) <= 0) return 'Every copy is sold, once each.'; if (both(c)) return 'Both sites answer everyone, each from its own count. Neither can see the other’s sales.'; if (c.sell === 'share') return s.own.every(x => x > 0) ? 'Each site is selling its own copies. It doesn’t need to ask.' : `${SITE[s.own[0] > 0 ? 1 : 0]} has sold all its own copies and can’t borrow one.`; return 'Rotterdam can’t reach Leeds, so it can’t sell. Leeds carries on.' }
    if (s.link === 'slow') return c.wait <= 2 ? `Answers take 2 seconds and we stop waiting after ${c.wait}. The link works, and we treat it as cut.` : 'The link is slow. Anything that needs the other site takes 2 seconds.'
    return left(s) <= 0 ? 'Every copy is sold, once each.' : 'The link is up, so both sites agree and both answer. There’s nothing to choose.'
  },
  readouts: s => [{ name: 'Sold twice', value: num(over(s)), tone: over(s) ? 'bad' : 'ok' }, { name: 'Leeds answers', value: `${Math.round(answered(s, 0))}%`, tone: answered(s, 0) < 95 ? 'bad' : 'ok' }, { name: 'Rotterdam answers', value: `${Math.round(answered(s, 1))}%`, tone: answered(s, 1) < 95 ? 'bad' : 'ok' }, { name: 'People waiting', value: num(waiting(s, 0) + waiting(s, 1)) }],
  charts: [
    { title: 'Requests answered', unit: '%', floor: 100, series: [{ name: 'Leeds', get: s => Math.round(answered(s, 0)) }, { name: 'Rotterdam', get: s => Math.round(answered(s, 1)) }] },
    { title: 'Copies sold twice', floor: 5, series: [{ name: 'Copies', get: over }] },
  ],
  missions: {
    explore: {
      title: 'Cut the link and see who suffers', say: 'Leeds decides every sale, and Rotterdam asks it each time. While the link works, nobody can tell. **Click the link to cut it**, and click it again to mend it.',
      tasks: [{ text: 'See both sites sell and answer everyone for 10 seconds', done: h => h.held(20, s => s.link === 'up' && answered(s, 0) === 100 && answered(s, 1) === 100) && h.s.sold.every(x => x > 0) }, { text: 'Cut the link and see Rotterdam turn away 3 buyers', done: h => h.used('cut') > 0 && h.s.since.away[1] >= 3 }, { text: 'Mend it, and get Rotterdam back to answering everyone', done: h => h.used('mend') > 0 && h.s.since.cut && h.held(12, s => s.link === 'up' && answered(s, 1) === 100) }],
      hints: ['Press play and let it run for a while first.', 'Rotterdam gets a buyer every six seconds or so. Give the cut half a minute.', 'After you mend the link, wait a few seconds for the last failures to drop out of the average.'],
      learned: 'With the link up, both sites agreed and both answered. The cut forced a choice, and this design had already made it: stay right, and let Rotterdam go without.',
      solve: [['wait', 44], ['do', 'cut'], ['wait', 80], ['do', 'mend'], ['wait', 30]],
    },
    simulate: {
      title: 'Decide how long to wait', say: 'The link is up, and slow. A slow link and a cut one look the same from Rotterdam: **no answer yet**. Give up too soon and you break a working system. Wait too long and people stare at a blank page.',
      setup: { cfg: { wait: 1 }, script: [['do', 'slow'], ['wait', 2]] },
      tasks: [{ text: 'See Rotterdam fail pages while the link is only slow', done: h => h.ever(s => s.link === 'slow' && s.since.err[1] > 10) }, { text: 'Answer everyone for 15 seconds on the slow link', done: h => h.held(30, s => s.link === 'slow' && answered(s, 1) === 100) }, { text: 'Then cut it, with never more than 20 people waiting', done: h => h.used('cut') > 0 && h.s.link === 'cut' && cutFor(h.s, 15) && h.frames.slice(-28).every(f => waiting(f.s, 0) + waiting(f.s, 1) <= 20) }],
      hints: ['The slow link needs 2 seconds for a question and its answer.', 'The wait has to be longer than 2 seconds. How much longer?', 'About 4 people a second ask Rotterdam something. Multiply that by the wait.'],
      learned: 'No site can see a cut. It sees silence, and picks a moment to call it a cut. That moment is a setting, and somebody pays for it at both ends.',
      solve: [['wait', 16], ['set', { wait: 3 }], ['wait', 60], ['do', 'cut'], ['wait', 34]],
    },
    break: {
      title: 'Sell the same book twice', say: 'Mara hates turning readers away, so now **each site sells from its own count** and tells the other afterwards. There are 12 copies left. Cut the link and let both carry on.',
      setup: { cfg: { sell: 'both', read: 'own', stock: 12 } },
      tasks: [{ text: 'Keep both sites answering everyone for 20 seconds of a cut', done: h => h.held(40, s => s.link === 'cut' && answered(s, 0) === 100 && answered(s, 1) === 100) }, { text: 'Sell 3 copies that don’t exist', done: h => h.s.link === 'cut' && over(h.s) >= 3 }, { text: 'Mend the link and let the sites compare notes', done: h => h.s.link === 'up' && over(h.s) > 0 && shown(h.s, 0) === shown(h.s, 1) && h.used('mend') > 0 }],
      hints: ['Cut the link early, while there are still copies to sell.', 'Each site stops when its own count reaches zero. Give it a minute.', 'The two numbers under the databases stop agreeing during the cut. They meet again after you mend the link.'],
      learned: 'Nobody was refused, and no site did anything wrong with what it knew. Staying available during a cut means the sites can disagree, and somebody must clear up afterwards.',
      solve: [['wait', 6], ['do', 'cut'], ['wait', 150], ['do', 'mend'], ['wait', 6]],
    },
    fix: {
      title: 'Agree before the cut', say: 'Forty copies, and the link will go down for at least 40 seconds. Leeds deciding everything is correct, and Rotterdam sells nothing. **Is there a design where neither site has to ask?**',
      setup: { cfg: { sell: 'both', read: 'ask', stock: 40 }, script: [['wait', 2]] },
      tasks: [{ text: 'Sell at both sites for 40 seconds of a cut, with no copy sold twice', done: h => h.c.sell !== 'both' && cutFor(h.s, 40) && h.s.link === 'cut' && h.s.since.sold.every(x => x > 1) && !over(h.s) }, { text: 'Turn away no more than 1 buyer in that cut', done: h => h.c.sell !== 'both' && cutFor(h.s, 40) && h.s.link === 'cut' && h.s.since.away[0] + h.s.since.away[1] <= 1 }, { text: 'Fail no pages in that cut', done: h => h.c.sell !== 'both' && cutFor(h.s, 40) && h.s.link === 'cut' && h.s.since.err[0] + h.s.since.err[1] === 0 }],
      hints: ['Try Leeds decides every sale first. It’s correct. Look at what Rotterdam does all day.', 'If each site has copies set aside, it can sell those without asking anyone.', 'Leeds gets three buyers for every two in Rotterdam. For the page, ask whether a slightly old number hurts anyone.'],
      learned: 'You can do the agreeing beforehand. Copies set aside can be sold without asking, so the cut doesn’t matter until they run out. The number on the page is allowed to be old, because the sale is what has to be right.',
      solve: [['set', { sell: 'share' }], ['set', { share: 40 }], ['set', { read: 'own' }], ['wait', 4], ['do', 'cut'], ['wait', 84]],
    },
  },
  prove: {
    title: 'Get Fog through a bad afternoon', say: 'Forty copies and no more. The tests run for two and a half minutes: a **90-second cut**, then a slow link. Sell every copy once, turn away as few buyers as you can, and keep the pages opening.',
    start: { sell: 'both', read: 'ask', wait: 1, stock: 40 }, hints: ['Choose who may sell first. Two of the three options each fail one of the first two tests.', 'Rotterdam gets about 40% of the buyers. Give it about that share.', 'The slow link takes 2 seconds, and nobody should wait more than 4.'],
    checks: c0 => {
      const c = { ...c0, stock: 40 }, runs = [1, 2, 3, 4].map(k => run(lab, c, 300, [[30, 'cut'], [210, 'mend'], [214, 'slow']], k)), ends = runs.map(f => f.at(-1)!.s), at = runs.map(f => f[210].s.since)
      const twice = Math.max(...ends.map(over)), away = at.reduce((a, x) => a + x.away[0] + x.away[1], 0) / 4, err = at.reduce((a, x) => a + x.err[0] + x.err[1], 0), all = err + at.reduce((a, x) => a + x.views[0] + x.views[1], 0)
      const slow = runs.reduce((a, f, i) => a + ends[i].since.err[0] + ends[i].since.err[1] + ends[i].since.away[0] + ends[i].since.away[1] - (f[218].s.since.err[0] + f[218].s.since.err[1] + f[218].s.since.away[0] + f[218].s.since.away[1]), 0)
      return [
        { name: 'No copy sold twice', pass: !twice, got: twice ? `${twice} copies were sold twice in the worst run` : 'Every sale has a book', want: 'none sold twice' },
        { name: 'Buyers during the cut', pass: away <= 4, got: `${num(away, 1)} buyers were turned away while copies were left`, want: '4 or fewer on average' },
        { name: 'Pages during the cut', pass: err / all <= 0.01, got: `${num((100 * err) / all)}% of pages failed`, want: '1% at most' },
        { name: 'A slow link isn’t a cut', pass: slow <= 2, got: slow > 2 ? `${num(slow)} requests failed on a link that worked` : 'The slow link still served people', want: 'no needless failures' },
        { name: 'Patience', pass: c.wait <= 4, got: `People wait up to ${c.wait} s for an answer`, want: '4 s at most' },
      ]
    },
    answer: { sell: 'share', share: 40, read: 'own', wait: 3 }, wrong: [{ sell: 'leeds', read: 'own', wait: 3 }, { sell: 'both', read: 'own', wait: 3 }, { sell: 'share', share: 80, read: 'own', wait: 3 }, { sell: 'share', share: 40, read: 'ask', wait: 3 }, { sell: 'share', share: 40, read: 'own', wait: 1 }],
    questions: [
      { kind: 'choice', ask: 'A database runs on three machines in one rack. The brochure says it is “CA: consistent and available, because we gave up partition tolerance”. What’s wrong with that?', options: [{ text: 'Three machines are too few for consistency', why: 'Three is enough. The number isn’t the problem.' }, { text: 'It can’t choose to have no partitions, so it still has to say what happens in one', right: true, why: 'Yes. Cables and switches fail even in one rack. When that happens it will refuse someone or let copies differ.' }, { text: 'No database can ever be consistent and available', why: 'While the network works, it can be both. The theorem is about the time when it doesn’t.' }] },
      { kind: 'choice', ask: 'During a cut, the side with most of the machines keeps serving correctly and the smaller side returns errors. In the strict sense of the theorem, is this system available?', options: [{ text: 'No, because machines that are running can’t answer', right: true, why: 'Yes. The theorem asks every working machine to answer. This one kept consistency. Most of its users may never notice, which is a different and useful fact.' }, { text: 'Yes, because most people are served', why: 'That’s high availability in the everyday sense. The theorem’s word is stricter.' }, { text: 'Yes, because errors are answers', why: 'If an error counted, a system that refused everything would be perfectly available.' }] },
      { kind: 'number', ask: 'A concert has 300 seats. Two booking sites are cut off from each other, and each sells from its own copy of the plan, which says 300 are free. At worst, how many people have a ticket and no seat?', unit: 'people', answer: 300, within: 0, right: 'Right. Each side may sell all 300, so 600 people hold tickets for 300 seats.', wrong: 'How many can each side sell without hearing from the other? Add them, then take away the seats.' },
      { kind: 'choice', ask: 'Which of these should keep working at a site that’s cut off, even if its data may be old?', options: [{ text: 'Paying out from a gift card', why: 'Both sites could pay out the same money.' }, { text: 'Taking the last signed copy', why: 'Both sites could sell it.' }, { text: 'Showing a book’s description and reviews', right: true, why: 'Yes. A review from ten minutes ago is still useful, and an error page isn’t.' }] },
    ],
    model: 'For the last copies of Fog we don’t allow the sites to disagree. We share the copies out in advance: 24 for Leeds and 16 for Rotterdam. Each site sells its own without asking. If one runs out while the link is down, it turns buyers away.\n\nPages show the site’s own count, so the number may be old during a cut. The sale itself never uses that number.\n\n**What we give up:** during a cut nobody can say exactly how many copies are left, and a few buyers may be refused while the other site still has stock. We wait 3 seconds before we treat the link as cut.',
    checklist: ['Says what happens during a cut, for sales and for pages separately', 'Says who is refused, or who must be apologised to', 'Says how long to wait before calling it a cut', 'Doesn’t claim to have beaten the theorem'],
    compare: { head: ['During a cut', 'Good for', 'Watch out for'], rows: [['One side decides, others refuse', 'Money, stock, unique names', 'The refused side is down for that work'], ['Everyone answers, sort it out later', 'Reviews, baskets, page views', 'Two versions, and a rule for joining them'], ['Share out in advance', 'Things you can count and divide', 'A share can run out while others have plenty']] },
  },
}
export default lab
