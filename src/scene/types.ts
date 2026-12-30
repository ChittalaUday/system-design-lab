/** The picture language. Lessons and labs describe what to draw; SceneView draws it. The canvas is 720 wide. */
export type Tone = 'plain' | 'dim' | 'info' | 'ok' | 'warn' | 'bad'
export type Kind = 'user' | 'users' | 'phone' | 'laptop' | 'server' | 'lb' | 'cache' | 'db' | 'queue' | 'disk' | 'box' | 'cloud' | 'doc' | 'key' | 'lock' | 'book' | 'shop' | 'van'
/** x and y are the centre. A node covers about 96 x 92 including its name. `act` makes it clickable. */
export interface SNode { id: string; kind: Kind; x: number; y: number; name: string; sub?: string; tone?: Tone; fill?: number; stack?: number; off?: boolean; act?: string }
export interface SLink { from: string; to: string; label?: string; tone?: Tone; dash?: boolean; cut?: boolean; flow?: number; arrow?: boolean; bend?: number; act?: string }
/** Something on its way: `p` runs from 0 (at `from`) to 1 (at `to`). */
export interface SDot { id: string; from: string; to: string; p: number; label?: string; tone?: Tone; act?: string }
export interface STable { id: string; x: number; y: number; title?: string; cols: string[]; rows: (string | number)[][]; w?: number; marks?: Record<string, Tone>; act?: string }
export interface SCell { t?: string; tone?: Tone; act?: string; solid?: boolean }
export interface SGrid { id: string; x: number; y: number; cols: number; size?: number; wide?: number; title?: string; cells: SCell[] }
export interface SBars { id: string; x: number; y: number; w: number; title?: string; max?: number; limit?: number; items: { name: string; v: number; text?: string; tone?: Tone }[] }
export interface SPlot { id: string; x: number; y: number; w: number; h: number; title?: string; xlabel?: string; ylabel?: string; series: { name: string; pts: [number, number][]; tone?: Tone; dash?: boolean }[]; at?: number; xmax?: number; ymax?: number }
export interface SLanes { id: string; x: number; y: number; w: number; h: number; actors: string[]; span: number; now?: number; msgs: { from: number; to: number; t0: number; t1: number; label: string; tone?: Tone; lost?: boolean; act?: string }[]; bars?: { actor: number; t0: number; t1: number; tone?: Tone; label?: string }[] }
export interface SText { id: string; x: number; y: number; t: string; tone?: Tone; size?: 'sm' | 'md' | 'lg'; align?: 'start' | 'middle' | 'end'; mono?: boolean }
export interface SZone { id: string; x: number; y: number; w: number; h: number; name?: string; tone?: Tone }
export interface Scene {
  h?: number; caption?: string
  zones?: SZone[]; links?: SLink[]; nodes?: SNode[]; dots?: SDot[]; tables?: STable[]; grids?: SGrid[]; bars?: SBars[]; plots?: SPlot[]; lanes?: SLanes[]; texts?: SText[]
}
export const W = 720, H = 460, ROW = 23, BAR = 26
export const TEXT = { sm: 12, md: 14, lg: 20 }
export const tableCols = (t: STable) => {
  const raw = t.cols.map((c, i) => Math.max(String(c).length, ...t.rows.map(r => String(r[i] ?? '').length)) * 7 + 18), sum = raw.reduce((a, b) => a + b, 0)
  return t.w && t.w > sum ? raw.map(c => (c * t.w!) / sum) : raw
}
export const gridSize = (g: SGrid) => { const s = g.size ?? 30, w = g.wide ?? s, rows = Math.ceil(g.cells.length / g.cols); return { s, w, rows, W: g.cols * w, H: rows * s } }

export interface Rect { id: string; x: number; y: number; w: number; h: number }
/** What each item covers, so a test can catch things drawn off the canvas or on top of each other. */
export function rects(s: Scene): Rect[] {
  const len = (t: string) => Math.max(...t.split('\n').map(l => l.length))
  return [
    ...(s.nodes ?? []).map(n => { const w = Math.max(58, len(n.name) * 7.2, len(n.sub ?? '') * 6.2); return { id: n.id, x: n.x - w / 2, y: n.y - 40 - (n.stack ? 14 : 0), w, h: 78 + (n.sub ? 14 : 0) + (n.fill !== undefined ? 8 : 0) } }),
    ...(s.tables ?? []).map(t => ({ id: t.id, x: t.x, y: t.y - (t.title ? 20 : 0), w: tableCols(t).reduce((a, b) => a + b, 0), h: (t.rows.length + 1) * ROW + (t.title ? 20 : 0) })),
    ...(s.grids ?? []).map(g => { const z = gridSize(g); return { id: g.id, x: g.x, y: g.y - (g.title ? 20 : 0), w: Math.max(z.W, len(g.title ?? '') * 7), h: z.H + (g.title ? 20 : 0) } }),
    ...(s.bars ?? []).map(b => ({ id: b.id, x: b.x, y: b.y - (b.title ? 20 : 0), w: b.w, h: b.items.length * BAR + (b.title ? 20 : 0) })),
    ...(s.plots ?? []).map(p => ({ id: p.id, x: p.x - 36, y: p.y - (p.title ? 22 : 0), w: p.w + 36, h: p.h + 32 + (p.title ? 22 : 0) })),
    ...(s.lanes ?? []).map(l => ({ id: l.id, x: l.x, y: l.y, w: l.w, h: l.h })),
    ...(s.texts ?? []).map(t => { const z = TEXT[t.size ?? 'sm'], w = len(t.t) * z * (t.mono ? 0.6 : 0.54), n = t.t.split('\n').length; return { id: t.id, x: t.x - (t.align === 'middle' ? w / 2 : t.align === 'end' ? w : 0), y: t.y - z, w, h: n * z * 1.4 } }),
  ]
}
/** Problems a person would see: bad numbers, dangling links, items off the canvas, items covering each other. */
export function lint(s: Scene): string[] {
  const out: string[] = [], ids = new Set((s.nodes ?? []).map(n => n.id)), R = rects(s), h = s.h ?? H, seen = new Set<string>()
  JSON.stringify(s, (k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) out.push(`"${k}" is not a finite number`); return v })
  for (const r of [...R, ...(s.zones ?? [])]) { if (seen.has(r.id)) out.push(`id "${r.id}" is used twice`); seen.add(r.id) }
  for (const l of [...(s.links ?? []), ...(s.dots ?? [])]) for (const e of [l.from, l.to]) if (!ids.has(e)) out.push(`link or dot refers to missing node "${e}"`)
  for (const r of [...R, ...(s.zones ?? [])]) if (r.x < -2 || r.y < -2 || r.x + r.w > W + 2 || r.y + r.h > h + 2) out.push(`"${r.id}" leaves the canvas: x ${r.x.toFixed(0)}..${(r.x + r.w).toFixed(0)} of 0..${W}, y ${r.y.toFixed(0)}..${(r.y + r.h).toFixed(0)} of 0..${h}`)
  const plots = new Set((s.plots ?? []).map(p => p.id)), notes = new Set((s.texts ?? []).map(t => t.id)) // text on a plot is an annotation
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j]; if (plots.has(a.id) && notes.has(b.id)) continue; const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (ox > 5 && oy > 5) out.push(`"${a.id}" and "${b.id}" overlap by ${ox.toFixed(0)} x ${oy.toFixed(0)}`) }
  for (const g of s.grids ?? []) { const z = gridSize(g); for (const c of g.cells) if (c.t && c.t.length * 6.6 > z.w + 2) { out.push(`"${g.id}": "${c.t}" does not fit a cell ${z.w} wide`); break } }
  return out
}
