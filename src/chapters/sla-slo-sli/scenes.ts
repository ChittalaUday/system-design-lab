import type { SCell, Scene } from '../../scene/types.ts'

const PAGES = 500, LATE = [87, 211, 298, 440]
const mean = ((PAGES - LATE.length) * 0.25 + LATE.length * 4) / PAGES
const month = 720 // hours in 30 days
const left = (burn: number): [number, number][] => [[0, 100], [30 / burn, 0]]
// Broken from minute 60 to 90, burning 300 times too fast. Each line is the burn rate over its window.
const over = (win: number): [number, number][] => Array.from({ length: 61 }, (_, i) => { const t = 30 + i * 2.5, bad = Math.max(0, Math.min(t, 90) - Math.max(t - win, 60)); return [t - 30, (300 * bad) / win] })
const ALLOW: [string, number][] = [['99%', 0.01], ['99.5%', 0.005], ['99.9%', 0.001], ['99.95%', 0.0005], ['99.99%', 0.0001]]
const time = (h: number) => (h >= 1 ? `${+h.toFixed(1)} h` : `${+(h * 60).toFixed(1)} min`)
export const scenes: Record<string, Scene> = {
  answers: {
    caption: 'All three are telling the truth. Only one of them has seen the readers who waited.',
    nodes: [{ id: 't', kind: 'user', x: 120, y: 100, name: 'Theo', sub: 'servers: 100% up', tone: 'ok' }, { id: 'm', kind: 'user', x: 360, y: 100, name: 'Mara', sub: 'average: 0.28 s', tone: 'ok' }, { id: 'p', kind: 'user', x: 600, y: 100, name: 'Priya', sub: '8 in 1,000 wait 4 s', tone: 'warn' }, { id: 's', kind: 'shop', x: 360, y: 320, name: 'Inkwell', sub: 'is it fast?' }],
    links: [{ from: 't', to: 's', label: 'yes' }, { from: 'm', to: 's', label: 'yes' }, { from: 'p', to: 's', label: 'not for everyone', tone: 'warn' }],
  },
  average: {
    caption: `500 pages. Four of them took 4 seconds, and the average is still ${mean.toFixed(2)} seconds.`,
    grids: [{ id: 'g', x: 60, y: 80, cols: 50, size: 26, wide: 12, title: 'One square is one page. Solid red took 4 seconds', cells: Array.from({ length: PAGES }, (_, i): SCell => (LATE.includes(i) ? { tone: 'bad', solid: true } : { tone: 'ok' })) }],
    texts: [{ id: 'a', x: 60, y: 385, t: `Average: ${mean.toFixed(2)} s`, size: 'lg' }, { id: 'b', x: 360, y: 385, t: `Good pages: ${((1 - LATE.length / PAGES) * 100).toFixed(1)}%`, size: 'lg' }],
  },
  edge: {
    caption: 'The shop server can’t count the pages that never reached it.',
    nodes: [{ id: 'u', kind: 'phone', x: 80, y: 130, name: 'Reader', sub: 'counts everything' }, { id: 'l', kind: 'lb', x: 350, y: 130, name: 'Load balancer', sub: 'good place to count', tone: 'info' }, { id: 's', kind: 'server', x: 620, y: 130, name: 'Shop server', sub: 'sees what arrives' }],
    links: [{ from: 'u', to: 'l', flow: 1.4, label: '100 pages' }, { from: 'l', to: 's', flow: 1.2, label: '97 arrive' }],
    tables: [{ id: 't', x: 130, y: 280, w: 460, title: 'Good pages, depending on who counts', cols: ['Counted at', 'Good', 'All', 'Result'], rows: [['Load balancer', 97, 100, '97%'], ['Shop server', 97, 97, '100%']], marks: { '0': 'info' } }],
  },
  target: {
    caption: 'How long you could be completely down in 30 days, for each target.',
    bars: [{ id: 'b', x: 60, y: 110, w: 600, title: 'What each target allows in 30 days', items: ALLOW.map(([name, a]) => ({ name, v: a * month, text: time(a * month), tone: name === '99.9%' ? 'info' as const : 'plain' as const })) }],
    texts: [{ id: 't', x: 60, y: 285, t: 'Error budget = 100% − target', size: 'md', mono: true }, { id: 'u', x: 60, y: 312, t: 'At 99.9% of 26 million pages, that’s 26,000 bad ones.', size: 'md' }],
  },
  contract: {
    caption: 'Bad pages in every 10,000. You act at the target, so that you never reach the contract.',
    bars: [{ id: 'b', x: 60, y: 110, w: 600, title: 'Bad pages in every 10,000', items: [{ name: 'A normal month', v: 2, text: '2', tone: 'ok' }, { name: 'Our target, 99.9%', v: 10, text: '10: we stop and mend', tone: 'warn' }, { name: 'Contract, 99.5%', v: 50, text: '50: we pay', tone: 'bad' }] }],
  },
  burn: {
    caption: 'The budget should last 30 days. A slow query spends it in under four.',
    plots: [{ id: 'p', x: 80, y: 70, w: 600, h: 300, title: 'Error budget left, %', xlabel: 'days', xmax: 30, ymax: 100, series: [{ name: ' ', pts: left(1), tone: 'ok' }, { name: '  ', pts: left(2), tone: 'warn' }, { name: '   ', pts: left(8), tone: 'bad' }] }],
    texts: [{ id: 'a', x: 142, y: 285, t: 'burn rate 8', size: 'md', tone: 'bad' }, { id: 'b', x: 265, y: 230, t: 'burn rate 2', size: 'md', tone: 'warn' }, { id: 'c', x: 440, y: 230, t: 'burn rate 1', size: 'md', tone: 'ok' }],
  },
  looks: {
    caption: 'Broken for half an hour. The last hour looks bad for an hour more. The last five minutes clear almost at once.',
    plots: [{ id: 'p', x: 80, y: 70, w: 600, h: 300, title: 'Burn rate over each window. The alarm’s line is at 14', xlabel: 'minutes', xmax: 150, ymax: 300, series: [{ name: ' ', pts: over(60), tone: 'info' }, { name: '  ', pts: over(5), tone: 'bad' }, { name: '   ', pts: [[0, 14], [150, 14]], dash: true }] }],
    texts: [{ id: 'a', x: 210, y: 130, t: 'last 5 min', size: 'md', tone: 'bad', align: 'end' }, { id: 'b', x: 455, y: 215, t: 'last hour', size: 'md', tone: 'info' }, { id: 'c', x: 672, y: 348, t: 'it rings above this', size: 'sm', align: 'end' }],
  },
  policy: {
    caption: 'Agreed on a quiet day, and signed by all three.',
    tables: [{ id: 't', x: 60, y: 90, w: 600, title: 'What we do with the error budget', cols: ['Left', 'Then'], rows: [['More than half', 'ship when ready'], ['Less than half', 'ship smaller, one at a time'], ['None', 'repairs only, until it recovers']], marks: { '2': 'bad' } }],
    nodes: [{ id: 'm', kind: 'user', x: 150, y: 310, name: 'Mara' }, { id: 'th', kind: 'user', x: 360, y: 310, name: 'Theo' }, { id: 'p', kind: 'user', x: 570, y: 310, name: 'Priya' }],
  },
}
