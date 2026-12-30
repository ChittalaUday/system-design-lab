import { num, pct, poisson, run, sum, type Lab, type Rnd } from '../../lab/kit.ts'
import type { SCell, Scene, Tone } from '../../scene/types.ts'

// One chat, followed message by message. Each phone has one connection to a chat server. A one-way trip takes 60 to 220 ms and a
// connection keeps its messages in order, so they only get lost or mixed up when a connection breaks. A break lasts 0.8 s and
// takes everything in flight with it. A crash cuts both phones off for 1.5 s; the server is back after 8 s.
// Saving a message to three disks takes 100 ms. The server sends again after 1.5 s without a receipt from the reader’s phone.
// A phone that waits for a missing message gives up after 5 s with a signal. Not modelled: encryption, groups, several devices.
const DT = 0.2, SAVE = 0.1, AGAIN = 1.5, GAP = 5, CUT = 0.8, MOVE = 1.5, BOOT = 8, LATE = 3
type C = { rate: number; drops: number; save: boolean; wait: number; ids: boolean; order: string; keep: number }
interface M { n: number; at: number; tries: number; tick: number; next: number; seen: boolean; lost: boolean }
interface F { k: 'up' | 'tick' | 'down' | 'got'; n: number; q: number; at: number; t0: number }
interface S {
  t: number; n: number; q: number; msgs: M[]; fly: F[]; box: { n: number; q: number; exp: number; next: number }[]; ids: number[]
  link: [number, number]; last: [number, number]; away: boolean; on: number; down: [number, number]
  hold: { n: number; q: number; at: number }[]; nextN: number; nextQ: number; shown: { n: number; bad: '' | 'twice' | 'late' }[]
  lost: number; lied: number; twice: number; wrong: number; sends: number; seen: number; slow: number; lat: number[]; most: number
}
const side = (k: F['k']) => (k === 'up' || k === 'tick' ? 0 : 1)
const linked = (s: S, i: 0 | 1, t = s.t) => s.link[i] <= t && t >= s.down[s.on] && !(i && s.away)
const waiting = (s: S) => s.box.length
const p95 = (s: S) => pct(s.lat, 0.95)
const extra = (s: S) => { const m = s.msgs.filter(x => s.t - x.at > 1).slice(-90); return m.length ? sum(m.map(x => x.tries)) / m.length : 1 }

function put(s: S, k: F['k'], n: number, q: number, at: number, rnd: Rnd) {
  const i = side(k) as 0 | 1
  if (!linked(s, i)) return
  s.last[i] = Math.max(s.last[i] + 0.002, at + 0.06 + rnd() * 0.16)
  s.fly.push({ k, n, q, at: s.last[i], t0: at })
}
function show(s: S, n: number, q: number, at: number) {
  const m = s.msgs.find(x => x.n === n), twice = !m || m.seen, late = !twice && n < s.nextN
  if (twice) s.twice++; else { m.seen = true; s.seen++; s.lat = [...s.lat.slice(-39), at - m.at]; if (at - m.at > LATE) s.slow++; if (late) s.wrong++ }
  s.shown = [...s.shown.slice(-35), { n, bad: twice ? 'twice' : late ? 'late' : '' }]
  s.nextN = Math.max(s.nextN, n + 1); s.nextQ = Math.max(s.nextQ, q + 1)
}
function flush(s: S, c: C, at: number) {
  const key = (h: { n: number; q: number }) => (c.order === 'server' ? h.q : h.n), next = () => (c.order === 'server' ? s.nextQ : s.nextN)
  s.hold.sort((a, b) => key(a) - key(b))
  while (s.hold.length && (c.order === 'arrival' || key(s.hold[0]) <= next() || s.hold.some(h => at - h.at > GAP))) { const h = s.hold.shift()!; show(s, h.n, h.q, at) }
}
function step(s: S, c: C, rnd: Rnd, t: number) {
  s.t = t
  for (const i of [0, 1] as const) if (linked(s, i) && rnd() < (c.drops / 60) * DT) { s.link[i] = t + CUT; s.fly = s.fly.filter(f => side(f.k) !== i) }
  for (let k = poisson(c.rate * DT, rnd); k > 0; k--) { s.msgs.push({ n: s.n, at: t, tries: 1, tick: 0, next: t + c.wait, seen: false, lost: false }); s.sends++; put(s, 'up', s.n++, 0, t, rnd) }
  if (c.wait) for (const m of s.msgs) if (!m.tick && t >= m.next && linked(s, 0)) { m.next = t + c.wait; m.tries++; s.sends++; put(s, 'up', m.n, 0, t, rnd) }
  s.box = s.box.filter(b => b.exp > t)
  if (linked(s, 1)) for (const b of s.box) if (t >= b.next) { b.next = t + AGAIN; put(s, 'down', b.n, b.q, t, rnd) }
  for (;;) {
    s.fly.sort((a, b) => a.at - b.at)
    if (!s.fly.length || s.fly[0].at > t) break
    const f = s.fly.shift()!, m = s.msgs.find(x => x.n === f.n)
    if (f.k === 'up') {
      const at = f.at + (c.save ? SAVE : 0)
      if (!(c.ids && s.ids.includes(f.n))) {
        const b = { n: f.n, q: s.q++, exp: t + c.keep, next: linked(s, 1) ? t + AGAIN : 0 }
        s.box.push(b); s.ids = [...s.ids.slice(-99), f.n]; put(s, 'down', b.n, b.q, at, rnd)
      }
      put(s, 'tick', f.n, 0, at, rnd)
    } else if (f.k === 'tick') { if (m) m.tick = Math.max(m.tick, 1) }
    else if (f.k === 'down') {
      if (!(c.ids && (!m || m.seen || s.hold.some(h => h.n === f.n)))) s.hold.push({ n: f.n, q: f.q, at: f.at })
      flush(s, c, f.at); put(s, 'got', f.n, f.q, f.at, rnd)
    } else { s.box = s.box.filter(b => b.q !== f.q); if (m) m.tick = 2 }
  }
  if (!linked(s, 1)) for (const h of s.hold) h.at += DT // no signal: the missing one can't come, so don't give up on it
  flush(s, c, t)
  s.most = Math.max(s.most, s.box.length)
  const alive = new Set([...s.fly.filter(f => f.k === 'up' || f.k === 'down').map(f => f.n), ...s.box.map(b => b.n), ...s.hold.map(h => h.n)])
  for (const m of s.msgs) { const lost = !m.seen && !alive.has(m.n) && (m.tick > 0 || !c.wait); if (lost !== m.lost) { m.lost = lost; const d = lost ? 1 : -1; s.lost += d; if (m.tick) s.lied += d } }
  while (s.msgs.length > 90) { const i = s.msgs.findIndex(m => m.lost || (m.seen && m.tick)); if (i < 0 || i > s.msgs.length - 36) break; s.msgs.splice(i, 1) }
  if (s.msgs.length > 260) s.msgs.shift()
}

function view(s: S, c: C): Scene {
  const up = s.down.map(d => s.t >= d), a = linked(s, 0), b = linked(s, 1), srv = 's' + s.on, held = waiting(s)
  const wrote: SCell[] = s.msgs.slice(-36).map(m => ({ t: String(m.n + 1), tone: m.lost ? 'bad' : m.tick === 2 ? 'ok' : m.tick ? 'info' : 'warn', solid: m.lost }))
  const saw: SCell[] = s.shown.map(x => ({ t: String(x.n + 1), tone: x.bad ? 'bad' : 'ok', solid: !!x.bad }))
  const pad = (g: SCell[]) => [...g, ...Array.from({ length: 36 - g.length }, () => ({ tone: 'dim' as Tone }))]
  return {
    nodes: [
      { id: 'a', kind: 'phone', x: 62, y: 130, name: 'Sender', sub: a ? `${num(c.rate)} a second` : 'no signal', tone: a ? 'plain' : 'warn' },
      ...[0, 1].map(i => ({ id: 's' + i, kind: 'server' as const, x: 270, y: 60 + i * 145, name: `Chat server ${i + 1}`, sub: !up[i] ? 'crashed' : i !== s.on ? 'spare' : c.save ? 'connected' : `${held} in memory`, off: !up[i], tone: (i !== s.on ? 'dim' : !c.save && held > 5 ? 'warn' : 'plain') as Tone, fill: i === s.on && !c.save ? held / 60 : undefined })),
      { id: 'd', kind: 'db', x: 455, y: 215, name: 'Message store', sub: c.save ? `${held} waiting` : 'not used', tone: c.save ? (held > 5 ? 'info' : 'ok') : 'dim', fill: c.save ? held / 60 : undefined },
      { id: 'b', kind: 'phone', x: 648, y: 130, name: 'Reader', sub: s.away ? 'in a tunnel' : b ? 'connected' : 'no signal', tone: b ? 'plain' : 'warn', act: s.away ? 'out' : 'tunnel' },
    ],
    links: [{ from: 'a', to: srv, cut: !a, tone: 'plain' }, { from: srv, to: 'b', cut: !b, tone: 'plain' }, ...(c.save && up[s.on] ? [{ from: srv, to: 'd', flow: 1, tone: 'ok' as Tone }] : [])],
    dots: s.fly.slice(0, 24).map((f, i) => ({ id: `${f.k}${f.n}-${f.q}-${i}`, from: f.k === 'up' ? 'a' : f.k === 'got' ? 'b' : srv, to: f.k === 'tick' ? 'a' : f.k === 'down' ? 'b' : srv, p: Math.max(0, Math.min(1, (s.t - f.t0) / Math.max(0.05, f.at - f.t0))), label: f.k === 'up' || f.k === 'down' ? String(f.n + 1) : undefined, tone: (f.k === 'tick' || f.k === 'got' ? 'ok' : 'info') as Tone })),
    grids: [{ id: 'w', x: 14, y: 318, cols: 12, size: 27, title: 'Written by the sender', cells: pad(wrote) }, { id: 'r', x: 382, y: 318, cols: 12, size: 27, title: 'On the reader’s screen, in this order', cells: pad(saw) }],
    texts: [{ id: 'k1', x: 14, y: 420, t: 'Amber: no tick yet. Blue: one tick, the server has it.\nGreen: two ticks, the phone has it. Solid red: lost.' }, { id: 'k2', x: 382, y: 420, t: 'Solid red: shown twice, or after a later message.' + (s.hold.length ? `\n${s.hold.length} on the phone, waiting for a missing one.` : '') }],
  }
}
const cut = (s: S) => { s.fly = []; s.link = [s.t + MOVE, s.t + MOVE] }
const still = { rate: 2, drops: 0, save: false, wait: 0, ids: false, order: 'arrival', keep: 60 }
const lab: Lab<S, C> = {
  dt: DT, ms: 170, cfg: still,
  controls: [
    { id: 'rate', label: 'Messages', kind: 'number', min: 1, max: 6, unit: '/s' },
    { id: 'drops', label: 'Dropped connections', kind: 'number', min: 0, max: 30, unit: '/min', note: 'For each phone' },
    { id: 'save', label: 'Save before giving a tick', kind: 'toggle', note: 'Off: messages wait in the chat server’s memory' },
    { id: 'wait', label: 'Send again if no tick after', kind: 'number', min: 0, max: 6, step: 0.2, unit: 's', note: '0 means never send again' },
    { id: 'ids', label: 'Ignore a message seen before', kind: 'toggle', note: 'Each message carries its own ID' },
    { id: 'order', label: 'Show messages', kind: 'choice', options: [{ value: 'arrival', label: 'As they arrive' }, { value: 'server', label: 'In the order the server numbered them' }, { value: 'sender', label: 'In the order the sender numbered them' }] },
    { id: 'keep', label: 'Keep undelivered messages for', kind: 'number', min: 5, max: 120, step: 5, unit: 's' },
  ],
  init: () => ({ t: 0, n: 0, q: 0, msgs: [], fly: [], box: [], ids: [], link: [0, 0], last: [0, 0], away: false, on: 0, down: [0, 0], hold: [], nextN: 0, nextQ: 0, shown: [], lost: 0, lied: 0, twice: 0, wrong: 0, sends: 0, seen: 0, slow: 0, lat: [], most: 0 }),
  step, view,
  actions: [
    { id: 'tunnel', label: 'Send the reader into a tunnel', tone: 'bad', when: s => !s.away, run: s => { s.away = true; s.fly = s.fly.filter(f => side(f.k) === 0) } },
    { id: 'out', label: 'Bring the reader out', tone: 'ok', when: s => s.away, run: s => { s.away = false; for (const b of s.box) b.next = 0 } },
    { id: 'crash', label: 'Crash the chat server', tone: 'bad', when: s => s.t >= s.down[s.on], run: (s, c) => { s.down[s.on] = s.t + BOOT; if (s.down[1 - s.on] <= s.t) s.on = 1 - s.on; cut(s); if (!c.save) { s.box = []; s.ids = [] } else for (const b of s.box) b.next = 0 } },
  ],
  say: (s, c) => s.t < s.down[s.on] ? 'Both chat servers are down. Nothing moves.' : s.away ? `The reader is in a tunnel. ${waiting(s)} messages wait ${c.save ? 'in the store' : 'in the chat server’s memory'}.` : s.t < s.link[0] && s.t < s.link[1] ? 'Both phones are finding their way to the other chat server.' : s.hold.length ? `The reader’s phone holds ${s.hold.length} back, because an earlier message is missing.` : s.lied ? `${s.lied} messages got a tick and never arrived.` : s.lost ? `${s.lost} messages vanished with a broken connection.` : waiting(s) > 6 ? 'The waiting messages are on their way to the reader.' : 'Messages go through the chat server and come back as ticks.',
  readouts: s => [{ name: 'Lost', value: num(s.lost), tone: s.lost ? 'bad' : 'plain' }, { name: 'Lost after a tick', value: num(s.lied), tone: s.lied ? 'bad' : 'plain' }, { name: 'Shown twice', value: num(s.twice), tone: s.twice ? 'bad' : 'plain' }, { name: 'Shown out of order', value: num(s.wrong), tone: s.wrong ? 'bad' : 'plain' }, { name: 'Sends per message', value: num(extra(s), 2) }],
  charts: [
    { title: 'Waiting for the reader’s phone', floor: 20, series: [{ name: 'Messages', get: waiting }] },
    { title: 'Slowest 1 in 20 to arrive', unit: 's', floor: 3, series: [{ name: 'Time', get: s => +p95(s).toFixed(2) }] },
  ],
  missions: {
    explore: {
      title: 'Follow a message through a tunnel', say: 'Two readers are chatting. Each number is one message. **Send the reader into a tunnel**, let some messages pile up, then bring them out again.',
      setup: { cfg: { ids: true } },
      tasks: [{ text: 'Send the reader into a tunnel', done: h => h.used('tunnel') > 0 }, { text: 'Get 12 messages waiting', done: h => h.ever(s => waiting(s) >= 12) }, { text: 'Bring the reader out and see every message on screen', done: h => h.used('out') > 0 && h.ever(s => waiting(s) >= 12) && !h.s.away && waiting(h.s) <= 3 && !h.s.lost }],
      hints: ['Use the button, or click the reader’s phone.', 'Two messages arrive each second, so 12 take about 6 seconds. Press play and wait.', 'Bring the reader out and let the clock run for two more seconds.'],
      learned: 'The sender and the reader are never required to be online together. The server holds each message until the reader’s phone says it has it. That receipt is the second tick.',
      solve: [['wait', 15], ['do', 'tunnel'], ['wait', 45], ['do', 'out'], ['wait', 20]],
    },
    simulate: {
      title: 'Choose how long to wait for a tick', say: 'Both readers are on trains, and connections drop **15 times a minute**. Whatever was on its way is gone. Set how long the phone waits before it sends again: too long is slow, too short floods the line.',
      setup: { cfg: { rate: 3, drops: 15, save: true, ids: true, order: 'sender', wait: 0 } },
      tasks: [{ text: 'Lose 3 messages with sending again turned off', done: h => h.ever((s, c) => !c.wait && s.lost >= 3) }, { text: 'Show 95 in 100 within 3 seconds, for 10 seconds', done: h => h.held(50, (s, c) => c.wait > 0 && s.lat.length >= 40 && p95(s) <= LATE) }, { text: 'Do that with at most 1.5 sends per message', done: h => h.held(50, (s, c) => c.wait > 0 && s.lat.length >= 40 && p95(s) <= LATE && extra(s) <= 1.5) }],
      hints: ['Leave the setting at 0 first and watch the red numbers.', 'A tick needs a trip there, a save and a trip back: 0.2 to 0.5 seconds. Waiting less than that sends everything twice.', 'Try 0.8 seconds, and give the chart time to forget the old results.'],
      learned: 'The wait should be a little longer than a normal round trip. Any shorter and you resend messages that were fine. Any longer and one lost message holds up all the ones behind it.',
      solve: [['wait', 60], ['set', { wait: 0.8 }], ['wait', 190]],
    },
    break: {
      title: 'Lose messages that had a tick', say: 'This server gives a tick as soon as a message reaches its **memory**. Fill that memory while the reader is in a tunnel, then crash the server. Next, see whether sending again would have saved them.',
      setup: { cfg: { ids: true, order: 'sender' }, script: [['wait', 15]] },
      tasks: [{ text: 'Get 10 messages waiting in memory', done: h => h.ever((s, c) => !c.save && waiting(s) >= 10) }, { text: 'Crash the server and lose 5 messages that had a tick', done: h => h.used('crash') > 0 && h.ever(s => s.lied >= 5) }, { text: 'Turn on sending again, and still lose 5 more', done: h => { const i = h.frames.findIndex(f => f.c.wait > 0); return i >= 0 && h.used('crash') > 0 && h.s.lied - h.frames[i].s.lied >= 5 } }],
      hints: ['Send the reader into the tunnel first, so that nothing can be delivered.', 'Crash the chat server while the reader is still away.', 'Set “Send again if no tick after” to 1, wait for 10 more messages and crash the other server.'],
      learned: 'The tick was a promise the server couldn’t keep. The phone stops sending once it sees a tick, so sending again can’t help. **Only acknowledge what would survive your own crash.**',
      solve: [['do', 'tunnel'], ['wait', 40], ['do', 'crash'], ['wait', 12], ['set', { wait: 1 }], ['wait', 42], ['do', 'crash'], ['wait', 12]],
    },
    fix: {
      title: 'Deliver everything, once, in order', say: 'Now with crashes, a tunnel **and** dropped connections. Lose nothing. Then look closely at the reader’s screen: sending again has side effects.',
      setup: { cfg: { drops: 12 }, script: [['wait', 15]] },
      tasks: [{ text: 'Crash the server with 10 messages waiting, and lose none', done: h => h.frames.some((f, i) => i > 0 && f.t === h.frames[i - 1].t && f.s.on !== h.frames[i - 1].s.on && waiting(h.frames[i - 1].s) >= 10 && h.t + h.frames[0].t - f.t > 3 && h.s.lost <= h.frames[i - 1].s.lost) }, { text: 'Get them all onto the reader’s screen', done: h => h.used('crash') > 0 && h.used('out') > 0 && !h.s.away && !h.s.lied && h.t > 8 && waiting(h.s) <= 3 && !h.s.hold.length }, { text: 'Go 20 seconds with none lost, repeated or out of order', done: h => { const a = h.frames.at(-101)?.s, b = h.s; return !!a && !b.away && h.held(100, (s, c) => c.drops >= 12 && !s.away) && a.lost === b.lost && a.twice === b.twice && a.wrong === b.wrong && b.seen - a.seen > 25 } }],
      hints: ['Two settings stop the losses: one for what the server has, one for what never reached it.', 'A lost tick makes the phone send a message the server already saved. The message’s ID gives it away.', 'The server numbers messages as they arrive, so a resent one gets a later number. Only the sender knows what was written first.'],
      learned: 'Saving first and sending again give you **at least once**. IDs turn that into once on the screen. The sender’s own numbers restore the order, and the reader’s phone waits a moment when one is missing.',
      solve: [['set', { save: true }], ['set', { wait: 0.8 }], ['set', { ids: true }], ['set', { order: 'sender' }], ['do', 'tunnel'], ['wait', 40], ['do', 'crash'], ['wait', 25], ['do', 'out'], ['wait', 130]],
    },
  },
  prove: {
    title: 'Design Inkwell’s chat', say: 'The tests run a minute on patchy trains, a tunnel with a server crash in the middle, and a phone left in a drawer for good. Space for waiting messages is limited: **at most 100 for one reader**.',
    start: { rate: 2, drops: 15, wait: 2.4, keep: 120 },
    hints: ['Start with the losses: what must be true before the server gives a tick?', 'The tunnel lasts 25 seconds. The reader writes two messages a second. How long can you keep them within 100 places?', 'Server numbers record when a message arrived, which isn’t when it was written.'],
    checks: c0 => {
      const c = { ...c0, rate: 2, drops: 15 }, seeds = [1, 2, 3], total = (f: S[], g: (s: S) => number) => sum(f.map(g))
      const train = seeds.map(k => run(lab, c, 300, [], k).at(-1)!.s)
      const crash = seeds.map(k => run(lab, c, 290, [[50, 'tunnel'], [110, 'crash'], [175, 'out']], k).at(-1)!.s)
      const drawer = run(lab, c, 360, [[10, 'tunnel']], 4).at(-1)!.s, all = [...train, ...crash]
      const slow = total(train, s => s.slow) / total(train, s => s.seen), sends = total(train, s => s.sends) / total(train, s => s.n), gone = total(all, s => s.lost), lied = total(all, s => s.lied), twice = total(all, s => s.twice), wrong = total(all, s => s.wrong)
      return [
        { name: 'Every message arrives', pass: !gone, got: gone ? `${gone} messages were lost, ${lied} of them after a tick` : 'Nothing was lost', want: 'none lost' },
        { name: 'Once', pass: !twice, got: twice ? `${twice} messages were shown twice` : 'Nothing was shown twice', want: 'no repeats' },
        { name: 'In order', pass: !wrong, got: wrong ? `${wrong} messages appeared after a later one` : 'Every message was in its place', want: 'the order they were written' },
        { name: 'Speed on a train', pass: slow <= 0.06, got: `${Math.round(slow * 100)} in 100 took over ${LATE} seconds`, want: '6 in 100 at most' },
        { name: 'Traffic', pass: sends <= 1.5, got: `Each message was sent ${num(sends, 2)} times`, want: '1.5 at most' },
        { name: 'A phone in a drawer', pass: drawer.most <= 100, got: `${drawer.most} messages were kept for it`, want: '100 at most' },
      ]
    },
    answer: { save: true, wait: 0.8, ids: true, order: 'sender', keep: 35 },
    wrong: [{ save: true, wait: 0.8, ids: true, order: 'server', keep: 35 }, { save: true, wait: 0.8, ids: false, order: 'sender', keep: 35 }, { save: false, wait: 0.8, ids: true, order: 'sender', keep: 35 }, { save: true, wait: 0.2, ids: true, order: 'sender', keep: 35 }, { save: true, wait: 3, ids: true, order: 'sender', keep: 35 }, { save: true, wait: 0.8, ids: true, order: 'sender', keep: 120 }, { save: true, wait: 0.8, ids: true, order: 'sender', keep: 10 }],
    questions: [
      { kind: 'choice', ask: 'A phone sent a message, got no tick, sent it again and got a tick. The server has two copies. What tells it they’re the same message?', options: [{ text: 'The text is identical', why: 'People do write “yes” twice and mean it.' }, { text: 'They arrived within a second of each other', why: 'A resend can come an hour later, when the phone finds a signal.' }, { text: 'Both carry the ID the phone made when the message was written', right: true, why: 'Yes. The phone makes the ID once and sends the same one every time.' }] },
      { kind: 'number', ask: 'A chat service has 3 million phones connected at the busiest hour. One server holds 60,000 connections. It must still cope with 10 servers down. How many servers?', unit: 'servers', answer: 60, within: 0, right: 'Right. 3,000,000 ÷ 60,000 = 50, and 10 to spare.', wrong: 'Divide the phones by what one server holds, then add the ones that may be down.' },
      { kind: 'choice', ask: 'In a group of 200, two members write at the same moment. One reader sees A then B, another sees B then A. What gives everyone the same order?', options: [{ text: 'One number per group, given by the server that saves its messages', right: true, why: 'Yes. One place decides, and every phone sorts by that number.' }, { text: 'The time on each sender’s phone', why: 'Phone clocks disagree by seconds or minutes, so a reply can sort before its question.' }, { text: 'Each sender’s own count', why: 'That keeps one person’s messages in order. It says nothing about two people.' }] },
      { kind: 'order', ask: 'Put one message’s journey in order.', items: ['The phone gives it an ID and sends it', 'The server saves it', 'The server gives one tick', 'The reader’s phone receives it and says so', 'The server deletes its waiting copy'], right: 'Right. Save before the tick, and delete only after the receipt.', wrong: 'Each promise comes after the thing it promises: saved then tick, received then deleted.' },
    ],
    model: 'The phone gives each message an ID and a number in its chat, and keeps it until it sees a tick. Without a tick after 0.8 seconds it sends the message again.\n\nThe server saves to three disks **before** it gives a tick. It ignores IDs it has already saved. The message waits in the reader’s inbox until their phone confirms it, or until the time limit passes.\n\nThe reader’s phone shows messages by the sender’s number and waits up to 5 seconds for a missing one. **What it costs:** 0.1 seconds on every message, about a third more sends on a bad train, and a phone away for longer than the limit loses messages.',
    checklist: ['Says what a tick promises', 'Says how a repeat is recognised', 'Says who decides the order', 'Says when an undelivered message is deleted'],
    compare: { head: ['Choice', 'Good for', 'Watch out for'], rows: [['Tick from memory', 'Speed; “typing…” signals', 'A crash loses what you promised'], ['Save, then tick', 'Anything a person wrote', 'A little slower; repeats after a lost tick'], ['Server gives the order', 'Groups with many senders', 'A resent message is numbered late'], ['Sender gives the order', 'One person’s messages', 'A gap holds up what comes after it']] },
  },
}
export default lab
