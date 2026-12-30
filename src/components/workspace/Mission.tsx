import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, Lightbulb } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { STEPS } from '@/lib/progress'

export interface MissionDef { title: string; body: ReactNode; tasks?: { text: string; done: boolean }[]; hints?: string[]; learned?: ReactNode; extra?: ReactNode; more?: ReactNode; onHint?: () => void }

/** What to do now. Tasks tick themselves off from the simulation's own state and stay ticked. */
export default function Mission({ step, def, go, complete }: { step: number; def: MissionDef; go: (n: number) => void; complete: (n: number) => void }) {
  const [latched, setLatched] = useState<Record<string, true>>({}), [hints, setHints] = useState<Record<number, number>>({})
  const tasks = def.tasks ?? [], key = (i: number) => step + ':' + i
  // The lab resets itself just after a step opens; until then its state still belongs to the previous step.
  const [open, setOpen] = useState(-1)
  useEffect(() => { const id = setTimeout(() => setOpen(step), 60); return () => clearTimeout(id) }, [step])
  const fresh = tasks.map((t, i) => (open === step && t.done && !latched[key(i)] ? key(i) : '')).filter(Boolean).join()
  useEffect(() => { if (fresh) setLatched(l => ({ ...l, ...Object.fromEntries(fresh.split(',').map(k => [k, true as const])) })) }, [fresh])
  const all = tasks.length > 0 && tasks.every((_, i) => latched[key(i)])
  const told = useRef(new Set<number>())
  useEffect(() => { if (all && !told.current.has(step)) { told.current.add(step); complete(step) } }, [all, step])
  const shown = hints[step] ?? 0
  return (
    <section className="p-5" aria-label="Mission">
      <h2 className="text-lg font-semibold leading-snug tracking-[-0.015em]">{def.title}</h2>
      <div className="mt-1.5 space-y-2 text-[0.9375rem] leading-relaxed text-muted-foreground">{def.body}</div>
      {tasks.length > 0 && (
        <ul className="mt-4 space-y-2.5" aria-live="polite">
          {tasks.map((t, i) => { const ok = latched[key(i)]; return (
            <li key={key(i)} className="flex gap-2.5 text-[0.9375rem] leading-snug">
              <span className={`mt-px grid size-[1.125rem] shrink-0 place-items-center rounded-full border transition-colors duration-200 ${ok ? 'border-tint bg-tint text-white' : 'border-input'}`}>{ok && <Check className="medal size-3" strokeWidth={3} aria-label="Done" />}</span>
              <span className={ok ? 'text-muted-foreground' : ''}>{t.text}</span>
            </li>
          ) })}
        </ul>
      )}
      {def.extra}
      {shown > 0 && <ol className="mt-4 space-y-2 border-l-2 border-warn/50 pl-3.5 text-sm">{def.hints!.slice(0, shown).map(h => <li key={h} className="rise">{h}</li>)}</ol>}
      {all && def.learned && <div className="rise mt-4 border-l-2 border-tint pl-3.5 text-[0.9375rem] leading-relaxed">{def.learned}</div>}
      <div className="mt-4 flex flex-wrap gap-2">
        {tasks.length > 0 && step < 5 && <Button size="sm" variant={all ? 'default' : 'secondary'} onClick={() => go(step + 1)}>{all ? 'Next' : 'Skip to'}: {STEPS[step + 1]} <ArrowRight /></Button>}
        {def.hints && shown < def.hints.length && !all && <Button size="sm" variant="ghost" onClick={() => { def.onHint?.(); setHints(h => ({ ...h, [step]: shown + 1 })) }}><Lightbulb /> {shown ? 'Another hint' : 'Hint'}</Button>}
        {!all && def.more}
      </div>
    </section>
  )
}
