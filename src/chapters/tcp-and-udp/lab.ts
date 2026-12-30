import { num, run, sum, type Lab } from '../../lab/kit.ts'
import type { Scene, Tone } from '../../scene/types.ts'

// The office sends two things up one line to the shop: Mara's voice, cut into pieces of 100 ms (400 bytes), and phone orders,
// five pieces of 1,000 bytes each, one piece every 200 ms. Real calls use pieces of about 20 ms; these are larger so you can read them.
// The line loses each packet with the chance you set, and adds up to 20 ms of its own. It never knows what a packet holds.
// UDP: send and forget, 28 bytes of headers. A piece that is lost is gone, unless the next packet also carries it.
// TCP: a three-step opening, 40 bytes of headers, and an acknowledgement (ACK) for each packet, naming the next one wanted.
//   No ACK within one round trip + 200 ms, or three ACKs asking for the same packet: send the oldest one again, waiting twice as long each time.
//   The far end hands pieces over strictly in order, so it holds back whatever arrives after a gap. Sending windows never fill at this rate.
// The player plays piece k a fixed time after it was spoken. If it isn't there and TCP will still bring it, it pauses; otherwise it skips.
const DT = 0.025, PIECE = 0.1, ORDER = 5, WIN = 0.9
type C = { loss: number; delay: number; voice: string; orders: string; share: boolean; twice: boolean; behind: number }
interface Item { k: 'v' | 'o'; n: number }
interface Pkt { c: string; kind: 'data' | 'ack' | 'syn' | 'synack'; seq: number; items: Item[]; t0: number; t1: number; lost: boolean; again: boolean }
interface Sent { seq: number; item: Item }
interface Conn { open: boolean; syn: number; tries: number; next: number; q: Item[]; sent: Sent[]; want: number; held: { seq: number; item: Item }[]; dup: number; fast: number; timer: number; back: number }
interface S {
  now: number; net: Pkt[]; conns: Record<string, Conn>; vn: number; on: number; voice: number[]; play: number; off: number; set: number; paused: number
  heard: string[]; pauses: number; gaps: number; orders: { n: number; got: number[]; at: number; done: number }[]; lost: number; done: number; bytes: number[]; dropV: number; dropO: number; cut: number; held: number; maxHeld: number; again: number; lastO: number[]
}
const conn = (): Conn => ({ open: false, syn: -9, tries: 0, next: 0, q: [], sent: [], want: 0, held: [], dup: 0, fast: -1, timer: 0, back: 0 })
const path = (k: 'v' | 'o', c: C) => (k === 'v' ? c.voice : c.orders) === 'udp' ? 'udp' : c.share && c.voice === 'tcp' && c.orders === 'tcp' ? 'both' : k === 'v' ? 'voice' : 'orders'
const has = (l: number[], n: number) => l.includes(n)
const holes = (s: S) => { const h = s.heard.filter(x => x !== 'pause'); return h.length ? h.filter(x => x === 'gap').length / h.length : 0 }
const kb = (s: S) => sum(s.bytes) / Math.max(DT, s.bytes.length * DT) / 1000
const heldNow = (s: S) => sum(Object.values(s.conns).map(x => x.held.length))

function step(s: S, c: C, rnd: () => number, t: number) {
  s.now = t
  let bytes = 0
  const one = c.delay / 1000, rtt = 2 * one + 0.02
  const send = (key: string, kind: Pkt['kind'], seq: number, items: Item[], again = false) => {
    let lost = rnd() * 100 < c.loss || s.cut > t
    if (kind === 'data' && !again) for (const i of items.slice(0, 1)) { if (i.k === 'v' && s.dropV) { s.dropV--; lost = true } else if (i.k === 'o' && s.dropO) { s.dropO--; lost = true } }
    s.net.push({ c: key, kind, seq, items: items.map(i => ({ ...i })), t0: t, t1: t + one + rnd() * 0.02, lost, again }); bytes += (key === 'udp' ? 28 : 40) + sum(items.map(i => i.k === 'v' ? 400 : 1000)); if (again) s.again++
  }
  const give = (i: Item) => {
    if (i.k === 'v') { if (!has(s.voice, i.n)) s.voice = [...s.voice.filter(n => n >= s.play - 20).slice(-200), i.n]; return }
    const o = s.orders.find(x => x.n === Math.floor(i.n / ORDER)); if (o && !has(o.got, i.n)) { o.got.push(i.n); if (o.got.length === ORDER) { o.done = t; s.done++ } }
  }
  // Arrivals, in the order they land.
  for (const p of s.net.filter(p => !p.lost && p.t1 <= t + 1e-9 && p.t1 > t - DT + 1e-9).sort((a, b) => a.t1 - b.t1)) {
    if (p.c === 'udp') { p.items.forEach(give); continue }
    const k = s.conns[p.c]
    if (p.kind === 'syn') send(p.c, 'synack', 0, [])
    else if (p.kind === 'synack') { if (!k.open) { k.open = true; send(p.c, 'ack', -1, []) } }
    else if (p.kind === 'data') {
      if (p.seq >= k.want && !k.held.some(h => h.seq === p.seq)) k.held.push({ seq: p.seq, item: { ...p.items[0] } })
      for (let h; (h = k.held.find(x => x.seq === k.want)); ) { give(h.item); k.held = k.held.filter(x => x !== h); k.want++ }
      send(p.c, 'ack', k.want, [])
    } else if (p.seq >= 0) {
      if (k.sent.some(x => x.seq < p.seq)) { k.sent = k.sent.filter(x => x.seq >= p.seq); k.dup = 0; k.back = 0; k.timer = t }
      else if (k.sent.some(x => x.seq === p.seq) && ++k.dup === 3 && k.fast !== p.seq) { const x = k.sent.find(x => x.seq === p.seq)!; k.fast = p.seq; k.timer = t; send(p.c, 'data', x.seq, [x.item], true) }
    }
  }
  // New things to send.
  const out = (i: Item) => { const key = path(i.k, c); if (key === 'udp') return send('udp', 'data', i.n, c.twice && i.n ? [i, { k: i.k, n: i.n - 1 }] : [i]); (s.conns[key] ??= conn()).q.push(i) }
  while ((s.vn + 1) * PIECE <= t + 1e-9) out({ k: 'v', n: s.vn++ })
  while (s.on * 0.2 + 0.05 <= t + 1e-9) { if (s.on % ORDER === 0) s.orders = [...s.orders.slice(-7), { n: s.on / ORDER, got: [], at: t, done: 0 }]; out({ k: 'o', n: s.on++ }) }
  for (const key of Object.keys(s.conns)) {
    const k = s.conns[key]
    if (!k.open) { if (t - k.syn >= (k.tries ? 2 ** (k.tries - 1) : 0) - 1e-9) { k.syn = t; k.tries++; send(key, 'syn', 0, []) } continue }
    const x = k.sent[0]; if (x && t - k.timer >= (rtt + 0.2) * 2 ** Math.min(4, k.back) - 1e-9) { k.timer = t; k.back++; send(key, 'data', x.seq, [x.item], true) }
    for (const i of k.q) { if (!k.sent.length) k.timer = t; k.sent.push({ seq: k.next, item: i }); send(key, 'data', k.next++, [i]) }
    k.q = []
  }
  // The player, some time behind Mara.
  if (s.set !== c.behind) { s.set = c.behind; const old = s.off; s.off = c.behind / 1000; s.play = Math.max(0, s.play + Math.round((old - s.off) / PIECE)); s.paused = 0 }
  const say = (r: string) => { s.heard = [...s.heard.slice(-39), r] }
  while (s.play * PIECE + s.off <= t + 1e-9) {
    const coming = Object.values(s.conns).some(k => [...k.q, ...k.sent.map(x => x.item), ...k.held.map(x => x.item)].some(i => i.k === 'v' && i.n === s.play))
    if (has(s.voice, s.play)) { say('ok'); s.play++; s.paused = 0 } else if (coming) { s.off += DT; s.paused += DT; if (s.paused === DT) s.pauses++; if (Math.abs(s.paused / PIECE - Math.round(s.paused / PIECE)) < 1e-6) say('pause'); break } else { say('gap'); s.gaps++; s.play++; s.paused = 0 }
  }
  for (const o of s.orders) if (!o.done && !has(s.lastO, o.n) && t - o.at > 2 && !Object.values(s.conns).some(k => [...k.q, ...k.sent.map(x => x.item), ...k.held.map(x => x.item)].some(i => i.k === 'o' && Math.floor(i.n / ORDER) === o.n))) { s.lost++; s.lastO = [...s.lastO.slice(-9), o.n] }
  s.held = heldNow(s); s.maxHeld = Math.max(s.maxHeld, s.held)
  s.net = s.net.filter(p => p.t1 > t - WIN); s.bytes = [...s.bytes.slice(-79), bytes]
}
const name = (i: Item) => i.k === 'v' ? `voice ${i.n + 1}` : `order ${Math.floor(i.n / ORDER) + 1}.${(i.n % ORDER) + 1}`
function view(s: S, c: C, t: number): Scene {
  const base = Math.max(0, t - WIN + 0.1), cells = s.heard.map(h => ({ tone: (h === 'ok' ? 'ok' : h === 'gap' ? 'bad' : 'warn') as Tone, solid: h !== 'gap', t: h === 'ok' ? '' : h === 'gap' ? '×' : 'II' }))
  const held = Object.values(s.conns).flatMap(k => k.held).slice(0, 8), state = (o: S['orders'][number]) => o.done ? 'Complete' : has(s.lastO, o.n) ? 'Lost a piece' : 'On its way'
  const os = [...s.orders].slice(-4)
  return {
    lanes: [{ id: 'l', x: 6, y: 14, w: 440, h: 436, span: WIN, now: Math.min(WIN, t - base), actors: ['Office', 'Shop'], msgs: s.net.filter(p => p.t0 >= base).sort((a, b) => +(a.kind === 'data') - +(b.kind === 'data') || +a.again - +b.again).map(p => ({
      from: p.kind === 'ack' && p.seq >= 0 || p.kind === 'synack' ? 1 : 0, to: p.kind === 'ack' && p.seq >= 0 || p.kind === 'synack' ? 0 : 1, t0: p.t0 - base, t1: p.t1 - base, lost: p.lost,
      label: p.kind === 'syn' ? 'hello?' : p.kind === 'synack' ? 'hello, go on' : p.kind === 'ack' ? (p.seq < 0 ? 'right' : '') : (p.lost && t > p.t0 + (p.t1 - p.t0) * 0.55 ? 'lost: ' : p.again ? 'again: ' : '') + p.items.map((i, n) => n ? `+${i.n + 1}` : name(i)).join(' '),
      tone: (p.kind === 'data' ? (p.again ? 'warn' : p.items[0].k === 'v' ? 'info' : 'plain') : 'dim') as Tone })) }],
    grids: [
      { id: 'hear', x: 470, y: 46, cols: 10, size: 23, title: 'What readers hear, newest last', cells: Array.from({ length: 40 }, (_, i) => cells[i] ?? { tone: 'dim' as Tone }) },
      { id: 'held', x: 470, y: 196, cols: 4, wide: 57, size: 23, title: 'Here, but held back by TCP', cells: Array.from({ length: 8 }, (_, i) => held[i] ? { t: held[i].item.k === 'v' ? `voice` : 'order', tone: 'warn' as Tone, solid: true } : { tone: 'dim' as Tone }) },
    ],
    tables: [{ id: 'ord', x: 470, y: 286, w: 234, title: 'Phone orders', cols: ['No.', 'Pieces', ''], rows: Array.from({ length: 4 }, (_, i) => os[i] ? [os[i].n + 1, `${os[i].got.length} of ${ORDER}`, state(os[i])] : ['', '', '']), marks: Object.fromEntries(os.map((o, i) => [`${i},2`, (o.done ? 'ok' : has(s.lastO, o.n) ? 'bad' : 'info') as Tone])) }],
    texts: [{ id: 'lag', x: 470, y: 430, t: `Readers are ${num(s.off, 2)} s behind Mara.`, tone: s.off > 0.6 ? 'warn' : 'plain' }],
  }
}
const good = (s: S) => s.heard.length >= 5 && s.paused === 0 && s.heard.at(-1) === 'ok'
const base: C = { loss: 0, delay: 50, voice: 'udp', orders: 'tcp', share: false, twice: false, behind: 300 }
const lab: Lab<S, C> = {
  dt: DT, ms: 80, cfg: base,
  controls: [
    { id: 'voice', label: 'Send Mara’s voice by', kind: 'choice', options: [{ value: 'tcp', label: 'TCP' }, { value: 'udp', label: 'UDP' }] },
    { id: 'orders', label: 'Send orders by', kind: 'choice', options: [{ value: 'tcp', label: 'TCP' }, { value: 'udp', label: 'UDP' }] },
    { id: 'share', label: 'Put both on one connection', kind: 'toggle', note: 'One opening, one order for everything', when: c => c.voice === 'tcp' && c.orders === 'tcp' },
    { id: 'twice', label: 'Carry the last piece again', kind: 'toggle', note: 'Each UDP packet also repeats the one before', when: c => c.voice === 'udp' || c.orders === 'udp' },
    { id: 'behind', label: 'Play this far behind Mara', kind: 'number', min: 150, max: 1500, step: 50, unit: 'ms' },
    { id: 'loss', label: 'Packets the line loses', kind: 'number', min: 0, max: 20, unit: '%' },
    { id: 'delay', label: 'Time to cross, one way', kind: 'number', min: 25, max: 200, step: 25, unit: 'ms' },
  ],
  init: c => ({ now: 0, net: [], conns: {}, vn: 0, on: 0, voice: [], play: 0, off: c.behind / 1000, set: c.behind, paused: 0, heard: [], pauses: 0, gaps: 0, orders: [], lost: 0, done: 0, bytes: [], dropV: 0, dropO: 0, cut: 0, held: 0, maxHeld: 0, again: 0, lastO: [] }),
  step, view,
  actions: [
    { id: 'dropv', label: 'Lose the next piece of voice', tone: 'bad', run: s => { s.dropV++ } },
    { id: 'dropo', label: 'Lose the next piece of an order', tone: 'bad', run: s => { s.dropO++ } },
    { id: 'cut', label: 'Cut the line briefly', tone: 'bad', run: s => { s.cut = s.now + 0.3 } },
  ],
  say: (s, c) => {
    const h = Object.values(s.conns).find(k => k.held.length)
    if (s.paused > 0) return h ? `Readers hear a pause. ${h.held.length} later piece${h.held.length > 1 ? 's have' : ' has'} arrived, but TCP won’t hand ${h.held.length > 1 ? 'them' : 'it'} over until the missing one comes.` : 'Readers hear a pause while the missing piece is sent again.'
    if (h) return 'A piece is missing. TCP holds back what came after it, and asks for the missing one.'
    if (Object.values(s.conns).some(k => !k.open)) return 'TCP opens with three short messages before any data can go.'
    if (s.heard.at(-1) === 'gap') return 'That piece never came. The player leaves a short silence and carries on.'
    if (s.heard.slice(-10).includes('gap')) return 'A tenth of a second went missing. Mara is still on time.'
    if (s.lastO.length && s.orders.some(o => has(s.lastO, o.n))) return 'An order is missing a piece, and UDP won’t send it again. Nobody was told.'
    return c.voice === 'udp' ? 'Voice goes out and is forgotten. No replies, no waiting.' : 'Each piece is acknowledged. The thin lines coming back are the ACKs.'
  },
  readouts: s => [
    { name: 'Behind Mara', value: `${num(s.off * 1000)} ms`, tone: s.off > 0.6 ? 'warn' : 'plain' }, { name: 'Voice missing', value: `${num(holes(s) * 100, 1)}%`, tone: holes(s) > 0.01 ? 'bad' : 'ok' }, { name: 'Pauses so far', value: String(s.pauses), tone: s.pauses ? 'warn' : 'plain' },
    { name: 'Orders lost', value: `${s.lost} of ${s.lost + s.done}`, tone: s.lost ? 'bad' : 'ok' }, { name: 'Data sent', value: `${num(kb(s), 1)} KB/s` },
  ],
  charts: [{ title: 'How far readers are behind Mara', unit: ' ms', floor: 600, series: [{ name: 'Behind', get: s => Math.round(s.off * 1000) }] }, { title: 'Pieces held back', floor: 4, series: [{ name: 'Held', get: s => s.held }] }],
  missions: {
    explore: {
      title: 'Lose one piece, twice', say: 'Mara reads aloud in the office, and her voice goes up the line to the shop in pieces. **Lose one piece while it travels by UDP, then one while it travels by TCP.** Watch what each does about it.',
      setup: { script: [['wait', 20]] },
      tasks: [{ text: 'Lose a piece of voice sent by UDP, and hear the gap', done: h => h.used('dropv') > 0 && h.ever((s, c) => c.voice === 'udp' && s.heard.at(-1) === 'gap') }, { text: 'Switch the voice to TCP and watch it say hello', done: h => h.c.voice === 'tcp' && Object.values(h.s.conns).some(k => k.open) && (h.s.conns.voice?.open || h.s.conns.both?.open || false) }, { text: 'Lose a piece sent by TCP, and see it sent again', done: h => h.used('dropv') > 0 && h.s.net.some(p => p.again && !p.lost && p.items[0].k === 'v') }],
      hints: ['Press play, then use the button that loses a piece.', 'The switch at the top of the settings changes how the voice travels. TCP needs a moment to open.', 'Lose another piece after TCP has opened. The repeat is marked “again”.'],
      learned: 'UDP sends and forgets, so a lost piece is a gap. TCP notices, sends it again and keeps everything in order. The repair takes **more than one round trip**, and readers hear that as a pause.',
      solve: [['do', 'dropv'], ['wait', 40], ['set', { voice: 'tcp' }], ['wait', 30], ['do', 'dropv'], ['wait', 50]],
    },
    simulate: {
      title: 'Find the smallest head start', say: 'The line now loses **4 packets in 100**. The voice goes by TCP, so nothing is ever missing, but every repair is a pause. Play further behind Mara and the repair is done before anyone notices. How far behind is enough?',
      setup: { cfg: { voice: 'tcp', loss: 4, delay: 75, behind: 250 } },
      tasks: [{ text: 'Hear at least one pause', done: h => h.s.pauses > 0 }, { text: 'Play 4 seconds without a pause or a gap', done: h => h.held(160, good) }, { text: 'Do that 900 ms behind or less', done: h => h.held(160, s => good(s) && s.off <= 0.901) }],
      hints: ['Listen first. Each pause pushes readers further behind, and they stay there.', 'A piece takes 100 ms to record. If it’s lost, TCP needs up to 440 ms to notice, and the repeat needs 85 more to cross.', 'That’s about 625 ms for one loss. Two losses close together take longer, so try 800.'],
      learned: 'A buffer hides repairs, and its price is delay. Watching a film, nobody minds two seconds. In a conversation, everyone does.',
      solve: [['wait', 60], ['set', { behind: 800 }], ['wait', 215]],
    },
    break: {
      title: 'Make an order interrupt Mara', say: 'To save a connection, Theo sent the voice and the orders down **one TCP connection**. Now lose a piece of an order, and listen to Mara. Then try the opposite mistake: send the orders by UDP.',
      setup: { cfg: { voice: 'tcp', orders: 'tcp', share: true, behind: 250 }, script: [['wait', 30]] },
      tasks: [{ text: 'Lose a piece of an order', done: h => h.used('dropo') > 0 }, { text: 'Hold back 3 pieces that have already arrived', done: h => h.ever(s => s.held >= 3) }, { text: 'Lose a whole order by sending it with UDP', done: h => h.c.orders === 'udp' && h.s.lost > 0 }],
      hints: ['Use the button that loses a piece of an order, and watch the box in the middle on the right.', 'A longer line makes the repair slower, so more pieces pile up behind the gap. Try 100 ms or more each way.', 'For the last task, switch orders to UDP, lose a piece, and wait two seconds. No repair comes.'],
      learned: 'Mara’s voice was there, and TCP wouldn’t hand it over, because an order’s piece was missing in front of it. This is **head-of-line blocking**. Things that don’t depend on each other shouldn’t wait in one line.',
      solve: [['set', { delay: 100 }], ['do', 'dropo'], ['wait', 50], ['set', { orders: 'udp' }], ['do', 'dropo'], ['wait', 130]],
    },
    fix: {
      title: 'Give each what it needs', say: 'The line loses 6 packets in 100. Mara wants to answer questions, so readers may be **at most 400 ms behind her**, with under 1% of her voice missing. Every order must arrive. Separate connections are a start, and not enough.',
      setup: { cfg: { voice: 'tcp', orders: 'tcp', share: true, behind: 300, loss: 6 }, script: [['wait', 60]] },
      tasks: [{ text: 'Keep readers 400 ms behind or less for 3 seconds', done: h => h.held(120, s => s.off <= 0.401 && s.heard.length >= 20) }, { text: 'Do that without a gap or a pause', done: h => h.held(120, s => s.off <= 0.401 && good(s)) }, { text: 'Complete 5 orders without losing one', done: h => h.s.lost === 0 && h.s.done - h.frames[0].s.done >= 5 }],
      hints: ['By TCP, one repair costs more than 400 ms. No setting changes that.', 'UDP keeps up, and leaves 6 gaps in 100. Could the missing piece travel some other way, without asking for it?', 'Send the voice by UDP and carry the last piece again. The copy arrives 100 ms later, so play at least 300 ms behind.'],
      learned: 'When there’s no time to ask again, send the spare before it’s needed. Two packets in a row must be lost before anyone hears a gap. It costs more data, and orders still need TCP.',
      solve: [['set', { share: false }], ['wait', 30], ['set', { voice: 'udp' }], ['set', { twice: true }], ['set', { behind: 350 }], ['wait', 330]],
    },
  },
  prove: {
    title: 'Set up the line for the autumn tour', say: 'Mara will read live from a village hall, on a line that loses **5 packets in 100** and takes 50 ms each way. The tests run three evenings and lose pieces of both kinds. Choose how each thing travels, and how far behind readers hear it.',
    start: { voice: 'tcp', orders: 'tcp', share: true, behind: 300, loss: 5, delay: 50 }, hints: ['Decide the orders first: may one ever be missing?', 'Then the voice: may it ever be late?', 'The spare copy of a piece arrives 100 ms after the original. Leave time for it, and no more.'],
    checks: c0 => {
      const c = { ...c0, loss: 5, delay: 50 }, runs = [1, 3, 5].map(k => run(lab, c, 700, [[100, 'dropo'], [220, 'dropv'], [380, 'dropo'], [380, 'dropo'], [500, 'dropv']], k).at(-1)!.s)
      const played = sum(runs.map(s => s.play)), gap = sum(runs.map(s => s.gaps)) / played, behind = Math.max(...runs.map(s => s.off)) * 1000, pauses = sum(runs.map(s => s.pauses)), lost = sum(runs.map(s => s.lost)), done = sum(runs.map(s => s.done)), data = sum(runs.map(kb)) / 3
      return [
        { name: 'Every order arrives', pass: lost === 0 && done > 25, got: `${lost} of ${lost + done} orders were lost`, want: 'none lost' },
        { name: 'Mara is on time', pass: behind <= 400, got: `Readers ended up ${num(behind)} ms behind`, want: '400 ms at most' },
        { name: 'Mara is clear', pass: gap <= 0.01 && pauses <= 1, got: `${num(gap * 100, 1)}% of the voice was missing, with ${pauses} pauses`, want: 'under 1% missing and no more than 1 pause' },
        { name: 'The village hall’s line', pass: data <= 16, got: `${num(data, 1)} KB a second`, want: '16 KB a second at most' },
      ]
    },
    answer: { voice: 'udp', orders: 'tcp', twice: true, behind: 350, share: false }, wrong: [{ share: false }, { voice: 'udp', orders: 'tcp', twice: false, behind: 350 }, { voice: 'udp', orders: 'udp', twice: true, behind: 350 }, { voice: 'udp', orders: 'tcp', twice: true, behind: 200 }, { voice: 'tcp', orders: 'tcp', share: false, behind: 700 }],
    questions: [
      { kind: 'choice', ask: 'A two-player game sends each player’s position 30 times a second. One update is lost. What should happen?', options: [{ text: 'Send it again until it arrives', why: 'By then it’s an old position. The next update, 33 ms later, already says something better.' }, { text: 'Forget it, and use the next one', right: true, why: 'Yes. New positions replace old ones, so UDP fits. The final score is different: that must arrive.' }, { text: 'Pause the game until it arrives', why: 'That’s what TCP would do. Players would feel every lost packet as a freeze.' }] },
      { kind: 'number', ask: 'A line takes 80 ms each way. A client opens a TCP connection and sends a request with the last message of the opening. How long until the first byte of the answer, if the server needs no time?', unit: 'ms', answer: 320, within: 5, right: 'Right. One round trip to open and one for the question and answer: 2 × 160.', wrong: 'Count the crossings: hello, hello back, the request, the answer. Each takes 80 ms.' },
      { kind: 'order', ask: 'A TCP packet is lost on the way. Put what follows in order.', items: ['Later packets arrive and are held back', 'The receiver keeps asking for the missing one', 'The sender gives up waiting and sends it again', 'The held packets are handed over, in order'], right: 'Right. Nothing after the gap is delivered until the gap is filled.', wrong: 'The receiver can’t hand over anything past the gap, so delivery comes last.' },
      { kind: 'choice', ask: 'A browser loads 20 small pictures over one TCP connection. One packet of the first picture is lost. What happens to the other nineteen?', options: [{ text: 'They wait too, even if they’ve arrived', right: true, why: 'Yes. To TCP it’s all one line of bytes. HTTP/3 runs over QUIC, where each picture is its own line.' }, { text: 'They carry on, because they’re different files', why: 'TCP doesn’t know about files. It sees one stream and keeps it in order.' }, { text: 'They’re lost as well and must be sent again', why: 'They arrived. They’re held back until the missing packet comes.' }] },
    ],
    model: 'Orders go by TCP. A missing line on an order means a wrong parcel, and nobody minds if it takes half a second longer.\n\nMara’s voice goes by UDP, played 350 ms behind her. Each packet also carries the piece before it, so a gap needs two losses in a row. **Repairs by TCP would take over 400 ms, which is too late for a conversation.**\n\nThey don’t share a connection. An order should never be able to interrupt Mara.\n\n**What it costs:** about 4 KB a second of spare copies, and roughly one tiny gap in every 400 pieces.',
    checklist: ['Says which data may be late and which may be missing', 'Gives a number for the delay readers hear', 'Explains what happens to a lost piece of each kind', 'Names the price of the spare copies'],
    compare: { head: ['', 'TCP', 'UDP'], rows: [['Before the first byte', 'One round trip to say hello', 'Nothing'], ['A lost packet', 'Sent again, and later ones wait', 'Gone, unless you handle it'], ['Order', 'Always kept', 'As it happens to arrive'], ['Sending too fast', 'Slows down when the line is full', 'Your problem, and everyone’s on that line'], ['Good for', 'Pages, files, orders, mail', 'Calls, games, name lookups, QUIC']] },
  },
}
export default lab
