import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_CFG, act, gradeProtocol, next, runProtocol, start, verdict, CASES, type ProtocolCfg, type World } from './protocol.ts'

const seeds = Array.from({ length: 20 }, (_, i) => i + 1)
const finish = (w: World) => { for (let n: World | null = w; n; n = next(n)) w = n; return w }
const cfg = (o: Partial<ProtocolCfg> = {}): ProtocolCfg => ({ ...DEFAULT_CFG, ...o })
const goodSaga = cfg({ protocol: 'saga', idempotent: true, steps: [{ actor: 'stock', undo: true }, { actor: 'pay', undo: true }, { actor: 'ship', undo: false }] })

test('protocols: calm runs commit and a refusal rolls back', () => {
  for (const c of [cfg(), cfg({ protocol: '3pc' }), goodSaga]) {
    assert.equal(verdict(finish(start(c))).kind, 'committed', c.protocol)
    assert.equal(verdict(finish(start({ ...c, refuse: 'pay' }))).kind, 'rolled back', c.protocol)
  }
})
test('2PC: a coordinator crash after voting blocks everyone until it returns', () => {
  let w = start(cfg())
  for (let i = 0; i < 3; i++) w = next(w)!
  w = finish(act(w, { do: 'crash', actor: 'coord' }))
  assert.equal(verdict(w).kind, 'blocked')
  w = finish(act(w, { do: 'recover', actor: 'coord' }))
  assert.equal(verdict(w).kind, 'rolled back')
})
test('3PC: survives that crash, but a lost message plus a crash splits it', () => {
  let w = start(cfg({ protocol: '3pc' }))
  for (let i = 0; i < 3; i++) w = next(w)!
  assert.equal(verdict(finish(act(w, { do: 'crash', actor: 'coord' }))).kind, 'rolled back')
  while (!w.msgs.some(m => m.type === 'PRE-COMMIT')) w = next(w)!
  w = act(w, { do: 'drop', msg: w.msgs.find(m => m.type === 'PRE-COMMIT')!.id })
  assert.equal(verdict(finish(act(w, { do: 'crash', actor: 'coord' }))).kind, 'inconsistent')
})
test('saga: a duplicate charges twice unless steps are idempotent', () => {
  const run = (idempotent: boolean) => { let w = start({ ...goodSaga, idempotent }); while (!w.msgs.some(m => m.type === 'DO' && m.to === 'pay')) w = next(w)!; return verdict(finish(act(w, { do: 'duplicate', msg: w.msgs.find(m => m.type === 'DO' && m.to === 'pay')!.id }))).kind }
  assert.deepEqual([run(false), run(true)], ['repeated', 'committed'])
})
test('distributed transactions: only the well-ordered idempotent saga passes everything', () => {
  const fails = (c: ProtocolCfg) => gradeProtocol(c, seeds).filter(r => !r.pass).map(r => r.id).join()
  assert.equal(fails(goodSaga), '')
  assert.match(fails(cfg()), /crash/)
  assert.match(fails(cfg({ protocol: '3pc' })), /net|all/)
  assert.match(fails({ ...goodSaga, idempotent: false }), /net/)
  assert.match(fails({ ...goodSaga, steps: [goodSaga.steps[2], goodSaga.steps[1], goodSaga.steps[0]] }), /refuse/)
  assert.match(fails({ ...goodSaga, steps: goodSaga.steps.map(s => ({ ...s, undo: false })) }), /refuse/)
  assert.ok(CASES.every(c => seeds.every(s => runProtocol(goodSaga, c, s).n < 2000)))
})
