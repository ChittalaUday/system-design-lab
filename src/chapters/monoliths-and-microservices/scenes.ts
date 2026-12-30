import type { Kind, Scene, SNode } from '../../scene/types.ts'

const PARTS: [string, string, Kind, number, number][] = [['p', 'Pages', 'laptop', 95, 130], ['e', 'Reviews', 'users', 95, 330], ['s', 'Stock', 'box', 265, 230], ['b', 'Basket', 'shop', 435, 85], ['c', 'Checkout', 'server', 435, 230], ['m', 'Payment', 'lock', 435, 375], ['g', 'Gift wrap', 'book', 630, 130], ['w', 'Parcels', 'van', 630, 330]]
const parts = (f: (id: string) => Partial<SNode> = () => ({})): SNode[] => PARTS.map(([id, name, kind, x, y]) => ({ id, name, kind, x, y, ...f(id) }))
const LINES = [['p', 'e'], ['p', 's'], ['c', 's'], ['c', 'b'], ['c', 'g'], ['c', 'm'], ['c', 'w']]

export const scenes: Record<string, Scene> = {
  took: {
    h: 450, caption: 'The mistake is in gift wrap. The program is shared, so everything stops with it.',
    zones: [{ id: 'z', x: 20, y: 10, w: 680, h: 430, name: 'One program, stopped at 16:10', tone: 'bad' }],
    nodes: parts(id => ({ off: true, tone: 'bad', sub: id === 'g' ? 'the mistake' : '' })), links: LINES.map(([from, to]) => ({ from, to, tone: 'dim' })),
  },
  mono: {
    caption: 'One program, one release, one database. Two copies run it, and they’re the same.',
    zones: [{ id: 'z', x: 170, y: 20, w: 340, h: 380, name: 'The shop' }],
    grids: ['Copy 1', 'Copy 2'].map((title, i) => ({ id: 'g' + i, x: 200, y: 75 + i * 165, cols: 2, wide: 140, size: 30, title, cells: ['pages', 'reviews', 'stock', 'basket', 'checkout', 'payment', 'gift wrap', 'parcels'].map(t => ({ t })) })),
    nodes: [{ id: 'r', kind: 'users', x: 80, y: 210, name: 'Readers' }, { id: 'd', kind: 'db', x: 610, y: 210, name: 'Database', sub: 'all the tables' }],
  },
  modular: {
    caption: 'Still one program and one release. The parts may only use each other’s front doors.',
    grids: [{ id: 'a', x: 60, y: 60, cols: 2, wide: 130, size: 44, title: 'No borders', cells: ['pages', 'reviews', 'stock', 'basket', 'checkout', 'payment', 'gift wrap', 'parcels'].map(t => ({ t, tone: 'warn' as const })) }, { id: 'b', x: 400, y: 60, cols: 2, wide: 130, size: 44, title: 'Borders checked by the build', cells: ['pages', 'reviews', 'stock', 'basket', 'checkout', 'payment', 'gift wrap', 'parcels'].map(t => ({ t, tone: 'ok' as const })) }],
    bars: [{ id: 'd', x: 60, y: 310, w: 600, title: 'Days to make one change, in this chapter’s lab', max: 4, items: [{ name: 'No borders', v: 3.8, text: '3.8', tone: 'warn' }, { name: 'Borders', v: 1.7, text: '1.7', tone: 'ok' }] }],
  },
  split: {
    caption: 'Three services. Each has its own program, its own data and its own release day.',
    zones: ['Pages, released daily', 'Checkout, released weekly', 'Gift wrap, released daily'].map((name, i) => ({ id: 'z' + i, x: 25 + i * 230, y: 30, w: 210, h: 330, name, tone: 'info' as const })),
    nodes: (['Pages', 'Checkout', 'Gift wrap'] as const).flatMap((name, i): SNode[] => [{ id: 'n' + i, kind: 'server', x: 130 + i * 230, y: 125, name }, { id: 'd' + i, kind: 'db', x: 130 + i * 230, y: 290, name: ['Books', 'Orders', 'Papers and prices'][i] }]),
    links: [...[0, 1, 2].map(i => ({ from: 'n' + i, to: 'd' + i, flow: 0.6 })), { from: 'n1', to: 'n2', tone: 'info' as const, flow: 0.6 }],
  },
  chain: {
    h: 560, caption: 'Eight programs now, and checkout still can’t sell without gift wrap.',
    nodes: parts(id => (id === 'g' ? { off: true, sub: 'stopped' } : id === 'c' ? { tone: 'bad' } : {})),
    links: LINES.map(([from, to]) => ({ from, to, label: 'waits', tone: to === 'g' ? 'bad' as const : 'info' as const, cut: to === 'g' })),
    bars: [{ id: 'min', x: 60, y: 475, w: 600, title: 'Minutes a month that nobody can buy, in this chapter’s lab', max: 160, items: [{ name: 'One program', v: 62, text: '62' }, { name: 'Eight programs', v: 144, text: '144', tone: 'bad' }] }],
  },
  borders: {
    caption: 'One question for each line decides where a border can go.',
    tables: [{ id: 't', x: 50, y: 60, w: 620, title: 'What if nobody answers?', cols: ['Checkout and', 'Calls a sale', 'If nobody answers', 'So'], rows: [['basket', 20, 'nothing to sell', 'same program'], ['stock', 4, 'may sell what isn’t there', 'same program'], ['payment', 1, 'may sell for nothing', 'same program'], ['gift wrap', 2, 'sell it without', 'call, with a time limit'], ['parcels', 1, 'send it later', 'queue']], marks: { '3': 'info', '4': 'info' } }],
  },
  back: {
    caption: 'What Segment’s team had to run, before and after they joined it up again.',
    bars: [{ id: 'b', x: 60, y: 80, w: 600, title: 'Services for sending events on', max: 145, items: [{ name: 'Before', v: 140, text: 'over 140', tone: 'warn' }, { name: 'After', v: 1, text: '1', tone: 'ok' }] }],
    nodes: [{ id: 'a', kind: 'user', x: 200, y: 230, name: 'On call', sub: 'woken by load spikes', tone: 'warn' }, { id: 'c', kind: 'user', x: 520, y: 230, name: 'One engineer', sub: 'releases in minutes', tone: 'ok' }], links: [{ from: 'a', to: 'c', arrow: true }],
  },
  now: {
    h: 450, caption: 'Four programs. Gift wrap has stopped again, and the shop is still selling.',
    zones: [{ id: 'z1', x: 25, y: 60, w: 140, h: 335, name: 'Program 1', tone: 'info' }, { id: 'z2', x: 195, y: 15, w: 310, h: 425, name: 'Program 2', tone: 'info' }, { id: 'z3', x: 560, y: 60, w: 140, h: 130, name: 'Stopped', tone: 'bad' }, { id: 'z4', x: 560, y: 260, w: 140, h: 130, name: 'Program 4', tone: 'info' }],
    nodes: parts(id => (id === 'g' ? { off: true } : id === 'c' ? { tone: 'ok' } : {})),
    links: LINES.map(([from, to]) => ({ from, to, ...(to === 'g' ? { label: 'or without', cut: true, tone: 'warn' as const } : to === 'w' ? { label: 'queue', dash: true, flow: 0.7, tone: 'info' as const } : from === 'p' && to === 's' ? { label: 'or without', flow: 0.7, tone: 'info' as const } : { tone: 'dim' as const }) })),
  },
}
