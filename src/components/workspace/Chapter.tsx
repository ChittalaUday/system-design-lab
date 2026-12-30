import { Suspense, lazy, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Lab } from '@/lab/kit'
import { STEPS, markStep, stepsDone } from '@/lib/progress'

export interface LabProps { step: number; go: (step: number) => void; complete: (step: number) => void }
const LABS: Record<string, ComponentType<LabProps>> = {
  'load-balancing': lazy(() => import('@/chapters/load-balancing/lab')),
  'distributed-transactions': lazy(() => import('@/chapters/distributed-transactions/lab')),
  'consistent-hashing': lazy(() => import('@/chapters/consistent-hashing/lab')),
}
const KIT = import.meta.glob<{ default: Lab<any, any> }>('@/chapters/*/lab.ts')
for (const [file, load] of Object.entries(KIT)) {
  const slug = file.split('/').at(-2)!
  LABS[slug] = lazy(async () => { const [{ default: lab }, { default: View }] = await Promise.all([load(), import('@/lab/LabView')]); return { default: (p: LabProps) => <View {...p} lab={lab} slug={slug} /> } })
}
const fromHash = () => { const i = STEPS.findIndex(s => '#' + s.toLowerCase() === location.hash); return i < 0 ? 0 : i }

/** The learning loop. The lesson is static HTML; the lab's code is only fetched when a learner leaves step one. */
export default function Chapter({ slug, children }: { slug: string; children: ReactNode }) {
  const [step, setStep] = useState(0), [done, setDone] = useState<number[]>([]), [visited, setVisited] = useState(false)
  useEffect(() => {
    const paint = () => setDone(stepsDone(slug)), hash = () => { if (location.hash === '' || STEPS.some(s => '#' + s.toLowerCase() === location.hash)) setStep(fromHash()) }
    paint(); hash()
    addEventListener('sdl-progress', paint); addEventListener('hashchange', hash)
    return () => { removeEventListener('sdl-progress', paint); removeEventListener('hashchange', hash) }
  }, [slug])
  useEffect(() => { if (step) setVisited(true) }, [step])
  const go = (i: number) => { if (i !== step) { history.pushState(null, '', '#' + STEPS[i].toLowerCase()); setStep(i) } scrollTo({ top: 0 }) }
  const Lab = LABS[slug]
  return (
    <TooltipProvider delayDuration={400}>
      <nav aria-label="Chapter steps" className="bar sticky top-13 z-30 overflow-x-auto border-b [scrollbar-width:none]">
        <ol className="flex min-w-max px-2 sm:px-5">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button onClick={() => go(i)} aria-current={i === step ? 'step' : undefined} className="relative flex h-11 items-center gap-2 px-3 text-sm text-muted-foreground transition-colors hover:text-foreground aria-[current]:font-medium aria-[current]:text-foreground">
                <span className={`grid size-[1.125rem] place-items-center rounded-full text-[0.6875rem] font-semibold tabular-nums transition-colors ${done.includes(i) ? 'bg-tint text-white' : 'border border-input'}`}>{done.includes(i) ? <Check className="size-3" strokeWidth={3} aria-label="Done" /> : i + 1}</span>
                {s}
                {i === step && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-tint" style={{ viewTransitionName: 'step-line' }} />}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div hidden={step !== 0}>
        {/* The lesson ends with a link to the lab; catching it here keeps the lesson itself static. */}
        <div onClick={e => { if ((e.target as HTMLElement).closest('[data-open-lab]')) { e.preventDefault(); markStep(slug, 0); go(1) } }}>{children}</div>
      </div>
      {(visited || step > 0) && <div hidden={step === 0}><Suspense fallback={<LabSkeleton />}><Lab step={step} go={go} complete={i => markStep(slug, i)} /></Suspense></div>}
    </TooltipProvider>
  )
}
const LabSkeleton = () => <div className="grid h-[70vh] animate-pulse gap-4 p-5 lg:grid-cols-[1fr_21rem]" aria-label="Loading the lab"><div className="rounded-xl bg-muted" /><div className="rounded-xl bg-muted" /></div>
