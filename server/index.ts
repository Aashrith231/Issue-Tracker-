import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createServer as httpServer } from 'node:http'
import express from 'express'
import { Store } from './store.js'
import { createApp } from './app.js'

if (existsSync('.env')) process.loadEnvFile('.env')
const dir = process.env.DATA_DIR || 'data'
const { app, scanner } = createApp(new Store(dir), new Store(join(dir, 'example')))
const port = Number(process.env.PORT || 4173),
  host = process.env.HOST || '127.0.0.1'
const server = httpServer(app)
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite')
  const vite = await createServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' })
  app.use(vite.middlewares)
} else {
  app.use(express.static('dist/web'))
  app.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: 'dist/web' }))
}
server.listen(port, host, () => console.log('IssueRadar running at http://' + host + ':' + port))
setInterval(() => scanner.tick().catch(() => console.error('Worker tick failed')), 1500)
