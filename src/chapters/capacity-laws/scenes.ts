import type { Scene } from '../../scene/types.ts'

const usl = (n: number, s = 0.0169, k = 0.00235, a = 1250) => (a * n) / (1 + s * (n - 1) + k * n * (n - 1))
const curve = (f: (n: number) => number, to = 48) => Array.from({ length: to }, (_, i) => [i + 1, f(i + 1)] as [number, number])
const ring = Array.from({ length: 8 }, (_, i) => ({ id: 's' + i, x: 250 + Math.round(185 * Math.cos((i / 8) * 6.283 + 0.39)), y: 215 + Math.round(165 * Math.sin((i / 8) * 6.283 + 0.39)) }))
const tests: [number, number][] = [[1, 1255], [8, 7981], [8.01, 8359], [16, 10873], [16.01, 10988]]
export const scenes: Record<string, Scene> = {
  order: {
    caption: 'Twice the servers brought three eighths more. The order form has a line for 32.',
    nodes: [{ id: 'm', kind: 'user', x: 90, y: 120, name: 'Mara', sub: 'pen in hand' }, { id: 'd', kind: 'doc', x: 330, y: 120, name: 'Order form', sub: '16 more servers?', tone: 'info' }, { id: 's', kind: 'server', x: 590, y: 120, name: 'Servers', sub: '16 today', stack: 4 }],
    links: [{ from: 'm', to: 'd', arrow: true }, { from: 'd', to: 's', dash: true, arrow: true }],
    bars: [{ id: 'b', x: 60, y: 260, w: 600, title: 'Requests handled in a second', max: 16000, items: [{ name: '8 servers', v: 8000, text: '8,000' }, { name: '16 servers', v: 11000, text: '11,000' }, { name: '32 servers', v: 0, text: 'unknown' }] }],
  },
  little: {
    caption: '8,000 arrive each second and stay a hundredth of a second. So 80 are inside, and always a different 80.',
    nodes: [{ id: 'i', kind: 'users', x: 80, y: 200, name: 'Arriving', sub: '8,000/s' }, { id: 'o', kind: 'users', x: 640, y: 200, name: 'Leaving', sub: '8,000/s' }, { id: 'w', kind: 'shop', x: 360, y: 90, name: 'The shop', sub: 'each stays 0.010 s' }],
    links: [{ from: 'i', to: 'w', flow: 2 }, { from: 'w', to: 'o', flow: 2 }],
    grids: [{ id: 'g', x: 220, y: 200, cols: 10, size: 28, title: '80 inside', cells: Array.from({ length: 80 }, () => ({ tone: 'info' as const, solid: true })) }],
  },
  lock: {
    caption: 'If 1 part in 20 can’t be shared, no number of servers gets past 20 times. The more you add, the less each brings.',
    plots: [{ id: 'p', x: 70, y: 60, w: 600, h: 310, title: 'How many times faster', xlabel: 'servers', xmax: 64, ymax: 40, series: [{ name: '', pts: [[1, 1], [40, 40]], dash: true, tone: 'plain' }, { name: '1 part in 100 shared', pts: curve(n => n / (1 + 0.01 * (n - 1)), 64), tone: 'ok' }, { name: '1 in 20', pts: curve(n => n / (1 + 0.05 * (n - 1)), 64), tone: 'info' }, { name: '1 in 10', pts: curve(n => n / (1 + 0.1 * (n - 1)), 64), tone: 'warn' }] }],
    texts: [{ id: 's', x: 380, y: 100, t: 'a straight line', align: 'end' }],
  },
  agree: {
    caption: 'Eight servers make 28 pairs. Sixteen make 120. Thirty-two make 496, and every sale travels all of them.',
    nodes: ring.map((r, i) => ({ ...r, kind: 'server' as const, name: `Server ${i + 1}` })),
    links: ring.flatMap((a, i) => ring.slice(i + 1).map(b => ({ from: a.id, to: b.id, tone: 'dim' as const }))),
    tables: [{ id: 't', x: 525, y: 150, cols: ['Servers', 'Pairs'], rows: [[8, 28], [16, 120], [32, 496], [64, '2,016']], marks: { '2': 'warn' } }],
  },
  fit: {
    caption: 'Six tests, none above 16 machines. The curve through them has a top, and 32 is on the far side of it.',
    plots: [{ id: 'p', x: 70, y: 60, w: 600, h: 310, title: 'Requests a second', xlabel: 'servers', xmax: 48, ymax: 20000, at: 16, series: [{ name: '', pts: [[1, 1250], [16, 20000]], dash: true, tone: 'plain' }, { name: 'lock only', pts: curve(n => usl(n, 0.0521, 0, 1290)), dash: true, tone: 'warn' }, { name: 'lock and agreement', pts: curve(n => usl(n, 0.0074, 0.00296, 1244)), tone: 'info' }, ...tests.map(([n, x], i) => ({ name: '\u200b'.repeat(i + 1), pts: [[n - 0.5, x], [n + 0.5, x]] as [number, number][], tone: 'bad' as const }))] }],
    texts: [{ id: 'a', x: 262, y: 355, t: 'tested up to here', align: 'end' }, { id: 'b', x: 278, y: 355, t: 'guessed from here' }],
  },
  terms: {
    caption: 'Where one request’s time goes when everyone is busy. Its own work never changes. The company does.',
    bars: [8, 16, 32].map((n, i) => ({ id: 'b' + n, x: 90, y: 50 + i * 125, w: 540, title: `${n} servers`, max: 20, items: [{ name: 'Its own work', v: 8, text: '8.0 ms' }, { name: 'Waiting for the lock', v: 8 * 0.0169 * (n - 1), text: `${(8 * 0.0169 * (n - 1)).toFixed(1)} ms` }, { name: 'Agreeing', v: 8 * 0.00235 * n * (n - 1), text: `${(8 * 0.00235 * n * (n - 1)).toFixed(1)} ms`, tone: n === 32 ? 'bad' as const : 'info' as const }] })),
  },
  shape: {
    caption: 'The same servers with three designs. Shortening the lock lifted the curve a little. Changing who talks to whom bent it.',
    plots: [{ id: 'p', x: 70, y: 60, w: 600, h: 310, title: 'Requests a second', xlabel: 'servers', xmax: 48, ymax: 30000, series: [{ name: 'as it was', pts: curve(n => usl(n)), tone: 'bad' }, { name: '', pts: curve(n => usl(n, 0.005)), tone: 'warn' }, { name: 'short lock, one topic', pts: curve(n => usl(n, 0.017, 0.0002)), tone: 'ok' }], at: 28 }],
    texts: [{ id: 'a', x: 560, y: 235, t: 'short lock only', tone: 'warn' }, { id: 'b', x: 412, y: 85, t: '28 servers', align: 'end' }],
  },
}
