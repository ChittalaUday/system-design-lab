import type { Scene } from '../../scene/types.ts'

// Ten there-and-back trips between Sydney and Leeds, 285 ms each.
const TRIP = 0.285, LABEL = ['connect', 'agree on keys', 'the page', 'more of it', 'the rest', 'the cover', 'a bit more', 'twice as much', 'twice that', 'the last piece']
export const scenes: Record<string, Scene> = {
  sydney: {
    caption: 'The same page from the same server. Only the distance differs.',
    nodes: [{ id: 's', kind: 'server', x: 600, y: 120, name: 'Our server', sub: 'Leeds', fill: 0.3 }, { id: 'l', kind: 'phone', x: 400, y: 56, name: 'Theo', sub: 'Leeds', tone: 'ok' }, { id: 'a', kind: 'phone', x: 90, y: 235, name: 'A reader', sub: 'Sydney', tone: 'warn' }],
    links: [{ from: 'l', to: 's', flow: 1, tone: 'ok' }, { from: 'a', to: 's', flow: 0.5, tone: 'warn', label: '17,000 km' }],
    bars: [{ id: 'b', x: 60, y: 360, w: 600, title: 'Until the cover is there', items: [{ name: 'Leeds', v: 0.15, text: '0.15 s', tone: 'ok' }, { name: 'Sydney', v: 2.85, text: '2.9 s', tone: 'warn' }] }],
  },
  trips: {
    caption: 'Ten trips there and back, 0.285 seconds each. A faster server would shorten none of these lines.',
    h: 520, lanes: [{ id: 'l', x: 60, y: 10, w: 600, h: 500, span: 3, actors: ['Sydney', 'Leeds'], msgs: LABEL.flatMap((label, i) => [{ from: 0, to: 1, t0: i * TRIP + 0.04, t1: (i + 0.5) * TRIP + 0.04, label: '', tone: 'plain' as const }, { from: 1, to: 0, t0: (i + 0.5) * TRIP + 0.04, t1: (i + 1) * TRIP + 0.04, label, tone: i > 4 ? 'info' as const : 'plain' as const }]) }],
  },
  copies: {
    caption: 'The first reader waits for the long trip. The second doesn’t, and Leeds never hears about it.',
    lanes: [{ id: 'l', x: 40, y: 10, w: 640, h: 440, span: 10, actors: ['Reader 1', 'Reader 2', 'Copy in Sydney', 'Leeds'], bars: [{ actor: 2, t0: 4.6, t1: 9.8, tone: 'ok', label: 'has a copy' }], msgs: [
      { from: 0, to: 2, t0: 0.4, t1: 0.7, label: 'cover, please' }, { from: 2, to: 3, t0: 0.9, t1: 2.6, label: 'cover, please', tone: 'warn' }, { from: 3, to: 2, t0: 2.8, t1: 4.5, label: 'here it is', tone: 'warn' }, { from: 2, to: 0, t0: 4.7, t1: 5, label: 'cover', tone: 'ok' },
      { from: 1, to: 2, t0: 6.8, t1: 7.1, label: 'cover, please' }, { from: 2, to: 1, t0: 7.5, t1: 7.8, label: 'cover', tone: 'ok' }] }],
  },
  kinds: {
    caption: 'Pull waits to be asked and keeps what’s popular. Push sends everything ahead, wanted or not.',
    zones: [{ id: 'a', x: 20, y: 20, w: 325, h: 420, name: 'Pull' }, { id: 'b', x: 375, y: 20, w: 325, h: 420, name: 'Push' }],
    nodes: [{ id: 'u', kind: 'users', x: 182, y: 100, name: 'Readers ask' }, { id: 'c', kind: 'cache', x: 182, y: 230, name: 'City', sub: 'fetches what’s missing' }, { id: 's', kind: 'server', x: 182, y: 370, name: 'Our server' },
      { id: 'v', kind: 'users', x: 537, y: 100, name: 'Readers ask later' }, { id: 'd', kind: 'cache', x: 537, y: 230, name: 'City', sub: 'already has it' }, { id: 't', kind: 'server', x: 537, y: 370, name: 'Our server' }],
    links: [{ from: 'u', to: 'c', flow: 1, arrow: true }, { from: 'c', to: 's', dash: true, arrow: true, label: 'on a miss' }, { from: 't', to: 'd', flow: 1.4, arrow: true, tone: 'info', label: 'on upload' }, { from: 'v', to: 'd', dash: true, arrow: true }],
  },
  wrong: {
    caption: 'Four in the afternoon. Theo has corrected the one picture that nobody is looking at.',
    nodes: [{ id: 's', kind: 'server', x: 360, y: 80, name: 'Our server', sub: 'right cover', tone: 'ok' }, { id: 'l', kind: 'cache', x: 190, y: 215, name: 'London', sub: '17 h left', tone: 'bad' }, { id: 'y', kind: 'cache', x: 530, y: 215, name: 'Sydney', sub: '21 h left', tone: 'bad' }, ...[80, 190, 300, 420, 530, 640].map((x, i) => ({ id: 'p' + i, kind: 'phone' as const, x, y: 370, name: 'A phone', sub: 'wrong', tone: 'bad' as const }))],
    links: [{ from: 's', to: 'l', dash: true }, { from: 's', to: 'y', dash: true }, ...[0, 1, 2].map(i => ({ from: 'l', to: 'p' + i, flow: 0.8, tone: 'bad' as const })), ...[3, 4, 5].map(i => ({ from: 'y', to: 'p' + i, flow: 0.8, tone: 'bad' as const }))],
  },
  names: {
    caption: 'The page is always checked. What it names never changes. The old picture is harmless, since nothing mentions it.',
    nodes: [{ id: 'p', kind: 'doc', x: 100, y: 130, name: 'The page', sub: 'checked each time', tone: 'info' }, { id: 'a', kind: 'book', x: 480, y: 70, name: 'salt-orchard.51c0.jpg', sub: 'wrong, kept for a year', tone: 'dim' }, { id: 'b', kind: 'book', x: 480, y: 210, name: 'salt-orchard.9f2c.jpg', sub: 'right, kept for a year', tone: 'ok' }],
    links: [{ from: 'p', to: 'a', cut: true }, { from: 'p', to: 'b', tone: 'ok', arrow: true, flow: 0.8 }],
    tables: [{ id: 't', x: 60, y: 310, w: 600, title: 'What each thing is told', cols: ['What', 'In the cities', 'On phones'], rows: [['The page', 'ask us before each use', 'ask us before each use'], ['A cover, new name each time', 'a year', 'a year'], ['Mara’s orders', 'never', 'never']], marks: { '1': 'ok' } }],
  },
  cold: {
    caption: 'After a redesign no copy is any use. With a shield, our server is asked for each cover once.',
    nodes: [{ id: 'l', kind: 'cache', x: 100, y: 90, name: 'London', sub: 'empty' }, { id: 'y', kind: 'cache', x: 100, y: 230, name: 'Sydney', sub: 'empty' }, { id: 'h', kind: 'cache', x: 350, y: 160, name: 'Shield', sub: 'asks once', tone: 'info' }, { id: 's', kind: 'server', x: 600, y: 160, name: 'Our server', sub: '300 a minute, at most' }],
    links: [{ from: 'l', to: 'h', flow: 1.6, label: '240' }, { from: 'y', to: 'h', flow: 1.6, label: '240' }, { from: 'h', to: 's', flow: 1, tone: 'ok', label: '240' }],
    bars: [{ id: 'b', x: 60, y: 340, w: 600, title: 'Covers our server has to send. The line is one minute’s worth.', limit: 300, items: [{ name: 'Two cities', v: 480, text: '480', tone: 'bad' }, { name: 'Four cities', v: 960, text: '960', tone: 'bad' }, { name: 'Any, with a shield', v: 240, text: '240', tone: 'ok' }] }],
  },
}
