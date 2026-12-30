import { EventQueue, percentile, rng } from './core.ts'

/*
 * Traffic engine: a discrete-event simulation of requests moving through a graph of services.
 * Times are in seconds inside the engine and milliseconds in configuration.
 * A run is fully determined by (graph, seed, timed graph changes). Rewinding is replaying.
 */
export type Kind = 'client' | 'lb' | 'server' | 'cache' | 'db'
export type Fault = 'down' | 'slow' | 'errors' | 'flood'
export type Cfg = Record<string, number | string | boolean>
export interface GNode { id: string; kind: Kind; name: string; cfg: Cfg; fault?: Fault }
export interface GEdge { id: string; from: string; to: string; latencyMs: number; weight: number; cut?: boolean }
export interface Graph { nodes: GNode[]; edges: GEdge[] }

export const DEFAULTS: Record<Kind, Cfg> = {
  client: { rps: 450, timeoutMs: 1000, retries: 0, backoffMs: 100 },
  lb: { algorithm: 'round-robin', healthChecks: false, intervalMs: 1000 },
  server: { workers: 8, serviceMs: 40, queue: 100, timeoutMs: 800 },
  cache: { hitRate: 80, serviceMs: 1, workers: 64, queue: 1000 },
  db: { workers: 20, serviceMs: 20, queue: 200 },
}
/** Illustrative monthly prices. They exist so that adding capacity is never free. */
export const cost = (g: Graph) => g.nodes.reduce((a, n) =>
  a + (n.kind === 'server' ? 12 + 6 * +n.cfg.workers : n.kind === 'db' ? 90 + 3 * +n.cfg.workers : n.kind === 'cache' ? 45 : n.kind === 'lb' ? 20 : 0), 0)

const ALLOWED: Record<Kind, Kind[]> = { client: ['lb', 'server'], lb: ['server'], server: ['server', 'lb', 'cache', 'db'], cache: [], db: [] }
/** Why a connection is not allowed, or null when it is fine. */
export function connectionError(g: Graph, from: string, to: string): string | null {
  const a = g.nodes.find(n => n.id === from), b = g.nodes.find(n => n.id === to)
  if (!a || !b || a === b) return 'Pick two different components.'
  if (!ALLOWED[a.kind].includes(b.kind)) return `${a.name} can't send requests to ${b.name}.`
  if (g.edges.some(e => e.from === from && e.to === to)) return 'These are already connected.'
  const reaches = (x: string): boolean => x === from || g.edges.some(e => e.from === x && reaches(e.to))
  return reaches(to) ? 'That would send requests round in a loop.' : null
}

export interface Span { node: string; kind: 'network' | 'queue' | 'service' | 'timeout'; t0: number; t1: number }
export interface Trace { id: number; t0: number; t1: number; ok: boolean; reason: string; attempts: number; spans: Span[] }
export interface Point { t: number; p50: number; p95: number; p99: number; err: number; rps: number }
export interface Incident { t: number; tone: 'bad' | 'warn' | 'ok' | 'info'; text: string; node?: string }
export interface Move { edge: string; t: number; depth: number; req: number }
export interface NodeLive { busy: number; queue: number; served: number; failed: number; inRotation: boolean }
export interface StepInfo { text: string; node?: string; edge?: string }

interface Req { id: number; t0: number; work: number; key: number; attempt: number; spans: Span[] }
interface Call {
  req: Req; node: RNode; edge: GEdge | null; depth: number; sent: number; queued: number; epoch: number
  settled: boolean; child: Call | null; done: (ok: boolean, reason: string, hit: boolean) => void
}
interface RNode {
  g: GNode; out: GEdge[]; busy: number; queue: Call[]; epoch: number; inflight: Map<string, number>
  health: Map<string, { miss: number; ok: boolean }>; wrr: Map<string, number>; next: number
  served: number; failed: number; lastServed: number; lastFailed: number
}
type Ev = { visible: boolean; run: () => StepInfo | void }

const WINDOW = 2, TICK = 0.25, SLOW = 8

export class TrafficSim {
  t = 0
  count = 0
  graph: Graph = { nodes: [], edges: [] }
  series: Point[] = []
  log: Incident[] = []
  traces: Trace[] = []
  moves: Move[] = []
  done: { t: number; lat: number; ok: boolean }[] = []
  private q = new EventQueue<Ev>()
  private nodes = new Map<string, RNode>()
  private arrivals: () => number
  private work: () => number
  private misc: () => number
  private reqs = 0
  private head = 0
  private failing = false
  private keepAll: boolean

  constructor(graph: Graph, seed = 1, keepAll = false) {
    // Separate streams: two designs with the same seed get identical traffic, request for request.
    this.arrivals = rng(seed); this.work = rng(seed ^ 0x9e3779b9); this.misc = rng(seed ^ 0x51ed270b)
    this.keepAll = keepAll
    this.setGraph(graph, true)
    this.at(TICK, false, () => this.tick())
  }

  private at(t: number, visible: boolean, run: Ev['run']) { this.q.push(t, { visible, run }) }
  private note(tone: Incident['tone'], text: string, node?: string) { this.log.push({ t: this.t, tone, text, node }) }

  setGraph(g: Graph, first = false) {
    const old = this.graph
    this.graph = g
    for (const id of [...this.nodes.keys()]) if (!g.nodes.some(n => n.id === id)) {
      this.note('info', `${this.nodes.get(id)!.g.name} removed`)
      const n = this.nodes.get(id)!; n.epoch++; n.g = { ...n.g, fault: 'down' }; this.nodes.delete(id)
    }
    for (const n of g.nodes) {
      let r = this.nodes.get(n.id)
      if (!r) {
        r = { g: n, out: [], busy: 0, queue: [], epoch: 0, inflight: new Map(), health: new Map(), wrr: new Map(), next: 0, served: 0, failed: 0, lastServed: 0, lastFailed: 0 }
        this.nodes.set(n.id, r)
        if (n.kind === 'client') this.scheduleArrival(r)
        if (n.kind === 'lb') this.scheduleProbe(r)
        if (!first) this.note('info', `${n.name} added`, n.id)
      }
      const was = r.g.fault, prev = r.g
      r.g = n
      r.out = g.edges.filter(e => e.from === n.id)
      if (n.fault !== was) {
        if (n.fault === 'down') { r.epoch++; r.busy = 0; r.queue = []; r.inflight.clear() }
        this.note(n.fault ? 'bad' : 'ok', { down: `${n.name} crashed`, slow: `${n.name} became ${SLOW}× slower`, errors: `${n.name} started returning errors`, flood: 'Traffic tripled' }[n.fault!] ?? `${n.name} recovered`, n.id)
      }
      if (!first && prev !== n) for (const k of Object.keys(n.cfg)) if (prev.cfg[k] !== n.cfg[k]) this.note('info', `${n.name}: ${LABELS[k] ?? k} set to ${fmt(k, n.cfg[k])}`, n.id)
      if (n.kind === 'lb' && !n.cfg.healthChecks) r.health.clear()
      while (r.queue.length && r.busy < +n.cfg.workers) this.start(r.queue.shift()!)
    }
    for (const e of g.edges) {
      const p = old.edges.find(x => x.id === e.id)
      if (p && !!p.cut !== !!e.cut) this.note(e.cut ? 'bad' : 'ok', `Link ${this.name(e.from)} → ${this.name(e.to)} ${e.cut ? 'cut' : 'restored'}`)
    }
  }
  private name(id: string) { return this.nodes.get(id)?.g.name ?? id }

  /** Process one event. With `visible`, skip bookkeeping events until something a learner can see happens. */
  step(visible = false): StepInfo | null {
    for (let guard = 0; guard < 1e5 && this.q.size; guard++) {
      const e = this.q.pop()
      this.t = e.t; this.count++
      const info = e.v.run()
      if (!visible || (e.v.visible && info)) return info ?? { text: '' }
    }
    return null
  }
  runUntil(t: number, budgetMs = Infinity) {
    const stop = budgetMs === Infinity ? 0 : performance.now() + budgetMs
    for (let i = 0; this.q.peek() <= t; i++) {
      this.step()
      if (stop && (i & 255) === 0 && performance.now() > stop) return
    }
    this.t = Math.max(this.t, t)
  }

  get nextAt() { return this.q.peek() }

  live(): Record<string, NodeLive> {
    const out: Record<string, NodeLive> = {}
    const removed = new Set<string>()
    for (const n of this.nodes.values()) for (const [edge, h] of n.health) if (!h.ok) removed.add(n.g.id + ' ' + edge)
    for (const [id, n] of this.nodes) out[id] = { busy: n.busy, queue: n.queue.length, served: n.lastServed / TICK, failed: n.lastFailed / TICK, inRotation: !this.graph.edges.some(e => e.to === id && removed.has(e.from + ' ' + e.id)) }
    return out
  }

  // ---- client
  private scheduleArrival(r: RNode) {
    const rate = Math.max(0.1, +r.g.cfg.rps * (r.g.fault === 'flood' ? 3 : 1))
    this.at(this.t - Math.log(1 - this.arrivals()) / rate, true, () => {
      if (this.nodes.get(r.g.id) !== r) return
      this.scheduleArrival(r)
      const req: Req = { id: ++this.reqs, t0: this.t, work: 0.5 - 0.5 * Math.log(1 - this.work()), key: this.misc(), attempt: 0, spans: [] }
      if (r.g.fault === 'down') return
      this.attempt(r, req)
      return { text: `Request ${req.id} leaves ${r.g.name}`, node: r.g.id }
    })
  }
  private attempt(r: RNode, req: Req) {
    req.attempt++
    const edge = r.out[r.next++ % (r.out.length || 1)]
    const finish = (ok: boolean, reason: string) => {
      if (!ok && req.attempt <= +r.g.cfg.retries) return this.at(this.t + (+r.g.cfg.backoffMs / 1000) * 2 ** (req.attempt - 1), true, () => { this.attempt(r, req); return { text: `Request ${req.id} retries (try ${req.attempt})`, node: r.g.id } })
      this.done.push({ t: this.t, lat: this.t - req.t0, ok })
      r[ok ? 'served' : 'failed']++
      this.traces.push({ id: req.id, t0: req.t0, t1: this.t, ok, reason, attempts: req.attempt, spans: req.spans })
      if (this.traces.length > 400) this.traces.splice(0, 200)
    }
    if (!edge) return finish(false, 'Nothing connected')
    this.send(edge, req, 0, +r.g.cfg.timeoutMs, finish)
  }

  // ---- calls
  private send(edge: GEdge, req: Req, depth: number, timeoutMs: number, done: Call['done']): Call | null {
    const node = this.nodes.get(edge.to)
    if (!node) { done(false, 'Nothing there', false); return null }
    const call: Call = { req, node, edge, depth, sent: this.t, queued: 0, epoch: -1, settled: false, child: null, done }
    if (!this.keepAll) this.moves.push({ edge: edge.id, t: this.t, depth, req: req.id })
    this.at(this.t + edge.latencyMs / 1000, true, () => this.arrive(call))
    if (timeoutMs) this.at(this.t + timeoutMs / 1000, true, () => {
      if (call.settled) return
      // Name whoever went silent, not the balancer that was passing the request on.
      let last = call; while (last.child) last = last.child
      req.spans.push({ node: last.node.g.id, kind: 'timeout', t0: last.sent, t1: this.t })
      this.cancel(call)
      done(false, `Timed out waiting for ${last.node.g.name}`, false)
      return { text: `Request ${req.id} gave up on ${last.node.g.name} after ${timeoutMs} ms`, node: last.node.g.id, edge: last.edge!.id }
    })
    return call
  }
  /** The caller hung up. Load balancers pass that on; servers keep working on it, as real ones usually do. */
  private cancel(c: Call) {
    c.settled = true
    if (c.node.g.kind === 'lb' && c.child && !c.child.settled) { this.release(c.node, c.child.edge!); this.cancel(c.child) }
  }
  private release(lb: RNode, e: GEdge) { lb.inflight.set(e.id, Math.max(0, (lb.inflight.get(e.id) ?? 0) - 1)) }
  private linkCut(c: Call) { return this.graph.edges.find(e => e.id === c.edge!.id)?.cut }

  private arrive(c: Call): StepInfo | void {
    const n = c.node, name = n.g.name, id = c.req.id
    if (n.g.fault === 'down' || this.linkCut(c)) return { text: `Request ${id} reaches ${name}, but nobody answers`, node: n.g.id, edge: c.edge!.id }
    c.epoch = n.epoch
    c.req.spans.push({ node: n.g.id, kind: 'network', t0: c.sent, t1: this.t })
    if (n.g.kind === 'lb') {
      const e = this.pick(n)
      if (!e) { this.respond(c, false, 'No healthy server'); return { text: `${name} has no healthy server for request ${id}`, node: n.g.id } }
      n.inflight.set(e.id, (n.inflight.get(e.id) ?? 0) + 1)
      c.child = this.send(e, c.req, c.depth + 1, 0, (ok, why) => { this.release(n, e); this.respond(c, ok, why) })
      return { text: `${name} sends request ${id} to ${this.name(e.to)}`, node: n.g.id, edge: e.id }
    }
    if (n.g.fault === 'errors') { this.at(this.t + 0.002, true, () => { this.respond(c, false, `${name} returned an error`); return { text: `${name} fails request ${id} in 2 ms`, node: n.g.id } }); return }
    if (n.busy < +n.g.cfg.workers) { this.start(c); return { text: `Request ${id} starts on ${name} (${n.busy} of ${n.g.cfg.workers} workers busy)`, node: n.g.id } }
    if (n.queue.length < +n.g.cfg.queue) { c.queued = this.t; n.queue.push(c); return { text: `Request ${id} waits at ${name}, ${n.queue.length} in line`, node: n.g.id } }
    this.respond(c, false, `${name}'s queue was full`)
    return { text: `${name} rejects request ${id}: queue full`, node: n.g.id }
  }
  private start(c: Call) {
    const n = c.node
    n.busy++
    if (c.queued) c.req.spans.push({ node: n.g.id, kind: 'queue', t0: c.queued, t1: this.t })
    const t0 = this.t
    this.at(this.t + (+n.g.cfg.serviceMs / 1000) * c.req.work * (n.g.fault === 'slow' ? SLOW : 1), true, () => {
      if (c.epoch !== n.epoch) return
      c.req.spans.push({ node: n.g.id, kind: 'service', t0, t1: this.t })
      const id = c.req.id
      if (n.g.kind === 'cache') { const hit = c.req.key * 100 < +n.g.cfg.hitRate; this.finish(c, true, '', hit); return { text: `${n.g.name}: ${hit ? 'hit' : 'miss'} for request ${id}`, node: n.g.id } }
      this.callNext(c, [...n.out].sort((a, b) => +(this.kind(b) === 'cache') - +(this.kind(a) === 'cache')))
      return { text: `${n.g.name} finishes its work on request ${id}`, node: n.g.id }
    })
  }
  private kind(e: GEdge) { return this.nodes.get(e.to)?.g.kind }
  /** Call dependencies in order: caches first, and a hit skips the databases. The worker stays busy meanwhile. */
  private callNext(c: Call, rest: GEdge[]) {
    const e = rest.shift()
    if (!e) return this.finish(c, true, '')
    this.send(e, c.req, c.depth + 1, +c.node.g.cfg.timeoutMs, (ok, why, hit) => {
      if (c.epoch !== c.node.epoch) return
      if (!ok && this.kind(e) !== 'cache') return this.finish(c, false, why)
      this.callNext(c, hit ? rest.filter(x => this.kind(x) !== 'db') : rest)
    })
  }
  private finish(c: Call, ok: boolean, why: string, hit = false) {
    const n = c.node
    n.busy--
    this.respond(c, ok, why, hit)
    if (n.queue.length && n.busy < +n.g.cfg.workers) this.start(n.queue.shift()!)
  }
  private respond(c: Call, ok: boolean, why: string, hit = false) {
    if (c.epoch !== c.node.epoch) return
    c.node[ok ? 'served' : 'failed']++
    this.at(this.t + c.edge!.latencyMs / 1000, true, () => {
      if (c.settled || this.linkCut(c)) return
      c.settled = true
      c.done(ok, why, hit)
      return { text: `${c.node.g.name} answers request ${c.req.id}${ok ? '' : ': ' + why}`, node: c.node.g.id, edge: c.edge!.id }
    })
  }

  // ---- load balancer
  private pick(n: RNode): GEdge | null {
    const live = n.out.filter(e => n.health.get(e.id)?.ok !== false && e.weight > 0)
    if (!live.length) return null
    if (n.g.cfg.algorithm === 'random') return live[Math.floor(this.misc() * live.length)]
    if (n.g.cfg.algorithm === 'least-connections') {
      const load = (e: GEdge) => (n.inflight.get(e.id) ?? 0) / e.weight, k = n.next++
      return live.map((_, i) => live[(i + k) % live.length]).reduce((a, b) => (load(b) < load(a) ? b : a))
    }
    // Smooth weighted round robin: everyone gains their weight, the richest is picked and pays the total.
    let best = live[0], total = 0
    for (const e of live) {
      n.wrr.set(e.id, (n.wrr.get(e.id) ?? 0) + e.weight); total += e.weight
      if (n.wrr.get(e.id)! > n.wrr.get(best.id)!) best = e
    }
    n.wrr.set(best.id, n.wrr.get(best.id)! - total)
    return best
  }
  private scheduleProbe(r: RNode) {
    this.at(this.t + +r.g.cfg.intervalMs / 1000, false, () => {
      if (this.nodes.get(r.g.id) !== r) return
      this.scheduleProbe(r)
      if (!r.g.cfg.healthChecks || r.g.fault === 'down') return
      for (const e of r.out) {
        const f = this.nodes.get(e.to)?.g.fault, bad = e.cut || f === 'down' || f === 'errors'
        const h = r.health.get(e.id) ?? { miss: 0, ok: true }
        h.miss = bad ? h.miss + 1 : 0
        if (h.ok && h.miss >= 2) { h.ok = false; this.note('warn', `${r.g.name} stopped sending to ${this.name(e.to)}`, e.to) }
        else if (!h.ok && !h.miss) { h.ok = true; this.note('ok', `${r.g.name} put ${this.name(e.to)} back in rotation`, e.to) }
        r.health.set(e.id, h)
      }
    })
  }

  // ---- metrics
  private tick() {
    this.at(this.t + TICK, false, () => this.tick())
    while (this.head < this.done.length && this.done[this.head].t < this.t - WINDOW) this.head++
    if (!this.keepAll && this.head > 5000) { this.done.splice(0, this.head); this.head = 0 }
    this.series.push(summarise(this.done, this.head, this.t, Math.min(WINDOW, this.t)))
    for (const n of this.nodes.values()) { n.lastServed = n.served; n.lastFailed = n.failed; n.served = n.failed = 0 }
    const err = this.series.at(-1)!.err
    if (!this.failing && err >= 1) { this.failing = true; this.note('bad', `Error rate passed 1%`) }
    else if (this.failing && err < 0.5) { this.failing = false; this.note('ok', 'Error rate back under 1%') }
  }
}

export function summarise(done: TrafficSim['done'], from: number, t: number, span: number): Point {
  const ok: number[] = []
  const n = done.length - from
  for (let i = from; i < done.length; i++) if (done[i].ok) ok.push(done[i].lat * 1000)
  const s = Float64Array.from(ok).sort()
  return { t, p50: percentile(s, 0.5), p95: percentile(s, 0.95), p99: percentile(s, 0.99), err: n ? ((n - s.length) / n) * 100 : 0, rps: s.length / span }
}

export const LABELS: Record<string, string> = {
  rps: 'requests per second', timeoutMs: 'timeout', retries: 'retries', backoffMs: 'first retry delay', algorithm: 'routing rule', healthChecks: 'health checks',
  intervalMs: 'probe interval', workers: 'workers', serviceMs: 'time per request', queue: 'queue limit', hitRate: 'hit rate',
}
export const fmt = (k: string, v: number | string | boolean) =>
  typeof v === 'boolean' ? (v ? 'on' : 'off') : k.endsWith('Ms') ? `${v} ms` : k === 'hitRate' ? `${v}%` : k === 'rps' ? `${v}/s` : String(v).replace('-', ' ')

// ---- headless runs, for grading and side-by-side comparison
export interface Case { id: string; name: string; fault?: Fault; at?: number; until: number; measureFrom: number; rps?: number; maxP99: number; maxErr: number }
export interface CaseResult { id: string; name: string; pass: boolean; p50: number; p99: number; err: number; rps: number; seeds: number; failedSeeds: number }

export function runCase(g: Graph, c: Case, seed: number): Point {
  if (c.rps) g = { ...g, nodes: g.nodes.map(n => (n.kind === 'client' ? { ...n, cfg: { ...n.cfg, rps: c.rps! } } : n)) }
  const sim = new TrafficSim(g, seed, true)
  if (c.fault) {
    sim.runUntil(c.at!)
    const servers = g.nodes.filter(n => n.kind === 'server'), hit = servers[seed % servers.length]
    if (hit) sim.setGraph({ ...g, nodes: g.nodes.map(n => (n === hit ? { ...n, fault: c.fault } : n)) })
  }
  sim.runUntil(c.until)
  const from = sim.done.findIndex(d => d.t >= c.measureFrom)
  return summarise(sim.done, from < 0 ? sim.done.length : from, c.until, c.until - c.measureFrom)
}
/** Clears injected faults: learners are graded on their design, not on faults they left switched on. */
export const heal = (g: Graph): Graph => ({ nodes: g.nodes.map(({ fault: _, ...n }) => n), edges: g.edges.map(({ cut: _, ...e }) => e) })

export function grade(g: Graph, cases: Case[], seeds: number[]): CaseResult[] {
  g = heal(g)
  return cases.map(c => {
    const runs = seeds.map(s => runCase(g, c, s)), bad = runs.filter(r => r.p99 > c.maxP99 || r.err > c.maxErr || !r.rps)
    const worst = (k: 'p50' | 'p99' | 'err') => Math.max(...runs.map(r => r[k]))
    return { id: c.id, name: c.name, pass: !bad.length, p50: worst('p50'), p99: worst('p99'), err: worst('err'), rps: Math.min(...runs.map(r => r.rps)), seeds: seeds.length, failedSeeds: bad.length }
  })
}
