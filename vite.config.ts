import { defineConfig } from 'vite'

// raw/ holds several GB of source meshes: never watch it, never scan it for entries.
const PRIVATE = ['**/raw/**', '**/pipeline/**', '**/content/in/**', '**/content/pilot/**', '**/docs/**', '**/dist/**', '**/*.md', '**/*.csv']

export default defineConfig({
  base: './',
  // 'mpa' makes a missing data file a real 404 in dev instead of a copy of index.html
  appType: 'mpa',
  optimizeDeps: { entries: ['index.html'] },
  server: { watch: { ignored: PRIVATE }, fs: { deny: ['.env', '**/.git/**', '**/raw/**'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
})
