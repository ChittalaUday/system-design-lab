import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/simulation/Field'

type Rule = 'turn' | 'busy' | 'weight'
const NOTE: Record<Rule, string> = {
  turn: 'Requests go to A, B, C, A, B, C. Simple, and fair only when servers and requests are alike. B is slow here, so its line grows.',
  busy: 'Each request goes to the server with the least work in progress. B is slow, so it quietly gets less.',
  weight: 'A counts double, so it gets two requests for every one the others get. Useful when machines differ in size.',
}
/** A hand-cranked balancer: each press sends one request, and every third press lets the servers finish some work. */
export default function RoutingDemo() {
  const [rule, setRule] = useState<Rule>('turn'), [s, set] = useState({ n: 0, load: [0, 0, 0], last: -1 })
  const send = () => set(({ n, load }) => {
    // B is slow: it finishes one request in six turns, the others one in two.
    const now = load.map((l, i) => Math.max(0, l - (i === 1 ? +(n % 6 === 5) : +(n % 2 === 1))))
    const to = rule === 'turn' ? n % 3 : rule === 'weight' ? [0, 1, 0, 2][n % 4] : now.indexOf(Math.min(...now))
    now[to]++
    return { n: n + 1, load: now, last: to }
  })
  return (
    <figure className="not-prose rounded-xl bg-card p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full max-w-sm"><Segmented label="Routing rule" hideLabel value={rule} onChange={r => { setRule(r); set({ n: 0, load: [0, 0, 0], last: -1 }) }} options={[{ value: 'turn', label: 'In turn' }, { value: 'busy', label: 'Least busy' }, { value: 'weight', label: 'Weighted' }]} /></div>
        <Button size="sm" onClick={send}>Send a request</Button>
      </div>
      <ul className="mt-5 space-y-3">{['A', 'B', 'C'].map((name, i) => (
        <li key={name} className="grid grid-cols-[6.5rem_1fr_1.5rem] items-center gap-3 text-sm"><span className={s.last === i ? 'font-semibold' : ''}>Server {name}{i === 1 && <span className="font-normal text-muted-foreground">, slow</span>}{i === 0 && rule === 'weight' && <span className="font-normal text-muted-foreground"> ×2</span>}</span>
          <span className="flex h-5 gap-1 overflow-hidden">{Array.from({ length: s.load[i] }, (_, k) => <span key={k} className={`rise h-5 w-3 shrink-0 rounded-[3px] ${k > 3 ? 'bg-bad' : 'bg-tint'}`} />)}</span><span className="text-right font-mono tabular-nums">{s.load[i]}</span></li>
      ))}</ul>
      <figcaption className="mt-4 min-h-12 text-sm text-muted-foreground">{NOTE[rule]}</figcaption>
    </figure>
  )
}
