import type { Kind, Scene, SLink, SNode } from '../../scene/types.ts'

const TEAMS: [string, string, Kind][] = [['web', 'Website', 'shop'], ['app', 'Phone app', 'phone'], ['search', 'Search', 'server'], ['cache', 'Cache', 'cache'], ['labels', 'Shelf labels', 'book'], ['news', 'Newsletter', 'laptop'], ['partner', 'Partners', 'users'], ['acc', 'Accounts', 'doc'], ['rot', 'Rotterdam', 'van']]
const ring = (k: number) => { const a = Math.PI - (k * Math.PI) / 5; return { x: Math.round(360 + 290 * Math.cos(a)), y: Math.round(225 - 170 * Math.sin(a)) } }
const teams = (f: (id: string, i: number) => Partial<SNode> = () => ({})): SNode[] => TEAMS.map(([id, name, kind], i) => ({ id, name, kind, ...ring(i + 1), ...f(id, i) }))
const spokes = (f: (id: string, i: number) => Partial<SLink> = () => ({})): SLink[] => TEAMS.map(([id], i) => ({ from: 'hub', to: id, ...f(id, i) }))
const pub: SNode = { id: 'pub', kind: 'user', name: 'Price team', ...ring(0) }

export const scenes: Record<string, Scene> = {
  calls: {
    caption: 'Nine calls, one after another. The fifth takes its time, and four teams still show the old price.',
    nodes: [{ ...pub, sub: 'on call 5 of 9' }, { id: 'hub', kind: 'lb', x: 360, y: 225, name: 'The call list' }, ...teams((id, i) => (i < 4 ? { sub: '£9.99', tone: 'ok' } : id === 'labels' ? { sub: 'still busy', tone: 'warn' } : { sub: '£14.99', tone: 'bad' }))],
    links: [{ from: 'pub', to: 'hub' }, ...spokes((id, i) => (i < 4 ? { tone: 'ok' } : id === 'labels' ? { tone: 'warn', flow: 0.3, label: 'waiting' } : { dash: true }))],
  },
  topic: {
    caption: 'The price team tells one topic. Whoever subscribed gets a copy.',
    nodes: [{ ...pub, sub: 'sends 1' }, { id: 'hub', kind: 'lb', x: 360, y: 225, name: 'price changed', sub: 'a topic', tone: 'info' }, ...teams()],
    links: [{ from: 'pub', to: 'hub', flow: 1 }, ...spokes(() => ({ flow: 1 }))],
  },
  queues: {
    caption: 'Each team has a queue of its own. Shelf labels is 40 behind, and it’s the only one.',
    grids: ([['Website', 1], ['Search', 3], ['Shelf labels, and 26 more', 14], ['Newsletter', 0], ['Rotterdam', 2]] as const).map(([title, n], i) => ({ id: 'g' + i, x: 260, y: 40 + i * 78, cols: 14, size: 28, title, cells: Array.from({ length: 14 }, (_, k) => (k < n ? { tone: n > 9 ? 'warn' as const : 'info' as const, solid: true } : { tone: 'dim' as const })) })),
    nodes: [{ id: 'p', kind: 'user', x: 60, y: 210, name: 'Price team' }, { id: 't', kind: 'lb', x: 185, y: 210, name: 'Topic', tone: 'info' }], links: [{ from: 'p', to: 't', flow: 1 }],
  },
  filter: {
    caption: 'Ten changes. The labels team asked for paperbacks, so the broker sends it one.',
    tables: [{ id: 't', x: 40, y: 50, w: 360, title: 'Published', cols: ['Book', 'Format', 'Change'], rows: [['Salt Orchard', 'paperback', '−£5.00'], ['Salt Orchard', 'ebook', '−£1.00'], ['Fog', 'hardback', '+£0.50'], ['Nine Small Rivers', 'audio', '−£2.00'], ['6 more', 'ebook', '−£0.20']], marks: { '0': 'info' } }],
    bars: [{ id: 'b', x: 40, y: 260, w: 640, title: 'Copies each team receives from these ten', max: 10, items: [{ name: 'Website', v: 10 }, { name: 'Search', v: 10 }, { name: 'Partners', v: 5 }, { name: 'Shelf labels', v: 1, tone: 'ok' }] }],
    nodes: [{ id: 'l', kind: 'book', x: 590, y: 115, name: 'Shelf labels', sub: 'format = paperback', tone: 'ok' }],
  },
  full: {
    caption: 'One team stopped reading a week ago. Its copies fill the broker, and now nothing gets in for anyone.',
    bars: [{ id: 'b', x: 60, y: 50, w: 600, title: 'What the broker is holding, out of 1,500 copies', max: 1500, limit: 1500, items: [{ name: 'Shelf labels', v: 1462, text: '1,462', tone: 'bad' }, { name: 'Search', v: 21 }, { name: 'Website', v: 9 }, { name: 'The other six', v: 8 }] }],
    nodes: [{ id: 'p', kind: 'user', x: 130, y: 290, name: 'Price team', sub: 'has to wait', tone: 'warn' }, { id: 'b1', kind: 'queue', x: 360, y: 290, name: 'Broker', sub: 'full', stack: 5, tone: 'bad' }, { id: 'w', kind: 'shop', x: 590, y: 290, name: 'Website', sub: 'shows old prices', tone: 'bad' }],
    links: [{ from: 'p', to: 'b1', cut: true, label: 'no room' }, { from: 'b1', to: 'w', dash: true }],
  },
  now: {
    caption: 'Labels are down for an hour. Eight teams don’t notice, and one alarm goes to the right people.',
    nodes: [{ ...pub, sub: 'sends 1' }, { id: 'hub', kind: 'queue', x: 360, y: 225, name: 'price changed', sub: 'nine queues', stack: 2, tone: 'ok' }, ...teams(id => (id === 'labels' ? { off: true, sub: '62 waiting' } : { sub: 'up to date', tone: 'ok' }))],
    links: [{ from: 'pub', to: 'hub', flow: 1 }, ...spokes(id => (id === 'labels' ? { dash: true } : { flow: 1 }))],
  },
}
