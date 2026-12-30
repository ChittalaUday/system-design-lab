import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { useShallow } from 'zustand/react/shallow'
import { useTraffic } from '@/simulation/traffic-store'
import type { GNode, NodeLive } from '@/simulation/traffic'
import { Box, Drum, path, project } from './iso'

export const NODE_W = 132, NODE_H = 116
const p = project(66, 58)

const Glyph = memo(function Glyph({ kind, fault, workers, busy, plates }: { kind: GNode['kind']; fault?: string; workers: number; busy: number; plates: number }) {
  const edge = fault === 'down' || fault === 'errors' ? 'var(--bad)' : fault === 'slow' ? 'var(--warn)' : 'var(--foreground)'
  if (kind === 'client') return <>{[[-11, -11], [11, -11], [-11, 11], [11, 11]].map(([x, y]) => <Box key={x + ',' + y} p={p} x={x} y={y} w={16} h={fault === 'flood' ? 16 : 7} edge={fault === 'flood' ? 'var(--bad)' : 'var(--foreground)'} />)}</>
  if (kind === 'lb') return <><Box p={p} w={44} h={fault === 'down' ? 4 : 9} edge={edge} />{fault !== 'down' && <Box p={p} w={28} z={9} h={9} edge={edge} />}</>
  if (kind === 'db') return <Drum cx={66} cy={66} rx={27} h={fault === 'down' ? 5 : 12} layers={3} edge={edge} />
  if (kind === 'cache') return <>{[0, 1, 2].map(i => <Box key={i} p={p} w={40} z={i * 11} h={5} edge={edge} />)}</>
  // A server: one slot per worker on its front face, lit while busy. Waiting requests pile up on top.
  const shown = Math.min(workers, 12), lit = Math.round((busy / workers) * shown), rows = Math.ceil(shown / 2)
  return (
    <>
      <Box p={p} w={36} h={fault === 'down' ? 8 : 34} edge={edge} crease={fault ? edge : 'var(--edge)'} />
      {fault !== 'down' && Array.from({ length: shown }, (_, i) => {
        const z = 4 + (i % rows) * (28 / rows), x = i < rows ? -14 : 2
        return <path key={i} d={path([p(x, 18, z), p(x + 11, 18, z)], false)} stroke={i < lit ? edge : 'var(--lo)'} strokeWidth={i < lit ? 2.6 : 1.2} strokeLinecap="round" />
      })}
      {Array.from({ length: plates }, (_, i) => <Box key={i} p={p} w={28} z={38 + i * 4.4} h={1.6} edge={i > 5 ? 'var(--bad)' : 'var(--foreground)'} crease="transparent" />)}
    </>
  )
})

const status = (n: GNode, l?: NodeLive): [string, string] => {
  if (n.fault === 'down') return [l && !l.inRotation ? 'Crashed, out of rotation' : 'Crashed', 'text-bad']
  if (n.fault === 'errors') return [l && !l.inRotation ? 'Failing, out of rotation' : 'Returning errors', 'text-bad']
  if (n.kind === 'client') return [`${(+n.cfg.rps * (n.fault === 'flood' ? 3 : 1)).toLocaleString('en')}/s`, n.fault ? 'text-bad' : '']
  if (n.kind === 'lb') return [String(n.cfg.algorithm).replace('-', ' '), '']
  if (l?.queue) return [`${l.queue} waiting`, l.queue > 50 ? 'text-bad' : 'text-warn']
  if (n.fault === 'slow') return ['Slow', 'text-warn']
  if (n.kind === 'cache') return [`${n.cfg.hitRate}% hits`, '']
  return [`${l?.busy ?? 0} of ${n.cfg.workers} busy`, '']
}

export default memo(function ServiceNode({ id, selected }: NodeProps) {
  const node = useTraffic(s => s.graph.nodes.find(n => n.id === id))
  const live = useTraffic(useShallow(s => s.live[id])), hot = useTraffic(s => s.info?.node === id)
  if (!node) return null
  const [text, tone] = status(node, live), workers = +node.cfg.workers || 1
  return (
    <div className={`relative flex flex-col items-center rounded-2xl transition-[background-color,box-shadow] duration-150 ${selected ? 'bg-tint/8 shadow-[0_0_0_2px_var(--tint)]' : hot ? 'bg-tint/8' : 'hover:bg-foreground/[0.035]'}`} style={{ width: NODE_W, height: NODE_H }}>
      {node.kind !== 'client' && <Handle type="target" position={Position.Left} />}
      <svg viewBox="0 0 132 84" className="h-[78px] w-full overflow-visible" aria-hidden><Glyph kind={node.kind} fault={node.fault} workers={workers} busy={live?.busy ?? 0} plates={live ? Math.min(9, Math.ceil(live.queue / (+node.cfg.queue / 9))) : 0} /></svg>
      <span className="text-[0.8125rem] font-medium leading-tight">{node.name}</span>
      <span className={`text-xs leading-tight tabular-nums ${tone || 'text-muted-foreground'}`}>{text}</span>
      {(node.kind === 'client' || node.kind === 'lb' || node.kind === 'server') && <Handle type="source" position={Position.Right} />}
    </div>
  )
})
