import type { Scene } from '../../scene/types.ts'

export const scenes: Record<string, Scene> = {
  jam: {
    caption: 'Four kinds of thing in one table. Most cells are empty, and every question has to pick its way through.',
    tables: [{ id: 't', x: 40, y: 70, w: 640, title: 'things', cols: ['id', 'kind', 'reader', 'book', 'stars', 'page', 'more'], rows: [[1, 'review', 7, 31, 4, '', '“Lovely maps”'], [2, 'basket', 7, 31, '', '', '{ copies: 1 }'], [3, 'visit', '', '', '', 'front', ''], [4, 'visit', '', '', '', 'front', ''], [5, 'bought', 9, 31, '', '', ''], [6, 'visit', 7, 31, '', 'book', ''], [7, 'basket', 8, 12, '', '', '{ copies: 2 }']], marks: { '0,1': 'info', '1,1': 'warn', '2,1': 'ok', '3,1': 'ok', '4,1': 'bad', '5,1': 'ok', '6,1': 'warn' } }],
    texts: [{ id: 'n', x: 40, y: 300, t: '10,000 new visits a second arrive in the same table as the baskets.', size: 'md' }],
  },
  sealed: {
    caption: 'Both hand back a whole thing by its key. Only the document store can look inside.',
    tables: [
      { id: 'kv', x: 60, y: 60, w: 560, title: 'Key-value', cols: ['Key', 'Value'], rows: [['basket:7', 'sealed: 2 KB'], ['basket:8', 'sealed: 1 KB'], ['basket:9', 'sealed: 3 KB']], marks: { '0,0': 'info' } },
      { id: 'doc', x: 60, y: 220, w: 560, title: 'Document', cols: ['Key', 'Fields inside, and they may differ'], rows: [['book 31', 'title: Nine Small Rivers, maps: 9'], ['book 12', 'title: The Salt Orchard, pages: 402'], ['candle 4', 'scent: fog, burns_for: 30 hours']], marks: { '0,0': 'info', '0,1': 'info', '2,1': 'info' } },
    ],
  },
  wide: {
    caption: 'Rows that are read together are stored together, already in order. The latest three sit side by side.',
    tables: [{ id: 'w', x: 90, y: 60, w: 500, title: 'Reading history', cols: ['Partition: reader', 'Sorted by: time', 'What'], rows: [['reader 7', '12:00', 'opened chapter 3'], ['reader 7', '11:52', 'opened chapter 2'], ['reader 7', '11:40', 'saved a note'], ['reader 7', '09:15', 'opened chapter 1'], ['reader 8', '12:03', 'opened chapter 9'], ['reader 8', '11:58', 'opened chapter 8']], marks: { '0': 'info', '1': 'info', '2': 'info' } }],
    nodes: [{ id: 'a', kind: 'disk', x: 210, y: 310, name: 'Machine 1', sub: 'readers 7, 12, 20', tone: 'info' }, { id: 'b', kind: 'disk', x: 470, y: 310, name: 'Machine 2', sub: 'readers 8, 9, 15' }],
  },
  graph: {
    caption: 'Start at one book and follow the links: who bought it, and what else did they buy?',
    nodes: [{ id: 'b', kind: 'book', x: 100, y: 210, name: 'Nine Small Rivers', tone: 'info' }, { id: 'r1', kind: 'user', x: 350, y: 80, name: 'Reader 7' }, { id: 'r2', kind: 'user', x: 350, y: 210, name: 'Reader 9' }, { id: 'r3', kind: 'user', x: 350, y: 340, name: 'Reader 15' }, { id: 'f', kind: 'book', x: 630, y: 190, name: 'Field Guide to Fog', sub: '3 of 3 readers', tone: 'ok' }, { id: 's', kind: 'book', x: 610, y: 350, name: 'The Salt Orchard', sub: '1 of 3' }],
    links: [{ from: 'b', to: 'r1', arrow: true, label: 'bought by' }, { from: 'b', to: 'r2', arrow: true }, { from: 'b', to: 'r3', arrow: true }, { from: 'r1', to: 'f', arrow: true, tone: 'ok', label: 'bought' }, { from: 'r2', to: 'f', arrow: true, tone: 'ok' }, { from: 'r3', to: 'f', arrow: true, tone: 'ok' }, { from: 'r3', to: 's', arrow: true }],
  },
  points: {
    caption: 'Numbers measured over time change little from one to the next, so they squeeze down very small.',
    plots: [{ id: 'p', x: 90, y: 60, w: 560, h: 170, title: 'Visits to the front page, one number each second', xlabel: 'seconds', xmax: 60, ymax: 600, series: [{ name: '', tone: 'info', pts: Array.from({ length: 61 }, (_, i) => [i, Math.round(410 + 40 * Math.sin(i / 7) + 14 * Math.sin(i * 2.3))]) }] }],
    bars: [{ id: 'b', x: 90, y: 330, w: 560, title: 'Bytes for one number and its time, in Facebook’s Gorilla', items: [{ name: 'Written out in full', v: 16, text: '16' }, { name: 'Squeezed', v: 1.37, text: '1.37', tone: 'ok' }] }],
  },
  many: {
    caption: 'On the left, one server to look after. On the right, five, each needing backups, alarms and somebody who knows it.',
    zones: [{ id: 'z1', x: 30, y: 50, w: 210, h: 360, name: 'One multi-model store' }, { id: 'z2', x: 270, y: 50, w: 420, h: 360, name: 'One store for each shape' }],
    nodes: [{ id: 'm', kind: 'db', x: 135, y: 210, name: 'Multi-model', sub: 'six jobs', tone: 'info' }, { id: 'a', kind: 'cache', x: 350, y: 150, name: 'Key-value' }, { id: 'b', kind: 'db', x: 480, y: 150, name: 'Document' }, { id: 'c', kind: 'db', x: 610, y: 150, name: 'Wide column' }, { id: 'd', kind: 'db', x: 415, y: 310, name: 'Graph' }, { id: 'e', kind: 'db', x: 545, y: 310, name: 'Time series' }],
  },
  list: {
    caption: 'The whiteboard at the end of the day. The question picks the shape.',
    tables: [{ id: 't', x: 40, y: 60, w: 640, title: 'What does each job ask?', cols: ['Job', 'The question', 'Shape that suits it'], rows: [['Baskets', 'Reader 7’s basket, please', 'Key-value'], ['Book pages', 'Everything about book 31', 'Document'], ['Reading history', 'My latest 50, in order', 'Wide column'], ['Also bought', 'Follow the links from this book', 'Graph'], ['Visits', 'A month of numbers as a chart', 'Time series'], ['Author evenings', 'A bit of each, and not much of it', 'Whatever we already run']], marks: { '5,2': 'info', '4,2': 'ok' } }],
    texts: [{ id: 'n', x: 40, y: 290, t: 'Moved this month: visits. The other five are fine where they are.', size: 'md' }],
  },
}
