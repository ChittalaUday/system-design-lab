import { create } from 'zustand'
import { DEFAULTS, connectionError, fmt, type Case, type CaseResult, type Cfg, type Fault, type GEdge, type GNode, type Graph, type Incident, type Kind, type Move, type NodeLive, type Point, type StepInfo, type Trace } from './traffic.ts'
import type { FromWorker, ToWorker } from './traffic.worker.ts'

type Pos = Record<string, { x: number; y: number }>
interface State {
  graph: Graph; pos: Pos; selected: string | null
  t: number; horizon: number; playing: boolean; speed: number
  live: Record<string, NodeLive>; series: Point[]; log: Incident[]; traces: Trace[]; info: StepInfo | null
  past: Graph[]; future: Graph[]
}
export const useTraffic = create<State>(() => ({ graph: { nodes: [], edges: [] }, pos: {}, selected: null, t: 0, horizon: 0, playing: false, speed: 1, live: {}, series: [], log: [], traces: [], info: null, past: [], future: [] }))
const set = useTraffic.setState, get = useTraffic.getState

let worker: Worker | undefined, bench: Worker | undefined, gen = 0, ids = 0, jobs = 0
let revs = new Map<number, Graph>(), initial: { graph: Graph; pos: Pos }
const waiting = new Map<number, (r: any) => void>()
/** Requests in motion, read by the canvas every frame without going through React. */
export const flights: Move[] = []
export const clock = { t: 0, at: 0 }

const make = () => { const w = new Worker(new URL('./traffic.worker.ts', import.meta.url), { type: 'module' }); w.onmessage = receive; return w }
const tell = (m: ToWorker) => worker?.postMessage(m)
function receive({ data: m }: MessageEvent<FromWorker>) {
  if (m.type === 'job') { waiting.get(m.job)?.(m.result); waiting.delete(m.job); return }
  if (m.type === 'traces') return set({ traces: m.traces })
  if (m.gen !== gen) return // answered before our latest change
  if (m.reset) flights.length = 0
  for (const x of m.moves) flights.push(x)
  clock.t = m.t; clock.at = performance.now()
  const s = get(), graph = revs.get(m.rev) ?? s.graph
  set({
    t: m.t, horizon: m.horizon, live: m.nodes, info: m.info ?? (s.playing ? null : s.info),
    ...(graph !== s.graph ? { graph } : {}), ...(m.log ? { log: m.log } : {}),
    ...(m.reset ? { series: m.points } : m.points.length ? { series: s.series.concat(m.points) } : {}),
  })
}

export const lab = {
  load(graph: Graph, pos: Pos) {
    worker ??= make()
    initial = { graph, pos }
    lab.reset()
  },
  reset() {
    revs = new Map([[++ids, initial.graph]]); flights.length = 0
    set({ graph: initial.graph, pos: initial.pos, selected: null, series: [], log: [], traces: [], info: null, past: [], future: [], t: 0, horizon: 0 })
    tell({ type: 'init', graph: initial.graph, id: ids, gen: ++gen })
  },
  play(on = !get().playing) { set({ playing: on, ...(on ? { info: null } : {}) }); tell({ type: 'play', on }) },
  speed(speed: number) { set({ speed }); tell({ type: 'speed', speed }) },
  seek(t: number) { lab.play(false); clock.t = t; set({ t }); tell({ type: 'seek', t, gen: ++gen }) },
  step(dir: 1 | -1) { if (get().playing) lab.play(false); tell({ type: 'step', dir, gen: ++gen }) },
  traces() { tell({ type: 'traces' }) },
  select: (selected: string | null) => set({ selected }),
  move: (id: string, p: { x: number; y: number }) => set(s => ({ pos: { ...s.pos, [id]: p } })),

  /** Every change to the system goes through here: configuration, faults, new parts, undo. */
  commit(graph: Graph, history = true) {
    const s = get()
    if (graph === s.graph) return
    revs.set(++ids, graph)
    set({ graph, ...(history ? { past: [...s.past.slice(-49), s.graph], future: [] } : {}), selected: [...graph.nodes, ...graph.edges].some(x => x.id === s.selected) ? s.selected : null })
    tell({ type: 'commit', graph, id: ids, gen: ++gen })
  },
  undo() { const { past, future, graph } = get(); if (!past.length) return; set({ past: past.slice(0, -1), future: [graph, ...future] }); lab.commit(past.at(-1)!, false) },
  redo() { const { past, future, graph } = get(); if (!future.length) return; set({ past: [...past, graph], future: future.slice(1) }); lab.commit(future[0], false) },
  cfg(id: string, patch: Cfg) { const { graph: g } = get(); lab.commit({ ...g, nodes: g.nodes.map(n => (n.id === id ? { ...n, cfg: { ...n.cfg, ...patch } } : n)) }) },
  fault(id: string, fault?: Fault) { const { graph: g } = get(); lab.commit({ ...g, nodes: g.nodes.map(n => (n.id === id ? { ...n, fault } : n)) }) },
  edge(id: string, patch: Partial<GEdge>) { const { graph: g } = get(); lab.commit({ ...g, edges: g.edges.map(e => (e.id === id ? { ...e, ...patch } : e)) }) },
  heal() { const { graph: g } = get(); lab.commit({ nodes: g.nodes.map(n => ({ ...n, fault: undefined })), edges: g.edges.map(e => ({ ...e, cut: false })) }) },
  connect(from: string, to: string) {
    const { graph: g } = get(), why = connectionError(g, from, to)
    if (!why) lab.commit({ ...g, edges: [...g.edges, { id: `${from}-${to}`, from, to, latencyMs: 1, weight: 1 }] })
    return why
  },
  remove(id: string) { const { graph: g } = get(); lab.commit({ nodes: g.nodes.filter(n => n.id !== id || n.kind === 'client'), edges: g.edges.filter(e => e.id !== id && (e.from !== id && e.to !== id || g.nodes.find(n => n.id === id)?.kind === 'client')) }) },
  /** Adds a part and wires it where it would normally go. */
  add(kind: Exclude<Kind, 'client'>) {
    const { graph: g, pos } = get(), same = g.nodes.filter(n => n.kind === kind)
    let i = 1; while (g.nodes.some(n => n.id === kind[0] + i)) i++
    const id = kind[0] + i, name = { lb: 'Load balancer', server: 'Server ' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[(i - 1) % 26], cache: 'Cache', db: 'Database' }[kind] + (kind !== 'server' && same.length ? ' ' + (same.length + 1) : '')
    const node: GNode = { id, kind, name, cfg: { ...DEFAULTS[kind], ...(same[0]?.cfg ?? {}) } }
    const ys = same.map(n => pos[n.id]?.y ?? 0)
    const p = same.length ? { x: pos[same[0].id].x, y: Math.max(...ys) + 128 } : { x: { lb: 240, server: 480, cache: 700, db: 700 }[kind], y: { lb: 160, server: 160, cache: 60, db: 240 }[kind] }
    const from = kind === 'server' ? g.nodes.filter(n => n.kind === 'lb').slice(0, 1) : kind === 'lb' ? g.nodes.filter(n => n.kind === 'client') : g.nodes.filter(n => n.kind === 'server')
    const next: Graph = { nodes: [...g.nodes, node], edges: [...g.edges, ...from.map(f => ({ id: `${f.id}-${id}`, from: f.id, to: id, latencyMs: 1, weight: 1 }))] }
    if (kind === 'server') for (const e of g.edges) if (same[0] && e.from === same[0].id) next.edges.push({ ...e, id: `${id}-${e.to}`, from: id, cut: false })
    set(s => ({ pos: { ...s.pos, [id]: p }, selected: id }))
    lab.commit(next)
  },
}
const job = <T,>(m: Record<string, unknown>) => new Promise<T>(ok => { bench ??= make(); waiting.set(++jobs, ok); bench.postMessage({ ...m, job: jobs }) })
export const gradeGraph = (graph: Graph, cases: Case[], seeds = [1, 2, 3, 4, 5]) => job<CaseResult[]>({ type: 'grade', graph, cases, seeds })
export const compareGraphs = (graphs: Graph[], cases: Case[], seed = 1) => job<Point[][]>({ type: 'compare', graphs, cases, seed })
export { fmt }
