import type { Scene } from '../../scene/types.ts'

export const scenes: Record<string, Scene> = {
  sunday: {
    caption: 'Nothing broke and nobody touched anything. A date went by.',
    nodes: [{ id: 'u', kind: 'users', x: 90, y: 160, name: 'Readers', sub: 'see a warning page', tone: 'bad' }, { id: 's', kind: 'shop', x: 340, y: 160, name: 'Shop', sub: 'running perfectly', tone: 'ok' }, { id: 'c', kind: 'doc', x: 600, y: 160, name: 'Certificate', sub: 'ended Sunday 01:00', tone: 'bad' }],
    links: [{ from: 'u', to: 's', cut: true }, { from: 's', to: 'c' }],
    grids: [{ id: 'g', x: 48, y: 320, cols: 12, wide: 52, size: 34, title: 'Orders an hour, from 19:00 on Saturday', cells: [61, 58, 49, 40, 22, 11, 0, 0, 0, 0, 0, 0].map(n => ({ t: String(n), tone: n ? 'plain' as const : 'bad' as const })) }],
  },
  handshake: {
    caption: 'One trip there and back, and the request can go. Everything below the second line is encrypted.',
    lanes: [{ id: 'l', x: 60, y: 20, w: 600, h: 420, span: 10, actors: ['Phone', 'Shop'], msgs: [
      { from: 0, to: 1, t0: 0.4, t1: 1.5, label: 'hello, my half of a key' }, { from: 1, to: 0, t0: 2, t1: 3.1, label: 'hello, my half', tone: 'info' }, { from: 1, to: 0, t0: 3, t1: 4.1, label: 'my certificate', tone: 'info' }, { from: 1, to: 0, t0: 4, t1: 5.1, label: 'proof that I hold its key', tone: 'info' },
      { from: 0, to: 1, t0: 6.5, t1: 7.6, label: 'finished, and my request', tone: 'ok' }, { from: 1, to: 0, t0: 8.1, t1: 9.2, label: 'the page', tone: 'ok' }], bars: [{ actor: 0, t0: 5.1, t1: 6.5, tone: 'warn', label: 'checks everything' }] }],
  },
  chain: {
    caption: 'Each certificate is signed by the one above. The phone only has to know the root.',
    nodes: [{ id: 'r', kind: 'lock', x: 150, y: 80, name: 'Root', sub: 'already in the phone', tone: 'ok' }, { id: 'm', kind: 'doc', x: 360, y: 220, name: 'Intermediate', sub: 'the shop must send it' }, { id: 'c', kind: 'doc', x: 570, y: 360, name: 'shop.inkwell.example', sub: 'the shop’s own' }],
    links: [{ from: 'r', to: 'm', arrow: true, tone: 'ok', label: 'signs' }, { from: 'm', to: 'c', arrow: true, tone: 'ok', label: 'signs' }],
    tables: [{ id: 't', x: 40, y: 300, w: 330, title: 'What the phone checks', cols: ['Question', 'If not'], rows: [['Signed up to a root I trust?', 'stop'], ['Is this the name I asked for?', 'stop'], ['Is today inside its dates?', 'stop'], ['Can you prove you hold the key?', 'stop']] }],
  },
  history: {
    caption: 'The name stuck. SSL itself has been retired for years, and so have the first two versions of TLS.',
    tables: [{ id: 't', x: 90, y: 90, w: 540, title: 'Which versions to speak', cols: ['Version', 'Published', 'Today'], rows: [['SSL 2.0', '1995', 'retired, 2011'], ['SSL 3.0', '1996', 'retired, 2015'], ['TLS 1.0', '1999', 'retired, 2021'], ['TLS 1.1', '2006', 'retired, 2021'], ['TLS 1.2', '2008', 'still common'], ['TLS 1.3', '2018', 'use this one']], marks: { '0': 'bad', '1': 'bad', '2': 'bad', '3': 'bad', '5': 'ok' } }],
  },
  middle: {
    caption: 'With the checks off, the app accepts any certificate. Its line is encrypted, to the wrong person.',
    nodes: [{ id: 'a', kind: 'phone', x: 90, y: 230, name: 'Warehouse app', sub: 'checks switched off', tone: 'warn' }, { id: 'e', kind: 'laptop', x: 360, y: 230, name: 'Somebody', sub: 'reads every label', tone: 'bad' }, { id: 's', kind: 'shop', x: 630, y: 230, name: 'Shop', sub: 'notices nothing' }],
    links: [{ from: 'a', to: 'e', flow: 1.2, tone: 'bad', label: 'encrypted' }, { from: 'e', to: 's', flow: 1.2, tone: 'bad', label: 'encrypted' }],
  },
  mutual: {
    caption: 'Both ends show a certificate. Being on the network isn’t enough any more.',
    zones: [{ id: 'z', x: 30, y: 40, w: 660, h: 380, name: 'Inside Inkwell' }],
    nodes: [{ id: 's', kind: 'shop', x: 140, y: 140, name: 'Shop', sub: 'has a certificate', tone: 'ok' }, { id: 'o', kind: 'db', x: 570, y: 230, name: 'Orders', sub: 'has one too', tone: 'ok' }, { id: 'l', kind: 'laptop', x: 140, y: 330, name: 'Office laptop', sub: 'infected, has none', tone: 'bad' }],
    links: [{ from: 's', to: 'o', flow: 1.2, tone: 'ok', label: 'both prove who they are' }, { from: 'l', to: 'o', cut: true, label: 'refused' }],
  },
}
