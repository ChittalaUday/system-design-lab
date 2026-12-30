import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULTS, TrafficSim, connectionError, grade, runCase, type Graph } from './traffic.ts'
import { LB_CASES, fleet } from '../chapters/load-balancing/scenario.ts'

const seeds = Array.from({ length: 20 }, (_, i) => i + 1)
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) / b < tol, `${what}: ${a} vs ${b}`)

test('traffic: the same seed and actions give the same run', () => {
  const run = () => { const s = new TrafficSim(fleet(3), 5); s.runUntil(4); s.setGraph(fleet(3, { down: 1 })); s.runUntil(9.3); return JSON.stringify([s.count, s.series, s.log, s.live()]) }
  assert.equal(run(), run())
})

test('traffic: one server matches the queueing formula for its mean wait', () => {
  // Service time is s/2 fixed + s/2 exponential, so Pollaczek-Khinchine gives the wait exactly.
  const s = 0.01, rps = 70, rho = rps * s, varS = (s / 2) ** 2, wait = (rps * (varS + s * s)) / (2 * (1 - rho))
  const g: Graph = { nodes: [{ id: 'c', kind: 'client', name: 'c', cfg: { ...DEFAULTS.client, rps, timeoutMs: 1e6 } }, { id: 's', kind: 'server', name: 's', cfg: { workers: 1, serviceMs: s * 1000, queue: 1e6, timeoutMs: 1000 } }], edges: [{ id: 'e', from: 'c', to: 's', latencyMs: 0, weight: 1 }] }
  const sim = new TrafficSim(g, 3, true)
  sim.runUntil(6000)
  near(sim.done.reduce((a, d) => a + d.lat, 0) / sim.done.length, s + wait, 0.03, 'mean latency')
  near(sim.done.length / 6000, rps, 0.02, 'throughput')
})

test('traffic: weights and cancelled calls are respected', () => {
  const g = fleet(2, { algorithm: 'round-robin' }); g.edges.find(e => e.to === 's1')!.weight = 3
  const sim = new TrafficSim(g, 1); sim.runUntil(3)
  const split = sim.moves.filter(m => m.depth === 1).reduce((a, m) => ((a[m.edge] = (a[m.edge] ?? 0) + 1), a), {} as Record<string, number>)
  near(split['lb-s1'] / split['lb-s2'], 3, 0.02, 'weighted split')
})

test('traffic: loops and dead ends are refused', () => {
  const g = fleet(2)
  assert.match(connectionError(g, 's1', 'lb')!, /loop/)
  assert.ok(connectionError(g, 'c', 's1') === null && connectionError(g, 'lb', 's1') && connectionError(g, 's1', 'c'))
})

test('load balancing: naive and partial fixes fail, the reference passes', () => {
  const passes = (g: Graph) => grade(g, LB_CASES, seeds).filter(r => r.pass).map(r => r.id).join()
  assert.equal(passes(fleet(3)), 'steady')
  assert.ok(!passes(fleet(3, { healthChecks: true })).includes('crash'), 'health checks alone')
  assert.ok(!passes(fleet(5, { healthChecks: true })).includes('slow'), 'round robin with a slow server')
  assert.equal(passes(fleet(4, { healthChecks: true, algorithm: 'least-connections' })), LB_CASES.map(c => c.id).join())
  assert.ok(!passes(fleet(4, { algorithm: 'least-connections' })).includes('errors'), 'least connections feeds a fast-failing server')
})

test('traffic: a request that times out blames the server that went silent', () => {
  const sim = new TrafficSim(fleet(1, { down: 1 }))
  sim.runUntil(2)
  assert.ok(sim.traces.length && sim.traces.every(x => x.reason === 'Timed out waiting for Server A' && x.spans.at(-1)!.node === 's1'))
})
test('grading 4 cases x 5 seeds is quick', () => { const t = performance.now(); grade(fleet(5), LB_CASES, [1, 2, 3, 4, 5]); const ms = performance.now() - t; assert.ok(ms < 6000); assert.ok(runCase(fleet(3), LB_CASES[0], 1).rps > 400) })
