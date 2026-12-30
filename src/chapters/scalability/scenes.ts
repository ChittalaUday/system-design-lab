import type { Scene } from '../../scene/types.ts'
const work = (n: number) => n / (1 + 0.02 * (n - 1))
export const scenes: Record<string, Scene> = {
  second: {
    caption: 'The basket is on server 1. The next click went to server 2.',
    nodes: [{ id: 'u', kind: 'user', x: 90, y: 220, name: 'A reader', sub: '“where’s my basket?”', tone: 'bad' }, { id: 'l', kind: 'lb', x: 300, y: 220, name: 'Load balancer' }, { id: 'a', kind: 'server', x: 560, y: 100, name: 'Server 1', sub: '3 books for this reader', tone: 'ok' }, { id: 'b', kind: 'server', x: 560, y: 340, name: 'Server 2', sub: 'nothing for this reader', tone: 'bad' }],
    links: [{ from: 'u', to: 'l', flow: 1 }, { from: 'l', to: 'a', dash: true, label: 'clicks 1 to 3' }, { from: 'l', to: 'b', flow: 1, tone: 'bad', label: 'click 4' }],
  },
  up: {
    caption: 'Bigger machines do more, but each extra core adds less. Then the catalogue of machines ends.',
    plots: [{ id: 'p', x: 80, y: 70, w: 570, h: 300, title: 'Work done by one machine, in cores', xlabel: 'cores you pay for', xmax: 32, ymax: 32, series: [{ name: 'if nothing were shared', pts: [[1, 1], [32, 32]], tone: 'dim', dash: true }, { name: 'in the lab', pts: Array.from({ length: 32 }, (_, i) => [i + 1, work(i + 1)]), tone: 'info' }] }],
  },
  out: {
    caption: 'More machines of an ordinary size. One can go missing, and the rest carry on.',
    nodes: [{ id: 'u', kind: 'users', x: 80, y: 220, name: 'Readers' }, { id: 'l', kind: 'lb', x: 270, y: 220, name: 'Load balancer' }, ...[0, 1, 2, 3].map(i => ({ id: 's' + i, kind: 'server' as const, x: 580, y: 60 + i * 110, name: `Server ${i + 1}`, off: i === 2, sub: i === 2 ? 'gone' : '', tone: 'ok' as const }))],
    links: [{ from: 'u', to: 'l', flow: 1.5 }, ...[0, 1, 2, 3].map(i => ({ from: 'l', to: 's' + i, flow: i === 2 ? 0 : 0.8, cut: i === 2 }))],
  },
  sticky: {
    caption: 'Each reader is sent back to the server that holds their basket. The new server gets only newcomers.',
    bars: [{ id: 'b', x: 80, y: 110, w: 560, title: 'Readers on each server, 45 seconds after the third one starts', max: 700, items: [{ name: 'Server 1', v: 603, tone: 'bad' }, { name: 'Server 2', v: 619, tone: 'bad' }, { name: 'Server 3', v: 252, tone: 'ok' }] }],
    texts: [{ id: 'c', x: 80, y: 214, t: 'From the lab: 1,500 readers, two servers, then a third.' }, { id: 'a', x: 80, y: 246, t: 'If server 1 stops, 200 baskets go with it.', size: 'md', tone: 'bad' }],
  },
  shared: {
    caption: 'The baskets move to a place that every server can reach. Now no server is special.',
    nodes: [{ id: 'l', kind: 'lb', x: 90, y: 220, name: 'Load balancer' }, { id: 'a', kind: 'server', x: 330, y: 80, name: 'Server 1' }, { id: 'b', kind: 'server', x: 330, y: 220, name: 'Server 2' }, { id: 'c', kind: 'server', x: 330, y: 360, name: 'Server 3' }, { id: 'd', kind: 'db', x: 610, y: 220, name: 'Basket store', sub: 'every basket', tone: 'info' }],
    links: [...['a', 'b', 'c'].map(x => ({ from: 'l', to: x, flow: 1 })), ...['a', 'b', 'c'].map(x => ({ from: x, to: 'd', flow: 1, tone: 'info' as const }))],
  },
  limit: {
    caption: 'More servers help until something they share is full. After that, they only wait in a longer line.',
    plots: [{ id: 'p', x: 80, y: 70, w: 570, h: 300, title: 'Clicks served a second', xlabel: 'servers of 8 cores', xmax: 16, ymax: 3000, series: [{ name: 'what the servers could do', pts: Array.from({ length: 17 }, (_, i) => [i, i * work(8) * 25]), tone: 'dim', dash: true }, { name: 'with one basket store', pts: Array.from({ length: 17 }, (_, i) => [i, Math.min(1500, i * work(8) * 25)]), tone: 'info' }] }],
  },
}
