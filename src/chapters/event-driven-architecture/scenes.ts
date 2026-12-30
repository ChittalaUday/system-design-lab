import type { Scene } from '../../scene/types.ts'
export const scenes: Record<string, Scene> = {
  early: {
    caption: 'Payments spoke first and was heard second. The order page believes whatever it heard last.',
    lanes: [{ id: 'l', x: 50, y: 30, w: 620, h: 390, span: 10, actors: ['Payments', 'Warehouse', 'Order page'], msgs: [
      { from: 0, to: 2, t0: 0.8, t1: 6.4, label: 'order 412 paid', tone: 'warn' }, { from: 1, to: 2, t0: 2.4, t1: 3.4, label: '412 shipped', tone: 'ok' }, { from: 1, to: 2, t0: 7.6, t1: 8.6, label: '412 shipped, again', tone: 'warn' }],
      bars: [{ actor: 2, t0: 3.4, t1: 6.4, tone: 'ok' }, { actor: 2, t0: 6.4, t1: 8.6, tone: 'bad' }] }],
  },
  news: {
    caption: 'The shop says what happened, once. It doesn’t know who is listening, and a new listener needs no change to the shop.',
    nodes: [{ id: 's', kind: 'shop', x: 80, y: 220, name: 'Checkout', sub: 'publishes' }, { id: 'b', kind: 'queue', x: 320, y: 220, name: 'Broker', sub: 'keeps and passes on', stack: 3, tone: 'info' }, { id: 'w', kind: 'van', x: 610, y: 70, name: 'Warehouse' }, { id: 'm', kind: 'doc', x: 610, y: 220, name: 'Mailer' }, { id: 'p', kind: 'book', x: 610, y: 370, name: 'Points', sub: 'joined last week' }],
    links: [{ from: 's', to: 'b', flow: 1.2, label: 'order paid' }, { from: 'b', to: 'w', flow: 1.2, arrow: true }, { from: 'b', to: 'm', flow: 1.2, arrow: true }, { from: 'b', to: 'p', flow: 1.2, arrow: true }],
  },
  inside: {
    caption: 'A short event makes the listener call back. A full one lets it work alone, with a copy that can go out of date.',
    tables: [{ id: 'thin', x: 40, y: 60, w: 260, title: 'Only the news', cols: ['Field', 'Value'], rows: [['type', 'order.paid'], ['id', 'e-90317'], ['order', 412]] }, { id: 'fat', x: 40, y: 220, w: 260, title: 'News with the details', cols: ['Field', 'Value'], rows: [['type', 'order.paid'], ['id', 'e-90317'], ['order', 412], ['book', 'The Salt Orchard'], ['total', '£14.99'], ['send to', 'Leeds LS1']] }],
    nodes: [{ id: 'a', kind: 'server', x: 430, y: 110, name: 'Mailer' }, { id: 'o', kind: 'server', x: 640, y: 110, name: 'Orders', sub: 'must be up' }, { id: 'c', kind: 'server', x: 430, y: 310, name: 'Mailer', tone: 'ok' }, { id: 'q', kind: 'server', x: 640, y: 310, name: 'Orders', sub: 'can be down', off: true }],
    links: [{ from: 'a', to: 'o', flow: 1, arrow: true, label: 'what is 412?' }, { from: 'c', to: 'q', dash: true, label: 'no need' }],
  },
  lines: {
    caption: 'Order 412’s events took turns between two lines. The lower line moved faster, so shipped was handled first.',
    grids: [{ id: 'a', x: 150, y: 90, cols: 6, wide: 58, size: 44, title: 'Line 1, slow today', cells: [{ tone: 'dim' }, { t: '414 N' }, { t: '412 P', tone: 'bad' }, { t: '409 S' }, { t: '411 P' }, { t: '408 P' }] }, { id: 'b', x: 150, y: 240, cols: 6, wide: 58, size: 44, title: 'Line 2', cells: [{ tone: 'dim' }, { tone: 'dim' }, { tone: 'dim' }, { tone: 'dim' }, { t: '413 N' }, { t: '412 S', tone: 'bad' }] }],
    nodes: [{ id: 'p', kind: 'shop', x: 70, y: 180, name: 'Shop' }, { id: 'w1', kind: 'server', x: 600, y: 110, name: 'Worker A', fill: 1, tone: 'warn' }, { id: 'w2', kind: 'server', x: 600, y: 262, name: 'Worker B', fill: 0.3 }],
    texts: [{ id: 't', x: 150, y: 350, t: 'N new, P paid, S shipped. The front is on the right.', size: 'md' }, { id: 'u', x: 150, y: 374, t: 'If the order number chose the line, all of 412 would share one.', size: 'md' }],
  },
  twice: {
    caption: 'The work was done and the tick never arrived. The broker can’t tell that from work never done, so it sends the event again.',
    lanes: [{ id: 'l', x: 50, y: 30, w: 620, h: 400, span: 10, actors: ['Worker A', 'Broker', 'Worker B'], msgs: [
      { from: 1, to: 0, t0: 0.4, t1: 1.2, label: '412 paid', tone: 'info' }, { from: 0, to: 1, t0: 3.6, t1: 4.8, label: 'done', lost: true }, { from: 1, to: 2, t0: 6, t1: 6.8, label: '412 paid', tone: 'warn' }, { from: 2, to: 1, t0: 8.6, t1: 9.4, label: 'done', tone: 'ok' }],
      bars: [{ actor: 0, t0: 1.2, t1: 3.2, tone: 'ok', label: '+10 points' }, { actor: 0, t0: 3.7, t1: 10, tone: 'bad', label: 'crashed' }, { actor: 2, t0: 6.8, t1: 8.4, tone: 'bad', label: '+10 again' }] }],
  },
  seen: {
    caption: 'The event’s number is saved in the same transaction as the points. The second time, the number is already there.',
    tables: [{ id: 'ev', x: 40, y: 60, w: 270, title: 'Events arriving', cols: ['Number', 'Event', 'Result'], rows: [['e-90317', '412 paid', 'done'], ['e-90320', '413 paid', 'done'], ['e-90317', '412 paid', 'skipped']], marks: { '2': 'info' } }, { id: 'h', x: 400, y: 60, w: 280, title: 'Numbers already handled', cols: ['Number', 'When'], rows: [['e-90317', '10:02:11'], ['e-90320', '10:02:12']], marks: { '0': 'info' } }, { id: 'pt', x: 400, y: 240, w: 280, title: 'Points', cols: ['Reader', 'Order', 'Points'], rows: [['reader 88', 412, 10], ['reader 31', 413, 10]], marks: { '0,2': 'ok' } }],
    nodes: [{ id: 'w', kind: 'server', x: 175, y: 270, name: 'Points', sub: 'one transaction', tone: 'ok' }],
  },
  outbox: {
    caption: 'The order and its event are saved in one transaction. A small relay sends the event on, and keeps trying until it works.',
    zones: [{ id: 'z', x: 200, y: 60, w: 240, h: 330, name: 'Orders database, one transaction', tone: 'ok' }],
    nodes: [{ id: 'c', kind: 'shop', x: 80, y: 225, name: 'Checkout' }, { id: 'o', kind: 'db', x: 320, y: 140, name: 'Orders', sub: '412, paid' }, { id: 'x', kind: 'doc', x: 320, y: 310, name: 'Outbox', sub: '412 paid, not sent', tone: 'info' }, { id: 'r', kind: 'server', x: 540, y: 310, name: 'Relay', sub: 'tries again' }, { id: 'b', kind: 'queue', x: 620, y: 130, name: 'Broker', stack: 3 }],
    links: [{ from: 'c', to: 'o', arrow: true, flow: 1 }, { from: 'c', to: 'x', arrow: true, flow: 1 }, { from: 'x', to: 'r', arrow: true, flow: 1 }, { from: 'r', to: 'b', arrow: true, flow: 1 }],
  },
}
