import { useEffect, useRef, useState } from 'react'
import { find, owners, type Placement } from '@/simulation/ring'

export const TONES = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)', 'var(--c7)', 'var(--c8)']
const S = 440, C = S / 2, R = 164
const at = (h: number, r: number): [number, number] => [C + Math.sin(h * Math.PI * 2) * r, C - Math.cos(h * Math.PI * 2) * r]
export const toneOf = (id: string) => TONES[(id.charCodeAt(id.length - 1) - 97 + TONES.length) % TONES.length]

/**
 * Keys sit on the ring where their hash puts them and belong to the next cache clockwise.
 * Keys and markers are on a canvas (there can be thousands); caches are real, focusable elements on top.
 */
export default function HashRing({ place, probe, changed, onShift, label }: { place: Placement; probe?: number | null; changed?: Set<number>; onShift?: (id: string, shift: number) => void; label?: string }) {
  const cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), [drag, setDrag] = useState<string | null>(null), [theme, setTheme] = useState(0)
  const { model: m, tokens: ts, hashes, owners: own } = place, ring = m.strategy === 'ring'
  useEffect(() => { const o = new MutationObserver(() => setTheme(t => t + 1)); o.observe(document.documentElement, { attributeFilter: ['class'] }); return () => o.disconnect() }, [])
  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')!, k = Math.min(3, devicePixelRatio * 1.5), css = getComputedStyle(document.documentElement)
    const color = (id: string) => css.getPropertyValue(toneOf(id).slice(4, -1)).trim() || '#888'
    const inks = Object.fromEntries(m.nodes.map(n => [n.id, color(n.id)])), still = matchMedia('(prefers-reduced-motion: reduce)').matches
    c.width = c.height = S * k
    let raf = 0; const t0 = performance.now()
    const draw = (now: number) => {
      const p = changed?.size && !still ? Math.min(1, (now - t0) / 700) : 1, ease = 1 - (1 - p) ** 3
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, S, S)
      g.lineWidth = 1.2; g.strokeStyle = css.getPropertyValue('--lo'); g.beginPath(); g.arc(C, C, R, 0, 7); g.stroke()
      hashes.forEach((h, i) => {
        if (!own[i].length) return
        const moved = changed?.has(i), out = moved ? 14 + (1 - ease) * 26 : 14
        const [x, y] = at(h, R - out), [x2, y2] = at(h, R - out - (moved ? 9 : 7))
        g.strokeStyle = inks[own[i][0]]; g.globalAlpha = moved ? 1 : changed?.size ? 0.34 : 0.75; g.lineWidth = moved ? 1.6 : 1.1
        g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke()
      })
      g.globalAlpha = 1
      if (ring && m.vnodes > 1) for (const t of ts) { const [x, y] = at(t.h, R - 5), [x2, y2] = at(t.h, R + 5); g.strokeStyle = inks[m.nodes[t.node].id]; g.lineWidth = Math.max(0.7, 3 - m.vnodes / 60); g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke() }
      if (p < 1) raf = requestAnimationFrame(draw)
    }
    draw(performance.now())
    return () => cancelAnimationFrame(raf)
  }, [place, changed, theme])

  const single = ring && m.vnodes === 1
  const spots = m.nodes.map((n, i) => ({ n, h: single ? ts.find(t => t.node === i)!.h : (i + 0.5) / m.nodes.length }))
  const hold = probe == null || !m.nodes.length ? [] : owners(m, ts, probe).map(i => m.nodes[i]), stop = probe == null || !ring || !ts.length ? null : ts[find(ts, probe)].h
  const move = (e: React.PointerEvent, id: string, from: number) => {
    if (drag !== id) return
    const b = box.current!.getBoundingClientRect(), a = Math.atan2(e.clientX - b.left - b.width / 2, -(e.clientY - b.top - b.height / 2)) / (Math.PI * 2), n = m.nodes.find(x => x.id === id)!
    onShift!(id, (((a - from + n.shift) % 1) + 1) % 1)
  }
  const arc = probe != null && stop != null ? ((stop - probe + 1) % 1) : 0
  return (
    <div ref={box} className="relative mx-auto aspect-square w-[min(100cqw,100cqh)]" role="group" aria-label={label ?? 'Hash ring'}>
      <canvas ref={cv} className="absolute inset-0 size-full" aria-hidden />
      {probe != null && <svg viewBox={`0 0 ${S} ${S}`} className="absolute inset-0 size-full" aria-hidden>
        {ring && arc > 0 && <path key={probe} d={`M${at(probe, R + 14).join(' ')}A${R + 14} ${R + 14} 0 ${arc > 0.5 ? 1 : 0} 1 ${at(stop!, R + 14).join(' ')}`} fill="none" stroke="var(--tint)" strokeWidth="2.5" strokeLinecap="round" pathLength={1} className="walk" />}
        <circle cx={at(probe, R - 18)[0]} cy={at(probe, R - 18)[1]} r="5" fill="var(--tint)" stroke="var(--background)" strokeWidth="2" />
      </svg>}
      {spots.map(({ n, h }) => {
        const [x, y] = at(h, single ? R : R + 37), rank = hold.indexOf(n), movable = single && onShift
        return (
          <button key={n.id} type="button" disabled={!movable} aria-label={`${n.name}, ${Math.round((place.load[n.id] / hashes.length) * 100)}% of keys${movable ? '. Arrow keys move it round the ring.' : ''}`}
            onPointerDown={e => { if (!movable) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag(n.id) }} onPointerMove={e => move(e, n.id, h)} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}
            onKeyDown={e => { const d = e.key === 'ArrowRight' ? 0.01 : e.key === 'ArrowLeft' ? -0.01 : 0; if (d && movable) { e.preventDefault(); onShift(n.id, (n.shift + d + 1) % 1) } }}
            className={`absolute grid -translate-x-1/2 -translate-y-1/2 touch-none place-items-center rounded-full border-2 bg-card text-[0.8125rem] font-semibold !cursor-default disabled:text-foreground ${single ? 'size-10' : 'size-9'} ${movable ? (drag === n.id ? '!cursor-grabbing shadow-lg' : '!cursor-grab hover:shadow-md') : ''} ${drag ? '' : 'transition-[left,top,box-shadow,scale] duration-500'} ${rank === 0 ? 'scale-115 ring-3 ring-tint/40' : rank > 0 ? 'ring-3 ring-tint/20' : ''}`}
            style={{ left: `${(x / S) * 100}%`, top: `${(y / S) * 100}%`, borderColor: toneOf(n.id) }}>{n.name}</button>
        )
      })}
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center text-sm"><div className="max-w-36">
        {probe != null && hold.length ? <><p className="text-muted-foreground">{ring ? 'Next one clockwise' : `hash % ${m.nodes.length}`}</p><p className="text-lg font-semibold">Cache {hold[0].name}</p>{hold.length > 1 && <p className="text-muted-foreground">copy on {hold.slice(1).map(x => x.name).join(', ')}</p>}</>
          : <p className="text-muted-foreground">{ring ? 'Each key belongs to the next cache clockwise' : `Each key goes to hash % ${m.nodes.length}`}</p>}
      </div></div>
    </div>
  )
}
