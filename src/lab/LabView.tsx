import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { RotateCcw, Undo2, WandSparkles } from 'lucide-react'
import SceneView from '@/scene/SceneView'
import Transport from '@/components/simulation/Transport'
import LineChart from '@/components/simulation/LineChart'
import { NumberField, Segmented, ToggleField } from '@/components/simulation/Field'
import Frame from '@/components/workspace/Frame'
import Mission, { type MissionDef } from '@/components/workspace/Mission'
import type { LabProps } from '@/components/workspace/Chapter'
import { SolutionTable, Tests, Written, type Test } from '@/components/challenges/Challenge'
import { Button } from '@/components/ui/button'
import { award } from '@/lib/progress'
import { Run, type Cfg, type Lab, type Move } from './kit'

const KEYS = ['explore', 'simulate', 'break', 'fix'] as const
const TONE = { plain: '', dim: 'text-muted-foreground', info: 'text-link', ok: 'text-ok', warn: 'text-warn', bad: 'text-bad' }
const tick = (ms: number) => new Promise(ok => setTimeout(ok, ms))

/** Every chapter built with the kit runs here. The chapter supplies the system; this supplies the workspace. */
export default function LabView<S, C extends Cfg>({ lab, slug, step, go, complete }: LabProps & { lab: Lab<S, C>; slug: string }) {
  const setup = step === 5 ? { cfg: lab.prove.start } : step ? lab.missions[KEYS[step - 1]].setup : {}
  const [run, setRun] = useState(() => new Run(lab, setup)), [, paint] = useReducer((n: number) => n + 1, 0)
  const [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(1), [showing, setShowing] = useState(false), demo = useRef(0)
  const [results, setResults] = useState<Test[] | null>(null), [graded, setGraded] = useState<C | null>(null), [busy, setBusy] = useState(false), [answered, setAnswered] = useState(false), hinted = useRef(false)
  const f = run.now, unit = lab.unit ?? 's', dt = lab.dt ?? 1, digits = dt < 1 ? 1 : 0
  const restart = () => { demo.current++; setShowing(false); setPlaying(false); setRun(new Run(lab, setup)) }
  useEffect(() => { if (step) restart() }, [step])
  useEffect(() => { if (!playing) return; if (run.full && run.i >= run.frames.length - 1) return setPlaying(false); const id = setTimeout(() => { run.tick(); paint() }, (lab.ms ?? 260) / speed); return () => clearTimeout(id) })
  useEffect(() => { const h = () => document.hidden && setPlaying(false); document.addEventListener('visibilitychange', h); return () => { demo.current++; document.removeEventListener('visibilitychange', h) } }, [])

  const act = (id: string) => { if (!run.act(id)) return; if (lab.actions?.find(a => a.id === id.split(':')[0])?.tone === 'bad') award('first-fault'); paint() }
  const set = (patch: Partial<C>) => { run.set(patch); paint() }
  // Plays the worked solution back at a pace people can follow.
  const show = async (moves: Move[]) => {
    restart(); const mine = ++demo.current; setShowing(true); hinted.current = true
    const r = new Run(lab, setup); setRun(r); await tick(500)
    for (const m of moves) for (let k = 0; k < (m[0] === 'wait' ? m[1] : 1); k++) { if (demo.current !== mine) return; r.move(m[0] === 'wait' ? ['wait', 1] : m); paint(); await tick(m[0] === 'wait' ? Math.max(24, Math.min(180, 4000 / m[1])) : 900) }
    if (demo.current === mine) setShowing(false)
  }
  const test = async () => {
    setBusy(true); await tick(30)
    const r = lab.prove.checks(f.c).map((c, i) => ({ id: String(i), name: c.name, pass: c.pass, detail: `${c.got}. Needed: ${c.want}.` }))
    setResults(r); setGraded(f.c); setBusy(false)
    if (r.every(x => x.pass) && !hinted.current) award('unaided')
  }
  const passed = !!results?.every(r => r.pass)
  useEffect(() => { if (passed && answered) complete(5) }, [passed, answered])

  const series = useMemo(() => (lab.charts ?? []).map(c => { const out: ({ t: number } & Record<string, number>)[] = []; for (const x of run.frames) { const o: any = { t: x.t }; c.series.forEach((s, i) => (o['v' + i] = s.get(x.s, x.c))); if (out.at(-1)?.t === x.t) out[out.length - 1] = o; else out.push(o) } return out }), [run, run.frames, run.frames.length])
  if (!step) return null
  const h = run.history(), scene = lab.view(f.s, f.c, f.t), m = step < 5 ? lab.missions[KEYS[step - 1]] : null
  const def: MissionDef = m
    ? { title: m.title, body: <Say t={m.say} />, tasks: m.tasks.map(t => ({ text: t.text, done: t.done(h) })), hints: m.hints, learned: <Say t={m.learned} />, onHint: () => {}, extra: showing ? <p className="rise mt-4 text-sm text-link" role="status">Showing one way to do it. Any click takes over.</p> : null }
    : { title: lab.prove.title, body: <Say t={lab.prove.say} />, tasks: [], hints: lab.prove.hints, onHint: () => { hinted.current = true }, extra: <Tests run={test} results={results} busy={busy} stale={graded !== f.c} /> }
  const controls = lab.controls.filter(c => !c.when || c.when(f.c, f.s)), actions = (lab.actions ?? []).filter(a => !a.hidden), reads = lab.readouts(f.s, f.c)
  const charts = lab.charts ?? [], span = 60 * dt
  return (
    <Frame short={!lab.charts?.length}
      stage={<div className="more absolute inset-0 overflow-x-auto p-2 sm:p-4"><div className="mx-auto h-full min-w-[34rem] max-w-[75rem]"><SceneView scene={scene} onAct={act} /></div></div>}
      transport={lab.still
        ? <div className="flex min-h-12 items-center gap-1 px-3 py-1.5"><Button size="sm" variant="ghost" disabled={!run.i} onClick={() => { award('time-travel'); run.i--; paint() }}><Undo2 /> Undo</Button><Button size="sm" variant="ghost" onClick={restart}><RotateCcw /> Start again</Button><p className="ml-2 min-w-0 flex-1 text-[0.9375rem]" aria-live="polite">{lab.say(f.s, f.c)}</p></div>
        : <Transport t={f.t} horizon={run.frames.at(-1)!.t} playing={playing} step={dt} digits={digits} unit={unit} speed={speed} speeds={[0.5, 1, 2, 5, 10]} onSpeed={setSpeed}
          onPlay={() => setPlaying(p => !p)} onStep={d => { setPlaying(false); if (d > 0) run.tick(); else run.i = Math.max(0, run.i - 1); paint() }} onReset={restart} onSeek={t => { setPlaying(false); run.seek(t + dt / 2); paint() }} marks={run.log} note={lab.say(f.s, f.c)} />}
      dock={
        <div className={`grid h-full gap-x-8 gap-y-4 overflow-y-auto px-5 py-3 max-md:auto-rows-min ${charts.length ? 'md:grid-cols-[repeat(var(--n),minmax(0,1fr))_15rem]' : ''}`} style={{ '--n': charts.length } as React.CSSProperties}>
          {charts.map((c, i) => <div key={c.title} className="grid min-h-32"><LineChart title={c.title} unit={c.unit ?? ''} data={series[i]} now={f.t} floor={c.floor} limit={c.limit} span={span} tu={unit} marks={run.log} series={c.series.map((s, k) => ({ key: 'v' + k, name: s.name, color: k ? 'var(--series-2)' : 'var(--series-1)' }))} /></div>)}
          <dl className={charts.length ? 'text-sm' : 'grid content-start gap-x-10 gap-y-4 sm:grid-cols-3 xl:grid-cols-4'} aria-label="Right now">{reads.map(r => charts.length
            ? <div key={r.name} className="flex justify-between gap-3 border-b py-1.5 last:border-0"><dt className="text-muted-foreground">{r.name}</dt><dd className={`text-right font-medium tabular-nums ${TONE[r.tone ?? 'plain']}`}>{r.value}</dd></div>
            : <div key={r.name}><dt className="text-sm text-muted-foreground">{r.name}</dt><dd className={`text-lg font-semibold tabular-nums tracking-[-0.01em] ${TONE[r.tone ?? 'plain']}`}>{r.value}</dd></div>)}</dl>
        </div>}
      side={<><Mission step={step} def={{ ...def, more: m && !showing ? <Button size="sm" variant="ghost" onClick={() => show(m.solve)}><WandSparkles /> Show me</Button> : null }} go={go} complete={showing ? () => {} : complete} />
        <section className="space-y-5 border-t p-5" aria-label="Settings" onPointerDown={() => { if (showing) { demo.current++; setShowing(false) } }}>
          {actions.length > 0 && <div className="grid grid-cols-2 gap-2">{actions.map(a => <Button key={a.id} size="sm" variant="secondary" className={`h-auto min-h-8 whitespace-normal py-1.5 leading-tight ${a.tone === 'bad' ? 'text-destructive' : ''}`} disabled={!!a.when && !a.when(f.s, f.c)} onClick={() => act(a.id)}>{a.label}</Button>)}</div>}
          {controls.map(c => { const v = f.c[c.id]; return <div key={c.id}>
            {c.kind === 'number' ? <NumberField label={c.label} unit={c.unit} min={c.min} max={c.max} step={c.step} value={+v} onChange={n => n !== v && set({ [c.id]: n } as Partial<C>)} />
              : c.kind === 'toggle' ? <ToggleField label={c.label} note={c.note} value={!!v} onChange={b => set({ [c.id]: b } as Partial<C>)} />
              : c.options.length > 3 || c.options.some(o => o.label.length > 13) ? <label className="block text-sm">{c.label}<select className="mt-1.5 h-9 w-full rounded-md border bg-card px-2" value={String(v)} onChange={e => set({ [c.id]: e.target.value } as Partial<C>)}>{c.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
              : <Segmented label={c.label} value={String(v)} options={c.options} onChange={x => set({ [c.id]: x } as Partial<C>)} />}
            {c.note && c.kind !== 'toggle' && <p className="mt-1 text-[0.8125rem] leading-snug text-muted-foreground">{c.note}</p>}
          </div> })}
        </section></>}
      below={step === 5 && <Written slug={slug} questions={lab.prove.questions} onAll={() => setAnswered(true)} model={<Say t={lab.prove.model} />} checklist={lab.prove.checklist} solution={<SolutionTable head={lab.prove.compare.head} rows={lab.prove.compare.rows} />} />}
    />
  )
}
/** Plain text with **bold** and `code`, split into paragraphs on blank lines. */
const Say = ({ t }: { t: string }) => <>{t.split(/\n\s*\n/).map((para, i) => <p key={i}>{para.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((x, k) => x.startsWith('**') ? <strong key={k} className="font-semibold text-foreground">{x.slice(2, -2)}</strong> : x.startsWith('`') ? <code key={k} className="font-mono text-[0.875em]">{x.slice(1, -1)}</code> : x)}</p>)}</>
