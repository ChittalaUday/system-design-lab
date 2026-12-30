import { useEffect } from 'react'
import { Pause, Play, RotateCcw, StepBack, StepForward } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { award } from '@/lib/progress'

export interface Mark { t: number; tone: 'bad' | 'warn' | 'ok' | 'info'; text: string }
interface Props {
  t: number; horizon: number; playing: boolean; step?: number; unit?: string; digits?: number; marks?: Mark[]; note?: string
  speed?: number; speeds?: number[]; onSpeed?: (n: number) => void
  onPlay: () => void; onStep: (d: 1 | -1) => void; onReset: () => void; onSeek: (t: number) => void
}
const Tip = ({ label, children }: { label: string; children: React.ReactElement }) => <Tooltip><TooltipTrigger asChild>{children}</TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>

/** One time control for every engine. Dragging left really rewinds: the run is rebuilt at that moment. */
export default function Transport({ t, horizon, playing, step = 0.05, unit = 's', digits = 2, marks = [], note, speed, speeds, onSpeed, onPlay, onStep, onReset, onSeek }: Props) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, button, a, [role=slider], [role=dialog], [role=menu], [role=radio], summary') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === ' ') { e.preventDefault(); onPlay() }
      if (e.key === '.') onStep(1)
      if (e.key === ',') onStep(-1)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  const past = t < horizon - step * 1.5 && !playing
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
      <div className="flex items-center">
        <Tip label="Back one event ( , )"><Button variant="ghost" size="icon-sm" aria-label="Back one event" disabled={t <= 0} onClick={() => { award('time-travel'); onStep(-1) }}><StepBack /></Button></Tip>
        <Tip label={playing ? 'Pause (Space)' : 'Play (Space)'}><Button size="icon-sm" className="mx-1 rounded-full" aria-label={playing ? 'Pause' : 'Play'} onClick={onPlay}>{playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" className="translate-x-px" />}</Button></Tip>
        <Tip label="Forward one event ( . )"><Button variant="ghost" size="icon-sm" aria-label="Forward one event" onClick={() => onStep(1)}><StepForward /></Button></Tip>
        <Tip label="Start again"><Button variant="ghost" size="icon-sm" aria-label="Start again from this step's setup" onClick={onReset}><RotateCcw /></Button></Tip>
      </div>
      <output className="w-[4.75rem] font-mono text-sm tabular-nums" aria-label="Simulated time">{t.toFixed(digits)} {unit}</output>
      <div className="relative min-w-32 flex-1 max-sm:order-1 max-sm:basis-full">
        <input type="range" min={0} max={Math.max(horizon, step)} step={step} value={Math.min(t, horizon)} aria-label="Rewind or replay" className="scrub w-full" style={{ '--at': `${(Math.min(t, horizon) / Math.max(horizon, step)) * 100}%` } as React.CSSProperties}
          onChange={e => { if (+e.target.value < horizon - 1) award('time-travel'); onSeek(+e.target.value) }} />
        <div className="pointer-events-none absolute inset-x-2 -top-0.5 h-1.5" aria-hidden>{horizon > 0 && marks.map((m, i) => <span key={i} className={`absolute h-1.5 w-[3px] -translate-x-1/2 rounded-full ${{ bad: 'bg-bad', warn: 'bg-warn', ok: 'bg-ok', info: 'bg-edge' }[m.tone]}`} style={{ left: `${(m.t / horizon) * 100}%` }} />)}</div>
      </div>
      {speeds && <Select value={String(speed)} onValueChange={v => onSpeed!(+v)}><SelectTrigger size="sm" className="w-[5.25rem] max-sm:ml-auto" aria-label="Speed"><SelectValue /></SelectTrigger><SelectContent>{speeds.map(s => <SelectItem key={s} value={String(s)}>{s}×</SelectItem>)}</SelectContent></Select>}
      <p className="order-2 w-full truncate pb-0.5 text-[0.8125rem] text-muted-foreground" aria-live="polite">{note || (past ? 'You are looking at the past. Any change you make here starts a new timeline.' : playing ? 'Running' : 'Paused')}</p>
    </div>
  )
}
