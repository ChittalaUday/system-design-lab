import type { Scene } from '../../scene/types.ts'

// Tries and paid orders a second in the lab's own model: 750 orders/s, 1 s timeout, 3 retries, a 2 s pause at 4 s.
const tries: [number, number][] = [[0, 746], [1, 732], [2, 811], [3, 790], [4, 780], [5, 978], [6, 1365], [7, 2048], [8, 2754], [8.5, 4353], [9, 6513], [9.5, 5824], [10, 3193], [10.5, 1859], [11, 1969], [11.5, 2948], [12, 3672], [13, 2924], [14, 2746], [15, 3137], [16, 2862], [17, 2860], [18, 3231], [19, 3031], [20, 3086], [21, 2947], [22, 2894], [23, 2990], [24, 3183]]
const paid: [number, number][] = [[0, 725], [1, 707], [2, 784], [3, 761], [4, 751], [4.4, 453], [4.9, 66], [5.4, 0], [24, 0]]
const fan = (p: number): [number, number][] => Array.from({ length: 21 }, (_, i) => [i * 5, 100 * (1 - (1 - p) ** (i * 5))])
export const scenes: Record<string, Scene> = {
  outage: {
    caption: 'Payments is healthy again and working flat out. Almost none of the work turns into a paid order.',
    nodes: [{ id: 'u', kind: 'users', x: 80, y: 200, name: 'Readers' }, { id: 'c', kind: 'server', x: 320, y: 200, name: 'Checkout', fill: 0.9, tone: 'warn' }, { id: 'p', kind: 'server', x: 610, y: 200, name: 'Payments', sub: '100% busy', fill: 1, stack: 9, tone: 'bad' }],
    links: [{ from: 'u', to: 'c', flow: 1, label: '750 orders/s' }, { from: 'c', to: 'p', flow: 3, tone: 'bad', label: '3,000 calls/s', bend: 30 }, { from: 'p', to: 'c', dash: true, tone: 'bad', label: '0 answers in time', bend: 60 }],
  },
  timeout: {
    caption: 'After 0.4 seconds, 97 calls in 100 have answered. The other three are stuck, and waiting longer hardly helps.',
    plots: [{ id: 'p', x: 80, y: 60, w: 580, h: 310, title: 'Calls answered by then, %', xlabel: 'seconds since the call', series: [{ name: '', pts: [[0, 0], [0.1, 0], [0.1, 55], [0.2, 55], [0.2, 85], [0.3, 85], [0.3, 94], [0.4, 94], [0.4, 97], [2, 97], [2, 100], [2.5, 100]], tone: 'info' }], xmax: 2.5, ymax: 100, at: 0.45 }],
    texts: [{ id: 'a', x: 196, y: 210, t: 'Give up about here', size: 'md' }, { id: 'b', x: 196, y: 230, t: 'Too early: calls about to answer are thrown away' }, { id: 'c', x: 196, y: 248, t: 'Too late: 3 readers in 100 wait 2 seconds' }],
  },
  ghost: {
    caption: 'Checkout has moved on, but its first two calls are still in the queue. Payments does all three.',
    lanes: [{ id: 'l', x: 60, y: 24, w: 600, h: 410, span: 10, actors: ['Checkout', 'Payments'], msgs: [
      { from: 0, to: 1, t0: 0.3, t1: 0.9, label: 'pay, try 1' }, { from: 0, to: 1, t0: 2.6, t1: 3.2, label: 'pay, try 2', tone: 'warn' }, { from: 0, to: 1, t0: 4.9, t1: 5.5, label: 'pay, try 3', tone: 'warn' },
      { from: 1, to: 0, t0: 6.3, t1: 6.9, label: 'answer to try 1: too late', tone: 'bad' }, { from: 1, to: 0, t0: 7.7, t1: 8.3, label: 'answer to try 2: too late', tone: 'bad' }, { from: 1, to: 0, t0: 9.1, t1: 9.7, label: 'answer to try 3', tone: 'bad' }],
      bars: [{ actor: 1, t0: 0.9, t1: 6.3, tone: 'warn', label: 'in the queue' }, { actor: 1, t0: 6.3, t1: 9.1, tone: 'bad', label: 'working' }] }],
  },
  stuck: {
    caption: 'The same model you’ll use in the lab. The pause lasts from 4 to 6 seconds. The overload doesn’t end.',
    plots: [{ id: 'p', x: 70, y: 60, w: 600, h: 310, title: 'Calls to Payments each second', xlabel: 'seconds', series: [{ name: 'Tries', pts: tries, tone: 'bad' }, { name: 'Orders paid', pts: paid, tone: 'ok' }], xmax: 24, ymax: 7000 }],
    texts: [{ id: 'a', x: 180, y: 90, t: 'Pause ends at 6 s', align: 'middle' }, { id: 'b', x: 76, y: 318, t: 'Payments can do 1,000', align: 'start' }],
  },
  layers: {
    caption: 'Each layer politely makes three tries. By the bottom, one click has become 27 calls.',
    nodes: [{ id: 'a', kind: 'user', x: 90, y: 90, name: 'One click' }, { id: 'b', kind: 'laptop', x: 270, y: 90, name: 'Page' }, { id: 'c', kind: 'server', x: 270, y: 250, name: 'Checkout', tone: 'warn' }, { id: 'd', kind: 'server', x: 270, y: 390, name: 'Payments', tone: 'warn' }, { id: 'e', kind: 'db', x: 590, y: 390, name: 'Ledger', sub: 'already failing', tone: 'bad', stack: 9 }],
    links: [{ from: 'a', to: 'b', flow: 0.3, label: '1' }, { from: 'b', to: 'c', flow: 0.8, label: '3 tries' }, { from: 'c', to: 'd', flow: 1.6, tone: 'warn', label: '3 × 3 = 9' }, { from: 'd', to: 'e', flow: 3, tone: 'bad', label: '3 × 3 × 3 = 27' }],
  },
  fixes: {
    caption: 'Orders lost because of one two-second pause, counted 20 seconds after it ended. 750 orders arrive each second.',
    bars: [{ id: 'b', x: 40, y: 80, w: 640, title: 'Orders lost, measured in the lab’s model', max: 16000, items: [
      { name: 'Retry at once', v: 15500, text: '15,500 and rising', tone: 'bad' }, { name: 'Growing, random wait', v: 13000, text: '13,000 and rising', tone: 'bad' }, { name: 'Retries capped at 10%', v: 4300, text: '4,300', tone: 'warn' }, { name: 'Short queue', v: 1500, text: '1,500', tone: 'info' }, { name: 'Short queue and random wait', v: 480, text: '480', tone: 'ok' }] }],
    texts: [{ id: 'n', x: 40, y: 250, t: 'The first two never recover. The other three do.' }],
  },
  fan: {
    caption: 'Each machine is slow once in a hundred calls. Ask a hundred of them, and most pages meet a slow one.',
    plots: [{ id: 'p', x: 80, y: 60, w: 580, h: 310, title: 'Pages that meet at least one slow answer, %', xlabel: 'machines asked for one page', series: [{ name: 'slow 1 in 100', pts: fan(0.01), tone: 'bad' }, { name: 'slow 1 in 1,000', pts: fan(0.001), tone: 'info' }], xmax: 100, ymax: 100 }],
  },
  hedge: {
    caption: 'Copy A is stuck. After a short wait the page asks copy B as well, and takes whichever answer comes first.',
    lanes: [{ id: 'l', x: 60, y: 30, w: 600, h: 380, span: 10, actors: ['Copy A', 'Search page', 'Copy B'], msgs: [
      { from: 1, to: 0, t0: 0.4, t1: 1.1, label: 'find “fog”' }, { from: 1, to: 2, t0: 4, t1: 4.7, label: 'find “fog”', tone: 'info' }, { from: 2, to: 1, t0: 6, t1: 6.7, label: 'answer', tone: 'ok' }, { from: 1, to: 0, t0: 7.6, t1: 8.3, label: 'never mind' }],
      bars: [{ actor: 0, t0: 1.1, t1: 8.3, tone: 'warn', label: 'stuck' }, { actor: 2, t0: 4.7, t1: 6, tone: 'ok', label: 'quick' }] }],
  },
}
