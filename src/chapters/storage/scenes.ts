import type { Scene } from '../../scene/types.ts'
const hex = (n: number) => 'P ' + n.toString(16).toUpperCase().padStart(2, '0')
const rows = ['FOG', 'TOL', 'EED'], x = (s: string) => [...s].reduce((a, c) => a ^ c.charCodeAt(0), 0)
export const scenes: Record<string, Scene> = {
  noise: {
    caption: 'Everything the shop has ever stored, on one spinning disk. It has started to click.',
    nodes: [{ id: 'c', kind: 'book', x: 110, y: 100, name: 'Cover pictures' }, { id: 'o', kind: 'doc', x: 110, y: 230, name: 'Order paperwork' }, { id: 'd', kind: 'db', x: 110, y: 360, name: 'Shop database' }, { id: 'x', kind: 'disk', x: 540, y: 230, name: 'The disk', sub: 'click. click.', tone: 'bad' }],
    links: ['c', 'o', 'd'].map(f => ({ from: f, to: 'x', flow: 0.6, tone: 'bad' as const })),
  },
  parity: {
    caption: 'Disk 2 is dead. Each letter it held can be worked out from the other three blocks in its row.',
    nodes: [0, 1, 2, 3].map(i => ({ id: 'd' + i, kind: 'disk' as const, x: 210 + i * 100, y: 70, name: `Disk ${i + 1}`, off: i === 1, sub: i === 1 ? 'dead' : '' })),
    grids: [{ id: 'g', x: 160, y: 160, cols: 4, wide: 100, size: 44, cells: rows.flatMap((r, i) => { const p = 3 - i, c = [...r].map(t => ({ t })), all = [...c.slice(0, p), { t: hex(x(r)), tone: 'info' as const }, ...c.slice(p)]; return all.map((k, d) => (d === 1 ? { t: k.t, tone: 'warn' as const } : k)) }) }],
    texts: [{ id: 't', x: 160, y: 325, t: 'P is the XOR of the other blocks in the row.\nAmber: missing, and worked out again.', size: 'md' }],
  },
  levels: {
    caption: 'Every level buys safety with space, or with slower small writes.',
    tables: [{ id: 't', x: 40, y: 110, w: 640, title: 'Eight disks of 12 TB', cols: ['Level', 'How', 'Room', 'Survives', 'Small writes/s'], rows: [['RAID 0', 'spread only', '96 TB', 'nothing', '1,200'], ['RAID 1', 'all the same', '12 TB', 'any 7', '150'], ['RAID 5', 'one check', '84 TB', 'any 1', '300'], ['RAID 6', 'two checks', '72 TB', 'any 2', '200'], ['RAID 10', 'pairs', '48 TB', 'any 1', '600']], marks: { '0,3': 'bad', '3': 'info' } }],
  },
  rebuild: {
    caption: 'Halfway through a rebuild, a second disk dies. The finished rows are safe and the rest are lost.',
    nodes: [0, 1, 2, 3, 4].map(i => ({ id: 'd' + i, kind: 'disk' as const, x: 160 + i * 100, y: 70, name: `Disk ${i + 1}`, off: i === 3, sub: i === 1 ? 'new' : i === 3 ? 'just died' : '', tone: i === 1 ? 'ok' as const : 'plain' as const })),
    grids: [{ id: 'g', x: 110, y: 160, cols: 5, wide: 100, size: 34, cells: Array.from({ length: 30 }, (_, i) => { const r = Math.floor(i / 5), d = i % 5; return d === 1 ? (r < 3 ? { t: 'rebuilt', tone: 'ok' as const } : { t: 'lost', tone: 'bad' as const, solid: true }) : d === 3 ? (r < 3 ? { t: 'can redo', tone: 'warn' as const } : { t: 'lost', tone: 'bad' as const, solid: true }) : { tone: 'plain' as const } }) }],
  },
  three: {
    h: 480, caption: 'The same bytes, offered in three ways. What you can do with them differs.',
    nodes: [{ id: 'a', kind: 'disk', x: 120, y: 80, name: 'Block', sub: 'numbered blocks' }, { id: 'b', kind: 'box', x: 360, y: 80, name: 'File', sub: 'folders and names' }, { id: 'c', kind: 'cloud', x: 600, y: 80, name: 'Object', sub: 'a key, a whole thing' }],
    tables: [{ id: 't', x: 30, y: 190, w: 660, cols: ['', 'Block', 'File', 'Object'], rows: [['You ask for', 'block 4,117', '/papers/fog.pdf', 'covers/fog.jpg'], ['Change the middle', 'yes', 'yes', 'no, send it again'], ['Who can use it', 'one machine', 'many machines', 'anyone with the link'], ['Time to answer', '1 ms', '4 ms', '60 ms'], ['A TB a month', '£70', '£250', '£20'], ['Good for', 'databases', 'shared folders', 'pictures, backups']], marks: { '1,3': 'warn', '2,1': 'warn', '3,1': 'ok', '4,3': 'ok' } }],
    texts: [{ id: 'n', x: 30, y: 385, t: 'Times and prices are round figures, used in the lab.' }],
  },
  hdfs: {
    caption: 'Big files are cut into blocks, and each block is on three machines. The work goes to the data.',
    nodes: [{ id: 'n', kind: 'server', x: 110, y: 220, name: 'Name node', sub: 'knows where blocks are', tone: 'info' }, { id: 'f', kind: 'doc', x: 110, y: 70, name: 'clicks.log', sub: 'blocks A, B, C, D' }],
    links: [{ from: 'f', to: 'n', arrow: true }],
    grids: [['A', 'B', 'D'], ['A', 'C', 'D'], ['B', 'C', 'A'], ['B', 'D', 'C']].map((b, i) => ({ id: 'g' + i, x: 330 + (i % 2) * 190, y: 80 + Math.floor(i / 2) * 170, cols: 3, size: 48, title: `Machine ${i + 1}`, cells: b.map(t => ({ t, tone: t === 'A' ? 'info' as const : 'plain' as const })) })),
    texts: [{ id: 't', x: 330, y: 350, t: 'Lose any machine and every block is still on two others.', size: 'sm' }],
  },
  homes: {
    caption: 'Four kinds of thing, three kinds of home, and a second copy of it all somewhere else.',
    nodes: [{ id: 'd', kind: 'db', x: 80, y: 70, name: 'Shop database' }, { id: 'p', kind: 'doc', x: 80, y: 190, name: 'Paperwork' }, { id: 'c', kind: 'book', x: 80, y: 310, name: 'Cover pictures' }, { id: 'l', kind: 'queue', x: 80, y: 420, name: 'Click records' }, { id: 'b', kind: 'disk', x: 370, y: 70, name: 'Block volume' }, { id: 'f', kind: 'box', x: 370, y: 190, name: 'Shared folder', sub: 'on RAID 6' }, { id: 'o', kind: 'cloud', x: 370, y: 360, name: 'Object store' }, { id: 'k', kind: 'shop', x: 640, y: 210, name: 'Another building', sub: 'last night’s copy', tone: 'ok' }],
    links: [{ from: 'd', to: 'b' }, { from: 'p', to: 'f' }, { from: 'c', to: 'o' }, { from: 'l', to: 'o' }, ...['b', 'f', 'o'].map(x => ({ from: x, to: 'k', dash: true, tone: 'ok' as const }))], h: 490,
  },
}
