import { defineConfig } from 'vite'
export default defineConfig({
  build: { outDir: 'dist/web' },
  server: { fs: { deny: ['.env*', '**/.git/**', '**/data/**', '**/*.sqlite*', '**/server/**'] } },
})
