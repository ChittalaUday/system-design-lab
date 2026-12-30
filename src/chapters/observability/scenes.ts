import type { SCell, Scene } from '../../scene/types.ts'

const cells = (keep: (i: number) => boolean): SCell[] => Array.from({ length: 200 }, (_, i) => ({ tone: i === 117 ? 'bad' : keep(i) ? 'info' : 'plain', solid: keep(i), t: i === 117 ? '×' : undefined }))
export const scenes: Record<string, Scene> = {
  green: {
    caption: 'Every light is green. One reader in 500 paid for a book that nobody is packing.',
    nodes: [{ id: 'c', kind: 'server', x: 90, y: 200, name: 'Checkout', sub: '0 errors', tone: 'ok' }, { id: 's', kind: 'server', x: 260, y: 200, name: 'Stock', sub: '0 errors', tone: 'ok' }, { id: 'p', kind: 'server', x: 430, y: 200, name: 'Payments', sub: '0 errors', tone: 'ok' }, { id: 'w', kind: 'van', x: 620, y: 200, name: 'Warehouse', sub: '0 errors', tone: 'ok' }, { id: 'u', kind: 'user', x: 90, y: 360, name: 'A reader', sub: '“Where’s my book?”', tone: 'warn' }],
    links: [{ from: 'c', to: 's', flow: 1 }, { from: 's', to: 'p', flow: 1 }, { from: 'p', to: 'w', flow: 1 }, { from: 'u', to: 'c' }],
  },
  outcome: {
    caption: 'Count at both ends and compare. A missing order now shows up, whoever lost it and however quietly.',
    nodes: [{ id: 'c', kind: 'server', x: 110, y: 130, name: 'Checkout', sub: '60,000 placed' }, { id: 'w', kind: 'van', x: 600, y: 130, name: 'Warehouse', sub: '59,877 arrived' }, { id: 'x', kind: 'doc', x: 355, y: 320, name: 'Compare, a minute later', sub: '123 lost', tone: 'warn' }],
    links: [{ from: 'c', to: 'w', flow: 1.2, label: 'orders, through four services' }, { from: 'c', to: 'x', arrow: true, tone: 'info', label: 'order numbers' }, { from: 'w', to: 'x', arrow: true, tone: 'info', label: 'order numbers' }],
  },
  three: {
    caption: 'One hour at Inkwell, recorded in three ways. Each answers a question that the others can’t.',
    bars: [{ id: 'm', x: 40, y: 50, w: 300, title: 'Metric: how many?', max: 8, items: [{ name: 'Leeds', v: 2.1, text: '2.1 in 1,000' }, { name: 'Rotterdam', v: 1.7, text: '1.7 in 1,000' }, { name: 'Singapore', v: 2.8, text: '2.8 in 1,000' }] }],
    tables: [{ id: 'l', x: 380, y: 50, title: 'Log: what did it say?', cols: ['time', 'order', 'line'], rows: [['14:20:07', '48113', 'order placed'], ['14:20:07', '48113', 'stock reserved'], ['14:20:08', '48113', 'charging gift card']] }],
    lanes: [{ id: 't', x: 40, y: 205, w: 640, h: 225, span: 10, actors: ['Checkout', 'Stock', 'Payments', 'Queue'], msgs: [{ from: 0, to: 1, t0: 0.6, t1: 1.6, label: 'reserve', tone: 'ok' }, { from: 1, to: 0, t0: 3, t1: 4, label: 'ok', tone: 'ok' }, { from: 0, to: 2, t0: 4.6, t1: 5.8, label: 'charge', tone: 'ok' }, { from: 2, to: 3, t0: 8, t1: 9.4, label: 'never sent', lost: true }], bars: [{ actor: 1, t0: 1.6, t1: 3, tone: 'ok' }, { actor: 2, t0: 5.8, t1: 8, tone: 'warn', label: 'stops here' }] }],
    texts: [{ id: 'tt', x: 40, y: 190, t: 'Trace: where did order 48113 go?', size: 'md' }],
  },
  split: {
    caption: 'Two servers stand out, and one way of paying. Together they point to one suspect.',
    bars: [{ id: 's', x: 50, y: 60, w: 290, max: 32, title: 'Lost in 1,000, by server', items: [['1', 0.2], ['2', 0.1], ['3', 0.1], ['4', 0.1], ['5', 6.4], ['6', 5.4]].map(([n, v]) => ({ name: 'Server ' + n, v: +v, text: String(v), tone: +v > 4 ? 'bad' as const : 'info' as const })) },
      { id: 'p', x: 390, y: 60, w: 290, max: 32, title: 'Lost in 1,000, by payment', items: [{ name: 'Card', v: 0.2, text: '0.2' }, { name: 'Wallet', v: 0.1, text: '0.1' }, { name: 'Gift card', v: 31.4, text: '31.4', tone: 'bad' }] }],
    nodes: [{ id: 'r', kind: 'doc', x: 195, y: 310, name: 'Release 42', sub: 'on 5 and 6', tone: 'info' }, { id: 'g', kind: 'key', x: 535, y: 310, name: 'Gift cards', tone: 'info' }, { id: 'x', kind: 'box', x: 365, y: 400, name: 'Release 42, gift cards', tone: 'bad' }],
    links: [{ from: 'r', to: 'x', arrow: true }, { from: 'g', to: 'x', arrow: true }],
  },
  labels: {
    caption: 'Labels multiply. The first few cost almost nothing. A label for each reader costs more than the shop.',
    tables: [{ id: 't', x: 50, y: 90, w: 620, title: 'The same 50 measurements, split further each time', cols: ['Split by', 'Series', 'A month, at £6 per 1,000'], rows: [['nothing', '50', '£0.30'], ['× 6 servers', '300', '£1.80'], ['× 3 payments × 3 places × 2 apps', '5,400', '£32'], ['× each reader seen (2,000 a mix)', '10,800,000', '£64,800']], marks: { '3': 'bad' } }],
    texts: [{ id: 'n', x: 50, y: 250, t: 'A series is one line on a graph: one measurement for one exact mix of labels.' }],
  },
  sampling: {
    caption: 'Each square is a request, and one of 200 loses its order. Choosing by chance misses it. Choosing at the end doesn’t.',
    grids: [{ id: 'h', x: 85, y: 50, cols: 25, size: 22, title: 'Keep 1 in 100 by chance, at the start', cells: cells(i => i === 31 || i === 164) }, { id: 't', x: 85, y: 262, cols: 25, size: 22, title: 'Keep 1 in 100, and every one that went wrong', cells: cells(i => i === 31 || i === 164 || i === 117) }],
    texts: [{ id: 'k', x: 85, y: 456, t: 'Filled: kept. ×: the lost order.' }],
  },
}
