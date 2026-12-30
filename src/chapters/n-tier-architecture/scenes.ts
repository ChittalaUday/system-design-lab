import type { Scene } from '../../scene/types.ts'

export const scenes: Record<string, Scene> = {
  password: {
    caption: 'Every page template opens the database itself, so every template carries the key.',
    nodes: [
      { id: 'a', kind: 'doc', x: 110, y: 80, name: 'home.html', sub: 'has the password' }, { id: 'b', kind: 'doc', x: 110, y: 220, name: 'spring.html', sub: 'has a typo', tone: 'bad' }, { id: 'c', kind: 'doc', x: 110, y: 360, name: '39 more', sub: 'have the password' },
      { id: 'd', kind: 'db', x: 420, y: 90, name: 'Database', sub: 'one password' }, { id: 'u', kind: 'users', x: 600, y: 330, name: 'Readers', sub: 'can read the password', tone: 'bad' }],
    links: [{ from: 'a', to: 'd', arrow: true }, { from: 'b', to: 'd', cut: true, label: 'fails' }, { from: 'c', to: 'd', arrow: true, bend: 50 }, { from: 'b', to: 'u', tone: 'bad', arrow: true, bend: 40, label: 'error page' }],
  },
  layers: {
    caption: 'Three jobs, in order. Each one only needs to know how to ask the next.',
    tables: [{ id: 't', x: 60, y: 60, w: 600, title: 'What happens when a reader presses Buy', cols: ['Layer', 'Its job', 'For this order'], rows: [['Presentation', 'show things, take input', 'draw the basket page'], ['Logic', 'apply the shop’s rules', 'check stock, take off 10%'], ['Data', 'keep and find facts', 'save order 5120']], marks: { '1': 'info' } }],
    nodes: [{ id: 'p', kind: 'laptop', x: 140, y: 270, name: 'Presentation' }, { id: 'l', kind: 'server', x: 360, y: 270, name: 'Logic', tone: 'info' }, { id: 'd', kind: 'db', x: 580, y: 270, name: 'Data' }],
    links: [{ from: 'p', to: 'l', arrow: true, label: 'buy this' }, { from: 'l', to: 'd', arrow: true, label: 'save this' }],
  },
  two: {
    caption: 'Same three jobs. The dashed boxes are machines, and moving them changes what breaks together.',
    zones: [{ id: 'z1', x: 30, y: 20, w: 300, h: 160, name: '1 tier' }, { id: 'z2', x: 30, y: 230, w: 300, h: 160, name: '2 tiers' }, { id: 'z3', x: 420, y: 230, w: 140, h: 160, name: 'Database' }],
    nodes: [
      { id: 'a1', kind: 'server', x: 95, y: 105, name: 'Pages' }, { id: 'a2', kind: 'server', x: 180, y: 105, name: 'Rules' }, { id: 'a3', kind: 'db', x: 270, y: 105, name: 'Data' },
      { id: 'b1', kind: 'server', x: 110, y: 315, name: 'Pages' }, { id: 'b2', kind: 'server', x: 250, y: 315, name: 'Rules', sub: 'has the password', tone: 'warn' }, { id: 'b3', kind: 'db', x: 490, y: 315, name: 'Data' }],
    links: [{ from: 'b2', to: 'b3', flow: 1, label: 'network' }],
  },
  three: {
    caption: 'The page machines can only talk to the rules machines. The network refuses everything else.',
    zones: [{ id: 'z1', x: 130, y: 70, w: 150, h: 250, name: 'Presentation tier' }, { id: 'z2', x: 330, y: 70, w: 150, h: 250, name: 'Logic tier' }, { id: 'z3', x: 550, y: 70, w: 150, h: 250, name: 'Data tier' }],
    nodes: [{ id: 'u', kind: 'users', x: 50, y: 160, name: 'Readers' }, { id: 'w', kind: 'server', x: 205, y: 160, name: 'Pages', sub: 'no password' }, { id: 'a', kind: 'server', x: 405, y: 160, name: 'Rules', sub: 'has the password', tone: 'info' }, { id: 'd', kind: 'db', x: 625, y: 160, name: 'Database' }],
    links: [{ from: 'u', to: 'w', flow: 1 }, { from: 'w', to: 'a', flow: 1 }, { from: 'a', to: 'd', flow: 0.6 }, { from: 'w', to: 'd', bend: 210, cut: true, label: 'refused by the network' }],
  },
  rush: {
    caption: 'The rules need fourteen processors and the pages need five. Each tier gets the machines it needs.',
    bars: [{ id: 'cpu', x: 60, y: 50, w: 600, title: 'Processors needed at 1,500 visits a second', max: 16, items: [{ name: 'Draw pages', v: 5.3, text: '5.3' }, { name: 'Apply rules', v: 13.7, text: '13.7', tone: 'warn' }, { name: 'Keep data', v: 1.4, text: '1.4' }] }],
    grids: [{ id: 'w', x: 60, y: 200, cols: 2, size: 44, title: '2 page machines', cells: Array(2).fill({ tone: 'info' }) }, { id: 'a', x: 260, y: 200, cols: 4, size: 44, title: '4 rules machines', cells: Array(4).fill({ tone: 'warn' }) }, { id: 'd', x: 550, y: 200, cols: 1, size: 44, title: '1 database', cells: [{ tone: 'info' }] }],
  },
  trips: {
    caption: 'Two extra trips on every order. Worth it when the middle does real work.',
    lanes: [{ id: 'l', x: 60, y: 30, w: 600, h: 380, span: 34, actors: ['Reader', 'Pages', 'Rules', 'Database'], msgs: [
      { from: 0, to: 1, t0: 0, t1: 1, label: 'buy' }, { from: 1, to: 2, t0: 4, t1: 5, label: 'place order', tone: 'info' }, { from: 2, to: 3, t0: 23, t1: 24, label: 'save', tone: 'info' }, { from: 3, to: 2, t0: 29, t1: 30, label: 'saved', tone: 'ok' }, { from: 2, to: 1, t0: 30.5, t1: 31.5, label: 'order 5120', tone: 'ok' }, { from: 1, to: 0, t0: 32.5, t1: 33.5, label: 'thank you', tone: 'ok' }],
      bars: [{ actor: 1, t0: 1, t1: 4, label: '3 ms', tone: 'info' }, { actor: 2, t0: 5, t1: 23, label: '20 ms', tone: 'warn' }, { actor: 3, t0: 24, t1: 29, label: '5 ms', tone: 'info' }] }],
  },
  now: {
    caption: 'The same kind of typo, a month later. This error names a machine that readers can’t reach.',
    nodes: [
      { id: 'b', kind: 'doc', x: 110, y: 110, name: 'summer.html', sub: 'has a typo', tone: 'warn' }, { id: 'u', kind: 'users', x: 110, y: 340, name: 'Readers', sub: 'learn nothing useful' },
      { id: 'l', kind: 'server', x: 370, y: 110, name: 'Logic', sub: 'holds the password', tone: 'ok' }, { id: 'd', kind: 'db', x: 610, y: 110, name: 'Database', tone: 'ok' }],
    links: [{ from: 'b', to: 'l', cut: true, label: 'timed out' }, { from: 'l', to: 'd', flow: 0.8 }, { from: 'b', to: 'u', arrow: true, label: 'error page' }, { from: 'u', to: 'l', bend: 40, cut: true, label: 'no way in' }],
  },
}
