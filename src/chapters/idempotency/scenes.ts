import type { Scene } from '../../scene/types.ts'
export const scenes: Record<string, Scene> = {
  taps: {
    caption: 'Three taps, one book, three charges. Every part did what it was told.',
    nodes: [{ id: 'p', kind: 'phone', x: 90, y: 90, name: 'Reader', sub: 'in a tunnel' }, { id: 'c', kind: 'server', x: 350, y: 90, name: 'Checkout' }, { id: 'b', kind: 'db', x: 610, y: 90, name: 'Card company' }],
    links: [{ from: 'p', to: 'c', arrow: true, flow: 1, label: 'Pay. Pay. Pay.' }, { from: 'c', to: 'b', arrow: true, tone: 'bad', label: 'charge × 3' }],
    tables: [{ id: 't', x: 150, y: 210, w: 420, title: 'The reader’s card statement', cols: ['Time', 'Shop', 'Amount'], rows: [['18:04:11', 'Inkwell', '£14.99'], ['18:04:19', 'Inkwell', '£14.99'], ['18:04:26', 'Inkwell', '£14.99']], marks: { '1': 'bad', '2': 'bad' } }],
  },
  silence: {
    caption: 'Above, nothing happened. Below, the money has gone. The app sees the same silence.',
    lanes: [{ id: 'l', x: 60, y: 20, w: 600, h: 420, span: 10, actors: ['App', 'Checkout', 'Card company'], msgs: [
      { from: 0, to: 1, t0: 0.4, t1: 1.2, label: 'pay', lost: true },
      { from: 0, to: 1, t0: 4.6, t1: 5.3, label: 'pay' }, { from: 1, to: 2, t0: 5.5, t1: 6.1, label: 'charge' }, { from: 2, to: 1, t0: 7, t1: 7.6, label: 'charged', tone: 'warn' }, { from: 1, to: 0, t0: 7.8, t1: 8.6, label: 'paid', lost: true }],
    bars: [{ actor: 0, t0: 0.6, t1: 3.4, label: 'no answer' }, { actor: 0, t0: 4.8, t1: 9.6, label: 'no answer' }] }],
  },
  methods: {
    caption: 'Set and remove can be repeated. “Add another” can’t.',
    tables: [{ id: 't', x: 60, y: 60, w: 600, title: 'What if the same request arrives twice?', cols: ['Request', 'Meaning', 'After two of them'], rows: [['GET /books/fog', 'read it', 'nothing changes'], ['PUT /basket/7', 'make it this', 'still this'], ['DELETE /basket/7', 'remove it', 'still gone'], ['POST /payments', 'make a new one', 'two payments']], marks: { '3': 'bad' } }],
    texts: [{ id: 'x', x: 60, y: 225, t: 'POST is the one that needs help.', size: 'md' }],
  },
  key: {
    caption: 'The second request carries the same key, so it gets the first one’s answer.',
    lanes: [{ id: 'l', x: 60, y: 20, w: 600, h: 420, span: 10, actors: ['App', 'Checkout', 'Card company'], msgs: [
      { from: 0, to: 1, t0: 0.3, t1: 1, label: 'pay, key K7' }, { from: 1, to: 2, t0: 1.3, t1: 2, label: 'charge' }, { from: 2, to: 1, t0: 2.9, t1: 3.6, label: 'charged', tone: 'warn' }, { from: 1, to: 0, t0: 4, t1: 4.7, label: 'paid', lost: true },
      { from: 0, to: 1, t0: 7, t1: 7.7, label: 'pay, key K7', tone: 'info' }, { from: 1, to: 0, t0: 8, t1: 8.7, label: 'paid', tone: 'ok' }], bars: [{ actor: 1, t0: 3.6, t1: 9.7, tone: 'ok', label: 'K7: done, answer kept' }] }],
  },
  claim: {
    caption: 'Two taps at the same moment. The first claims the key, so the second is told to wait.',
    lanes: [{ id: 'l', x: 60, y: 20, w: 600, h: 420, span: 10, actors: ['App', 'Checkout', 'Card company'], msgs: [
      { from: 0, to: 1, t0: 0.3, t1: 1, label: 'pay, key K7' }, { from: 0, to: 1, t0: 1.3, t1: 2, label: 'pay, key K7', tone: 'info' }, { from: 1, to: 2, t0: 1.6, t1: 2.4, label: 'charge' }, { from: 1, to: 0, t0: 2.4, t1: 3.1, label: 'still working', tone: 'warn' },
      { from: 2, to: 1, t0: 5.4, t1: 6.1, label: 'charged', tone: 'warn' }, { from: 1, to: 0, t0: 6.6, t1: 7.3, label: 'paid', tone: 'ok' }], bars: [{ actor: 1, t0: 1, t1: 6.1, tone: 'warn', label: 'K7: claimed' }, { actor: 1, t0: 6.1, t1: 9.7, tone: 'ok', label: 'K7: done' }] }],
  },
  crash: {
    caption: 'Checkout forgot. The card company, given the same key, did not.',
    lanes: [{ id: 'l', x: 60, y: 20, w: 600, h: 420, span: 10, actors: ['App', 'Checkout', 'Card company'], msgs: [
      { from: 0, to: 1, t0: 0.3, t1: 0.9, label: 'pay, key K7' }, { from: 1, to: 2, t0: 1.1, t1: 1.8, label: 'charge, key K7' }, { from: 2, to: 1, t0: 3, t1: 3.7, label: 'charged', lost: true },
      { from: 0, to: 1, t0: 5.4, t1: 6, label: 'pay, key K7', tone: 'info' }, { from: 1, to: 2, t0: 6.3, t1: 7, label: 'charge, key K7', tone: 'info' }, { from: 2, to: 1, t0: 7.3, t1: 8, label: 'already charged', tone: 'ok' }, { from: 1, to: 0, t0: 8.4, t1: 9.1, label: 'paid', tone: 'ok' }], bars: [{ actor: 1, t0: 2.2, t1: 4.4, tone: 'bad', label: 'restarts' }] }],
  },
  consumer: {
    caption: 'The note and the work are saved together or not at all, so a second copy finds the note.',
    zones: [{ id: 'z', x: 440, y: 40, w: 260, h: 380, name: 'One transaction', tone: 'ok' }],
    nodes: [{ id: 'q', kind: 'queue', x: 80, y: 220, name: 'Orders queue', sub: '#812, then #812', stack: 2, tone: 'warn' }, { id: 'w', kind: 'van', x: 300, y: 220, name: 'Warehouse', sub: 'seen #812?' }, { id: 'n', kind: 'doc', x: 570, y: 130, name: 'Messages seen', sub: '#811, #812', tone: 'ok' }, { id: 'p', kind: 'box', x: 570, y: 320, name: 'Parcels', sub: 'one for #812', tone: 'ok' }],
    links: [{ from: 'q', to: 'w', flow: 0.8 }, { from: 'w', to: 'n', arrow: true }, { from: 'w', to: 'p', arrow: true }],
  },
  cost: {
    caption: 'One small row for each order, kept for a day. That’s the whole price.',
    tables: [{ id: 't', x: 40, y: 90, w: 640, title: 'The payments table', cols: ['Key', 'For', 'State', 'Saved answer', 'Delete after'], rows: [['r41:K5', '1 book, £14.99', 'done', 'paid, ch_301', 'Tue 18:02'], ['r88:K6', '3 books, £34.97', 'done', 'card refused', 'Tue 18:03'], ['r12:K7', '1 book, £14.99', 'working', '', '']], marks: { '2': 'warn' } }],
  },
}
