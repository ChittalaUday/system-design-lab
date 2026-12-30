import type { Scene } from '../../scene/types.ts'

export const scenes: Record<string, Scene> = {
  password: {
    caption: 'The tracker needs one shelf. A password gives it the whole shop, and it keeps a copy.',
    nodes: [{ id: 'r', kind: 'user', x: 80, y: 230, name: 'Reader' }, { id: 't', kind: 'phone', x: 290, y: 230, name: 'Reading tracker', sub: 'saves the password', tone: 'bad' }, { id: 's', kind: 'book', x: 590, y: 90, name: 'Shelf', sub: 'what it needs', tone: 'ok' }, { id: 'o', kind: 'box', x: 590, y: 230, name: 'Orders', sub: 'open too', tone: 'bad' }, { id: 'g', kind: 'doc', x: 590, y: 370, name: 'Gift cards', sub: 'open too', tone: 'bad' }],
    links: [{ from: 'r', to: 't', arrow: true, tone: 'bad', label: 'password' }, { from: 't', to: 's', arrow: true }, { from: 't', to: 'o', arrow: true, tone: 'bad' }, { from: 't', to: 'g', arrow: true, tone: 'bad' }],
  },
  roles: {
    caption: 'The password only goes to Inkwell’s own login page. The tracker carries a token.',
    nodes: [{ id: 'r', kind: 'user', x: 100, y: 110, name: 'Reader', sub: 'owns the shelf' }, { id: 'l', kind: 'lock', x: 590, y: 110, name: 'Inkwell login', sub: 'gives out tokens', tone: 'info' }, { id: 't', kind: 'phone', x: 100, y: 350, name: 'Reading tracker', sub: 'wants to add books' }, { id: 's', kind: 'book', x: 590, y: 350, name: 'Shelf', sub: 'checks tokens' }],
    links: [{ from: 'r', to: 'l', arrow: true, tone: 'ok', label: 'password, and “yes”' }, { from: 'l', to: 't', arrow: true, tone: 'info', label: 'a token for the shelf' }, { from: 't', to: 's', arrow: true, tone: 'ok', label: 'token' }],
  },
  flow: {
    caption: 'Only a short-lived code crosses the browser. The tokens go straight from Inkwell to the tracker.',
    h: 500,
    lanes: [{ id: 'l', x: 20, y: 20, w: 680, h: 460, span: 10, actors: ['Browser', 'Tracker', 'Inkwell login', 'Shelf'], msgs: [
      { from: 1, to: 0, t0: 0.3, t1: 0.9, label: 'state, challenge' }, { from: 0, to: 2, t0: 1.6, t1: 2.3, label: 'signs in and agrees' }, { from: 2, to: 0, t0: 3.1, t1: 3.8, label: 'code, state', tone: 'warn' }, { from: 0, to: 1, t0: 4.4, t1: 5, label: 'code, state', tone: 'warn' },
      { from: 1, to: 2, t0: 5.7, t1: 6.3, label: 'code, secret' }, { from: 2, to: 1, t0: 7, t1: 7.6, label: 'tokens', tone: 'ok' }, { from: 1, to: 3, t0: 8.4, t1: 9.1, label: 'token, add a book', tone: 'ok' }] }],
  },
  stolen: {
    caption: 'The thief has the code. The secret never left the tracker, so the code is worth nothing.',
    lanes: [{ id: 'l', x: 20, y: 20, w: 680, h: 420, span: 9, actors: ['Tracker', 'Inkwell login', 'Bad app'], msgs: [
      { from: 0, to: 1, t0: 0.4, t1: 1, label: 'hash of my secret', tone: 'info' }, { from: 1, to: 2, t0: 2.2, t1: 2.9, label: 'code, caught on the way', tone: 'bad' }, { from: 2, to: 1, t0: 4, t1: 4.6, label: 'code, and a guess', tone: 'bad' }, { from: 1, to: 2, t0: 5.7, t1: 6.3, label: 'refused', tone: 'ok' }],
      bars: [{ actor: 0, t0: 1, t1: 8.4, tone: 'info', label: 'keeps the secret' }] }],
  },
  address: {
    caption: 'The last address begins like the real one and belongs to somebody else. Compare the whole thing.',
    tables: [{ id: 't', x: 50, y: 110, w: 620, title: 'Registered: https://tracker.example/back', cols: ['Address in the request', 'Starts the same?', 'Exactly equal?'], rows: [['https://tracker.example/back', 'yes', 'yes'], ['https://tracker.example/back?to=evil', 'yes', 'no'], ['https://tracker.example.evil.example', 'yes', 'no']], marks: { '0': 'ok', '1,1': 'bad', '2,1': 'bad' } }],
    nodes: [{ id: 'l', kind: 'lock', x: 170, y: 320, name: 'Inkwell login' }, { id: 'e', kind: 'laptop', x: 540, y: 320, name: 'Attacker’s site' }], links: [{ from: 'l', to: 'e', cut: true, label: 'no code sent here' }],
  },
  who: {
    caption: 'One token says what may be done. The other says who signed in, and who it was made for.',
    tables: [{ id: 'a', x: 40, y: 100, w: 300, title: 'Access token, for the shelf', cols: ['Says', 'Value'], rows: [['May', 'shelf.write'], ['Accepted by', 'the shelf'], ['Lasts', '15 minutes']] }, { id: 'i', x: 380, y: 100, w: 300, title: 'ID token, for the tracker', cols: ['Says', 'Value'], rows: [['iss, from', 'Inkwell'], ['sub, who', 'reader 8812'], ['aud, for', 'tracker'], ['exp, until', '14:35']], marks: { '1': 'info', '2': 'info' } }],
    nodes: [{ id: 's', kind: 'book', x: 190, y: 340, name: 'Shelf', sub: 'may I do this?' }, { id: 't', kind: 'phone', x: 530, y: 340, name: 'Tracker', sub: 'who is this?' }],
  },
}
