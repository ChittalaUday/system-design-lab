import { useEffect, useRef, useState } from 'react'

const FILES = import.meta.glob(['@/figures/*.js', '!@/figures/kernel.js'], { import: 'default' })
const INK = { '--hairline-plate': 'var(--background)', '--hairline-hi': 'var(--foreground)', '--hairline-edge': 'var(--edge)', '--hairline-mid': 'var(--edge)', '--hairline-lo': 'var(--lo)' } as React.CSSProperties
/** Our own Hairline figures. Left alone they give themselves a slow tour; a pointer takes over at once. */
export const FIGURES = {
  pistons: 'Five pistons share one base. Press one down and the others rise to carry its load.',
  strongbox: 'A chest with three keys. The lid lifts only when all three have turned.',
  carousel: 'A ring of slides and four stops. Each slide belongs to the next stop round, and rises with it.',
}
export default function Figure({ name, caption }: { name: keyof typeof FIGURES; caption?: string }) {
  const host = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), [read, setRead] = useState('')
  useEffect(() => {
    let gone = false, stop = () => {}
    Promise.all([FILES[`/src/figures/${name}.js`](), import('@/figures/kernel.js')]).then(([f, { HL }]: any[]) => {
      if (gone) return
      HL.inject(document)
      const out = { set textContent(v: string) { setRead(v === 'rest' ? '' : v) } }
      const made = f.mount({ stage: host.current, svg: svg.current, read: out }, f.range[1]), tour = HL.tour(host.current, f.tour)
      stop = () => { tour.stop(); made.destroy() }
    })
    return () => { gone = true; stop() }
  }, [name])
  return (
    <figure className="mx-auto w-full max-w-lg">
      <div ref={host} data-hairline role="img" aria-label={FIGURES[name]} style={{ aspectRatio: '5 / 4', position: 'relative', ...INK }}><svg ref={svg} viewBox="0 0 400 320" aria-hidden /></div>
      {caption && <figcaption className="flex justify-between gap-4 text-[0.9375rem] text-muted-foreground"><span>{caption}</span><span className="shrink-0 font-mono text-[0.8125rem] leading-6" aria-hidden>{read}</span></figcaption>}
    </figure>
  )
}
