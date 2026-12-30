import type { Scene } from '@/scene/types'

/** Pictures used by lessons, one file per chapter. An unknown name stops the build. */
const files = import.meta.glob<{ scenes: Record<string, Scene> }>('@/chapters/*/scenes.ts', { eager: true })
const of = (slug: string) => Object.entries(files).find(([k]) => k.includes(`/chapters/${slug}/`))?.[1].scenes
export function sceneOf(slug: string, name: string): Scene {
  const s = of(slug)?.[name]
  if (!s) throw new Error(`Chapter "${slug}" has no scene called "${name}"`)
  return s
}
