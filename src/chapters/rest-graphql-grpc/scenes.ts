import type { Scene } from '../../scene/types.ts'
const JSONLINE = '{"id":1001,"shelf":"B-10-1","stock":3,"weight":210}'
const BYTES = ['08', 'e9', '07', '4a', '06', '42', '2d', '31', '30', '2d', '31', '50', '03', '58', 'd2', '01'], KEY = [0, 3, 4, 11, 13]
export const scenes: Record<string, Scene> = {
  slices: {
    caption: 'One record of a book, about 460 bytes, sent to three clients who each want a different corner of it.',
    nodes: [{ id: 'b', kind: 'book', x: 110, y: 220, name: 'One book', sub: '13 fields' }, { id: 'a', kind: 'server', x: 320, y: 220, name: 'Book API', sub: 'sends all of it' }, { id: 'p', kind: 'phone', x: 610, y: 80, name: 'App', sub: 'wants 4 fields', tone: 'warn' }, { id: 'q', kind: 'laptop', x: 610, y: 220, name: 'Partners', sub: 'want most of it' }, { id: 'w', kind: 'van', x: 610, y: 365, name: 'Warehouse', sub: 'wants 3 numbers', tone: 'warn' }],
    links: [{ from: 'b', to: 'a' }, { from: 'a', to: 'p', flow: 2, label: 'everything' }, { from: 'a', to: 'q', flow: 1 }, { from: 'a', to: 'w', flow: 3, label: 'everything' }],
  },
  rest: {
    caption: 'Things have addresses, and a few standard verbs act on them. Everything on the web already knows how this works.',
    tables: [{ id: 't', x: 50, y: 90, w: 620, title: 'A few of the shop’s addresses', cols: ['Verb', 'Address', 'Meaning', 'Send twice?'], rows: [['GET', '/books/1001', 'read one book', 'harmless, can be cached'], ['GET', '/authors/1/books', 'read a list', 'harmless, can be cached'], ['POST', '/orders', 'place an order', 'makes two orders'], ['PUT', '/basket', 'replace the basket', 'same result'], ['DELETE', '/basket/items/3', 'remove an item', 'same result']], marks: { '2': 'warn' } }],
    texts: [{ id: 'a', x: 50, y: 262, t: 'Each request carries all the server needs to answer it.', size: 'md' }, { id: 'b', x: 50, y: 286, t: 'So any server can take it, and nobody has to remember the last one.', size: 'md' }],
  },
  much: {
    caption: 'Twenty books for the app’s home screen, counted from real messages. Half of what arrives is never shown.',
    bars: [{ id: 'a', x: 60, y: 80, w: 600, title: 'Plain REST: 33 requests, 2 trips, 15,668 bytes', max: 8000, items: [{ name: 'Shown on the screen', v: 968, text: '968 bytes', tone: 'ok' }, { name: 'Thrown away', v: 7863, text: '7,863 bytes', tone: 'warn' }, { name: 'Field names, brackets', v: 3537, text: '3,537 bytes', tone: 'plain' }, { name: 'Headers', v: 3300, text: '3,300 bytes', tone: 'plain' }] }, { id: 'b', x: 60, y: 260, w: 600, title: 'An answer made for this screen: 1 request, 1 trip, 2,051 bytes', max: 8000, items: [{ name: 'Shown on the screen', v: 1050, text: '1,050 bytes', tone: 'ok' }, { name: 'Field names, brackets', v: 901, text: '901 bytes', tone: 'plain' }, { name: 'Headers', v: 100, text: '100 bytes', tone: 'plain' }] }],
  },
  query: {
    caption: 'The question and the answer have the same shape. A new screen needs a new question, and no change to the server.',
    texts: [{ id: 'q', x: 60, y: 110, mono: true, size: 'md', t: '{\n\u00a0\u00a0books(limit: 1) {\n\u00a0\u00a0\u00a0\u00a0title\n\u00a0\u00a0\u00a0\u00a0price\n\u00a0\u00a0\u00a0\u00a0author {\n\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0name\n\u00a0\u00a0\u00a0\u00a0}\n\u00a0\u00a0}\n}' }, { id: 'a', x: 370, y: 110, mono: true, size: 'md', t: '{ "data": {\n\u00a0\u00a0"books": [{\n\u00a0\u00a0\u00a0\u00a0"title": "The Salt Orchard",\n\u00a0\u00a0\u00a0\u00a0"price": 999,\n\u00a0\u00a0\u00a0\u00a0"author": {\n\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0"name": "Author 1"\n\u00a0\u00a0\u00a0\u00a0}\n\u00a0\u00a0}]\n}}' }, { id: 'h1', x: 60, y: 70, t: 'The app asks', size: 'lg' }, { id: 'h2', x: 370, y: 70, t: 'The server answers', size: 'lg' }],
  },
  loop: {
    caption: 'One tidy request outside. Inside, each book looks up its own author, and then its own stars.',
    lanes: [{ id: 'l', x: 50, y: 26, w: 620, h: 270, span: 10, actors: ['App', 'GraphQL', 'Database'], msgs: [{ from: 0, to: 1, t0: 0.3, t1: 1.2, label: '50 books, please', tone: 'info' }, { from: 1, to: 2, t0: 1.5, t1: 2.1, label: 'the list' }, { from: 1, to: 2, t0: 3, t1: 3.6, label: 'author 1', tone: 'warn' }, { from: 1, to: 2, t0: 4.2, t1: 4.8, label: 'author 6', tone: 'warn' }, { from: 1, to: 2, t0: 5.4, t1: 6, label: 'author 11', tone: 'warn' }, { from: 1, to: 2, t0: 6.6, t1: 7.2, label: '97 more ...', tone: 'bad' }, { from: 1, to: 0, t0: 8.4, t1: 9.3, label: 'one answer', tone: 'ok' }] }],
    bars: [{ id: 'b', x: 80, y: 345, w: 560, title: 'Database queries for one request', items: [{ name: 'One at a time', v: 101, tone: 'bad' }, { name: 'Batched', v: 3, tone: 'ok' }] }],
  },
  bytes: {
    caption: `The same three facts about one book. JSON takes ${JSONLINE.length} bytes and gRPC’s format takes ${BYTES.length}, because numbers stand in for the names.`,
    texts: [{ id: 'j', x: 60, y: 90, t: `JSON, ${JSONLINE.length} bytes`, size: 'lg' }, { id: 'k', x: 60, y: 122, t: JSONLINE, mono: true, size: 'md' }, { id: 'p', x: 60, y: 200, t: `Protocol Buffers, ${BYTES.length} bytes`, size: 'lg' }, { id: 'x', x: 60, y: 300, t: 'Blue says which field comes next, and how long it is. The rest is the value.' }],
    grids: [{ id: 'g', x: 60, y: 225, cols: 16, wide: 37, size: 36, cells: BYTES.map((t, i) => ({ t, tone: KEY.includes(i) ? 'info' as const : 'plain' as const })) }],
    tables: [{ id: 't', x: 60, y: 325, w: 592, cols: ['Bytes', 'Field number', 'Name in the shared file', 'Value'], rows: [['4a 06 42 2d ...', 9, 'shelf', 'B-10-1'], ['50 03', 10, 'stock', 3], ['58 d2 01', 11, 'weight', 210]] }],
  },
  change: {
    caption: '“price” was a number and becomes an object with a currency. This is what last year’s app shows on Monday morning.',
    tables: [{ id: 't', x: 40, y: 80, w: 640, title: 'Changing “price” itself', cols: ['Style', 'What the old code does', 'The reader sees'], rows: [['REST', 'divides an object by 100', '£NaN'], ['GraphQL', 'has its whole query refused', 'no books at all'], ['gRPC', 'skips what it can’t read, uses 0', '£0.00']], marks: { '0': 'bad', '1': 'bad', '2': 'bad' } }, { id: 'u', x: 40, y: 240, w: 640, title: 'Adding “money” beside “price”', cols: ['Style', 'What the old code does', 'The reader sees'], rows: [['REST', 'ignores a name it doesn’t know', '£9.99'], ['GraphQL', 'never asked for it, never gets it', '£9.99'], ['gRPC', 'skips a number it doesn’t know', '£9.99']], marks: { '0': 'ok', '1': 'ok', '2': 'ok' } }],
  },
  now: {
    caption: 'Three thin layers over one book service. Each client gets the style that suits what it cares about.',
    nodes: [{ id: 'p', kind: 'phone', x: 90, y: 80, name: 'App', sub: 'few trips' }, { id: 'q', kind: 'laptop', x: 90, y: 225, name: 'Partners', sub: 'easy to cache' }, { id: 'w', kind: 'van', x: 90, y: 370, name: 'Warehouse', sub: 'few bytes' }, { id: 'g', kind: 'lb', x: 360, y: 80, name: 'GraphQL', sub: 'batched' }, { id: 'r', kind: 'cache', x: 360, y: 225, name: 'REST', sub: 'cached' }, { id: 'h', kind: 'box', x: 360, y: 370, name: 'gRPC', sub: 'shared schema' }, { id: 's', kind: 'server', x: 620, y: 225, name: 'Book service', sub: 'one set of rules', tone: 'ok' }],
    links: [{ from: 'p', to: 'g', flow: 1 }, { from: 'q', to: 'r', flow: 1 }, { from: 'w', to: 'h', flow: 2 }, { from: 'g', to: 's', flow: 1 }, { from: 'r', to: 's', flow: 0.3 }, { from: 'h', to: 's', flow: 2 }],
  },
}
