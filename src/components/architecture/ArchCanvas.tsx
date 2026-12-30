import '@xyflow/react/dist/base.css'
import { useEffect, useState } from 'react'
import { BaseEdge, MiniMap, ReactFlow, ReactFlowProvider, getBezierPath, useReactFlow, type Edge, type EdgeProps, type Node } from '@xyflow/react'
import { Database, HardDrive, Map as MapIcon, Maximize, Plus, Redo2, Scale, Server, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { lab, useTraffic } from '@/simulation/traffic-store'
import { connectionError } from '@/simulation/traffic'
import Packets from './Packets'
import ServiceNode, { NODE_H, NODE_W } from './ServiceNode'

function LinkEdge({ id, selected, target, source, ...e }: EdgeProps) {
  const cut = useTraffic(s => !!s.graph.edges.find(x => x.id === id)?.cut), idle = useTraffic(s => s.live[target]?.inRotation === false && s.graph.nodes.find(n => n.id === source)?.kind === 'lb'), hot = useTraffic(s => s.info?.edge === id)
  const [d] = getBezierPath(e)
  return <><BaseEdge id={id} path={d} interactionWidth={22} style={{ stroke: cut ? 'var(--bad)' : selected || hot ? 'var(--tint)' : 'var(--edge)', strokeWidth: selected || hot ? 2.2 : 1.3, strokeDasharray: cut ? '2 6' : idle ? '4 6' : undefined, opacity: idle && !selected ? 0.6 : 1, transition: 'stroke 150ms' }} /><path data-edge={id} d={d} fill="none" stroke="none" /></>
}
const nodeTypes = { service: ServiceNode }, edgeTypes = { link: LinkEdge }

function Canvas({ kinds }: { kinds: ('server' | 'lb' | 'cache' | 'db')[] }) {
  const graph = useTraffic(s => s.graph), pos = useTraffic(s => s.pos), selected = useTraffic(s => s.selected)
  const undo = useTraffic(s => s.past.length > 0), redo = useTraffic(s => s.future.length > 0)
  const [nodes, setNodes] = useState<Node[]>([]), [map, setMap] = useState(false), flow = useReactFlow()
  useEffect(() => {
    setNodes(old => graph.nodes.map(n => ({ ...old.find(o => o.id === n.id), id: n.id, type: 'service', position: pos[n.id] ?? { x: 0, y: 0 }, width: NODE_W, height: NODE_H, data: {}, selected: n.id === selected, deletable: n.kind !== 'client', ariaLabel: `${n.name}. Press Enter to select.` })))
  }, [graph.nodes, pos, selected])
  useEffect(() => { const t = setTimeout(() => flow.fitView({ padding: 0.12, duration: 320, maxZoom: 1.15 }), 60); return () => clearTimeout(t) }, [graph.nodes.length])
  const edges: Edge[] = graph.edges.map(e => ({ id: e.id, source: e.from, target: e.to, type: 'link', selected: e.id === selected }))
  const ICON = { server: Server, lb: Scale, cache: HardDrive, db: Database }, NAME = { server: 'Server', lb: 'Load balancer', cache: 'Cache', db: 'Database' }
  return (
    <>
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} minZoom={0.3} maxZoom={1.8} fitView fitViewOptions={{ padding: 0.12, maxZoom: 1.15 }}
        onNodesChange={ch => { setNodes(n => ch.applyTo(n)); for (const c of ch) if (c.type === 'select' && c.selected) lab.select(c.id) }}
        onEdgesChange={ch => { for (const c of ch) if (c.type === 'select' && c.selected) lab.select(c.id) }}
        onNodeDragStop={(_, n) => lab.move(n.id, n.position)} onPaneClick={() => lab.select(null)}
        onNodesDelete={ns => ns.forEach(n => lab.remove(n.id))} onEdgesDelete={es => es.forEach(e => lab.remove(e.id))}
        onConnect={c => { const why = lab.connect(c.source, c.target); if (why) toast(why) }}
        onConnectEnd={(_, c) => { if (c.fromNode && c.toNode && !c.isValid) { const why = connectionError(graph, c.fromNode.id, c.toNode.id); if (why) toast(why) } }}
        isValidConnection={c => !connectionError(graph, c.source!, c.target!)}
        deleteKeyCode={['Backspace', 'Delete']} preventScrolling={false} zoomOnScroll={false} panOnScroll={false} zoomActivationKeyCode={['Meta', 'Control']} multiSelectionKeyCode={null} aria-label="Architecture. Use Tab to move between components.">
        {map && <MiniMap pannable zoomable position="bottom-right" ariaLabel="Overview map" />}
      </ReactFlow>
      <Packets />
      <div className="absolute left-3 top-3 z-10 flex items-center gap-0.5 rounded-xl border bg-card p-1 shadow-xs" role="toolbar" aria-label="Diagram tools">
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" variant="ghost"><Plus /> Add</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start">{kinds.map(k => { const I = ICON[k]; return <DropdownMenuItem key={k} onSelect={() => lab.add(k)}><I /> {NAME[k]}</DropdownMenuItem> })}</DropdownMenuContent>
        </DropdownMenu>
        <Button size="icon-sm" variant="ghost" aria-label="Undo" title="Undo" disabled={!undo} onClick={lab.undo}><Undo2 /></Button>
        <Button size="icon-sm" variant="ghost" aria-label="Redo" title="Redo" disabled={!redo} onClick={lab.redo}><Redo2 /></Button>
        <Button size="icon-sm" variant="ghost" aria-label="Fit to view" title="Fit to view" onClick={() => flow.fitView({ padding: 0.12, duration: 320, maxZoom: 1.15 })}><Maximize /></Button>
        <Button size="icon-sm" variant="ghost" aria-label="Overview map" title="Overview map" aria-pressed={map} className="aria-pressed:bg-accent" onClick={() => setMap(m => !m)}><MapIcon /></Button>
      </div>
    </>
  )
}
export default (props: { kinds: ('server' | 'lb' | 'cache' | 'db')[] }) => <ReactFlowProvider><Canvas {...props} /></ReactFlowProvider>
