import type { SCell, Scene } from '../../scene/types.ts'

const graphs = [['Shop, processor', 40], ['Database, processor', 40], ['Database, memory', 40], ['Disk, MB/s', 40], ['Network', 37]] as const
const pool = (n: number, used: number, tone: 'bad' | 'info'): SCell[] => Array.from({ length: n }, (_, i) => (i < used ? { tone, solid: true } : { tone: 'dim' }))
export const scenes: Record<string, Scene> = {
  forty: {
    caption: 'Five graphs, all calm. One page, not calm at all. Something is full, and none of these say what.',
    bars: [
      { id: 'g', x: 80, y: 60, w: 560, title: 'The usual graphs', max: 100, items: graphs.map(([name, v]) => ({ name, v, text: `${v}%`, tone: 'ok' as const })) },
      { id: 'p', x: 80, y: 265, w: 560, title: 'A typical page', max: 1200, items: [{ name: 'Last week', v: 58, text: '58 ms' }, { name: 'Today', v: 1100, text: '1.1 s', tone: 'bad' }] },
    ],
    texts: [{ id: 'q', x: 80, y: 370, size: 'md', t: 'Mara: “So which one do I pay for?”' }],
  },
  trace: {
    caption: 'One page, followed from door to door. Most of its time went on waiting for a connection. The database also takes four times as long as it did.',
    nodes: [{ id: 'r', kind: 'user', x: 70, y: 90, name: 'Reader' }, { id: 's', kind: 'server', x: 260, y: 90, name: 'Shop' }, { id: 'd', kind: 'db', x: 470, y: 90, name: 'Database', tone: 'warn' }, { id: 'k', kind: 'disk', x: 640, y: 90, name: 'Disk' }],
    links: [{ from: 'r', to: 's', arrow: true }, { from: 's', to: 'd', arrow: true, label: 'pool of 16' }, { from: 'd', to: 'k', arrow: true }],
    bars: [{ id: 't', x: 60, y: 220, w: 600, title: 'Where the time went', max: 700, items: [{ name: 'In the shop', v: 16, text: '16 ms, was 16' }, { name: 'Waiting for a connection', v: 700, text: '700 ms, was 1', tone: 'warn' }, { name: 'Travelling', v: 4, text: '4 ms, was 4' }, { name: 'In the database', v: 156, text: '156 ms, was 37', tone: 'bad' }] }],
  },
  pool: {
    caption: 'The same rush of readers and three pools. With 16, the queue forms outside the database, and it’s gone in under a second.',
    grids: [
      { id: 'a', x: 40, y: 80, cols: 4, wide: 22, size: 22, title: '4 connections', cells: pool(4, 4, 'bad') }, { id: 'b', x: 200, y: 80, cols: 8, wide: 22, size: 22, title: '16 connections', cells: pool(16, 5, 'info') }, { id: 'c', x: 440, y: 80, cols: 20, wide: 12, size: 12, title: '200 connections', cells: pool(200, 200, 'bad') },
    ],
    bars: [
      { id: 'w', x: 40, y: 250, w: 640, title: 'A typical page, 15 seconds after the rush', max: 3500, items: [{ name: '4', v: 1100, text: '1.1 s', tone: 'warn' }, { name: '16', v: 58, text: '58 ms', tone: 'ok' }, { name: '200', v: 3500, text: '3.5 s', tone: 'bad' }] },
      { id: 'l', x: 40, y: 375, w: 640, title: 'The database’s processor', max: 100, items: [{ name: '4', v: 40, text: '40%' }, { name: '16', v: 38, text: '38%' }, { name: '200', v: 15, text: '15%' }] },
    ],
  },
  memory: {
    caption: 'Two rates that sound alike. The disk only sees the misses, and there are twenty times as many.',
    nodes: [{ id: 'd', kind: 'db', x: 90, y: 100, name: 'Database' }, { id: 'm', kind: 'cache', x: 360, y: 100, name: 'Its memory', sub: 'same size as in spring' }, { id: 'k', kind: 'disk', x: 630, y: 100, name: 'Disk', tone: 'bad' }],
    links: [{ from: 'd', to: 'm', arrow: true, label: '1,000 lookups' }, { from: 'm', to: 'k', arrow: true, tone: 'bad', label: 'the misses' }],
    bars: [
      { id: 'h', x: 70, y: 210, w: 580, title: 'Found in memory, of 1,000 lookups', max: 1000, items: [{ name: 'Last week', v: 995 }, { name: 'Today', v: 900 }] },
      { id: 'x', x: 70, y: 330, w: 580, title: 'Read from the disk, of 1,000 lookups', max: 100, items: [{ name: 'Last week', v: 5 }, { name: 'Today', v: 100, tone: 'bad' }] },
    ],
  },
  disk: {
    caption: 'The same disk at the same moment, measured twice. It can carry far more, but it can’t start one more read.',
    bars: [
      { id: 'a', x: 70, y: 70, w: 580, title: 'What the graph shows: how much it carries', max: 80, items: [{ name: 'MB a second', v: 32, text: '32 of 80', tone: 'ok' }] },
      { id: 'b', x: 70, y: 165, w: 580, title: 'What’s full: how many times it starts', max: 500, items: [{ name: 'Operations', v: 500, text: '500 of 500', tone: 'bad' }] },
    ],
    grids: [{ id: 'c', x: 70, y: 285, cols: 4, wide: 145, size: 50, title: 'The same trick with a processor: 40% on average', cells: [{ t: 'core 1: 100%', tone: 'bad', solid: true }, { t: 'core 2: 20%' }, { t: 'core 3: 20%' }, { t: 'core 4: 20%' }] }],
  },
  network: {
    caption: 'Forty quick questions, eight milliseconds away. No single one is slow, and together they take a third of a second.',
    nodes: [{ id: 's', kind: 'server', x: 110, y: 110, name: 'Shop', sub: 'in Leeds' }, { id: 'd', kind: 'db', x: 610, y: 110, name: 'Database', sub: '8 ms there and back' }],
    links: [{ from: 's', to: 'd', flow: 3, label: '40 trips for one page' }],
    bars: [{ id: 'b', x: 70, y: 240, w: 580, title: 'Time on the wire for one page', max: 320, items: [{ name: '40 questions', v: 320, text: '320 ms', tone: 'bad' }, { name: '4 questions', v: 32, text: '32 ms', tone: 'ok' }, { name: '4, next door', v: 4, text: '4 ms', tone: 'ok' }] }],
    texts: [{ id: 't', x: 70, y: 360, t: 'The network graph shows 17%. It counts bytes, and the page is waiting for distance.' }],
  },
  table: {
    caption: 'Six causes and one complaint. Follow a page, and the first column sends you to the next measurement.',
    tables: [{ id: 't', x: 40, y: 70, w: 640, title: 'What tells them apart', cols: ['Cause', 'What got slow', 'Then look at', 'And find'], rows: [['Pool too small', 'connection', 'the questions', 'they’re quick'], ['Pool too large', 'database', 'the lock queue', 'over 100 waiting'], ['Cache too small', 'database', 'cache hits', '90%, was 99.5%'], ['Disk shared', 'database', 'disk, then hits', 'full, still 99.5%'], ['Too many trips', 'travelling', 'questions a page', '40'], ['One full core', 'shop', 'each core', 'one at 100%']], marks: { 2: 'info' } }],
    bars: [{ id: 'b', x: 40, y: 310, w: 640, title: 'Inkwell’s page, after one change', max: 1200, items: [{ name: 'Before', v: 1100, text: '1.1 s', tone: 'bad' }, { name: 'Pool of 64', v: 1200, text: '1.2 s', tone: 'bad' }, { name: 'Larger cache', v: 58, text: '58 ms', tone: 'ok' }] }],
  },
}
