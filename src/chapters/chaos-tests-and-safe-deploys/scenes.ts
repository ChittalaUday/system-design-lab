import type { SCell, Scene } from '../../scene/types.ts'

const fleet = (n: number, at: (i: number) => SCell) => Array.from({ length: n }, (_, i) => at(i))
const now: SCell = { t: '42', solid: true, tone: 'bad' }
export const scenes: Record<string, Scene> = {
  friday: {
    caption: 'Eight servers every fifteen seconds. Ninety seconds after the button, all 48 are failing 1 order in 10.',
    nodes: [{ id: 'u', kind: 'users', x: 360, y: 60, name: 'Every reader', sub: '6,000 orders a minute' }, { id: 'a', kind: 'lb', x: 130, y: 208, name: 'Leeds' }, { id: 'b', kind: 'lb', x: 360, y: 208, name: 'Rotterdam' }, { id: 'c', kind: 'lb', x: 590, y: 208, name: 'Singapore' }],
    links: [{ from: 'u', to: 'a', flow: 1 }, { from: 'u', to: 'b', flow: 1 }, { from: 'u', to: 'c', flow: 1 }],
    grids: [0, 1, 2].map(z => ({ id: 'g' + z, x: 50 + z * 230, y: 272, cols: 4, size: 32, wide: 40, cells: fleet(16, () => now) })),
  },
  radius: {
    caption: 'The same bug, noticed after the same ten minutes. The only difference is how many servers had it.',
    bars: [{ id: 'b', x: 50, y: 110, w: 620, title: 'Orders lost in ten minutes, failing 1 in 10', items: [{ name: 'All 48 servers', v: 6000, text: '6,000', tone: 'bad' }, { name: 'One place, 16 servers', v: 2000, text: '2,000', tone: 'warn' }, { name: '3 servers', v: 375, text: '375', tone: 'info' }, { name: '1 server', v: 125, text: '125', tone: 'info' }] }],
  },
  canary: {
    caption: 'Three servers meet the new release first. The other 45 show what normal looks like at the same moment.',
    nodes: [{ id: 'u', kind: 'users', x: 80, y: 220, name: 'Readers' }, { id: 'o', kind: 'server', x: 340, y: 100, name: '45 servers on 41', sub: '0.2% failing', tone: 'ok' }, { id: 'n', kind: 'server', x: 340, y: 340, name: '3 servers on 42', sub: '10.1% failing', tone: 'bad' }, { id: 'j', kind: 'doc', x: 600, y: 220, name: 'Compare', sub: 'worse by 9.9: go back', tone: 'warn' }],
    links: [{ from: 'u', to: 'o', flow: 2, label: '94 in 100' }, { from: 'u', to: 'n', flow: 0.4, label: '6 in 100' }, { from: 'o', to: 'j', arrow: true }, { from: 'n', to: 'j', arrow: true }],
  },
  bake: {
    caption: 'This release leaks memory. Stop watching after three minutes and it looks perfect.',
    plots: [{ id: 'p', x: 80, y: 60, w: 580, h: 300, title: 'Orders failing on the canary, %', xlabel: 'minutes since the canary started', series: [{ name: '', pts: [[0, 0.2], [8, 0.2], [8.2, 30], [12, 30]], tone: 'bad' }], xmax: 12, ymax: 40, at: 3 }],
    texts: [{ id: 'a', x: 236, y: 180, t: 'A three-minute watch ends here', size: 'md' }, { id: 'b', x: 236, y: 200, t: 'By minute five, every server has the leak' }],
  },
  undo: {
    caption: 'Renaming a column in four releases. At every row, you can go back one step and nothing breaks.',
    tables: [{ id: 't', x: 40, y: 110, w: 640, title: 'Renaming “post_code” to “postcode”', cols: ['Release', 'Old column', 'New column', 'Go back safely?'], rows: [['42', 'write, read', 'write', 'yes, to 41'], ['copy old rows', 'write, read', 'filled in', 'yes'], ['43', 'write', 'write, read', 'yes, to 42'], ['44', 'unused', 'write, read', 'yes, to 43 *'], ['45', 'deleted', 'write, read', 'yes, without that data']], marks: { '4,3': 'warn' } }],
    texts: [{ id: 'n', x: 40, y: 275, t: '* Rows written since 44 lack the old column. 43 reads only the new one, so it doesn’t mind.' }],
  },
  chaos: {
    caption: 'One server was switched off on purpose. The surprise was how long orders kept going to it.',
    nodes: [{ id: 'u', kind: 'users', x: 80, y: 130, name: 'Readers' }, { id: 'l', kind: 'lb', x: 290, y: 130, name: 'Load balancer', sub: 'waits 3 minutes', tone: 'warn' }, { id: 's', kind: 'server', x: 590, y: 70, name: '47 servers', tone: 'ok' }, { id: 'd', kind: 'server', x: 590, y: 220, name: 'Switched off', off: true }],
    links: [{ from: 'u', to: 'l', flow: 1.5 }, { from: 'l', to: 's', flow: 1.5, tone: 'ok' }, { from: 'l', to: 'd', flow: 0.5, tone: 'bad', label: '125 orders a minute' }],
    bars: [{ id: 'b', x: 60, y: 330, w: 600, title: 'Orders lost to one dead server, in the lab’s model', items: [{ name: 'Dropped after 3 minutes', v: 340, text: 'about 340', tone: 'bad' }, { name: 'After 1 minute', v: 85, text: 'about 85', tone: 'warn' }, { name: 'After 30 seconds', v: 30, text: 'about 30', tone: 'info' }] }],
  },
}
