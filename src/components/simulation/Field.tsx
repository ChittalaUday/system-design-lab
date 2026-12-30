import { useEffect, useId, useState } from 'react'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'

/** Coarse by slider, exact by typing. */
export function NumberField({ label, unit = '', value, min, max, step = 1, onChange }: { label: string; unit?: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  const id = useId(), [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => { const n = Number(text); if (text.trim() && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, Math.round(n / step) * step))); else setText(String(value)) }
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <label htmlFor={id}>{label}</label>
        <span className="flex items-baseline gap-1 text-muted-foreground"><input id={id} inputMode="numeric" value={text} onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => e.key === 'Enter' && commit()} className="w-14 rounded-sm bg-transparent px-1 text-right font-mono tabular-nums text-foreground hover:bg-accent focus:bg-accent" />{unit && <span className="text-xs">{unit}</span>}</span>
      </div>
      <Slider className="mt-1.5 py-1.5" value={[value]} min={min} max={max} step={step} aria-label={label} onValueChange={([v]) => onChange(v)} />
    </div>
  )
}
export function ToggleField({ label, note, value, onChange }: { label: string; note?: string; value: boolean; onChange: (b: boolean) => void }) {
  const id = useId()
  return <div className="flex items-center justify-between gap-4 text-sm"><label htmlFor={id}>{label}{note && <span className="block text-[0.8125rem] text-muted-foreground">{note}</span>}</label><Switch id={id} checked={value} onCheckedChange={onChange} /></div>
}
/** A segmented control. Radio semantics, so arrow keys work without any code. */
export function Segmented<T extends string>({ label, value, options, onChange, hideLabel }: { label: string; value: T; options: { value: T; label: string; tone?: string }[]; onChange: (v: T) => void; hideLabel?: boolean }) {
  const name = useId()
  return (
    <fieldset className="text-sm"><legend className={hideLabel ? 'sr-only' : 'mb-1.5'}>{label}</legend>
      <div className="flex rounded-lg bg-secondary p-0.5">{options.map(o => (
        <label key={o.value} className={`flex-1 cursor-pointer rounded-md px-2 py-1 text-center text-[0.8125rem] font-medium text-muted-foreground transition-[background-color,color,box-shadow] duration-150 has-checked:bg-card has-checked:shadow-xs has-focus-visible:outline-3 has-focus-visible:outline-ring/50 ${o.tone ?? 'has-checked:text-foreground'}`}>
          <input type="radio" className="sr-only" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />{o.label}
        </label>
      ))}</div>
    </fieldset>
  )
}
