import { rng } from '../../lab/kit.ts'

// The map: 16 geohash cells of length 4 around the point where the Greenwich meridian crosses 51.504° north.
// About 97 km by 78 km, treated as flat (good to well under 1% at this size). 400 made-up collection points: 60% in the city.
const ALPHABET = '0123456789bcdefghjkmnpqrstuvwxyz'
export const LON0 = -0.703125, LAT0 = 51.15234375, KLON = 111.2 * Math.cos((51.504 * Math.PI) / 180), KLAT = 111.2
export const MW = 1.40625 * KLON, MH = 0.703125 * KLAT
export interface Box { x: number; y: number; w: number; h: number }
export type Pt = [number, number]
/** The interleaved bits: longitude first, then latitude, each one halving what is left. */
export const bitsOf = (lat: number, lon: number, len: number) => {
  let a = -180, b = 180, c = -90, d = 90; const out: number[] = []
  for (let i = 0; i < len * 5; i++) {
    if (i % 2 === 0) { const m = (a + b) / 2, up = lon >= m; out.push(+up); if (up) a = m; else b = m }
    else { const m = (c + d) / 2, up = lat >= m; out.push(+up); if (up) c = m; else d = m }
  }
  return out
}
export const encode = (lat: number, lon: number, len: number) => { const b = bitsOf(lat, lon, len); return Array.from({ length: len }, (_, i) => ALPHABET[parseInt(b.slice(i * 5, i * 5 + 5).join(''), 2)]).join('') }
/** Cell size in km on this map. */
export const cellSize = (len: number) => { const n = len * 5; return { w: (360 / 2 ** Math.ceil(n / 2)) * KLON, h: (180 / 2 ** Math.floor(n / 2)) * KLAT } }
export const hashAt = (p: Pt, len: number) => encode(LAT0 + p[1] / KLAT, LON0 + p[0] / KLON, len)
export const boxAt = (p: Pt, len: number): Box => { const { w, h } = cellSize(len), ox = (LON0 + 180) * KLON, oy = (LAT0 + 90) * KLAT, x = Math.floor((p[0] + ox) / w + 1e-9) * w - ox, y = Math.floor((p[1] + oy) / h + 1e-9) * h - oy; return { x, y, w, h } }
/** The cell and its eight neighbours, from top left to bottom right. */
export const nine = (p: Pt, len: number) => { const b = boxAt(p, len); return [1, 0, -1].flatMap(j => [-1, 0, 1].map(i => { const q: Pt = [b.x + b.w * (i + 0.5), b.y + b.h * (j + 0.5)]; return { hash: hashAt(q, len), box: boxAt(q, len) } })) }

const all: Pt[] = (() => {
  const r = rng(41), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185 * r()), out: Pt[] = []
  const put = (x: number, y: number) => { if (x > 0.3 && y > 0.3 && x < MW - 0.3 && y < MH - 0.3) out.push([+x.toFixed(2), +y.toFixed(2)]) }
  while (out.length < 240) put(43 + g() * 7, 39.5 + g() * 5.5)
  while (out.length < 400) put(r() * MW, r() * MH)
  while (out.length < 600) put(43 + g() * 6, 39.5 + g() * 5)
  return out
})()
export const points = (n: number) => all.slice(0, n)
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
const cache = new Map<string, Map<string, number[]>>()
/** What an ordinary index on the geohash column gives you: name of cell to points in it. */
export const cells = (n: number, len: number) => { const k = n + ':' + len; let m = cache.get(k); if (!m) { m = new Map(); points(n).forEach((p, i) => { const h = hashAt(p, len); m!.set(h, [...(m!.get(h) ?? []), i]) }); cache.set(k, m) } return m }

export interface Leaf { box: Box; ids: number[]; depth: number; kids?: Leaf[] }
const trees = new Map<string, Leaf>()
export const tree = (n: number, bucket: number) => {
  const k = n + ':' + bucket; let t = trees.get(k)
  if (!t) {
    const P = points(n), grow = (box: Box, ids: number[], depth: number): Leaf => {
      if (ids.length <= bucket || depth >= 9) return { box, ids, depth }
      const w = box.w / 2, h = box.h / 2, cx = box.x + w, cy = box.y + h
      return { box, ids, depth, kids: [[0, 1], [1, 1], [0, 0], [1, 0]].map(([i, j]) => grow({ x: box.x + i * w, y: box.y + j * h, w, h }, ids.filter(q => +(P[q][0] >= cx) === i && +(P[q][1] >= cy) === j), depth + 1)) }
    }
    trees.set(k, t = grow({ x: 0, y: 0, w: MW, h: MH }, P.map((_, i) => i), 0))
  }
  return t
}
export const nodes = (t: Leaf): number => 1 + (t.kids ?? []).reduce((a, k) => a + nodes(k), 0)
const away = (p: Pt, b: Box) => Math.hypot(Math.max(b.x - p[0], 0, p[0] - b.x - b.w), Math.max(b.y - p[1], 0, p[1] - b.y - b.h))
const inside = (p: Pt, b: Box) => Math.min(p[0] - b.x, b.x + b.w - p[0], p[1] - b.y, b.y + b.h - p[1])

export interface Found { best: number; km: number; boxes: Box[]; read: number; sure: boolean }
const closest = (P: Pt[], p: Pt, ids: number[]) => ids.reduce((m, i) => { const d = dist(P[i], p); return d < m.km ? { best: i, km: d } : m }, { best: -1, km: Infinity })
export const nearest = (n: number, p: Pt) => closest(points(n), p, points(n).map((_, i) => i))
/** Read the reader's cell, any others named in `open`, or all nine; optionally drop a letter until the answer is certain. */
export function byHash(n: number, p: Pt, len: number, around: boolean, widen: boolean, open: string[] = []): Found {
  const P = points(n), boxes: Box[] = []; let read = 0
  for (let l = len; ; l--) {
    const near = nine(p, l), use = around ? near : near.filter((c, i) => i === 4 || open.includes(c.hash)), ids = use.flatMap(c => cells(n, l).get(c.hash) ?? [])
    const got = closest(P, p, ids), c = near[4].box, edge = around ? inside(p, { x: c.x - c.w, y: c.y - c.h, w: c.w * 3, h: c.h * 3 }) : inside(p, c), sure = got.km <= edge // anything closer would have been inside what we read
    boxes.push(...use.map(c => c.box)); read += ids.length
    if (sure || !widen || l <= 2) return { ...got, boxes, read, sure }
  }
}
/** Open the closest box first. Stop when no unopened box could hold anything closer. */
export function byTree(n: number, p: Pt, bucket: number): Found {
  const P = points(n), queue = [tree(n, bucket)], boxes: Box[] = []; let best = { best: -1, km: Infinity }, read = 0
  while (queue.length) {
    queue.sort((a, b) => away(p, a.box) - away(p, b.box)); const t = queue.shift()!
    if (away(p, t.box) >= best.km) break
    if (t.kids) { queue.push(...t.kids); continue }
    boxes.push(t.box); read += t.ids.length; const got = closest(P, p, t.ids); if (got.km < best.km) best = got
  }
  return { ...best, boxes, read, sure: true }
}
