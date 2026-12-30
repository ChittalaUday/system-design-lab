import { url } from '@/lib/url'
import { useEffect, useState } from 'react'
import { ArrowRight, Moon, PanelLeft, Search, Trophy } from 'lucide-react'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { PARTS } from '@/lib/curriculum'
import { STEPS } from '@/lib/progress'
import { toggleFocus, toggleTheme } from '@/lib/chrome'


export default function CommandPalette({ current }: { current?: string }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setOpen(o => !o) } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  const run = (f: () => void) => () => { setOpen(false); f() }
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex h-8 w-9 items-center justify-center gap-2 rounded-lg bg-secondary px-2.5 text-sm text-muted-foreground hover:text-foreground sm:w-72 sm:justify-start">
        <Search className="size-4 shrink-0" aria-hidden /> <span className="hidden flex-1 text-left sm:block">Search chapters and actions</span>
        <span className="sr-only sm:hidden">Search</span> <kbd className="hidden font-mono text-xs sm:block">⌘K</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Jump to a chapter or run an action">
        <CommandInput placeholder="Chapter, step or action" />
        <CommandList>
          <CommandEmpty>Nothing matches. Try a topic such as “cache”.</CommandEmpty>
          {current && (
            <CommandGroup heading="This chapter">
              {STEPS.map((s, i) => <CommandItem key={s} onSelect={run(() => { location.hash = s.toLowerCase() })}><ArrowRight /> {i + 1}. {s}</CommandItem>)}
            </CommandGroup>
          )}
          <CommandGroup heading="Actions">
            <CommandItem onSelect={run(() => { location.href = url('/#rewards') })}><Trophy /> See your towers and badges</CommandItem>
            <CommandItem onSelect={run(toggleTheme)}><Moon /> Switch between light and dark</CommandItem>
            <CommandItem onSelect={run(toggleFocus)}><PanelLeft /> Hide or show the sidebar</CommandItem>
          </CommandGroup>
          {PARTS.map(p => (
            <CommandGroup key={p.name} heading={p.name}>
              {p.chapters.map(c => (
                <CommandItem key={c.slug} value={`${c.title} ${c.goal}`} onSelect={run(() => { location.href = url(`/learn/${c.slug}`) })}>
                  {c.title}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </CommandDialog>
    </>
  )
}
