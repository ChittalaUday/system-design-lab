import { useId, useRef, useState } from 'react'
import type { Mark } from './Transport'

const nice = (v: number) => { const m = 10 ** Math.floor(Math.log10(v || 1)); return [1, 2, 2.5, 5, 10].map(k => k * m).find(x => x >= v)! }
interface Series { key: string; name: string; color: string }
/** Last 30 seconds of one measure. One axis, a named target line, and exact values on hover. */
export default function LineChart<T extends { t: number }>({ title, unit, data, series, now, limit, floor, marks = [], span = 30, tu = 's' }: { title: string; unit: string; data: T[]; series: Series[]; now: number; limit?: { value: number; label: string }; floor: number; marks?: Mark[]; span?: number; tu?: string }) {
  const box = useRef<SVGSVGElement>(null), [hover, setHover] = useState<number | null>(null), clip = useId()
  const W = 300, H = 104, end = Math.max(span, now), from = end - span
  const view = data.filter(d => d.t >= from - 0.5 && d.t <= now + 0.01), val = (d: T, k: string) => +(d as Record<string, unknown>)[k]!
  const top = nice(Math.max(floor, ...view.flatMap(d => series.map(s => val(d, s.key)))))
  const x = (t: number) => ((t - from) / span) * W, y = (v: number) => H - (v / top) * (H - 6)
  const at = hover === null ? null : view.reduce<T | null>((a, d) => (!a || Math.abs(d.t - hover) < Math.abs(a.t - hover) ? d : a), null), cur = at ?? view.at(-1)
  const show = (v: number) => (v >= 100 ? Math.round(v).toLocaleString('en') : v.toFixed(v && v < 10 ? 1 : 0))
  return (
    <figure className="flex min-w-0 flex-col">
      <figcaption className="flex flex-wrap items-baseline gap-x-3 text-[0.8125rem]"><span className="font-medium">{title}</span>
        {series.map(s => <span key={s.key} className="flex items-center gap-1.5 text-muted-foreground">{series.length > 1 && <span className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />}{series.length > 1 && s.name}<span className={`font-mono tabular-nums ${limit && cur && val(cur, s.key) > limit.value && s === series.at(-1) ? 'text-bad' : 'text-foreground'}`}>{cur ? show(val(cur, s.key)) : '–'}{unit}</span></span>)}
      </figcaption>
      <div className="relative mt-1.5 min-h-0 flex-1 pl-9">
        <svg ref={box} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="size-full overflow-visible" role="img" aria-label={`${title}, last ${span} ${tu}. Now ${cur ? series.map(s => `${s.name} ${show(val(cur, s.key))}${unit}`).join(', ') : 'no data'}.`}
          onPointerMove={e => { const b = box.current!.getBoundingClientRect(); setHover(from + ((e.clientX - b.left) / b.width) * span) }} onPointerLeave={() => setHover(null)}>
          <clipPath id={clip}><rect x="0" y="-4" width={W} height={H + 6} /></clipPath>
          {[0, 0.5, 1].map(f => <line key={f} x1="0" x2={W} y1={y(top * f)} y2={y(top * f)} stroke="var(--border)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
          <g clipPath={`url(#${clip})`} fill="none" vectorEffect="non-scaling-stroke">
            {marks.filter(m => m.t >= from && m.tone === 'bad').map((m, i) => <line key={i} x1={x(m.t)} x2={x(m.t)} y1="0" y2={H} stroke="var(--bad)" opacity="0.4" vectorEffect="non-scaling-stroke" />)}
            {limit && limit.value <= top && <line x1="0" x2={W} y1={y(limit.value)} y2={y(limit.value)} stroke="var(--muted-foreground)" strokeWidth="1.5" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
            {series.map(s => <polyline key={s.key} points={view.map(d => `${x(d.t).toFixed(1)},${y(val(d, s.key)).toFixed(1)}`).join(' ')} stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
            {at && <line x1={x(at.t)} x2={x(at.t)} y1="0" y2={H} stroke="var(--edge)" vectorEffect="non-scaling-stroke" />}
          </g>
        </svg>
        {[0, 0.5, 1].map(f => <span key={f} className="absolute left-0 w-8 -translate-y-1/2 text-right font-mono text-[0.6875rem] tabular-nums text-muted-foreground" style={{ top: `${(y(top * f) / H) * 100}%` }}>{top * f >= 1000 ? (top * f) / 1000 + 'K' : top * f}</span>)}
        {limit && limit.value <= top && <span className="pointer-events-none absolute right-0 bg-card/85 px-1 text-[0.6875rem] text-muted-foreground" style={{ top: `calc(${(y(limit.value) / H) * 100}% - 1.15rem)` }}>{limit.label}</span>}
        {at && <span className="pointer-events-none absolute -top-0.5 z-10 whitespace-nowrap rounded-md border bg-popover px-1.5 font-mono text-[0.6875rem] tabular-nums shadow-xs" style={{ left: `calc(2.25rem + (100% - 2.25rem) * ${x(at.t) / W})`, transform: x(at.t) > W / 2 ? 'translateX(calc(-100% - 6px))' : 'translateX(6px)' }}>{at.t.toFixed(1)} {tu}</span>}
      </div>
    </figure>
  )
}
