import type { Lab } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// One private block, 10.0.0.0/22: 1,024 addresses, drawn as 64 squares of 16. Each site gets a range of 2^(32 - prefix)
// addresses, which must start at a multiple of its own size. Two addresses in each range can't be given to machines.
// The router sends a packet to the most specific range that contains it; between equals, the one listed first wins.
type C = { site: string; shopP: number; shopAt: number; officeP: number; officeAt: number; depotP: number; depotAt: number }
interface S { sent: { to: number; got: string } | null }
const SITES = [{ id: 'shop', name: 'Shop', need: 100, tone: 'info' }, { id: 'office', name: 'Office', need: 50, tone: 'ok' }, { id: 'depot', name: 'Warehouse', need: 25, tone: 'warn' }] as const
const BLOCKS = 64
const size = (p: number) => 2 ** (28 - p) // in squares of 16 addresses
const range = (c: C, id: string) => { const p = c[id + 'P' as 'shopP'], n = size(p), at = Math.floor(c[id + 'At' as 'shopAt'] / n) * n; return { p, n, at, use: n * 16 - 2 } }
const ip = (a: number) => `10.0.${a >> 8}.${a & 255}`
const overlap = (a: { at: number; n: number }, b: { at: number; n: number }) => a.at < b.at + b.n && b.at < a.at + a.n
const clash = (c: C) => SITES.flatMap((a, i) => SITES.slice(i + 1).filter(b => overlap(range(c, a.id), range(c, b.id))).map(b => `${a.name} and ${b.name}`))
const fits = (c: C, x = 1) => SITES.every(s => range(c, s.id).use >= s.need * x)
/** Could this site double in size without moving or meeting anyone? */
const grows = (c: C, id: string) => { const r = range(c, id), n = r.n * 2, twice = { n, at: Math.floor(r.at / n) * n }; return n <= BLOCKS && SITES.every(o => o.id === id || !overlap(twice, range(c, o.id))) }
const printer = (c: C) => range(c, 'depot').at * 16 + 20
const route = (c: C, to: number) => SITES.map(s => ({ s, r: range(c, s.id) })).filter(({ r }) => to >= r.at * 16 && to < (r.at + r.n) * 16).sort((a, b) => b.r.p - a.r.p)[0]?.s.id ?? 'none'
const bits = (c: C, id: string) => { const r = range(c, id), a = r.at * 16, all = (10 * 2 ** 24 + a).toString(2).padStart(32, '0'); return all.slice(0, r.p).replace(/(.{8})(?=.)/g, '$1 ') + ' | ' + '·'.repeat(32 - r.p) }
const name = (id: string) => SITES.find(s => s.id === id)?.name ?? 'nobody'

function view(s: S, c: C): Scene {
  const R = SITES.map(x => ({ ...x, r: range(c, x.id) }))
  const cells: SCell[] = Array.from({ length: BLOCKS }, (_, i) => { const own = R.filter(x => i >= x.r.at && i < x.r.at + x.r.n); return { t: own.length > 1 ? '!!' : own.length ? own[0].name[0] : String((i % 16) * 16), tone: own.length > 1 ? 'bad' : own[0]?.tone ?? 'plain', solid: own.some(x => x.id === c.site) || own.length > 1, act: `place:${i}` } })
  const got = s.sent?.got
  return {
    h: 540,
    grids: [{ id: 'map', x: 92, y: 40, cols: 16, wide: 38, size: 34, title: '1,024 addresses. Each square is 16 of them. Click one to put a site there.', cells }],
    texts: [...[0, 1, 2, 3].map(r => ({ id: 'r' + r, x: 84, y: 61 + r * 34, t: `10.0.${r}.`, align: 'end' as const, mono: true })), { id: 'bits', x: 40, y: 348, t: `${name(c.site)}: ${bits(c, c.site)}`, mono: true, size: 'md' as const }, { id: 'key', x: 40, y: 368, t: 'Left of the bar, every machine at this site shares the same bits. The dots are free to number machines.' }],
    tables: [{ id: 'sites', x: 40, y: 215, w: 640, cols: ['Site', 'Range', 'First to last', 'Machines it can hold', 'It has'], act: 'pick', rows: R.map(x => [x.name, `${ip(x.r.at * 16)}/${x.r.p}`, `${ip(x.r.at * 16)} to ${ip((x.r.at + x.r.n) * 16 - 1)}`, x.r.use, x.need]), marks: Object.fromEntries(R.flatMap((x, i) => [...(x.id === c.site ? [[String(i), 'info' as Tone]] : []), ...(x.r.use < x.need ? [[`${i},3`, 'bad' as Tone]] : [])])) }],
    nodes: [{ id: 'job', kind: 'laptop', x: 90, y: 450, name: 'Print a label', sub: ip(printer(c)), act: 'send' }, { id: 'rt', kind: 'lb', x: 270, y: 450, name: 'Router' }, ...R.map((x, i) => ({ id: x.id, kind: (['shop', 'laptop', 'van'] as const)[i], x: 420 + i * 120, y: 450, name: x.name, tone: (got === x.id ? (x.id === 'depot' ? 'ok' : 'bad') : 'plain') as Tone, sub: got === x.id ? (x.id === 'depot' ? 'label printed' : 'no printer here') : '' }))],
    links: [{ from: 'job', to: 'rt', flow: got ? 1 : 0 }],
  }
}
const base: C = { site: 'depot', shopP: 25, shopAt: 0, officeP: 26, officeAt: 16, depotP: 27, depotAt: 32 }
const lab: Lab<S, C> = {
  still: true, cfg: base,
  controls: [
    { id: 'site', label: 'Site to place', kind: 'choice', options: SITES.map(s => ({ value: s.id, label: s.name })) },
    ...SITES.map(s => ({ id: s.id + 'P', label: `${s.name} prefix length`, kind: 'number' as const, min: 23, max: 28, unit: 'bits', note: 'Longer prefix, smaller range', when: (c: C) => c.site === s.id })),
  ],
  init: () => ({ sent: null }),
  actions: [
    { id: 'send', label: 'Send a label to the warehouse printer', run: (s, c) => { s.sent = { to: printer(c), got: route(c, printer(c)) } } },
    { id: 'place', label: 'Place the site', hidden: true, run: (s, c, _r, a) => { const n = size(c[c.site + 'P' as 'shopP']); c[c.site + 'At' as 'shopAt'] = Math.floor(+a / n) * n; s.sent = null } },
    { id: 'pick', label: 'Pick a site', hidden: true, run: (_s, c, _r, a) => { c.site = SITES[+a].id } },
  ],
  view,
  say: (s, c) => s.sent ? (s.sent.got === 'depot' ? `The router found the warehouse’s range and delivered the label.` : `The router sent the warehouse’s label to the ${name(s.sent.got).toLowerCase()}. Its range covers the same address.`) : clash(c).length ? `${clash(c)[0]} share some addresses.` : `${name(c.site)} has ${ip(range(c, c.site).at * 16)}/${range(c, c.site).p}, which holds ${range(c, c.site).use} machines.`,
  readouts: (s, c) => [{ name: 'Sharing addresses', value: clash(c).length ? clash(c)[0] : 'Nobody', tone: clash(c).length ? 'bad' : 'ok' }, { name: 'Has enough room', value: fits(c) ? 'Every site' : `Not ${SITES.filter(x => range(c, x.id).use < x.need)[0].name.toLowerCase()}`, tone: fits(c) ? 'ok' : 'bad' }, { name: 'Can double without moving', value: SITES.filter(x => grows(c, x.id)).map(x => x.name).join(', ') || 'None' }, { name: 'Addresses handed out', value: `${SITES.reduce((a, x) => a + range(c, x.id).n * 16, 0).toLocaleString('en')} of 1,024` }],
  missions: {
    explore: {
      title: 'See what a prefix does', say: 'Inkwell has the private block `10.0.0.0/22`. Each site gets a slice. The number after the slash says **how many bits are fixed**, so a bigger number means a smaller slice.',
      tasks: [{ text: 'Give the warehouse a range for 126 machines', done: h => range(h.c, 'depot').use === 126 }, { text: 'Move the warehouse to start at 10.0.3.0', done: h => range(h.c, 'depot').at === 48 }, { text: 'Click a square in the middle of a range’s length and see it snap back to a multiple of its size', done: h => h.used('place') > 1 && range(h.c, 'depot').at === 48 && h.c.depotP <= 26 && h.used('depotP') > 0 }],
      hints: ['Each bit you take off the prefix doubles the range.', '32 − 25 = 7 free bits, and 2⁷ is 128. Two of those can’t go to machines.', 'Set the warehouse to 25 bits, click the first square of the last row, then click the third square of that row.'],
      learned: 'A range’s size is a power of two, and it always starts at a multiple of that size. That lets a router test “is this address in the range?” by comparing the first few bits.',
      solve: [['set', { depotP: 25 }], ['do', 'place', '48'], ['do', 'place', '51']],
    },
    simulate: {
      title: 'Fit three sites into half the space', say: 'Mara wants the lower half kept free for a second warehouse. Put all three sites in **10.0.2.0 to 10.0.3.255**, each with room for **twice** the machines it has today.',
      setup: { cfg: { shopP: 26, shopAt: 0, officeP: 27, officeAt: 8, depotP: 28, depotAt: 16, site: 'shop' } },
      tasks: [{ text: 'Give every site room for twice its machines', done: h => fits(h.c, 2) }, { text: 'Keep the lower half empty', done: h => SITES.every(s => range(h.c, s.id).at >= 32) }, { text: 'Do both with nobody sharing addresses', done: h => fits(h.c, 2) && SITES.every(s => range(h.c, s.id).at >= 32) && !clash(h.c).length }],
      hints: ['The shop has 100 machines, so it needs room for 200.', 'A /24 holds 254 machines, a /25 holds 126 and a /26 holds 62.', 'Place the biggest first: the shop takes the whole third row.'],
      learned: 'Place big ranges first. Small ones fit in the gaps left over, but a big one needs a long gap that starts in the right place.',
      solve: [['set', { shopP: 24 }], ['do', 'place', '32'], ['do', 'pick', '1'], ['set', { officeP: 25 }], ['do', 'place', '48'], ['do', 'pick', '2'], ['set', { depotP: 26 }], ['do', 'place', '56']],
    },
    break: {
      title: 'Join two sites that chose the same numbers', say: 'Before the sites were joined, everyone picked the usual `10.0.0.0/24`. It was fine while they were apart. **Put the office on the warehouse’s addresses** and print a label.',
      setup: { cfg: { shopP: 24, shopAt: 32, officeP: 24, officeAt: 16, depotP: 24, depotAt: 0, site: 'office' } },
      tasks: [{ text: 'Make the office and the warehouse overlap', done: h => overlap(range(h.c, 'office'), range(h.c, 'depot')) }, { text: 'Send a label that prints nowhere', done: h => h.s.sent?.got === 'office' }, { text: 'Get a label through while they still overlap', done: h => h.s.sent?.got === 'depot' && overlap(range(h.c, 'office'), range(h.c, 'depot')) }],
      hints: ['Click the first row to move the office there, then send a label.', 'When two ranges contain the address, the router prefers the longer prefix.', 'Give the warehouse a longer prefix than the office, such as 25, and send again.'],
      learned: 'A router picks the **most specific** range that matches. That can hide an overlap for years, until someone adds a machine at an address that both sites use.',
      solve: [['do', 'place', '0'], ['do', 'send'], ['do', 'pick', '2'], ['set', { depotP: 25 }], ['do', 'send']],
    },
    fix: {
      title: 'Renumber once, and leave room', say: 'Nobody wants to do this twice. Give each site its own range **and a free neighbour the same size**, so it can double later without changing a single address.',
      setup: { cfg: { shopP: 25, shopAt: 0, officeP: 26, officeAt: 0, depotP: 27, depotAt: 0, site: 'office' } },
      tasks: [{ text: 'Stop the sites sharing addresses', done: h => !clash(h.c).length }, { text: 'Get a label to the warehouse printer', done: h => !clash(h.c).length && h.s.sent?.got === 'depot' }, { text: 'Let all three double without moving', done: h => fits(h.c) && !clash(h.c).length && SITES.every(s => grows(h.c, s.id)) }],
      hints: ['Doubling means taking one bit off the prefix. The range then covers itself and its neighbour.', 'Neighbours come in pairs: 0 and 1, 2 and 3. The free half must be the other one of the pair.', 'Try the shop on the first row, the office on the second and the warehouse on the third.'],
      learned: 'Ranges double by joining with their neighbour. Leave that neighbour empty on day one, and growth is one changed number, not a weekend of renumbering.',
      solve: [['do', 'place', '16'], ['do', 'pick', '2'], ['do', 'place', '32'], ['do', 'send']],
    },
  },
  prove: {
    title: 'Plan Inkwell’s addresses for five years', say: 'Rotterdam joins next year and needs **512 addresses in one piece**. Fit today’s three sites around that, with room for each to double in place.',
    start: { shopP: 24, shopAt: 0, officeP: 24, officeAt: 16, depotP: 24, depotAt: 32, site: 'shop' },
    hints: ['A range of 512 is a /23. It can only start at 10.0.0.0 or 10.0.2.0.', 'That leaves two rows for the three sites, and each needs an empty neighbour.', 'Shop /25 with a free /25 beside it is one full row. The office and the warehouse share the other.'],
    checks: c => {
      const bad = clash(c), tight = SITES.filter(s => range(c, s.id).use < s.need), stuck = SITES.filter(s => !grows(c, s.id)), free = [0, 32].filter(at => SITES.every(s => !overlap({ at, n: 32 }, range(c, s.id))))
      const got = route(c, printer(c))
      return [
        { name: 'Own addresses', pass: !bad.length, got: bad.length ? `${bad.join('; ')} overlap` : 'No range overlaps another', want: 'no overlaps' },
        { name: 'Room for today', pass: !tight.length, got: tight.length ? `${tight.map(s => s.name).join(', ')} can’t hold its machines` : 'Every site fits its machines', want: '100, 50 and 25 machines' },
        { name: 'Room to double', pass: !stuck.length, got: stuck.length ? `${stuck.map(s => s.name).join(', ')} would meet a neighbour` : 'All three can double in place', want: 'every site can double without moving' },
        { name: 'Rotterdam', pass: free.length > 0, got: free.length ? `10.0.${free[0] / 16}.0/23 is free` : 'No free range of 512', want: 'one free /23' },
        { name: 'The label printer', pass: got === 'depot', got: `Labels arrive at: ${name(got).toLowerCase()}`, want: 'the warehouse' },
      ]
    },
    answer: { shopP: 25, shopAt: 0, officeP: 26, officeAt: 16, depotP: 27, depotAt: 24 }, wrong: [{ shopP: 25, shopAt: 0, officeP: 26, officeAt: 8, depotP: 27, depotAt: 12 }, { shopP: 25, shopAt: 0, officeP: 26, officeAt: 16, depotP: 27, depotAt: 20 }, { shopP: 25, shopAt: 0, officeP: 26, officeAt: 16, depotP: 27, depotAt: 32 }],
    questions: [
      { kind: 'number', ask: 'How many addresses are in a /26?', unit: 'addresses', answer: 64, within: 0, right: 'Right. 32 − 26 leaves 6 bits, and 2⁶ is 64.', wrong: 'Count the free bits: 32 minus the prefix. Then double 1 that many times.' },
      { kind: 'choice', ask: 'A router knows 10.0.0.0/16 (Leeds) and 10.0.5.0/24 (Rotterdam). Where does a packet for 10.0.5.9 go?', options: [{ text: 'Leeds, because it’s listed first', why: 'Order only matters between ranges of the same length.' }, { text: 'Both, because both match', why: 'A normal packet takes one route.' }, { text: 'Rotterdam, because its range is more specific', right: true, why: 'Yes. The longest matching prefix wins, so a small exception can sit inside a large range.' }] },
      { kind: 'choice', ask: 'Forty laptops at the office all visit the same website. The website sees one address. Why?', options: [{ text: 'The router swaps their private addresses for its public one', right: true, why: 'Yes. That’s NAT. The router remembers which laptop each reply belongs to.' }, { text: 'The laptops share one private address', why: 'Then replies couldn’t be told apart inside the office.' }, { text: 'The website can only store one', why: 'It logs whatever address each connection comes from.' }] },
      { kind: 'choice', ask: 'Which machine most needs an address that never changes?', options: [{ text: 'A visitor’s phone', why: 'It starts every conversation itself. Any address will do for the day.' }, { text: 'The warehouse’s label printer', right: true, why: 'Yes. Others have to find it, so its address should stay put or have a name that follows it.' }, { text: 'A laptop on the office Wi-Fi', why: 'It’s lent an address when it joins, and that’s enough.' }] },
    ],
    model: 'We split `10.0.0.0/22` in two. The upper half, `10.0.2.0/23`, stays empty for Rotterdam.\n\nThe shop gets `10.0.0.0/25`, with the rest of that row free. The office gets `10.0.1.0/26` and the warehouse `10.0.1.128/27`. Each can double without renumbering.\n\n**What it costs:** we leave more than half the block unused today. Private addresses are free, and renumbering a warehouse isn’t.',
    checklist: ['No two sites share a range', 'Says how each site grows', 'Keeps a large piece free, and says where', 'Admits what is being wasted'],
    compare: { head: ['Plan', 'Good for', 'Watch out for'], rows: [['One big range for everyone', 'A single small office', 'No way to separate sites or limit who reaches what'], ['Exact-size ranges, packed tight', 'Scarce public addresses', 'The first site to grow has to move'], ['A free neighbour for each', 'Private networks that will grow', 'Looks wasteful, so write down why']] },
  },
}
export default lab
