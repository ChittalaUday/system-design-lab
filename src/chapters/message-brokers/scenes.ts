import type { SCell, Scene } from '../../scene/types.ts'

const cells = (from: number, n: number, f: (id: number) => SCell): SCell[] => Array.from({ length: n }, (_, i) => ({ t: String(from + i), ...f(from + i) }))
export const scenes: Record<string, Scene> = {
  fails: {
    caption: 'Three calls, one after another. The last one gets no answer, so the reader gets no book.',
    lanes: [{ id: 'l', x: 40, y: 30, w: 640, h: 390, span: 10, actors: ['Reader', 'Checkout', 'Warehouse', 'Accounts', 'Mailer'], msgs: [
      { from: 0, to: 1, t0: 0.2, t1: 0.9, label: 'buy' }, { from: 1, to: 2, t0: 1.3, t1: 2, label: 'pick it' }, { from: 2, to: 1, t0: 2.4, t1: 3.1, label: 'ok', tone: 'ok' }, { from: 1, to: 3, t0: 3.5, t1: 4.2, label: 'add it up' }, { from: 3, to: 1, t0: 4.6, t1: 5.3, label: 'ok', tone: 'ok' }, { from: 1, to: 4, t0: 5.7, t1: 6.4, label: 'send an email', lost: true }, { from: 1, to: 0, t0: 9, t1: 9.7, label: 'sorry', tone: 'bad' }],
      bars: [{ actor: 1, t0: 5.7, t1: 9, tone: 'bad', label: 'waits' }] }],
  },
  middle: {
    caption: 'Checkout tells the broker once. The mailer can be asleep. Its messages wait.',
    nodes: [{ id: 's', kind: 'shop', x: 80, y: 225, name: 'Checkout' }, { id: 'b', kind: 'queue', x: 340, y: 225, name: 'Broker', stack: 3, tone: 'info' }, { id: 'w', kind: 'van', x: 620, y: 80, name: 'Warehouse' }, { id: 'a', kind: 'doc', x: 620, y: 225, name: 'Accounts' }, { id: 'm', kind: 'laptop', x: 620, y: 370, name: 'Mailer', sub: 'back at three', off: true }],
    links: [{ from: 's', to: 'b', flow: 1, label: 'order 5120' }, { from: 'b', to: 'w', flow: 1 }, { from: 'b', to: 'a', flow: 1 }, { from: 'b', to: 'm', dash: true, label: '12 waiting' }],
  },
  models: {
    caption: 'On the left, each message goes to one worker. On the right, each message goes to every team.',
    zones: [{ id: 'p', x: 15, y: 20, w: 335, h: 350, name: 'Point to point' }, { id: 'f', x: 370, y: 20, w: 335, h: 350, name: 'Publish and subscribe' }],
    nodes: [
      { id: 'q', kind: 'queue', x: 182, y: 100, name: 'Parcels', stack: 3 }, { id: 'p1', kind: 'user', x: 72, y: 290, name: 'Picker 1', sub: 'has 7' }, { id: 'p2', kind: 'user', x: 182, y: 290, name: 'Picker 2', sub: 'has 8' }, { id: 'p3', kind: 'user', x: 292, y: 290, name: 'Picker 3', sub: 'has 9' },
      { id: 't', kind: 'lb', x: 538, y: 100, name: 'Order placed' }, { id: 'w', kind: 'van', x: 425, y: 290, name: 'Warehouse', sub: 'has 7, 8, 9' }, { id: 'a', kind: 'doc', x: 538, y: 290, name: 'Accounts', sub: 'has 7, 8, 9' }, { id: 'm', kind: 'laptop', x: 650, y: 290, name: 'Mailer', sub: 'has 7, 8, 9' }],
    links: ['p1', 'p2', 'p3'].map(to => ({ from: 'q', to, flow: 0.4 })).concat(['w', 'a', 'm'].map(to => ({ from: 't', to, flow: 1.5 }))),
  },
  queue: {
    caption: 'Each square is a message. Once a worker says it’s done, the square is gone.',
    grids: [
      { id: 'a', x: 120, y: 60, cols: 8, size: 44, title: 'The queue at 14:00', cells: cells(7, 8, id => ({ tone: 'info', solid: id > 9 })) },
      { id: 'b', x: 120, y: 170, cols: 8, size: 44, title: '14:01. Message 7 is done, 8 and 9 are being worked on', cells: [...cells(8, 7, id => ({ tone: id < 10 ? 'warn' : 'info', solid: id > 9 })), { tone: 'dim' }] },
      { id: 'c', x: 120, y: 280, cols: 8, size: 44, title: '14:02. The worker with 8 has died, so 8 is waiting again', cells: [...cells(8, 7, id => ({ tone: id === 9 ? 'warn' : 'info', solid: id !== 9 })), { tone: 'dim' }] }],
  },
  log: {
    caption: 'Reading changes nothing. Each team only keeps a bookmark, and it can move that bookmark back.',
    grids: [{ id: 'g', x: 60, y: 175, cols: 15, size: 40, title: 'The log. New messages join on the right.', cells: cells(1, 15, id => ({ tone: id < 3 ? 'dim' : 'info' })) }],
    nodes: [{ id: 'w', kind: 'van', x: 560, y: 65, name: 'Warehouse', sub: 'at 13' }, { id: 'a', kind: 'doc', x: 240, y: 65, name: 'Accounts', sub: 'went back to 5' }, { id: 'm', kind: 'laptop', x: 440, y: 330, name: 'Mailer', sub: 'at 10' }],
    texts: [{ id: 'o', x: 60, y: 238, t: '1 and 2 are too old, so they’re gone.' }],
  },
  parts: {
    caption: 'One slow parcel in partition 2. Everything behind it waits, and picker 3 has nothing to do.',
    grids: [
      { id: 'a', x: 180, y: 60, cols: 8, size: 40, title: 'Partition 1', cells: [{ t: '31', tone: 'warn' }, ...Array(7).fill({ tone: 'dim' })] },
      { id: 'b', x: 180, y: 180, cols: 8, size: 40, title: 'Partition 2', cells: [{ t: '20', tone: 'bad', solid: true }, ...[23, 26, 29, 32, 35].map(n => ({ t: String(n), tone: 'info' as const, solid: true })), ...Array(2).fill({ tone: 'dim' })] },
      { id: 'c', x: 180, y: 300, cols: 8, size: 40, title: 'Partition 3', cells: Array(8).fill({ tone: 'dim' }) }],
    nodes: [{ id: 'p1', kind: 'user', x: 90, y: 80, name: 'Picker 1' }, { id: 'p2', kind: 'user', x: 90, y: 200, name: 'Picker 2', sub: 'a heavy box', tone: 'bad' }, { id: 'p3', kind: 'user', x: 90, y: 320, name: 'Picker 3', sub: 'idle' }],
  },
  now: {
    caption: 'One broker, three teams, and each team is reached in the way that suits its work.',
    tables: [{ id: 't', x: 60, y: 50, w: 600, title: 'What Inkwell chose', cols: ['Team', 'Gets orders by', 'Because'], rows: [['Warehouse', 'queue', 'any free picker can take one'], ['Mailer', 'queue', 'an email is sent once'], ['Accounts', 'log, 50 minutes', 'it may need to read again']], marks: { '2': 'info' } }],
    nodes: [{ id: 's', kind: 'shop', x: 110, y: 290, name: 'Checkout', sub: 'writes once' }, { id: 'b1', kind: 'queue', x: 360, y: 290, name: 'Broker', sub: '3 copies', stack: 2, tone: 'ok' }, { id: 'e', kind: 'users', x: 610, y: 290, name: 'Three teams', sub: 'at their own pace' }],
    links: [{ from: 's', to: 'b1', flow: 1, label: 'order placed' }, { from: 'b1', to: 'e', flow: 1 }],
  },
}
