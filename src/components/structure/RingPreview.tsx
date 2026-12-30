import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/simulation/Field'
import { diff, moved, nodes, place, type RingModel } from '@/simulation/ring'
import HashRing from './HashRing'

/** Four caches or five, by remainder or on a ring: the same 2,000 keys each time. */
export default function RingPreview() {
  const [strategy, setStrategy] = useState<RingModel['strategy']>('mod'), [n, setN] = useState(4)
  const [a, b] = useMemo(() => [4, 5].map(k => place({ strategy, nodes: nodes(k), vnodes: 60, copies: 1, salt: 1 })), [strategy]), gone = useMemo(() => diff(a, b), [a, b])
  return (
    <figure className="overflow-hidden rounded-xl border">
      <div className="h-88 p-2 [container-type:size]"><HashRing place={n === 4 ? a : b} changed={n === 5 ? gone : undefined} /></div>
      <figcaption className="space-y-3 border-t bg-card p-4 text-[0.9375rem]">
        <Segmented hideLabel label="Placement" value={strategy} onChange={s => { setStrategy(s); setN(4) }} options={[{ value: 'mod', label: 'hash % N' }, { value: 'ring', label: 'Hash ring' }]} />
        <div className="flex items-center gap-4"><p className="flex-1" aria-live="polite">{n === 4 ? 'Every tick is a key, coloured by the cache that holds it.' : <><strong>{Math.round(moved(a, b) * 100)}% of keys</strong> now belong to a different cache. They are the bright ones.</>}</p>
          <Button size="sm" onClick={() => setN(n === 4 ? 5 : 4)}>{n === 4 ? 'Add a fifth cache' : 'Take it away'}</Button></div>
      </figcaption>
    </figure>
  )
}
