import type { Scene } from '../../scene/types.ts'

const HUMP = Array.from({ length: 97 }, (_, i) => [i / 4, 0.1167 + Math.exp(-(((i / 4 - 20.5) / 2.2) ** 2))] as [number, number])
const mean = HUMP.reduce((a, b) => a + b[1], 0) / 97
const slow = (name: string, ns: number, text: string, tone: 'info' | 'warn' | 'bad' = 'info') => ({ name, v: Math.log10(ns) - 1, text, tone })
export const scenes: Record<string, Scene> = {
  question: {
    caption: 'Two questions, before anything is bought: how many disks, and how long a wait?',
    nodes: [{ id: 'b', kind: 'book', x: 80, y: 230, name: 'Every book', sub: '2 million' }, { id: 'd', kind: 'disk', x: 270, y: 230, name: 'Disks', sub: 'how many?', tone: 'info' }, { id: 's', kind: 'server', x: 440, y: 230, name: 'Leeds' }, { id: 'r', kind: 'phone', x: 640, y: 230, name: 'Singapore', sub: 'how long?', tone: 'info' }],
    links: [{ from: 'b', to: 'd', arrow: true }, { from: 'd', to: 's', flow: 1 }, { from: 's', to: 'r', flow: 0.5 }],
  },
  ladder: {
    caption: 'The bars are squeezed, or Singapore wouldn’t fit on the page. The table shows the true gaps.',
    bars: [{ id: 'l', x: 40, y: 50, w: 640, title: 'How long one of each takes (each step along is ten times longer)', max: 8, items: [slow('Read from memory', 100, '100 ns'), slow('Read from an SSD', 1e5, '0.1 ms'), slow('Cross the data centre and back', 5e5, '0.5 ms'), slow('Move a hard disk’s arm', 1e7, '10 ms', 'warn'), slow('Leeds to Singapore and back', 1.7e8, '170 ms', 'bad')] }],
    tables: [{ id: 'h', x: 140, y: 240, w: 440, title: 'If reading memory took one second', cols: ['This', 'would take'], rows: [['SSD', '17 minutes'], ['Across the data centre', '1 hour 23 minutes'], ['Hard disk', '28 hours'], ['Singapore', '20 days']] }],
  },
  trips: {
    caption: 'Three round trips pass before the first piece of the page arrives. That’s half a second of waiting, and no server was slow.',
    lanes: [{ id: 'l', x: 80, y: 30, w: 560, h: 400, span: 560, actors: ['Reader in Singapore', 'Server in Leeds'], msgs: [
      { from: 0, to: 1, t0: 0, t1: 85, label: 'connect' }, { from: 1, to: 0, t0: 85, t1: 170, label: 'connected' }, { from: 0, to: 1, t0: 170, t1: 255, label: 'agree on a key' }, { from: 1, to: 0, t0: 255, t1: 340, label: 'agreed' },
      { from: 0, to: 1, t0: 340, t1: 425, label: 'page 1, please', tone: 'info' }, { from: 1, to: 0, t0: 425, t1: 510, label: 'first piece, at 510 ms', tone: 'ok' }] }],
  },
  sum: {
    caption: 'One multiplication per line, a unit on every line, and a guess you can point at.',
    tables: [{ id: 't', x: 60, y: 60, w: 600, title: 'Theo’s envelope', cols: ['Step', 'Sum', 'Gives'], rows: [['One book', '300 pages × 500 KB', '150 MB'], ['All of them', '2,000,000 × 150 MB', '300 TB'], ['Safe', '× 3 copies', '900 TB'], ['With a fifth spare', '÷ 0.8', '1,125 TB'], ['Disks of 20 TB', '÷ 20 TB', '57 disks']], marks: { '4': 'ok' } }],
    grids: [{ id: 'g', x: 60, y: 260, cols: 20, size: 30, title: '57 disks', cells: Array.from({ length: 57 }, (_, i) => ({ solid: i < 45, tone: i < 45 ? 'info' as const : 'dim' as const })) }],
    texts: [{ id: 'k', x: 60, y: 372, t: 'Filled: books. Dashed: the spare fifth.' }],
  },
  evening: {
    caption: 'The same day, twice: as an average, and as it happens. Buy for the hump.',
    plots: [{ id: 'p', x: 70, y: 60, w: 600, h: 320, title: 'Page turns a second', xlabel: 'hour of the day', xmax: 24, ymax: 1600, series: [{ name: '', pts: HUMP.map(([h, v]) => [h, (v / mean) * 347]), tone: 'info' }, { name: 'average, 347', pts: [[0, 347], [14, 347]], dash: true, tone: 'plain' }] }],
    texts: [{ id: 'a', x: 545, y: 90, t: '1,389 at half past eight', size: 'md', align: 'end' }],
  },
  thousand: {
    caption: 'One filled square is a kilobyte. All the squares together are a megabyte. Mixing them up is this wrong.',
    grids: [{ id: 'g', x: 60, y: 60, cols: 50, size: 12, title: '1 KB, and 1 MB', cells: Array.from({ length: 1000 }, (_, i) => (i ? { tone: 'dim' as const } : { tone: 'bad' as const, solid: true })) }],
    tables: [{ id: 'u', x: 60, y: 340, w: 600, cols: ['KB', 'MB', 'GB', 'TB', 'PB'], rows: [['thousand', 'million', 'billion', 'trillion', 'quadrillion'], ['half a scan', 'a photo', 'a film', 'a shop’s data', '50 disks']] }],
  },
  limits: {
    caption: 'With few readers, the books fill the disks. With many, the disks’ arms can’t keep up. Buy for whichever is longer.',
    bars: [{ id: 'a', x: 80, y: 90, w: 560, title: '500,000 readers a day', max: 110, items: [{ name: 'Disks for the space', v: 57, tone: 'info' }, { name: 'Disks for the reads', v: 25, tone: 'plain' }] }, { id: 'b', x: 80, y: 220, w: 560, title: '2 million readers a day', max: 110, items: [{ name: 'Disks for the space', v: 57, tone: 'plain' }, { name: 'Disks for the reads', v: 100, tone: 'info' }] }],
    texts: [{ id: 't', x: 80, y: 320, t: 'Same books, same disks. Only the crowd changed.', size: 'md' }],
  },
}
