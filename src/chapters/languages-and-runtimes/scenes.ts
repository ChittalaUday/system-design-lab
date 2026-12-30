import type { Scene } from '../../scene/types.ts'

// Every runtime figure drawn here is the lab's estimate, not a measurement.
export const scenes: Record<string, Scene> = {
  rewrite: {
    caption: 'Three slow services and one cure for all of them. Twelve weeks, by Theo’s guess.',
    nodes: [
      { id: 't', kind: 'user', x: 90, y: 200, name: 'Theo', sub: 'has read a post' }, { id: 'r', kind: 'doc', x: 320, y: 200, name: 'Rewrite it all', sub: '12 weeks', tone: 'info' },
      { id: 'c', kind: 'doc', x: 610, y: 80, name: 'Covers', sub: 'resizes pictures', tone: 'warn' }, { id: 'p', kind: 'van', x: 610, y: 210, name: 'Partners', sub: 'asks couriers', tone: 'warn' }, { id: 's', kind: 'db', x: 610, y: 340, name: 'Stock', sub: 'remembers prices', tone: 'warn' },
    ],
    links: [{ from: 't', to: 'r', arrow: true }, { from: 'r', to: 'c', dash: true, arrow: true }, { from: 'r', to: 'p', dash: true, arrow: true }, { from: 'r', to: 's', dash: true, arrow: true }],
  },
  where: {
    caption: 'One request in each service, cut into pieces. A faster language shortens only the pieces marked “computing”.',
    bars: [
      { id: 'c', x: 60, y: 60, w: 590, title: 'Covers: one picture', max: 300, items: [{ name: 'Computing', v: 60, text: '60 ms', tone: 'warn' }, { name: 'Waiting for others', v: 0, text: 'none' }] },
      { id: 'p', x: 60, y: 185, w: 590, title: 'Partners: one courier’s price', max: 300, items: [{ name: 'Computing', v: 0.4, text: '0.4 ms' }, { name: 'Waiting for others', v: 300, text: '300 ms' }] },
      { id: 's', x: 60, y: 310, w: 590, title: 'Stock: one price, at a bad moment', max: 300, items: [{ name: 'Computing', v: 0.15, text: '0.15 ms' }, { name: 'Waiting for others', v: 0, text: 'none' }, { name: 'Everything stopped', v: 240, text: '240 ms', tone: 'bad' }] },
    ],
    texts: [{ id: 'e', x: 60, y: 436, t: 'Estimates, in Node.js. Measure your own.' }],
  },
  loop: {
    caption: 'One loop works through its list in order. The small request is ready at once and answered last. Three cores never hear of it.',
    nodes: [{ id: 'q', kind: 'users', x: 80, y: 120, name: 'Requests', sub: '3 covers, 1 tiny' }, { id: 'l', kind: 'server', x: 300, y: 120, name: 'Event loop', sub: 'one core, busy', tone: 'warn' }],
    links: [{ from: 'q', to: 'l', flow: 2 }],
    grids: [
      { id: 'k', x: 440, y: 95, cols: 4, wide: 56, size: 44, title: 'Four cores', cells: [{ t: 'busy', tone: 'warn', solid: true }, { t: 'idle', tone: 'dim' }, { t: 'idle', tone: 'dim' }, { t: 'idle', tone: 'dim' }] },
      { id: 'g', x: 60, y: 260, cols: 4, wide: 145, size: 50, title: 'What the loop does, in order', cells: [{ t: 'cover, 60 ms', tone: 'warn', solid: true }, { t: 'cover, 60 ms', tone: 'warn', solid: true }, { t: 'cover, 60 ms', tone: 'warn', solid: true }, { t: 'tiny, 1 ms', tone: 'bad' }] },
    ],
    texts: [{ id: 'w', x: 640, y: 340, size: 'md', tone: 'bad', align: 'end', t: 'The tiny one waited 180 ms.' }],
  },
  wait: {
    caption: 'The same 3,000 requests, all waiting for a slow courier. What differs is what each one holds in the meantime.',
    tables: [{ id: 't', x: 60, y: 60, w: 600, title: 'What one waiting request holds', cols: ['Style', 'Seen in', 'It holds', '3,000 of them'], rows: [['A thread each', 'Java, Python', '500 KB', '1.5 GB'], ['A note for the loop', 'Node.js, asyncio', '30 KB', '90 MB'], ['A goroutine', 'Go', '15 KB', '45 MB'], ['A virtual thread', 'Java 21 on', '15 KB', '45 MB'], ['A task', 'Rust', '5 KB', '15 MB']], marks: { 0: 'warn' } }],
    bars: [{ id: 'b', x: 60, y: 260, w: 600, title: 'With a limit of 400 threads', max: 3000, items: [{ name: 'Holding a thread', v: 400, tone: 'warn' }, { name: 'Still at the door', v: 2600, text: '2,600', tone: 'bad' }] }],
    texts: [{ id: 'e', x: 60, y: 370, t: 'Sizes are estimates. They depend on settings, and on what your code keeps beside them.' }],
  },
  stop: {
    caption: 'The collector looks through what’s still in use to learn what isn’t. More kept in memory means a longer look.',
    plots: [{ id: 'p', x: 70, y: 60, w: 600, h: 210, title: 'Memory in use, GB', xlabel: 'seconds', xmax: 30, ymax: 8, series: [{ name: 'kept', pts: [[0, 3], [30, 3]], tone: 'info' }, { name: 'with garbage', pts: [[0, 3], [10, 6], [10.2, 3], [20.2, 6], [20.4, 3], [30, 5.9]], tone: 'warn' }] }],
    bars: [{ id: 'b', x: 70, y: 345, w: 590, title: 'How long everyone stops, if the collector stops them', max: 250, items: [{ name: '3 GB kept', v: 240, text: '240 ms', tone: 'bad' }, { name: '30 MB kept', v: 2.4, text: '2 ms', tone: 'ok' }] }],
    texts: [{ id: 'e', x: 70, y: 430, t: 'Estimates for one kind of collector. Others work alongside, and hardly stop.' }],
  },
  start: {
    caption: 'A new copy, from nothing to its first answer. For a service that runs for weeks it’s a footnote. For one that starts each time, it’s the wait.',
    bars: [{ id: 'b', x: 60, y: 60, w: 600, title: 'Seconds before the first answer (estimates)', max: 3, items: [{ name: 'Rust', v: 0.02, text: '0.02' }, { name: 'Go', v: 0.05, text: '0.05' }, { name: 'Node.js', v: 0.4, text: '0.4' }, { name: 'Python', v: 0.6, text: '0.6' }, { name: 'Java', v: 2.5, text: '2.5', tone: 'warn' }] }],
    plots: [{ id: 'p', x: 70, y: 260, w: 590, h: 130, title: 'Java after that: how long one job takes, against its best', xlabel: 'seconds since it started', xmax: 20, ymax: 6, series: [{ name: 'times its best', pts: Array.from({ length: 41 }, (_, i) => [i / 2, 1 + 5 * Math.exp(-i / 6)] as [number, number]), tone: 'info' }] }],
  },
  decide: {
    caption: 'Three services, three answers, six weeks at most. The one in the middle is the answer people forget.',
    nodes: [
      { id: 'c', kind: 'doc', x: 120, y: 80, name: 'Covers', sub: 'computes' }, { id: 'p', kind: 'van', x: 360, y: 80, name: 'Partners', sub: 'waits' }, { id: 's', kind: 'db', x: 600, y: 80, name: 'Stock', sub: 'remembers' },
      { id: 'c2', kind: 'box', x: 120, y: 240, name: 'Same language', sub: 'compiled library', tone: 'ok' }, { id: 'p2', kind: 'box', x: 360, y: 240, name: 'No change', sub: 'the courier is slow', tone: 'ok' }, { id: 's2', kind: 'box', x: 600, y: 240, name: 'Rewrite', sub: 'no collector', tone: 'ok' },
    ],
    links: [{ from: 'c', to: 'c2', arrow: true }, { from: 'p', to: 'p2', arrow: true }, { from: 's', to: 's2', arrow: true }],
    bars: [{ id: 'b', x: 60, y: 350, w: 600, title: 'Weeks of work', max: 5, items: [{ name: 'Covers', v: 1 }, { name: 'Partners', v: 0 }, { name: 'Stock', v: 4 }] }],
  },
}
