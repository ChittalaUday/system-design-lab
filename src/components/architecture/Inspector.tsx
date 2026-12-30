import { Shuffle, Trash2, Unplug } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { NumberField, Segmented, ToggleField } from '@/components/simulation/Field'
import { award } from '@/lib/progress'
import { lab, useTraffic } from '@/simulation/traffic-store'
import { connectionError, cost, type Fault, type GEdge, type GNode } from '@/simulation/traffic'

const Title = ({ name, kind }: { name: string; kind: string }) => <header className="mb-4"><h3 className="font-semibold tracking-[-0.01em]">{name}</h3><p className="text-[0.8125rem] text-muted-foreground">{kind}</p></header>
const inject = (id: string, f?: Fault) => { if (f) award('first-fault'); lab.fault(id, f) }

function NodeSettings({ n }: { n: GNode }) {
  const graph = useTraffic(s => s.graph), live = useTraffic(s => s.live[n.id]), c = n.cfg
  const num = (k: string, label: string, unit: string, min: number, max: number, step = 1) => <NumberField label={label} unit={unit} min={min} max={max} step={step} value={+c[k]} onChange={v => lab.cfg(n.id, { [k]: v })} />
  const targets = graph.nodes.filter(m => !connectionError(graph, n.id, m.id))
  return (
    <>
      <Title name={n.name} kind={{ client: 'Sends requests and waits for answers', lb: 'Chooses a server for each request', server: 'Does the work', cache: 'Remembers recent answers', db: 'Keeps the data' }[n.kind]} />
      <div className="space-y-4">
        {n.kind === 'client' && <>{num('rps', 'Traffic', 'req/s', 10, 3000, 10)}{num('timeoutMs', 'Gives up after', 'ms', 100, 5000, 50)}{num('retries', 'Retries', '', 0, 4)}{+c.retries > 0 && num('backoffMs', 'First retry waits', 'ms', 0, 2000, 50)}</>}
        {n.kind === 'lb' && <>
          <Segmented label="Routing rule" value={String(c.algorithm)} onChange={v => lab.cfg(n.id, { algorithm: v })} options={[{ value: 'round-robin', label: 'In turn' }, { value: 'least-connections', label: 'Least busy' }, { value: 'random', label: 'Random' }]} />
          <ToggleField label="Health checks" note="Probe each server and skip the ones that fail twice" value={!!c.healthChecks} onChange={v => lab.cfg(n.id, { healthChecks: v })} />
          {!!c.healthChecks && num('intervalMs', 'Probe every', 'ms', 100, 5000, 100)}
        </>}
        {n.kind === 'server' && <>{num('workers', 'Workers', '', 1, 64)}{num('serviceMs', 'Work per request', 'ms', 5, 400, 5)}{num('queue', 'Queue limit', '', 0, 500, 10)}</>}
        {n.kind === 'cache' && num('hitRate', 'Hit rate', '%', 0, 100)}
        {n.kind === 'db' && <>{num('workers', 'Connections', '', 1, 200)}{num('serviceMs', 'Time per query', 'ms', 1, 200)}</>}
        {n.kind === 'client'
          ? <Segmented label="Condition" value={n.fault ?? 'ok'} onChange={v => inject(n.id, v === 'ok' ? undefined : 'flood')} options={[{ value: 'ok', label: 'Normal' }, { value: 'flood', label: 'Triple traffic', tone: 'has-checked:text-bad' }]} />
          : <Segmented label="Condition" value={n.fault ?? 'ok'} onChange={v => inject(n.id, v === 'ok' ? undefined : (v as Fault))} options={[{ value: 'ok', label: 'Healthy' }, { value: 'down', label: 'Crash', tone: 'has-checked:text-bad' }, ...(n.kind === 'lb' ? [] : [{ value: 'slow', label: 'Slow', tone: 'has-checked:text-warn' }, { value: 'errors', label: 'Errors', tone: 'has-checked:text-bad' }])]} />}
        {live && n.kind !== 'client' && n.kind !== 'lb' && <dl className="grid grid-cols-3 gap-2 border-t pt-3 text-[0.8125rem]">{[['Busy', `${live.busy}/${c.workers}`], ['Waiting', live.queue], ['Failing', `${live.failed}/s`]].map(([k, v]) => <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="font-mono tabular-nums">{v}</dd></div>)}</dl>}
        {targets.length > 0 && <label className="block text-sm">Connect to<select className="mt-1.5 h-8 w-full rounded-md border bg-card px-2" value="" onChange={e => lab.connect(n.id, e.target.value)}><option value="" disabled>Choose a component</option>{targets.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
        {n.kind !== 'client' && <Button variant="ghost" size="sm" className="-ml-2 text-destructive hover:text-destructive" onClick={() => lab.remove(n.id)}><Trash2 /> Remove</Button>}
      </div>
    </>
  )
}
function LinkSettings({ e }: { e: GEdge }) {
  const g = useTraffic(s => s.graph), from = g.nodes.find(n => n.id === e.from)!, to = g.nodes.find(n => n.id === e.to)!
  return (
    <>
      <Title name={`${from.name} → ${to.name}`} kind="Network link" />
      <div className="space-y-4">
        <NumberField label="Delay each way" unit="ms" min={0} max={300} value={e.latencyMs} onChange={v => lab.edge(e.id, { latencyMs: v })} />
        {from.kind === 'lb' && <NumberField label="Weight" min={0} max={10} value={e.weight} onChange={v => lab.edge(e.id, { weight: v })} />}
        <ToggleField label="Cut this link" note="Requests vanish without an answer" value={!!e.cut} onChange={v => { if (v) award('first-fault'); lab.edge(e.id, { cut: v }) }} />
        <Button variant="ghost" size="sm" className="-ml-2 text-destructive hover:text-destructive" onClick={() => lab.remove(e.id)}><Trash2 /> Remove link</Button>
      </div>
    </>
  )
}
/** With nothing selected: ways to break the system as a whole. */
function Failures() {
  const g = useTraffic(s => s.graph), servers = g.nodes.filter(n => n.kind === 'server'), well = servers.filter(n => !n.fault), client = g.nodes.find(n => n.kind === 'client')
  const broken = g.nodes.some(n => n.fault) || g.edges.some(e => e.cut), any = () => well[Math.floor(Math.random() * well.length)]
  const go = (f: Fault) => { const n = any(); if (n) { inject(n.id, f); lab.select(n.id) } }
  return (
    <>
      <h3 className="font-semibold tracking-[-0.01em]">Break something</h3>
      <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">Or select a component or link to change it.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="secondary" size="sm" disabled={!well.length} onClick={() => go('down')}>Crash a server</Button>
        <Button variant="secondary" size="sm" disabled={!well.length} onClick={() => go('slow')}>Slow a server</Button>
        <Button variant="secondary" size="sm" disabled={!well.length} onClick={() => go('errors')}>Make one fail</Button>
        <Button variant="secondary" size="sm" disabled={!client || !!client.fault} onClick={() => inject(client!.id, 'flood')}>Triple traffic</Button>
        <Button variant="secondary" size="sm" className="col-span-2" disabled={!well.length} onClick={() => go((['down', 'slow', 'errors'] as Fault[])[Math.floor(Math.random() * 3)])}><Shuffle /> Surprise me</Button>
      </div>
      {broken && <Button size="sm" variant="outline" className="rise mt-2 w-full" onClick={lab.heal}><Unplug /> Repair everything</Button>}
    </>
  )
}
export default function Inspector({ budget }: { budget?: number }) {
  const n = useTraffic(s => s.graph.nodes.find(x => x.id === s.selected)), e = useTraffic(s => s.graph.edges.find(x => x.id === s.selected)), total = useTraffic(s => cost(s.graph))
  return (
    <section className="border-t p-5" aria-label="Settings">
      <div key={n?.id ?? e?.id ?? 'none'} className="rise">{n ? <NodeSettings n={n} /> : e ? <LinkSettings e={e} /> : <Failures />}</div>
      <p className="mt-5 flex justify-between border-t pt-3 text-sm"><span className="text-muted-foreground" title="Illustrative prices">Estimated cost</span><span className={`font-mono tabular-nums ${budget && total > budget ? 'text-bad' : ''}`}>${total}{budget ? ` of $${budget}` : ''}/month</span></p>
    </section>
  )
}
