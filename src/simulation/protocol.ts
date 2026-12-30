import { rng } from './core.ts'

/*
 * Protocol engine: actors, messages and timers on one clock. `next` takes a world and returns the
 * following one, so a run is a list of worlds and time travel is an index into it.
 * One order must be applied by three services: all of them, or none.
 */
export type Protocol = '2pc' | '3pc' | 'saga'
export type Service = 'stock' | 'pay' | 'ship'
export type ActorId = 'coord' | Service
export type MsgType = 'PREPARE' | 'YES' | 'NO' | 'PRE-COMMIT' | 'READY' | 'COMMIT' | 'ABORT' | 'ACK' | 'ASK' | 'DO' | 'DONE' | 'FAILED' | 'UNDO' | 'UNDONE'
export interface Msg { id: number; type: MsgType; from: ActorId; to: ActorId; sent: number; at: number; state: 'flying' | 'delivered' | 'dropped' | 'lost'; copy?: boolean }
export interface Actor {
  id: ActorId; name: string; up: boolean; state: string
  log: string[] // durable: survives a crash
  lockedAt: number | null; held: number // resource locks
  effect: number // how many times the local change is applied
  seen: string[]; recovered?: boolean
}
interface Timer { id: number; actor: ActorId; kind: 'vote' | 'uncertain' | 'resend'; at: number; tries: number }
export interface Note { t: number; actor: ActorId; text: string; tone: 'info' | 'ok' | 'warn' | 'bad' }
export interface SagaStep { actor: Service; undo: boolean }
export interface ProtocolCfg { protocol: Protocol; refuse: Service | null; steps: SagaStep[]; idempotent: boolean }
export interface World {
  t: number; n: number; cfg: ProtocolCfg; actors: Record<ActorId, Actor>; msgs: Msg[]; timers: Timer[]; notes: Note[]
  cuts: Service[]; votes: Service[]; acks: Service[]; saga: { i: number; undoing: boolean }
}
export const NAMES: Record<ActorId, string> = { coord: 'Coordinator', stock: 'Stock', pay: 'Payments', ship: 'Courier' }
export const SERVICES: Service[] = ['stock', 'pay', 'ship']
const HOP = 2, VOTE_WAIT = 8, UNCERTAIN = 14, RESEND = 6

export const DEFAULT_CFG: ProtocolCfg = { protocol: '2pc', refuse: null, idempotent: false, steps: [{ actor: 'ship', undo: false }, { actor: 'pay', undo: false }, { actor: 'stock', undo: false }] }

export function start(cfg: ProtocolCfg): World {
  const actor = (id: ActorId): Actor => ({ id, name: NAMES[id], up: true, state: 'idle', log: [], lockedAt: null, held: 0, effect: 0, seen: [] })
  const w: World = { t: 0, n: 0, cfg, actors: { coord: actor('coord'), stock: actor('stock'), pay: actor('pay'), ship: actor('ship') }, msgs: [], timers: [], notes: [], cuts: [], votes: [], acks: [], saga: { i: 0, undoing: false } }
  const c = w.actors.coord
  c.log.push('begin')
  if (cfg.protocol === 'saga') { c.state = 'running'; note(w, 'coord', 'Starts the saga', 'info'); sagaSend(w) }
  else { c.state = 'collecting votes'; note(w, 'coord', 'Asks everyone to prepare', 'info'); all(w, 'PREPARE'); timer(w, 'coord', 'vote', VOTE_WAIT) }
  return w
}

const note = (w: World, actor: ActorId, text: string, tone: Note['tone']) => void w.notes.push({ t: w.t, actor, text, tone })
const send = (w: World, type: MsgType, from: ActorId, to: ActorId) => void w.msgs.push({ id: ++w.n, type, from, to, sent: w.t, at: w.t + HOP + (to === 'coord' ? SERVICES.indexOf(from as Service) : SERVICES.indexOf(to as Service)) * 0.3, state: 'flying' })
const all = (w: World, type: MsgType) => SERVICES.forEach(s => send(w, type, 'coord', s))
const timer = (w: World, actor: ActorId, kind: Timer['kind'], wait: number, tries = 0) => { w.timers = w.timers.filter(x => x.actor !== actor || x.kind !== kind); w.timers.push({ id: ++w.n, actor, kind, at: w.t + wait, tries }) }
const stop = (w: World, actor: ActorId, kind?: Timer['kind']) => { w.timers = w.timers.filter(x => x.actor !== actor || (kind && x.kind !== kind)) }
const lock = (w: World, a: Actor) => { a.lockedAt = w.t }
const unlock = (w: World, a: Actor) => { if (a.lockedAt !== null) { a.held = Math.max(a.held, w.t - a.lockedAt); a.lockedAt = null } }
const clone = (w: World): World => structuredClone(w)

/** Time of the next thing that will happen, or Infinity once the system has gone quiet. */
export const upcoming = (w: World) => Math.min(Infinity, ...w.msgs.filter(m => m.state === 'flying').map(m => m.at), ...w.timers.map(t => t.at))

export function next(prev: World): World | null {
  const at = upcoming(prev)
  if (at === Infinity) return null
  const w = clone(prev)
  w.t = Math.max(w.t, at)
  const m = w.msgs.find(m => m.state === 'flying' && m.at <= at)
  if (m) deliver(w, m)
  else { const x = w.timers.find(t => t.at <= at)!; w.timers = w.timers.filter(t => t !== x); fire(w, x) }
  return w
}

// ---- what a learner can do to the world
export type Act = { do: 'deliver' | 'delay' | 'drop' | 'duplicate'; msg: number } | { do: 'crash' | 'recover'; actor: ActorId } | { do: 'cut' | 'join'; actor: Service }
export function act(prev: World, a: Act): World {
  const w = clone(prev)
  if ('msg' in a) {
    const m = w.msgs.find(x => x.id === a.msg)
    if (!m || m.state !== 'flying') return prev
    const label = `${m.type} from ${NAMES[m.from]} to ${NAMES[m.to]}`
    if (a.do === 'deliver') { m.at = w.t; deliver(w, m) }
    if (a.do === 'delay') { m.at += 5; note(w, m.to, `${label} was delayed`, 'warn') }
    if (a.do === 'drop') { m.state = 'dropped'; m.at = w.t; note(w, m.to, `${label} was dropped`, 'bad') }
    if (a.do === 'duplicate') { w.msgs.push({ ...m, id: ++w.n, at: m.at + 1, copy: true }); note(w, m.to, `${label} was duplicated`, 'warn') }
  } else if (a.do === 'crash') {
    const x = w.actors[a.actor]
    if (!x.up) return prev
    x.up = false; stop(w, a.actor); note(w, a.actor, `${x.name} crashed`, 'bad')
  } else if (a.do === 'recover') recover(w, a.actor)
  else { w.cuts = w.cuts.filter(c => c !== a.actor); if (a.do === 'cut') w.cuts.push(a.actor as Service); note(w, a.actor, a.do === 'cut' ? `Link between Coordinator and ${NAMES[a.actor]} cut` : `Link to ${NAMES[a.actor]} restored`, a.do === 'cut' ? 'bad' : 'ok') }
  return w
}

function deliver(w: World, m: Msg) {
  const to = w.actors[m.to], cut = w.cuts.includes((m.to === 'coord' ? m.from : m.to) as Service)
  if (!to.up || cut) { m.state = 'lost'; m.at = w.t; note(w, m.to, `${m.type} never arrived: ${cut ? 'the link is cut' : to.name + ' is down'}`, 'warn'); return }
  m.state = 'delivered'; m.at = w.t
  if (m.to === 'coord') onCoord(w, m.type, m.from as Service)
  else onService(w, m.type, m.to as Service)
}

// ---- coordinator
function decide(w: World, commit: boolean, why: string) {
  const c = w.actors.coord
  c.log.push(commit ? 'commit' : 'abort'); c.state = commit ? 'committed' : 'aborted'
  note(w, 'coord', `Decides to ${commit ? 'commit' : 'abort'}: ${why}`, commit ? 'ok' : 'warn')
  stop(w, 'coord'); w.acks = []
  all(w, commit ? 'COMMIT' : 'ABORT')
  timer(w, 'coord', 'resend', RESEND)
}
const decided = (c: Actor) => (c.log.includes('commit') ? 'COMMIT' : c.log.includes('abort') ? 'ABORT' : null)

function onCoord(w: World, type: MsgType, from: Service) {
  const c = w.actors.coord
  if (w.cfg.protocol === 'saga') return onSaga(w, type, from)
  const outcome = decided(c)
  if (type === 'ASK') { if (outcome) send(w, outcome, 'coord', from); else note(w, 'coord', `Has no decision to give ${NAMES[from]} yet`, 'info'); return }
  if (type === 'ACK') { if (!w.acks.includes(from)) w.acks.push(from); if (w.acks.length === 3) { stop(w, 'coord'); c.state = outcome === 'COMMIT' ? 'committed, all confirmed' : 'aborted, all confirmed' } return }
  if (outcome) return
  if (type === 'NO') return decide(w, false, `${NAMES[from]} voted no`)
  if (type === 'YES' && !c.log.includes('pre-commit')) {
    if (!w.votes.includes(from)) w.votes.push(from)
    if (w.votes.length < 3) return
    if (w.cfg.protocol === '2pc') return decide(w, true, 'everyone voted yes')
    c.log.push('pre-commit'); c.state = 'pre-committing'; w.acks = []
    note(w, 'coord', 'Everyone voted yes, so it announces that before committing', 'info')
    all(w, 'PRE-COMMIT'); timer(w, 'coord', 'vote', VOTE_WAIT)
  }
  if (type === 'READY') { if (!w.acks.includes(from)) w.acks.push(from); if (w.acks.length === 3) decide(w, true, 'everyone is ready') }
}

// ---- participants
function onService(w: World, type: MsgType, id: Service) {
  const a = w.actors[id]
  if (type === 'DO' || type === 'UNDO') return onSagaStep(w, type, id)
  if (type === 'PREPARE') {
    if (a.state !== 'idle') { if (a.state === 'prepared') send(w, 'YES', id, 'coord'); return }
    if (w.cfg.refuse === id) { a.state = 'aborted'; a.log.push('voted no'); note(w, id, 'Can’t do its part, so it votes no', 'warn'); return send(w, 'NO', id, 'coord') }
    a.state = 'prepared'; a.log.push('prepared'); lock(w, a); note(w, id, 'Locks its data and votes yes', 'info')
    send(w, 'YES', id, 'coord'); timer(w, id, 'uncertain', UNCERTAIN)
  }
  if (type === 'PRE-COMMIT') { if (a.state === 'prepared') { a.state = 'pre-committed'; a.log.push('pre-committed'); timer(w, id, 'uncertain', UNCERTAIN) } if (a.state === 'pre-committed') send(w, 'READY', id, 'coord') }
  if (type === 'COMMIT' || type === 'ABORT') { settle(w, a, type === 'COMMIT', 'told by the coordinator'); send(w, 'ACK', id, 'coord') }
}
function settle(w: World, a: Actor, commit: boolean, why: string) {
  if (a.state === 'committed' || a.state === 'aborted') return
  a.state = commit ? 'committed' : 'aborted'; a.effect = commit ? 1 : 0; a.log.push(a.state)
  unlock(w, a); stop(w, a.id); note(w, a.id, `${commit ? 'Commits' : 'Aborts'} and releases its lock: ${why}`, commit ? 'ok' : 'warn')
}

// ---- saga
const step = (w: World) => w.cfg.steps[w.saga.i]
function sagaSend(w: World) { const s = step(w); send(w, w.saga.undoing ? 'UNDO' : 'DO', 'coord', s.actor); timer(w, 'coord', 'resend', RESEND) }
function sagaUndoNext(w: World) {
  while (--w.saga.i >= 0) {
    const s = step(w)
    if (s.undo && s.actor !== 'ship') return sagaSend(w)
    note(w, 'coord', `Has no way to undo ${NAMES[s.actor]}`, 'bad')
  }
  stop(w, 'coord'); w.actors.coord.state = 'rolled back'; w.actors.coord.log.push('rolled back'); note(w, 'coord', 'Finishes rolling back', 'warn')
}
function onSaga(w: World, type: MsgType, from: Service) {
  const c = w.actors.coord
  if (c.state !== 'running' && c.state !== 'undoing') return
  if (step(w)?.actor !== from) return
  if (type === 'DONE' && !w.saga.undoing) {
    c.log.push(`${NAMES[from]} done`)
    if (++w.saga.i === w.cfg.steps.length) { w.saga.i--; stop(w, 'coord'); c.state = 'completed'; c.log.push('completed'); note(w, 'coord', 'Saga complete', 'ok') } else sagaSend(w)
  }
  if (type === 'FAILED' && !w.saga.undoing) { w.saga.undoing = true; c.state = 'undoing'; c.log.push(`${NAMES[from]} failed`); note(w, 'coord', `${NAMES[from]} failed, so it undoes the earlier steps`, 'warn'); sagaUndoNext(w) }
  if (type === 'UNDONE' && w.saga.undoing) { c.log.push(`${NAMES[from]} undone`); sagaUndoNext(w) }
}
const VERB: Record<Service, [string, string]> = { stock: ['Reserves the item', 'Puts the item back'], pay: ['Charges the card', 'Refunds the card'], ship: ['Dispatches the parcel', ''] }
function onSagaStep(w: World, type: 'DO' | 'UNDO', id: Service) {
  const a = w.actors[id], reply = (t: MsgType) => send(w, t, id, 'coord')
  if (type === 'DO' && w.cfg.refuse === id) { a.state = 'failed'; note(w, id, 'Can’t do its part', 'warn'); return reply('FAILED') }
  if (w.cfg.idempotent && a.seen.includes(type)) { note(w, id, `Has seen this ${type} before, so it only repeats its answer`, 'info'); return reply(type === 'DO' ? 'DONE' : 'UNDONE') }
  a.seen.push(type); a.effect += type === 'DO' ? 1 : -1
  a.state = a.effect > 0 ? 'done' : 'undone'; a.log.push(type === 'DO' ? 'done' : 'undone')
  note(w, id, VERB[id][type === 'DO' ? 0 : 1] + (a.effect > 1 ? ' again' : ''), a.effect > 1 || a.effect < 0 ? 'bad' : 'ok')
  reply(type === 'DO' ? 'DONE' : 'UNDONE')
}

// ---- timers and recovery
function fire(w: World, x: Timer) {
  const a = w.actors[x.actor]
  if (!a.up) return
  if (x.kind === 'vote') return a.log.includes('pre-commit') ? decide(w, true, 'it had already announced the result') : decide(w, false, 'a vote never came')
  if (x.kind === 'resend') {
    if (w.cfg.protocol === 'saga') { note(w, 'coord', `Hears nothing from ${NAMES[step(w).actor]} and asks again`, 'warn'); sagaSend(w); return }
    const missing = SERVICES.filter(s => !w.acks.includes(s))
    if (x.tries < 5) { missing.forEach(s => send(w, decided(a)!, 'coord', s)); timer(w, 'coord', 'resend', RESEND, x.tries + 1) }
    return
  }
  // A participant that voted yes and heard nothing since.
  if (w.cfg.protocol === '3pc' && !a.recovered) return settle(w, a, a.state === 'pre-committed', a.state === 'pre-committed' ? 'everyone had voted yes' : 'it heard nothing more')
  if (x.tries < 2) { note(w, x.actor, 'Can’t decide alone. Asks the coordinator, still holding its lock', 'warn'); send(w, 'ASK', x.actor, 'coord'); timer(w, x.actor, 'uncertain', RESEND, x.tries + 1) }
  else note(w, x.actor, 'Is stuck: it can’t commit, abort or release its lock', 'bad')
}
function recover(w: World, id: ActorId) {
  const a = w.actors[id]
  if (a.up) return
  a.up = true; a.recovered = true
  note(w, id, `${a.name} is back and reads its log`, 'ok')
  if (id !== 'coord') { if (a.state === 'prepared' || a.state === 'pre-committed') { send(w, 'ASK', id, 'coord'); timer(w, id, 'uncertain', RESEND) } return }
  if (w.cfg.protocol === 'saga') { if (a.state === 'running' || a.state === 'undoing') sagaSend(w); return }
  const outcome = decided(a)
  if (outcome) { w.acks = []; all(w, outcome); timer(w, 'coord', 'resend', RESEND) }
  else decide(w, a.log.includes('pre-commit'), a.log.includes('pre-commit') ? 'its log says everyone voted yes' : 'its log has no decision')
}

// ---- what the outcome means
export interface Verdict { kind: 'running' | 'committed' | 'rolled back' | 'blocked' | 'inconsistent' | 'repeated'; text: string }
export function verdict(w: World): Verdict {
  const a = SERVICES.map(s => w.actors[s]), quiet = upcoming(w) === Infinity
  const twice = a.find(x => x.effect > 1 || x.effect < 0)
  if (twice) return { kind: 'repeated', text: `${twice.name} applied its change ${twice.effect > 1 ? 'more than once' : 'backwards'}` }
  if (w.cfg.protocol !== 'saga' && a.some(x => x.state === 'committed') && a.some(x => x.state === 'aborted')) return { kind: 'inconsistent', text: 'Some services committed and others aborted' }
  if (!quiet) return { kind: 'running', text: 'Still in progress' }
  if (a.some(x => x.lockedAt !== null)) return { kind: 'blocked', text: `${a.filter(x => x.lockedAt !== null).map(x => x.name).join(', ')} still holding locks` }
  if (a.every(x => x.effect === 1)) return { kind: 'committed', text: 'Every service applied the order' }
  if (a.every(x => x.effect === 0)) return { kind: 'rolled back', text: 'No service kept the order' }
  return { kind: 'inconsistent', text: `Only ${a.filter(x => x.effect).map(x => x.name).join(' and ')} kept the order` }
}
export const longestLock = (w: World) => Math.max(...SERVICES.map(s => { const a = w.actors[s]; return Math.max(a.held, a.lockedAt === null ? 0 : w.t - a.lockedAt) }))

// ---- grading: the same design against many random runs
export interface ProtocolCase { id: string; name: string; crash?: boolean; refuse?: boolean; loss?: number; dup?: number }
export const CASES: ProtocolCase[] = [
  { id: 'calm', name: 'Nothing goes wrong' },
  { id: 'refuse', name: 'One service refuses' , refuse: true },
  { id: 'crash', name: 'Coordinator is down for 40 units', crash: true },
  { id: 'net', name: 'Messages get lost and repeated', loss: 0.2, dup: 0.2 },
  { id: 'all', name: 'All of it at once', crash: true, refuse: true, loss: 0.15, dup: 0.15 },
]
export const MAX_LOCK = 15
export function runProtocol(cfg: ProtocolCfg, c: ProtocolCase, seed: number): World {
  const r = rng(seed * 7919)
  let w = start({ ...cfg, refuse: c.refuse ? SERVICES[Math.floor(r() * 3)] : null }), back = Infinity
  const crashAt = c.crash ? 1 + Math.floor(r() * 7) : -1, dealt = new Set<number>()
  for (let i = 0; i < 400; i++) {
    for (const m of w.msgs) if (m.state === 'flying' && !dealt.has(m.id)) {
      dealt.add(m.id)
      const x = r()
      if (x < (c.loss ?? 0)) w = act(w, { do: 'drop', msg: m.id })
      else if (x < (c.loss ?? 0) + (c.dup ?? 0)) { w = act(w, { do: 'duplicate', msg: m.id }); dealt.add(w.n) }
    }
    if (i === crashAt) { w = act(w, { do: 'crash', actor: 'coord' }); back = w.t + 40 }
    if (upcoming(w) >= back) { w = { ...clone(w), t: Math.max(back, w.t) }; w = act(w, { do: 'recover', actor: 'coord' }); back = Infinity; continue }
    const n = next(w)
    if (!n) break
    w = n
  }
  return w
}
export interface ProtocolResult { id: string; name: string; pass: boolean; why: string }
export function gradeProtocol(cfg: ProtocolCfg, seeds: number[], cases = CASES): ProtocolResult[] {
  return cases.map(c => {
    for (const s of seeds) {
      const w = runProtocol(cfg, c, s), v = verdict(w), held = longestLock(w)
      if (v.kind !== 'committed' && v.kind !== 'rolled back') return { id: c.id, name: c.name, pass: false, why: v.text }
      if (held > MAX_LOCK) return { id: c.id, name: c.name, pass: false, why: `A lock was held for ${held.toFixed(0)} units (limit ${MAX_LOCK})` }
    }
    return { id: c.id, name: c.name, pass: true, why: 'All or nothing, every time' }
  })
}
