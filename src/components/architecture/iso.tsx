/** A 2:1 isometric line kit. Faces are filled with the surface colour, so near parts cover far ones. */
const r = (n: number) => Math.round(n * 100) / 100
export type Pt = [number, number]
/** World x/y on the ground, z up, in pixels, measured from (cx, cy). */
export const project = (cx: number, cy: number) => (x: number, y: number, z = 0): Pt => [r(cx + (x - y) * 0.866), r(cy + (x + y) * 0.433 - z)]
export const path = (pts: Pt[], close = true) => 'M' + pts.map(p => p.join(' ')).join('L') + (close ? 'Z' : '')
type P = ReturnType<typeof project>

export function Box({ p, x = 0, y = 0, w, d = w, z = 0, h, edge = 'var(--foreground)', crease = 'var(--lo)', fill = 'var(--card)' }: { p: P; x?: number; y?: number; w: number; d?: number; z?: number; h: number; edge?: string; crease?: string; fill?: string }) {
  const a = w / 2, b = d / 2, t = z + h
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d={path([p(x - a, y - b, t), p(x + a, y - b, t), p(x + a, y - b, z), p(x + a, y + b, z), p(x - a, y + b, z), p(x - a, y + b, t)])} fill={fill} stroke={edge} strokeWidth={1.3} />
      <path d={path([p(x - a, y + b, t), p(x + a, y + b, t), p(x + a, y - b, t)], false) + path([p(x + a, y + b, t), p(x + a, y + b, z)], false)} fill="none" stroke={crease} />
    </g>
  )
}
/** A short stand of cylinders, for storage. */
export function Drum({ cx, cy, rx, h, layers, edge }: { cx: number; cy: number; rx: number; h: number; layers: number; edge: string }) {
  const ry = rx / 2, top = cy - h * layers
  return (
    <g fill="var(--card)" stroke={edge} strokeWidth={1.3}>
      <path d={`M${cx - rx} ${top}V${cy}A${rx} ${ry} 0 0 0 ${cx + rx} ${cy}V${top}`} />
      {Array.from({ length: layers - 1 }, (_, i) => <path key={i} d={`M${cx - rx} ${cy - h * (i + 1)}A${rx} ${ry} 0 0 0 ${cx + rx} ${cy - h * (i + 1)}`} fill="none" stroke="var(--edge)" strokeWidth={1} />)}
      <ellipse cx={cx} cy={top} rx={rx} ry={ry} />
    </g>
  )
}
