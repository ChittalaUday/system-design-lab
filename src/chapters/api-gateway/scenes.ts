import type { Scene, SNode } from '../../scene/types.ts'
const svc = (id: string, name: string, x: number, y: number, extra: Partial<SNode> = {}): SNode => ({ id, kind: 'server', x, y, name, ...extra })
export const scenes: Record<string, Scene> = {
  fourteen: {
    caption: 'A phone on a mobile network waits about 150 ms for each trip. Four trips are gone before the services’ own time is counted.',
    lanes: [{ id: 'l', x: 60, y: 26, w: 600, h: 400, span: 10, actors: ['Phone', 'Services'], msgs: [
      { from: 0, to: 1, t0: 0.2, t1: 1.1, label: 'who am I?', tone: 'info' }, { from: 1, to: 0, t0: 1.4, t1: 2.3, label: '1 answer' }, { from: 0, to: 1, t0: 2.7, t1: 3.6, label: 'basket, points, 3 more', tone: 'info' }, { from: 1, to: 0, t0: 3.9, t1: 4.8, label: '5 answers' },
      { from: 0, to: 1, t0: 5.1, t1: 6, label: 'prices, stars, 4 more', tone: 'info' }, { from: 1, to: 0, t0: 6.3, t1: 7.2, label: '6 answers' }, { from: 0, to: 1, t0: 7.5, t1: 8.4, label: 'the last 2', tone: 'info' }, { from: 1, to: 0, t0: 8.7, t1: 9.6, label: '2 answers' }], bars: [{ actor: 0, t0: 0.2, t1: 9.6, tone: 'warn', label: 'blank screen' }] }],
  },
  door: {
    caption: 'One address on the outside. Inside, services can move, split or be renamed, and no app has to know.',
    zones: [{ id: 'z', x: 420, y: 24, w: 270, h: 410, name: 'Inside the shop' }],
    nodes: [{ id: 'p', kind: 'phone', x: 70, y: 90, name: 'App' }, { id: 'w', kind: 'laptop', x: 70, y: 230, name: 'Website' }, { id: 'x', kind: 'box', x: 70, y: 370, name: 'Partners' }, { id: 'g', kind: 'lb', x: 290, y: 230, name: 'Gateway', sub: 'api.inkwell.example', tone: 'info' }, svc('a', 'Catalogue', 560, 95), svc('b', 'Basket', 560, 230), svc('c', 'Reviews', 560, 365)],
    links: [{ from: 'p', to: 'g', flow: 1 }, { from: 'w', to: 'g', flow: 1 }, { from: 'x', to: 'g', flow: 0.6 }, { from: 'g', to: 'a', flow: 1.2, arrow: true, label: '/books' }, { from: 'g', to: 'b', flow: 0.8, arrow: true, label: '/basket' }, { from: 'g', to: 'c', flow: 0.8, arrow: true, label: '/reviews' }],
  },
  gather: {
    caption: 'One long trip instead of four. The short trips happen inside, side by side, in a few milliseconds each.',
    lanes: [{ id: 'l', x: 50, y: 26, w: 620, h: 250, span: 10, actors: ['Phone', 'Gateway', 'Services'], msgs: [
      { from: 0, to: 1, t0: 0.4, t1: 2, label: 'home screen', tone: 'info' }, { from: 1, to: 2, t0: 2.3, t1: 2.8, label: '1 call' }, { from: 1, to: 2, t0: 4, t1: 4.5, label: '5 calls' }, { from: 1, to: 2, t0: 5.7, t1: 6.2, label: '8 calls' }, { from: 1, to: 0, t0: 7.8, t1: 9.4, label: 'one answer', tone: 'ok' }] }],
    bars: [{ id: 'b', x: 80, y: 330, w: 560, title: 'Time spent on the mobile network', items: [{ name: '14 calls, 4 trips', v: 600, text: '600 ms', tone: 'warn' }, { name: '1 call, 1 trip', v: 150, text: '150 ms', tone: 'ok' }] }],
  },
  duties: {
    caption: 'The left column is the same for every service, so do it once at the door. The right column belongs to the service that knows the rules.',
    tables: [{ id: 'g', x: 40, y: 70, w: 300, title: 'Good jobs for the gateway', cols: ['Job'], rows: [['Check who is calling'], ['Send each path to its service'], ['Limit each caller'], ['Set time limits, retry safely'], ['End TLS, compress, cache'], ['Log, measure, number requests'], ['Switch versions, translate']], marks: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i), 'ok' as const])) }, { id: 's', x: 380, y: 70, w: 300, title: 'Leave these to a service', cols: ['Job'], rows: [['May this order be refunded?'], ['Is delivery free over £30?'], ['Which stock is reserved?'], ['May this reader see this order?']], marks: Object.fromEntries(Array.from({ length: 4 }, (_, i) => [String(i), 'warn' as const])) }],
  },
  full: {
    caption: 'The website doesn’t use Reviews. It waits anyway, because the gateway’s places are full of phones that do.',
    nodes: [{ id: 'p', kind: 'phone', x: 70, y: 110, name: 'App' }, { id: 'w', kind: 'laptop', x: 70, y: 330, name: 'Website', sub: 'waits outside', tone: 'bad' }, { id: 'c', kind: 'server', x: 620, y: 330, name: 'Catalogue', sub: 'quick, and idle', fill: 0.1 }, { id: 'r', kind: 'server', x: 620, y: 110, name: 'Reviews', sub: '3 s to answer', fill: 1, tone: 'bad' }],
    grids: [{ id: 'g', x: 260, y: 150, cols: 10, size: 20, title: 'Gateway: 100 places', cells: Array.from({ length: 100 }, () => ({ tone: 'bad' as const, solid: true })) }],
    texts: [{ id: 't', x: 360, y: 376, t: 'All taken by calls waiting for Reviews', align: 'middle' }],
    links: [{ from: 'p', to: 'r', flow: 0.3, tone: 'bad' }, { from: 'w', to: 'c', dash: true }],
  },
  fronts: {
    caption: 'Each front end has a small gateway shaped for it, run by the team that builds that front end.',
    nodes: [{ id: 'p', kind: 'phone', x: 70, y: 90, name: 'App' }, { id: 'w', kind: 'laptop', x: 70, y: 230, name: 'Website' }, { id: 'x', kind: 'box', x: 70, y: 370, name: 'Partners' }, { id: 'gp', kind: 'lb', x: 300, y: 90, name: 'App gateway', sub: 'one large answer', tone: 'ok' }, { id: 'gw', kind: 'lb', x: 300, y: 230, name: 'Web gateway', sub: 'many small ones' }, { id: 'gx', kind: 'lb', x: 300, y: 370, name: 'Partner gateway', sub: '500 calls/s at most' }, svc('a', 'Catalogue', 610, 90), svc('b', 'Basket', 610, 230), svc('c', 'Reviews', 610, 370)],
    links: [{ from: 'p', to: 'gp', flow: 0.6 }, { from: 'w', to: 'gw', flow: 1.4 }, { from: 'x', to: 'gx', flow: 0.8 }, { from: 'gp', to: 'a' }, { from: 'gp', to: 'b' }, { from: 'gp', to: 'c' }, { from: 'gw', to: 'a' }, { from: 'gw', to: 'b' }, { from: 'gw', to: 'c' }, { from: 'gx', to: 'a' }],
  },
  now: {
    caption: 'A late answer leaves a gap in the screen. The rest arrives on time.',
    tables: [{ id: 't', x: 60, y: 70, w: 380, title: 'What the phone got, in 650 ms', cols: ['Part', 'Answer', 'Took'], rows: [['Your basket', '2 books', '41 ms'], ['For you', '6 books', '63 ms'], ['Points', '120', '38 ms'], ['Star ratings', 'left out', '350 ms'], ['Offers', '3', '52 ms']], marks: { '3': 'warn' } }],
    nodes: [{ id: 'p', kind: 'phone', x: 570, y: 130, name: 'App', sub: 'screen drawn', tone: 'ok' }, { id: 'g', kind: 'lb', x: 250, y: 320, name: 'Gateway', sub: '4 servers' }, { id: 'r', kind: 'server', x: 570, y: 320, name: 'Reviews', sub: 'too slow today', tone: 'warn' }],
    links: [{ from: 'g', to: 'r', dash: true, tone: 'warn', label: 'gave up at 350 ms' }],
  },
}
