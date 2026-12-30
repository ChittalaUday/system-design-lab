import type { SCell, Scene } from '../../scene/types.ts'

// How many free vans stand in each cell, seen from above. The reader is in column 5, row 3.
const VANS = [0, 1, 0, 0, 2, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 2, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0]
const cell = (n: number, i: number): SCell => {
  const c = i % 9, r = Math.floor(i / 9), t = n ? String(n) : ''
  return c === 4 && r === 2 ? { t: 'you', tone: 'ok', solid: true } : Math.abs(c - 4) < 2 && Math.abs(r - 2) < 2 ? { t, tone: 'info' } : { t, tone: 'dim' }
}

export const scenes: Record<string, Scene> = {
  promise: {
    caption: 'Two servers looked at the same map in the same second. Both saw van 12, and it was free.',
    nodes: [{ id: 'a', kind: 'user', x: 100, y: 110, name: 'Reader A', sub: 'van 12, 7 minutes', tone: 'ok' }, { id: 'b', kind: 'user', x: 100, y: 340, name: 'Reader B', sub: 'van 12, 6 minutes', tone: 'bad' }, { id: 's', kind: 'server', x: 360, y: 110, name: 'Matching 1' }, { id: 't', kind: 'server', x: 360, y: 340, name: 'Matching 2' }, { id: 'v', kind: 'van', x: 610, y: 225, name: 'Van 12', sub: 'free, says the map', tone: 'warn' }],
    links: [{ from: 'a', to: 's', flow: 0.5, label: 'asks' }, { from: 'b', to: 't', flow: 0.5, label: 'asks' }, { from: 's', to: 'v', tone: 'ok', arrow: true, label: 'promised' }, { from: 't', to: 'v', tone: 'bad', arrow: true, label: 'promised' }],
  },
  needs: {
    h: 490,
    caption: 'The trips are few. The positions and the open maps are what fill the machines.',
    tables: [
      { id: 'f', x: 30, y: 45, w: 290, title: 'It has to', cols: ['Who', 'can'], rows: [['Reader', 'ask, cancel, rate'], ['Reader', 'watch the van'], ['Driver', 'say yes or no'], ['Driver', 'start and end a trip'], ['Shop', 'take the money']] },
      { id: 's', x: 345, y: 45, w: 345, title: 'The sums', cols: ['', 'per second', 'from'], rows: [['Trips', '1.7', '144,000 a day'], ['Positions', '800', '8,000 vans / 10 s'], ['Map searches', '3,400', '17,000 phones / 5 s'], ['Bandwidth', '27 Mbit', '3,400 x 1 KB'], ['Trips kept', '', '53 GB a year']], marks: { '1': 'info', '2': 'warn' } },
      { id: 'c', x: 30, y: 245, w: 660, title: 'The calls', cols: ['Call', 'Who', 'What it does'], rows: [['POST /trips', 'reader', 'ask for a van; answers with a trip number'], ['POST /trips/7/cancel', 'reader', 'give the van back'], ['POST /trips/7/accept', 'driver', 'or /deny, within 20 seconds'], ['POST /trips/7/start', 'driver', 'the book is on board'], ['POST /trips/7/end', 'driver', 'delivered: now charge the card'], ['POST /trips/7/rating', 'reader', 'one to five'], ['PUT /vans/12/position', 'van', 'every 10 seconds']] }],
  },
  cells: {
    caption: 'Nine cells opened, four vans found. The other 45 cells, and the vans in them, were never touched.',
    grids: [{ id: 'g', x: 30, y: 65, cols: 9, size: 48, title: 'Free vans in cells of 2 km', cells: VANS.map(cell) }],
    tables: [{ id: 't', x: 490, y: 65, w: 200, title: 'What the service keeps', cols: ['cell', 'vans'], rows: [['3,1', '31'], ['5,1', '12'], ['3,2', ''], ['4,2', ''], ['5,2', ''], ['3,3', ''], ['4,3', '7, 40'], ['5,3', '']], marks: { '0': 'info', '1': 'info', '6': 'info' } }],
    texts: [{ id: 'a', x: 30, y: 385, t: 'Fewer than three vans? Open the next ring of cells.', size: 'md' }],
  },
  facts: {
    h: 480,
    caption: 'The first table may vanish and be whole again in ten seconds. The others are money and promises.',
    zones: [{ id: 'm', x: 14, y: 14, w: 692, h: 146, name: 'In memory', tone: 'info' }, { id: 'd', x: 14, y: 176, w: 692, h: 290, name: 'In the database, split by city' }],
    tables: [
      { id: 'p', x: 34, y: 70, w: 400, title: 'positions, newest only', cols: ['van', 'cell', 'x, y', 'at'], rows: [['12', '5,1', '11.3, 3.9', '21:40:07'], ['31', '3,1', '7.8, 2.6', '21:40:03']] },
      { id: 'v', x: 34, y: 235, w: 652, title: 'vans', cols: ['id', 'city', 'driver', 'trip', 'claimed until'], rows: [['12', 'leeds', '88', '7', '21:40:28'], ['31', 'leeds', '19', '', '21:02:11']], marks: { '0,4': 'warn' } },
      { id: 't', x: 34, y: 350, w: 652, title: 'trips', cols: ['id', 'city', 'reader', 'van', 'state', 'price', 'stars'], rows: [['6', 'leeds', '52', '31', 'delivered', '£4.50', '5'], ['7', 'leeds', '40', '12', 'offered', '£4.50', '']] }],
    texts: [{ id: 'a', x: 460, y: 85, t: 'Older positions go to files:\n1.4 GB a day, for disputes\nand for planning', size: 'sm' }],
  },
  claim: {
    caption: 'Both ask within a few milliseconds. The database takes them one at a time, so one of them is told no.',
    lanes: [{ id: 'l', x: 30, y: 30, w: 660, h: 390, actors: ['Matching 1', 'vans table', 'Matching 2'], span: 100, msgs: [
      { from: 0, to: 1, t0: 8, t1: 24, label: 'claim 12 if free', tone: 'info' }, { from: 2, to: 1, t0: 14, t1: 34, label: 'claim 12 if free', tone: 'info' },
      { from: 1, to: 0, t0: 38, t1: 52, label: '1 row: yours', tone: 'ok' }, { from: 1, to: 2, t0: 44, t1: 58, label: '0 rows: taken', tone: 'bad' },
      { from: 2, to: 1, t0: 66, t1: 78, label: 'claim 31 if free', tone: 'info' }, { from: 1, to: 2, t0: 82, t1: 94, label: '1 row: yours', tone: 'ok' }], bars: [{ actor: 1, t0: 24, t1: 98, tone: 'warn' }] }],
  },
  batch: {
    caption: 'The same two vans and the same two readers on one road. Waiting a few seconds saves four kilometres.',
    nodes: [110, 330].flatMap((y, r) => [{ id: 'a' + r, kind: 'van' as const, x: 90, y, name: 'Van 31' }, { id: 'p' + r, kind: 'user' as const, x: 315, y, name: 'Reader A' }, { id: 'b' + r, kind: 'van' as const, x: 465, y, name: 'Van 12' }, { id: 'q' + r, kind: 'user' as const, x: 615, y, name: 'Reader B' }]),
    links: [{ from: 'b0', to: 'p0', arrow: true, tone: 'info', label: '2 km' }, { from: 'a0', to: 'q0', arrow: true, tone: 'bad', label: '7 km', bend: 170 }, { from: 'a1', to: 'p1', arrow: true, tone: 'ok', label: '3 km' }, { from: 'b1', to: 'q1', arrow: true, tone: 'ok', label: '2 km' }],
    texts: [{ id: 't0', x: 30, y: 40, t: 'Reader A asks first and gets the nearest van: 2 + 7 = 9 km', size: 'md' }, { id: 't1', x: 30, y: 265, t: 'Wait for both, then match: 3 + 2 = 5 km', size: 'md' }],
  },
  whole: {
    h: 480,
    caption: 'Positions take the top road and never touch the database. Trips take the middle one.',
    nodes: [
      { id: 'v', kind: 'van', x: 80, y: 80, name: '8,000 vans' }, { id: 'l', kind: 'server', x: 360, y: 80, name: 'Location', sub: 'cells, in memory', tone: 'info' }, { id: 'f', kind: 'disk', x: 620, y: 80, name: 'Old positions' },
      { id: 'r', kind: 'users', x: 80, y: 235, name: 'Readers' }, { id: 'g', kind: 'lb', x: 210, y: 235, name: 'Gateway' }, { id: 'm', kind: 'server', x: 360, y: 235, name: 'Matching', sub: 'two for each city' }, { id: 'd', kind: 'db', x: 620, y: 235, name: 'Trips and vans', sub: 'one part per city' },
      { id: 'n', kind: 'server', x: 80, y: 400, name: 'Messages', sub: 'to phones' }, { id: 'q', kind: 'queue', x: 360, y: 400, name: 'Trip events', sub: 'also for the figures', stack: 3 }, { id: 'p', kind: 'key', x: 620, y: 400, name: 'Payments', sub: 'once per trip' },
    ],
    links: [{ from: 'v', to: 'l', flow: 2.5, tone: 'info', label: '800 a second' }, { from: 'l', to: 'f', flow: 0.5, dash: true }, { from: 'r', to: 'g', flow: 0.5 }, { from: 'g', to: 'm', flow: 0.5 }, { from: 'l', to: 'm', flow: 0.5, label: 'who is near?' }, { from: 'm', to: 'd', flow: 0.5, label: 'claim', tone: 'warn' }, { from: 'm', to: 'q', flow: 0.4 }, { from: 'q', to: 'p', flow: 0.4 }, { from: 'q', to: 'n', flow: 0.4 }, { from: 'n', to: 'r', flow: 0.4 }],
  },
  shop: {
    caption: 'Everything in the bottom row is there so that the top row can stay this short.',
    nodes: [{ id: 'b', kind: 'book', x: 130, y: 140, name: 'The Salt Orchard', sub: '£9.99' }, { id: 's', kind: 'shop', x: 360, y: 140, name: 'Inkwell', tone: 'ok' }, { id: 'r', kind: 'user', x: 590, y: 140, name: 'A reader' },
      ...(['lb', 'server', 'cache', 'db', 'queue', 'disk', 'van'] as const).map((kind, i) => ({ id: 'k' + i, kind, x: 75 + i * 95, y: 350, name: '', tone: 'dim' as const }))],
    links: [{ from: 'b', to: 's', flow: 0.5 }, { from: 's', to: 'r', flow: 0.5, tone: 'ok' }],
  },
}
