import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import Sequence from '@/components/protocol/Sequence'
import Transport from '@/components/simulation/Transport'
import { Segmented, ToggleField } from '@/components/simulation/Field'
import Frame from '@/components/workspace/Frame'
import Mission, { type MissionDef } from '@/components/workspace/Mission'
import type { LabProps } from '@/components/workspace/Chapter'
import { SolutionTable, Tests, Written, type Question, type Test } from '@/components/challenges/Challenge'
import { Button } from '@/components/ui/button'
import { award } from '@/lib/progress'
import { CASES, DEFAULT_CFG, MAX_LOCK, NAMES, SERVICES, act, gradeProtocol, longestLock, next, start, upcoming, verdict, type Act, type ProtocolCfg, type Service, type World } from '@/simulation/protocol'

const QUESTIONS: Question[] = [
  { kind: 'choice', ask: 'In two-phase commit, a service has voted yes and hears nothing more. Why can’t it simply cancel after a while?', options: [
    { text: 'Cancelling needs a majority of services', why: 'There is no majority vote here. One coordinator decides for everyone.' },
    { text: 'The coordinator may already have told others to commit', right: true, why: 'Its yes was a promise. Someone else may have committed because of it, so cancelling alone could split the result.' },
    { text: 'Its lock can’t be released without a restart', why: 'It could release the lock. It would be wrong to, because it doesn’t know the outcome.' }] },
  { kind: 'order', ask: 'Put a two-phase commit in order.', items: ['Coordinator asks every service to prepare', 'Services lock their data and vote', 'Coordinator writes its decision to its log', 'Coordinator tells every service the decision', 'Services apply it and release their locks'], right: 'The decision is logged before anyone hears it. That record is what makes recovery possible.', wrong: 'Think about what must already be on disk if the coordinator crashes one moment after sending its first COMMIT.' },
  { kind: 'choice', ask: 'A saga reserves stock, charges a card and dispatches a parcel. Why does the parcel go last?', options: [
    { text: 'It is the slowest step', why: 'Speed isn’t the reason. Think about what happens when a later step fails.' },
    { text: 'It can’t be undone, so nothing after it may fail', right: true, why: 'Steps before it can be undone. Once it succeeds the saga is finished, so it never needs undoing.' },
    { text: 'It needs the locks the other steps hold', why: 'A saga’s steps don’t hold locks for each other. That is the point of it.' }] },
  { kind: 'choice', ask: 'What does a saga give up compared with two-phase commit?', options: [
    { text: 'Durability: a crash can lose finished steps', why: 'Each step is a normal local commit, so it survives crashes.' },
    { text: 'Isolation: others can see a half-finished order', right: true, why: 'Stock can look reserved for an order that is about to be undone. Your design has to tolerate that.' },
    { text: 'Any guarantee about the final result', why: 'It does guarantee one: every step finished, or every finished step undone. It just gets there in stages.' }] },
]

export default function TransactionsLab({ step, go, complete }: LabProps) {
  const [cfg, setCfg] = useState<ProtocolCfg>(DEFAULT_CFG), [worlds, setWorlds] = useState<World[]>(() => [start(DEFAULT_CFG)]), [i, setI] = useState(0), [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(1)
  const [seen, setSeen] = useState<Set<string>>(new Set()), [results, setResults] = useState<Test[] | null>(null), [graded, setGraded] = useState<ProtocolCfg | null>(null), [answered, setAnswered] = useState(false), [busy, setBusy] = useState(false), hinted = useRef(false)
  const w = worlds[Math.min(i, worlds.length - 1)], v = verdict(w), quiet = upcoming(w) === Infinity
  const saw = (k: string) => setSeen(s => (s.has(k) ? s : new Set(s).add(k)))

  const begin = (c: ProtocolCfg, play = false) => { setCfg(c); setWorlds([start(c)]); setI(0); setPlaying(play) }
  const forward = () => { if (i < worlds.length - 1) return setI(i + 1); const n = next(w); if (n) { setWorlds(ws => [...ws.slice(0, i + 1), n]); setI(i + 1) } else setPlaying(false) }
  // Tampering with the past drops everything that came after it.
  const tamper = (a: Act) => { const n = act(w, a); if (n === w) return; saw(a.do); if (a.do === 'crash' || a.do === 'cut' || a.do === 'drop') award('first-fault'); setWorlds(ws => [...ws.slice(0, i + 1), n]); setI(i + 1) }
  useEffect(() => { if (!playing) return; const id = setTimeout(forward, 850 / speed); return () => clearTimeout(id) }, [playing, i, worlds, speed])
  useEffect(() => {
    setPlaying(false); setSeen(new Set())
    if (step === 3) begin(DEFAULT_CFG)
    if (step === 4) { let x = start(DEFAULT_CFG); const h = [x]; for (let k = 0; k < 3; k++) h.push((x = next(x)!)); h.push((x = act(x, { do: 'crash', actor: 'coord' }))); for (let n = next(x); n; n = next(x)) h.push((x = n)); setCfg(DEFAULT_CFG); setWorlds(h); setI(h.length - 1) }
    if (step === 1 || step === 2) begin(DEFAULT_CFG)
  }, [step])
  useEffect(() => {
    saw(v.kind + ':' + w.cfg.protocol)
    if (v.kind === 'committed' && w.cfg.protocol === 'saga' && w.notes.some(n => n.actor === 'coord' && n.text.includes('crashed'))) saw('saga-survived')
    if (v.kind === 'blocked' && SERVICES.every(s => w.actors[s].lockedAt !== null)) award('stuck')
    if (v.kind === 'inconsistent' && w.cfg.protocol === '3pc') award('split')
    if (w.actors.pay.effect > 1) award('charged-twice')
  }, [w])

  const test = async () => {
    setBusy(true)
    const all = []
    // One kind of trouble at a time, so the page stays responsive in between.
    for (const c of CASES) { await new Promise(ok => setTimeout(ok)); all.push(...gradeProtocol({ ...cfg, refuse: null }, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [c])) }
    setBusy(false)
    const r = all.map(x => ({ id: x.id, name: x.name, pass: x.pass, detail: x.why }))
    setResults(r); setGraded(cfg)
    if (r.every(x => x.pass) && !hinted.current) award('unaided')
  }
  const passed = !!results?.every(r => r.pass)
  useEffect(() => { if (passed && answered) complete(5) }, [passed, answered])

  const MISSIONS: Record<number, MissionDef> = {
    1: { title: 'Follow one order', body: <p>An order needs three services to agree: Stock, Payments and Courier. Time runs downwards. Press play, or step through one message at a time.</p>,
      tasks: [{ text: 'Run the order until everyone has committed', done: seen.has('committed:2pc') }, { text: 'Make one service refuse, and see what the others do', done: seen.has('rolled back:2pc') && cfg.refuse !== null }],
      learned: <p>One “no” is enough to cancel for everyone. The amber bars are locks: nobody else can touch that data while they last.</p> },
    2: { title: 'Compare three protocols', body: <p>Run the same order with each protocol. Count the messages, and look at how long the locks last.</p>,
      tasks: [{ text: 'Finish an order with two-phase commit', done: seen.has('committed:2pc') }, { text: 'Finish one with three-phase commit', done: seen.has('committed:3pc') }, { text: 'Finish one with a saga', done: seen.has('committed:saga') }],
      learned: <p>Three-phase commit adds a round of messages. The saga holds no locks between steps, but the order exists half-finished along the way.</p> },
    3: { title: 'Crash at the worst moment', body: <><p>Two-phase commit has one moment where a crash hurts most. Step forward until all three have voted, then crash the coordinator before it answers.</p><p>Select any message on its way to lose, delay or repeat it.</p></>,
      tasks: [{ text: 'Crash the coordinator while votes are on their way', done: seen.has('crash') }, { text: 'Leave all three services stuck holding locks', done: v.kind === 'blocked' && SERVICES.every(s => w.actors[s].lockedAt !== null) }],
      hints: ['Three steps forward delivers the three PREPARE messages.', 'After the crash, press play and let it run until nothing more happens.'],
      learned: <p>They voted yes, so they can’t cancel. They heard no decision, so they can’t commit. They wait, and so does everyone who needs that data.</p> },
    4: { title: 'Get unstuck', body: <><p>This is where you left things: three services stuck. First resolve it, then find a protocol that doesn’t get stuck at all.</p></>,
      tasks: [{ text: 'Bring the coordinator back and let it finish', done: seen.has('recover') && (v.kind === 'rolled back' || v.kind === 'committed') }, { text: 'Crash the coordinator during a saga, bring it back, and complete the order exactly once', done: seen.has('saga-survived') }],
      hints: ['The coordinator reads its log when it returns. No decision in the log means abort.', 'Switch to Saga, step forward twice, crash, bring back, then play.', 'Did a step run twice? When the coordinator returns it asks again, because it can’t know whether it was heard. Turn on “Steps remember what they did”.'],
      learned: <p>The coordinator’s log settles it. In a saga a crash only pauses the order, because every finished step is already committed. The coordinator asks again when it returns, so each step has to recognise a repeat.</p> },
    5: { title: 'Design a checkout', body: <><p>The courier is another company. Messages get lost or repeated, and your coordinator may be away for 40 units of time.</p><p>Every order must end all-or-nothing, and no lock may last longer than {MAX_LOCK} units. Set it up below, then test it.</p></>,
      extra: <Tests run={test} results={results} busy={busy} stale={graded !== cfg} />, tasks: [],
      hints: ['Any protocol that waits for a decision while holding locks breaks the lock limit when the coordinator is away.', 'In a saga, put the step you can’t undo last, and give the others an undo.', 'Repeated messages repeat the work unless each step remembers what it has done.'] },
  }
  const def = MISSIONS[step]
  if (!def) return null
  const saga = cfg.protocol === 'saga', set = (o: Partial<ProtocolCfg>) => begin({ ...cfg, ...o })
  const swap = (a: number, d: number) => { const s = [...cfg.steps], b = a + d; if (b < 0 || b > 2) return; [s[a], s[b]] = [s[b], s[a]]; set({ steps: s }) }
  const UNDO: Record<Service, string> = { stock: 'Put the item back', pay: 'Refund the card', ship: 'Can’t be undone' }
  return (
    <Frame
      stage={<div className="absolute inset-0"><Sequence w={w} onAct={tamper} /></div>}
      transport={<Transport t={w.t} horizon={worlds.at(-1)!.t} playing={playing} step={0.1} digits={1} unit="u" speed={speed} speeds={[0.5, 1, 2, 5]} onSpeed={setSpeed}
        onPlay={() => { if (quiet && i === worlds.length - 1 && !playing) begin(cfg, true); else setPlaying(p => !p) }} onStep={d => { setPlaying(false); if (d > 0) forward(); else setI(Math.max(0, i - 1)) }} onReset={() => begin(cfg)}
        onSeek={t => { setPlaying(false); let k = worlds.length - 1; while (k > 0 && worlds[k].t > t) k--; setI(k) }}
        marks={worlds.at(-1)!.notes.filter(n => n.tone !== 'info').map(n => ({ t: n.t, tone: n.tone, text: n.text }))} note={quiet ? `Finished. ${v.text}.` : undefined} />}
      dock={
        <div className="grid h-full gap-x-8 gap-y-3 overflow-y-auto px-5 py-3 text-sm md:grid-cols-[1.3fr_1fr]">
          <section className="flex min-h-0 flex-col" aria-label="What happened"><h3 className="font-semibold">What happened</h3>
            <ol className="mt-1.5 min-h-0 flex-1 overflow-y-auto">{[...w.notes].reverse().map((n, k) => <li key={w.notes.length - k} className="flex items-baseline gap-2.5 py-0.5"><span className="w-10 shrink-0 text-right font-mono text-[0.8125rem] tabular-nums text-muted-foreground">{n.t.toFixed(1)}</span><span className={`size-2 shrink-0 self-center rounded-full ${{ bad: 'bg-bad', warn: 'bg-warn', ok: 'bg-ok', info: 'bg-edge' }[n.tone]}`} aria-hidden /><span><span className="text-muted-foreground">{NAMES[n.actor]}</span> {n.text}</span></li>)}</ol></section>
          <section aria-label="Written to disk"><h3 className="font-semibold">Written to disk <span className="font-normal text-muted-foreground">(survives a crash)</span></h3>
            <dl className="mt-1.5 space-y-1">{(['coord', ...SERVICES] as const).map(a => <div key={a} className="grid grid-cols-[5.5rem_1fr] gap-2"><dt className="text-muted-foreground">{NAMES[a]}</dt><dd className="font-mono text-[0.8125rem]">{w.actors[a].log.join(' → ') || '–'}</dd></div>)}</dl>
            <dl className="mt-3 flex gap-7 border-t pt-2.5">{[['Messages', w.msgs.length], ['Longest lock', longestLock(w).toFixed(1) + ' u'], ['Result', v.kind]].map(([k, x]) => <div key={k}><dt className="text-[0.8125rem] text-muted-foreground">{k}</dt><dd className={`font-medium tabular-nums ${k === 'Result' ? { committed: 'text-ok', blocked: 'text-bad', inconsistent: 'text-bad', repeated: 'text-bad', 'rolled back': 'text-warn', running: '' }[v.kind] : ''}`}>{x}</dd></div>)}</dl></section>
        </div>}
      side={<><Mission step={step} def={{ ...def, onHint: () => { if (step === 5) hinted.current = true } }} go={go} complete={complete} />
        <section className="space-y-5 border-t p-5" aria-label="Settings">
          <Segmented label="Protocol" value={cfg.protocol} onChange={protocol => set({ protocol })} options={[{ value: '2pc', label: 'Two-phase' }, { value: '3pc', label: 'Three-phase' }, { value: 'saga', label: 'Saga' }]} />
          <label className="block text-sm">Who refuses?<select className="mt-1.5 h-8 w-full rounded-md border bg-card px-2" value={cfg.refuse ?? ''} onChange={e => set({ refuse: (e.target.value || null) as Service | null })}><option value="">Nobody</option>{SERVICES.map(s => <option key={s} value={s}>{NAMES[s]}</option>)}</select></label>
          {saga && <div className="rise space-y-4">
            <div className="text-sm"><p className="mb-1">Order of steps, and what undoes them</p>
              <ol>{cfg.steps.map((s, k) => <li key={s.actor} className="flex items-center gap-1 border-b py-1.5"><span className="flex-1"><span className="font-medium">{k + 1}. {NAMES[s.actor]}</span><label className={`mt-0.5 flex items-center gap-1.5 text-[0.8125rem] ${s.actor === 'ship' ? 'text-muted-foreground' : ''}`}><input type="checkbox" className="accent-[var(--tint)]" disabled={s.actor === 'ship'} checked={s.undo && s.actor !== 'ship'} onChange={e => set({ steps: cfg.steps.map(x => (x === s ? { ...x, undo: e.target.checked } : x)) })} />{UNDO[s.actor]}</label></span>
                <Button size="icon-xs" variant="ghost" aria-label={`Move ${NAMES[s.actor]} earlier`} disabled={!k} onClick={() => swap(k, -1)}><ArrowUp /></Button><Button size="icon-xs" variant="ghost" aria-label={`Move ${NAMES[s.actor]} later`} disabled={k === 2} onClick={() => swap(k, 1)}><ArrowDown /></Button></li>)}</ol></div>
            <ToggleField label="Steps remember what they did" note="A repeated request gets the same answer, without repeating the work" value={cfg.idempotent} onChange={idempotent => set({ idempotent })} />
          </div>}
        </section></>}
      below={step === 5 && <Written slug="distributed-transactions" questions={QUESTIONS} onAll={() => setAnswered(true)}
        model={<p>We use a saga run by a coordinator with a durable log: reserve stock, charge the card, then dispatch the parcel. Stock and payment have an undo. Dispatch doesn’t, so it goes last. Each step remembers the order it handled, so retries are safe. We turned down two-phase commit because a coordinator outage would leave stock locked, and because the courier is another company that won’t hold locks for us. We turned down three-phase commit because it can split when messages are lost. The price: for a short time an order is half-finished and visible, so the app shows “confirming” rather than “confirmed”.</p>}
        checklist={['Say what happens when the coordinator disappears halfway?', 'Explain why the steps are in that order?', 'Cover repeated messages?', 'Say what users may see while an order is half-finished?']}
        solution={<SolutionTable head={['Design', 'Coordinator away', 'Lost messages', 'Longest lock', 'Half-finished state visible']} rows={[['Two-phase commit', 'Everyone waits', 'Resolved by retrying', 'Until it returns', 'No'], ['Three-phase commit', 'Services decide alone', 'Can split the result', 'Bounded', 'No'], [<strong key="s">Saga, remembered steps</strong>, 'Pauses, then continues', 'Retried safely', 'None across steps', 'Yes, briefly']]} />} />}
    />
  )
}
