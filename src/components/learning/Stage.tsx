import { useEffect, useState } from 'react'
import SceneView from '@/scene/SceneView'
import type { Scene } from '@/scene/types'

export interface StageBeat { id: string; name: string; scene: Scene }
/** The picture beside the story. It follows whichever part of the lesson is being read. */
export default function Stage({ beats }: { beats: StageBeat[] }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>('[data-beat]')]
    const o = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) setI(els.indexOf(e.target as HTMLElement)) }, { rootMargin: '-38% 0px -61% 0px' })
    els.forEach(e => o.observe(e))
    return () => o.disconnect()
  }, [])
  const b = beats[i] ?? beats[0]
  return (
    <div className="flex h-full flex-col px-6 pb-6 xl:px-10">
      <div className="mx-auto flex min-h-0 w-full max-w-[68rem] flex-1 flex-col justify-center gap-8 py-6">
        <div key={'s' + i} className="rise flex min-h-0 shrink items-center"><SceneView scene={b.scene} fit /></div>
        <p key={i} className="rise mx-auto max-w-[34rem] shrink-0 text-balance text-center text-xl leading-snug tracking-[-0.01em]">{b.scene.caption}</p>
      </div>
      <nav aria-label="Parts of this lesson" className="flex gap-1.5">{beats.map((x, k) => <a key={x.id} href={'#' + x.id} title={x.name} aria-label={x.name} aria-current={k === i ? 'true' : undefined} className="group flex h-6 flex-1 items-center"><span className={`h-1 w-full rounded-full transition-colors duration-300 ${k <= i ? 'bg-tint' : 'bg-lo group-hover:bg-edge'}`} /></a>)}</nav>
    </div>
  )
}
