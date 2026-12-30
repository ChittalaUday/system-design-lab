import type { Scene } from '../../scene/types.ts'

const shop = { id: 'u', kind: 'users', x: 90, y: 210, name: 'Readers' } as const
const web = { id: 'w', kind: 'server', x: 280, y: 210, name: 'Shop' } as const
export const scenes: Record<string, Scene> = {
  bestseller: {
    caption: 'Every visit asks the database the same question, and it answers from scratch each time.',
    nodes: [{ ...shop, sub: '900 visits/s' }, { ...web, fill: 0.5 }, { id: 'd', kind: 'db', x: 560, y: 210, name: 'Catalogue', sub: '180 of 200 busy', fill: 0.9, tone: 'warn' }],
    links: [{ from: 'u', to: 'w', flow: 1.6 }, { from: 'w', to: 'd', flow: 1.6, label: 'price of The Salt Orchard?' }],
  },
  shelf: {
    caption: 'Look on the shelf first. Only a miss makes the slow trip to the database, and it brings a copy back.',
    nodes: [shop, { ...web, fill: 0.4 }, { id: 'c', kind: 'cache', x: 440, y: 90, name: 'Cache', sub: '1 ms', tone: 'ok' }, { id: 'd', kind: 'db', x: 600, y: 300, name: 'Catalogue', sub: '20 ms', fill: 0.15 }],
    links: [{ from: 'u', to: 'w', flow: 1.6 }, { from: 'w', to: 'c', flow: 1.6, tone: 'ok', label: '95 in 100' }, { from: 'w', to: 'd', flow: 0.2, label: '5 in 100' }],
  },
  maths: {
    caption: 'The last few points of hit rate matter most. From 90% to 99%, the database’s work falls ten times.',
    plots: [{ id: 'p', x: 90, y: 70, w: 560, h: 290, title: 'Database reads per 1,000 visits', xlabel: 'hit rate, %', series: [{ name: '', pts: Array.from({ length: 21 }, (_, i) => [i * 5, 1000 - i * 50]), tone: 'info' }], xmax: 100, ymax: 1000 }],
    texts: [{ id: 'a', x: 650, y: 225, t: 'At 90%, 100 reads', size: 'md', align: 'end' }, { id: 'b', x: 650, y: 250, t: 'At 99%, 10 reads', size: 'md', align: 'end' }],
  },
  stampede: {
    caption: 'One entry expires. Until somebody refills it, every reader misses, and they all ask at once.',
    nodes: [{ ...shop, sub: '900 visits/s' }, { ...web, fill: 1, stack: 6, tone: 'warn' }, { id: 'c', kind: 'cache', x: 440, y: 90, name: 'Cache', sub: 'expired just now', tone: 'warn' }, { id: 'd', kind: 'db', x: 600, y: 300, name: 'Catalogue', sub: '400 waiting', fill: 1, stack: 9, tone: 'bad' }],
    links: [{ from: 'u', to: 'w', flow: 2 }, { from: 'w', to: 'c', dash: true, label: 'miss' }, { from: 'w', to: 'd', flow: 3, tone: 'bad', label: 'all at once' }],
  },
  single: {
    caption: 'One request goes to the database. The others wait a moment for its answer.',
    lanes: [{ id: 'l', x: 60, y: 30, w: 600, h: 390, span: 10, actors: ['Reader 1', 'Reader 2', 'Cache', 'Catalogue'], msgs: [
      { from: 0, to: 2, t0: 0.3, t1: 1, label: 'get' }, { from: 0, to: 3, t0: 1.4, t1: 2.4, label: 'I will fetch it', tone: 'info' }, { from: 1, to: 2, t0: 2.2, t1: 2.9, label: 'get', tone: 'warn' },
      { from: 3, to: 2, t0: 5.8, t1: 6.6, label: 'price', tone: 'ok' }, { from: 2, to: 0, t0: 7, t1: 7.8, label: 'price', tone: 'ok' }, { from: 2, to: 1, t0: 7.7, t1: 8.5, label: 'price', tone: 'ok' }], bars: [{ actor: 1, t0: 2.9, t1: 8.5, tone: 'warn', label: 'waits' }] }],
  },
  stale: {
    caption: 'The price changed in the catalogue. The copy on the shelf doesn’t know.',
    nodes: [{ id: 'm', kind: 'user', x: 110, y: 330, name: 'Mara', sub: 'sets a new price' }, { id: 'd', kind: 'db', x: 350, y: 330, name: 'Catalogue', sub: '£9.99', tone: 'ok' }, { id: 'c', kind: 'cache', x: 350, y: 110, name: 'Cache', sub: '£14.99', tone: 'bad' }, { id: 'u', kind: 'user', x: 590, y: 110, name: 'Reader', sub: 'sees £14.99' }],
    links: [{ from: 'm', to: 'd', arrow: true, tone: 'ok', label: '£9.99' }, { from: 'd', to: 'c', cut: true, label: 'nobody told it' }, { from: 'c', to: 'u', arrow: true, tone: 'bad', label: '£14.99' }],
  },
}
