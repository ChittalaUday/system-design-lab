import type { Scene } from '../../scene/types.ts'
export const scenes: Record<string, Scene> = {
  trains: {
    caption: 'All 40 workers are taken, and the processor is almost idle. New readers can’t get in.',
    nodes: [{ id: 't', kind: 'phone', x: 90, y: 330, name: 'Phones on trains', sub: '40 KB/s each', tone: 'warn' }, { id: 'h', kind: 'laptop', x: 90, y: 110, name: 'Readers at home', sub: 'blank page', tone: 'bad' }, { id: 's', kind: 'server', x: 500, y: 220, name: 'Shop', sub: 'processor 5% busy', fill: 0.05 }],
    links: [{ from: 's', to: 't', flow: 0.2, tone: 'warn', label: '38 slow downloads' }, { from: 'h', to: 's', dash: true, tone: 'bad', label: 'waiting to be let in' }],
    grids: [{ id: 'w', x: 435, y: 340, cols: 10, size: 15, title: '40 workers', cells: Array.from({ length: 40 }, (_, i) => ({ solid: true, tone: i < 38 ? 'warn' as const : 'ok' as const })) }],
  },
  held: {
    caption: 'One page, one worker. The making takes a twentieth of a second. The rest is waiting for the phone.',
    lanes: [{ id: 'l', x: 90, y: 30, w: 520, h: 400, span: 10, actors: ['Phone', 'Shop worker'], msgs: [
      { from: 0, to: 1, t0: 0.2, t1: 0.7, label: 'a page, please' }, { from: 1, to: 0, t0: 1.1, t1: 2, label: 'first 40 KB', tone: 'warn' }, { from: 1, to: 0, t0: 3.6, t1: 4.5, label: 'next 40 KB', tone: 'warn' }, { from: 1, to: 0, t0: 6.1, t1: 7, label: 'and so on', tone: 'warn' }, { from: 1, to: 0, t0: 8.4, t1: 9.3, label: 'last 40 KB', tone: 'warn' }],
      bars: [{ actor: 1, t0: 0.7, t1: 1.1, tone: 'ok', label: '0.05 s, making' }, { actor: 1, t0: 1.1, t1: 9.3, tone: 'warn', label: '8 s, waiting' }] }],
  },
  counter: {
    caption: 'The worker hands over the whole page and is free. The proxy does the waiting.',
    lanes: [{ id: 'l', x: 40, y: 30, w: 640, h: 400, span: 10, actors: ['Phone', 'Proxy', 'Shop worker'], msgs: [
      { from: 0, to: 1, t0: 0.1, t1: 0.5, label: 'a page, please' }, { from: 1, to: 2, t0: 0.6, t1: 1, label: 'a page, please' }, { from: 2, to: 1, t0: 1.4, t1: 1.9, label: 'all 320 KB', tone: 'ok' }, { from: 1, to: 0, t0: 2.4, t1: 3.2, label: 'first 40 KB', tone: 'info' }, { from: 1, to: 0, t0: 5.4, t1: 6.2, label: 'and so on', tone: 'info' }, { from: 1, to: 0, t0: 8.4, t1: 9.2, label: 'last 40 KB', tone: 'info' }],
      bars: [{ actor: 2, t0: 1, t1: 1.45, tone: 'ok', label: '0.05 s, then free' }, { actor: 1, t0: 1.9, t1: 9.2, tone: 'info', label: '8 s, waiting' }] }],
  },
  cost: {
    caption: 'Somebody has to wait for the phone. It costs far less to let the proxy do it.',
    bars: [{ id: 'b', x: 70, y: 130, w: 580, title: 'Memory tied up by one slow reader', items: [{ name: 'A shop worker', v: 60000, text: '60,000 KB', tone: 'bad' }, { name: 'A page in the proxy', v: 320, text: '320 KB' }, { name: 'The same page, compressed', v: 80, text: '80 KB', tone: 'ok' }] }],
    texts: [{ id: 't', x: 70, y: 260, t: '1,000 slow readers: 60 GB of workers, or 80 MB in the proxy.', size: 'md' }],
  },
  door: {
    h: 480, caption: 'Everything a reader’s request needs before the shop sees it can happen at the front door.',
    zones: [{ id: 'z', x: 225, y: 20, w: 480, h: 440, name: 'Private network' }],
    nodes: [{ id: 'u', kind: 'users', x: 80, y: 240, name: 'Readers', sub: 'encrypted' }, { id: 'p', kind: 'lb', x: 320, y: 240, name: 'Reverse proxy', sub: 'decrypts, holds', tone: 'info' }, { id: 'c', kind: 'cache', x: 590, y: 90, name: 'Saved pages' }, { id: 'a', kind: 'server', x: 590, y: 240, name: 'Shop' }, { id: 'f', kind: 'disk', x: 590, y: 390, name: 'Cover pictures' }],
    links: [{ from: 'u', to: 'p', flow: 1, label: 'https' }, { from: 'p', to: 'c', flow: 0.8, label: 'seen lately' }, { from: 'p', to: 'a', flow: 0.8, label: 'everything else' }, { from: 'p', to: 'f', flow: 0.8, label: '/covers/' }],
  },
  compare: {
    caption: 'The two jobs overlap, and one program often does both. The difference is what each can see.',
    tables: [{ id: 't', x: 40, y: 110, w: 640, title: 'Same place on the diagram, different job', cols: ['', 'Balances packets', 'Reverse proxy'], rows: [['Sees', 'addresses and ports', 'whole requests'], ['Useful with one server', 'no', 'yes'], ['Holds a page for a slow reader', 'no', 'yes'], ['Skips a dead server', 'yes', 'yes'], ['Work per request', 'tiny', 'small']], marks: { '1,2': 'ok', '2,2': 'ok', '2,1': 'warn', '1,1': 'warn' } }],
  },
  office: {
    caption: 'A forward proxy speaks for the people inside. The website sees one visitor, the proxy.',
    zones: [{ id: 'z', x: 15, y: 40, w: 400, h: 390, name: 'Office' }],
    nodes: [{ id: 'm', kind: 'laptop', x: 95, y: 130, name: 'Mara' }, { id: 't', kind: 'laptop', x: 95, y: 330, name: 'Theo' }, { id: 'p', kind: 'lb', x: 330, y: 230, name: 'Forward proxy', sub: 'rules, one log', tone: 'info' }, { id: 'a', kind: 'cloud', x: 630, y: 130, name: 'A publisher', sub: 'sees the proxy', tone: 'ok' }, { id: 'b', kind: 'cloud', x: 630, y: 330, name: 'A blocked site', tone: 'dim' }],
    links: [{ from: 'm', to: 'p', flow: 1 }, { from: 't', to: 'p', flow: 1 }, { from: 'p', to: 'a', flow: 1.4, tone: 'ok', label: 'allowed' }, { from: 'p', to: 'b', cut: true, label: 'refused' }],
  },
}
