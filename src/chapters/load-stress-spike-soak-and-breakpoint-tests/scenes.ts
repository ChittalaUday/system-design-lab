import type { SPlot, Scene } from '../../scene/types.ts'

const small = (id: string, title: string, col: number, row: number, pts: [number, number][], tone: 'info' | 'warn' = 'info'): SPlot => ({ id, x: 60 + col * 230, y: 60 + row * 200, w: 170, h: 100, title, xlabel: 'time', xmax: 10, ymax: 10, series: [{ name: '', pts, tone }] })
// Spike to 600 a second at minute 12, four servers up, six more ready three minutes later.
const cap = (m: number) => (m < 15 ? 400 : 1000)
export const scenes: Record<string, Scene> = {
  ninth: {
    caption: 'Four servers, one start time, one shared workload. They filled up within the same minute.',
    nodes: [{ id: 'u', kind: 'users', x: 80, y: 230, name: 'Readers', sub: '200/s' }, { id: 'b', kind: 'lb', x: 260, y: 230, name: 'Load balancer', sub: 'nobody to send to', tone: 'bad' }, ...[0, 1, 2, 3].map(i => ({ id: 's' + i, kind: 'server' as const, x: 560, y: 55 + i * 110, name: `Server ${i + 1}`, sub: 'out of memory', off: true }))],
    links: [{ from: 'u', to: 'b', flow: 1 }, ...[0, 1, 2, 3].map(i => ({ from: 'b', to: 's' + i, cut: true }))],
  },
  shapes: {
    caption: 'Five ways to push. Each picture is the number of requests over time.',
    plots: [small('a', 'Load', 0, 0, [[0, 2], [2, 6], [9, 6], [10, 2]]), small('b', 'Stress', 1, 0, [[0, 2], [2, 9], [5.5, 9], [6, 2], [10, 2]]), small('c', 'Spike', 2, 0, [[0, 2], [3, 2], [3.05, 6], [7, 6], [7.05, 2], [10, 2]]), small('d', 'Soak, for days', 0, 1, [[0, 0], [0.2, 2], [10, 2]]), small('e', 'Breakpoint', 1, 1, [[0, 2], [9, 9.5]])],
    texts: [{ id: 't', x: 520, y: 290, t: 'Expected day\nToo much, then normal\nIn an instant\nFor a very long time\nUntil it breaks', size: 'md' }],
  },
  limit: {
    caption: 'The thirteenth server starts, asks the database for its connections, and is refused. The limit was never the servers.',
    nodes: [{ id: 'l', kind: 'laptop', x: 90, y: 100, name: 'Load tester', sub: '1,300/s and climbing' }, { id: 'd', kind: 'db', x: 610, y: 100, name: 'Database', sub: '240 of 240 connections', fill: 1, tone: 'bad' }, { id: 's', kind: 'server', x: 350, y: 100, name: '14 servers', sub: '20 connections each', stack: 3 }],
    links: [{ from: 'l', to: 's', flow: 2.4 }, { from: 's', to: 'd', flow: 2, tone: 'warn' }],
    grids: [{ id: 'g', x: 110, y: 250, cols: 14, size: 36, title: 'Servers 1 to 14', cells: Array.from({ length: 14 }, (_, i) => (i < 12 ? { t: String(i + 1), tone: 'ok' as const, solid: true } : { t: '!', tone: 'bad' as const })) }],
    texts: [{ id: 't', x: 110, y: 320, t: '12 × 20 = 240. Servers 13 and 14 are running, and useless.', size: 'md' }],
  },
  spike: {
    caption: 'For three minutes the shop has the servers of a quiet afternoon and the crowd of a sale.',
    plots: [{ id: 'p', x: 70, y: 60, w: 600, h: 310, title: 'Requests a second, and what the shop can serve', xlabel: 'minutes', xmax: 30, ymax: 1100, series: [{ name: 'crowd', pts: [[0, 200], [12, 200], [12.01, 600], [30, 600]], tone: 'info' }, { name: 'shop', pts: Array.from({ length: 301 }, (_, i) => [i / 10, cap(i / 10)] as [number, number]), tone: 'ok' }] }],
    texts: [{ id: 'a', x: 382, y: 150, t: 'a third turned away', size: 'md', tone: 'bad' }],
  },
  soak: {
    caption: 'After an hour the leak is smaller than the noise. After ten hours it has a slope. On the ninth day it has a victim.',
    plots: [{ id: 'p', x: 70, y: 60, w: 600, h: 310, title: 'Memory in one server, GB', xlabel: 'days', xmax: 10, ymax: 3.5, series: [{ name: 'with the leak', pts: Array.from({ length: 90 }, (_, i) => [i / 10, 0.7 + 0.3 * (1 - Math.exp(-i * 2.4)) + (i / 10) * 0.2246] as [number, number]), tone: 'bad' }, { name: 'without', pts: Array.from({ length: 101 }, (_, i) => [i / 10, 0.7 + 0.3 * (1 - Math.exp(-i * 2.4))] as [number, number]), tone: 'ok' }], at: 0.42 }],
    texts: [{ id: 'a', x: 105, y: 330, t: '10 hours: enough to see it climb', size: 'md' }, { id: 'b', x: 664, y: 135, t: 'full at 3 GB', align: 'end', tone: 'bad', size: 'md' }],
  },
  stress: {
    caption: 'Both shops failed under too much load, which is fair. Only one of them was well afterwards.',
    lanes: [{ id: 'l', x: 40, y: 20, w: 640, h: 330, span: 60, actors: ['The load', 'Queue of 10 seconds', 'Queue without an end'], msgs: [], bars: [{ actor: 0, t0: 2, t1: 33, tone: 'warn', label: '1,500/s' }, { actor: 0, t0: 33, t1: 59, tone: 'ok', label: '200/s' }, { actor: 1, t0: 9, t1: 34, tone: 'bad', label: 'some turned away' }, { actor: 1, t0: 34, t1: 59, tone: 'ok', label: 'well at once' }, { actor: 2, t0: 9, t1: 34, tone: 'bad', label: 'everyone waits' }, { actor: 2, t0: 34, t1: 43, tone: 'bad', label: 'old requests' }, { actor: 2, t0: 43, t1: 59, tone: 'ok', label: 'well' }] }],
    texts: [{ id: 't', x: 40, y: 385, t: 'Time runs down the page: one hour.' }],
  },
  plan: {
    caption: 'Sixteen hours, most of it overnight. Each test has its question and its rule before it starts.',
    tables: [{ id: 't', x: 30, y: 60, w: 660, title: 'Every release, before Thursday', cols: ['Test', 'Push', 'For', 'Fails if'], rows: [['Load', '600/s', '1 hour', 'anyone waits half a second'], ['Stress', '1,500/s, then 200', '1 hour', 'not well in 5 minutes'], ['Spike', '200 to 600 at once', '1 hour', 'not caught up in 5 minutes'], ['Breakpoint', 'climb to 2,000/s', '3 hours', 'breaks below 900/s'], ['Soak', '200/s', '10 hours', 'memory still climbing']] }],
    bars: [{ id: 'b', x: 30, y: 270, w: 660, title: 'Hours', max: 16, items: [{ name: 'Load, stress, spike', v: 3 }, { name: 'Breakpoint', v: 3 }, { name: 'Soak', v: 10 }] }],
  },
}
