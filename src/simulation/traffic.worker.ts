import { TrafficSim, grade, runCase, type Case, type Graph, type Incident, type Move, type NodeLive, type Point, type StepInfo, type Trace } from './traffic.ts'

export type ToWorker =
  | { type: 'init' | 'commit'; graph: Graph; id: number; gen: number }
  | { type: 'play'; on: boolean } | { type: 'speed'; speed: number }
  | { type: 'seek'; t: number; gen: number } | { type: 'step'; dir: 1 | -1; gen: number }
  | { type: 'traces' }
  | { type: 'grade'; graph: Graph; cases: Case[]; seeds: number[]; job: number }
  | { type: 'compare'; graphs: Graph[]; cases: Case[]; seed: number; job: number }
export interface Frame { type: 'frame'; gen: number; rev: number; t: number; horizon: number; nodes: Record<string, NodeLive>; moves: Move[]; points: Point[]; reset: boolean; log: Incident[] | null; info: StepInfo | null }
export type FromWorker = Frame | { type: 'traces'; traces: Trace[] } | { type: 'job'; job: number; result: unknown }

const SEED = 1
const post = (m: FromWorker) => postMessage(m)
let actions: { t: number; graph: Graph; id: number }[] = [], sim: TrafficSim
let rev = 0, gen = 0, horizon = 0, on = false, speed = 1, last = 0, sent = 0, logged = -1, reset = true

/** Build the run again from the start, applying each recorded change at its time. This is the whole of time travel. */
// ponytail: replays from zero. Add periodic checkpoints if a run ever holds more than a few million events.
function replay(t: number, count = Infinity) {
  sim = new TrafficSim(actions[0].graph, SEED)
  rev = 0
  while (sim.count < count) {
    const a = actions[rev + 1]
    if (a && a.t <= t && a.t <= nextTime(count)) { sim.runUntil(a.t); sim.setGraph(a.graph); rev++; continue }
    if (count === Infinity) { sim.runUntil(t); break }
    sim.step()
  }
  sim.moves = sim.moves.filter(m => m.t > sim.t - 2)
  sent = 0; logged = -1; reset = true
}
const nextTime = (count: number) => (count === Infinity ? Infinity : sim.nextAt)

function advance(t: number, budget: number) {
  const a = actions[rev + 1]
  if (a && a.t <= t) { sim.runUntil(a.t); sim.setGraph(a.graph); rev++ }
  else sim.runUntil(t, budget)
}
function frame(info: StepInfo | null = null) {
  horizon = Math.max(horizon, sim.t)
  post({ type: 'frame', gen, rev: actions[rev].id, t: sim.t, horizon, nodes: sim.live(), moves: sim.moves, points: sim.series.slice(sent), reset, log: sim.log.length !== logged ? sim.log : null, info })
  sim.moves = []; sent = sim.series.length; logged = sim.log.length; reset = false
}
function loop() {
  if (!on) return
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000)
  last = now
  advance(sim.t + dt * speed, 12)
  frame()
  setTimeout(loop, 33)
}

onmessage = ({ data: m }: MessageEvent<ToWorker>) => {
  if ('gen' in m) gen = m.gen
  if (m.type === 'init') { actions = [{ t: 0, graph: m.graph, id: m.id }]; horizon = 0; replay(0); frame() }
  // Changing something in the past starts a new branch from that moment.
  if (m.type === 'commit') { actions = [...actions.slice(0, rev + 1), { t: sim.t, graph: m.graph, id: m.id }]; rev++; sim.setGraph(m.graph); horizon = sim.t; frame() }
  if (m.type === 'play') { const was = on; on = m.on; last = performance.now(); if (on && !was) loop() }
  if (m.type === 'speed') speed = m.speed
  if (m.type === 'seek') { replay(m.t); frame() }
  if (m.type === 'step') {
    if (m.dir > 0) { const a = actions[rev + 1]; if (a && a.t <= sim.nextAt) advance(a.t, Infinity); frame(sim.step(true)) }
    else { const h = horizon; replay(Infinity, Math.max(0, sim.count - 1)); horizon = h; frame({ text: 'Went back one event' }) }
  }
  if (m.type === 'traces') post({ type: 'traces', traces: sim.traces.slice(-120) })
  if (m.type === 'grade') post({ type: 'job', job: m.job, result: grade(m.graph, m.cases, m.seeds) })
  if (m.type === 'compare') post({ type: 'job', job: m.job, result: m.graphs.map(g => m.cases.map(c => runCase(g, c, m.seed))) })
}
