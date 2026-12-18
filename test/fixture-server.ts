// Isolated browser fixtures. No worker runs against these fictional repositories.
import express from 'express'
import { createApp } from '../server/app.js'
import { Store } from '../server/store.js'
import { Github } from '../server/github.js'
import { seed } from './sample.js'
const db = new Store(':memory:')
seed(db)
const { app } = createApp(db, new Github(db, '', async () => Response.json({}, { status: 404 })))
app.use(express.static('dist/web'))
app.listen(4192, '127.0.0.1')

const publicDb = new Store(':memory:')
seed(publicDb)
publicDb.add('fixture/unscanned')
process.env.APP_PASSWORD = 'public-dashboard-test-password'
process.env.PUBLIC_DASHBOARD = '1'
const { app: publicApp } = createApp(publicDb)
publicApp.use(express.static('dist/web'))
publicApp.get('/admin', (_req, res) => res.sendFile('index.html', { root: 'dist/web' }))
publicApp.listen(4193, '127.0.0.1')
