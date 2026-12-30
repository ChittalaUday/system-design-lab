import type { Scene } from '../../scene/types.ts'

// The sums behind these pictures: 100 readers a second, 4 in 10 buying, 10 ms a page, 15 ms and 1.5 s a purchase.
const buyers = 100 * 0.4, held = buyers * 1.5, work = 60 * 0.01 + buyers * 0.015 // 60 connections, 1.2 of 4 cores
export const scenes: Record<string, Scene> = {
  newsletter: {
    caption: 'One machine does everything. Tonight 100 readers a second want it, and most of them are waiting.',
    nodes: [{ id: 'm', kind: 'user', x: 90, y: 110, name: 'Mara', sub: 'sends the newsletter' }, { id: 'u', kind: 'users', x: 90, y: 340, name: 'Readers', sub: '100 a second' }, { id: 's', kind: 'server', x: 370, y: 225, name: 'The shop', sub: 'not answering', tone: 'bad', stack: 7, fill: 1 }, { id: 't', kind: 'laptop', x: 630, y: 225, name: 'Theo', sub: '“It says 30% busy”' }],
    links: [{ from: 'm', to: 'u', arrow: true, label: 'sale tonight' }, { from: 'u', to: 's', flow: 2.4, tone: 'bad' }, { from: 't', to: 's', dash: true }],
  },
  box: {
    caption: 'Four parts, four limits. Every page needs some of each, and a purchase also waits for someone outside.',
    zones: [{ id: 'z', x: 160, y: 20, w: 390, h: 420, name: 'One server' }],
    nodes: [{ id: 'u', kind: 'users', x: 70, y: 140, name: 'Readers' }, { id: 'p', kind: 'server', x: 260, y: 140, name: 'Processor', sub: '4 cores' }, { id: 'k', kind: 'key', x: 450, y: 140, name: 'Connections', sub: '50 to the database' }, { id: 'd', kind: 'disk', x: 410, y: 350, name: 'Disk', sub: '200 MB a second' }, { id: 'm', kind: 'cache', x: 260, y: 350, name: 'Memory', sub: '8 GB' }, { id: 'c', kind: 'cloud', x: 645, y: 140, name: 'Card company', sub: 'takes 1.5 s' }],
    links: [{ from: 'u', to: 'p', flow: 1.4 }, { from: 'p', to: 'k', flow: 1 }, { from: 'p', to: 'd', flow: 0.6 }, { from: 'p', to: 'm', flow: 0.6 }, { from: 'k', to: 'c', flow: 0.5 }],
  },
  first: {
    caption: 'The processor had plenty to give. The connections were all taken, so nobody new could get in.',
    bars: [{ id: 'b', x: 60, y: 70, w: 600, title: 'How full was each part?', max: 100, items: [{ name: 'Processor', v: (work / 4) * 100, text: `${Math.round((work / 4) * 100)}%`, tone: 'ok' }, { name: 'Connections', v: 100, text: '100%', tone: 'bad' }, { name: 'Disk', v: 4, text: '4%', tone: 'ok' }, { name: 'Memory', v: 21, text: '21%', tone: 'ok' }] }],
    lanes: [{ id: 'l', x: 60, y: 210, w: 600, h: 230, span: 10, actors: ['Reader', 'Shop', 'Database', 'Card company'], msgs: [{ from: 0, to: 1, t0: 0.4, t1: 1.2, label: 'buy' }, { from: 1, to: 3, t0: 2, t1: 3, label: 'charge £14.99', tone: 'info' }, { from: 3, to: 1, t0: 8, t1: 9, label: 'yes', tone: 'ok' }], bars: [{ actor: 2, t0: 1.6, t1: 9.6, tone: 'bad', label: 'held, doing nothing' }] }],
  },
  sum: {
    caption: `The shop had 50 connections. The sale needed ${held}, so the line grew from the first minute.`,
    grids: [{ id: 'g', x: 60, y: 70, cols: 10, size: 34, title: '50 connections, every one held by a buyer', cells: Array.from({ length: 50 }, () => ({ tone: 'warn' as const, solid: true })) }, { id: 'w', x: 480, y: 70, cols: 2, size: 34, title: `${held - 50} more needed`, cells: Array.from({ length: held - 50 }, () => ({ tone: 'bad' as const, t: '!' })) }],
    texts: [{ id: 'a', x: 60, y: 300, t: `${buyers} buyers a second × 1.5 seconds each = ${held} connections`, size: 'md' }, { id: 'b', x: 60, y: 330, t: `100 readers × about 12 ms each = ${work.toFixed(1)} cores busy, of 4`, size: 'md' }, { id: 'c', x: 60, y: 360, t: 'The first line doesn’t fit. The second one does, easily.', size: 'md', tone: 'bad' }],
  },
  headroom: {
    caption: 'A part that’s half full answers at half its best speed. At 90% it takes ten times as long, because of the line in front of it.',
    plots: [{ id: 'p', x: 90, y: 60, w: 560, h: 320, title: 'How long you wait, compared with an empty shop', xlabel: 'how full the part is, %', series: [{ name: '', pts: Array.from({ length: 48 }, (_, i) => [i * 2, 1 / (1 - i / 50)] as [number, number]), tone: 'info' }], xmax: 100, ymax: 20 }],
    texts: [{ id: 'a', x: 360, y: 325, t: '50% full: 2 times', size: 'md', align: 'middle' }, { id: 'b', x: 575, y: 215, t: '90% full: 10 times', size: 'md', align: 'end' }],
  },
  loop: {
    caption: 'Every chapter goes round once. So does every real design, though the last step usually leads back to the first.',
    nodes: ([['Understand', 'what must it do?', 'doc'], ['Explore', 'what does each part do?', 'box'], ['Simulate', 'how much can it take?', 'users'], ['Break', 'what gives up first?', 'server'], ['Fix', 'what’s the smallest cure?', 'key'], ['Prove', 'does it hold, at what cost?', 'lock']] as const).map(([name, sub, kind], i) => ({ id: 'n' + i, kind, name, sub, x: [130, 360, 590, 590, 360, 130][i], y: i < 3 ? 110 : 340, tone: i === 3 ? 'bad' as const : i === 5 ? 'ok' as const : 'plain' as const })),
    links: [0, 1, 2, 3, 4, 5].map(i => ({ from: 'n' + i, to: 'n' + ((i + 1) % 6), arrow: true, dash: i === 5 })),
  },
  now: {
    caption: 'Two changes, one new part. The next weak spot is already in the picture: there’s still only one server.',
    nodes: [{ id: 'u', kind: 'users', x: 80, y: 130, name: 'Readers' }, { id: 's', kind: 'server', x: 300, y: 130, name: 'The shop', sub: 'one of it', tone: 'warn', fill: 0.3 }, { id: 'c', kind: 'cloud', x: 590, y: 130, name: 'Card company', sub: 'nothing held' }, { id: 'f', kind: 'cloud', x: 590, y: 340, name: 'File store', sub: 'covers, samples', tone: 'ok' }],
    links: [{ from: 'u', to: 's', flow: 1.6 }, { from: 's', to: 'c', flow: 0.8, dash: true }, { from: 's', to: 'f', flow: 1, tone: 'ok' }],
  },
}
