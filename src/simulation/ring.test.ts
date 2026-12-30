import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RingSim, gradeRing, moved, nodes, place, replay, type Change, type RingModel } from './ring.ts'

const seeds = Array.from({ length: 20 }, (_, i) => i + 1)
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) / b < tol, `${what}: ${a} vs ${b}`)

test('ring: adding a node moves about 1/(n+1) of keys, modulo moves most', () => {
  const m = (strategy: 'mod' | 'ring', vnodes: number, n = 4): RingModel => ({ strategy, vnodes, copies: 1, salt: 0, nodes: Array.from({ length: n }, (_, i) => ({ id: 'n' + i, name: 'n' + i, shift: 0 })) })
  near(moved(place(m('ring', 200)), place(m('ring', 200, 5))), 0.2, 0.2, 'ring')
  assert.ok(moved(place(m('mod', 1)), place(m('mod', 1, 5))) > 0.7)
})
test('consistent hashing: only the tuned ring passes', () => {
  const m = (o: Partial<RingModel>): RingModel => ({ strategy: 'ring', vnodes: 1, copies: 1, salt: 0, nodes: ['a', 'b', 'c', 'd'].map(x => ({ id: 'cache-' + x, name: x, shift: 0 })), ...o })
  const fails = (x: RingModel) => gradeRing(x, seeds).filter(r => !r.pass).map(r => r.id).join()
  assert.match(fails(m({ strategy: 'mod' })), /add/)
  assert.match(fails(m({})), /skew/)
  assert.match(fails(m({ vnodes: 200 })), /db/)
  assert.match(fails(m({ vnodes: 500, copies: 2 })), /mem/)
  assert.equal(fails(m({ vnodes: 200, copies: 2 })), '')
})

test('ring: rewinding rebuilds exactly what was seen', () => {
  const base: RingModel = { strategy: 'mod', nodes: nodes(4), vnodes: 1, copies: 1, salt: 1 }, seen: Change[] = [{ at: 0, model: base, kind: 'start', text: '' }]
  const sim = new RingSim(base), set = (at: number, kind: string, o: Partial<RingModel>) => { const model = { ...seen.at(-1)!.model, ...o }; seen.push({ at, model, kind, text: '' }); sim.setModel(model) }
  const run = (n: number) => { for (let i = 0; i < n; i++) sim.tick() }
  run(5); set(5, 'add', { nodes: nodes(5) }); run(7)
  set(12, 'remove', { nodes: nodes(4) }); set(12, 'add2', { nodes: nodes(5) }) // lost and replaced in the same instant: it comes back empty
  run(3); for (const v of [2, 9, 40]) set(15, 'vnodes', { vnodes: v, strategy: 'ring' })
  run(20)
  assert.deepEqual(replay(seen, 35).series, sim.series)
  assert.deepEqual(replay(seen, 14).series, sim.series.slice(0, 14))
})
