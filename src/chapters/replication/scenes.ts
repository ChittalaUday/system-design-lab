import type { Scene } from '../../scene/types.ts'

const cells = (n: number, have: number, bad = false) => Array.from({ length: n }, (_, i) => (i < have ? { t: String(i + 1), tone: 'ok' as const } : bad ? { t: String(i + 1), tone: 'bad' as const } : { tone: 'dim' as const }))
export const scenes: Record<string, Scene> = {
  gone: {
    caption: 'The review went into one copy. The page was read from the other.',
    nodes: [{ id: 'u', kind: 'user', x: 80, y: 220, name: 'Reader', sub: '“Where is it?”', tone: 'warn' }, { id: 'w', kind: 'server', x: 290, y: 220, name: 'Shop' }, { id: 'a', kind: 'db', x: 580, y: 100, name: 'Leeds 1', sub: 'has the review', tone: 'ok' }, { id: 'b', kind: 'db', x: 580, y: 340, name: 'Leeds 2', sub: 'doesn’t have it yet', tone: 'warn' }],
    links: [{ from: 'u', to: 'w' }, { from: 'w', to: 'a', arrow: true, tone: 'ok', label: '1. post it' }, { from: 'w', to: 'b', arrow: true, tone: 'warn', label: '2. refresh' }],
  },
  one: {
    caption: 'All writes go to the primary. It sends its log to the followers, and they answer most of the reads.',
    zones: [{ id: 'l', x: 230, y: 20, w: 250, h: 420, name: 'Leeds' }, { id: 'r', x: 510, y: 20, w: 190, h: 420, name: 'Rotterdam' }],
    nodes: [{ id: 'w', kind: 'server', x: 80, y: 230, name: 'Shop' }, { id: 'p', kind: 'db', x: 380, y: 110, name: 'Leeds 1', sub: 'primary', tone: 'info' }, { id: 'a', kind: 'db', x: 380, y: 340, name: 'Leeds 2', sub: 'follower' }, { id: 'b', kind: 'db', x: 610, y: 230, name: 'Rotterdam', sub: 'follower' }],
    links: [{ from: 'w', to: 'p', flow: 0.6, tone: 'info', label: 'writes' }, { from: 'w', to: 'a', flow: 2, label: 'reads' }, { from: 'p', to: 'a', arrow: true, flow: 0.6, label: 'log' }, { from: 'p', to: 'b', arrow: true, flow: 0.6, label: 'log' }],
  },
  lag: {
    caption: 'The refresh got there before the log did. A second later it would have worked.',
    lanes: [{ id: 'l', x: 60, y: 24, w: 600, h: 400, span: 10, actors: ['Reader', 'Leeds 1', 'Leeds 2'], msgs: [
      { from: 0, to: 1, t0: 0.5, t1: 1.6, label: 'post my review', tone: 'info' }, { from: 1, to: 0, t0: 2, t1: 3, label: 'saved', tone: 'ok' },
      { from: 0, to: 2, t0: 3.8, t1: 5, label: 'show my reviews' }, { from: 2, to: 0, t0: 5.4, t1: 6.6, label: 'none', tone: 'bad' },
      { from: 1, to: 2, t0: 2.2, t1: 8, label: 'log', tone: 'warn' }], bars: [{ actor: 2, t0: 1.6, t1: 8, tone: 'warn', label: 'behind' }] }],
  },
  wait: {
    caption: 'Half a millisecond buys a second copy next door. A copy in another country costs twelve.',
    bars: [
      { id: 'ms', x: 60, y: 70, w: 600, title: 'Time to save one write', items: [{ name: 'Wait for nobody', v: 2, text: '2 ms' }, { name: 'Wait for Leeds 2', v: 2.5, text: '2.5 ms', tone: 'ok' }, { name: 'Wait for Rotterdam too', v: 14, text: '14 ms', tone: 'warn' }] },
      { id: 'lost', x: 60, y: 230, w: 600, title: 'Saved writes lost in a crash, at 400 a second and 0.1 s behind', items: [{ name: 'Wait for nobody', v: 40, text: '40', tone: 'bad' }, { name: 'Wait for Leeds 2', v: 0, text: '0', tone: 'ok' }, { name: 'Wait for Rotterdam too', v: 0, text: '0', tone: 'ok' }] },
    ],
  },
  over: {
    caption: 'Leeds 2 takes over with the log it has. Writes 9 to 12 were saved, and now they never happened.',
    grids: [{ id: 'a', x: 110, y: 80, cols: 12, size: 42, title: 'Leeds 1, the old primary: down', cells: cells(12, 8, true) }, { id: 'b', x: 110, y: 200, cols: 12, size: 42, title: 'Leeds 2: the new primary', cells: cells(12, 8) }, { id: 'c', x: 110, y: 320, cols: 12, size: 42, title: 'Rotterdam: a little further behind', cells: cells(12, 6) }],
  },
  own: {
    caption: 'The reader’s page remembers “I wrote at 912”. A copy that has only got to 907 isn’t good enough.',
    nodes: [{ id: 'u', kind: 'user', x: 90, y: 220, name: 'Reader', sub: 'wrote at 912', tone: 'info' }, { id: 'w', kind: 'server', x: 290, y: 220, name: 'Shop', sub: 'who has 912?' }, { id: 'b', kind: 'db', x: 580, y: 80, name: 'Rotterdam', sub: 'at 907', tone: 'warn' }, { id: 'a', kind: 'db', x: 580, y: 220, name: 'Leeds 2', sub: 'at 915', tone: 'ok' }, { id: 'p', kind: 'db', x: 580, y: 360, name: 'Leeds 1', sub: 'primary, at 916' }],
    links: [{ from: 'u', to: 'w' }, { from: 'w', to: 'b', dash: true, label: 'too old' }, { from: 'w', to: 'a', arrow: true, tone: 'ok', label: 'read here' }, { from: 'w', to: 'p', dash: true, label: 'if nobody else' }],
  },
  two: {
    caption: 'Both prices were saved, each in good faith. When the logs meet, one of them has to go.',
    nodes: [{ id: 'm', kind: 'user', x: 90, y: 110, name: 'Mara', sub: 'in Leeds' }, { id: 's', kind: 'user', x: 90, y: 340, name: 'A buyer', sub: 'in Rotterdam' }, { id: 'a', kind: 'db', x: 380, y: 110, name: 'Leeds', sub: '£9.99', tone: 'info' }, { id: 'b', kind: 'db', x: 380, y: 340, name: 'Rotterdam', sub: '£11.99', tone: 'info' }, { id: 'c', kind: 'doc', x: 620, y: 225, name: 'Which one?', sub: 'a rule must decide', tone: 'warn' }],
    links: [{ from: 'm', to: 'a', arrow: true, label: 'price: £9.99' }, { from: 's', to: 'b', arrow: true, label: 'price: £11.99' }, { from: 'a', to: 'b', dash: true, label: 'logs cross' }, { from: 'a', to: 'c', tone: 'warn' }, { from: 'b', to: 'c', tone: 'warn' }],
  },
}
