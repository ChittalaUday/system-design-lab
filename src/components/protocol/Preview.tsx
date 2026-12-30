import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DEFAULT_CFG, next, start, type World } from '@/simulation/protocol'
import Sequence from './Sequence'

const SAY: [number, string][] = [[0, 'The coordinator asks all three to prepare.'], [3, 'Each one has locked its data and is voting. The amber bars are locks.'], [6, 'All three said yes, so the coordinator writes “commit” to its log and tells everyone.'], [9, 'Everyone has applied the change and released its lock.'], [12, 'The coordinator has every confirmation. The order is complete.']]
/** The real protocol engine, walked through one phase at a time. */
export default function Preview() {
  const frames = useMemo(() => { const all = [start(DEFAULT_CFG)]; for (let n: World | null; (n = next(all.at(-1)!)); ) all.push(n); return all }, []), [k, setK] = useState(0)
  return (
    <figure className="overflow-hidden rounded-xl border">
      <div className="h-80"><Sequence w={frames[Math.min(SAY[k][0], frames.length - 1)]} readOnly /></div>
      <figcaption className="flex items-center gap-4 border-t bg-card p-4 text-[0.9375rem]"><p key={k} className="rise flex-1" aria-live="polite">{SAY[k][1]}</p><Button size="sm" variant="ghost" disabled={!k} onClick={() => setK(k - 1)}>Back</Button><Button size="sm" onClick={() => setK((k + 1) % SAY.length)}>{k === SAY.length - 1 ? 'Again' : 'Next'}</Button></figcaption>
    </figure>
  )
}
