import type { BadgeId } from '@/lib/progress'
import { CircleDot, Database, FlaskConical, Hourglass, Lock, ReceiptText, Rewind, Search, Split, Unplug, Waves, type LucideIcon } from 'lucide-react'

const ICON: Record<BadgeId, LucideIcon> = { 'first-fault': Unplug, 'time-travel': Rewind, detective: Search, scientist: FlaskConical, 'black-hole': CircleDot, stuck: Lock, split: Split, 'charged-twice': ReceiptText, stampede: Database, smooth: Waves, unaided: Hourglass }
/** A coin seen from above at the same angle as every other drawing. */
export default function Medal({ id, earned = true, fresh }: { id: BadgeId; earned?: boolean; fresh?: boolean }) {
  const Icon = ICON[id]
  return (
    <span className={`relative grid size-12 shrink-0 place-items-center rounded-full border-[1.5px] ${earned ? 'border-tint bg-tint/10 text-tint' : 'border-dashed border-input text-muted-foreground/60'} ${fresh ? 'medal' : ''}`}>
      <Icon className="size-5" strokeWidth={1.6} aria-hidden />
    </span>
  )
}
