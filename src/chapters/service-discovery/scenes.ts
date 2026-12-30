import type { SNode, Scene } from '../../scene/types.ts'

const srv = (id: string, x: number, y: number, sub: string, tone?: SNode['tone']): SNode => ({ id, kind: 'server', x, y, name: `Stock ${id}`, sub, tone })
export const scenes: Record<string, Scene> = {
  wiki: {
    caption: 'The page was right on Tuesday. Two of its four addresses no longer exist, and two new servers get no work.',
    tables: [{ id: 't', x: 60, y: 70, w: 600, title: 'Wiki: “Stock servers”. Last edited Tuesday, by Theo', cols: ['Address', 'Is anybody there?'], rows: [['10.0.1.11', 'yes'], ['10.0.1.12', 'no, replaced on Wednesday'], ['10.0.1.13', 'yes'], ['10.0.1.14', 'no, crashed on Thursday']], marks: { '1': 'bad', '3': 'bad' } }],
    nodes: [{ id: 'c', kind: 'laptop', x: 110, y: 310, name: 'Checkout', sub: 'reads the page' }, srv('.17', 380, 310, 'idle', 'dim'), srv('.18', 560, 310, 'idle', 'dim')],
    texts: [{ id: 'n', x: 470, y: 400, t: 'Running, and not on the page', size: 'md', align: 'middle' }],
  },
  registry: {
    caption: 'Servers report that they’re alive. Callers ask who is there, then call them directly.',
    nodes: [srv('.11', 600, 80, 'reports'), srv('.17', 600, 225, 'reports'), srv('.18', 600, 370, 'reports'), { id: 'r', kind: 'db', x: 330, y: 80, name: 'Registry', sub: '.11  .17  .18', tone: 'info' }, { id: 'c', kind: 'laptop', x: 90, y: 300, name: 'Checkout', sub: 'keeps a copy' }],
    links: [{ from: '.11', to: 'r', flow: 0.7, label: 'I’m alive' }, { from: '.17', to: 'r', flow: 0.7 }, { from: '.18', to: 'r', flow: 0.7 }, { from: 'r', to: 'c', dash: true, flow: 0.5, label: 'the list' }, { from: 'c', to: '.17', flow: 1.5, label: 'the real call' }],
  },
  enrol: {
    caption: 'Above, the server signs itself in. Below, something that watches the servers does it for them.',
    nodes: [srv('.17', 110, 90, 'signs in, reports'), { id: 'r1', kind: 'db', x: 600, y: 90, name: 'Registry' }, srv('.18', 110, 310, 'knows nothing of this'), { id: 'p', kind: 'box', x: 360, y: 310, name: 'Platform', sub: 'checks its health', tone: 'info' }, { id: 'r2', kind: 'db', x: 600, y: 310, name: 'Registry' }],
    links: [{ from: '.17', to: 'r1', arrow: true, flow: 0.8, label: 'I’m at 10.0.1.17' }, { from: 'p', to: '.18', arrow: true, flow: 0.8, label: 'well?' }, { from: 'p', to: 'r2', arrow: true, flow: 0.8, label: '.18 is ready' }],
    texts: [{ id: 'a', x: 40, y: 30, t: 'Self-registration', size: 'md' }, { id: 'b', x: 40, y: 250, t: 'Third-party registration', size: 'md' }],
  },
  who: {
    caption: 'The list has to be read by somebody: each caller, or one balancer in front.',
    nodes: [{ id: 'c1', kind: 'laptop', x: 100, y: 110, name: 'Checkout', sub: 'has the list, picks', tone: 'info' }, srv('.11', 600, 60, 'busy'), srv('.17', 600, 170, 'free'), { id: 'c2', kind: 'laptop', x: 100, y: 345, name: 'Checkout', sub: 'knows one address' }, { id: 'l', kind: 'lb', x: 350, y: 345, name: 'Balancer', sub: 'has the list, picks', tone: 'info' }, srv('.12', 600, 290, 'busy'), srv('.18', 600, 400, 'free')],
    links: [{ from: 'c1', to: '.11', dash: true }, { from: 'c1', to: '.17', flow: 1.2 }, { from: 'c2', to: 'l', flow: 1.2 }, { from: 'l', to: '.12', dash: true }, { from: 'l', to: '.18', flow: 1.2 }],
    texts: [{ id: 'a', x: 40, y: 34, t: 'Client-side discovery', size: 'md' }, { id: 'b', x: 40, y: 270, t: 'Server-side discovery', size: 'md' }],
  },
  late: {
    caption: 'The server dies at 3 seconds. Checkout hears about it at 13, and calls a dead address until then.',
    lanes: [{ id: 'l', x: 40, y: 20, w: 640, h: 420, span: 16, actors: ['Stock .14', 'Registry', 'Checkout'], msgs: [
      { from: 0, to: 1, t0: 0, t1: 0.7, label: 'alive' }, { from: 0, to: 1, t0: 3, t1: 3.7, label: 'alive' }, { from: 1, to: 2, t0: 5, t1: 5.7, label: 'list, with .14' }, { from: 2, to: 0, t0: 7, t1: 8, label: 'call', lost: true, tone: 'bad' }, { from: 2, to: 0, t0: 10.3, t1: 11.3, label: 'call', lost: true, tone: 'bad' }, { from: 1, to: 2, t0: 13, t1: 13.7, label: 'list, without .14', tone: 'ok' }],
    bars: [{ actor: 0, t0: 3.2, t1: 15.5, tone: 'bad', label: 'dead' }, { actor: 1, t0: 3.8, t1: 9.7, tone: 'warn', label: 'waiting' }] }],
  },
  silence: {
    caption: 'One cable fails. The registry hears nothing from five healthy servers.',
    nodes: [{ id: 'r', kind: 'db', x: 90, y: 90, name: 'Registry', sub: 'five are silent', tone: 'warn' }, { id: 'c', kind: 'laptop', x: 90, y: 340, name: 'Checkout', sub: 'reaches all six' }, { id: 'w', kind: 'box', x: 370, y: 90, name: 'Switch', sub: 'broken', tone: 'bad' }, srv('.11', 620, 90, 'fine', 'ok'), srv('.12', 620, 215, 'fine', 'ok'), srv('.13', 620, 340, 'fine', 'ok')],
    links: [{ from: 'r', to: 'w', cut: true }, { from: 'w', to: '.11', dash: true }, { from: 'w', to: '.12', dash: true }, { from: 'c', to: '.11', flow: 1 }, { from: 'c', to: '.12', flow: 1 }, { from: 'c', to: '.13', flow: 1 }],
    texts: [{ id: 't', x: 620, y: 420, t: '… and three more', size: 'md', align: 'middle' }],
  },
  bye: {
    caption: 'It leaves the list first and stops later. The callers never see it go.',
    lanes: [{ id: 'l', x: 40, y: 20, w: 640, h: 420, span: 14, actors: ['Stock .13', 'Registry', 'Checkout'], msgs: [
      { from: 2, to: 0, t0: 0.3, t1: 1.3, label: 'call' }, { from: 0, to: 1, t0: 2, t1: 2.7, label: 'I’m leaving', tone: 'warn' }, { from: 2, to: 0, t0: 3.6, t1: 4.6, label: 'call, still answered', tone: 'ok' }, { from: 1, to: 2, t0: 6, t1: 6.7, label: 'list, without .13', tone: 'ok' }],
    bars: [{ actor: 0, t0: 2.2, t1: 10, tone: 'warn', label: '8 s' }, { actor: 0, t0: 10.6, t1: 13.6, tone: 'dim', label: 'stopped' }] }],
  },
  mesh: {
    caption: 'In a mesh, every program talks to the proxy beside it. The proxies hold the list.',
    zones: [{ id: 'z1', x: 30, y: 210, w: 280, h: 160, name: 'one machine' }, { id: 'z2', x: 410, y: 210, w: 280, h: 160, name: 'another' }],
    nodes: [{ id: 'p', kind: 'db', x: 360, y: 80, name: 'Control plane', sub: 'knows who is running', tone: 'info' }, { id: 'c', kind: 'laptop', x: 95, y: 290, name: 'Checkout' }, { id: 'a', kind: 'lb', x: 245, y: 290, name: 'Proxy' }, { id: 'b', kind: 'lb', x: 475, y: 290, name: 'Proxy' }, { id: 's', kind: 'server', x: 625, y: 290, name: 'Stock' }],
    links: [{ from: 'p', to: 'a', dash: true, flow: 0.4, label: 'the list' }, { from: 'p', to: 'b', dash: true, flow: 0.4 }, { from: 'c', to: 'a', flow: 1.2 }, { from: 'a', to: 'b', flow: 1.2, label: 'encrypted' }, { from: 'b', to: 's', flow: 1.2 }],
  },
}
