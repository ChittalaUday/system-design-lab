import type { Scene } from '../../scene/types.ts'
const EV = [['Earned', 20], ['Earned', 30], ['Earned', 30], ['Spent', -50], ['Earned', 20], ['Returned', -10]] as const
const run = EV.reduce<number[]>((a, [, v]) => [...a, (a.at(-1) ?? 0) + v], [])
export const scenes: Record<string, Scene> = {
  number: {
    caption: 'The database kept one number and overwrote it each time. Whatever happened on the way is gone.',
    nodes: [{ id: 'r', kind: 'user', x: 130, y: 130, name: 'Reader 88', sub: '“I had 160.”' }, { id: 'p', kind: 'user', x: 130, y: 330, name: 'Priya', sub: 'can’t say why' }],
    tables: [{ id: 't', x: 340, y: 190, w: 320, title: 'The points table', cols: ['Reader', 'Points', 'Last changed'], rows: [['87', 40, 'Monday'], ['88', 120, 'yesterday'], ['89', 310, 'in March']], marks: { '1': 'warn' } }],
  },
  list: {
    caption: 'Each change is a new line. The balance beside it is worked out by reading from the top.',
    tables: [{ id: 'e', x: 90, y: 80, w: 540, title: 'Everything that happened to one account', cols: ['Event', 'Type', 'Points', 'Balance, worked out'], rows: EV.map(([k, v], i) => [i + 1, k, (v > 0 ? '+' : '') + v, run[i]]), marks: { '5': 'info' } }],
    texts: [{ id: 'a', x: 90, y: 275, t: 'New events go on the end. Nothing above is ever changed or removed.', size: 'md' }],
  },
  back: {
    caption: 'One list, any moment. Read the first three events and you have the balance as it was that day.',
    plots: [{ id: 'p', x: 90, y: 70, w: 560, h: 260, title: 'Balance after each event', xlabel: 'event', xmax: 6, ymax: 100, at: 3, series: [{ name: '', pts: [[0, 0], ...run.map((b, i) => [i + 1, b] as [number, number])], tone: 'info' }] }],
    texts: [{ id: 'a', x: 385, y: 125, t: 'After event 3: 80 points', size: 'md' }],
  },
  snap: {
    caption: 'To load the balance, start from the last snapshot and read only the events after it.',
    grids: [{ id: 'g', x: 60, y: 80, cols: 15, wide: 40, size: 40, title: '53 events. Green squares have a snapshot saved after them.', cells: Array.from({ length: 53 }, (_, i) => ({ t: String(i + 1), tone: (i + 1) % 20 === 0 ? 'ok' as const : i >= 40 ? 'info' as const : 'plain' as const, solid: i === 39 })) }],
    bars: [{ id: 'b', x: 60, y: 300, w: 600, title: 'Events read to load the balance', items: [{ name: 'No snapshots', v: 53, tone: 'warn' }, { name: 'From the snapshot at 40', v: 13, tone: 'ok' }] }],
  },
  wrong: {
    caption: 'The rule is corrected after event 40. The code now starts from a saved balance that was already wrong, so the gap stays.',
    plots: [{ id: 'p', x: 90, y: 70, w: 560, h: 270, title: 'Balance after each event', xlabel: 'event', xmax: 53, ymax: 200, at: 40, series: [
      { name: 'As it should be', tone: 'ok', pts: [[0, 0], [8, 120], [12, 80], [18, 130], [24, 100], [30, 110], [36, 90], [40, 100], [46, 90], [53, 110]] },
      { name: 'From the snapshot', tone: 'bad', dash: true, pts: [[0, 0], [8, 120], [12, 80], [18, 130], [24, 120], [30, 150], [36, 150], [40, 160], [46, 150], [53, 170]] }] }],
  },
  formats: {
    caption: 'Two formats, one meaning. The old event stays as it was written and is converted on its way in.',
    nodes: [{ id: 'a', kind: 'doc', x: 100, y: 110, name: 'Event 3, 2019', sub: 'books: 3' }, { id: 'b', kind: 'doc', x: 100, y: 330, name: 'Event 31, 2026', sub: 'points: 30' }, { id: 'c', kind: 'box', x: 360, y: 110, name: 'Converter', sub: '10 points a book', tone: 'info' }, { id: 'd', kind: 'server', x: 600, y: 220, name: 'Points code', sub: 'knows one format', tone: 'ok' }],
    links: [{ from: 'a', to: 'c', arrow: true, flow: 1, label: 'books: 3' }, { from: 'c', to: 'd', arrow: true, flow: 1, label: 'points: 30' }, { from: 'b', to: 'd', arrow: true, flow: 1, label: 'points: 30' }],
  },
  now: {
    caption: 'Inside the points service, events are the record. Outside, other services hear a few of them as news.',
    zones: [{ id: 'z', x: 30, y: 50, w: 400, h: 350, name: 'Points service', tone: 'info' }],
    nodes: [{ id: 'e', kind: 'disk', x: 110, y: 220, name: 'Events', sub: 'the truth', tone: 'info' }, { id: 's', kind: 'box', x: 330, y: 130, name: 'Snapshots', sub: 'can be remade' }, { id: 'v', kind: 'db', x: 330, y: 310, name: 'Balances', sub: 'can be remade' }, { id: 'b', kind: 'queue', x: 530, y: 220, name: 'Broker', stack: 2 }, { id: 'm', kind: 'doc', x: 660, y: 220, name: 'Mailer' }],
    links: [{ from: 'e', to: 's', arrow: true, flow: 0.8 }, { from: 'e', to: 'v', arrow: true, flow: 0.8 }, { from: 'e', to: 'b', dash: true, arrow: true, label: 'news' }, { from: 'b', to: 'm', arrow: true, flow: 0.8 }],
  },
}
