import { useEffect, useId, useState, type ReactNode } from 'react'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Question } from './types'

export interface Test { id: string; name: string; pass: boolean; detail: string }
/** Hidden-run results, revealed one by one. */
export function Tests({ run, results, busy, stale, label = 'Run the tests' }: { run: () => void; results: Test[] | null; busy: boolean; stale?: boolean; label?: string }) {
  const passed = results?.filter(r => r.pass).length ?? 0
  return (
    <div className="mt-4">
      <Button onClick={run} disabled={busy} className="w-full">{busy ? 'Running…' : results ? 'Run the tests again' : label}</Button>
      {results && <div aria-live="polite">
        <p className="mt-3 text-sm font-medium">{passed === results.length ? 'Every test passed.' : `${passed} of ${results.length} passed.`} {stale && <span className="font-normal text-muted-foreground">You have changed the design since.</span>}</p>
        <ul className="mt-2 space-y-2">{results.map((r, i) => (
          <li key={r.id + r.pass + r.detail} className="rise flex gap-2.5 text-sm leading-snug" style={{ animationDelay: `${i * 90}ms` }}>
            <span className={`mt-px grid size-[1.125rem] shrink-0 place-items-center rounded-full text-white dark:text-black ${r.pass ? 'bg-ok' : 'bg-bad'}`}>{r.pass ? <Check className="size-3" strokeWidth={3} aria-label="Passed" /> : <X className="size-3" strokeWidth={3} aria-label="Failed" />}</span>
            <span>{r.name}<span className="block text-[0.8125rem] text-muted-foreground">{r.detail}</span></span>
          </li>
        ))}</ul>
      </div>}
    </div>
  )
}

export type { Question }

function Ask({ q, n, onRight }: { q: Question; n: number; onRight: () => void }) {
  const name = useId(), [pick, setPick] = useState<number | null>(null), [text, setText] = useState(''), [said, setSaid] = useState<{ ok: boolean; why: string } | null>(null)
  const [order, setOrder] = useState(() => (q.kind === 'order' ? q.items.map((_, i) => (i * 3 + 2) % q.items.length).filter((v, i, a) => a.indexOf(v) === i).concat(q.items.map((_, i) => i)).filter((v, i, a) => a.indexOf(v) === i) : []))
  const check = () => {
    let ok = false, why = ''
    if (q.kind === 'choice') { if (pick === null) return; ok = !!q.options[pick].right; why = q.options[pick].why }
    if (q.kind === 'number') { const v = Number(text.replace(/[, ]/g, '')); if (!text.trim() || !Number.isFinite(v)) return setSaid({ ok: false, why: 'Enter a number.' }); ok = Math.abs(v - q.answer) <= q.within; why = ok ? q.right : q.wrong }
    if (q.kind === 'order') { ok = order.every((v, i) => v === i); why = ok ? q.right : q.wrong }
    setSaid({ ok, why }); if (ok) onRight()
  }
  const move = (i: number, d: number) => { const o = [...order], j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setOrder(o); setSaid(null) }
  return (
    <form className="border-t py-7" onSubmit={e => { e.preventDefault(); check() }}>
      <fieldset>
        <legend className="mb-3 flex gap-3 text-[1.0625rem] font-medium leading-snug"><span className="font-mono text-sm leading-7 text-muted-foreground">{n}</span><span>{q.ask}</span></legend>
        <div className="pl-6">
          {q.kind === 'choice' && q.options.map((o, i) => <label key={o.text} className="-mx-2 flex cursor-pointer gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent"><input type="radio" name={name} checked={pick === i} onChange={() => { setPick(i); setSaid(null) }} className="mt-1.5 size-4 shrink-0 accent-[var(--tint)]" /><span>{o.text}</span></label>)}
          {q.kind === 'number' && <label className="flex items-center gap-2"><span className="sr-only">Your answer</span><input inputMode="decimal" value={text} onChange={e => { setText(e.target.value); setSaid(null) }} className="h-9 w-32 rounded-lg border border-input bg-card px-3 font-mono tabular-nums" /> {q.unit}</label>}
          {q.kind === 'order' && <ol className="max-w-xl">{order.map((v, i) => <li key={v} className="flex items-center gap-3 border-b py-1.5"><span className="w-4 font-mono text-sm text-muted-foreground">{i + 1}</span><span className="flex-1">{q.items[v]}</span><Button type="button" size="icon-xs" variant="ghost" aria-label={`Move “${q.items[v]}” up`} disabled={!i} onClick={() => move(i, -1)}>↑</Button><Button type="button" size="icon-xs" variant="ghost" aria-label={`Move “${q.items[v]}” down`} disabled={i === order.length - 1} onClick={() => move(i, 1)}>↓</Button></li>)}</ol>}
          <div className="mt-3 flex items-start gap-4"><Button type="submit" size="sm" variant="secondary" className="shrink-0">Check my answer</Button><p aria-live="polite" className="min-h-8 pt-1.5 text-[0.9375rem] leading-snug">{said && <span className="rise block"><strong className={said.ok ? 'text-ok' : 'text-bad'}>{said.ok ? 'Right.' : 'Not quite.'}</strong> {said.why}</span>}</p></div>
        </div>
      </fieldset>
    </form>
  )
}

/** Graded questions, then a written decision the learner compares with a model answer. */
export function Written({ slug, questions, model, checklist, onAll, solution }: { slug: string; questions: Question[]; model: ReactNode; checklist: string[]; onAll: () => void; solution: ReactNode }) {
  const [right, setRight] = useState<number[]>([]), key = 'sdl-record-' + slug, [text, setText] = useState(''), [reveal, setReveal] = useState(false)
  useEffect(() => { try { setText(localStorage.getItem(key) ?? '') } catch { /* not saved */ } }, [])
  useEffect(() => { if (right.length === questions.length) onAll() }, [right.length])
  return (
    <section className="grid gap-x-16 px-5 py-14 sm:px-10 xl:grid-cols-2" aria-label="Explain it">
      <div>
      <h2 className="text-2xl font-semibold tracking-[-0.02em]">Explain it</h2>
      <p className="mb-7 mt-1 text-muted-foreground">{right.length} of {questions.length} answered. Passing the tests and answering these completes the chapter.</p>
      {questions.map((q, i) => <Ask key={q.ask} q={q} n={i + 1} onRight={() => setRight(r => (r.includes(i) ? r : [...r, i]))} />)}
      </div>
      <div className="self-start max-xl:border-t max-xl:py-7 xl:sticky xl:top-32 xl:max-h-[calc(100dvh-9rem)] xl:overflow-y-auto xl:px-1">
        <h3 className="text-2xl font-semibold tracking-[-0.02em]">Write the decision down</h3>
        <p className="mt-1 text-muted-foreground">What did you choose, what did you turn down, and what does it cost? This isn’t graded. Compare it with the model answer when you’re done.</p>
        <textarea value={text} onChange={e => { setText(e.target.value); try { localStorage.setItem(key, e.target.value) } catch { /* not saved */ } }} rows={5} aria-label="Your decision" placeholder="We chose … because … We turned down … because … The price we pay is …" className="mt-3 w-full rounded-lg border border-input bg-card p-3 leading-relaxed placeholder:text-muted-foreground" />
        <Button size="sm" variant="secondary" className="mt-2" disabled={text.trim().length < 40 && !reveal} onClick={() => setReveal(true)}>Compare with a model answer</Button>
        {text.trim().length < 40 && !reveal && <span className="ml-3 text-sm text-muted-foreground">Write a sentence or two first.</span>}
        {reveal && <div className="rise mt-5"><blockquote className="border-l-2 border-tint pl-5 leading-relaxed">{model}</blockquote><p className="mt-5 text-sm font-medium">Does yours…</p><ul className="mt-1.5 space-y-1">{checklist.map(c => <li key={c}><label className="flex gap-2.5 text-[0.9375rem]"><input type="checkbox" className="mt-1 size-4 accent-[var(--tint)]" />{c}</label></li>)}</ul><h3 className="mt-8 text-[1.0625rem] font-medium">Designs side by side</h3><div className="mt-2 overflow-x-auto">{solution}</div></div>}
      </div>
    </section>
  )
}
export const SolutionTable = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => <table className="w-full min-w-[34rem] text-sm tabular-nums"><thead><tr className="border-b text-left text-muted-foreground">{head.map(h => <th key={h} className="py-1.5 pr-4 font-normal">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className="border-b align-top">{r.map((c, j) => <td key={j} className="py-2 pr-4">{c}</td>)}</tr>)}</tbody></table>
