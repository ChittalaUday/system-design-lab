import type { Scene } from '../../scene/types.ts'

export const scenes: Record<string, Scene> = {
  five: {
    caption: 'Five tools, five accounts. The list on the wiki has four of them.',
    tables: [{ id: 't', x: 60, y: 70, w: 600, title: 'The temp left in August', cols: ['Tool', 'On the leavers’ list?', 'Account today'], rows: [['Email', 'yes', 'closed'], ['Stock', 'yes', 'closed'], ['Support', 'yes', 'closed'], ['Shipping', 'yes', 'closed'], ['Refunds', 'no', 'open']], marks: { '4': 'bad' } }],
    nodes: [{ id: 'p', kind: 'user', x: 200, y: 330, name: 'Former temp', sub: 'old password' }, { id: 'r', kind: 'doc', x: 520, y: 330, name: 'Refunds', sub: 'lets them in', tone: 'bad' }], links: [{ from: 'p', to: 'r', arrow: true, tone: 'bad', label: 'still works' }],
  },
  oneplace: {
    caption: 'One place checks who you are. The tools believe what it signs.',
    nodes: [{ id: 'u', kind: 'users', x: 90, y: 225, name: 'Staff' }, { id: 'l', kind: 'lock', x: 330, y: 225, name: 'Login service', sub: 'identity provider', tone: 'info' }, { id: 'a', kind: 'box', x: 610, y: 80, name: 'Stock', sub: 'service provider' }, { id: 'b', kind: 'phone', x: 610, y: 225, name: 'Support', sub: 'service provider' }, { id: 'c', kind: 'doc', x: 610, y: 370, name: 'Refunds', sub: 'service provider' }],
    links: [{ from: 'u', to: 'l', arrow: true, tone: 'info', label: 'one password' }, { from: 'l', to: 'a', arrow: true, label: 'signed note' }, { from: 'l', to: 'b', arrow: true, label: 'signed note' }, { from: 'l', to: 'c', arrow: true, label: 'signed note' }],
  },
  second: {
    caption: 'The second tool of the day. The login service already knows the browser, so nobody types anything.',
    lanes: [{ id: 'l', x: 20, y: 20, w: 680, h: 420, span: 9.5, actors: ['Browser', 'Stock', 'Login service', 'Refunds'], msgs: [
      { from: 0, to: 1, t0: 0.2, t1: 0.8, label: 'open Stock' }, { from: 0, to: 2, t0: 1.4, t1: 2, label: 'password', tone: 'warn' }, { from: 2, to: 0, t0: 2.5, t1: 3.1, label: 'cookie, signed note', tone: 'info' }, { from: 0, to: 1, t0: 3.6, t1: 4.2, label: 'signed note', tone: 'ok' },
      { from: 0, to: 3, t0: 5.4, t1: 6, label: 'open Refunds' }, { from: 0, to: 2, t0: 6.5, t1: 7.1, label: 'cookie, no password', tone: 'ok' }, { from: 2, to: 0, t0: 7.5, t1: 8.1, label: 'signed note', tone: 'info' }, { from: 0, to: 3, t0: 8.5, t1: 9.1, label: 'signed note', tone: 'ok' }] }],
  },
  words: {
    caption: 'Two ways to say who somebody is, and one way to say what an app may do.',
    tables: [{ id: 't', x: 40, y: 110, w: 640, title: 'Three standards people mix up', cols: ['', 'SAML', 'OpenID Connect', 'OAuth 2.0'], rows: [['Answers', 'who is this?', 'who is this?', 'what may it do?'], ['Sends', 'a signed XML note', 'a signed JSON note', 'an access token'], ['Common in', 'office tools', 'web and phone apps', 'APIs'], ['Signs people in', 'yes', 'yes', 'not by itself']], marks: { '3,1': 'ok', '3,2': 'ok', '3,3': 'warn' } }],
  },
  memory: {
    caption: 'The account closed at 14:00. Refunds signed the temp in at 13:50 and hasn’t asked since.',
    lanes: [{ id: 'l', x: 20, y: 20, w: 680, h: 420, span: 10, actors: ['Former temp', 'Refunds', 'Login service'], msgs: [
      { from: 2, to: 1, t0: 0.3, t1: 0.9, label: '13:50 this is the temp', tone: 'ok' }, { from: 0, to: 1, t0: 4.2, t1: 4.8, label: '15:00 refund £40', tone: 'bad' }, { from: 1, to: 0, t0: 5.3, t1: 5.9, label: 'done', tone: 'bad' }],
      bars: [{ actor: 2, t0: 2, t1: 10, tone: 'ok', label: '14:00 closed' }, { actor: 1, t0: 0.9, t1: 10, tone: 'bad', label: '8 hours of trust' }] }],
  },
  notice: {
    caption: 'Tools that listen shut at once. The old one shuts when its short session runs out.',
    nodes: [{ id: 'l', kind: 'lock', x: 150, y: 140, name: 'Login service', sub: 'copy 1', tone: 'ok' }, { id: 'm', kind: 'lock', x: 150, y: 320, name: 'Login service', sub: 'copy 2', tone: 'ok' }, { id: 'a', kind: 'box', x: 570, y: 80, name: 'Stock', sub: 'shut at once', tone: 'ok' }, { id: 'c', kind: 'doc', x: 570, y: 225, name: 'Refunds', sub: 'shut at once', tone: 'ok' }, { id: 'b', kind: 'phone', x: 570, y: 370, name: 'Support', sub: 'within 90 minutes', tone: 'warn' }],
    links: [{ from: 'l', to: 'a', arrow: true, tone: 'ok', label: 'sign-in ended' }, { from: 'l', to: 'c', arrow: true, tone: 'ok', label: 'sign-in ended' }, { from: 'l', to: 'b', dash: true, tone: 'warn', label: 'can’t hear it' }, { from: 'l', to: 'm', dash: true, label: 'takes over' }],
  },
}
