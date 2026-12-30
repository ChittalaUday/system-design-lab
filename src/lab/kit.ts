import type { Scene, Tone } from '../scene/types.ts'
import type { Question } from '../components/challenges/types.ts'

/**
 * The lab kit. A chapter describes a small system as data and pure functions; everything else
 * (time, rewind, charts, missions, tests, rewards) is shared. See AUTHORING.md.
 */
export type Cfg = Record<string, number | string | boolean>
export type Rnd = () => number
export type Control =
  | { id: string; label: string; kind: 'number'; min: number; max: number; step?: number; unit?: string; note?: string }
  | { id: string; label: string; kind: 'toggle'; note?: string }
  | { id: string; label: string; kind: 'choice'; options: { value: string; label: string }[]; note?: string }
/** `run` may change both the state and the settings it is given; they are copies. */
export interface Action<S, C> { id: string; label: string; tone?: 'bad' | 'ok'; hidden?: boolean; when?: (s: S, c: C) => boolean; run: (s: S, c: C, rnd: Rnd, arg: string) => S | void }
export interface Frame<S, C> { t: number; s: S; c: C }
export interface History<S, C> {
  s: S; c: C; t: number
  /** How often an action was run, or a control changed, since this step opened. */
  used: (id: string) => number
  frames: Frame<S, C>[]
  /** True when at least n ticks have passed and the condition held for all of the last n. */
  held: (n: number, ok: (s: S, c: C) => boolean) => boolean
  /** True if the condition held at any moment since this step opened. */
  ever: (ok: (s: S, c: C) => boolean) => boolean
}
export type Move = ['set', Cfg] | ['do', string, string?] | ['wait', number]
export interface Mission<S, C> {
  title: string; say: string; setup?: { cfg?: Partial<C>; script?: Move[] }
  tasks: { text: string; done: (h: History<S, C>) => boolean }[]
  hints: string[]; learned: string
  /** One way to do it. Played back by "Show me", and run by the tests. */
  solve: Move[]
}
export interface Check { name: string; pass: boolean; got: string; want: string }
export interface Lab<S, C extends Cfg> {
  /** Simulated time per tick and its unit. `still` labs have no clock: only actions and settings change them. */
  dt?: number; unit?: string; ms?: number; still?: boolean
  cfg: C; controls: (Control & { when?: (c: C, s: S) => boolean })[]
  init: (c: C, rnd: Rnd) => S
  step?: (s: S, c: C, rnd: Rnd, t: number) => S | void
  actions?: Action<S, C>[]
  view: (s: S, c: C, t: number) => Scene
  /** One plain sentence about what is happening right now. */
  say: (s: S, c: C) => string
  readouts: (s: S, c: C) => { name: string; value: string; tone?: Tone }[]
  charts?: { title: string; unit?: string; floor: number; limit?: { value: number; label: string }; series: { name: string; get: (s: S, c: C) => number }[] }[]
  missions: { explore: Mission<S, C>; simulate: Mission<S, C>; break: Mission<S, C>; fix: Mission<S, C> }
  prove: {
    title: string; say: string; start?: Partial<C>; hints: string[]
    /** Grade a design. Must be deterministic; use `run` with several seeds. */
    checks: (c: C) => Check[]
    answer: Partial<C>; wrong: Partial<C>[]
    questions: Question[]; model: string; checklist: string[]; compare: { head: string[]; rows: string[][] }
  }
}

/** Mulberry32: small, fast and the same everywhere. */
export const rng = (seed: number): Rnd => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
/** Percentile of a list, 0 to 1. */
export const pct = (a: number[], q: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))] }
export const num = (v: number, d = 0) => v.toLocaleString('en', { maximumFractionDigits: d, minimumFractionDigits: d })
export const poisson = (mean: number, rnd: Rnd) => { if (mean > 40) { const g = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.283185 * rnd()); return Math.max(0, Math.round(mean + g * Math.sqrt(mean))) } const l = Math.exp(-mean); let k = 0, p = 1; do { k++; p *= rnd() } while (p > l); return k - 1 }

/** Copies a lab's state on every tick, several times faster than structuredClone. State is plain data in which nothing appears twice; check.ts makes sure. */
export const copy = <T>(v: T): T => {
  if (typeof v !== 'object' || v === null) return v
  if (Array.isArray(v)) return v.map(copy) as T
  if (Object.getPrototypeOf(v) !== Object.prototype) return structuredClone(v)
  const o: any = {}; for (const k in v) o[k] = copy(v[k]); return o
}
const MAX = 1500
/** One run of a lab: a list of frames. Rewinding is moving `i`; acting in the past drops what came after. */
export class Run<S, C extends Cfg> {
  frames: Frame<S, C>[]; i = 0; log: { t: number; tone: 'bad' | 'ok' | 'info'; text: string }[] = []
  private counts: Record<string, number> = {}
  private base = 0
  private lab: Lab<S, C>; private seed: number
  constructor(lab: Lab<S, C>, setup: Mission<S, C>['setup'] = {}, seed = 1) {
    this.lab = lab; this.seed = seed
    const c = { ...lab.cfg, ...setup.cfg }
    this.frames = [{ t: 0, s: lab.init(c, rng(seed * 7919)), c }]
    for (const m of setup.script ?? []) this.move(m)
    this.base = this.i; this.counts = {}
  }
  get now() { return this.frames[this.i] }
  get full() { return this.frames.length >= MAX }
  private push(f: Frame<S, C>) { this.frames = [...this.frames.slice(0, this.i + 1), f]; this.i++; this.base = Math.min(this.base, this.i); this.log = this.log.filter(l => l.t <= f.t) }
  private rnd() { return rng(this.seed * 104729 + this.i * 7907) }
  tick(n = 1) {
    if (!this.lab.step) return
    for (let k = 0; k < n; k++) {
      if (this.i < this.frames.length - 1) { this.i++; continue }
      if (this.full) return
      const { s, c, t } = this.now, next = copy(s), at = +(t + (this.lab.dt ?? 1)).toFixed(6)
      const f = { t: at, s: (this.lab.step(next, c, this.rnd(), at) ?? next) as S, c }
      this.frames.push(f); this.i++
    }
  }
  set(patch: Partial<C>) {
    const { s, c, t } = this.now
    for (const k of Object.keys(patch)) this.counts[k] = (this.counts[k] ?? 0) + 1
    this.push({ t, s, c: { ...c, ...patch } })
    const k = Object.keys(patch)[0], ctl = this.lab.controls.find(x => x.id === k), v = patch[k]
    if (ctl) this.log.push({ t, tone: 'info', text: `${ctl.label}: ${ctl.kind === 'toggle' ? (v ? 'on' : 'off') : ctl.kind === 'choice' ? ctl.options.find(o => o.value === v)?.label ?? v : v + (ctl.unit ? ' ' + ctl.unit : '')}` })
  }
  /** Runs an action such as "crash" or "crash:b". Returns false if it isn't possible now. */
  act(key: string) {
    const j = key.indexOf(':'), id = j < 0 ? key : key.slice(0, j), arg = j < 0 ? '' : key.slice(j + 1), a = this.lab.actions?.find(x => x.id === id)
    if (!a) throw new Error(`Unknown action "${id}"`)
    const { s, c, t } = this.now
    if (a.when && !a.when(s, c)) return false
    const next = copy(s), cfg = { ...c }, out = (a.run(next, cfg, this.rnd(), arg) ?? next) as S
    this.counts[id] = (this.counts[id] ?? 0) + 1
    this.push({ t, s: out, c: cfg })
    if (!this.lab.still) this.log.push({ t, tone: a.tone ?? 'info', text: a.label })
    return true
  }
  move(m: Move) { if (m[0] === 'set') this.set(m[1] as Partial<C>); else if (m[0] === 'do') this.act(m[2] !== undefined ? `${m[1]}:${m[2]}` : m[1]); else this.tick(m[1]) }
  seek(t: number) { let k = this.frames.length - 1; while (k > 0 && this.frames[k].t > t) k--; this.i = k }
  history(): History<S, C> {
    const frames = this.frames.slice(this.base, this.i + 1), { s, c, t } = this.now
    return { s, c, t: t - frames[0].t, used: id => this.counts[id] ?? 0, frames, ever: ok => frames.some(f => ok(f.s, f.c)), held: (n, ok) => { const dt = this.lab.dt ?? 1; return t - frames[0].t >= n * dt - 1e-6 && frames.filter(f => f.t > t - n * dt + 1e-6).every(f => ok(f.s, f.c)) } }
  }
}
/** Runs a design without a screen, for grading. `script` lists what happens at which tick. */
export function run<S, C extends Cfg>(lab: Lab<S, C>, c: Partial<C>, ticks: number, script: [number, string][] = [], seed = 1): Frame<S, C>[] {
  const r = new Run(lab, { cfg: c }, seed)
  for (let i = 0; i < ticks; i++) { for (const [at, a] of script) if (at === i) r.act(a); r.tick() }
  return r.frames
}
