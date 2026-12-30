import type { SCell, Scene, Tone } from '../../scene/types.ts'

const NAMES = ['Application', 'Presentation', 'Session', 'Transport', 'Network', 'Data link', 'Physical']
const uses: [string, number, number][] = [['Cable light', 1, 1], ['Ping', 1, 3], ['Port check', 1, 4], ['Certificate check', 1, 6], ['Opening a page', 1, 7]]
export const scenes: Record<string, Scene> = {
  down: {
    caption: 'The cable is in and the shop answers a ping. The page still doesn’t load.',
    nodes: [{ id: 'm', kind: 'user', x: 90, y: 100, name: 'Mara', sub: '“The site is down”' }, { id: 't', kind: 'laptop', x: 90, y: 330, name: 'Theo' }, { id: 'r', kind: 'lb', x: 330, y: 330, name: 'Office router', sub: 'restarted twice' }, { id: 's', kind: 'shop', x: 620, y: 330, name: 'The shop', sub: 'page: timed out', tone: 'bad' }],
    links: [{ from: 'm', to: 't', arrow: true }, { from: 't', to: 'r', tone: 'ok', label: 'cable is in' }, { from: 'r', to: 's', tone: 'ok', label: 'ping: 12 ms' }],
  },
  layers: {
    caption: 'Seven jobs, stacked. Each one relies on everything below it and knows nothing about what’s above.',
    tables: [{ id: 't', x: 40, y: 60, w: 640, title: 'The seven layers, from the reader down to the wire', cols: ['Layer', 'Its job', 'When it breaks'], rows: [
      ['7 Application', 'Say what you want: a page, a name', 'Error 500'], ['6 Presentation', 'Encode and encrypt it', 'Certificate warning'], ['5 Session', 'Keep one conversation going', 'Logged out again'], ['4 Transport', 'Reach the right program', 'Port is closed'],
      ['3 Network', 'Find a way between networks', 'No route'], ['2 Data link', 'Reach the next machine along', 'Wrong local network'], ['1 Physical', 'Carry bits: wire, light, radio', 'Cable is out']] }],
    texts: [{ id: 'a', x: 360, y: 285, t: 'Data goes down the stack on one machine and up it on the other.', align: 'middle', size: 'md' }],
  },
  wrap: {
    caption: 'On the way down, each layer puts its own label on the front. At the other end they come off in reverse.',
    grids: [{ id: 'g', x: 85, y: 60, cols: 5, wide: 110, size: 48, title: 'One web page, on its way out', cells: ['HTTP', 'TLS', 'TCP', 'IP', 'Ethernet'].flatMap((_, row): SCell[] => ['Ethernet', 'IP', 'TCP', 'TLS', 'HTTP page'].map((t, col) => col < 4 - row ? {} : { t, tone: col === 4 - row ? 'info' : 'plain' })) }],
    texts: [{ id: 'a', x: 85, y: 330, t: 'Ethernet: which machine next?   IP: which computer?   TCP: which program?', size: 'md' }],
  },
  proof: {
    caption: 'What each probe touches. A good answer clears every filled square in its column.',
    grids: [{ id: 'g', x: 190, y: 80, cols: 5, wide: 100, size: 38, cells: NAMES.flatMap((_, i) => uses.map(([, lo, hi]): SCell => { const l = 7 - i; return l >= lo && l <= hi ? { tone: 'ok', solid: true } : { tone: 'dim' } })) }],
    texts: [...uses.map(([n], i) => ({ id: 'p' + i, x: 240 + i * 100, y: 66, t: n, align: 'middle' as const })), ...NAMES.map((n, i) => ({ id: 'l' + i, x: 180, y: 103 + i * 38, t: `${7 - i} ${n}`, align: 'end' as const, size: 'md' as const }))],
  },
  half: {
    caption: 'Ask in the middle first. Either answer throws away half the tower.',
    nodes: [{ id: 'a', kind: 'doc', x: 100, y: 220, name: 'Port check', sub: 'layers 1 to 4', tone: 'info' }, { id: 'b', kind: 'doc', x: 370, y: 100, name: 'Open the page', sub: 'read the error' }, { id: 'c', kind: 'doc', x: 370, y: 340, name: 'Trace the route', sub: 'how far do we get?' }, { id: 'd', kind: 'lock', x: 620, y: 100, name: 'Layer 5, 6 or 7' }, { id: 'e', kind: 'lb', x: 620, y: 340, name: 'Layer 4, 3 or lower', tone: 'bad', sub: 'it was here' }],
    links: [{ from: 'a', to: 'b', arrow: true, label: 'it’s open' }, { from: 'a', to: 'c', arrow: true, tone: 'bad', label: 'silence' }, { from: 'b', to: 'd', arrow: true }, { from: 'c', to: 'e', arrow: true, tone: 'bad' }],
  },
  four: {
    caption: 'The internet’s own rules use four layers. People still count to seven when they talk.',
    tables: [{ id: 'o', x: 60, y: 90, w: 250, title: 'OSI model', cols: ['Seven layers'], rows: NAMES.map((n, i) => [`${7 - i} ${n}`]), marks: { 0: 'info', 1: 'info', 2: 'info', 3: 'ok', 4: 'warn' } as Record<string, Tone> }, { id: 'i', x: 400, y: 90, w: 260, title: 'What the internet runs', cols: ['Four layers', 'Such as'], rows: [['Application', 'HTTP, TLS, DNS'], ['Transport', 'TCP, UDP'], ['Internet', 'IP'], ['Link', 'Ethernet, Wi-Fi']], marks: { 0: 'info', 1: 'ok', 2: 'warn' } as Record<string, Tone> }],
    texts: [{ id: 'a', x: 360, y: 310, t: 'Same colour, same job. Layers 5 to 7 fold into one, and so do 1 and 2.', align: 'middle' }],
  },
  now: {
    caption: 'The missing rule goes back in, and the notes on the wall say which question to ask first.',
    nodes: [{ id: 't', kind: 'laptop', x: 90, y: 150, name: 'Theo' }, { id: 'f', kind: 'lock', x: 350, y: 150, name: 'Firewall', sub: 'port 443: allowed', tone: 'ok' }, { id: 's', kind: 'shop', x: 610, y: 150, name: 'The shop', sub: 'open', tone: 'ok' }],
    links: [{ from: 't', to: 'f', flow: 1 }, { from: 'f', to: 's', flow: 1, tone: 'ok' }],
    tables: [{ id: 'n', x: 120, y: 280, w: 480, title: 'On the wall by the kettle', cols: ['Ask', 'If it answers', 'If it doesn’t'], rows: [['Is port 443 open?', 'Open the page', 'Trace the route'], ['Did the ping reply?', 'Layers 1 to 3 work', 'That proves nothing']] }],
  },
}
