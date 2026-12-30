import type { SCell, Scene } from '../../scene/types.ts'

// One full bucket's worth of requests (20) arriving together at t = 0.5 s, with a refill or a drain of 16 a second.
const steps = (f: (t: number) => number) => Array.from({ length: 101 }, (_, i): [number, number] => [i / 40, f(i / 40)])
const token = steps(t => (t < 0.5 ? 0 : 20)), leaky = steps(t => (t < 0.5 ? 0 : Math.min(20, 1 + Math.floor((t - 0.5) * 16))))
const half = (i: number): SCell => i === 9 || i === 10 ? { t: '100', tone: 'bad', solid: true } : { t: '0', tone: i < 10 ? 'info' : 'warn' }
export const scenes: Record<string, Scene> = {
  greedy: {
    caption: 'One visitor sends four requests in every five. It never buys a book.',
    nodes: [{ id: 'r', kind: 'laptop', x: 90, y: 80, name: 'Price robot', sub: '4,000 a second', tone: 'bad' }, { id: 'u', kind: 'users', x: 90, y: 250, name: 'All the readers', sub: '1,000 a second' }, { id: 's', kind: 'shop', x: 600, y: 165, name: 'Shop', sub: 'pages take 4 s', tone: 'warn', fill: 0.97 }],
    links: [{ from: 'r', to: 's', flow: 3, tone: 'bad', label: 'every price, again' }, { from: 'u', to: 's', flow: 0.8 }],
    bars: [{ id: 'b', x: 60, y: 350, w: 600, max: 100, title: 'Share of the shop’s traffic', items: [{ name: 'Price robot', v: 80, text: '80%', tone: 'bad' }, { name: 'Everyone else', v: 20, text: '20%' }] }],
  },
  no: {
    caption: 'A refusal costs almost nothing to send, and it says when to come back.',
    lanes: [{ id: 'l', x: 60, y: 20, w: 600, h: 400, span: 10, actors: ['Robot', 'Gate', 'Shop'], msgs: [
      { from: 0, to: 1, t0: 0.3, t1: 1, label: 'request 100' }, { from: 1, to: 2, t0: 1.2, t1: 1.9, label: 'let in' }, { from: 2, to: 0, t0: 3, t1: 4, label: '200 OK', tone: 'ok' },
      { from: 0, to: 1, t0: 4.6, t1: 5.3, label: 'request 101' }, { from: 1, to: 0, t0: 5.5, t1: 6.2, label: '429, retry in 3 s', tone: 'warn' }, { from: 0, to: 1, t0: 9, t1: 9.7, label: 'request 101', tone: 'info' }], bars: [{ actor: 0, t0: 6.2, t1: 9, tone: 'info', label: 'waits 3 s' }] }],
  },
  edge: {
    caption: 'Each window is within its limit of 100. The second across the edge got 200.',
    grids: [{ id: 'a', x: 40, y: 110, cols: 10, wide: 31.5, size: 46, title: 'Window 1: 100 of 100', cells: Array.from({ length: 10 }, (_, i) => half(i)) }, { id: 'b', x: 365, y: 110, cols: 10, wide: 31.5, size: 46, title: 'Window 2: 100 of 100', cells: Array.from({ length: 10 }, (_, i) => half(i + 10)) }],
    texts: [{ id: 't0', x: 40, y: 178, t: '0 s' }, { id: 't1', x: 360, y: 178, t: '5 s', align: 'middle' }, { id: 't2', x: 680, y: 178, t: '10 s', align: 'end' }, { id: 't', x: 360, y: 220, t: 'Every square is half a second', size: 'md', align: 'middle' }],
  },
  sliding: {
    caption: 'Two numbers and a guess that the last window was evenly spread. Usually that’s close enough.',
    bars: [{ id: 'b', x: 80, y: 80, w: 560, max: 100, title: 'Two seconds into a window of five', items: [{ name: 'Last window', v: 80, text: '80' }, { name: 'This window so far', v: 45, text: '45' }] }],
    tables: [{ id: 't', x: 80, y: 190, w: 560, title: 'The estimate for the last five seconds', cols: ['Part', 'Sum', 'Requests'], rows: [['60% of the last window', '0.6 × 80', 48], ['all of this one', '1.0 × 45', 45], ['estimate', '48 + 45', 93]], marks: { '2': 'info' } }],
    texts: [{ id: 'x', x: 80, y: 310, t: 'Limit 100: this request is let in.', size: 'md' }],
  },
  buckets: {
    caption: 'Twenty requests arrive together. One bucket lets them all in, the other lets them out in turn.',
    plots: [{ id: 'p', x: 80, y: 60, w: 580, h: 320, title: 'Requests that have reached the shop', xlabel: 'seconds', xmax: 2.5, ymax: 24, series: [{ name: 'Token bucket', pts: token, tone: 'info' }, { name: '', pts: leaky, tone: 'warn' }] }],
    texts: [{ id: 'l', x: 430, y: 270, t: 'Leaky bucket', size: 'md', tone: 'warn' }],
  },
  race: {
    caption: 'Both gates read 99, so both let one in. Two requests passed and the count went up by one.',
    lanes: [{ id: 'l', x: 50, y: 20, w: 620, h: 400, span: 10, actors: ['Gate 1', 'Shared count', 'Gate 2'], msgs: [
      { from: 0, to: 1, t0: 0.5, t1: 1.2, label: 'read' }, { from: 1, to: 0, t0: 1.5, t1: 2.2, label: '99' }, { from: 2, to: 1, t0: 1.9, t1: 2.6, label: 'read' }, { from: 1, to: 2, t0: 2.9, t1: 3.6, label: '99', tone: 'warn' },
      { from: 0, to: 1, t0: 4.2, t1: 4.9, label: 'write 100' }, { from: 2, to: 1, t0: 5.6, t1: 6.3, label: 'write 100', tone: 'bad' }], bars: [{ actor: 0, t0: 2.2, t1: 4.2, tone: 'ok', label: 'lets one in' }, { actor: 2, t0: 3.6, t1: 5.6, tone: 'bad', label: 'and one' }] }],
  },
  now: {
    caption: 'One place counts, in one step. Everyone gets a fair share, and the robot hears “later”.',
    nodes: [{ id: 'r', kind: 'laptop', x: 70, y: 100, name: 'Price robot', sub: '16/s, then 429' }, { id: 'u', kind: 'users', x: 70, y: 320, name: 'Readers' }, ...[0, 1, 2].map(i => ({ id: 'g' + i, kind: 'lb' as const, x: 290, y: 70 + i * 140, name: `Gate ${i + 1}` })), { id: 'k', kind: 'cache', x: 480, y: 350, name: 'Redis', sub: 'one bucket each', tone: 'info' }, { id: 's', kind: 'shop', x: 640, y: 170, name: 'Shop', sub: 'calm', tone: 'ok', fill: 0.4 }],
    links: [0, 1, 2].flatMap(i => [{ from: 'r', to: 'g' + i, flow: 0.4 }, { from: 'u', to: 'g' + i, flow: 1 }, { from: 'g' + i, to: 's', tone: 'ok' as const, flow: 1 }, { from: 'g' + i, to: 'k', dash: true, tone: 'info' as const }]),
  },
}
