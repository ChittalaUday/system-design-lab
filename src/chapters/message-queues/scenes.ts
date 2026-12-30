import type { SCell, Scene } from '../../scene/types.ts'

const line = (from: number, n: number, f: (id: number) => Partial<SCell> = () => ({})): SCell[] => Array.from({ length: n }, (_, i) => ({ t: String(from + i), tone: 'info', solid: true, ...f(from + i) }))
const empty = (n: number): SCell[] => Array.from({ length: n }, () => ({ tone: 'dim' }))
const DROP = [0, 1, 2, 3, 4, 5, 6]
export const scenes: Record<string, Scene> = {
  blocked: {
    caption: 'Order 88 can’t be read. In strict order, 89 and all the rest wait for it.',
    grids: [{ id: 'q', x: 190, y: 100, cols: 10, size: 38, title: '13:00. The warehouse queue', cells: [...line(88, 30, id => (id === 88 ? { tone: 'bad' } : {}))] }],
    nodes: [{ id: 's', kind: 'shop', x: 80, y: 150, name: 'Checkout', sub: 'still selling' }, { id: 'w', kind: 'server', x: 645, y: 150, name: 'Label printer', sub: 'stuck since 07:00', tone: 'bad' }],
    links: [{ from: 's', to: 'w', flow: 0.5 }], texts: [{ id: 'm', x: 190, y: 245, t: 'and 2,100 more', size: 'md' }],
  },
  smooth: {
    caption: 'The sale brings orders in a burst. The queue holds them, and the workers stay at their own steady pace.',
    plots: [{ id: 'p', x: 80, y: 60, w: 560, h: 300, title: 'Orders a second', xlabel: 'seconds', xmax: 80, ymax: 32, series: [
      { name: 'Arriving', tone: 'warn', pts: [[0, 10], [10, 10], [10, 30], [30, 30], [30, 10], [80, 10]] }, { name: 'Printed', tone: 'info', pts: [[0, 10], [10, 10], [10, 16], [76.7, 16]] }] }],
    texts: [{ id: 'a', x: 262, y: 160, t: 'the line grows', size: 'md' }, { id: 'b', x: 400, y: 250, t: 'and shrinks', size: 'md' }],
  },
  hide: {
    caption: 'Taking a message hides it. Only a delete removes it. If the worker dies, the message comes back.',
    lanes: [{ id: 'l', x: 60, y: 25, w: 600, h: 410, span: 12, actors: ['Worker 1', 'Queue', 'Worker 2'], msgs: [
      { from: 1, to: 0, t0: 0.3, t1: 1, label: 'order 88' }, { from: 1, to: 2, t0: 1.2, t1: 1.9, label: 'order 89' }, { from: 2, to: 1, t0: 4.4, t1: 5.1, label: 'delete 89', tone: 'ok' }, { from: 1, to: 2, t0: 6.2, t1: 6.9, label: 'order 88 again', tone: 'info' }, { from: 2, to: 1, t0: 8.2, t1: 8.9, label: 'delete 88', tone: 'ok' }],
      bars: [{ actor: 0, t0: 1, t1: 2.6, tone: 'bad', label: 'dies' }, { actor: 1, t0: 0.3, t1: 6.2, tone: 'warn', label: '88 is hidden' }, { actor: 2, t0: 1.9, t1: 4.4, tone: 'info' }, { actor: 2, t0: 6.9, t1: 8.2, tone: 'info' }] }],
  },
  twice: {
    caption: 'Worker 1 is slow, not dead. The queue can’t tell, so the label is printed twice.',
    lanes: [{ id: 'l', x: 60, y: 25, w: 600, h: 400, span: 10, actors: ['Worker 1', 'Queue', 'Worker 2'], msgs: [
      { from: 1, to: 0, t0: 0.3, t1: 1, label: 'order 91' }, { from: 1, to: 2, t0: 3.3, t1: 4, label: 'order 91 again', tone: 'warn' }, { from: 0, to: 1, t0: 5, t1: 5.7, label: 'delete, too late', tone: 'bad' }, { from: 2, to: 1, t0: 8, t1: 8.7, label: 'delete', tone: 'ok' }],
      bars: [{ actor: 0, t0: 1, t1: 5, tone: 'warn', label: 'printing' }, { actor: 1, t0: 0.3, t1: 3.3, tone: 'dim', label: 'hidden 3 s' }, { actor: 2, t0: 4, t1: 8, tone: 'warn', label: 'printing' }] }],
  },
  dead: {
    caption: 'Three failed tries, and order 88 steps out of the line. The others move up.',
    grids: [{ id: 'q', x: 90, y: 60, cols: 12, size: 45, title: 'The queue', cells: [...line(89, 7), ...empty(5)] }, { id: 'd', x: 90, y: 330, cols: 12, size: 45, title: 'The dead-letter queue', cells: [{ t: '88', tone: 'bad', solid: true }, ...empty(11)] }],
    nodes: [{ id: 'w', kind: 'server', x: 180, y: 205, name: 'Worker', sub: 'tried 88 three times' }, { id: 'p', kind: 'user', x: 540, y: 205, name: 'Priya', sub: 'gets an alarm', tone: 'info' }],
    links: [{ from: 'w', to: 'p', arrow: true, label: 'one order set aside', tone: 'info' }],
  },
  pressure: {
    caption: 'With no limit, the wait grows as long as the sale lasts. With room for 160, it stops at ten seconds.',
    plots: [{ id: 'p', x: 80, y: 60, w: 560, h: 300, title: 'How long a new order will wait, in seconds', xlabel: 'seconds since the sale began', xmax: 60, ymax: 20, series: [
      { name: 'No limit', tone: 'bad', pts: [...DROP.slice(0, 5).map((i): [number, number] => [i * 5, (i * 5 * 14) / 16]), [60, (280 - 40 * 6) / 16]] }, { name: 'Room for 160', tone: 'ok', pts: [[0, 0], [160 / 14, 10], [20, 10], [20 + 160 / 6, 0], [60, 0]] }] }],
  },
  now: {
    caption: 'Four numbers, each worked out from something real.',
    tables: [{ id: 't', x: 50, y: 70, w: 620, title: 'The warehouse queue, on one page', cols: ['Setting', 'Value', 'Because'], rows: [['Hide for', '5 seconds', 'the slowest label takes 3'], ['Tries', '3', 'bad luck rarely strikes three times'], ['Limit', '160 waiting', '10 seconds of work, courier leaves after 12'], ['Alarm', '1 set aside', 'it is somebody’s order']], marks: { '3': 'info' } }],
    nodes: [{ id: 'a', kind: 'shop', x: 130, y: 320, name: 'Checkout' }, { id: 'q', kind: 'queue', x: 360, y: 320, name: 'Queue', sub: '4 waiting', stack: 2, tone: 'ok' }, { id: 'w', kind: 'server', x: 590, y: 320, name: 'Eight workers', fill: 0.62 }],
    links: [{ from: 'a', to: 'q', flow: 1 }, { from: 'q', to: 'w', flow: 1 }],
  },
}
