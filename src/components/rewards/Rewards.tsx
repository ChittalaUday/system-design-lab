import { url } from '@/lib/url'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { CHAPTERS } from '@/lib/curriculum'
import { BADGES, BADGE_POINTS, LEVEL_POINTS, STEPS, STEP_POINTS, level, points, stepsDone, type Reward } from '@/lib/progress'
import Medal from './Medal'
import Tower from './Tower'

/** Points in the header, plus every celebration: a line for a step, a card for a badge, a dialog for a chapter. */
export default function Rewards() {
  const [pts, setPts] = useState<number | null>(null), [chapter, setChapter] = useState<string | null>(null)
  const pill = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    const paint = () => setPts(points())
    paint()
    const reward = (e: Event) => {
      const r = (e as CustomEvent<Reward>).detail
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) pill.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' })
      if (r.kind === 'chapter') return setChapter(r.slug)
      toast.custom(() => (
        <div className="flex w-[21rem] max-w-[calc(100vw-2.5rem)] items-center gap-3.5 rounded-xl border bg-popover p-3.5 text-popover-foreground shadow-lg">
          {r.kind === 'badge' ? <Medal id={r.id} fresh /> : <Tower done={stepsDone(r.slug)} fresh={r.step} size={44} />}
          <div className="min-w-0 text-sm">
            <p className="font-semibold">{r.kind === 'badge' ? BADGES[r.id][0] : `${STEPS[r.step]} complete`}</p>
            <p className="text-muted-foreground">{r.kind === 'badge' ? BADGES[r.id][1] : `Layer ${stepsDone(r.slug).length} of 6 added to your tower`}</p>
          </div>
          <span className="ml-auto whitespace-nowrap font-mono text-sm font-medium text-link">+{r.kind === 'badge' ? BADGE_POINTS : STEP_POINTS}</span>
        </div>
      ), { duration: 4200 })
    }
    addEventListener('sdl-progress', paint); addEventListener('storage', paint); addEventListener('sdl-reward', reward)
    return () => { removeEventListener('sdl-progress', paint); removeEventListener('storage', paint); removeEventListener('sdl-reward', reward) }
  }, [])
  const p = pts ?? 0, lv = level(p), into = (p % LEVEL_POINTS) / LEVEL_POINTS
  const after = CHAPTERS.find(c => c.slug !== chapter && stepsDoneSafe(c.slug) < 6)
  return (
    <>
      <a ref={pill} href={url('/#rewards')} className="flex h-9 items-center gap-2 rounded-lg px-2 text-sm hover:bg-accent">
        <span className="sr-only">Level {lv}, {p} points. See your rewards.</span>
        <svg viewBox="0 0 24 24" className="size-6 -rotate-90" aria-hidden><circle cx="12" cy="12" r="9.5" fill="none" stroke="var(--lo)" strokeWidth="2.5" /><circle cx="12" cy="12" r="9.5" fill="none" stroke="var(--tint)" strokeWidth="2.5" strokeLinecap="round" pathLength={1} strokeDasharray={`${pts === null || !into ? 0 : into} 1`} opacity={into ? 1 : 0} style={{ transition: 'stroke-dasharray 600ms cubic-bezier(.2,.8,.2,1)' }} /><text x="12" y="12.5" textAnchor="middle" dominantBaseline="central" transform="rotate(90 12 12)" fontSize="10.5" fontWeight="600" fill="currentColor">{lv}</text></svg>
        <span className="hidden font-mono tabular-nums sm:inline" aria-hidden>{p}</span>
      </a>
      <Toaster position="bottom-right" />
      <Dialog open={!!chapter} onOpenChange={o => !o && setChapter(null)}>
        <DialogContent className="sm:max-w-sm">
          <div className="flex flex-col items-center pt-3 text-center">
            {chapter && <Tower done={[0, 1, 2, 3, 4, 5]} fresh="all" size={148} />}
            <DialogTitle className="mt-4 text-2xl font-semibold tracking-[-0.02em]">Tower complete</DialogTitle>
            <DialogDescription className="mt-1.5 text-[0.9375rem]">You can now break and repair {CHAPTERS.find(c => c.slug === chapter)?.title.toLowerCase()}, and say why the repair works.</DialogDescription>
            <div className="mt-6 flex w-full flex-col gap-2">
              {after && <Button asChild size="lg"><a href={url(`/learn/${after.slug}`)}>Next: {after.title}</a></Button>}
              <Button variant="ghost" onClick={() => setChapter(null)}>Stay in this lab</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
const stepsDoneSafe = (slug: string) => (typeof window === 'undefined' ? 0 : stepsDone(slug).length)
