import type { Scene } from '../../scene/types.ts'

// The numbers here follow the lab: 0.25 ms of work for a query and 0.02 ms for each order it reads; 1 ms a trip in production.
const trips = (n: number, ms: number) => +(n * ms).toFixed(0)
export const scenes: Record<string, Scene> = {
  sale: {
    caption: 'One visit to one page sends 101 questions to the database, one after another.',
    nodes: [{ id: 'u', kind: 'users', x: 90, y: 200, name: 'Readers', sub: '400 visits/s' }, { id: 'w', kind: 'server', x: 310, y: 200, name: 'Shop', sub: 'pages waiting', stack: 6, tone: 'warn' }, { id: 'd', kind: 'db', x: 610, y: 200, name: 'Orders database', sub: '40,400 queries/s', fill: 0.97, tone: 'bad' }],
    links: [{ from: 'u', to: 'w', flow: 1.6 }, { from: 'w', to: 'd', flow: 3, tone: 'bad', label: '101 for each page' }],
  },
  tables: {
    caption: 'Each fact lives in one place. The coloured columns point from one table to a row in another.',
    tables: [
      { id: 'r', x: 40, y: 50, title: 'readers', cols: ['id', 'name', 'town'], rows: [[7, 'A. Reader', 'Leeds'], [8, 'B. Reader', 'York']], marks: { '0,0': 'info' } },
      { id: 'o', x: 380, y: 50, title: 'orders', cols: ['id', 'reader_id', 'paid'], rows: [[501, 7, '£24.98'], [502, 7, '£9.99'], [503, 8, '£14.99']], marks: { '0,1': 'info', '1,1': 'info', '0,0': 'warn' } },
      { id: 'l', x: 380, y: 210, title: 'lines', cols: ['order_id', 'book_id', 'copies'], rows: [[501, 12, 1], [501, 31, 1], [502, 31, 1], [503, 12, 1]], marks: { '0,0': 'warn', '1,0': 'warn', '1,1': 'ok', '2,1': 'ok' } },
      { id: 'b', x: 40, y: 210, title: 'books', cols: ['id', 'title', 'price'], rows: [[12, 'The Salt Orchard', '£14.99'], [31, 'Nine Small Rivers', '£9.99']], marks: { '1,0': 'ok' } },
    ],
    texts: [{ id: 't', x: 40, y: 380, t: 'Reader 7 has orders 501 and 502. Order 501 has two books.', size: 'md' }],
  },
  loop: {
    caption: 'The page asks for the list, then for each item. It waits for every answer before it asks again.',
    lanes: [{ id: 'l', x: 90, y: 20, w: 540, h: 410, span: 10, actors: ['Shop', 'Database'], msgs: [
      { from: 0, to: 1, t0: 0.2, t1: 0.9, label: 'orders of reader 7?', tone: 'info' }, { from: 1, to: 0, t0: 1.1, t1: 1.8, label: '100 orders' },
      { from: 0, to: 1, t0: 2.4, t1: 3.1, label: 'books in order 1?', tone: 'warn' }, { from: 1, to: 0, t0: 3.3, t1: 4, label: '2 books' },
      { from: 0, to: 1, t0: 4.5, t1: 5.2, label: 'books in order 2?', tone: 'warn' }, { from: 1, to: 0, t0: 5.4, t1: 6.1, label: '1 book' },
      { from: 0, to: 1, t0: 6.6, t1: 7.3, label: 'books in order 3?', tone: 'warn' }, { from: 1, to: 0, t0: 7.5, t1: 8.2, label: '3 books' }], bars: [{ actor: 0, t0: 8.6, t1: 9.8, tone: 'warn', label: 'and 97 more' }] }],
  },
  laptop: {
    caption: 'The same code in two places. On the laptop a trip is nearly free, so nothing looks wrong.',
    bars: [
      { id: 'one', x: 70, y: 80, w: 580, max: 120, title: '101 queries: time spent on trips', items: [{ name: 'On Theo’s laptop, 0.05 ms a trip', v: trips(101, 0.05), text: `${trips(101, 0.05)} ms` }, { name: 'In production, 1 ms a trip', v: trips(101, 1), text: `${trips(101, 1)} ms`, tone: 'bad' }] },
      { id: 'two', x: 70, y: 210, w: 580, max: 120, title: '2 queries: time spent on trips', items: [{ name: 'On Theo’s laptop, 0.05 ms a trip', v: trips(2, 0.05), text: '0.1 ms' }, { name: 'In production, 1 ms a trip', v: trips(2, 1), text: `${trips(2, 1)} ms`, tone: 'ok' }] },
    ],
    texts: [{ id: 't', x: 70, y: 320, t: 'Each page also holds its database connection for all of that time.', size: 'md' }],
  },
  batch: {
    caption: 'Two ways out. A second query for all the orders at once, or one join that repeats the order on each line.',
    tables: [
      { id: 'a', x: 40, y: 60, title: 'Query 1: orders', cols: ['id', 'paid'], rows: [[501, '£24.98'], [502, '£9.99']] },
      { id: 'b', x: 330, y: 60, title: 'Query 2: lines where order_id in (501, 502)', cols: ['order_id', 'title'], rows: [[501, 'The Salt Orchard'], [501, 'Nine Small Rivers'], [502, 'Nine Small Rivers']] },
      { id: 'j', x: 40, y: 250, w: 620, title: 'Or one join', cols: ['id', 'paid', 'title'], rows: [[501, '£24.98', 'The Salt Orchard'], [501, '£24.98', 'Nine Small Rivers'], [502, '£9.99', 'Nine Small Rivers']], marks: { '1,0': 'warn', '1,1': 'warn' } },
    ],
  },
  photo: {
    caption: 'The view is right at the moment of a refresh, and then falls behind until the next one.',
    plots: [{ id: 'p', x: 80, y: 60, w: 580, h: 200, title: 'How old the bestseller list is, in seconds', xlabel: 'time, seconds', xmax: 80, ymax: 24, series: [{ name: '', tone: 'info', pts: [[0, 0], [20, 20], [20, 0], [40, 20], [40, 0], [60, 20], [60, 0], [80, 20]] }] }],
    nodes: [{ id: 'd', kind: 'db', x: 180, y: 370, name: 'Order lines', sub: 'the truth' }, { id: 'v', kind: 'doc', x: 540, y: 370, name: 'Bestsellers', sub: 'a saved answer', tone: 'info' }],
    links: [{ from: 'd', to: 'v', arrow: true, dash: true, label: 'refresh every 20 s' }],
  },
  weigh: {
    caption: 'What you get from a relational database, and where it asks for something back.',
    tables: [
      { id: 'good', x: 40, y: 50, w: 640, title: 'What it does for you', cols: ['You get', 'Which means'], rows: [['Any question', 'Join and filter in ways nobody planned'], ['Rules that hold', 'Types, keys and checks apply to every program'], ['Transactions', 'A group of changes happens together, or not at all'], ['A shared language', 'SQL is much the same everywhere']], marks: { '0,0': 'ok', '1,0': 'ok', '2,0': 'ok', '3,0': 'ok' } },
      { id: 'cost', x: 40, y: 240, w: 640, title: 'What it asks for', cols: ['You give', 'Because'], rows: [['A schema first', 'Every row must fit it, old ones too'], ['One machine for writes', 'Splitting tables across several is real work'], ['Rows and columns', 'Nested data has to be taken apart and rebuilt'], ['Care with queries', 'It will run a costly one without complaint']], marks: { '0,0': 'warn', '1,0': 'warn', '2,0': 'warn', '3,0': 'warn' } },
    ],
  },
}
