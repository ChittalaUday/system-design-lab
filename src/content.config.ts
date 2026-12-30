import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { z } from 'astro/zod'

export const collections = {
  chapters: defineCollection({
    loader: glob({ pattern: '*/lesson.mdx', base: './src/chapters', generateId: ({ entry }) => entry.split('/')[0] }),
    schema: z.object({ summary: z.string(), level: z.enum(['Starter', 'Intermediate', 'Advanced']), minutes: z.number(), objectives: z.array(z.string()), related: z.array(z.string()), sources: z.array(z.object({ title: z.string(), url: z.url() })) }),
  }),
}
