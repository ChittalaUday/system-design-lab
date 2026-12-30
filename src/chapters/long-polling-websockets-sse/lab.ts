import { num, run, sum, type Frame, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene } from '../../scene/types.ts'

// Counts are in thousands. One tick is a second. Assumptions, all round numbers:
// A server has 4 cores and 8 GB, of which 6 GB can hold connections. An open connection takes 20 KB, so 300,000 fit.
// Core time: a plain request 0.2 ms, one message on an open connection 0.05 ms, a heartbeat 0.02 ms, a new connection
// 2 ms (encryption, then sign-in). If the caller has left by then, only the first 1 ms is wasted.
// Each reader gets news about once in 120 s and loses signal about once in 600 s. The server isn't told about a lost signal.
// It finds out when two heartbeats go unanswered. The proxy cuts any connection that is silent for 60 s.
// A held question (long polling) is answered after 30 s even with no news. People's browsers give up connecting after 5 s.
const CORES = 4, FIT = 300, NEWS = 1 / 120, LOSE = 1 / 600, IDLE = 60, HOLD = 30, GIVE = 5, LINE = 40, DOWN = 40, LONGEST = 120, TRIES = 6, ALL = 12
const REQ = 0.2, MSG = 0.05, BEAT = 0.02, OPEN = 2, WASTE = 1 // ms of a core, so 1,000 of them each second take the same number of cores
type C = { readers: number; way: string; every: number; chat: number; beat: number; servers: number; retry: string; spread: number; cap: boolean }
interface Srv { back: number; live: number; dead: number[]; q: [n: number, at: number, left: boolean, tries: number][]; cpu: number }
interface S { t: number; srv: Srv[]; away: number[][]; came: number; share: number; bytes: number; oom: number; oomAt: number; hit: number; blip: number }
const held = (c: C) => c.way !== 'poll'
const up = (s: S, c: C) => s.srv.slice(0, c.servers).filter(x => x.back <= s.t)
const full = (x: Srv) => (x.live + sum(x.dead)) / FIT
const live = (s: S) => sum(s.srv.map(x => x.live)), dead = (s: S) => sum(s.srv.map(x => sum(x.dead)))
const queued = (s: S) => sum(s.srv.map(x => sum(x.q.filter(e => !e[2]).map(e => e[0])))), away = (s: S) => sum(s.away.map(sum))
const listening = (s: S, c: C) => held(c) ? Math.min(1, live(s) / c.readers) : s.share
const busy = (s: S, c: C) => { const u = up(s, c); return u.length ? sum(u.map(x => x.cpu)) / u.length : 0 }
const fullest = (s: S, c: C) => held(c) ? Math.max(0, ...up(s, c).map(full)) : 0
const news = (s: S, c: C) => c.way === 'poll' ? (s.share > 0.01 ? c.every / s.share : 999) : c.way === 'long' ? 0.3 : 0.1
const ghostLife = (c: C) => c.way === 'long' ? HOLD : c.beat > 0 && c.beat < IDLE ? 2 * c.beat : IDLE
/** Readers go off and will try again: at once, after a doubling wait, or after a random part of one. */
function later(s: S, c: C, n: number, k: number) {
  if (n <= 0) return
  const row = s.away[Math.min(k, TRIES - 1)]
  if (c.retry === 'now') row[1] += n
  else if (c.retry === 'back') row[2 ** Math.min(k, TRIES - 1)] += n
  else { const w = Math.min(LONGEST, c.spread * 2 ** k); for (let i = 1; i <= w; i++) row[i] += n / w }
}
const drop = (s: S, c: C, x: Srv) => { later(s, c, x.live + sum(x.q.filter(e => !e[2]).map(e => e[0])), 0); x.live = 0; x.dead = []; x.q = [] }

function step(s: S, c: C, _r: () => number, t: number) {
  s.t = t; s.came = 0; s.bytes = 0
  for (const x of s.srv.slice(c.servers)) drop(s, c, x)
  const on = up(s, c), n = Math.max(1, on.length)
  if (!held(c)) {
    // Each reader asks every few seconds. If the cores can't answer them all, the rest must wait for a later turn.
    for (const x of s.srv) { x.live = 0; x.dead = []; x.q = [] } for (const r of s.away) r.fill(0)
    const need = (c.readers / c.every + (c.readers * c.chat) / 60) * REQ, have = on.length * CORES
    s.share = Math.min(1, have / need); for (const x of s.srv) x.cpu = Math.min(1, need / Math.max(1, have)); s.bytes = (need / REQ) * 800 * s.share; return
  }
  // People arrive or leave until the number with the page open matches the setting. They come over about 20 seconds.
  const gap = c.readers - live(s) - queued(s) - away(s)
  if (gap > 0.001) for (let i = 1; i <= 20; i++) s.away[0][i] += gap / 20
  else if (gap < -0.001) { const f = c.readers / (c.readers - gap); for (const x of s.srv) { x.live *= f; for (const e of x.q) e[0] *= f } s.away = s.away.map(r => r.map(v => v * f)) }
  // Silence of 60 s ends a connection. With news and messages at random, this is how often such a gap turns up.
  const talk = NEWS + c.chat / 60 * (c.way === 'ws' ? 1 : 0), cut = c.way === 'long' || (c.beat > 0 && c.beat < IDLE) ? 0 : talk / (Math.exp(talk * IDLE) - 1), life = ghostLife(c)
  for (const x of on) {
    const lost = x.live * LOSE, idle = x.live * cut
    x.live -= lost + idle; x.dead = [...x.dead, lost].slice(-life); later(s, c, lost + idle, 0)
  }
  // Whoever is due now knocks at a server that is up.
  s.away.forEach((r, k) => {
    r.shift(); r.push(0); const now = r[0]; r[0] = 0; if (now <= 0) return
    if (!on.length) return later(s, c, now, k + 1)
    for (const x of on) { const room = Math.max(0, LINE - sum(x.q.map(e => e[0]))), take = Math.min(room, now / n); if (take > 0) x.q.push([take, t, false, k]); later(s, c, now / n - take, k + 1) }
  })
  for (const x of on) {
    const perS = c.way === 'long' ? x.live / HOLD + x.live * NEWS : 0, up1 = (x.live * c.chat) / 60, beats = c.way !== 'long' && c.beat ? x.live / c.beat : 0
    const base = perS * REQ + (c.way === 'long' ? 0 : x.live * NEWS * MSG) + up1 * (c.way === 'ws' ? MSG : REQ) + beats * BEAT * (c.way === 'ws' ? 2 : 1)
    let left = Math.max(0, CORES - base)
    s.bytes += perS * 800 + (c.way === 'long' ? 0 : x.live * NEWS * 100) + up1 * (c.way === 'ws' ? 100 : 800) + beats * (c.way === 'ws' ? 120 : 60)
    while (x.q.length && left > 1e-9) {
      const e = x.q[0], cost = e[2] ? WASTE : c.cap && full(x) >= 0.95 ? 0.1 : OPEN, m = Math.min(e[0], left / cost)
      left -= m * cost; e[0] -= m
      if (!e[2]) { if (cost === OPEN) { x.live += m; s.came += m } else later(s, c, m, e[3] + 1) }
      if (e[0] < 1e-6) x.q.shift(); s.bytes += m * 4000
    }
    for (const e of x.q) if (!e[2] && t - e[1] >= GIVE) { e[2] = true; later(s, c, e[0], e[3] + 1) }
    x.cpu = 1 - left / CORES
    if (full(x) > 1) { drop(s, c, x); x.back = t + DOWN; x.cpu = 0; s.oom++; s.oomAt = t }
  }
  s.share = listening(s, c)
}
const people = (k: number) => k >= 999.5 ? `${num(k / 1000, k >= 9995 ? 0 : 2)}M` : k >= 1 ? `${num(k)}K` : num(k * 1000), pc = (v: number, d = 0) => `${num(v * 100, d)}%`
const secs = (v: number) => v >= 900 ? 'never' : v < 1 ? `${num(v * 1000)} ms` : `${num(v, v < 10 && v % 1 ? 1 : 0)} s`
const mbit = (s: S) => (s.bytes * 1000 * 8) / 1e6 // bytes are per thousand readers

function view(s: S, c: C): Scene {
  const rows = s.srv.slice(0, c.servers), h = 252 / Math.max(8, c.servers), size = Math.floor(h), cells: SCell[] = rows.flatMap((x, i) => { const off = x.back > s.t, a = x.live / FIT * 20, b = a + sum(x.dead) / FIT * 20; return Array.from({ length: 20 }, (_, k): SCell => off ? { tone: 'bad', act: `crash:${i}` } : !held(c) ? { tone: k < x.cpu * 20 ? 'info' : 'dim', solid: k < x.cpu * 20, act: `crash:${i}` } : k < Math.round(a) ? { tone: 'info', solid: true, act: `crash:${i}` } : k < Math.round(b) ? { tone: 'warn', solid: true, act: `crash:${i}` } : { tone: 'dim', act: `crash:${i}` }) })
  const q = queued(s), w = away(s), l = held(c) ? live(s) : c.readers * s.share, blip = s.blip > s.t - 3, soon = Array.from({ length: 60 }, (_, i) => sum(s.away.map(r => r[i + 1]))), most = Math.max(1, ...soon)
  return {
    nodes: [{ id: 'r', kind: 'users', x: 70, y: 90, name: 'Readers', sub: `${people(c.readers)} pages open`, tone: listening(s, c) < 0.9 ? 'bad' : 'plain' }, { id: 'p', kind: 'lb', x: 285, y: 90, name: 'Proxy', sub: blip ? 'restarting' : held(c) ? 'cuts after 60 s silent' : 'passes requests on', tone: blip ? 'bad' : 'plain' }],
    links: [{ from: 'r', to: 'p', flow: c.way === 'poll' ? 3 : c.way === 'long' ? 1.4 : 0.6, label: { poll: `ask every ${c.every} s`, long: 'ask, then wait', sse: 'open answer', ws: 'open both ways' }[c.way], cut: blip }],
    grids: [{ id: 'g', x: 440, y: 44, cols: 20, wide: 13, size, title: held(c) ? 'Memory of each server. Click to crash.' : 'Cores of each server. Click to crash.', cells }],
    texts: [
      ...rows.map((x, i) => ({ id: 'n' + i, x: 432, y: 44 + size * i + size / 2 + 4, align: 'end' as const, mono: true, t: x.back > s.t ? 'down' : `${pc(x.cpu)}`, tone: x.back > s.t || x.cpu > 0.95 ? 'bad' as const : 'plain' as const })),
      { id: 'cores', x: 432, y: 34, t: 'Cores', align: 'end' }, { id: 'key', x: 432, y: 44 + size * rows.length + 18, t: held(c) ? 'Blue: open. Orange: phone gone, unnoticed.' : 'Blue: busy. No connection stays open.' },
    ],
    bars: [{ id: 'b', x: 30, y: 200, w: 330, title: 'Where the readers are', max: c.readers, items: [{ name: held(c) ? 'Listening' : 'Answered', v: Math.min(c.readers, l), text: people(l), tone: 'ok' }, { name: 'Queue at the door', v: q, text: people(q), tone: 'warn' }, { name: 'Will try again', v: w, text: people(w), tone: w > c.readers * 0.1 ? 'bad' : 'plain' }] }],
    plots: held(c) ? [{ id: 'w', x: 76, y: 352, w: 610, h: 66, title: `When they’ll try again, in the next 60 s (thousands each second)`, xlabel: 'seconds from now', xmax: 60, ymax: Math.max(10, most), series: [{ name: '', tone: most > 50 ? 'bad' : 'info', pts: soon.map((v, i): [number, number] => [i + 1, v]) }] }] : undefined,
  }
}
type HH = { frames: Frame<S, C>[]; s: S; c: C }
/** The latest fault of this kind struck at least n seconds ago, and the test holds now. */
const since = (h: HH, k: 'hit' | 'blip', n: number) => { const at = h.s[k]; return at > h.frames[0].t - 0.5 && at > 0 && h.s.t - at <= n }
const lab: Lab<S, C> = {
  dt: 1, ms: 100,
  cfg: { readers: 500, way: 'sse', every: 1, chat: 0, beat: 0, servers: 4, retry: 'now', spread: 20, cap: false },
  controls: [
    { id: 'readers', label: 'Readers with the page open', kind: 'number', min: 50, max: 1500, step: 50, unit: 'thousand' },
    { id: 'way', label: 'How news reaches the page', kind: 'choice', options: [{ value: 'poll', label: 'Polling: ask again and again' }, { value: 'long', label: 'Long polling: ask, and wait' }, { value: 'sse', label: 'Server-Sent Events: an open answer' }, { value: 'ws', label: 'WebSocket: open both ways' }] },
    { id: 'every', label: 'Ask every', kind: 'number', min: 1, max: 60, unit: 's', when: c => c.way === 'poll' },
    { id: 'beat', label: 'Send a heartbeat every', kind: 'number', min: 0, max: 90, step: 5, unit: 's', note: '0 means never', when: c => c.way === 'sse' || c.way === 'ws' },
    { id: 'chat', label: 'Each reader writes', kind: 'number', min: 0, max: 12, unit: 'a minute', note: 'Messages to the courier' },
    { id: 'servers', label: 'Servers, 8 GB each', kind: 'number', min: 1, max: ALL },
    { id: 'retry', label: 'After a lost connection, try again', kind: 'choice', options: [{ value: 'now', label: 'Every second' }, { value: 'back', label: 'After 1, 2, 4, 8 … seconds' }, { value: 'rand', label: 'After a random wait that grows' }], when: held },
    { id: 'spread', label: 'First random wait, up to', kind: 'number', min: 5, max: 120, step: 5, unit: 's', when: c => held(c) && c.retry === 'rand' },
    { id: 'cap', label: 'Turn people away when full', kind: 'toggle', note: 'Refuse new connections at 95% of memory', when: held },
  ],
  init: c => {
    const beat = ghostLife(c), n = held(c) ? c.readers / c.servers : 0
    return { t: 0, srv: Array.from({ length: ALL }, (_, i) => ({ back: 0, live: i < c.servers ? n : 0, dead: i < c.servers ? Array(beat).fill(n * LOSE) : [], q: [], cpu: 0 })), away: Array.from({ length: TRIES }, () => Array(LONGEST + 1).fill(0)), came: 0, share: 1, bytes: 0, oom: 0, oomAt: -99, hit: -99, blip: -99 }
  },
  step, view,
  actions: [
    { id: 'crash', label: 'Crash a server', tone: 'bad', when: (s, c) => up(s, c).length > 0, run: (s, c, _r, a) => { const x = a ? s.srv[+a] : up(s, c)[0]; if (x.back > s.t) return; drop(s, c, x); x.back = s.t + DOWN; s.hit = s.t } },
    { id: 'blip', label: 'Restart the proxy', tone: 'bad', when: (_s, c) => held(c), run: (s, c) => { for (const x of s.srv) drop(s, c, x); s.blip = s.t } },
  ],
  say: (s, c) => {
    const w = away(s) + queued(s), waste = sum(s.srv.map(x => sum(x.q.filter(e => e[2]).map(e => e[0]))))
    return s.oomAt > s.t - 5 ? 'A server ran out of memory and stopped. Its readers are heading for the others.'
      : !up(s, c).length ? 'No server is up. Everyone keeps trying.'
      : waste > 20 && listening(s, c) < 0.95 ? 'The servers are busy greeting people who have already given up. Those people are knocking again.'
      : w > c.readers * 0.1 ? `${people(w)} readers have lost their connection and are trying to come back.`
      : c.way === 'poll' ? (s.share < 1 ? 'The servers can’t answer everyone who asks.' : `${people(c.readers / c.every)} questions a second, and nearly every answer is “nothing new”.`)
      : c.way === 'long' ? 'Each question waits at the server for up to 30 s. Then the page asks again.'
      : !c.beat || c.beat >= IDLE ? 'The proxy cuts quiet connections, so pages keep coming back to open new ones.'
      : 'Connections stay open. News goes out as it happens.'
  },
  readouts: (s, c) => { const l = listening(s, c), b = busy(s, c), f = fullest(s, c); return [
    { name: c.way === 'poll' ? 'Questions answered' : 'Readers listening', value: pc(l, l < 0.995 ? 1 : 0), tone: l < 0.9 ? 'bad' : l < 0.97 ? 'warn' : 'ok' }, { name: 'News arrives within', value: secs(news(s, c)), tone: news(s, c) > 10 ? 'warn' : 'ok' },
    { name: 'New connections', value: held(c) ? `${num(s.came * 1000)}/s` : 'none kept' }, { name: 'Fullest server', value: held(c) ? pc(f) : pc(b), tone: Math.max(f, held(c) ? 0 : b) > 0.95 ? 'bad' : 'plain' }, { name: 'Traffic', value: `${num(mbit(s), mbit(s) < 10 ? 1 : 0)} Mbit/s` } ] },
  charts: [
    { title: 'Readers up to date', unit: '%', floor: 100, series: [{ name: 'Readers', get: (s, c) => Math.round(listening(s, c) * 1000) / 10 }] },
    { title: 'Servers', unit: '%', floor: 100, series: [{ name: 'Cores', get: (s, c) => Math.round(busy(s, c) * 100) }, { name: 'Memory', get: (s, c) => Math.round(fullest(s, c) * 100) }] },
  ],
  missions: {
    explore: {
      title: 'Stop asking for nothing', say: 'A hundred thousand readers have the parcel page open. **Each page asks every second**, and a parcel has news about once in two minutes. Six servers do little else.',
      setup: { cfg: { readers: 100, way: 'poll', every: 1, servers: 6, beat: 20 }, script: [['wait', 5]] },
      tasks: [{ text: 'By asking less often, get the servers under 30% busy', done: h => h.ever((s, c) => c.way === 'poll' && busy(s, c) < 0.3 && s.share === 1) }, { text: 'Hold each question until there’s news, and get news within a second', done: h => h.held(10, (s, c) => held(c) && listening(s, c) > 0.9) }, { text: 'Keep connections open, with the servers under 5% busy for 10 seconds', done: h => h.held(10, (s, c) => (c.way === 'sse' || c.way === 'ws') && listening(s, c) > 0.95 && busy(s, c) < 0.05) }],
      hints: ['Asking every 5 seconds costs a fifth. What happens to the news?', 'Long polling asks once and waits for the answer.', 'With Server-Sent Events or a WebSocket, one connection carries many messages. Give it half a minute to settle.'],
      learned: 'Polling makes you choose between late news and wasted work. An open connection gives quick news for little work. What it takes instead is **memory**, for as long as the page is open.',
      solve: [['set', { every: 4 }], ['wait', 5], ['set', { way: 'long' }], ['wait', 45], ['set', { way: 'sse' }], ['wait', 30]],
    },
    simulate: {
      title: 'Keep a quiet line open', say: 'Half a million readers use Server-Sent Events. The proxy **cuts any connection that is silent for 60 seconds**, and parcels are often quiet for longer. Watch the new connections.',
      setup: { cfg: { readers: 500, way: 'sse', beat: 0, servers: 3 }, script: [['wait', 10]] },
      tasks: [{ text: 'Bring new connections under 1,500 a second for 20 seconds', done: h => h.held(20, (s, c) => held(c) && c.readers >= 500 && s.came < 1.5 && listening(s, c) > 0.95) }, { text: 'Leave under 40,000 dead connections in memory', done: h => h.t > 0 && h.c.readers >= 500 && h.frames.length > 20 && listening(h.s, h.c) > 0.95 && dead(h.s) < 40 && h.held(20, s => s.came < 1.5) }, { text: 'Let each reader write 6 messages a minute, with 3 servers under 50% busy', done: h => h.held(10, (s, c) => c.readers >= 500 && c.chat >= 6 && c.servers <= 3 && held(c) && listening(s, c) > 0.95 && busy(s, c) < 0.5) }],
      hints: ['A heartbeat is a tiny message that says “still here”. It has to come more often than every 60 seconds.', 'The server notices a lost phone when two heartbeats go unanswered. Try 15 to 20 seconds.', 'With Server-Sent Events, everything a reader writes is a separate request. A WebSocket carries both directions.'],
      learned: 'A heartbeat keeps the line open and finds the dead ones. Send it too rarely and both go wrong. For news that only flows outward, Server-Sent Events are enough. A WebSocket pays off when **readers talk back a lot**.',
      solve: [['set', { beat: 45 }], ['wait', 45], ['set', { beat: 15 }], ['wait', 45], ['set', { chat: 6 }], ['wait', 5], ['set', { way: 'ws' }], ['wait', 20]],
    },
    break: {
      title: 'Lose one server and never recover', say: 'A million readers on four servers. Pages that lose their connection **try again every second**. Crash one server. It’s back in 40 seconds, but are the readers?',
      setup: { cfg: { readers: 1000, way: 'sse', beat: 15, servers: 4, retry: 'now' }, script: [['wait', 10]] },
      tasks: [{ text: 'Crash a server, and find under 90% listening a minute after it’s back', done: h => since(h, 'hit', 999) && h.s.t - h.s.hit >= DOWN + 60 && h.s.oom === 0 && listening(h.s, h.c) < 0.9 && h.c.readers <= 1000 }, { text: 'Make a server run out of memory by itself', done: h => h.s.oom > h.frames[0].s.oom && h.c.readers <= 1000 }, { text: 'Lose two servers in that way', done: h => h.s.oom - h.frames[0].s.oom >= 2 && h.c.readers <= 1000 }],
      hints: ['Click any row of squares, press play and wait. Read the line under the picture.', 'The storm has a strange mercy: hardly anyone gets in, so memory never fills. Let pages wait a random time instead.', 'Four servers hold 1.2 million connections. Three hold 900,000. Once the readers are calm, crash one more.'],
      learned: 'The load was normal again and the shop still didn’t recover, because servers spent their time greeting people who had left. That’s a **reconnect storm**. Calm the storm and the other fault shows: three servers can’t hold what four did.',
      solve: [['do', 'crash'], ['wait', 105], ['set', { retry: 'rand' }], ['wait', 90], ['do', 'crash'], ['wait', 40]],
    },
    fix: {
      title: 'Let them come back slowly', say: 'Same million readers. Make a crash harmless, then survive the worst case: **the proxy restarts and everyone is cut off at once**. Use 6 servers at most.',
      setup: { cfg: { readers: 1000, way: 'sse', beat: 15, servers: 4, retry: 'now' }, script: [['wait', 5]] },
      tasks: [{ text: 'Crash a server. Within 60 seconds have 95% listening, with no other server lost', done: h => since(h, 'hit', 60) && h.s.t - h.s.hit >= 10 && h.s.oomAt < h.s.hit && listening(h.s, h.c) >= 0.95 && h.c.readers >= 1000 && h.c.servers <= 6 }, { text: 'Restart the proxy. Within 5 minutes have 95% listening again', done: h => since(h, 'blip', 300) && h.s.t - h.s.blip >= 10 && h.s.oomAt < h.s.blip && listening(h.s, h.c) >= 0.95 && h.c.readers >= 1000 && h.c.servers <= 6 }],
      hints: ['First make room. With one server gone, the others must hold everyone.', 'Look at the bottom plot after a crash. One tall spike is the trouble. You want a low, wide hill.', 'Doubling the wait isn’t enough if everyone doubles together. Add a random wait.'],
      learned: 'Spare memory stops the falling. A **random** wait stops the storm. Waiting longer without chance only moves the crowd to a later second.',
      solve: [['set', { servers: 6 }], ['set', { retry: 'rand' }], ['set', { spread: 30 }], ['wait', 60], ['do', 'crash'], ['wait', 60], ['do', 'blip'], ['wait', 290]],
    },
  },
  prove: {
    title: 'Hold a million listeners in 40 GB', say: 'It’s the week before Christmas: a million parcel pages open. **Five servers of 8 GB at most.** The tests run a quiet spell, crash a server, and restart the proxy.',
    start: { readers: 1000, way: 'poll', every: 1, chat: 0, beat: 0, servers: 5, retry: 'now', spread: 20, cap: false }, hints: ['Work out the memory first: a million connections at 20 KB each, plus the dead ones.', 'A crash leaves four servers for 40 seconds. And don’t let the proxy cut quiet connections.', 'A longer random wait helps in a storm, but on a quiet day it leaves more people unconnected. Try 20 to 35 seconds.'],
    checks: c0 => {
      const c = { ...c0, readers: 1000, chat: 0 }, calm = run(lab, c, 150).slice(100), day = Math.min(...calm.map(f => listening(f.s, c))), late = Math.max(...calm.map(f => news(f.s, c))), churn = held(c) ? Math.max(...calm.map(f => f.s.came)) : 0
      const back = (act: string, n: number) => { const f = run(lab, c, 60 + n, [[60, act]]), s = f.at(-1)!.s, i = f.findIndex((x, j) => x.t >= 62 && f.slice(j).every(y => listening(y.s, c) >= 0.95)); return { oom: s.oom, took: i < 0 ? Infinity : f[i].t - 60, share: listening(s, c) } }
      const crash = back('crash', 90), blip = held(c) ? back('blip', 330) : { oom: 0, took: 0, share: day }, tell = (r: typeof crash) => !r.took ? 'No connections to lose' : r.oom ? `${r.oom} server failure${r.oom > 1 ? 's' : ''} from full memory, ${pc(r.share)} listening` : r.took === Infinity ? `Only ${pc(r.share)} listening at the end` : `95% were back after ${num(r.took)} s`
      return [
        { name: 'A quiet spell', pass: day >= 0.97, got: `${pc(day, 1)} up to date`, want: 'at least 97%' },
        { name: 'Fresh news', pass: late <= 2, got: `News took up to ${secs(late)}`, want: '2 s at most' },
        { name: 'Connections last', pass: churn < 3, got: `${num(churn * 1000)} new ones a second`, want: 'under 3,000 a second' },
        { name: 'A server crashes', pass: crash.took <= 60 && !crash.oom, got: tell(crash), want: '95% back in 60 s, no other server lost' },
        { name: 'The proxy restarts', pass: blip.took <= 300 && !blip.oom, got: tell(blip), want: '95% back in 300 s, no server lost' },
        { name: 'Memory', pass: c.servers <= 5, got: `${c.servers * 8} GB`, want: '40 GB at most' },
      ]
    },
    answer: { way: 'sse', beat: 15, servers: 5, retry: 'rand', spread: 30 },
    wrong: [{ way: 'poll', every: 30, servers: 5 }, { way: 'sse', beat: 0, servers: 5, retry: 'rand', spread: 30 }, { way: 'sse', beat: 15, servers: 4, retry: 'rand', spread: 30 }, { way: 'sse', beat: 15, servers: 5, retry: 'back' }, { way: 'sse', beat: 15, servers: 5, retry: 'now' }, { way: 'ws', beat: 15, servers: 5, retry: 'rand', spread: 120 }, { way: 'sse', beat: 15, servers: 7, retry: 'rand', spread: 30 }],
    questions: [
      { kind: 'number', ask: 'Each open connection takes 20 KB. A server has 12 GB free for them, and you want it no more than half full. How many connections do you give it? (1 GB is a million KB.)', unit: 'connections', answer: 300000, within: 0, right: 'Right. Half of 12 GB is 6 million KB, and 6,000,000 ÷ 20 is 300,000. The empty half is for the day another server falls.', wrong: 'Halve the memory first, turn it into KB, then divide by 20.' },
      { kind: 'choice', ask: 'A page shows the bestseller chart, which changes once an hour. Nobody minds if it’s five minutes old. What do you use?', options: [{ text: 'Ask every five minutes', right: true, why: 'Yes. It’s an ordinary request that any cache can answer, and nothing has to stay open.' }, { text: 'Server-Sent Events', why: 'It would work, at the price of an open connection for each reader and almost nothing to send.' }, { text: 'A WebSocket', why: 'Readers have nothing to say here, and the news is rare. That’s a lot to run for one message an hour.' }] },
      { kind: 'choice', ask: 'A reader’s train leaves a tunnel. The page reconnects, and she never sees the message “out for delivery” sent while she was gone. What’s missing?', options: [{ text: 'A faster heartbeat', why: 'It finds the lost connection sooner. The message was still sent to nobody.' }, { text: 'The page says which message it saw last, and the server sends the rest', right: true, why: 'Yes. Server-Sent Events do this with Last-Event-ID. With a WebSocket you write it yourself. Either way the server must keep recent messages.' }, { text: 'A shorter wait before reconnecting', why: 'It makes the gap smaller, and she can still miss a message in it.' }] },
      { kind: 'choice', ask: 'You add two servers to five full ones. An hour later the new ones are nearly empty. Why?', options: [{ text: 'Open connections stay where they are, and only new ones can go to the new servers', right: true, why: 'Yes. With requests, new servers share the work at once. Long connections move only when they’re reopened, so close a few at a time on the full servers.' }, { text: 'The heartbeat is too long', why: 'Heartbeats keep connections open. They don’t choose where one goes.' }, { text: 'The new servers have too little memory', why: 'Then they’d be full, not empty.' }] },
    ],
    model: 'The parcel page keeps one Server-Sent Events connection open. News only goes one way, it’s ordinary HTTP, and the browser reconnects and says what it saw last.\n\nA million connections at 20 KB take 20 GB. Phones that vanished add about 1 GB, because we send a heartbeat every 15 seconds and drop a line after two go unanswered. Five servers hold 1.5 million, so four can hold everyone.\n\nAfter a cut, each page waits a **random time up to 30 seconds**, and longer if it fails again.\n\nWe turned down polling: asking every 2 seconds would take 25 servers. The price of our choice is memory for every open page, and servers we can’t restart without moving their readers first.',
    checklist: ['Says why an open connection is worth its memory here', 'Works out the memory, with a server missing and dead connections counted', 'Says how silence and lost phones are noticed', 'Says how a crowd comes back without arriving together'],
    compare: { head: ['Way', 'Good for', 'Watch out for'], rows: [['Polling', 'News that may be late; cacheable answers', 'Most answers say nothing'], ['Long polling', 'Quick news where nothing else gets through', 'A new request for every message'], ['Server-Sent Events', 'News from the server to the page', 'Text only, one way; few per site on HTTP/1.1'], ['WebSocket', 'Chat, games, editing together', 'Your own reconnecting, resuming and limits']] },
  },
}
export default lab
