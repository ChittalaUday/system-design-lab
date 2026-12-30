import type { Scene } from '../../scene/types.ts'

// TCP's sending window, in packets: doubles each round trip from 1 until it reaches the threshold or loses a packet, then halves and climbs by 1.
const window = (() => { const out: [number, number][] = []; let w = 1, slow = true; for (let t = 0; t <= 40; t++) { out.push([t, w]); if (w >= 32) { w = 16; slow = false } else w = slow ? w * 2 : w + 1 } return out })()
export const scenes: Record<string, Scene> = {
  reading: {
    caption: 'One line from the office, two kinds of traffic. What’s right for one is wrong for the other.',
    nodes: [{ id: 'm', kind: 'user', x: 90, y: 110, name: 'Mara', sub: 'reading aloud' }, { id: 'p', kind: 'phone', x: 90, y: 340, name: 'Phone orders' }, { id: 'o', kind: 'laptop', x: 290, y: 225, name: 'Office', sub: 'one line out' }, { id: 's', kind: 'server', x: 480, y: 225, name: 'The shop' }, { id: 'l', kind: 'users', x: 650, y: 110, name: 'Listeners', sub: '“…the orch…rd”', tone: 'warn' }, { id: 'w', kind: 'doc', x: 650, y: 340, name: 'Order 1041', sub: 'no address', tone: 'bad' }],
    links: [{ from: 'm', to: 'o', flow: 1.4 }, { from: 'p', to: 'o', flow: 0.5 }, { from: 'o', to: 's', flow: 2 }, { from: 's', to: 'l', flow: 1.4, tone: 'warn' }, { from: 's', to: 'w', flow: 0.5, tone: 'bad' }],
  },
  ports: {
    caption: 'The address finds the machine. The port finds the program.',
    zones: [{ id: 'z', x: 380, y: 20, w: 320, h: 420, name: 'The shop, 10.0.0.5' }],
    nodes: [{ id: 'o', kind: 'laptop', x: 90, y: 225, name: 'Office' }, { id: 'a', kind: 'doc', x: 600, y: 90, name: 'Web pages' }, { id: 'b', kind: 'doc', x: 600, y: 225, name: 'Phone orders' }, { id: 'c', kind: 'doc', x: 600, y: 360, name: 'Mara’s voice' }, { id: 'd', kind: 'lb', x: 440, y: 225, name: 'Network card' }],
    links: [{ from: 'o', to: 'd', flow: 1.4, label: 'to 10.0.0.5, port 9000' }, { from: 'd', to: 'a', label: '443' }, { from: 'd', to: 'b', flow: 1.4, tone: 'info', label: '9000' }, { from: 'd', to: 'c', label: '9001' }],
  },
  tcp: {
    caption: 'Three messages to open. Then every packet is numbered, and what’s missing is sent again.',
    lanes: [{ id: 'l', x: 60, y: 10, w: 600, h: 440, span: 12, actors: ['Office', 'Shop'], msgs: [
      { from: 0, to: 1, t0: 0.2, t1: 1, label: 'SYN: hello?' }, { from: 1, to: 0, t0: 1.1, t1: 1.9, label: 'SYN-ACK: hello, go on' }, { from: 0, to: 1, t0: 2, t1: 2.8, label: 'ACK, and packet 1', tone: 'info' },
      { from: 0, to: 1, t0: 3.2, t1: 4, label: 'packet 2: lost', lost: true }, { from: 0, to: 1, t0: 4.2, t1: 5, label: 'packet 3', tone: 'info' }, { from: 1, to: 0, t0: 5.6, t1: 6.4, label: 'ACK: I still want 2', tone: 'warn' },
      { from: 0, to: 1, t0: 8.2, t1: 9, label: 'packet 2, again', tone: 'warn' }, { from: 1, to: 0, t0: 9.6, t1: 10.4, label: 'ACK: next is 4', tone: 'ok' }], bars: [{ actor: 1, t0: 5, t1: 9, tone: 'warn', label: '3 is held back' }] }],
  },
  pace: {
    caption: 'TCP sends more and more until a packet is lost. Then it halves, and feels its way up again.',
    plots: [{ id: 'p', x: 80, y: 50, w: 580, h: 330, title: 'Packets TCP allows itself in flight', xlabel: 'round trips', series: [{ name: '', pts: window, tone: 'info' }], xmax: 40, ymax: 40 }],
    texts: [{ id: 'a', x: 175, y: 82, t: 'Lost one', size: 'md', tone: 'bad' }, { id: 'b', x: 210, y: 270, t: 'Half speed, then climb', size: 'md' }],
  },
  udp: {
    caption: 'No hello, no ACK, no repeat. Packet 3 is gone, and packet 4 is on time.',
    lanes: [{ id: 'l', x: 60, y: 10, w: 600, h: 300, span: 6, actors: ['Office', 'Shop'], msgs: [1, 2, 3, 4, 5].map(i => ({ from: 0, to: 1, t0: i - 0.8, t1: i, label: i === 3 ? 'sound 3: lost' : `sound ${i}`, tone: 'info' as const, lost: i === 3 })) }],
    grids: [{ id: 'h', x: 172, y: 370, cols: 5, wide: 75, size: 40, title: 'What listeners hear', cells: [1, 2, 3, 4, 5].map(i => i === 3 ? { t: 'silence', tone: 'bad' as const } : { t: `${i}`, tone: 'ok' as const, solid: true }) }],
  },
  line: {
    caption: 'A piece of an order is lost. Mara’s next words have arrived, and nobody may have them yet.',
    lanes: [{ id: 'l', x: 20, y: 10, w: 440, h: 440, span: 10, actors: ['Office', 'Shop'], msgs: [
      { from: 0, to: 1, t0: 0.4, t1: 1.4, label: 'voice 7', tone: 'info' }, { from: 0, to: 1, t0: 1.6, t1: 2.6, label: 'order 1041: lost', lost: true }, { from: 0, to: 1, t0: 2.8, t1: 3.8, label: 'voice 8', tone: 'info' }, { from: 0, to: 1, t0: 4, t1: 5, label: 'voice 9', tone: 'info' }, { from: 0, to: 1, t0: 5.2, t1: 6.2, label: 'voice 10', tone: 'info' }, { from: 0, to: 1, t0: 7.6, t1: 8.6, label: 'order 1041, again', tone: 'warn' }] }],
    grids: [{ id: 'g', x: 510, y: 150, cols: 1, wide: 170, size: 34, title: 'Held back by TCP', cells: [{ t: 'order 1041?', tone: 'bad' }, { t: 'voice 8', tone: 'warn', solid: true }, { t: 'voice 9', tone: 'warn', solid: true }, { t: 'voice 10', tone: 'warn', solid: true }] }],
  },
  choose: {
    caption: 'Ask what a missing piece costs, then ask what a late piece costs.',
    tables: [{ id: 't', x: 30, y: 70, w: 660, title: 'What Inkwell sends, and how', cols: ['What', 'If it’s missing', 'If it’s late', 'So use'], rows: [['Phone order', 'Wrong parcel', 'Nobody notices', 'TCP'], ['Web page', 'Broken page', 'A slower page', 'TCP, or QUIC'], ['E-book file', 'Can’t be opened', 'A longer wait', 'TCP'], ['Mara’s voice', 'A tiny gap', 'Worthless', 'UDP'], ['A name lookup', 'Ask again', 'Ask again', 'UDP'], ['Position in a game', 'Next one is better', 'Worthless', 'UDP']], marks: { '0,3': 'info', '1,3': 'info', '2,3': 'info', '3,3': 'ok', '4,3': 'ok', '5,3': 'ok' } }],
  },
}
