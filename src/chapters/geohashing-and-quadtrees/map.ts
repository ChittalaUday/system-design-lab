import type { SPlot, SZone } from '../../scene/types.ts'
import { MH, MW, cellSize, points, type Box, type Leaf, type Pt } from './geo.ts'

type Series = SPlot['series'][number]
export const outline = (b: Box): Pt[] => [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h], [b.x, b.y]]
/** Every line of a regular grid, drawn without lifting the pen. */
export const gridLines = (len: number): Pt[] => {
  const { w, h } = cellSize(len), out: Pt[] = []
  for (let i = 0, up = true; i <= Math.round(MW / w); i++, up = !up) out.push([i * w, up ? 0 : MH], [i * w, up ? MH : 0])
  out.push([MW, 0]); for (let j = 0, left = true; j <= Math.round(MH / h); j++, left = !left) out.push([left ? MW : 0, j * h], [left ? 0 : MW, j * h])
  return out
}
/** The same for a quadtree: every box's cross meets its parent's cross, so one walk covers them all. */
export const treeLines = (t: Leaf): Pt[] => {
  const out: Pt[] = [], mid = (b: Box): Pt => [b.x + b.w / 2, b.y + b.h / 2]
  const walk = (n: Leaf) => {
    if (!n.kids) return
    const [x, y] = mid(n.box), { box: b } = n
    for (const p of [[b.x, y], [x, b.y], [b.x + b.w, y], [x, b.y + b.h]] as Pt[]) out.push([x, y], p, [x, y])
    for (const k of n.kids) if (k.kids) { const [kx] = mid(k.box); out.push([x, y], [kx, y]); walk(k); out.push([kx, y], [x, y]) }
  }
  out.push(...outline(t.box)); const [x, y] = mid(t.box); out.push([0, y], [x, y]); walk(t)
  return out
}
/** Shops as small dots, for a plot at (x, y) that shows `box` at `k` pixels to the km. */
export const dots = (id: string, n: number, box: Box, x: number, y: number, h: number, k: number, r = 1.2): SZone[] =>
  points(n).flatMap((p, i) => p[0] >= box.x && p[0] <= box.x + box.w && p[1] >= box.y && p[1] <= box.y + box.h ? [{ id: id + i, x: x + (p[0] - box.x) * k - r / 2, y: y + h - (p[1] - box.y) * k - r / 2, w: r, h: r, tone: 'plain' as const }] : [])
export const mark = (p: Pt, r: number): Pt[] => [[p[0] - r, p[1]], [p[0], p[1] + r], [p[0] + r, p[1]], [p[0], p[1] - r], [p[0] - r, p[1]]]
/** Lines without a printed name still need different names. */
export const plain = (s: Omit<Series, 'name'>[]): Series[] => s.map((x, i) => ({ ...x, name: ' '.repeat(i + 1) }))
