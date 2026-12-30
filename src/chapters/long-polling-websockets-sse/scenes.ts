import type { Scene } from '../../scene/types.ts'
const poll = Array.from({ length: 6 }, (_, i) => [{ from: 0, to: 1, t0: 0.2 + i * 1.6, t1: 0.8 + i * 1.6, label: 'any news?' }, { from: 1, to: 0, t0: 0.95 + i * 1.6, t1: 1.55 + i * 1.6, label: i === 5 ? 'at Leeds' : 'no', tone: i === 5 ? 'ok' as const : 'dim' as const }]).flat()
export const scenes: Record<string, Scene> = {
  asking: {
    caption: 'One page and six seconds. A parcel has news about once in two minutes, so 119 answers in 120 are “no”.',
    lanes: [{ id: 'l', x: 90, y: 24, w: 540, h: 410, span: 10, actors: ['Page', 'Shop'], msgs: poll }],
  },
  hold: {
    caption: 'The shop keeps the question until it has something to say. No news for 30 seconds is also an answer.',
    lanes: [{ id: 'l', x: 90, y: 24, w: 540, h: 410, span: 10, actors: ['Page', 'Shop'], msgs: [
      { from: 0, to: 1, t0: 0.3, t1: 1, label: 'any news?' }, { from: 1, to: 0, t0: 3.4, t1: 4.1, label: 'at Leeds', tone: 'ok' }, { from: 0, to: 1, t0: 4.3, t1: 5, label: 'any news since then?' }, { from: 1, to: 0, t0: 8, t1: 8.7, label: 'nothing, ask again' }, { from: 0, to: 1, t0: 8.9, t1: 9.6, label: 'any news?' }],
      bars: [{ actor: 1, t0: 1, t1: 3.4, tone: 'info', label: 'waits 12 s' }, { actor: 1, t0: 5, t1: 8, tone: 'info', label: 'waits 30 s' }] }],
  },
  stream: {
    caption: 'One question, one answer, and the answer never ends. Each message is a few lines of plain text.',
    texts: [{ id: 'h1', x: 40, y: 50, t: 'The page asks once', size: 'md' }, { id: 'q', x: 40, y: 80, mono: true, t: 'GET /parcels/412/news\nAccept: text/event-stream' },
      { id: 'h2', x: 40, y: 160, t: 'After a tunnel, it asks again', size: 'md' }, { id: 'q2', x: 40, y: 190, mono: true, tone: 'info', t: 'GET /parcels/412/news\nLast-Event-ID: 8' },
      { id: 'h3', x: 370, y: 50, t: 'The shop keeps writing', size: 'md' }, { id: 'a', x: 370, y: 80, mono: true, t: '200 OK\nContent-Type: text/event-stream' }, { id: 'a1', x: 370, y: 140, mono: true, tone: 'ok', t: 'id: 7\ndata: {"at":"Leeds"}' }, { id: 'a2', x: 370, y: 200, mono: true, tone: 'dim', t: ': still here' }, { id: 'a3', x: 370, y: 244, mono: true, tone: 'ok', t: 'id: 8\ndata: {"at":"on the van"}' }, { id: 'a4', x: 370, y: 326, mono: true, tone: 'info', t: 'id: 9\ndata: {"at":"next door"}' }, { id: 'n', x: 370, y: 378, t: 'Sent in the tunnel, and sent again on her return.' }],
  },
  both: {
    caption: 'It begins as an HTTP request and becomes something else. After that, either side speaks whenever it likes.',
    lanes: [{ id: 'l', x: 90, y: 24, w: 540, h: 410, span: 10, actors: ['Page', 'Shop'], msgs: [
      { from: 0, to: 1, t0: 0.3, t1: 1, label: 'GET, Upgrade: websocket' }, { from: 1, to: 0, t0: 1.3, t1: 2, label: '101 Switching Protocols' }, { from: 1, to: 0, t0: 3, t1: 3.7, label: 'courier is 4 stops away', tone: 'ok' }, { from: 0, to: 1, t0: 4, t1: 4.7, label: 'gate code is 4471', tone: 'info' }, { from: 0, to: 1, t0: 5, t1: 5.7, label: 'mind the dog', tone: 'info' }, { from: 1, to: 0, t0: 6, t1: 6.7, label: 'courier says thanks', tone: 'ok' }, { from: 1, to: 0, t0: 7.6, t1: 8.3, label: 'ping', tone: 'dim' }, { from: 0, to: 1, t0: 8.6, t1: 9.3, label: 'pong', tone: 'dim' }],
      bars: [{ actor: 0, t0: 2, t1: 9.8, tone: 'ok', label: 'open' }, { actor: 1, t0: 2, t1: 9.8, tone: 'ok' }] }],
  },
  choose: {
    caption: 'Start at the top and go down only when you need what the next row gives.',
    tables: [{ id: 't', x: 30, y: 70, w: 660, title: 'Four ways to bring news to a page', cols: ['Way', 'News is late by', 'Connection', 'Page can talk'], rows: [['Polling', 'up to the gap', 'one per question', 'by asking'], ['Long polling', 'one trip or two', 'held, then again', 'by asking'], ['Server-Sent Events', 'one trip', 'stays open', 'in separate requests'], ['WebSocket', 'one trip', 'stays open', 'on the same line']], marks: { '2': 'ok' } }],
    bars: [{ id: 'b', x: 30, y: 260, w: 660, title: 'Cores kept busy by a million quiet pages, in this chapter’s lab', items: [{ name: 'Ask every second', v: 200, text: '200', tone: 'bad' }, { name: 'Ask every 30 s', v: 6.7, text: '7', tone: 'plain' }, { name: 'Long polling', v: 11.4, text: '11', tone: 'warn' }, { name: 'Server-Sent Events', v: 5, text: '5', tone: 'ok' }, { name: 'WebSocket', v: 6.3, text: '6', tone: 'ok' }] }],
  },
  quiet: {
    caption: 'The proxy can’t tell a quiet line from a dead one. A heartbeat tells it, and tells the shop too.',
    nodes: [{ id: 'a', kind: 'phone', x: 80, y: 100, name: 'Reader A', sub: 'nothing to hear' }, { id: 'b', kind: 'phone', x: 80, y: 240, name: 'Reader B', sub: 'heartbeats', tone: 'ok' }, { id: 'c', kind: 'phone', x: 80, y: 380, name: 'Reader C', sub: 'in a tunnel', off: true }, { id: 'p', kind: 'lb', x: 360, y: 240, name: 'Proxy', sub: 'cuts after 60 s' }, { id: 's', kind: 'server', x: 620, y: 240, name: 'Shop', sub: 'thinks C is there', tone: 'warn' }],
    links: [{ from: 'a', to: 'p', cut: true, tone: 'bad', label: '60 s of silence' }, { from: 'b', to: 'p', flow: 0.5, tone: 'ok', label: 'every 15 s' }, { from: 'c', to: 'p', dash: true, tone: 'warn', label: 'no reply, twice' }, { from: 'p', to: 's', flow: 0.8 }],
    texts: [{ id: 'm', x: 460, y: 370, t: 'Memory: 20 KB for each line,\ndead ones included.' }],
  },
  storm: {
    caption: 'The same 250,000 readers after one crash. Four servers can greet 8,000 a second. The lower crowd is thin enough.',
    plots: [{ id: 'a', x: 80, y: 60, w: 600, h: 120, title: 'Everyone tries again after 1, 2, 4, 8 … seconds (thousands)', xlabel: 'seconds after the crash', xmax: 35, ymax: 250, series: [{ name: '', tone: 'bad', pts: [[0, 0], [0.9, 0], [1, 250], [1.2, 0], [2.9, 0], [3, 210], [3.2, 0], [6.9, 0], [7, 170], [7.2, 0], [14.9, 0], [15, 130], [15.2, 0], [30.9, 0], [31, 90], [31.2, 0], [35, 0]] }] }, { id: 'b', x: 80, y: 270, w: 600, h: 120, title: 'Each picks a random moment in the next 30 seconds (thousands)', xlabel: 'seconds after the crash', xmax: 35, ymax: 250, series: [{ name: '', tone: 'ok', pts: [[0, 0], [0.5, 8.3], [30, 8.3], [30.5, 0], [35, 0]] }] }],
  },
  now: {
    caption: 'Any server may hold the reader who cares about parcel 412, so news goes to all five.',
    nodes: [{ id: 'v', kind: 'van', x: 70, y: 230, name: 'Courier', sub: '“at Leeds”' }, { id: 'q', kind: 'queue', x: 250, y: 230, name: 'Broker', sub: 'parcel news', tone: 'info' }, { id: 'a', kind: 'server', x: 450, y: 80, name: 'Server 1', sub: '200,000 open', fill: 0.67 }, { id: 'b', kind: 'server', x: 450, y: 230, name: 'Server 2', sub: '200,000 open', fill: 0.67 }, { id: 'c', kind: 'server', x: 450, y: 380, name: '3 more', sub: 'room for a loss', fill: 0.67 }, { id: 'r', kind: 'phone', x: 645, y: 230, name: 'Reader 88', sub: 'parcel 412', tone: 'ok' }, { id: 'o', kind: 'users', x: 645, y: 80, name: 'Others' }, { id: 'o2', kind: 'users', x: 645, y: 380, name: 'Others' }],
    links: [{ from: 'v', to: 'q', flow: 0.6 }, { from: 'q', to: 'a', arrow: true, flow: 0.6 }, { from: 'q', to: 'b', arrow: true, flow: 0.6 }, { from: 'q', to: 'c', arrow: true, flow: 0.6 }, { from: 'b', to: 'r', flow: 0.8, tone: 'ok' }, { from: 'a', to: 'o', dash: true }, { from: 'c', to: 'o2', dash: true }],
  },
}
