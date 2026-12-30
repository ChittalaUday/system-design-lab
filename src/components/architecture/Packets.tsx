import { useEffect, useRef } from 'react'
import { useReactFlowStoreApi } from '@xyflow/react'
import { clock, flights, useTraffic } from '@/simulation/traffic-store'

/**
 * Requests in motion, on one canvas over the diagram. Each dot is a real request from the engine.
 * Real hops take about a millisecond, so at normal speed each is drawn over a third of a second.
 */
export default function Packets() {
  const ref = useRef<HTMLCanvasElement>(null), flow = useReactFlowStoreApi().viewportStore
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const cv = ref.current!, g = cv.getContext('2d')!, root = cv.parentElement!, paths = new Map<string, { d: string; el: SVGPathElement; len: number }>()
    let raf = 0, visible = true, ink = '', bad = '', styled = 0
    const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting }); seen.observe(cv)
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (!visible) return
      if (now - styled > 500) { styled = now; const c = getComputedStyle(document.documentElement); ink = c.getPropertyValue('--foreground'); bad = c.getPropertyValue('--bad') }
      const w = root.clientWidth, h = root.clientHeight, r = devicePixelRatio
      if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r) }
      const { graph, playing, speed, live } = useTraffic.getState(), [tx, ty, k] = flow.getState().transform
      const t = clock.t + (playing ? Math.min(0.2, (now - clock.at) / 1000) * speed : 0), hop = Math.max(0.002, 0.34 * speed)
      const rps = graph.nodes.reduce((a, n) => a + (n.kind === 'client' ? +n.cfg.rps * (n.fault === 'flood' ? 3 : 1) : 0), 0), stride = Math.max(1, Math.ceil((rps * speed) / 45))
      g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.translate(tx, ty); g.scale(k, k)
      let keep = 0
      for (const f of flights) {
        const at = (t - f.t) / hop - f.depth
        if (at > 1.25 || f.req % stride) continue
        flights[keep++] = f
        if (at < 0) continue
        const edge = graph.edges.find(e => e.id === f.edge); if (!edge) continue
        let p = paths.get(f.edge)
        const el = p?.el.isConnected ? p.el : root.querySelector<SVGPathElement>(`[data-edge="${CSS.escape(f.edge)}"]`)
        if (!el) continue
        const d = el.getAttribute('d')!
        if (!p || p.d !== d || p.el !== el) paths.set(f.edge, (p = { d, el, len: el.getTotalLength() }))
        const target = graph.nodes.find(n => n.id === edge.to), lost = edge.cut || target?.fault === 'down' || target?.fault === 'errors' || (live[edge.to]?.queue ?? 0) >= +(target?.cfg.queue ?? Infinity)
        const q = el.getPointAtLength(p.len * Math.min(edge.cut ? 0.5 : 1, at))
        g.globalAlpha = at > 1 ? 1 - (at - 1) * 4 : 1
        g.beginPath(); g.arc(q.x, q.y, lost && at > 1 ? 3 + (at - 1) * 26 : 3, 0, 7)
        if (lost && at > 1) { g.strokeStyle = bad; g.lineWidth = 1.5; g.stroke() } else { g.fillStyle = lost && at > 0.45 ? bad : ink; if (at <= 1) g.fill() }
      }
      flights.length = keep
      g.globalAlpha = 1
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); seen.disconnect() }
  }, [flow])
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 z-[5] size-full" aria-hidden />
}
