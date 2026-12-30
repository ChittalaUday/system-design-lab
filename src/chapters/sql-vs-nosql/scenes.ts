import type { Scene } from '../../scene/types.ts'

export const scenes: Record<string, Scene> = {
  move: {
    caption: 'Theo’s plan: everything leaves the old database for the new one. Priya wants to know about each arrow.',
    nodes: [{ id: 's', kind: 'db', x: 100, y: 230, name: 'SQL server', sub: 'one machine' }, { id: 'n', kind: 'cloud', x: 620, y: 230, name: 'NoSQL cluster', sub: 'five machines', tone: 'info' }, ...['Clicks', 'Baskets', 'Reviews', 'Orders and stock'].map((name, i) => ({ id: 't' + i, kind: 'doc' as const, x: 360, y: 60 + i * 108, name, tone: i === 3 ? 'warn' as const : 'plain' as const }))],
    links: [0, 1, 2, 3].flatMap(i => [{ from: 's', to: 't' + i }, { from: 't' + i, to: 'n', arrow: true, dash: true, ...(i === 3 ? { label: 'and why?', tone: 'warn' as const } : {}) }]),
  },
  differ: {
    caption: 'Five differences. None of them is speed.',
    tables: [{ id: 't', x: 35, y: 70, w: 650, cols: ['', 'SQL', 'NoSQL'], rows: [['Storage', 'tables and rows', 'keys, documents, wide rows, graphs'], ['Schema', 'checked on every write', 'mostly up to the program that reads'], ['Queries', 'joins, any question', 'by key, or as planned'], ['Growth', 'a bigger machine first', 'more machines'], ['Reliability', 'transactions over any rows', 'one record safe, more costs extra']], marks: { '0,0': 'info', '1,0': 'info', '2,0': 'info', '3,0': 'info', '4,0': 'info' } }],
  },
  schema: {
    caption: 'Three reviews from three years. The database accepts them all, so the page has to understand them all.',
    tables: [
      { id: 'a', x: 60, y: 60, w: 580, title: 'NoSQL: whatever was written that year', cols: ['Written', 'Document'], rows: [['2023', '{ stars: 4 }'], ['2024', '{ rating: "4/5", text: "Lovely maps" }'], ['2025', '{ rating: 4, text: "…", photo: "p9.jpg" }']], marks: { '0,1': 'warn', '1,1': 'warn', '2,1': 'ok' } },
      { id: 'b', x: 60, y: 230, w: 580, title: 'SQL: every row was changed to fit', cols: ['id', 'rating', 'text', 'photo'], rows: [[1, 4, '', ''], [2, 4, 'Lovely maps', ''], [3, 4, '…', 'p9.jpg']], marks: { '0': 'ok', '1': 'ok', '2': 'ok' } },
    ],
  },
  growth: {
    caption: 'All writes go through one log on one server. Past that line, a bigger machine doesn’t help.',
    plots: [{ id: 'p', x: 80, y: 50, w: 570, h: 320, title: 'Writes a second as the shop grows', xlabel: 'size of the shop, times today', xmax: 100, ymax: 50000, series: [{ name: 'With clicks', tone: 'bad', pts: [[0, 0], [100, 45600]] }, { name: 'What one log can take', tone: 'plain', dash: true, pts: [[0, 20000], [100, 20000]] }, { name: 'Without clicks', tone: 'ok', pts: [[0, 0], [100, 5600]] }] }],
  },
  race: {
    caption: 'Both readers saw one copy left. Without a transaction, both of them bought it.',
    lanes: [{ id: 'l', x: 60, y: 24, w: 600, h: 400, span: 10, actors: ['Reader 7', 'Stock', 'Orders', 'Reader 9'], msgs: [
      { from: 0, to: 1, t0: 0.4, t1: 1.2, label: 'how many?' }, { from: 1, to: 0, t0: 1.5, t1: 2.3, label: '1 left', tone: 'info' },
      { from: 3, to: 1, t0: 1.8, t1: 3.2, label: 'how many?' }, { from: 1, to: 3, t0: 3.5, t1: 4.9, label: '1 left', tone: 'warn' },
      { from: 0, to: 1, t0: 4, t1: 4.8, label: 'take one' }, { from: 0, to: 2, t0: 5.4, t1: 6.8, label: 'save order', tone: 'ok' },
      { from: 3, to: 1, t0: 6.6, t1: 8, label: 'take one', tone: 'bad' }, { from: 3, to: 2, t0: 8.4, t1: 9.2, label: 'save order', tone: 'bad' }] }],
  },
  choose: {
    caption: 'Clicks go, because one server’s log can’t take them. Orders stay, because their rules are worth more than speed.',
    nodes: [{ id: 'w', kind: 'server', x: 90, y: 220, name: 'Shop' }, { id: 's', kind: 'db', x: 360, y: 110, name: 'SQL server', sub: '5,600 writes/s', tone: 'ok' }, { id: 'n', kind: 'cloud', x: 360, y: 330, name: 'NoSQL cluster', sub: '40,000 writes/s', tone: 'info' }],
    links: [{ from: 'w', to: 's', flow: 0.8 }, { from: 'w', to: 'n', flow: 2.4 }],
    tables: [{ id: 'a', x: 460, y: 75, cols: ['Stays'], rows: [['Orders and stock'], ['Baskets'], ['Reviews']], w: 210 }, { id: 'b', x: 460, y: 305, cols: ['Moves'], rows: [['Clicks']], w: 210 }],
  },
}
