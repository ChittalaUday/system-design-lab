import type { Scene, SCell } from '../../scene/types.ts'
const PARTS = [['DNS', 'doc'], ['Network link', 'cloud'], ['Load balancer', 'lb'], ['Shop server', 'server'], ['Database', 'db'], ['Card payments', 'key']] as const
const YEAR = 8766, hours = (n: number) => (1 - 0.999 ** n) * YEAR
const cells = (s: string): SCell[] => [...s].map(x => ({ '.': { tone: 'dim' as const }, o: { tone: 'ok' as const, solid: true }, x: { tone: 'bad' as const, solid: true }, '~': { tone: 'warn' as const, solid: true } })[x]!)
export const scenes: Record<string, Scene> = {
  promise: {
    caption: 'An order needs all six parts. Each one works 999 hours in every 1,000.',
    nodes: PARTS.map(([name, kind], i) => ({ id: 'n' + i, kind, name, sub: '99.9%', x: i < 3 ? 130 + i * 230 : 590 - (i - 3) * 230, y: i < 3 ? 120 : 320 })),
    links: PARTS.slice(1).map((_, i) => ({ from: 'n' + i, to: 'n' + (i + 1), flow: 1 })),
  },
  nines: {
    caption: 'Each extra nine allows a tenth of the closed time.',
    tables: [{ id: 't', x: 60, y: 110, w: 600, title: 'How long you may be closed', cols: ['Open', 'Called', 'A year', 'A month', 'A day'], rows: [['99%', 'two nines', '3.65 days', '7.3 hours', '14.4 min'], ['99.9%', 'three nines', '8.77 hours', '43.8 min', '1.4 min'], ['99.99%', 'four nines', '52.6 min', '4.4 min', '8.6 s'], ['99.999%', 'five nines', '5.3 min', '26 s', '0.9 s'], ['99.9999%', 'six nines', '32 s', '2.6 s', '0.09 s']], marks: { '1': 'info' } }],
  },
  row: {
    caption: 'Every part you add in a row adds its own closed time. Six good parts lose two days.',
    plots: [{ id: 'p', x: 90, y: 70, w: 560, h: 290, title: 'Hours closed a year, with every part up 99.9%', xlabel: 'parts that are all needed', series: [{ name: '', pts: Array.from({ length: 31 }, (_, n) => [n, hours(n)]), tone: 'info' }], xmax: 30, ymax: 300, at: 6 }],
    texts: [{ id: 'a', x: 215, y: 345, t: 'Inkwell: 6 parts, 52 hours', size: 'md' }],
  },
  side: {
    caption: 'Either machine can do the work. The shop closes only while both are broken.',
    nodes: [{ id: 'u', kind: 'users', x: 90, y: 200, name: 'Readers' }, { id: 'l', kind: 'lb', x: 290, y: 200, name: 'Load balancer' }, { id: 'a', kind: 'server', x: 540, y: 90, name: 'Server 1', sub: 'broken', off: true }, { id: 'b', kind: 'server', x: 540, y: 310, name: 'Server 2', sub: 'carries on', tone: 'ok' }],
    links: [{ from: 'u', to: 'l', flow: 1.2 }, { from: 'l', to: 'a', cut: true }, { from: 'l', to: 'b', flow: 1.2, tone: 'ok' }],
    texts: [{ id: 't', x: 60, y: 420, t: 'Both broken: 0.001 × 0.001, one hour in a million', size: 'md' }],
  },
  shared: {
    caption: 'Two of everything, and one power supply. The sum said three minutes a year.',
    zones: [{ id: 'z', x: 230, y: 20, w: 470, h: 420, name: 'One building, no power', tone: 'bad' }],
    nodes: [{ id: 'u', kind: 'users', x: 90, y: 230, name: 'Readers', sub: 'nothing answers', tone: 'bad' }, { id: 'a', kind: 'server', x: 370, y: 130, name: 'Server 1', off: true }, { id: 'b', kind: 'server', x: 370, y: 330, name: 'Server 2', off: true }, { id: 'd', kind: 'db', x: 590, y: 130, name: 'Database', off: true }, { id: 'e', kind: 'db', x: 590, y: 330, name: 'Its spare', off: true }],
    links: [{ from: 'u', to: 'a', cut: true }, { from: 'u', to: 'b', cut: true }, { from: 'a', to: 'd' }, { from: 'b', to: 'd' }, { from: 'd', to: 'e', dash: true }],
  },
  twins: {
    h: 480, caption: 'The same machine breaks in both pictures. A spare leaves a short gap, and two at once leave none.',
    grids: [
      { id: 'a', x: 170, y: 60, cols: 16, size: 34, title: 'A spare that takes over', cells: cells('ooooooxxxxxxxxxx' + '........oooooooo' + 'oooooo~~oooooooo') },
      { id: 'b', x: 170, y: 250, cols: 16, size: 34, title: 'Two at once', cells: cells('ooooooxxxxxxxxxx' + 'oooooooooooooooo' + 'oooooooooooooooo') }],
    texts: [...['Machine 1', 'Machine 2', 'The shop'].flatMap((t, i) => [{ id: 'a' + i, x: 158, y: 82 + i * 34, t, align: 'end' as const, size: 'md' as const }, { id: 'b' + i, x: 158, y: 272 + i * 34, t, align: 'end' as const, size: 'md' as const }]), { id: 'k', x: 170, y: 390, t: 'Red: broken. Dashed: waiting. Amber: the shop is closed while the spare starts.' }, { id: 'k2', x: 170, y: 412, t: 'Time runs from left to right.' }],
  },
  weeks: {
    caption: 'Both services were closed for eight hours this year. One of them did it in a single afternoon.',
    grids: [{ id: 'a', x: 100, y: 80, cols: 26, size: 20, title: 'Service A: one failure of 8 hours', cells: cells('o'.repeat(33) + 'x' + 'o'.repeat(18)) }, { id: 'b', x: 100, y: 200, cols: 26, size: 20, title: 'Service B: 480 failures of 1 minute', cells: cells('~'.repeat(52)) }],
    texts: [{ id: 'k', x: 100, y: 275, t: 'One square is a week. Red: closed for hours. Amber: closed for a minute, nine times.' }, { id: 'k2', x: 100, y: 310, t: 'Availability of both: 99.9%', size: 'md' }],
  },
  bill: {
    caption: 'Measured in the lab over thousands of years. The last step saves half an hour a year for £300 a month.',
    tables: [{ id: 't', x: 40, y: 120, w: 640, title: 'What Theo put in front of Mara', cols: ['Design', 'Closed a year', 'Cost a month'], rows: [['One of everything', '54 hours', '£520'], ['A spare for everything', '3.2 hours', '£890'], ['… in a second building', '1.2 hours', '£990'], ['… and two at once for the cheap parts', '40 min', '£1,060'], ['Two at once for everything', '4 min', '£1,360']], marks: { '3': 'ok' } }],
  },
}
