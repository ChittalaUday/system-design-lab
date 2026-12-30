import { rng } from './core.ts'

/** Consistent hashing: placement is a pure function of the model, and the cache simulation runs on top of it. */
export interface RingNode { id: string; name: string; shift: number }
export interface RingModel { strategy: 'mod' | 'ring'; nodes: RingNode[]; vnodes: number; copies: number; salt: number }
export interface Token { h: number; node: number }
export const KEYS = 2000, RATE = 2000, DB_LIMIT = 400

/** FNV-1a with a final mix, as a position on the ring from 0 to 1. */
export function hash(s: string, salt = 0) {
  let h = 2166136261 ^ salt
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
export const tokens = (m: RingModel): Token[] =>
  m.nodes.flatMap((n, node) => Array.from({ length: m.vnodes }, (_, v) => ({ h: (hash(`${n.id}#${v}`, m.salt) + n.shift + 1) % 1, node }))).sort((a, b) => a.h - b.h)

/** The first token at or after h, wrapping past the top. */
export function find(ts: Token[], h: number) {
  let lo = 0, hi = ts.length
  while (lo < hi) { const mid = (lo + hi) >> 1; if (ts[mid].h < h) lo = mid + 1; else hi = mid }
  return lo % ts.length
}
/** Node indexes that hold a key: the owner, then the next distinct nodes clockwise. */
export function owners(m: RingModel, ts: Token[], h: number): number[] {
  const n = m.nodes.length, want = Math.min(m.copies, n)
  if (!n) return []
  if (m.strategy === 'mod') return Array.from({ length: want }, (_, i) => (Math.floor(h * 4294967296) + i) % n)
  const out: number[] = []
  for (let i = find(ts, h); out.length < want; i = (i + 1) % ts.length) if (!out.includes(ts[i].node)) out.push(ts[i].node)
  return out
}
export const keyHashes = (salt = 0) => Array.from({ length: KEYS }, (_, i) => hash('key-' + i, salt))

export interface Placement { model: RingModel; tokens: Token[]; owners: string[][]; load: Record<string, number>; hashes: number[] }
export function place(m: RingModel): Placement {
  const ts = tokens(m), hashes = keyHashes(m.salt), load: Record<string, number> = Object.fromEntries(m.nodes.map(n => [n.id, 0]))
  const own = hashes.map(h => owners(m, ts, h).map(i => m.nodes[i].id))
  for (const o of own) if (o.length) load[o[0]]++
  return { model: m, tokens: ts, owners: own, load, hashes }
}
/** Share of keys whose first owner changed. */
export const moved = (a: Placement, b: Placement) => diff(a, b).size / KEYS
/** Which keys changed first owner. */
export const diff = (a: Placement, b: Placement) => new Set(a.owners.flatMap((o, i) => (o[0] !== b.owners[i][0] ? [i] : [])))
export const nodes = (n: number): RingNode[] => Array.from({ length: n }, (_, i) => ({ id: 'cache-' + 'abcdefgh'[i], name: 'ABCDEFGH'[i], shift: 0 }))
export const imbalance = (p: Placement) => { const v = Object.values(p.load); return v.length ? Math.max(...v) / (KEYS / v.length) : 0 }

export interface RingPoint { t: number; db: number; hit: number }
/** Cache nodes in front of a database. A read tries the first owner that is alive; a miss goes to the database and refills every owner. */
export class RingSim {
  t = 0
  series: RingPoint[] = []
  place: Placement
  warm: Set<string>[]
  private rand: () => number
  constructor(m: RingModel, seed = 7) {
    this.rand = rng(seed)
    this.place = place(m)
    this.warm = this.place.owners.map(o => new Set(o))
  }
  setModel(m: RingModel) {
    this.place = place(m)
    const alive = new Set(m.nodes.map(n => n.id))
    for (const w of this.warm) for (const id of w) if (!alive.has(id)) w.delete(id)
  }
  /** One tick is 100 ms of traffic. */
  tick() {
    const n = RATE / 10
    let miss = 0
    for (let i = 0; i < n; i++) {
      const k = Math.floor(this.rand() * KEYS), own = this.place.owners[k]
      if (!own.length || !this.warm[k].has(own[0])) { miss++; for (const o of own) this.warm[k].add(o) }
    }
    this.t = Math.round((this.t + 0.1) * 10) / 10
    this.series.push({ t: this.t, db: miss * 10, hit: (1 - miss / n) * 100 })
  }
}

/** A run is its starting model plus a dated list of changes, so any moment can be rebuilt exactly. */
export interface Change { at: number; model: RingModel; kind: string; text: string }
export const replay = (changes: Change[], to: number) => {
  const sim = new RingSim(changes[0].model)
  let k = 1
  for (let t = 0; ; t++) {
    // Within one tick, only the end of a drag matters. Different kinds of change each count: losing a cache empties it.
    for (; k < changes.length && changes[k].at <= t; k++) if (changes[k + 1]?.at !== changes[k].at || changes[k + 1].kind !== changes[k].kind) sim.setModel(changes[k].model)
    if (t >= to) return sim
    sim.tick()
  }
}

export interface RingCheck { id: string; name: string; pass: boolean; got: string; want: string }
export function gradeRing(m: RingModel, salts: number[]): RingCheck[] {
  const n = m.nodes.length
  const runs = salts.map(salt => {
    const base = { ...m, salt }, p = place(base)
    const added = place({ ...base, nodes: [...m.nodes, { id: 'new-node', name: 'new', shift: 0 }] })
    const deaths = m.nodes.map(d => ({ ...base, nodes: m.nodes.filter(x => x !== d) }))
    let db = 0
    const sim = new RingSim(base, salt)
    sim.setModel(deaths[salt % n] ?? base)
    for (let i = 0; i < 10; i++) { sim.tick(); db = Math.max(db, sim.series.at(-1)!.db) }
    return { add: moved(p, added), skew: imbalance(p), after: Math.max(...deaths.map(d => Math.max(...Object.values(place(d).load), 0))) / (KEYS / n), db }
  })
  const worst = (k: keyof (typeof runs)[0]) => Math.max(...runs.map(r => r[k]))
  const pct = (x: number) => (x * 100).toFixed(0) + '%', ideal = 1 / (n + 1)
  return [
    { id: 'add', name: 'Adding a node moves few keys', pass: worst('add') <= ideal * 1.4, got: pct(worst('add')) + ' moved', want: 'at most ' + pct(ideal * 1.4) },
    { id: 'skew', name: 'No node carries far more than its share', pass: worst('skew') <= 1.35, got: worst('skew').toFixed(2) + '× fair share', want: 'at most 1.35×' },
    { id: 'after', name: 'After any one node dies, survivors have room', pass: worst('after') <= 1.8, got: worst('after').toFixed(2) + '× normal share', want: 'at most 1.80×' },
    { id: 'db', name: 'The database survives a node death', pass: worst('db') <= DB_LIMIT, got: worst('db') + ' reads/s', want: `at most ${DB_LIMIT}/s` },
    { id: 'mem', name: 'Budget: at most 1,000 ring positions and 2 copies', pass: (m.strategy === 'mod' || n * m.vnodes <= 1000) && m.copies <= 2, got: `${m.strategy === 'mod' ? 0 : (n * m.vnodes).toLocaleString('en')} positions, ${m.copies} ${m.copies === 1 ? 'copy' : 'copies'}`, want: 'within budget' },
  ]
}
