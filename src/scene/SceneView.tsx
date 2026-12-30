import { memo, useId } from 'react'
import { Box, Drum, path, project } from '@/components/architecture/iso'
import { BAR, H, ROW, TEXT, W, gridSize, rects, tableCols, type Kind, type SBars, type SGrid, type SLanes, type SNode, type SPlot, type STable, type Scene, type Tone } from './types'

const INK: Record<Tone, string> = { plain: 'var(--foreground)', dim: 'var(--edge)', info: 'var(--tint)', ok: 'var(--ok)', warn: 'var(--warn)', bad: 'var(--bad)' }
const WORD: Record<Tone, string> = { ...INK, dim: 'var(--muted-foreground)', info: 'var(--link)' }
const wash = (t: Tone | undefined, n = 12) => (!t || t === 'plain' || t === 'dim' ? 'var(--card)' : `color-mix(in oklab, ${INK[t]} ${n}%, var(--card))`)
type Act = ((id: string) => void) | undefined
/** Anything with an action is a real button: focusable, and pressed with Enter or Space. */
const press = (act: string | undefined, on: Act, label: string) => act && on ? { role: 'button', tabIndex: 0, 'aria-label': label, className: 'hit', onClick: () => on(act), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); on(act) } } } : {}
const p = project(0, 2)

const Glyph = memo(function Glyph({ kind, edge, off, fill = 0, stack = 0 }: { kind: Kind; edge: string; off?: boolean; fill?: number; stack?: number }) {
  const line = { fill: 'var(--card)', stroke: edge, strokeWidth: 1.4, strokeLinejoin: 'round', strokeLinecap: 'round' } as const, thin = { fill: 'none', stroke: 'var(--edge)', strokeWidth: 1.1, strokeLinecap: 'round' } as const
  const plates = (z: number) => Array.from({ length: Math.min(9, Math.ceil(stack)) }, (_, i) => <Box key={i} p={p} w={26} z={z + i * 4} h={1.5} edge={i > 5 ? 'var(--bad)' : edge} crease="transparent" />)
  switch (kind) {
    case 'server': return <><Box p={p} w={34} h={off ? 7 : 31} edge={edge} />{!off && Array.from({ length: 8 }, (_, i) => { const z = 4 + (i % 4) * 7, x = i < 4 ? -13 : 2; return <path key={i} d={path([p(x, 17, z), p(x + 10, 17, z)], false)} stroke={i < Math.round(fill * 8) ? edge : 'var(--lo)'} strokeWidth={i < Math.round(fill * 8) ? 2.5 : 1.2} strokeLinecap="round" /> })}{plates(35)}</>
    case 'lb': return <><Box p={p} w={42} h={off ? 4 : 8} edge={edge} />{!off && <Box p={p} w={27} z={8} h={8} edge={edge} />}{plates(20)}</>
    case 'cache': return <>{[0, 1, 2].map(i => <Box key={i} p={p} w={37} z={off ? i * 4 : i * 10} h={off ? 2 : 5} edge={edge} />)}</>
    case 'db': return <Drum cx={0} cy={7} rx={25} h={off ? 5 : 12} layers={3} edge={edge} />
    case 'disk': return <Drum cx={0} cy={10} rx={23} h={off ? 4 : 13} layers={1} edge={edge} />
    case 'queue': return <>{[0, 1, 2, 3, 4].map(i => <Box key={i} p={p} x={-26 + i * 13} w={8} d={26} h={i < Math.min(5, Math.ceil(stack)) ? 18 : 4} edge={i < stack ? edge : 'var(--edge)'} crease="transparent" />)}</>
    case 'box': return <Box p={p} w={38} h={off ? 4 : 13} edge={edge} />
    case 'cloud': return <path {...line} d="M-20 14h38a12 12 0 0 0 2-23.8A17 17 0 0 0-13-13 13.6 13.6 0 0 0-20 14z" />
    case 'user': return <g {...line}><path d="M-15 17a15 14 0 0 1 30 0z" /><circle cy="-10" r="8.5" /></g>
    case 'users': return <g {...line}>{[[-15, -5], [15, -5], [0, 3]].map(([x, y]) => <g key={x} transform={`translate(${x} ${y})`}><path d="M-11 14a11 11 0 0 1 22 0z" /><circle cy="-6" r="6.5" /></g>)}</g>
    case 'phone': return <g {...line}><rect x="-11" y="-21" width="22" height="39" rx="4" /><path {...thin} d="M-3 13.5h6M-6-13H6M-6-8H3" /></g>
    case 'laptop': return <g {...line}><rect x="-19" y="-17" width="38" height="26" rx="2.5" /><path d="M-26 15h52l-4-6h-44z" /><path {...thin} d="M-12-9H6M-12-4H0" /></g>
    case 'doc': return <g {...line}><path d="M-15-21H7l8 8v31h-30z" /><path {...thin} d="M-8-6H8M-8 1H8M-8 8H3" /></g>
    case 'key': return <g {...line}><circle cx="-10" r="9" /><path fill="none" d="M-1 0h23M14 0v7M20 0v5" /></g>
    case 'lock': return <g {...line}><path fill="none" d="M-8-3v-7a8 8 0 0 1 16 0v7" /><rect x="-14" y="-4" width="28" height="21" rx="3" /><path {...thin} d="M0 4v5" /></g>
    case 'book': return <g {...line}><path d="M-17-19H12a4 4 0 0 1 4 4v29h-29a4 4 0 0 1-4-4z" /><path {...thin} d="M-17 10a4 4 0 0 1 4-4h29M-7-11H7M-7-6H3" /></g>
    case 'shop': return <g {...line}><path d="M-22-4v21h44V-4" /><path d="M-25-5l5-14h40l5 14z" /><path {...thin} d="M-15 17V4h11v13M4 4h11v7H4z" /></g>
    case 'van': return <g {...line}><path d="M-25-13H6v24h-31zM6-5h11l8 8v8H6z" /><circle cx="-13" cy="12" r="5" /><circle cx="13" cy="12" r="5" /></g>
  }
})
const Lines = ({ t, dy }: { t: string; dy: number }) => <>{t.split('\n').map((l, i) => <tspan key={i} x="0" dy={i ? dy : 0}>{l}</tspan>)}</>

function Node({ n, on }: { n: SNode; on: Act }) {
  const tone = n.off ? 'bad' : (n.tone ?? 'plain'), y0 = 34
  return (
    <g className="glide" style={{ transform: `translate(${n.x}px,${n.y}px)` }} {...press(n.act, on, `${n.name}${n.sub ? ', ' + n.sub : ''}`)}>
      <rect x="-46" y="-42" width="92" height="90" rx="12" fill="transparent" className="halo" />
      <g opacity={tone === 'dim' ? 0.7 : 1}><Glyph kind={n.kind} edge={tone === 'dim' ? 'var(--edge)' : INK[tone]} off={n.off} fill={n.fill} stack={n.stack} /></g>
      <text className="over" textAnchor="middle" y={y0} fontSize="13" fontWeight="550" fill={tone === 'dim' ? WORD.dim : 'var(--foreground)'}>{n.name}</text>{' '}
      {n.sub && <text className="over" textAnchor="middle" y={y0 + 14.5} fontSize="11.5" fill={tone === 'plain' ? WORD.dim : WORD[tone]}>{n.sub}</text>}
      {n.fill !== undefined && <g transform={`translate(-22 ${n.sub ? y0 + 20 : y0 + 7})`}><rect width="44" height="3.5" rx="1.75" fill="var(--lo)" /><rect width={44 * Math.max(0, Math.min(1, n.fill))} height="3.5" rx="1.75" fill={n.fill >= 0.95 ? INK.bad : n.fill > 0.8 ? INK.warn : INK.info} style={{ transition: 'width 250ms' }} /></g>}
    </g>
  )
}
const span = (a: SNode, b: SNode, bend = 0) => {
  const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l
  // Distance from a node's centre to its edge in this direction: the icon's box, or the label's below it.
  const r = (n: SNode, s: number) => {
    const ax = Math.abs(ux) || 1e-6, dy = uy * s, up = (n.stack ? 40 : 35), side = 36 / ax
    if (dy <= 0) return Math.min(l * 0.42, side, up / (-dy || 1e-6))
    if (side * dy < 24) return Math.min(l * 0.42, side)
    const wide = Math.max(n.name.length * 7.2, (n.sub?.length ?? 0) * 6.2) / 2 + 5, tall = 40 + (n.sub ? 14 : 0) + (n.fill !== undefined ? 9 : 0)
    return Math.min(l * 0.42, wide / ax, tall / dy)
  }
  const x1 = a.x + ux * r(a, 1), y1 = a.y + uy * r(a, 1), x2 = b.x - ux * r(b, -1), y2 = b.y - uy * r(b, -1), cx = (x1 + x2) / 2 - uy * bend, cy = (y1 + y2) / 2 + ux * bend
  const at = (t: number): [number, number] => [(1 - t) ** 2 * x1 + 2 * t * (1 - t) * cx + t * t * x2, (1 - t) ** 2 * y1 + 2 * t * (1 - t) * cy + t * t * y2]
  return { d: `M${x1.toFixed(1)} ${y1.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`, at, a: Math.atan2(y2 - cy, x2 - cx), end: [x2, y2] as const }
}
const Tag = ({ x, y, t, tone, pill }: { x: number; y: number; t: string; tone?: Tone; pill?: boolean }) => { const w = t.length * 6.5 + (pill ? 16 : 8); return <g className={pill ? 'glide' : ''} style={{ transform: `translate(${x}px,${y}px)` }}><rect x={-w / 2} y="-9.5" width={w} height="19" rx={pill ? 9.5 : 4} fill={pill ? wash(tone ?? 'info', 14) : 'var(--stage, var(--background))'} stroke={pill ? INK[tone ?? 'info'] : 'none'} strokeWidth="1.2" /><text textAnchor="middle" y="4" fontSize="11.5" fontFamily="var(--font-mono)" fill={WORD[tone ?? (pill ? 'info' : 'dim')]}>{t}</text></g> }

function Table({ t, on }: { t: STable; on: Act }) {
  const w = tableCols(t), X = w.map((_, i) => w.slice(0, i).reduce((a, b) => a + b, 0)), full = w.reduce((a, b) => a + b, 0)
  return (
    <g transform={`translate(${t.x} ${t.y})`}>
      {t.title && <text y="-7" fontSize="13" fontWeight="600" fill="var(--foreground)">{t.title}</text>}
      <rect width={full} height={(t.rows.length + 1) * ROW} rx="5" fill="var(--card)" stroke="var(--border)" />
      {t.cols.map((c, i) => <text key={i} x={X[i] + 9} y="15.5" fontSize="11.5" fill={WORD.dim}>{c}</text>)}
      {t.rows.map((r, j) => { const m = t.marks?.[j]; return (
        <g key={j} transform={`translate(0 ${(j + 1) * ROW})`} {...press(t.act && `${t.act}:${j}`, on, `Row ${r.filter(Boolean).join(', ')}`)}>
          <rect width={full} height={ROW} fill={m ? wash(m, 13) : 'transparent'} className="halo" /><path d={`M0 0H${full}`} stroke="var(--border)" />
          {r.map((c, i) => { const cm = t.marks?.[`${j},${i}`]; return <g key={i}>{cm && <rect x={X[i] + 1} y="1" width={w[i] - 2} height={ROW - 2} fill={wash(cm, 18)} />}<text x={X[i] + 9} y="15.5" fontSize="12" fontFamily="var(--font-mono)" fill={cm || m ? WORD[(cm ?? m)!] : 'var(--foreground)'}>{c}</text>{' '}</g> })}
        </g>) })}
    </g>
  )
}
function Grid({ g, on }: { g: SGrid; on: Act }) {
  const { s, w } = gridSize(g)
  return (
    <g transform={`translate(${g.x} ${g.y})`}>
      {g.title && <text y="-7" fontSize="13" fontWeight="600" fill="var(--foreground)">{g.title}</text>}
      {g.cells.map((c, i) => { const t = c.tone ?? 'plain'; return (
        <g key={i} transform={`translate(${(i % g.cols) * w} ${Math.floor(i / g.cols) * s})`} {...press(c.act, on, c.t ?? `Cell ${i + 1}`)}>
          <rect className="cell" x="1" y="1" width={w - 2} height={s - 2} rx={Math.min(4, s / 6)} fill={c.solid ? (t === 'plain' ? 'var(--edge)' : INK[t]) : wash(t, 18)} stroke={t === 'plain' || t === 'dim' ? 'var(--border)' : INK[t]} strokeDasharray={t === 'dim' ? '3 3' : undefined} />
          {c.t && <text x={w / 2} y={s / 2 + 4} textAnchor="middle" fontSize={Math.min(12, s * 0.5)} fontFamily="var(--font-mono)" fill={c.solid ? 'var(--card)' : t === 'plain' ? 'var(--foreground)' : WORD[t]}>{c.t}</text>}
        </g>) })}
    </g>
  )
}
function Bars({ b }: { b: SBars }) {
  const label = Math.max(...b.items.map(i => i.name.length)) * 6.8 + 10, val = Math.max(...b.items.map(i => (i.text ?? String(i.v)).length)) * 7 + 8, w = Math.max(30, b.w - label - val), max = b.max ?? Math.max(...b.items.map(i => i.v), b.limit ?? 0, 1e-9)
  return (
    <g transform={`translate(${b.x} ${b.y})`}>
      {b.title && <text y="-7" fontSize="13" fontWeight="600" fill="var(--foreground)">{b.title}</text>}
      {b.items.map((i, k) => { const t = i.tone ?? 'info'; return <g key={k} transform={`translate(0 ${k * BAR})`}><text y="16.5" fontSize="12" fill="var(--foreground)">{i.name}</text><rect x={label} y="7" width={w} height="12" rx="2" fill="var(--muted)" /><rect x={label} y="7" height="12" rx="2" fill={INK[t]} width={w * Math.max(0, Math.min(1, i.v / max))} style={{ transition: 'width 300ms' }} /><text x={b.w} textAnchor="end" y="17" fontSize="12" fontFamily="var(--font-mono)" fill={t === 'info' || t === 'plain' ? 'var(--foreground)' : WORD[t]}>{i.text ?? i.v}</text></g> })}
      {b.limit !== undefined && <path d={`M${label + (w * b.limit) / max} 2V${b.items.length * BAR - 2}`} stroke="var(--foreground)" strokeDasharray="4 3" />}
    </g>
  )
}
function Plot({ q }: { q: SPlot }) {
  const all = q.series.flatMap(s => s.pts), xm = q.xmax ?? Math.max(...all.map(a => a[0]), 1e-9), ym = q.ymax ?? Math.max(...all.map(a => a[1]), 1e-9), X = (v: number) => (v / xm) * q.w, Y = (v: number) => q.h - (Math.min(v, ym) / ym) * q.h, n = (v: number) => (v >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : v >= 1000 ? +(v / 1000).toFixed(1) + 'K' : String(+v.toFixed(v < 10 ? 1 : 0)))
  return (
    <g transform={`translate(${q.x} ${q.y})`}>
      {q.title && <text y="-9" fontSize="13" fontWeight="600" fill="var(--foreground)">{q.title}</text>}
      {[0, 0.5, 1].map(f => <g key={f}><path d={`M0 ${q.h * (1 - f)}H${q.w}`} stroke="var(--border)" /><text x="-6" y={q.h * (1 - f) + 4} textAnchor="end" fontSize="11" fontFamily="var(--font-mono)" fill={WORD.dim}>{n(ym * f)}</text></g>)}
      <text y={q.h + 15} fontSize="11" fontFamily="var(--font-mono)" fill={WORD.dim}>0</text><text x={q.w} y={q.h + 15} textAnchor="end" fontSize="11" fontFamily="var(--font-mono)" fill={WORD.dim}>{n(xm)}</text>
      <text x={q.w / 2} y={q.h + 15} textAnchor="middle" fontSize="11.5" fill={WORD.dim}>{q.xlabel}{q.ylabel && ` · up: ${q.ylabel}`}</text>
      {q.series.map((s, i) => { const c = s.tone ? INK[s.tone] : i ? 'var(--series-2)' : 'var(--series-1)', e = s.pts.at(-1); return <g key={s.name}><polyline points={s.pts.map(([a, b]) => `${X(a).toFixed(1)},${Y(b).toFixed(1)}`).join(' ')} fill="none" stroke={c} strokeWidth="2" strokeDasharray={s.dash ? '5 4' : undefined} strokeLinejoin="round" />{e && q.series.length > 1 && <text x={Math.min(q.w - 2, X(e[0]))} y={Math.max(9, Y(e[1]) - 6)} textAnchor="end" fontSize="11.5" fill={s.tone ? WORD[s.tone] : 'var(--foreground)'}>{s.name}</text>}</g> })}
      {q.at !== undefined && <path d={`M${X(q.at)} 0V${q.h}`} stroke="var(--foreground)" strokeDasharray="3 3" />}
    </g>
  )
}
function Lanes({ l, on }: { l: SLanes; on: Act }) {
  const X = (i: number) => (l.w / l.actors.length) * (i + 0.5), Y = (t: number) => 34 + (t / l.span) * (l.h - 42)
  return (
    <g transform={`translate(${l.x} ${l.y})`}>
      {l.actors.map((a, i) => <g key={i}><text x={X(i)} y="14" textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--foreground)">{a}</text><path d={`M${X(i)} 24V${l.h}`} stroke="var(--edge)" strokeWidth="1.2" /></g>)}
      {l.bars?.map((b, i) => <g key={i}><rect x={X(b.actor) - 5} y={Y(b.t0)} width="10" height={Math.max(3, Y(b.t1) - Y(b.t0))} rx="3" fill={wash(b.tone ?? 'warn', 30)} stroke={INK[b.tone ?? 'warn']} />{b.label && <text x={X(b.actor) + 10} y={(Y(b.t0) + Y(b.t1)) / 2 + 4} fontSize="11.5" fill={WORD[b.tone ?? 'warn']}>{b.label}</text>}</g>)}
      {l.now !== undefined && <path className="glide" d={`M0 0H${l.w}`} style={{ transform: `translateY(${Y(l.now)}px)` }} stroke="var(--tint)" opacity="0.5" />}
      {l.msgs.filter(m => l.now === undefined || m.t0 <= l.now).map((m, i) => {
        const full = l.now === undefined ? 1 : Math.min(1, (l.now - m.t0) / Math.max(1e-6, m.t1 - m.t0)), f = m.lost ? Math.min(0.55, full) : full, x1 = X(m.from), y1 = Y(m.t0), x2 = x1 + (X(m.to) - x1) * f, y2 = y1 + (Y(m.t1) - y1) * f, tone = m.lost ? 'bad' : (m.tone ?? 'plain'), s = Math.sign(x2 - x1) || 1, dead = m.lost && full >= 0.55, w = m.label.length * 6.4 + 8
        return <g key={i} {...press(m.act, on, m.label)}><path d={`M${x1} ${y1}L${x2} ${y2}`} stroke={INK[tone]} strokeWidth="1.5" />{dead ? <path d={`M${x2 - 5} ${y2 - 5}l10 10m0-10l-10 10`} stroke={INK.bad} strokeWidth="2" /> : <path d={`M${x2 - s * 7} ${y2 - 4.5}L${x2} ${y2}L${x2 - s * 7} ${y2 + 4}`} fill="none" stroke={INK[tone]} strokeWidth="1.5" />}<rect className="halo" x={(x1 + X(m.to)) / 2 - w / 2} y={(y1 + Y(m.t1)) / 2 - 9} width={w} height="18" rx="4" fill="var(--stage, var(--background))" /><text x={(x1 + X(m.to)) / 2} y={(y1 + Y(m.t1)) / 2 + 4} textAnchor="middle" fontSize="11.5" fontFamily="var(--font-mono)" fill={WORD[tone]}>{m.label}</text></g>
      })}
    </g>
  )
}

/** The part of the canvas that has something on it, so a small picture is drawn large. */
function crop(s: Scene) {
  const r = [...rects(s), ...(s.zones ?? [])], x0 = Math.min(...r.map(a => a.x)) - 14, x1 = Math.max(...r.map(a => a.x + a.w)) + 14, y0 = Math.min(...r.map(a => a.y)) - 14, y1 = Math.max(...r.map(a => a.y + a.h)) + 14, w = Math.max(480, x1 - x0)
  return `${(x0 + x1 - w) / 2} ${y0} ${w} ${y1 - y0}`
}
/** One renderer for every chapter. Items keep their place by id, so a change of state moves them instead of redrawing. */
export default function SceneView({ scene: s, onAct, label, fit }: { scene: Scene; onAct?: (id: string) => void; label?: string; fit?: boolean }) {
  const at = new Map((s.nodes ?? []).map(n => [n.id, n])), h = s.h ?? H, uid = useId()
  const flat = [...(s.nodes ?? []).map(n => n.name + (n.sub ? ` (${n.sub})` : '')), ...(s.tables ?? []).map(t => t.title), ...(s.bars ?? []).flatMap(b => b.items.map(i => `${i.name} ${i.text ?? i.v}`)), ...(s.texts ?? []).map(t => t.t)].filter(Boolean).join('; ')
  return (
    <svg viewBox={fit ? crop(s) : `0 0 ${W} ${h}`} className={fit ? 'scene h-auto max-h-full w-full' : 'scene size-full'} role={onAct ? 'group' : 'img'} aria-label={label ?? s.caption ?? flat}>
      {onAct && <desc>{flat}</desc>}
      {s.zones?.map(z => <g key={z.id}><rect x={z.x} y={z.y} width={z.w} height={z.h} rx="14" fill={z.tone && z.tone !== 'plain' && z.tone !== 'dim' ? `color-mix(in oklab, ${INK[z.tone]} 6%, transparent)` : 'none'} stroke={z.tone ? INK[z.tone] : 'var(--edge)'} strokeDasharray="4 5" />{z.name && <text x={z.x + 14} y={z.y + 20} fontSize="12" fill={WORD[z.tone ?? 'dim']}>{z.name}</text>}</g>)}
      {s.links?.map((l, i) => {
        const a = at.get(l.from), b = at.get(l.to); if (!a || !b) return null
        const c = span(a, b, l.bend), tone = l.cut ? 'bad' : (l.tone ?? 'dim'), [mx, my] = c.at(0.5), [ex, ey] = c.end, key = `${l.from}-${l.to}-${i}`
        return <g key={key} {...press(l.act, onAct, `Link from ${a.name} to ${b.name}${l.label ? ', ' + l.label : ''}`)}>
          {l.act && <path d={c.d} fill="none" stroke="transparent" strokeWidth="18" />}
          <path d={c.d} fill="none" stroke={INK[tone]} strokeWidth="1.4" strokeDasharray={l.cut ? '2 6' : l.dash ? '5 5' : undefined} />
          {!!l.flow && !l.cut && <path d={c.d} fill="none" stroke={tone === 'dim' ? 'var(--foreground)' : INK[tone]} strokeWidth="5" strokeLinecap="round" strokeDasharray="0 20" className="flow" style={{ animationDuration: `${(1.1 / Math.max(0.15, Math.min(3, l.flow))).toFixed(2)}s` }} />}
          {l.arrow && !l.cut && <path d="M-8-4.5 0 0l-8 4.5" fill="none" stroke={INK[tone]} strokeWidth="1.4" transform={`translate(${ex} ${ey}) rotate(${(c.a * 180) / Math.PI})`} />}
          {l.cut && <path d={`M${mx - 6} ${my - 6}l12 12m0-12l-12 12`} stroke={INK.bad} strokeWidth="2" />}
          {l.label && <Tag x={mx} y={l.cut ? my - 18 : my} t={l.label} tone={tone} />}
        </g>
      })}
      {s.lanes?.map(l => <Lanes key={l.id} l={l} on={onAct} />)}
      {s.nodes?.map(n => <Node key={n.id} n={n} on={onAct} />)}
      {s.tables?.map(t => <Table key={t.id} t={t} on={onAct} />)}
      {s.grids?.map(g => <Grid key={g.id} g={g} on={onAct} />)}
      {s.bars?.map(b => <Bars key={b.id} b={b} />)}
      {s.plots?.map(q => <Plot key={q.id} q={q} />)}
      {s.texts?.map(t => <text key={t.id} className="glide" style={{ transform: `translate(${t.x}px,${t.y}px)` }} textAnchor={t.align ?? 'start'} fontSize={TEXT[t.size ?? 'sm']} fontWeight={t.size === 'lg' ? 600 : 400} fontFamily={t.mono ? 'var(--font-mono)' : undefined} fill={t.tone ? WORD[t.tone] : t.size && t.size !== 'sm' ? 'var(--foreground)' : WORD.dim}><Lines t={t.t} dy={TEXT[t.size ?? 'sm'] * 1.4} /></text>)}
      {s.dots?.map(d => { const a = at.get(d.from), b = at.get(d.to); if (!a || !b) return null; const [x, y] = span(a, b).at(Math.max(0, Math.min(1, d.p))); return <g key={uid + d.id} {...press(d.act, onAct, d.label ?? 'Message')}>{d.label ? <Tag x={x} y={y} t={d.label} tone={d.tone} pill /> : <circle className="glide" r="4.5" style={{ transform: `translate(${x}px,${y}px)` }} fill={INK[d.tone ?? 'plain']} />}</g> })}
    </svg>
  )
}
