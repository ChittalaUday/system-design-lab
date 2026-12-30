import { num, rng, type Lab } from '../../lab/kit.ts'
import type { Scene, SCell, SText, Tone } from '../../scene/types.ts'
import { MH, MW, bitsOf, boxAt, byHash, byTree, cells, hashAt, LAT0, LON0, KLAT, KLON, nearest, nine, nodes, points, tree, type Box, type Found, type Leaf, type Pt } from './geo.ts'
import { mark, dots, gridLines, outline, plain, treeLines } from './map.ts'

// geo.ts holds the model: real geohashes (interleaved bits, base 32) and a real quadtree over the same made-up shops.
// A search reads whole cells, then measures the distance to every shop in them. "Right" means it found the truly nearest one.
// The survey asks the same question for 100 readers: half in the city, half spread over the whole map.
type C = { px: number; py: number; index: string; len: number; around: boolean; widen: boolean; bucket: number }
interface S { n: number; open: string[] }
const at = (c: C): Pt => [c.px, c.py]
const find = (n: number, c: C, p: Pt, open: string[] = []) => c.index === 'tree' ? byTree(n, p, c.bucket) : byHash(n, p, c.len, c.around, c.widen, open)
const wrong = (f: Found, n: number, p: Pt) => f.best < 0 || f.km > nearest(n, p).km + 1e-9
const crowd = (seed: number): Pt[] => { const r = rng(seed), P = points(240); return Array.from({ length: 100 }, (_, i) => i % 2 ? [r() * MW, r() * MH] : [P[Math.floor(r() * 240)][0] + (r() - 0.5) * 1.5, P[Math.floor(r() * 240)][1] + (r() - 0.5) * 1.5]) }
const seen = new Map<string, { right: number; avg: number; worst: number; cells: number }>()
const survey = (n: number, c: C, seed = 7) => {
  const k = [n, seed, c.index, c.index === 'tree' ? c.bucket : [c.len, c.around, c.widen]].join()
  let v = seen.get(k)
  if (!v) { const R = crowd(seed), F = R.map(p => find(n, c, p)); seen.set(k, v = { right: F.filter((f, i) => !wrong(f, n, R[i])).length, avg: F.reduce((a, f) => a + f.read, 0) / 100, worst: Math.max(...F.map(f => f.read)), cells: F.reduce((a, f) => a + f.boxes.length, 0) / 100 }) }
  return v
}
const boxes = (s: S, c: C) => nodes(tree(s.n, c.bucket))
const here = (s: S, c: C) => find(s.n, c, at(c), s.open)
const lost = (s: S, c: C) => wrong(here(s, c), s.n, at(c))
const leafAt = (t: Leaf, p: Pt): { leaf: Leaf; path: string[] } => { const path: string[] = []; while (t.kids) { const i = (p[1] < t.box.y + t.box.h / 2 ? 2 : 0) + +(p[0] >= t.box.x + t.box.w / 2); path.push(['NW', 'NE', 'SW', 'SE'][i]); t = t.kids[i] } return { leaf: t, path } }
const leaves = (t: Leaf, b: Box): Leaf[] => t.box.x >= b.x + b.w || t.box.x + t.box.w <= b.x || t.box.y >= b.y + b.h || t.box.y + t.box.h <= b.y ? [] : t.kids ? t.kids.flatMap(k => leaves(k, b)) : [t]
const km = (d: number) => d < 1 ? `${num(d * 1000)} m` : `${num(d, 1)} km`

function view(s: S, c: C): Scene {
  const p = at(c), hash = c.index === 'hash', f = here(s, c), t = tree(s.n, c.bucket), P = points(s.n), best = nearest(s.n, p), miss = lost(s, c), { leaf, path } = leafAt(t, p)
  const LX = 40, LY = 30, k = 400 / MW, LH = MH * k, RX = 484, RY = 30, RW = 226, RH = 190
  // The close-up shows the reader's cell and the eight around it.
  const own = hash ? boxAt(p, c.len) : leaf.box, cx = own.x + own.w / 2, cy = own.y + own.h / 2, z = Math.min(RW / (own.w * 3.1), RH / (own.h * 3.1)), win: Box = { x: cx - RW / z / 2, y: cy - RH / z / 2, w: RW / z, h: RH / z }
  const loc = (q: Pt): Pt => [Math.min(win.w, Math.max(0, q[0] - win.x)), Math.min(win.h, Math.max(0, q[1] - win.y))]
  const meets = (b: Box) => b.x < win.x + win.w && b.x + b.w > win.x && b.y < win.y + win.h && b.y + b.h > win.y
  const others = hash ? nine(p, c.len).map(x => x.box) : leaves(t, win).map(l => l.box), read = f.boxes.filter(meets), r = win.w / 40
  const got = f.best >= 0 ? P[f.best] : null, real = P[best.best]
  const line = (q: Pt, tone: Tone, dash = false) => ({ pts: [loc(p), loc(q)], tone, dash })
  const near = nine(p, c.len), inCells = cells(s.n, c.len), lon = LON0 + p[0] / KLON, lat = LAT0 + p[1] / KLAT
  const name: SCell[] = near.map((x, i) => { const on = c.around || i === 4 || s.open.includes(x.hash); return { t: `${x.hash} ${inCells.get(x.hash)?.length ?? 0}`, tone: i === 4 ? 'info' : on ? 'ok' : 'plain', solid: i === 4, act: i === 4 ? undefined : `read:${x.hash}` } })
  const bits: SCell[] = bitsOf(lat, lon, c.len).map((b, i) => ({ t: String(b), tone: i % 2 ? 'warn' : 'info' }))
  const texts: SText[] = hash
    ? [{ id: 'key', x: 40, y: 496, t: 'Blue bits halve east to west, amber bits halve north to south. Five bits make one letter.' }]
    : [{ id: 'leaf', x: 456, y: 296, t: `The reader’s box holds ${leaf.ids.length}\nof ${c.bucket} shops at most.\nIt was cut ${leaf.depth} times.`, size: 'md' }, { id: 'key', x: 40, y: 496, t: 'Each step cuts the box into four. A box is cut only when it holds too many shops.' }]
  return {
    h: 510, texts,
    zones: [...dots('a', s.n, { x: 0, y: 0, w: MW, h: MH }, LX, LY, LH, k), ...dots('b', s.n, win, RX, RY, RH, z)],
    plots: [
      { id: 'map', x: LX, y: LY, w: 400, h: LH, title: hash ? `${c.len}-letter cells${c.len === 6 ? ' (drawn as 5)' : ''}. West starts gcp, east starts u10` : `Quadtree, ${num(boxes(s, c))} boxes`, xlabel: 'km', xmax: MW, ymax: MH, series: plain([{ pts: hash ? gridLines(Math.min(5, c.len)) : treeLines(t), tone: 'dim' }, { pts: outline({ x: Math.max(0, win.x), y: Math.max(0, win.y), w: Math.min(MW, win.x + win.w) - Math.max(0, win.x), h: Math.min(MH, win.y + win.h) - Math.max(0, win.y) }), tone: 'plain' }, { pts: mark(p, 2), tone: 'info' }]) },
      { id: 'near', x: RX, y: RY, w: RW, h: RH, title: 'Around the reader', xlabel: 'km', xmax: win.w, ymax: win.h, series: plain([...others.filter(meets).map(b => ({ pts: outline(b).map(loc), tone: 'dim' as Tone })), ...read.map(b => ({ pts: outline(b).map(loc), tone: 'info' as Tone })), ...(miss ? [line(real, 'bad', true)] : []), ...(got ? [line(got, miss ? 'warn' : 'ok')] : []), { pts: mark(loc(p), r), tone: 'plain' }]) },
    ],
    grids: [
      ...(hash ? [{ id: 'names', x: 456, y: 288, cols: 3, wide: 86, size: 30, title: 'Shops per cell. Click to read one.', cells: name }] : []),
      hash ? { id: 'bits', x: 40, y: 430, cols: bits.length, wide: 21, size: 26, title: `${num(lat, 3)}° N, ${num(Math.abs(lon), 3)}° ${lon < 0 ? 'W' : 'E'}, as bits and letters`, cells: bits } : { id: 'bits', x: 40, y: 430, cols: 9, wide: 60, size: 26, title: 'The way down to the reader’s box', cells: path.length ? path.map(t => ({ t, tone: 'info' as Tone })) : [{ t: 'whole map' }] },
      ...(hash ? [{ id: 'letters', x: 40, y: 456, cols: c.len, wide: 105, size: 24, cells: hashAt(p, c.len).split('').map(t => ({ t, solid: true, tone: 'info' as Tone })) }] : []),
    ],
  }
}
const base: C = { px: 42, py: 41, index: 'hash', len: 4, around: false, widen: false, bucket: 20 }
const hash = (c: C) => c.index === 'hash'
const lab: Lab<S, C> = {
  still: true, cfg: base,
  controls: [
    { id: 'index', label: 'How places are indexed', kind: 'choice', options: [{ value: 'hash', label: 'Geohash' }, { value: 'tree', label: 'Quadtree' }] },
    { id: 'len', label: 'Letters in the name', kind: 'number', min: 3, max: 6, note: 'One more letter cuts a cell into 32', when: hash },
    { id: 'around', label: 'Read the 8 cells around it too', kind: 'toggle', when: hash },
    { id: 'widen', label: 'Drop a letter until the answer is certain', kind: 'toggle', note: 'Search again with bigger cells if a closer shop could be outside', when: hash },
    { id: 'bucket', label: 'Cut a box when it holds more than', kind: 'number', min: 1, max: 60, unit: 'shops', when: c => !hash(c) },
    { id: 'px', label: 'Reader: from the west edge', kind: 'number', min: 0, max: 97, step: 0.5, unit: 'km' },
    { id: 'py', label: 'Reader: from the south edge', kind: 'number', min: 0, max: 78, step: 0.5, unit: 'km' },
  ],
  init: () => ({ n: 400, open: [] }),
  actions: [
    { id: 'jump', label: 'Pick another reader', run: (s, c, rnd) => { const q = crowd(Math.floor(rnd() * 1000))[Math.floor(rnd() * 100)]; c.px = Math.min(97, Math.max(0, Math.round(q[0] * 2) / 2)); c.py = Math.min(78, Math.max(0, Math.round(q[1] * 2) / 2)); s.open = [] } },
    { id: 'city', label: 'Open 200 shops in the city', when: s => s.n < 600, run: s => { s.n = 600 } },
    { id: 'read', label: 'Read this cell', hidden: true, run: (s, _c, _r, a) => { s.open = s.open.includes(a) ? s.open.filter(x => x !== a) : [...s.open.slice(-7), a] } },
  ],
  view,
  say: (s, c) => {
    const f = here(s, c), b = nearest(s.n, at(c))
    if (f.best < 0) return `Nothing found. There are no shops in the ${f.boxes.length > 1 ? 'cells' : 'cell'} it read. The nearest is ${km(b.km)} away.`
    if (lost(s, c)) return `Wrong shop. It found one ${km(f.km)} away, but there is one at ${km(b.km)} in a cell it didn’t read.`
    return f.sure ? `Right: the nearest shop is ${km(f.km)} away, and nothing outside the ${f.boxes.length > 1 ? 'cells' : 'cell'} it read could be closer.` : `Right, by luck: ${km(f.km)} away. A closer shop could have been outside the ${f.boxes.length > 1 ? 'cells' : 'cell'} it read.`
  },
  readouts: (s, c) => {
    const f = here(s, c), v = survey(s.n, c), bad = lost(s, c)
    return [{ name: 'Nearest shop found', value: f.best < 0 ? 'None' : km(f.km) + (bad ? ', wrong' : ''), tone: bad ? 'bad' : 'ok' }, { name: 'This search read', value: `${f.boxes.length} ${f.boxes.length > 1 ? 'cells' : 'cell'}, ${f.read} shops` }, { name: 'Right for 100 readers', value: `${v.right} of 100`, tone: v.right === 100 ? 'ok' : v.right < 90 ? 'bad' : 'warn' }, { name: 'Shops read per search', value: `${num(v.avg)}, at worst ${v.worst}` }, { name: 'What you keep', value: hash(c) ? '1 column' : `${num(boxes(s, c))} boxes` }]
  },
  missions: {
    explore: {
      title: 'Give a place a name', say: 'There are 400 collection points on this map. A geohash turns a position into letters, and **shops in the same cell share the same first letters**. Change the length and move the reader.',
      setup: { cfg: { len: 3, px: 44, py: 42 } },
      tasks: [{ text: 'Get the reader’s cell down to fewer than 25 shops', done: h => hash(h.c) && here({ ...h.s, open: [] }, { ...h.c, around: false, widen: false }).read < 25 }, { text: 'Move the reader until the name starts with u', done: h => h.c.px > MW / 2 }, { text: 'Read a neighbouring cell by clicking its name', done: h => h.used('read') > 0 }],
      hints: ['A longer name means a smaller cell.', 'The line down the middle of the map is the Greenwich meridian. Names to the west start with g, and to the east with u.', 'Set 5 letters, move the reader to 50 km from the west edge, then click one of the names in the small grid.'],
      learned: 'Each bit halves the map, taking turns between east–west and north–south. Five bits make a letter. Cutting letters off the end gives a bigger cell that contains the first.',
      solve: [['set', { len: 4 }], ['set', { len: 5 }], ['set', { px: 50 }], ['do', 'read', 'gcpuz'], ['do', 'read', 'gcpvp']],
    },
    simulate: {
      title: 'Pick one cell size for everyone', say: 'The search reads the reader’s cell and the eight around it. Small cells are cheap but may be empty. Big ones are safe but full. **Find a length that suits 100 readers**, then let the city grow.',
      setup: { cfg: { len: 4, around: true } },
      tasks: [{ text: 'Find a length that leaves more than 30 readers with a wrong answer or none', done: h => hash(h.c) && survey(h.s.n, h.c).right < 70 }, { text: 'Be right for 90 readers with under 50 shops read on average', done: h => { const v = survey(h.s.n, h.c); return hash(h.c) && v.right >= 90 && v.avg < 50 } }, { text: 'Open the 200 city shops, then do it again', done: h => { const v = survey(h.s.n, h.c); return hash(h.c) && h.s.n === 600 && v.right >= 90 && v.avg < 50 } }],
      hints: ['Try all four lengths and watch two numbers: how many readers got the right shop, and how many shops were read.', 'Five letters works until the city grows. Then its cells are too full, and six letters leaves the countryside with nothing.', 'Use six letters, and turn on Drop a letter until the answer is certain. Only the readers who need bigger cells pay for them.'],
      learned: 'A geohash cell has a fixed size, and shops don’t spread evenly. A size that suits the city finds nothing in the country. Starting small and widening helps on average, but look at the worst search.',
      solve: [['set', { len: 6 }], ['set', { len: 5 }], ['do', 'city'], ['set', { len: 6 }], ['set', { widen: true }]],
    },
    break: {
      title: 'Send a reader to the wrong shop', say: 'Theo’s first version reads one cell: every shop whose name starts with the same letters. It passed his test, because he tested it from the office. **Find readers it fails.**',
      setup: { cfg: { len: 4, px: 43, py: 42 } },
      tasks: [{ text: 'Find a reader who’s sent to the wrong shop', done: h => hash(h.c) && !h.c.around && here(h.s, h.c).best >= 0 && lost(h.s, h.c) }, { text: 'Find a reader who’s told there’s nothing nearby', done: h => hash(h.c) && here(h.s, h.c).best < 0 }, { text: 'Read all nine cells and still give a wrong answer, or none', done: h => hash(h.c) && h.c.around && !h.c.widen && lost(h.s, h.c) }],
      hints: ['A reader close to the edge of a cell may have a nearer shop across the line. Try just beside the meridian, at 48 km from the west.', 'Smaller cells are emptier. Use five or six letters and move away from the city.', 'Six letters, eight neighbours, and a reader far from the city: nine cells of 760 by 610 metres don’t reach far.'],
      learned: 'Two places on either side of a cell edge can be metres apart and have **names with nothing in common**. Same letters means near. Different letters tells you nothing.',
      solve: [['set', { px: 48.5 }], ['set', { py: 60 }], ['set', { len: 6 }], ['set', { around: true }]],
    },
    fix: {
      title: 'Be right everywhere, and cheap in the city', say: 'The city now has 200 more shops. Make every reader’s answer right. Then get the **busiest search** down: a phone app calls this on every map drag.',
      setup: { cfg: { len: 5, around: true, px: 41, py: 40, bucket: 5 }, script: [['do', 'city']] },
      tasks: [{ text: 'Be right for all 100 readers', done: h => survey(h.s.n, h.c).right === 100 }, { text: 'Never read more than 60 shops, and stay right', done: h => { const v = survey(h.s.n, h.c); return v.right === 100 && v.worst <= 60 } }, { text: 'Do that with fewer than 150 boxes in memory', done: h => { const v = survey(h.s.n, h.c); return h.c.index === 'tree' && v.right === 100 && v.worst <= 60 && boxes(h.s, h.c) < 150 } }],
      hints: ['Dropping a letter until the answer is certain makes every answer right. Look at the worst search.', 'Dropping a letter makes the cell 32 times bigger, and beside the city that is hundreds of shops. A quadtree cuts only where it’s crowded.', 'Switch to the quadtree. If it keeps too many boxes, let each one hold more: try 20.'],
      learned: 'A quadtree lets the shops decide the size of the boxes: tiny in the city, huge in the fields. So every search reads about the same amount. The price is a structure you have to build, hold in memory and keep up to date.',
      solve: [['set', { widen: true }], ['set', { index: 'tree' }], ['set', { bucket: 20 }]],
    },
  },
  prove: {
    title: 'Choose the index for the phone app', say: 'The shop has 600 collection points and most are in one city. The tests ask for the nearest one from 300 places, and count what each search reads. Memory allows for **150 boxes**.',
    start: { len: 5 }, hints: ['Being right for everyone comes first. What makes an answer certain?', 'Look at the worst search, not the average.', 'If you use a quadtree, small boxes cost memory and large ones cost reading.'],
    checks: c => {
      const V = [11, 12, 13].map(k => survey(600, c, k)), right = V.reduce((a, v) => a + v.right, 0), worst = Math.max(...V.map(v => v.worst)), n = V.reduce((a, v) => a + v.cells, 0) / 3, kept = hash(c) ? 0 : nodes(tree(600, c.bucket))
      return [
        { name: 'The nearest shop', pass: right === 300, got: `Right from ${right} of 300 places`, want: 'all 300' },
        { name: 'The busiest search', pass: worst <= 70, got: `Read ${worst} shops`, want: '70 at most' },
        { name: 'Cells read', pass: n <= 6, got: `${num(n, 1)} a search on average`, want: '6 at most' },
        { name: 'Memory', pass: kept <= 150, got: kept ? `${num(kept)} boxes` : 'No boxes, one indexed column', want: '150 boxes at most' },
      ]
    },
    answer: { index: 'tree', bucket: 20 }, wrong: [{ len: 5, around: true }, { len: 6, around: true, widen: true }, { len: 4, around: true }, { index: 'tree', bucket: 3 }, { index: 'tree', bucket: 60 }],
    questions: [
      { kind: 'number', ask: 'A geohash of 5 letters names a cell. How many cells of 6 letters fit inside it?', unit: 'cells', answer: 32, within: 0, right: 'Right. A letter is 5 bits, each bit halves the area, and 2⁵ is 32.', wrong: 'One letter is five bits, and each bit cuts the cell in half.' },
      { kind: 'choice', ask: 'Two cafés have the geohashes gcpuzz and u10hbp. What do you know about the distance between them?', options: [{ text: 'They’re far apart, because no letters match', why: 'The letters split at the meridian. These two cells almost touch.' }, { text: 'They’re within 5 km, because both have six letters', why: 'The length gives the size of each cell. It says nothing about how far apart they are.' }, { text: 'Nothing, until you compare positions or neighbours', right: true, why: 'Yes. Shared letters mean near, but different letters can be either side of one line.' }] },
      { kind: 'choice', ask: 'A courier app tracks 50,000 vans, each sending a new position every four seconds. Which index suits it best?', options: [{ text: 'A geohash cell per van, updated in a key-value store', right: true, why: 'Yes. A move is one small write, and most moves stay in the same cell. A tree would keep cutting and joining boxes.' }, { text: 'A quadtree, rebuilt after each update', why: 'That’s over 12,000 rebuilds a second. Trees suit places that rarely move.' }, { text: 'No index: compare with every van', why: 'Each search would measure 50,000 distances, and there are many searches.' }] },
      { kind: 'order', ask: 'Put a safe “nearest shop” search by geohash in order.', items: ['Work out the reader’s cell', 'Read that cell and its eight neighbours', 'Measure the real distance to each shop found', 'If something closer could be outside, drop a letter and search again'], right: 'Right. The letters only choose what to read. The distance decides.', wrong: 'The letters narrow down what to read. Distances come after that, and widening comes last.' },
    ],
    model: 'We keep the 600 collection points in a quadtree, cut when a box holds more than 20. A search opens the closest box first and stops when no other box could hold a closer shop, so the answer is always right.\n\nA search reads about 16 shops in the city and in the fields. **What it costs:** each server builds the tree at start-up and rebuilds it when a shop opens, which is a few times a week.\n\nWe also store a geohash with each shop. If we ever track moving vans, we’ll use that instead, because one move is one small write.',
    checklist: ['Says how it knows the answer is really the nearest', 'Gives the worst search, not only the average', 'Says what happens where shops are crowded and where they’re rare', 'Names the cost of keeping the index up to date'],
    compare: { head: ['Index', 'Good for', 'Watch out for'], rows: [['Geohash column', 'An ordinary database; places that move', 'Cell edges; one size for city and country'], ['Geohash, nine cells, widening', 'Right answers with no new structure', 'Expensive searches beside a crowd'], ['Quadtree', 'Very uneven places that rarely move', 'Held in memory, and must be kept up to date'], ['Every shop, no index', 'A few hundred places', 'Work grows with every shop']] },
  },
}
export default lab
