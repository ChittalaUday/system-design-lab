/** Learning progress and rewards. All of it lives in this browser only. */
export const STEPS = ['Understand', 'Explore', 'Simulate', 'Break', 'Fix', 'Prove'] as const
export const STEP_POINTS = 10, BADGE_POINTS = 25, LEVEL_POINTS = 100

/** Badges mark things an engineer would be glad to have done once, not clicks or days in a row. */
export const BADGES = {
  'first-fault': ['First outage', 'Break a running system on purpose'],
  'time-travel': ['Time traveller', 'Rewind a run to see what happened'],
  detective: ['Detective', 'Open a failed request and read why it failed'],
  scientist: ['Fair test', 'Compare two designs under identical traffic'],
  'black-hole': ['Black hole', 'Watch a broken server attract most of the traffic'],
  stuck: ['Stuck in doubt', 'Leave three services holding locks with nobody to ask'],
  split: ['Split decision', 'Make three-phase commit disagree with itself'],
  'charged-twice': ['Charged twice', 'Repeat a payment with one duplicated message'],
  stampede: ['Stampede', 'Move most keys at once and flood the database'],
  smooth: ['Even spread', 'Get every cache within 15% of its fair share'],
  unaided: ['Unaided', 'Pass a chapter’s tests without opening a hint'],
} as const
export type BadgeId = keyof typeof BADGES

interface Store { steps: Record<string, number[]>; badges: string[] }
const KEY = 'sdl-progress'
let memory: Store | null = null
export function read(): Store {
  if (memory) return memory
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    const steps = Object.fromEntries(Object.entries(v?.steps ?? {}).filter(([, s]) => Array.isArray(s)).map(([k, s]) => [k, (s as unknown[]).filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 6)]))
    return { steps, badges: Array.isArray(v?.badges) ? v.badges.filter((b: unknown) => typeof b === 'string' && b in BADGES) : [] }
  } catch { return { steps: {}, badges: [] } }
}
function write(s: Store) {
  try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { memory = s /* private mode: keep it for this page */ }
  dispatchEvent(new Event('sdl-progress'))
}
export const stepsDone = (slug: string) => read().steps[slug] ?? []
export const points = (s = read()) => Object.values(s.steps).flat().length * STEP_POINTS + s.badges.length * BADGE_POINTS
export const level = (p = points()) => Math.floor(p / LEVEL_POINTS) + 1

export function markStep(slug: string, step: number) {
  const s = read(), mine = s.steps[slug] ?? []
  if (mine.includes(step)) return
  const all = [...mine, step].sort()
  write({ ...s, steps: { ...s.steps, [slug]: all } })
  dispatchEvent(new CustomEvent('sdl-reward', { detail: { kind: all.length === 6 ? 'chapter' : 'step', slug, step } }))
}
export function award(id: BadgeId) {
  const s = read()
  if (s.badges.includes(id)) return
  write({ ...s, badges: [...s.badges, id] })
  dispatchEvent(new CustomEvent('sdl-reward', { detail: { kind: 'badge', id } }))
}
export type Reward = { kind: 'step' | 'chapter'; slug: string; step: number } | { kind: 'badge'; id: BadgeId }
