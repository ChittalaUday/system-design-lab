import type { Scene } from '../../scene/types.ts'
export const scenes: Record<string, Scene> = {
  twice: {
    h: 440, caption: 'Both saved, and both were told it worked. The second save put back a file without Mara’s order.',
    nodes: [{ id: 'm', kind: 'user', x: 100, y: 80, name: 'Mara', sub: 'saves at 9:02' }, { id: 't', kind: 'user', x: 100, y: 330, name: 'Theo', sub: 'saves at 9:03' }, { id: 'f', kind: 'doc', x: 330, y: 205, name: 'orders.xlsx', tone: 'bad' }],
    links: [{ from: 'm', to: 'f', arrow: true, label: 'adds 1043' }, { from: 't', to: 'f', arrow: true, tone: 'bad', label: 'writes it all' }],
    tables: [{ id: 'a', x: 455, y: 60, w: 220, title: 'At 9:02', cols: ['No', 'Book'], rows: [[1041, 'Fog'], [1042, 'Nine Rivers'], [1043, 'Salt Orchard']], marks: { '2': 'ok' } }, { id: 'b', x: 455, y: 255, w: 220, title: 'At 9:03', cols: ['No', 'Book'], rows: [[1041, 'Fog'], [1042, 'Nine Rivers'], [1043, 'Fog']], marks: { '2': 'bad' } }],
  },
  words: {
    caption: 'Two tables that agree with each other. Each row of Orders points at a row of Books.',
    tables: [{ id: 'b', x: 60, y: 70, w: 270, title: 'Books, a table', cols: ['id', 'title', 'stock'], rows: [[1, 'Salt Orchard', 40], [2, 'Fog', 12], [3, 'Nine Rivers', 9]], marks: { '1': 'info' } }, { id: 'o', x: 380, y: 70, w: 290, title: 'Orders, another table', cols: ['no', 'book_id', 'copies'], rows: [[1041, 2, 1], [1042, 3, 2], [1043, 1, 1]], marks: { '0,1': 'info' } }],
    texts: [{ id: 'r', x: 60, y: 215, t: 'Blue on the left: one row, one book.', size: 'md' }, { id: 'c', x: 380, y: 215, t: 'Blue on the right: it names book 2.', size: 'md' }, { id: 's', x: 60, y: 260, t: 'The schema: which tables, which columns, which kinds of value, what must match.', size: 'md' }],
  },
  door: {
    caption: 'The same four slips. The file takes them all, and the schema refuses each for a reason.',
    tables: [{ id: 't', x: 40, y: 100, w: 640, cols: ['Somebody types', 'The file', 'The database'], rows: [['copies: “two”', 'keeps it', 'refused: not an integer'], ['order 1042, again', 'keeps it', 'refused: number already used'], ['a book called “Fgo”', 'keeps it', 'refused: no such book'], ['copies: 0', 'keeps it', 'refused: must be over 0']], marks: { '0,1': 'bad', '1,1': 'bad', '2,1': 'bad', '3,1': 'bad', '0,2': 'ok', '1,2': 'ok', '2,2': 'ok', '3,2': 'ok' } }],
  },
  together: {
    caption: 'Theo’s save says which version he read. It isn’t the latest any more, so he reads again.',
    lanes: [{ id: 'l', x: 40, y: 25, w: 640, h: 410, span: 10, actors: ['Mara', 'Database', 'Theo'], msgs: [
      { from: 0, to: 1, t0: 0.2, t1: 0.8, label: 'read Fog' }, { from: 2, to: 1, t0: 0.5, t1: 1.1, label: 'read Fog' }, { from: 1, to: 0, t0: 1.2, t1: 1.8, label: '12, version 7' }, { from: 1, to: 2, t0: 1.5, t1: 2.1, label: '12, version 7' },
      { from: 0, to: 1, t0: 3, t1: 3.7, label: 'sell 1, if still 7', tone: 'ok' }, { from: 1, to: 0, t0: 3.9, t1: 4.5, label: 'saved', tone: 'ok' }, { from: 2, to: 1, t0: 4.8, t1: 5.5, label: 'sell 1, if still 7', tone: 'warn' }, { from: 1, to: 2, t0: 5.7, t1: 6.3, label: 'no, it’s 8 now', tone: 'bad' },
      { from: 2, to: 1, t0: 7.4, t1: 8.1, label: 'sell 1, if still 8', tone: 'ok' }, { from: 1, to: 2, t0: 8.4, t1: 9.1, label: 'saved, 10 left', tone: 'ok' }], bars: [{ actor: 2, t0: 6.4, t1: 7.3, tone: 'warn', label: 'reads it again' }] }],
  },
  log: {
    caption: 'The change goes to the log first. After a power cut, the database reads the log and finishes the job.',
    nodes: [{ id: 'c', kind: 'user', x: 90, y: 210, name: 'Mara', sub: 'one order' }, { id: 'd', kind: 'db', x: 310, y: 210, name: 'Database' }, { id: 'l', kind: 'doc', x: 590, y: 90, name: 'Log', sub: 'both changes, together', tone: 'ok' }, { id: 't', kind: 'disk', x: 590, y: 330, name: 'Tables', sub: 'order yes, stock not yet', tone: 'warn' }],
    links: [{ from: 'c', to: 'd', arrow: true }, { from: 'd', to: 'l', arrow: true, tone: 'ok', label: '1. write and flush' }, { from: 'd', to: 't', arrow: true, tone: 'warn', label: '2. later' }, { from: 'l', to: 't', dash: true, arrow: true, label: 'replay after a crash' }],
  },
  parts: {
    h: 500, caption: 'What a question passes through. The temp’s request stops at the first door.',
    zones: [{ id: 'z', x: 200, y: 15, w: 505, h: 470, name: 'The DBMS' }],
    nodes: [{ id: 'q', kind: 'laptop', x: 95, y: 130, name: 'A clerk’s SQL' }, { id: 't', kind: 'user', x: 95, y: 360, name: 'The temp', tone: 'bad', sub: 'wants addresses' }, { id: 'a', kind: 'lock', x: 285, y: 240, name: 'Access control', tone: 'info' }, { id: 'p', kind: 'box', x: 460, y: 110, name: 'Planner', sub: 'finds a cheap way' }, { id: 'e', kind: 'server', x: 625, y: 110, name: 'Executor', sub: 'does the work' }, { id: 'c', kind: 'users', x: 460, y: 390, name: 'Transactions', sub: 'keeps people apart' }, { id: 's', kind: 'db', x: 625, y: 390, name: 'Storage engine', sub: 'pages and the log' }],
    links: [{ from: 'q', to: 'a', flow: 1 }, { from: 't', to: 'a', cut: true }, { from: 'a', to: 'p', flow: 1 }, { from: 'p', to: 'e', flow: 1 }, { from: 'e', to: 's', flow: 1 }, { from: 's', to: 'c' }],
  },
  kinds: {
    caption: 'All of these are databases. They differ in the shape of the data and the questions they answer well.',
    tables: [{ id: 't', x: 40, y: 90, w: 640, cols: ['Kind', 'Shape of the data', 'Good at', 'Examples'], rows: [['Relational', 'tables that refer to each other', 'orders, money', 'PostgreSQL, MySQL'], ['Document', 'nested records', 'whole things at once', 'MongoDB'], ['Key-value', 'a key and its value', 'baskets, sessions', 'Redis, DynamoDB'], ['Wide-column', 'rows with many columns', 'heavy writing', 'Cassandra'], ['Graph', 'things and their links', 'who knows whom', 'Neo4j'], ['Time series', 'values with a time', 'measurements', 'InfluxDB']], marks: { '0': 'info' } }],
  },
}
