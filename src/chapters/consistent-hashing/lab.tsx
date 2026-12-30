import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Search, X } from 'lucide-react'
import HashRing, { toneOf } from '@/components/structure/HashRing'
import Transport from '@/components/simulation/Transport'
import LineChart from '@/components/simulation/LineChart'
import { NumberField, Segmented } from '@/components/simulation/Field'
import Frame from '@/components/workspace/Frame'
import Mission, { type MissionDef } from '@/components/workspace/Mission'
import type { LabProps } from '@/components/workspace/Chapter'
import { SolutionTable, Tests, Written, type Question, type Test } from '@/components/challenges/Challenge'
import { Button } from '@/components/ui/button'
import { award } from '@/lib/progress'
import { DB_LIMIT, KEYS, RingSim, diff, gradeRing, hash, imbalance, nodes, place, replay, type Change, type RingModel } from '@/simulation/ring'

const SALT = 1, SALTS = Array.from({ length: 20 }, (_, i) => i + 1)
const model = (strategy: RingModel['strategy'], n: number): RingModel => ({ strategy, nodes: nodes(n), vnodes: 1, copies: 1, salt: SALT })
const SETUP: Record<number, RingModel> = { 1: model('ring', 3), 2: model('ring', 4), 3: model('mod', 4), 4: model('mod', 4), 5: model('mod', 4) }

const QUESTIONS: Question[] = [
  { kind: 'number', ask: 'Nine caches use hash % 9. You add a tenth. What share of keys now belongs to a different cache?', unit: '% of keys', answer: 90, within: 1.5, right: 'A key stays only if hash % 9 and hash % 10 agree. That happens for 9 hashes in every 90, so 90% move.', wrong: 'Count the hashes from 0 to 89 where % 9 and % 10 give the same answer. Those are the keys that stay.' },
  { kind: 'number', ask: 'Now the same nine caches sit on a ring with many positions each. You add a tenth. About what share moves?', unit: '% of keys', answer: 10, within: 1.5, right: 'The new cache needs its fair share, a tenth, and nothing else has to move.', wrong: 'Only the keys the new cache takes over have to move. What is its fair share, out of ten?' },
  { kind: 'choice', ask: 'One product page gets 30% of all reads, so one cache is far too busy. What helps?', options: [
    { text: 'Give every cache more positions', why: 'That evens out how many keys each cache has. This is one key, and it still has one owner.' },
    { text: 'Switch to a better hash function', why: 'The key would land somewhere else, and that cache would be too busy instead.' },
    { text: 'Keep copies of that key on several caches and read from any of them', right: true, why: 'The requests for one key only spread out if more than one machine can answer them.' }] },
  { kind: 'choice', ask: 'Every cache has one position on the ring. Cache B dies. Where do its keys go?', options: [
    { text: 'All to the next cache clockwise', right: true, why: 'One neighbour takes the lot, on top of its own load. With many positions, B’s keys have many different next neighbours.' },
    { text: 'Evenly to all the others', why: 'That is what many positions per cache gives you. With one position there is only one next neighbour.' },
    { text: 'Nowhere, until B returns', why: 'The rule still works without B: the next cache clockwise is simply further away.' }] },
]

export default function RingLab({ step, go, complete }: LabProps) {
  const [changes, setChanges] = useState<Change[]>([{ at: 0, model: SETUP[1], kind: 'start', text: '' }]), [tick, setTick] = useState(0), [horizon, setHorizon] = useState(0), [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(1)
  const sim = useRef<RingSim>(null), [key, setKey] = useState('user:42'), [probe, setProbe] = useState<number | null>(null)
  const [seen, setSeen] = useState<Set<string>>(new Set()), [results, setResults] = useState<Test[] | null>(null), [graded, setGraded] = useState<RingModel | null>(null), [answered, setAnswered] = useState(false), hinted = useRef(false)
  sim.current ??= new RingSim(SETUP[1])
  const saw = (k: string) => setSeen(s => (s.has(k) ? s : new Set(s).add(k)))

  const past = changes.filter(c => c.at <= tick), last = past.at(-1)!, m = last.model
  // Dragging makes many small changes. Compare with how things stood before the drag began.
  const before = past.findLast(c => c.kind !== last.kind) ?? past[0]
  const now = useMemo(() => place(m), [m]), gone = useMemo(() => (last.kind === 'start' ? new Set<number>() : diff(place(before.model), now)), [before, now])
  const share = gone.size / KEYS, series = sim.current.series, peak = Math.max(0, ...series.slice(last.at).map(p => p.db)), since = tick - last.at, skew = imbalance(now), n = m.nodes.length

  const begin = (x: RingModel) => { sim.current = new RingSim(x); setChanges([{ at: 0, model: x, kind: 'start', text: '' }]); setTick(0); setHorizon(0); setPlaying(false) }
  const advance = (k: number) => { const to = tick + k; if (to <= horizon) return seek(to); for (let i = 0; i < k; i++) sim.current!.tick(); if (tick < horizon) setChanges(past); setTick(to); setHorizon(to) }
  const seek = (to: number) => { sim.current = replay(changes, to); setTick(to) }
  const commit = (o: Partial<RingModel>, kind: string, text: string) => {
    const x = { ...m, ...o }
    if (tick < horizon) { sim.current = replay(past, tick); setHorizon(tick) }
    sim.current!.setModel(x); setChanges([...past, { at: tick, model: x, kind, text }])
  }
  useEffect(() => { if (!playing) return; const id = setTimeout(() => advance(speed), 100); return () => clearTimeout(id) }, [playing, tick, changes, speed])
  useEffect(() => { if (!SETUP[step]) return; begin(SETUP[step]); setSeen(new Set()); setProbe(null) }, [step])

  const add = () => { const x = nodes(8).find(c => !m.nodes.some(o => o.id === c.id)); if (x) commit({ nodes: [...m.nodes, x] }, 'add-' + x.id + changes.length, `Cache ${x.name} joined`) }
  const remove = (id: string) => { const x = m.nodes.find(c => c.id === id)!; award('first-fault'); commit({ nodes: m.nodes.filter(c => c !== x) }, 'remove-' + id + changes.length, `Cache ${x.name} was lost`) }
  const look = (k = key) => { if (!k.trim()) return; setKey(k); setProbe(hash(k, SALT)) }

  const did = (k: string) => last.kind.startsWith(k), ring = m.strategy === 'ring'
  useEffect(() => {
    if (probe !== null) saw('probe')
    if (did('shift') && Math.max(...Object.values(now.load)) <= KEYS * 0.45) saw('balanced')
    if (did('add') && ring && since >= 5) saw('ring-add')
    if (ring && m.vnodes > 1 && n > 2 && skew <= 1.35) saw('smooth')
    if (did('remove') && ring && m.vnodes === 1 && since >= 5) saw('neighbour')
    if (share > 0.5 && peak > DB_LIMIT && (did('add') || did('remove'))) { saw('flood'); award('stampede') }
    if (did('add') && ring && share <= 0.3 && n > 2 && since >= 5) saw('calm-add')
    if (did('remove') && n > 1 && since >= 10 && peak <= DB_LIMIT) saw('calm-loss')
    if (ring && n > 2 && Object.values(now.load).every(v => Math.abs(v / (KEYS / n) - 1) <= 0.15)) award('smooth')
  }, [tick, changes, probe])

  const test = () => {
    const r = gradeRing(m, SALTS).map(c => ({ id: c.id, name: c.name, pass: c.pass, detail: `${c.got}, ${c.want}` }))
    setResults(r); setGraded(m)
    if (r.every(c => c.pass) && !hinted.current) award('unaided')
  }
  const passed = !!results?.every(r => r.pass)
  useEffect(() => { if (passed && answered) complete(5) }, [passed, answered])

  const MISSIONS: Record<number, MissionDef> = {
    1: { title: 'Find a key’s home', body: <p>Three caches sit on a ring with 2,000 keys. A key belongs to the first cache clockwise from it.</p>,
      tasks: [{ text: 'Look up a key and follow it round to its cache', done: seen.has('probe') }, { text: 'Drag the caches until none of them holds more than 45% of the keys', done: seen.has('balanced') }],
      hints: ['A cache owns the stretch that leads up to it. Cache B is too busy because the gap before it is huge.', 'Drag A or C into the middle of that gap. With the keyboard, focus a cache and use the arrow keys.'],
      learned: <p>Where a cache sits decides how much it carries. Doing this by hand for a hundred caches would be hopeless, so next you’ll let numbers do it.</p> },
    2: { title: 'Grow the ring under load', body: <p>Now 2,000 reads a second are arriving. Each one goes to its key’s cache. If that cache doesn’t have it, the database has to answer.</p>,
      tasks: [{ text: 'Press play, then add a cache and watch where its keys come from', done: seen.has('ring-add') && horizon > 0 }, { text: 'Raise the positions per cache until no cache has over 1.35× its fair share', done: seen.has('smooth') }],
      hints: ['The bright keys are the ones that changed cache. With one position each, they all come from one neighbour.', 'Try 20 positions, then 100. Watch the shares even out.'],
      learned: <p>More positions means smaller stretches, and small stretches average out. The gain shrinks as you go: 200 is only a little better than 100.</p> },
    3: { title: 'Cause a stampede', body: <p>This cluster uses <code className="font-mono text-[0.875em]">hash % 4</code>. It’s perfectly even and everything is a hit. The database can answer {DB_LIMIT} reads a second.</p>,
      tasks: [{ text: 'Press play and add one cache. Push the database over its limit', done: seen.has('flood') }, { text: 'Switch to a ring with one position each, then lose a cache and see who inherits its keys', done: seen.has('neighbour') }],
      hints: ['Adding a machine to help is what sets it off. No fault needed.', 'Use “Placement” to switch to the ring, then the × beside a cache. Keep the clock running.'],
      learned: <p>You added capacity and caused an outage. This simulated database keeps its speed while it is flooded. A real one would slow down, and the flood would last longer.</p> },
    4: { title: 'Make change boring', body: <p>Same cluster, same traffic. Change the design so that growing and losing a machine both go unnoticed.</p>,
      tasks: [{ text: 'Add a cache and move at most 30% of the keys', done: seen.has('calm-add') }, { text: `Lose a cache and keep the database under ${DB_LIMIT} reads a second`, done: seen.has('calm-loss') }],
      hints: ['First fix the placement: which one moves the fewest keys?', 'Even on a good ring, losing one cache of four sends a quarter of the reads to the database: about 500 a second.', 'The cache that inherits a key would need to have it already.'],
      learned: <p>The ring keeps the move small. The second copy means the heir already has the data. Changing the placement itself still moves nearly everything, so choose it before you launch.</p> },
    5: { title: 'Design the cluster', body: <p>Build a cache cluster that can grow, and can lose any one machine, without troubling the database. Your design is tested on 20 different sets of keys, not just the one you can see.</p>,
      extra: <Tests run={test} results={results} busy={false} stale={graded !== m} />, tasks: [],
      hints: ['“% N” fails the first test whatever else you do.', 'If the spread test fails on some sets of keys, use more positions. Stay under 1,000 in total.', 'Two copies protect the database when a cache dies.'] },
  }
  const def = MISSIONS[step]
  if (!def) return null
  const note = last.kind === 'start' ? undefined : `${last.text}: ${gone.size ? `${Math.round(share * 100) || 'under 1'}% of keys changed cache` : 'no key changed cache'}${peak > DB_LIMIT ? `, and the database reached ${peak.toLocaleString('en')} reads/s` : ''}.`
  return (
    <Frame
      stage={<div className="absolute inset-0 flex flex-col">
        <div className="flex flex-wrap items-center gap-2 px-3 pt-3">
          <form className="flex items-center gap-1.5" onSubmit={e => { e.preventDefault(); look() }}>
            <input value={key} onChange={e => setKey(e.target.value)} aria-label="Key to look up" className="h-8 w-32 rounded-md border bg-card px-2.5 font-mono text-[0.8125rem]" />
            <Button size="sm" variant="secondary" type="submit"><Search /> Look up</Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => look('user:' + Math.floor(Math.random() * 9999))}>Random key</Button>
          </form>
          <Button size="sm" className="ml-auto" disabled={n >= 8} onClick={add}><Plus /> Add a cache</Button>
        </div>
        <div className="min-h-0 flex-1 p-1 [container-type:size]"><HashRing place={now} probe={probe} changed={last.kind !== 'start' && since <= 30 && gone.size ? gone : undefined} label={ring ? 'Hash ring' : 'Placement by remainder'}
          onShift={ring && m.vnodes === 1 ? (id, shift) => commit({ nodes: m.nodes.map(c => (c.id === id ? { ...c, shift } : c)) }, 'shift-' + id, `Cache ${m.nodes.find(c => c.id === id)!.name} moved`) : undefined} /></div>
      </div>}
      transport={<Transport t={tick / 10} horizon={horizon / 10} playing={playing} step={0.1} digits={1} speed={speed} speeds={[1, 2, 5]} onSpeed={setSpeed} onPlay={() => setPlaying(p => !p)}
        onStep={d => { setPlaying(false); if (d > 0) advance(1); else seek(Math.max(0, tick - 1)) }} onReset={() => begin(SETUP[step])} onSeek={t => { setPlaying(false); seek(Math.round(t * 10)) }}
        marks={changes.slice(1).map(c => ({ t: c.at / 10, tone: c.kind.startsWith('remove') ? 'bad' as const : 'info' as const, text: c.text }))} note={note} />}
      dock={
        <div className="grid h-full gap-x-7 gap-y-4 overflow-y-auto px-5 py-3 max-md:auto-rows-[8rem] md:grid-cols-[1fr_1fr_15rem]">
          <LineChart title="Reads reaching the database" unit="/s" data={series} now={tick / 10} floor={500} limit={{ value: DB_LIMIT, label: `Limit ${DB_LIMIT}` }} series={[{ key: 'db', name: 'Reads', color: 'var(--series-1)' }]} />
          <LineChart title="Answered by a cache" unit="%" data={series} now={tick / 10} floor={100} series={[{ key: 'hit', name: 'Hits', color: 'var(--series-1)' }]} />
          <section className="text-[0.8125rem]" aria-label="Keys per cache"><h3 className="flex justify-between font-medium">Keys per cache <span className={`font-mono font-normal tabular-nums ${skew > 1.35 ? 'text-bad' : ''}`}>{n ? `${skew.toFixed(2)}× at most` : ''}</span></h3>
            <ul className="relative mt-2 space-y-1">{m.nodes.map(c => { const v = now.load[c.id]; return (
              <li key={c.id} className="grid grid-cols-[1rem_1fr_2.5rem] items-center gap-2"><span className="font-medium">{c.name}</span><span className="h-2.5"><span className="block h-full min-w-px origin-left rounded-r-[3px] transition-[width] duration-300" style={{ width: `${(v / Math.max(...Object.values(now.load), 1)) * 100}%`, background: toneOf(c.id) }} /></span><span className="text-right font-mono tabular-nums">{((v / KEYS) * 100).toFixed(v < KEYS / 10 ? 1 : 0)}%</span></li>) })}</ul></section>
        </div>}
      side={<><Mission step={step} def={{ ...def, onHint: () => { if (step === 5) hinted.current = true } }} go={go} complete={complete} />
        <section className="space-y-5 border-t p-5" aria-label="Settings">
          <Segmented label="Placement" value={m.strategy} onChange={strategy => commit({ strategy }, 'strategy' + changes.length, strategy === 'ring' ? 'Switched to a ring' : `Switched to hash % ${n}`)} options={[{ value: 'mod', label: 'hash % N' }, { value: 'ring', label: 'Hash ring' }]} />
          {ring && <NumberField label="Positions per cache" value={m.vnodes} min={1} max={300} onChange={vnodes => vnodes !== m.vnodes && commit({ vnodes }, 'vnodes', `${vnodes} ${vnodes === 1 ? 'position' : 'positions'} per cache`)} />}
          <Segmented label="Copies of each key" value={String(m.copies)} onChange={c => commit({ copies: +c }, 'copies' + changes.length, `${c} ${c === '1' ? 'copy' : 'copies'} of each key`)} options={['1', '2', '3'].map(value => ({ value, label: value }))} />
          <div className="text-sm"><p className="mb-1">Caches</p><ul>{m.nodes.map(c => <li key={c.id} className="flex items-center gap-2.5 border-b py-1"><span className="size-2.5 rounded-full" style={{ background: toneOf(c.id) }} aria-hidden /><span className="flex-1">Cache {c.name}</span><Button size="icon-xs" variant="ghost" aria-label={`Lose cache ${c.name}`} disabled={n === 1} onClick={() => remove(c.id)}><X /></Button></li>)}</ul></div>
        </section></>}
      below={step === 5 && <Written slug="consistent-hashing" questions={QUESTIONS} onAll={() => setAnswered(true)}
        model={<p>We place keys on a hash ring with 200 positions per cache and keep two copies of each key. Adding a cache moves about a fifth of the keys instead of four fifths. When a cache dies, its keys scatter over the others, which already hold the second copy, so the database sees no jump. We turned down “hash % N” because every change in size empties most of the cache. We turned down a single position per cache because one neighbour would inherit everything. The price is double the memory, a table of 800 positions in every client, and writes that must reach two caches. It doesn’t help with a single very popular key, so we handle that separately.</p>}
        checklist={['Say how many keys move when the cluster grows?', 'Say where a dead cache’s keys go?', 'Explain what protects the database?', 'Name the price in memory and writes?']}
        solution={<SolutionTable head={['Four caches, worst of 20 key sets', 'Keys moved by a fifth', 'Busiest cache', 'Database after a loss']} rows={[['hash % N', '81%', '1.08× fair share', '1,530 reads/s'], ['Ring, 1 position', '74%', '3.12×', '1,450 reads/s'], ['Ring, 200 positions', '23%', '1.24×', '660 reads/s'], [<strong key="s">Ring, 200 positions, 2 copies</strong>, '23%', '1.24×', 'No extra reads']]} />} />}
    />
  )
}
