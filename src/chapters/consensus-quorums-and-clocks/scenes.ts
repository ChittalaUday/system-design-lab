import type { SCell, Scene } from '../../scene/types.ts'

const row = (yes: number[], tone: 'info' | 'warn', both: number[] = []): SCell[] => ['A', 'B', 'C', 'D', 'E'].map((t, i) => ({ t, solid: yes.includes(i), tone: both.includes(i) ? 'ok' : yes.includes(i) ? tone : 'dim' }))
export const scenes: Record<string, Scene> = {
  shelf: {
    caption: 'Each computer checks its own clock, finds that its lease is good, and packs the same signed copy.',
    nodes: [{ id: 'l', kind: 'server', x: 110, y: 110, name: 'Leeds', sub: 'my clock: 10:00:28', tone: 'warn' }, { id: 'r', kind: 'server', x: 110, y: 330, name: 'Rotterdam', sub: 'my clock: 10:00:33', tone: 'warn' }, { id: 's', kind: 'box', x: 560, y: 220, name: 'Shelf 14', sub: 'one signed copy', tone: 'bad' }],
    links: [{ from: 'l', to: 's', arrow: true, tone: 'bad', label: 'mine until 10:00:30' }, { from: 'r', to: 's', arrow: true, tone: 'bad', label: 'mine since 10:00:30' }],
  },
  clocks: {
    caption: 'Each computer carries a counter and passes it on. A message always lands on a higher number than it left with.',
    lanes: [{ id: 'l', x: 60, y: 24, w: 600, h: 400, span: 10, actors: ['Leeds', 'Rotterdam', 'Singapore'], msgs: [
      { from: 0, to: 1, t0: 1.2, t1: 2.6, label: 'reserved, 1', tone: 'info' }, { from: 1, to: 2, t0: 3.8, t1: 5.2, label: 'paid, 3', tone: 'info' }, { from: 2, to: 0, t0: 6.6, t1: 8.4, label: 'shipped, 5', tone: 'info' }],
      bars: [{ actor: 0, t0: 0.9, t1: 1.2, tone: 'info', label: '1' }, { actor: 1, t0: 2.6, t1: 3, tone: 'ok', label: '2' }, { actor: 1, t0: 3.6, t1: 3.9, tone: 'info', label: '3' }, { actor: 2, t0: 5.2, t1: 5.6, tone: 'ok', label: '4' }, { actor: 2, t0: 6.3, t1: 6.6, tone: 'info', label: '5' }, { actor: 0, t0: 8.4, t1: 8.8, tone: 'ok', label: '6' }] }],
  },
  majority: {
    caption: 'Any two groups of three share somebody, here C. Two groups of two may share nobody.',
    grids: [{ id: 'a', x: 60, y: 70, cols: 5, size: 44, title: 'Three votes win: Leeds asks', cells: row([0, 1, 2], 'info', [2]) }, { id: 'b', x: 60, y: 150, cols: 5, size: 44, title: 'Rotterdam asks', cells: row([2, 3, 4], 'warn', [2]) }, { id: 'c', x: 400, y: 70, cols: 5, size: 44, title: 'Two votes win: Leeds asks', cells: row([0, 1], 'info') }, { id: 'd', x: 400, y: 150, cols: 5, size: 44, title: 'Rotterdam asks', cells: row([3, 4], 'warn') }],
    texts: [{ id: 't1', x: 60, y: 230, size: 'md', t: 'C has one vote. Only one side gets it.', tone: 'ok' }, { id: 't2', x: 400, y: 230, size: 'md', t: 'Both win.', tone: 'bad' }],
    tables: [{ id: 'q', x: 160, y: 300, w: 400, title: 'How many can be down?', cols: ['Voters', 'Majority', 'Survives'], rows: [[3, 2, '1 down'], [4, 3, '1 down'], [5, 3, '2 down'], [7, 4, '3 down']] }],
  },
  election: {
    caption: 'B stands for term 4 and votes for itself. With C’s vote and D’s it has three of five, and it says so to all.',
    lanes: [{ id: 'l', x: 40, y: 24, w: 640, h: 410, span: 12, actors: ['A, the old leader', 'B', 'C', 'D', 'E'], msgs: [
      { from: 1, to: 2, t0: 2.6, t1: 3.4, label: 'term 4?', tone: 'warn' }, { from: 1, to: 3, t0: 3.2, t1: 4.6, label: 'term 4?', tone: 'warn' }, { from: 2, to: 1, t0: 4.6, t1: 5.4, label: 'yes', tone: 'ok' }, { from: 3, to: 1, t0: 5.8, t1: 7.2, label: 'yes', tone: 'ok' },
      { from: 1, to: 2, t0: 8.2, t1: 9, label: 'I lead', tone: 'info' }, { from: 1, to: 3, t0: 8.8, t1: 10.2, label: 'I lead', tone: 'info' }, { from: 1, to: 4, t0: 9.4, t1: 11.4, label: 'I lead', tone: 'info' }],
      bars: [{ actor: 0, t0: 0.8, t1: 11.5, tone: 'bad', label: 'crashed' }, { actor: 1, t0: 0.8, t1: 2.5, tone: 'warn', label: 'silence' }, { actor: 1, t0: 7.4, t1: 11.5, tone: 'ok' }] }],
  },
  drift: {
    caption: 'A three-second lease, with one clock 20% slow and another 20% fast. For a while, both are holders.',
    lanes: [{ id: 'l', x: 60, y: 24, w: 600, h: 330, span: 5, actors: ['Leeds, slow clock', 'A voter, fast clock', 'Rotterdam'], msgs: [{ from: 1, to: 2, t0: 2.75, t1: 3, label: 'my vote', tone: 'ok' }],
      bars: [{ actor: 0, t0: 0, t1: 3.75, tone: 'warn', label: 'holds for 3.75 s' }, { actor: 1, t0: 0, t1: 2.5, tone: 'info', label: 'waits 2.5 s' }, { actor: 2, t0: 3, t1: 5, tone: 'warn', label: 'holds from 3.0 s' }] }],
    texts: [{ id: 't', x: 360, y: 385, align: 'middle', size: 'md', t: 'From 3.0 to 3.75 seconds the shelf has two holders.', tone: 'bad' }, { id: 't2', x: 360, y: 407, align: 'middle', t: 'If Leeds stops 35% early, it’s done at 2.44 s, before the voter is free.' }],
  },
  fence: {
    caption: 'Leeds froze between checking its lease and writing. The shelf has seen 5, so it refuses 4.',
    lanes: [{ id: 'l', x: 50, y: 24, w: 620, h: 410, span: 12, actors: ['Leeds', 'Voters', 'Rotterdam', 'Shelf 14'], msgs: [
      { from: 1, to: 0, t0: 0.6, t1: 1.4, label: 'term 4', tone: 'info' }, { from: 1, to: 2, t0: 5.4, t1: 6.2, label: 'term 5', tone: 'info' }, { from: 2, to: 3, t0: 6.8, t1: 7.6, label: 'pack, 5', tone: 'ok' }, { from: 0, to: 3, t0: 9.2, t1: 10.4, label: 'pack, 4', tone: 'bad' }, { from: 3, to: 0, t0: 10.8, t1: 11.8, label: 'refused: 4 is less than 5', tone: 'warn' }],
      bars: [{ actor: 0, t0: 2, t1: 9.1, tone: 'warn', label: 'frozen' }] }],
  },
}
