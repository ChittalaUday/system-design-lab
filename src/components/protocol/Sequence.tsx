import { useEffect, useRef, useState } from 'react'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import type { Act, ActorId, Msg, World } from '@/simulation/protocol'

const ORDER: ActorId[] = ['coord', 'stock', 'pay', 'ship'], W = 760, UNIT = 21, TOP = 12
const x = (a: ActorId) => 95 + ORDER.indexOf(a) * 190
const GOOD = new Set(['YES', 'COMMIT', 'DONE', 'UNDONE', 'ACK', 'READY']), STOP = new Set(['NO', 'ABORT', 'FAILED', 'UNDO'])

/** A sequence diagram that is still happening: time runs down, and any message in flight can be tampered with. */
export default function Sequence({ w, onAct, readOnly }: { w: World; onAct?: (a: Act) => void; readOnly?: boolean }) {
  const scroll = useRef<HTMLDivElement>(null), [open, setOpen] = useState<number | null>(null)
  const H = TOP + Math.max(w.t + 5, 15) * UNIT, y = (t: number) => TOP + t * UNIT
  useEffect(() => { const el = scroll.current; if (el) el.scrollTo({ top: y(w.t) - el.clientHeight * 0.62, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, [w.t])
  const head = (m: Msg) => {
    if (m.state === 'flying') { const f = Math.max(0.16, Math.min(0.9, (w.t - m.sent) / (m.at - m.sent || 1))); return { px: x(m.from) + (x(m.to) - x(m.from)) * f, py: y(m.sent) + (y(m.at) - y(m.sent)) * f } }
    const f = m.state === 'dropped' ? 0.55 : 1
    return { px: x(m.from) + (x(m.to) - x(m.from)) * f, py: y(m.sent) + (y(m.at) - y(m.sent)) * f }
  }
  /** Labels in flight keep clear of the sender, so three sent at once can all be read. */
  const tag = (m: Msg) => { const f = Math.max(0.42, Math.min(0.9, (w.t - m.sent) / (m.at - m.sent || 1))); return { px: x(m.from) + (x(m.to) - x(m.from)) * f, py: y(m.sent) + (y(m.at) - y(m.sent)) * f } }
  const act = (a: Act) => { setOpen(null); onAct?.(a) }
  return (
      <div ref={scroll} className="h-full overflow-auto" tabIndex={0} role="group" aria-label="Messages, newest at the bottom">
      <div className="sticky top-0 z-20 grid min-w-[38rem] grid-cols-4 border-b bg-background py-2.5">
        {ORDER.map(id => { const a = w.actors[id], cut = id !== 'coord' && w.cuts.includes(id), held = a.lockedAt !== null; return (
          <div key={id} className="px-2 text-center">
            <p className={`text-sm font-semibold ${a.up ? '' : 'text-bad line-through'}`}>{a.name}</p>
            <p className={`text-xs ${!a.up || a.effect > 1 ? 'text-bad' : held ? 'text-warn' : a.effect === 1 ? 'text-ok' : 'text-muted-foreground'}`}>{!a.up ? 'crashed' : a.effect > 1 ? `applied ${a.effect} times` : a.state}{held && ', holding a lock'}</p>
            {!readOnly && onAct && <div className="mt-1 flex justify-center gap-1">
              <button className="min-h-6 rounded-md px-1.5 text-xs text-link hover:bg-accent" onClick={() => act({ do: a.up ? 'crash' : 'recover', actor: id })}>{a.up ? 'Crash' : 'Bring back'}<span className="sr-only"> {a.name}</span></button>
              {id !== 'coord' && <button className="min-h-6 rounded-md px-1.5 text-xs text-link hover:bg-accent" onClick={() => act({ do: cut ? 'join' : 'cut', actor: id })}>{cut ? 'Restore link' : 'Cut link'}<span className="sr-only"> to {a.name}</span></button>}
            </div>}
          </div>
        ) })}
      </div>
        <div className="relative min-w-[38rem]">
          <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" aria-hidden>
            {ORDER.map(id => { const a = w.actors[id]; return <g key={id}><line x1={x(id)} x2={x(id)} y1={TOP} y2={y(w.t)} stroke={a.up ? 'var(--edge)' : 'var(--bad)'} strokeWidth="1.3" strokeDasharray={a.up ? undefined : '3 5'} /><line x1={x(id)} x2={x(id)} y1={y(w.t)} y2={H} stroke="var(--lo)" strokeWidth="1.3" />{a.lockedAt !== null && <rect className="grow-y" x={x(id) - 4} y={y(a.lockedAt)} width="8" height={Math.max(3, y(w.t) - y(a.lockedAt))} rx="3" fill="color-mix(in oklab, var(--warn) 28%, var(--background))" stroke="var(--warn)" />}</g> })}
            <line x1="0" x2={W} y1={y(w.t)} y2={y(w.t)} stroke="var(--tint)" strokeWidth="1" opacity="0.45" />
            {w.msgs.map(m => { const { px, py } = head(m), dead = m.state === 'dropped' || m.state === 'lost', c = dead ? 'var(--bad)' : m.state === 'flying' ? 'var(--tint)' : 'var(--foreground)', s = Math.sign(x(m.to) - x(m.from)); return (
              <g key={m.id} style={{ opacity: m.state === 'delivered' ? 0.8 : 1 }}>
                {m.state === 'flying' && <line x1={x(m.from)} y1={y(m.sent)} x2={x(m.to)} y2={y(m.at)} stroke="var(--lo)" strokeDasharray="3 4" />}
                <line x1={x(m.from)} y1={y(m.sent)} x2={px} y2={py} stroke={c} strokeWidth="1.4" />
                {dead ? <path d={`M${px - 5} ${py - 5}l10 10m0-10l-10 10`} stroke="var(--bad)" strokeWidth="2" strokeLinecap="round" /> : m.state === 'delivered' && <path d={`M${px - s * 7} ${py - 4.5}L${px} ${py}L${px - s * 7} ${py + 3.5}`} fill="none" stroke={c} strokeWidth="1.4" strokeLinejoin="round" />}
              </g>
            ) })}
          </svg>
          {/* Labels sit in HTML so that messages in flight are real buttons. */}
          {w.msgs.map(m => {
            const fly = m.state === 'flying', { px, py } = fly ? tag(m) : head(m), near = 0.24 + SHIFT[m.to === 'coord' ? m.from : m.to] * 0.05
            const lx = fly ? px : x(m.from) + (x(m.to) - x(m.from)) * near, ly = fly ? py : y(m.sent) + (y(m.at) - y(m.sent)) * near
            const style = { left: `${(lx / W) * 100}%`, top: `${(ly / H) * 100}%` }, tone = m.state === 'dropped' || m.state === 'lost' ? 'text-bad' : GOOD.has(m.type) ? '' : STOP.has(m.type) ? 'text-warn' : ''
            if (!fly || readOnly || !onAct) return <span key={m.id} style={style} className={`absolute -translate-x-1/2 -translate-y-1/2 bg-background px-1 font-mono text-[0.6875rem] leading-none ${fly ? 'text-link' : tone}`}>{m.type}{m.copy && ' (copy)'}</span>
            return (
              <Popover key={m.id} open={open === m.id} onOpenChange={o => setOpen(o ? m.id : null)}>
                <PopoverAnchor asChild><button style={style} onClick={() => setOpen(open === m.id ? null : m.id)} aria-haspopup="dialog" aria-label={`${m.type} on its way from ${w.actors[m.from].name} to ${w.actors[m.to].name}`} className="fly absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-tint bg-card px-2 py-1.5 font-mono text-[0.6875rem] font-medium leading-none text-link shadow-xs transition-[left,top,background-color] duration-300 hover:bg-tint hover:text-white">{m.type}</button></PopoverAnchor>
                <PopoverContent className="w-44 p-1" side="right">
                  {([['deliver', 'Deliver now'], ['delay', 'Delay it'], ['duplicate', 'Send it twice'], ['drop', 'Lose it']] as const).map(([k, l]) => <Button key={k} variant="ghost" size="sm" className={`w-full justify-start ${k === 'drop' ? 'text-destructive hover:text-destructive' : ''}`} onClick={() => act({ do: k, msg: m.id })}>{l}</Button>)}
                </PopoverContent>
              </Popover>
            )
          })}
        </div>
      </div>
  )
}
const SHIFT: Record<ActorId, number> = { coord: 0, stock: 6, pay: 1, ship: 0 }
