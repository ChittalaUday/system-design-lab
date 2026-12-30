import { Box, project } from '@/components/architecture/iso'
import { STEPS } from '@/lib/progress'

/** One chapter, one tower: a layer for each finished step, and a beacon on top when all six are done. */
export default function Tower({ done, fresh, size = 88 }: { done: number[]; fresh?: number | 'all'; size?: number }) {
  const p = project(44, 86), n = done.length, full = n === STEPS.length
  return (
    <svg viewBox="0 0 88 112" width={size} height={size * 1.27} role="img" aria-label={`${n} of 6 layers built`}>
      <Box p={p} w={46} h={3} edge="var(--edge)" />
      {STEPS.map((s, i) => {
        const built = i < n, isNew = fresh === 'all' || (fresh !== undefined && i === n - 1)
        if (!built) return i === n ? <g key={s} opacity={0.55} strokeDasharray="2 3"><Box p={p} w={34 - i} z={3 + i * 10} h={9} edge="var(--edge)" crease="transparent" fill="none" /></g> : null
        return <g key={s} className={isNew ? 'drop' : ''} style={{ animationDelay: `${fresh === 'all' ? i * 90 : 60}ms` }}><Box p={p} w={34 - i} z={3 + i * 10} h={9} crease={full ? 'var(--tint)' : 'var(--lo)'} /></g>
      })}
      {full && <g className={fresh === undefined ? '' : 'drop'} style={{ animationDelay: '620ms' }}><Box p={p} w={9} z={64} h={9} edge="var(--tint)" crease="var(--tint)" fill="color-mix(in oklab, var(--tint) 22%, var(--card))" />{fresh !== undefined && [0, 1].map(i => <ellipse key={i} className="ping" style={{ animationDelay: `${900 + i * 260}ms` }} cx={44} cy={18} rx={12} ry={6} fill="none" stroke="var(--tint)" strokeWidth={1.5} />)}</g>}
    </svg>
  )
}
