import type { SCell, Scene } from '../../scene/types.ts'

const pool = (n: number, stuck: number): SCell[] => Array.from({ length: n }, (_, i) => i < stuck ? { tone: 'bad', solid: true } : { tone: 'ok' })
const need = (hold: number) => Math.round(200 * hold)
const heard = (bad: (i: number) => 0 | 1 | 2): SCell[] => Array.from({ length: 25 }, (_, i) => ({ tone: (['ok', 'warn', 'bad'] as const)[bad(i)], solid: bad(i) === 2 }))
export const scenes: Record<string, Scene> = {
  frozen: {
    caption: 'Nothing has crashed. Every worker in checkout is waiting politely for a star rating.',
    nodes: [{ id: 'u', kind: 'users', x: 80, y: 100, name: 'Readers', sub: 'can’t pay' }, { id: 'w', kind: 'server', x: 340, y: 100, name: 'Checkout', sub: '60 of 60 busy', fill: 1, stack: 7, tone: 'bad' }, { id: 'r', kind: 'db', x: 620, y: 100, name: 'Reviews', sub: '8 s an answer', tone: 'warn' }],
    links: [{ from: 'u', to: 'w', flow: 1.5 }, { from: 'w', to: 'r', flow: 0.3, tone: 'warn', label: 'how many stars?' }],
    grids: [{ id: 'g', x: 60, y: 220, cols: 20, size: 30, title: 'Checkout’s 60 workers: all waiting', cells: pool(60, 60) }],
  },
  sum: {
    caption: 'Workers needed for 200 pages a second. The dashed line is what checkout has.',
    bars: [{ id: 'b', x: 60, y: 90, w: 600, limit: 60, title: 'Workers needed, by how long each page takes', items: [['0.1 s, a normal day', 0.1], ['0.6 s, timeout of ½ s', 0.6], ['1.1 s, timeout of 1 s', 1.1], ['8.1 s, no timeout', 8.1]].map(([n, h]) => ({ name: String(n), v: need(+h), text: need(+h).toLocaleString('en'), tone: need(+h) > 60 ? 'bad' as const : 'ok' as const })) }],
    texts: [{ id: 't', x: 60, y: 230, t: 'Workers needed = pages a second × seconds each', size: 'md', mono: true }],
  },
  timeout: {
    caption: 'A timeout frees the worker. But the next reader’s page asks again, and waits again.',
    lanes: [{ id: 'l', x: 50, y: 20, w: 620, h: 410, span: 10, actors: ['Readers', 'Checkout', 'Reviews'], msgs: [
      { from: 0, to: 1, t0: 0.2, t1: 0.7, label: 'reader 1 pays' }, { from: 1, to: 2, t0: 0.9, t1: 1.6, label: 'stars?', lost: true }, { from: 1, to: 0, t0: 3.6, t1: 4.1, label: 'at last', tone: 'warn' },
      { from: 0, to: 1, t0: 4.8, t1: 5.3, label: 'reader 2 pays' }, { from: 1, to: 2, t0: 5.5, t1: 6.2, label: 'stars?', lost: true }, { from: 1, to: 0, t0: 8.2, t1: 8.7, label: 'at last', tone: 'warn' }],
    bars: [{ actor: 1, t0: 0.9, t1: 3.6, label: 'waits ½ s' }, { actor: 1, t0: 5.5, t1: 8.2, label: 'waits ½ s' }] }],
  },
  states: {
    caption: 'Closed lets calls through. Open refuses them. Half-open sends a few to find out.',
    nodes: [{ id: 'c', kind: 'lock', x: 130, y: 110, name: 'Closed', sub: 'calls pass, counted', tone: 'ok' }, { id: 'o', kind: 'lock', x: 590, y: 110, name: 'Open', sub: 'no calls at all', tone: 'bad' }, { id: 'h', kind: 'lock', x: 360, y: 350, name: 'Half-open', sub: 'a few trial calls', tone: 'warn' }],
    links: [{ from: 'c', to: 'o', arrow: true, tone: 'bad', label: 'too many fail' }, { from: 'o', to: 'h', arrow: true, bend: -100, label: 'timer runs out' }, { from: 'h', to: 'o', arrow: true, tone: 'bad', bend: -100, label: 'one fails' }, { from: 'h', to: 'c', arrow: true, tone: 'ok', label: 'all succeed' }],
  },
  count: {
    caption: 'The same breaker, two bad days. Only the second should open it.',
    grids: [{ id: 'a', x: 60, y: 70, cols: 25, size: 40, wide: 24, title: 'A one-second hiccup: 20% of the last five seconds', cells: heard(i => (i >= 10 && i < 15 ? 2 : 0)) }, { id: 'b', x: 60, y: 200, cols: 25, size: 40, wide: 24, title: 'Half the calls hang: 50%, and it won’t stop', cells: heard(() => 1) }],
    texts: [{ id: 't', x: 60, y: 290, t: 'Open at 30%: above the first, below the second.', size: 'md' }],
  },
  instead: {
    caption: 'Decide on a quiet day what each page shows when a part of it is missing.',
    tables: [{ id: 't', x: 70, y: 80, w: 580, title: 'If this breaker is open, show', cols: ['Part', 'Instead', 'Is that all right?'], rows: [['Stars', 'the page without them', 'yes'], ['Suggestions', 'this week’s bestsellers', 'yes'], ['Delivery date', '“3 to 5 days”', 'yes, if it’s true'], ['Card payment', '“try again shortly”', 'it has to be']], marks: { '3': 'warn' } }],
  },
  pools: {
    caption: 'With a pool for each dependency, a slow one can only fill its own.',
    grids: [{ id: 'a', x: 60, y: 60, cols: 20, size: 30, title: 'One pool of 60: stars take everything', cells: pool(60, 60) }, { id: 'b', x: 60, y: 220, cols: 5, size: 30, title: 'Stars: 15', cells: pool(15, 15) }, { id: 'c', x: 260, y: 220, cols: 5, size: 30, title: 'Payment: 15', cells: pool(15, 0) }, { id: 'd', x: 460, y: 220, cols: 6, size: 30, title: 'Everything else: 30', cells: pool(30, 0) }],
  },
}
