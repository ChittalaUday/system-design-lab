import type { Scene } from '../../scene/types.ts'

export const scenes: Record<string, Scene> = {
  tunnel: {
    caption: 'The first version passes each message straight on. If the other phone isn’t there, the message has nowhere to go.',
    nodes: [{ id: 'a', kind: 'phone', x: 90, y: 200, name: 'A reader', sub: '“Which edition?”' }, { id: 's', kind: 'server', x: 360, y: 200, name: 'Chat server', sub: 'keeps nothing' }, { id: 'b', kind: 'phone', x: 630, y: 200, name: 'Another reader', sub: 'in a tunnel, all week', tone: 'warn' }],
    links: [{ from: 'a', to: 's', flow: 1, label: '41 messages' }, { from: 's', to: 'b', cut: true, label: '38 lost' }],
  },
  needs: {
    caption: 'What it must do on the left, how well on the right. The second list decides the design.',
    tables: [
      { id: 'f', x: 30, y: 60, w: 310, title: 'It must', cols: ['Need', 'Detail'], rows: [['Chat', 'one to one'], ['Groups', 'up to 200 readers'], ['Pictures', 'and files'], ['Ticks', 'sent, received, read'], ['Last seen', 'and online now']] },
      { id: 'n', x: 380, y: 60, w: 310, title: 'How well', cols: ['Quality', 'Target'], rows: [['Never lose', 'anything with a tick'], ['Order', 'as it was written'], ['Speed', 'under half a second'], ['Away', 'kept for 30 days'], ['Private', 'only readers can read']], marks: { '0': 'info', '1': 'info' } },
      { id: 'x', x: 30, y: 270, w: 660, title: 'Later, if readers like it', cols: ['Idea', 'What it would change'], rows: [['Several devices per reader', 'an inbox for each device, not for each reader'], ['Search in old messages', 'an index on the phone, since the server can’t read them'], ['Notifications', 'a second way to reach a phone that isn’t connected']] },
    ],
  },
  sums: {
    caption: 'Messages are small and pictures aren’t. One in twenty has a picture, and pictures are 98% of the bytes.',
    tables: [{ id: 't', x: 40, y: 50, w: 640, title: 'Size it on paper first', cols: ['What', 'Sum', 'Result'], rows: [['Messages', '2 million readers × 40 a day', '80 million a day'], ['Average rate', '80 million ÷ 86,400 s', '930 a second'], ['Evening peak', '930 × 5', '4,600 a second'], ['Text', '80 million × 200 bytes', '16 GB a day'], ['Pictures', '4 million × 200 KB', '800 GB a day'], ['Bandwidth in', '816 GB ÷ 86,400 s', '76 Mbit/s on average'], ['Chat servers', '500,000 online ÷ 50,000 each', '10, and 2 spare']], marks: { '4': 'info', '6': 'info' } }],
    bars: [{ id: 'b', x: 40, y: 305, w: 640, title: 'Stored each day', items: [{ name: 'Text', v: 16, text: '16 GB' }, { name: 'Pictures', v: 800, text: '800 GB', tone: 'warn' }] }],
  },
  path: {
    h: 480,
    caption: 'Each phone keeps one line open to one chat server. The directory says which server holds whom.',
    nodes: [
      { id: 'a', kind: 'phone', x: 70, y: 120, name: 'Sender' }, { id: 'b', kind: 'phone', x: 70, y: 370, name: 'Reader' }, { id: 'l', kind: 'lb', x: 235, y: 245, name: 'Gateway', sub: 'checks who you are' },
      { id: 's1', kind: 'server', x: 415, y: 120, name: 'Chat server 3', sub: '50,000 lines', tone: 'info' }, { id: 's2', kind: 'server', x: 415, y: 370, name: 'Chat server 8', sub: '50,000 lines', tone: 'info' },
      { id: 'd', kind: 'cache', x: 630, y: 120, name: 'Directory', sub: 'reader → server 8' }, { id: 'm', kind: 'db', x: 630, y: 370, name: 'Messages', sub: 'saved first', tone: 'ok' },
    ],
    links: [{ from: 'a', to: 'l', flow: 1 }, { from: 'b', to: 'l', flow: 1 }, { from: 'l', to: 's1', flow: 1 }, { from: 'l', to: 's2', flow: 1 }, { from: 's1', to: 'd', label: 'where?', arrow: true }, { from: 's1', to: 's2', label: 'message', arrow: true, tone: 'info' }, { from: 's1', to: 'm', tone: 'ok', arrow: true, label: 'save' }],
  },
  promise: {
    caption: 'The first tick is lost on the way back, so the phone sends again. The ID shows the server it already has this one.',
    lanes: [{ id: 'l', x: 30, y: 24, w: 660, h: 410, span: 10, actors: ['Sender', 'Chat server', 'Message store', 'Reader'], msgs: [
      { from: 0, to: 1, t0: 0.3, t1: 1, label: 'id 7f3a' }, { from: 1, to: 2, t0: 1.1, t1: 1.7, label: 'save' }, { from: 2, to: 1, t0: 1.9, t1: 2.5, label: 'saved', tone: 'ok' },
      { from: 1, to: 0, t0: 2.8, t1: 3.6, label: 'tick', lost: true }, { from: 1, to: 3, t0: 2.8, t1: 3.9, label: 'id 7f3a' }, { from: 3, to: 1, t0: 4.3, t1: 5.3, label: 'received', tone: 'ok' },
      { from: 0, to: 1, t0: 6, t1: 6.7, label: 'id 7f3a again', tone: 'warn' }, { from: 1, to: 2, t0: 6.8, t1: 7.4, label: 'seen it?' }, { from: 2, to: 1, t0: 7.6, t1: 8.2, label: 'yes', tone: 'ok' }, { from: 1, to: 0, t0: 8.5, t1: 9.3, label: 'two ticks', tone: 'ok' }],
      bars: [{ actor: 0, t0: 1, t1: 6, tone: 'warn', label: 'waits' }] }],
  },
  order: {
    caption: 'Message 2 was lost once and sent again. The server numbered it last. The sender’s own count puts it back.',
    tables: [
      { id: 'a', x: 30, y: 60, w: 300, title: 'As the server received them', cols: ['Server no.', 'Sender no.', 'Text'], rows: [['501', '1', 'Is it any good?'], ['502', '3', 'I cried twice'], ['503', '2', 'The Salt Orchard']], marks: { '1,1': 'bad', '2,1': 'bad' } },
      { id: 'b', x: 390, y: 60, w: 300, title: 'As the reader should see them', cols: ['Sender no.', 'Text'], rows: [['1', 'Is it any good?'], ['2', 'The Salt Orchard'], ['3', 'I cried twice']], marks: { '1,0': 'ok', '2,0': 'ok' } }],
    grids: [{ id: 'g', x: 30, y: 250, cols: 6, wide: 110, size: 36, title: 'The reader’s phone while number 2 is missing', cells: [{ t: '1', tone: 'ok' }, { t: '2 missing', tone: 'warn' }, { t: '3 held', tone: 'info' }, { t: '4 held', tone: 'info' }, { t: '5 held', tone: 'info' }, { t: '', tone: 'dim' }] }],
    texts: [{ id: 't', x: 30, y: 316, t: 'It holds 3, 4 and 5 back for up to five seconds. Then it shows them with a gap.', size: 'md' }],
  },
  tables: {
    caption: 'One chat’s messages for one month sit together, already in order. That’s the only way they’re ever read.',
    tables: [
      { id: 'm', x: 30, y: 50, w: 660, title: 'messages', cols: ['chat, month', 'server no.', 'message ID', 'sender', 'sender no.', 'body'], rows: [['88, 2026-06', '501', '7f3a', '12', '1', '(encrypted)'], ['88, 2026-06', '502', '91c0', '12', '3', '(encrypted)'], ['88, 2026-07', '777', 'b20e', '40', '9', '(encrypted)']], marks: { '0,0': 'info', '1,0': 'info', '2,0': 'warn' } },
      { id: 'i', x: 30, y: 200, w: 300, title: 'inbox', cols: ['reader', 'message ID', 'until'], rows: [['40', '7f3a', '2026-07-19'], ['40', '91c0', '2026-07-19']] },
      { id: 'c', x: 390, y: 200, w: 300, title: 'chat_members', cols: ['chat', 'reader', 'read up to'], rows: [['88', '12', '502'], ['88', '40', '499']] },
      { id: 'p', x: 30, y: 325, w: 660, title: 'The calls', cols: ['Call', 'What it does'], rows: [['GET /chats', 'my chats, newest first'], ['GET /chats/88/messages?before=501', 'one page of older messages'], ['POST /chats/88/members', 'join; DELETE to leave'], ['send, tick, received, read', 'over the open line']] }],
  },
  whole: {
    h: 480,
    caption: 'Pictures and notifications take their own roads, so a slow upload never holds up a message.',
    nodes: [
      { id: 'a', kind: 'phone', x: 65, y: 240, name: 'Readers' }, { id: 'l', kind: 'lb', x: 215, y: 240, name: 'Gateway' }, { id: 's', kind: 'server', x: 385, y: 240, name: 'Chat servers', sub: '10, and 2 spare', tone: 'info' },
      { id: 'm', kind: 'db', x: 635, y: 240, name: 'Messages', sub: 'split by chat', tone: 'ok' }, { id: 'd', kind: 'cache', x: 635, y: 80, name: 'Directory', sub: 'and last seen' }, { id: 'p', kind: 'cloud', x: 635, y: 400, name: 'Push', sub: 'Apple and Google' },
      { id: 'c', kind: 'cloud', x: 215, y: 80, name: 'CDN', sub: 'near the reader' }, { id: 'f', kind: 'disk', x: 420, y: 80, name: 'Pictures', sub: '800 GB a day' },
    ],
    links: [{ from: 'a', to: 'l', flow: 1 }, { from: 'l', to: 's', flow: 1 }, { from: 's', to: 'm', flow: 1, tone: 'ok', label: 'save' }, { from: 's', to: 'd', label: 'who, where' }, { from: 's', to: 'p', label: 'if away', dash: true }, { from: 'a', to: 'c', flow: 0.6 }, { from: 'c', to: 'f', label: 'on a miss' }],
  },
}
