import { useEffect, useState } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { award } from '@/lib/progress'
import { compareGraphs, lab, useTraffic } from '@/simulation/traffic-store'
import { cost, type Case, type Graph, type Point, type Trace } from '@/simulation/traffic'
import LineChart from './LineChart'


function Metrics() {
  const series = useTraffic(s => s.series), t = useTraffic(s => s.t), log = useTraffic(s => s.log)
  const props = { data: series, now: t, marks: log }
  return (
    <div className="grid h-full gap-x-7 gap-y-4 max-md:auto-rows-[8rem] md:grid-cols-3">
      <LineChart {...props} title="Latency" unit=" ms" floor={300} limit={{ value: 250, label: 'p99 target 250' }} series={[{ key: 'p50', name: 'p50', color: 'var(--series-2)' }, { key: 'p99', name: 'p99', color: 'var(--series-1)' }]} />
      <LineChart {...props} title="Errors" unit="%" floor={5} limit={{ value: 1, label: 'Limit 1%' }} series={[{ key: 'err', name: 'Errors', color: 'var(--series-1)' }]} />
      <LineChart {...props} title="Served" unit="/s" floor={100} series={[{ key: 'rps', name: 'Served', color: 'var(--series-1)' }]} />
    </div>
  )
}

const FILL = { network: 'var(--edge)', queue: 'var(--warn)', service: 'var(--series-1)', timeout: 'var(--bad)' }, WORD = { network: 'on the network', queue: 'waiting in line', service: 'being worked on', timeout: 'no reply' }
export const openedTrace = { failed: false, any: false }
function Requests() {
  const traces = useTraffic(s => s.traces), playing = useTraffic(s => s.playing), names = useTraffic(s => s.graph.nodes), t = useTraffic(s => (s.playing ? 0 : s.t))
  const [filter, setFilter] = useState<'all' | 'failed' | 'slow'>('all'), [open, setOpen] = useState<Trace | null>(null)
  useEffect(() => { lab.traces(); if (!playing) return; const id = setInterval(lab.traces, 700); return () => clearInterval(id) }, [playing, t])
  const rows = (filter === 'failed' ? traces.filter(x => !x.ok) : filter === 'slow' ? [...traces].sort((a, b) => a.t1 - a.t0 - (b.t1 - b.t0)) : traces).slice(-40).reverse()
  const pick = (x: Trace) => { setOpen(x); openedTrace.any = true; if (!x.ok) { openedTrace.failed = true; award('detective') } }
  const name = (id: string) => names.find(n => n.id === id)?.name ?? 'Removed'
  return (
    <div className="grid h-full min-h-0 gap-5 md:grid-cols-[15rem_1fr]">
      <div className="flex min-h-0 flex-col">
        <div className="flex gap-1 pb-1.5" role="group" aria-label="Filter requests">{(['all', 'failed', 'slow'] as const).map(f => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className="rounded-md px-2 py-0.5 text-[0.8125rem] text-muted-foreground hover:bg-accent aria-pressed:bg-accent aria-pressed:font-medium aria-pressed:text-foreground">{{ all: 'Latest', failed: 'Failed', slow: 'Slowest' }[f]}</button>)}</div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {rows.map(x => <li key={x.id}><button onClick={() => pick(x)} aria-pressed={open?.id === x.id} className="flex w-full justify-between rounded-md px-2 py-0.5 font-mono text-[0.8125rem] tabular-nums hover:bg-accent aria-pressed:bg-tint/12"><span>#{x.id}</span><span className={x.ok ? '' : 'text-bad'}>{x.ok ? '' : 'failed '}{((x.t1 - x.t0) * 1000).toFixed(0)} ms</span></button></li>)}
          {!rows.length && <li className="px-2 py-1 text-sm text-muted-foreground">{filter === 'failed' ? 'No failed requests right now.' : 'Press play to send some requests.'}</li>}
        </ul>
      </div>
      {open ? (
        <div className="min-w-0 overflow-y-auto" key={open.id}>
          <p className="text-sm"><span className="font-medium">Request {open.id}</span> <span className={open.ok ? 'text-muted-foreground' : 'text-bad'}>{open.ok ? `answered in ${((open.t1 - open.t0) * 1000).toFixed(1)} ms` : open.reason}{open.attempts > 1 && `, after ${open.attempts} tries`}</span></p>
          <ol className="mt-2 space-y-1">{open.spans.map((s, i) => { const all = open.t1 - open.t0, ms = (s.t1 - s.t0) * 1000; return (
            <li key={i} className="grid grid-cols-[minmax(0,12.5rem)_1fr_4.5rem] items-center gap-3 text-[0.8125rem]"><span className="truncate" title={`${name(s.node)}, ${WORD[s.kind]}`}>{name(s.node)} <span className="text-muted-foreground">{WORD[s.kind]}</span></span>
              <span className="relative h-2.5"><span className="grow absolute h-full min-w-0.5 rounded-[3px]" style={{ left: `${((s.t0 - open.t0) / all) * 100}%`, width: `${(ms / 1000 / all) * 100}%`, background: FILL[s.kind], animationDelay: `${i * 60}ms` }} /></span><span className="whitespace-nowrap text-right font-mono tabular-nums">{ms.toFixed(1)} ms</span></li>
          ) })}</ol>
        </div>
      ) : <p className="self-center text-sm text-muted-foreground">Choose a request to see where its time went.</p>}
    </div>
  )
}
function Timeline() {
  const log = useTraffic(s => s.log)
  return (
    <ol className="h-full overflow-y-auto text-sm">
      {!log.length && <li className="text-muted-foreground">Faults, repairs and settings changes will be listed here.</li>}
      {[...log].reverse().map((l, i) => <li key={log.length - i}><button className="flex w-full items-baseline gap-3 rounded-md px-1 py-0.5 text-left hover:bg-accent" onClick={() => { award('time-travel'); lab.seek(Math.max(0, l.t - 0.5)) }} title="Go to just before this"><span className="w-16 text-right font-mono tabular-nums text-muted-foreground">{l.t.toFixed(2)} s</span><span className={`size-2 shrink-0 self-center rounded-full ${{ bad: 'bg-bad', warn: 'bg-warn', ok: 'bg-ok', info: 'bg-edge' }[l.tone]}`} aria-hidden /><span>{l.text}</span></button></li>)}
    </ol>
  )
}
/** The same requests, the same accidents, two designs. */
function Compare({ cases }: { cases: Case[] }) {
  const graph = useTraffic(s => s.graph), [a, setA] = useState<Graph | null>(null), [r, setR] = useState<{ p: Point[][]; b: Graph } | null>(null), [busy, setBusy] = useState(false)
  const clean = (g: Graph) => ({ nodes: g.nodes.map(n => ({ ...n, fault: undefined })), edges: g.edges.map(e => ({ ...e, cut: false })) })
  const run = async () => { setBusy(true); setR({ p: await compareGraphs([clean(a!), clean(graph)], cases, 2), b: graph }); setBusy(false); award('scientist') }
  const cell = (x: Point, y: Point, k: 'p99' | 'err') => <span className={x[k] < y[k] * 0.95 - 0.05 ? 'font-semibold' : ''}>{k === 'p99' ? `${x.p99.toFixed(0)} ms` : `${x.err.toFixed(1)}%`}</span>
  return (
    <div className="h-full overflow-y-auto text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => { setA(graph); setR(null) }}>{a ? 'Replace design A with this one' : 'Keep this as design A'}</Button>
        <Button size="sm" disabled={!a || a === graph || busy} onClick={run}>{busy ? 'Running…' : 'Race A against the current design'}</Button>
        <span className="text-muted-foreground">{!a ? 'Keep a design, change something, then race them.' : a === graph ? 'Now change something.' : ''}</span>
      </div>
      {r && a && <table className="rise mt-3 w-full max-w-3xl tabular-nums"><thead><tr className="border-b text-left text-[0.8125rem] text-muted-foreground"><th className="py-1 font-normal">Same traffic, same accident</th><th className="font-normal">A, p99</th><th className="font-normal">B, p99</th><th className="font-normal">A, errors</th><th className="font-normal">B, errors</th></tr></thead>
        <tbody>{cases.map((c, i) => <tr key={c.id} className="border-b"><td className="py-1">{c.name}</td><td>{cell(r.p[0][i], r.p[1][i], 'p99')}</td><td>{cell(r.p[1][i], r.p[0][i], 'p99')}</td><td>{cell(r.p[0][i], r.p[1][i], 'err')}</td><td>{cell(r.p[1][i], r.p[0][i], 'err')}</td></tr>)}<tr><td className="py-1">Estimated cost</td><td colSpan={2}>A ${cost(a)}/month</td><td colSpan={2}>B ${cost(r.b)}/month</td></tr></tbody></table>}
    </div>
  )
}
export default function TrafficDock({ cases, tab, onTab }: { cases: Case[]; tab: string; onTab: (t: string) => void }) {
  return (
    <Tabs value={tab} onValueChange={onTab} className="flex h-full flex-col gap-0 px-4 pb-3 pt-2">
      <TabsList className="mb-2 h-8">{[['metrics', 'Metrics'], ['requests', 'Requests'], ['timeline', 'Timeline'], ['compare', 'Compare']].map(([v, l]) => <TabsTrigger key={v} value={v} className="px-3 text-[0.8125rem]">{l}</TabsTrigger>)}</TabsList>
      <TabsContent value="metrics" className="min-h-0 overflow-y-auto md:overflow-visible"><Metrics /></TabsContent><TabsContent value="requests" className="min-h-0"><Requests /></TabsContent><TabsContent value="timeline" className="min-h-0"><Timeline /></TabsContent><TabsContent value="compare" className="min-h-0"><Compare cases={cases} /></TabsContent>
    </Tabs>
  )
}
