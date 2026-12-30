import type { SCell, Scene } from '../../scene/types.ts'

// Both machines carry on from label 4110, each printing the same orders.
const pairs: SCell[] = Array.from({ length: 24 }, (_, i) => i < 8 ? { t: String(4103 + i) } : { t: String(4111 + ((i - 8) >> 1)), tone: i % 2 ? 'bad' : 'plain', solid: i % 2 === 1 })
export const scenes: Record<string, Scene> = {
  twice: {
    caption: 'The labels on Thursday morning, in the order they came out. From 4111 on, every order has two.',
    nodes: [{ id: 'a', kind: 'server', x: 170, y: 90, name: 'Machine A', sub: '“I’m in charge”', tone: 'bad', fill: 0.6 }, { id: 'b', kind: 'server', x: 550, y: 90, name: 'Machine B', sub: '“I’m in charge”', tone: 'bad', fill: 0.6 }, { id: 'p', kind: 'box', x: 360, y: 190, name: 'Label printer' }],
    links: [{ from: 'a', to: 'p', flow: 1.4, tone: 'bad' }, { from: 'b', to: 'p', flow: 1.4, tone: 'bad' }],
    grids: [{ id: 'g', x: 120, y: 300, cols: 8, size: 40, wide: 60, title: 'Label numbers. Red is a repeat.', cells: pairs }],
  },
  silence: {
    caption: 'B is never told that A has stopped. It hears three messages, then nothing, and draws a conclusion.',
    lanes: [{ id: 'l', x: 60, y: 10, w: 600, h: 440, span: 10, actors: ['Machine A', 'Machine B', 'Printer'], bars: [{ actor: 0, t0: 0.2, t1: 3.6, tone: 'ok' }, { actor: 1, t0: 7, t1: 9.8, tone: 'ok' }], msgs: [
      { from: 0, to: 1, t0: 0.6, t1: 1, label: 'I’m here', tone: 'ok' }, { from: 0, to: 1, t0: 1.7, t1: 2.1, label: 'I’m here', tone: 'ok' }, { from: 0, to: 1, t0: 2.8, t1: 3.2, label: 'I’m here', tone: 'ok' },
      { from: 1, to: 2, t0: 7.2, t1: 7.6, label: 'which label was last?', tone: 'info' }, { from: 2, to: 1, t0: 7.9, t1: 8.3, label: '4110', tone: 'info' }, { from: 1, to: 2, t0: 8.8, t1: 9.2, label: 'print 4111', tone: 'ok' }] }],
  },
  shapes: {
    caption: 'On the left, one works and one waits. On the right, both work, and each must have room for the other’s share.',
    zones: [{ id: 'p', x: 20, y: 20, w: 325, h: 420, name: 'Active-passive' }, { id: 'q', x: 375, y: 20, w: 325, h: 420, name: 'Active-active' }],
    nodes: [{ id: 'j', kind: 'queue', x: 182, y: 110, name: 'All the work', stack: 4 }, { id: 'a', kind: 'server', x: 100, y: 300, name: 'Working', fill: 0.7, tone: 'ok' }, { id: 'b', kind: 'server', x: 265, y: 300, name: 'Waiting', fill: 0.04 },
      { id: 'k', kind: 'queue', x: 537, y: 110, name: 'All the work', stack: 4 }, { id: 'c', kind: 'server', x: 455, y: 300, name: 'Working', fill: 0.35, tone: 'ok' }, { id: 'd', kind: 'server', x: 620, y: 300, name: 'Working', fill: 0.35, tone: 'ok' }],
    links: [{ from: 'j', to: 'a', flow: 1.6, tone: 'ok' }, { from: 'j', to: 'b', dash: true }, { from: 'k', to: 'c', flow: 1, tone: 'ok' }, { from: 'k', to: 'd', flow: 1, tone: 'ok' }, { from: 'a', to: 'b', dash: true }, { from: 'c', to: 'd', dash: true }],
    texts: [{ id: 't1', x: 182, y: 400, t: 'Half the hardware is idle', align: 'middle', size: 'md' }, { id: 't2', x: 537, y: 400, t: 'Both can touch the same thing', align: 'middle', size: 'md' }],
  },
  kinds: {
    caption: 'Machines are joined together for three different reasons. Only the first is about staying up.',
    tables: [{ id: 't', x: 30, y: 60, w: 660, title: 'Three kinds of cluster', cols: ['Kind', 'What it’s for', 'For example'], rows: [['High availability', 'another takes over when one stops', 'Inkwell’s stockroom'], ['Load balancing', 'many share the same requests', 'the shop’s web servers'], ['High performance', 'many work on one huge sum', 'a weather forecast']], marks: { '0': 'info' } },
      { id: 'u', x: 30, y: 230, w: 660, title: 'Two things that get mixed up', cols: ['', 'Load balancing', 'Clustering'], rows: [['Question', 'who takes this request?', 'who is in, and who does what?'], ['The machines', 'needn’t know each other', 'talk to each other all the time'], ['When one dies', 'the balancer skips it', 'the others agree what to do']] }],
    texts: [{ id: 'x', x: 30, y: 370, t: 'You often have both: a balancer in front, and a cluster behind it.', size: 'md' }],
  },
  same: {
    caption: 'Two very different mornings. From where B stands, they look exactly the same.',
    zones: [{ id: 'z1', x: 20, y: 20, w: 680, h: 200, name: 'A has died' }, { id: 'z2', x: 20, y: 240, w: 680, h: 200, name: 'The cable is cut' }],
    nodes: [{ id: 'a', kind: 'server', x: 130, y: 120, name: 'Machine A', sub: 'stopped', off: true }, { id: 'b', kind: 'server', x: 440, y: 120, name: 'Machine B', sub: '“I hear nothing”', tone: 'warn' }, { id: 'c', kind: 'server', x: 130, y: 340, name: 'Machine A', sub: 'busy printing', fill: 0.6, tone: 'ok' }, { id: 'd', kind: 'server', x: 440, y: 340, name: 'Machine B', sub: '“I hear nothing”', tone: 'warn' }],
    links: [{ from: 'a', to: 'b', dash: true }, { from: 'c', to: 'd', cut: true }],
    texts: [{ id: 't1', x: 520, y: 118, t: 'Taking over\nis right', size: 'md', tone: 'ok' }, { id: 't2', x: 520, y: 338, t: 'Taking over\nmakes two', size: 'md', tone: 'bad' }],
  },
  votes: {
    caption: 'Cut a cluster in two, and at most one side has more than half. An even number buys nothing extra.',
    nodes: [{ id: 'a', kind: 'server', x: 130, y: 110, name: 'Machine A', sub: '1 of 3: stops', tone: 'warn' }, { id: 'b', kind: 'server', x: 400, y: 110, name: 'Machine B', sub: '2 of 3: in charge', tone: 'ok', fill: 0.6 }, { id: 'c', kind: 'server', x: 590, y: 110, name: 'Machine C', sub: 'voted for B', tone: 'ok' }],
    links: [{ from: 'a', to: 'b', cut: true }, { from: 'b', to: 'c', flow: 1, tone: 'ok' }],
    tables: [{ id: 't', x: 110, y: 230, w: 500, title: 'How many can you lose?', cols: ['Machines', 'More than half', 'Can lose'], rows: [2, 3, 4, 5, 6, 7].map(n => { const m = Math.floor(n / 2) + 1; return [n, m, n - m || 'none'] }), marks: { '1': 'ok', '3': 'ok', '5': 'ok' } }],
  },
  asleep: {
    caption: 'A wakes with an old sheet of labels and no idea that time has passed. The printer knows better.',
    lanes: [{ id: 'l', x: 60, y: 10, w: 600, h: 440, span: 10, actors: ['Machine A', 'Machine B', 'Printer'], bars: [{ actor: 0, t0: 1.8, t1: 6.6, tone: 'warn', label: 'asleep' }, { actor: 1, t0: 4, t1: 9.8, tone: 'ok' }], msgs: [
      { from: 0, to: 2, t0: 0.6, t1: 1.1, label: 'no. 1: print 4110', tone: 'ok' }, { from: 1, to: 2, t0: 4.4, t1: 4.9, label: 'no. 2: print 4111', tone: 'ok' }, { from: 0, to: 2, t0: 7, t1: 7.5, label: 'no. 1: print 4111', tone: 'bad' }, { from: 2, to: 0, t0: 8, t1: 8.5, label: 'refused, no. 2 leads', tone: 'warn' }] }],
  },
}
