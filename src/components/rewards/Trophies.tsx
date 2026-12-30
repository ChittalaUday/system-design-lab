import { url } from '@/lib/url'
import { useEffect, useState } from 'react'
import { CHAPTERS, PARTS } from '@/lib/curriculum'
import { BADGES, LEVEL_POINTS, level, points, read, type BadgeId } from '@/lib/progress'
import Medal from './Medal'
import Tower from './Tower'

export default function Trophies() {
  const [s, setS] = useState<ReturnType<typeof read>>({ steps: {}, badges: [] })
  useEffect(() => { const f = () => setS(read()); f(); addEventListener('sdl-progress', f); addEventListener('storage', f); return () => { removeEventListener('sdl-progress', f); removeEventListener('storage', f) } }, [])
  const p = points(s), going = CHAPTERS.filter(c => s.steps[c.slug]?.length).slice(-3), badges = Object.keys(BADGES) as BadgeId[]
  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
      <div>
        <p className="text-[0.9375rem]"><span className="font-semibold">Level {level(p)}</span> <span className="text-muted-foreground">· {p} points · {LEVEL_POINTS - (p % LEVEL_POINTS)} to the next level</span></p>
        {going.length > 0 && <ul className="mt-6 flex flex-wrap gap-x-8 gap-y-6">
          {going.map(c => (
            <li key={c.slug}><a href={url(`/learn/${c.slug}`)} className="group block w-28 text-center text-sm"><span className="flex justify-center transition-transform duration-300 group-hover:-translate-y-1"><Tower done={s.steps[c.slug] ?? []} fresh="all" /></span><span className="mt-2 block group-hover:text-link">{c.title}</span></a></li>
          ))}
        </ul>}
        <div className="mt-7 flex flex-wrap gap-x-6 gap-y-5">
          {PARTS.map(p => <div key={p.name}><ul className="flex items-end border-b border-edge">{p.chapters.map(c => { const n = s.steps[c.slug]?.length ?? 0; return (
            <li key={c.slug}><a href={url(`/learn/${c.slug}`)} title={c.title} aria-label={`${c.title}, ${n} of 6 steps done`} className="group flex h-14 w-6 flex-col-reverse items-center gap-0.5 pb-px">{[0, 1, 2, 3, 4, 5].map(i => <span key={i} className={`h-1.5 w-4 rounded-[2px] border transition-colors ${i < n ? 'border-tint bg-tint' : i ? 'border-transparent group-hover:border-edge' : 'border-edge'}`} />)}</a></li>) })}</ul><p className="mt-1.5 text-[0.8125rem] text-muted-foreground">{p.name}</p></div>)}
        </div>
      </div>
      <ul className="grid content-start gap-x-8 gap-y-5 sm:grid-cols-2">
        {badges.map(id => { const earned = s.badges.includes(id); return (
          <li key={id} className="flex items-center gap-3.5"><Medal id={id} earned={earned} /><div className="text-sm"><p className={earned ? 'font-semibold' : 'font-medium text-muted-foreground'}>{BADGES[id][0]}{earned && <span className="sr-only"> (earned)</span>}</p><p className="text-muted-foreground">{BADGES[id][1]}</p></div></li>
        ) })}
      </ul>
    </div>
  )
}
