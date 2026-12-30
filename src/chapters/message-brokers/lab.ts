import { num, pct, poisson, run, sum, type Lab } from '../../lab/kit.ts'
import type { SCell, Scene, SGrid, SLink, SNode, Tone } from '../../scene/types.ts'

// A small shop, in minutes. Every order has to reach three teams: warehouse, mailer, accounts. Each team is reached in one of three ways.
//   call:  the shop waits for the team. If the team is down, the order fails. Work it has accepted lives in memory and dies with it.
//   queue: the broker holds each message until a worker says it's done, then deletes it. Any free worker takes the oldest one.
//   log:   the broker keeps every message for a fixed time, read or not. Each team remembers its place. The log is cut into
//          partitions, and only one worker reads each partition, so spare workers have nothing to do.
// Picking takes 45 seconds for 4 parcels in 5, and 5 minutes for the rest. An email or an entry in the accounts takes 6 seconds.
// A team that stops in the middle of a job starts that job again later (queue and log).
type Way = 'call' | 'queue' | 'log'
type C = { w: string; m: string; a: string; pickers: number; parts: number; keep: number; rate: number }
type T = 'w' | 'm' | 'a'
interface Team { on: boolean; todo: number[]; work: { id: number; end: number }[]; missed: number }
interface S { base: number; at: number[]; w: Team; m: Team; a: Team; refused: number; bug: boolean; wrong: number[]; waits: number[] }
const TEAMS = [{ id: 'w', name: 'Warehouse', kind: 'van' }, { id: 'm', name: 'Mailer', kind: 'laptop' }, { id: 'a', name: 'Accounts', kind: 'doc' }] as const
const way = (c: C, id: T) => c[id] as Way
const next = (s: S) => s.base + s.at.length
const long = (id: number) => (Math.imul(id, 2654435761) >>> 0) / 4294967296 < 0.2
const takes = (t: T, id: number) => (t === 'w' ? (long(id) ? 5 : 0.75) : 0.1)
const uses = (c: C, w: Way) => TEAMS.some(t => way(c, t.id) === w)
const kept = (s: S, c: C) => (uses(c, 'log') ? s.at.length : 0) + sum(TEAMS.map(t => (way(c, t.id) === 'queue' ? s[t.id].todo.length : 0)))
const busy = (T: Team) => T.work.filter(w => w.id > 0).length
const slow = (s: S) => pct(s.waits, 0.9)
const DT = 0.25

function step(s: S, c: C, rnd: () => number, t: number) {
  const k = poisson(c.rate * DT, rnd), down = TEAMS.some(x => way(c, x.id) === 'call' && !s[x.id].on)
  if (down) s.refused += k
  else for (let i = 0; i < k; i++) { for (const x of TEAMS) s[x.id].todo.push(next(s)); s.at.push(t - DT) }
  // The log forgets by age. A queue forgets when the work is done, so ids older than the log can still be waiting there.
  let cut = 0; while (cut < s.at.length && t - s.at[cut] > c.keep) cut++
  s.at.splice(0, cut); s.base += cut
  for (const { id } of TEAMS) {
    const T = s[id], log = way(c, id) === 'log', n = id === 'w' ? c.pickers : 1
    if (log) { const l = T.todo.length; T.todo = T.todo.filter(x => x >= s.base); T.missed += l - T.todo.length }
    for (const w of T.work.splice(n)) if (w.id > 0) T.todo.unshift(w.id)
    while (T.work.length < n) T.work.push({ id: 0, end: 0 })
    if (!T.on) continue
    T.work.forEach((w, i) => {
      for (let now = Math.max(w.end, t - DT); w.end <= t; now = w.end) {
        if (w.id && id === 'a') { const j = s.wrong.indexOf(w.id); if (s.bug && j < 0) s.wrong.push(w.id); if (!s.bug && j >= 0) s.wrong.splice(j, 1) }
        w.id = 0
        const j = log ? T.todo.findIndex(x => (x % c.parts) % n === i) : T.todo.length ? 0 : -1
        if (j < 0) break
        w.id = T.todo.splice(j, 1)[0]; w.end = now + takes(id, w.id)
        if (id === 'w') s.waits = [...s.waits.slice(-39), Math.max(0, now - (s.at[w.id - s.base] ?? t - c.keep))]
      }
    })
  }
}
function stop(s: S, c: C, id: T) {
  const T = s[id], held = T.work.filter(w => w.id > 0).map(w => w.id)
  T.on = false; T.work = []
  if (way(c, id) === 'call') { T.missed += held.length + T.todo.length; T.todo = [] } else T.todo = [...held, ...T.todo].sort((a, b) => a - b)
}
const COLS = 13, Y = { w: 100, m: 250, a: 385 }
function row(s: S, c: C, id: T): { grids: SGrid[]; nodes: SNode[]; links: SLink[] } {
  const T = s[id], x = TEAMS.find(t => t.id === id)!, y = Y[id], how = way(c, id), wait = T.todo.length, now = new Set(T.work.map(w => w.id))
  const team: SNode = { id, kind: x.kind, x: 652, y, name: x.name, off: !T.on, act: `${T.on ? 'stop' : 'start'}:${id}`, tone: id === 'a' && s.bug ? 'bad' : wait > 25 ? 'warn' : 'plain', sub: !T.on ? 'stopped' : id === 'a' && s.bug ? 'adding up wrong' : id === 'w' ? `${busy(T)} of ${c.pickers} busy` : 'working' }
  const grids: SGrid[] = id === 'w' ? [{ id: 'pick', x: 230, y: 140, cols: c.pickers, size: 20, title: 'Pickers', cells: Array.from({ length: c.pickers }, (_, i): SCell => ({ tone: T.work[i]?.id ? (long(T.work[i].id) ? 'warn' : 'info') : 'dim', solid: !!T.work[i]?.id })) }] : []
  if (how === 'call') return { grids, nodes: [team, { id: 'b' + id, kind: 'phone', x: 172, y, name: 'Call', tone: T.on ? 'plain' : 'bad' }], links: [{ from: 's', to: 'b' + id, flow: 0.8 }, { from: 'b' + id, to: id, cut: !T.on, flow: 0.8, label: T.on ? 'the shop waits' : 'the order fails' }] }
  const cell = (n: number, tone: Tone, solid = false): SCell => ({ t: String(n % 1000), tone, solid })
  let cells: SCell[], title: string
  if (how === 'queue') {
    cells = [...T.work.filter(w => w.id > 0).map(w => cell(w.id, 'warn')), ...T.todo.map(n => cell(n, 'info', true))].slice(0, COLS)
    title = `${num(wait)} waiting. Deleted once done.`
  } else {
    const todo = new Set(T.todo), from = Math.max(s.base, Math.min((T.todo[0] ?? next(s)) - 4, next(s) - COLS))
    cells = Array.from({ length: Math.min(COLS, next(s) - from) }, (_, i) => { const n = from + i; return now.has(n) ? cell(n, 'warn') : todo.has(n) ? cell(n, 'info', true) : cell(n, id === 'a' && s.wrong.includes(n) ? 'bad' : 'ok') })
    title = `${num(wait)} to read. All ${num(s.at.length)} kept until they are ${c.keep} minutes old.`
  }
  while (cells.length < COLS) cells.push({ tone: 'dim' })
  grids.push({ id: 'g' + id, x: 228, y: y - 56, cols: COLS, size: 23, wide: 27, title, cells })
  return {
    grids, nodes: [team, { id: 'b' + id, kind: how === 'queue' ? 'queue' : 'disk', x: 172, y, name: how === 'queue' ? 'Queue' : 'Log', stack: how === 'queue' ? Math.min(5, Math.ceil(wait / 4)) : 0, sub: how === 'log' ? (id === 'w' ? `${c.parts} partition${c.parts > 1 ? 's' : ''}` : 'its own place') : undefined }],
    links: [{ from: 's', to: 'b' + id, flow: 0.8 }, { from: 'b' + id, to: id, flow: T.on && (wait || busy(T)) ? 1.2 : 0, dash: !T.on }],
  }
}
function view(s: S, c: C): Scene {
  const r = TEAMS.map(t => row(s, c, t.id)), call = TEAMS.some(t => way(c, t.id) === 'call' && !s[t.id].on)
  return { nodes: [{ id: 's', kind: 'shop', x: 54, y: 250, name: 'Shop', sub: `${c.rate} a minute`, tone: call ? 'bad' : 'plain' }, ...r.flatMap(x => x.nodes)], links: r.flatMap(x => x.links), grids: r.flatMap(x => x.grids) }
}
const ways = [{ value: 'call', label: 'Call it' }, { value: 'queue', label: 'Queue' }, { value: 'log', label: 'Log' }]
const missed = (s: S) => s.w.missed + s.m.missed + s.a.missed
const toggle = (id: T, name: string) => [{ id: 'stop' + id, label: `Stop ${name}`, tone: 'bad' as const, when: (s: S) => s[id].on, run: (s: S, c: C) => stop(s, c, id) }, { id: 'start' + id, label: `Start ${name}`, when: (s: S) => !s[id].on, run: (s: S) => { s[id].on = true } }]
const lab: Lab<S, C> = {
  dt: DT, unit: 'min', ms: 110,
  cfg: { w: 'queue', m: 'queue', a: 'queue', pickers: 7, parts: 4, keep: 30, rate: 3 },
  controls: [
    { id: 'w', label: 'Reach the warehouse by', kind: 'choice', options: ways }, { id: 'm', label: 'Reach the mailer by', kind: 'choice', options: ways }, { id: 'a', label: 'Reach accounts by', kind: 'choice', options: ways },
    { id: 'pickers', label: 'Pickers in the warehouse', kind: 'number', min: 1, max: 9 },
    { id: 'parts', label: 'Partitions in the log', kind: 'number', min: 1, max: 9, note: 'One picker reads each', when: c => c.w === 'log' },
    { id: 'keep', label: 'The log keeps messages for', kind: 'number', min: 5, max: 120, step: 5, unit: 'min', when: c => uses(c, 'log') },
    { id: 'rate', label: 'Orders', kind: 'number', min: 1, max: 5, unit: 'a minute' },
  ],
  init: () => { const t = (): Team => ({ on: true, todo: [], work: [], missed: 0 }); return { base: 1, at: [], w: t(), m: t(), a: t(), refused: 0, bug: false, wrong: [], waits: [] } },
  step, view,
  actions: [
    ...toggle('m', 'the mailer'),
    { id: 'bug', label: 'Break the sums in accounts', tone: 'bad', when: s => !s.bug, run: s => { s.bug = true } },
    { id: 'mend', label: 'Mend the sums and replay', tone: 'ok', when: s => s.bug, run: (s, c) => { s.bug = false; const first = s.wrong.find(n => n >= s.base); if (c.a === 'log' && first) { s.a.work = []; s.a.todo = Array.from({ length: next(s) - first }, (_, i) => first + i) } } },
    { id: 'stop', label: 'Stop this team', tone: 'bad', hidden: true, run: (s, c, _r, a) => stop(s, c, a as T) }, { id: 'start', label: 'Start this team', hidden: true, run: (s, _c, _r, a) => { s[a as T].on = true } },
  ],
  say: (s, c) => { const off = TEAMS.find(t => !s[t.id].on), T = off && s[off.id]
    if (off && way(c, off.id) === 'call') return `The shop calls the ${off.name.toLowerCase()} directly, and nobody answers. ${num(s.refused)} orders have failed.`
    if (off) return `${off.name} is down. ${num(T!.todo.length)} messages are waiting for it, and orders still go through.`
    if (!s.bug && s.wrong.length) return s.a.todo.length > 3 && c.a === 'log' ? `Accounts is reading the log again. ${num(s.wrong.length)} wrong sums to go.` : `${num(s.wrong.length)} sums are still wrong, and the broker no longer has those orders.`
    if (s.bug) return 'Accounts is reading every order and adding it up wrongly.'
    if (s.w.todo.length > 5 && busy(s.w) < c.pickers) return 'Parcels are waiting while pickers stand idle. The parcels are behind somebody else’s slow one.'
    if (s.w.todo.length > 12) return 'The warehouse is falling behind. Every picker is busy.'
    return s.m.todo.length > 5 ? 'The mailer is catching up on what it missed.' : 'Every team is keeping up.' },
  readouts: (s, c) => [{ name: 'Orders refused', value: num(s.refused), tone: s.refused ? 'bad' : 'ok' }, { name: 'Never reached a team', value: num(missed(s)), tone: missed(s) ? 'bad' : 'ok' }, { name: '9 in 10 parcels start within', value: `${num(slow(s), 1)} min`, tone: slow(s) > 3 ? 'bad' : 'plain' }, { name: 'Wrong sums', value: num(s.wrong.length), tone: s.wrong.length ? 'bad' : 'plain' }, { name: 'Messages held by the broker', value: num(kept(s, c)) }],
  charts: [
    { title: 'Still to be handled', floor: 20, series: [{ name: 'Warehouse', get: s => s.w.todo.length }, { name: 'Mailer', get: s => s.m.todo.length }] },
    { title: 'Held by the broker', floor: 50, series: [{ name: 'Messages', get: kept }] },
  ],
  missions: {
    explore: {
      title: 'Stop making the reader wait for the mailer', say: 'For each order, the shop calls the warehouse, the mailer and accounts in turn. **If one of them doesn’t answer, the order fails.** Stop the mailer and see. Then put a queue between them.',
      setup: { cfg: { w: 'call', m: 'call', a: 'call' }, script: [['wait', 20]] },
      tasks: [{ text: 'Have an order refused because the mailer is down', done: h => h.ever(s => s.refused > 0) }, { text: 'Take 10 orders while the mailer is down', done: h => !h.s.m.on && h.c.m !== 'call' && h.s.m.todo.length >= 10 }, { text: 'Bring the mailer back and let it catch up', done: h => h.s.m.on && h.s.m.todo.length === 0 && h.c.m !== 'call' && h.frames.some(f => !f.s.m.on && f.s.m.todo.length >= 10) }],
      hints: ['Press Stop the mailer, or click it, then play for a few minutes.', 'Keep it stopped, and change how the shop reaches it.', 'Once ten emails are waiting, start the mailer again and play on.'],
      learned: 'A **broker** holds the message, so the sender and the receiver don’t have to be awake at the same time. The email is late. The order isn’t lost.',
      solve: [['do', 'stopm'], ['wait', 16], ['set', { m: 'queue' }], ['wait', 28], ['do', 'startm'], ['wait', 24]],
    },
    simulate: {
      title: 'Get parcels started with fewer pickers', say: 'The warehouse reads from a log. It has nine pickers, and parcels still wait. Most take 45 seconds, but **one in five takes five minutes**. Start 9 parcels in 10 within 3 minutes, with 7 pickers or fewer.',
      setup: { cfg: { w: 'log', pickers: 9, parts: 3 } },
      tasks: [{ text: 'See 5 parcels wait while 3 pickers stand idle', done: h => h.ever((s, c) => s.w.on && s.w.todo.length >= 5 && s.w.work.length > 0 && c.pickers - busy(s.w) >= 3) }, { text: 'Start 9 in 10 parcels within 3 minutes, for 10 minutes', done: h => h.t > 15 && h.held(40, s => s.waits.length > 30 && slow(s) <= 3) }, { text: 'Do that with 7 pickers or fewer', done: h => h.t > 15 && h.held(40, (s, c) => s.waits.length > 30 && slow(s) <= 3 && c.pickers <= 7) }],
      hints: ['Look at the pickers. Amber means a five-minute parcel, and an empty square means nothing to do.', 'Only one picker reads each partition. More partitions help. Do they help enough?', 'In a queue, any free picker takes the next parcel. Switch the warehouse to a queue, with 7 pickers.'],
      learned: 'Workers who share a queue are **competing consumers**: whoever is free takes the next job. In a log, a slow message holds up everything behind it in the same partition.',
      solve: [['wait', 60], ['set', { parts: 9 }], ['wait', 40], ['set', { w: 'queue' }], ['set', { pickers: 7 }], ['wait', 130]],
    },
    break: {
      title: 'Lose what you can’t get back', say: 'Queues everywhere. A new release of accounts **rounds every sum the wrong way**. Let it run for a while, then mend it. After that, put the mailer on a log that forgets after 10 minutes, and stop it for longer.',
      setup: { cfg: { keep: 10 }, script: [['wait', 12]] },
      tasks: [{ text: 'Mend accounts, with 20 wrong sums that can’t be replayed', done: h => h.used('mend') > 0 && !h.s.bug && h.s.wrong.length >= 20 && !h.s.a.todo.some(n => h.s.wrong.includes(n)) }, { text: 'Lose 10 emails for good', done: h => h.s.m.missed >= 10 }],
      hints: ['Break the sums, play for about 8 minutes, then mend them. The queue has nothing left to replay.', 'For the emails, set the mailer to Log and stop it. Nothing is lost until messages pass 10 minutes.', 'Leave the mailer stopped for 15 minutes or so.'],
      learned: 'A queue forgets a message **once it’s handled**, even if it was handled badly. A log forgets it **once it’s old**, even if nobody read it.',
      solve: [['do', 'bug'], ['wait', 45], ['do', 'mend'], ['wait', 6], ['set', { m: 'log' }], ['do', 'stopm'], ['wait', 70]],
    },
    fix: {
      title: 'Choose for each team', say: 'Now survive both, and keep the parcels moving. One rule from Priya: orders hold names and addresses, so the log may keep them for **60 minutes at most**.',
      setup: { cfg: { w: 'log', parts: 7, pickers: 7, m: 'log', a: 'queue', keep: 10 }, script: [['wait', 20]] },
      tasks: [{ text: 'Mend at least 20 wrong sums, down to none', done: h => h.s.wrong.length === 0 && !h.s.bug && h.c.keep <= 60 && h.ever(s => s.wrong.length >= 20) }, { text: 'Stop the mailer for 15 minutes, then send every email it missed', done: h => h.s.m.on && !h.s.m.todo.length && h.s.m.missed === 0 && h.c.keep <= 60 && h.frames.filter(f => !f.s.m.on).length >= 60 }, { text: 'Start 9 in 10 parcels within 3 minutes, for 10 minutes', done: h => h.t > 15 && h.held(40, s => s.waits.length > 30 && slow(s) <= 3) }],
      hints: ['Who needs to read an old message twice? Who only needs it done once, by whoever is free?', 'Accounts needs the log, kept for longer than it takes to notice a mistake. The warehouse needs a queue.', 'Warehouse and mailer on queues, accounts on a log kept for 45 minutes. Then break the sums, stop the mailer, wait 15 minutes and undo both.'],
      learned: 'Use a queue for **work to be done**, and a log for **facts that may be read again**. One broker can offer both, and each team can choose.',
      solve: [['set', { a: 'log' }], ['set', { keep: 45 }], ['set', { w: 'queue' }], ['set', { m: 'queue' }], ['do', 'bug'], ['do', 'stopm'], ['wait', 64], ['do', 'mend'], ['do', 'startm'], ['wait', 60]],
    },
  },
  prove: {
    title: 'Connect three teams to every order', say: 'Pick a way to reach each team. The tests stop the mailer for 40 minutes, let accounts add up wrongly for 35, and time the parcels. Addresses may stay in the log for **60 minutes at most**, and there are **7 pickers**.',
    start: { w: 'call', m: 'call', a: 'call', pickers: 5, parts: 3, keep: 15 }, hints: ['Start with what each team needs after something goes wrong.', 'If parcels are slow, look at who is allowed to take the next one.', 'The log must remember for longer than 35 minutes, or accounts can’t read back far enough.'],
    checks: c0 => {
      const c = { ...c0, rate: 3 }, seeds = [1, 2, 3], M = 4
      const off = seeds.map(k => run(lab, c, 90 * M, [[10 * M, 'stopm'], [50 * M, 'startm']], k).at(-1)!.s), bad = seeds.map(k => run(lab, c, 90 * M, [[10 * M, 'bug'], [45 * M, 'mend']], k).at(-1)!.s)
      const calm = seeds.map(k => { const f = run(lab, c, 90 * M, [], k); return Math.max(...[50, 60, 70, 80, 90].map(m => slow(f[m * M].s))) }), wait = sum(calm) / 3
      const no = sum(off.map(s => s.refused)), lost = sum(off.map(missed)), wrong = Math.max(...bad.map(s => s.wrong.length))
      return [
        { name: 'The mailer stops: orders', pass: !no, got: no ? `${num(no / 3)} orders refused` : 'Every order was taken', want: 'none refused' },
        { name: 'The mailer stops: emails', pass: !lost && !no, got: lost ? `${num(lost / 3)} emails never sent` : no ? 'The orders behind them failed' : 'Every email was sent in the end', want: 'none missing' },
        { name: 'Accounts gets it wrong', pass: wrong === 0, got: wrong ? `${num(wrong)} sums could not be redone` : 'Every sum was redone', want: 'none left wrong' },
        { name: 'Parcels', pass: wait <= 3, got: `9 in 10 started within ${num(wait, 1)} minutes`, want: '3 minutes or less' },
        { name: 'Addresses', pass: !uses(c, 'log') || c.keep <= 60, got: uses(c, 'log') ? `Kept for ${c.keep} minutes` : 'Deleted when handled', want: '60 minutes at most' },
        { name: 'Wages', pass: c.pickers <= 7, got: `${c.pickers} pickers`, want: '7 at most' },
      ]
    },
    answer: { w: 'queue', m: 'queue', a: 'log', pickers: 7, keep: 50 }, wrong: [{ w: 'queue', m: 'queue', a: 'queue', pickers: 7 }, { w: 'log', m: 'log', a: 'log', pickers: 7, parts: 7, keep: 50 }, { w: 'queue', m: 'log', a: 'log', pickers: 7, keep: 25 }, { w: 'queue', m: 'queue', a: 'log', pickers: 7, keep: 90 }, { w: 'queue', m: 'call', a: 'log', pickers: 7, keep: 50 }],
    questions: [
      { kind: 'choice', ask: 'A team wants to build “readers also bought” from every order of the past year. Where should orders have been going?', options: [{ text: 'To a queue for each team', why: 'Each queue deleted its orders as soon as they were handled. There is nothing to read back.' }, { text: 'To a log that keeps them for a year', right: true, why: 'Yes. A new reader starts at the beginning and catches up, and no other team notices.' }, { text: 'Straight to the team’s service', why: 'It didn’t exist a year ago, so nobody could have called it.' }] },
      { kind: 'choice', ask: 'Forty machines resize pictures. A picture takes between 1 second and 5 minutes, and order doesn’t matter. Queue or log?', options: [{ text: 'A queue, because any free machine can take the next picture', right: true, why: 'Yes. A five-minute picture then holds up one machine and nothing else.' }, { text: 'A log with 40 partitions', why: 'A five-minute picture would hold up everything behind it in its partition, while other machines stood idle.' }, { text: 'A log with one partition', why: 'Only one of the forty machines would have work.' }] },
      { kind: 'number', ask: 'A log keeps 7 days of messages. A consumer stops on Monday at 09:00 and comes back 10 days later. How many days of messages has it lost?', unit: 'days', answer: 3, within: 0, right: 'Right. The log still has the last 7 days. The first 3 were deleted unread.', wrong: 'Take what it missed, 10 days, and subtract what the log still has.' },
      { kind: 'choice', ask: 'You put a broker between checkout and four teams. What is the new danger?', options: [{ text: 'If one team stops, orders fail', why: 'That was the old danger. The broker now holds that team’s messages.' }, { text: 'Readers wait longer at checkout', why: 'Checkout waits for one quick write to the broker, not for four teams.' }, { text: 'If the broker stops, nobody can send anything', right: true, why: 'Yes. That’s why brokers run as a group of machines that copy each other’s messages.' }] },
    ],
    model: 'Checkout writes each order to the broker once and answers the reader. The warehouse and the mailer each have a **queue**, because their messages are jobs: do it once, whoever is free. Accounts reads from a **log**, because it needs to go back after a mistake.\n\nThe log keeps orders for 50 minutes. That covers the time we need to notice a wrong sum, and stays inside the hour we promised for addresses. **If a mistake goes unnoticed for longer, we mend it from the database by hand.**\n\nWe turned down one log for everything. One slow parcel would hold up those behind it. What we pay is a broker to run and watch, and emails that can be late.',
    checklist: ['Gives a reason for each team, not one rule for all', 'Says how long messages are kept, and why that long', 'Says what happens when the broker itself stops', 'Says who notices a growing backlog'],
    compare: { head: ['Way', 'Good for', 'Watch out for'], rows: [['Direct call', 'An answer the reader needs now', 'Both sides must be up at once'], ['Queue', 'Jobs, spread over any number of workers', 'Handled means gone, even if handled badly'], ['Log', 'Facts that several teams read, or read again', 'Forgets by age; one slow message holds up its partition']] },
  },
}
export default lab
