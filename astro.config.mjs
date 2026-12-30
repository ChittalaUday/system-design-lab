import { defineConfig } from 'astro/config'
import react from '@astrojs/react'
import mdx from '@astrojs/mdx'
import tailwindcss from '@tailwindcss/vite'

// Hairline figures are written for the skill's own bench, which provides HL and hairline() as globals.
const figures = {
  name: 'hairline-figures', enforce: 'pre',
  transform: (code, id) => (/\/src\/figures\/(?!kernel)[\w-]+\.js$/.test(id.split('?')[0]) ? `import { HL } from './kernel.js'; let figure; const hairline = f => (figure = f);${code}\nexport default figure` : null),
}

export default defineConfig({
  // GitHub Pages serves the site from /<repo>. Everywhere else it is at the root.
  base: process.env.BASE_PATH || '/',
  build: { format: 'file' },
  integrations: [react(), mdx()],
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  markdown: { shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false } },
  devToolbar: { enabled: false },
  vite: {
    plugins: [figures, tailwindcss()],
    // Labs load lazily. Without this, dev finds their libraries late and loads React twice on the first visit.
    optimizeDeps: { entries: ['src/**/*.tsx'] },
  },
})
