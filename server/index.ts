import { existsSync } from 'node:fs'
import { createServer as httpServer } from 'node:http'
import express from 'express'
import { Store } from './store.js'
import { createApp } from './app.js'

if (existsSync('.env')) process.loadEnvFile('.env')
const dir = process.env.DATA_DIR || 'data'
const port = Number(process.env.PORT || 4173),
  host = process.env.HOST || '127.0.0.1'
const remote = !['127.0.0.1', '::1', 'localhost'].includes(host) || !!process.env.PUBLIC_HOST
if (remote && (process.env.APP_PASSWORD?.trim().length || 0) < 16)
  throw Error('Set APP_PASSWORD to at least 16 characters before enabling remote access.')
if (remote && process.argv.includes('--dev')) throw Error('Use npm start for network deployments.')
const db = new Store(dir)
const { app, scanner } = createApp(db)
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
const timer = setInterval(() => scanner.tick().catch(() => console.error('Worker tick failed')), 1500)
function shutdown() {
  clearInterval(timer)
  server.close(() => {
    const drain = setInterval(() => {
      if (scanner.running) return
      clearInterval(drain)
      db.db.close()
    }, 100)
  })
  // Interrupted scans resume from SQLite when the process restarts.
  setTimeout(() => process.exit(0), 9000).unref()
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
