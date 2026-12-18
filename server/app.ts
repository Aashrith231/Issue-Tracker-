import express from 'express'
import { createHash, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { defaults, link, type BrowseSnapshot, type Dashboard, type Snapshot } from '../shared/model.js'
import { Github, GitError, source } from './github.js'
import { Store } from './store.js'
import { Scanner } from './scan.js'
import { inspect } from './inspect.js'

const repo = z
  .string()
  .transform((x) => source(x))
  .refine((x) => x.includes('/'))
const issue = z.object({ repo, num: z.number().int().positive() })
const weights = z
  .object(
    Object.fromEntries(Object.keys(defaults).map((k) => [k, z.number().int().min(0).max(100)])) as Record<
      keyof typeof defaults,
      z.ZodNumber
    >,
  )
  .refine((w) => Object.values(w).some(Boolean))
const settings = z.object({
  interval: z
    .number()
    .int()
    .min(0)
    .max(10080)
    .refine((v) => v === 0 || v >= 5),
  notify: z.boolean(),
  weights,
})
export function createApp(db: Store, gh = new Github(db)) {
  const app = express(),
    scanner = new Scanner(db, gh)
  app.disable('x-powered-by')
  const hosts = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', process.env.PUBLIC_HOST?.toLowerCase()])
  const password = process.env.APP_PASSWORD
  const publicDashboard = process.env.PUBLIC_DASHBOARD === '1' && !!password
  const hash = (value: string) => createHash('sha256').update(value).digest()
  const expected = password ? hash('Basic ' + Buffer.from('issueradar:' + password).toString('base64')) : null
  app.use((req, res, next) => {
    if (!req.hostname || !hosts.has(req.hostname.toLowerCase()))
      return res.status(403).send('Unrecognized host')
    if (/(?:^|\/)(?:\.env[^/]*|\.git|data|server)(?:\/|$)|\.sqlite/i.test(req.path))
      return res.sendStatus(404)
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    })
    const read = req.method === 'GET' || req.method === 'HEAD'
    const publicPage =
      publicDashboard &&
      read &&
      (req.path === '/' ||
        req.path === '/api/dashboard' ||
        req.path === '/radar.svg' ||
        /^\/assets\/[\w.-]+$/.test(req.path))
    if (req.path === '/admin' || req.path === '/admin/') res.set('Cache-Control', 'no-store')
    if (
      expected &&
      !publicPage &&
      req.path !== '/api/health' &&
      !timingSafeEqual(hash(req.get('authorization') || ''), expected)
    ) {
      res.set('Cache-Control', 'no-store')
      res.set('WWW-Authenticate', 'Basic realm="IssueRadar", charset="UTF-8"')
      return res.status(401).json({ error: 'Sign in to IssueRadar.' })
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.get('origin')
      if (
        !req.is('application/json') ||
        (origin && origin !== 'http://' + req.get('host') && origin !== 'https://' + req.get('host'))
      )
        return res.status(403).json({ error: 'Cross-origin request rejected.' })
    }
    next()
  })
  app.use('/api', express.json({ limit: '128kb' }), (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.get('/api/health', (_req, res) => {
    db.all('SELECT 1')
    res.json({ ok: true })
  })
  function ownerSnapshot(): Snapshot {
    return {
      repos: db.repos(),
      issues: db.issues(),
      closed: db.closed(),
      feed: db.feed(),
      settings: db.settings(),
      token: gh.authenticated,
      clone: process.env.ALLOW_CLONE === '1',
      webhook: !!process.env.WEBHOOK_URL,
      history: db.get('history', []),
      rate: gh.remaining,
      reset: gh.reset,
    }
  }
  app.get('/api/state', (_req, res) => res.json(ownerSnapshot()))
  app.get('/api/dashboard', (_req, res) => {
    if (!publicDashboard) {
      res.json({ mode: 'owner', data: ownerSnapshot() } satisfies Dashboard)
      return
    }
    const repos = db
      .repos()
      .filter((r) => r.enabled && r.last && !r.error)
      .map(({ id, enabled, last, branch, guides }) => ({ id, enabled, last, branch, guides, warnings: [] }))
    const published = new Set(repos.map((r) => r.id))
    const issues: BrowseSnapshot['issues'] = db
      .issues()
      .filter((i) => published.has(i.repo))
      .map((i) => {
        // A token can see linked PRs in other repositories. Publish only links from the scanned repo.
        const repoUrl = link(i.repo).toLowerCase()
        const sameRepo = (pr: { url: string }) => pr.url.toLowerCase().startsWith(repoUrl + '/pull/')
        return {
          ...i,
          pulls: i.pulls.filter(sameRepo),
          similar: i.similar.filter(sameRepo),
          evidence: i.evidence.filter((e) => e.url.toLowerCase().startsWith(repoUrl + '/issues/')),
          saved: false,
          stage: 'none',
        }
      })
    res.json({ mode: 'public', data: { repos, issues } } satisfies Dashboard)
  })
  app.post('/api/discover', async (req, res) => {
    const inputs = z.array(z.string().min(1).max(250)).min(1).max(100).parse(req.body.sources)
    res.json({ repos: await gh.discover(inputs) })
  })
  app.post('/api/sources', (req, res) => {
    const ids = z.array(repo).min(1).max(2000).parse(req.body.repos)
    for (const id of new Set(ids)) {
      db.add(id)
      db.run(
        "UPDATE repos SET enabled=1,state='queued',error='',retry=0 WHERE id=? AND state!='scanning'",
        id,
      )
    }
    res.json({ ok: true })
  })
  app.post('/api/repository', (req, res) => {
    const { id, enabled } = z.object({ id: repo, enabled: z.boolean() }).parse(req.body)
    db.run(
      "UPDATE repos SET enabled=?,state=?,retry=0,error='',progress='' WHERE id=?",
      +enabled,
      enabled ? 'queued' : 'idle',
      id,
    )
    res.json({ ok: true })
  })
  app.post('/api/scan', (req, res) => {
    const { full, id } = z.object({ full: z.boolean(), id: repo.optional() }).parse(req.body)
    scanner.queue(full, id)
    res.json({ ok: true })
  })
  app.post('/api/mark', (req, res) => {
    const { repo, num, saved, stage } = issue
      .extend({ saved: z.boolean(), stage: z.enum(['none', 'dismissed', 'investigating']) })
      .parse(req.body)
    if (!db.mark(repo, num, { saved, stage })) throw new GitError('Issue not found.', 404)
    res.json({ ok: true })
  })
  app.post('/api/settings', (req, res) => {
    db.set('settings', settings.parse(req.body))
    res.json({ ok: true })
  })
  let inspecting = false
  app.post('/api/inspect', async (req, res) => {
    const { repo, num, local } = issue.extend({ local: z.boolean() }).parse(req.body)
    if (local && process.env.ALLOW_CLONE !== '1')
      throw new GitError('Inspection is disabled in this workspace.', 400)
    if (inspecting) throw new GitError('An inspection is already running.', 409)
    const row = db.all('SELECT raw FROM issues WHERE repo=? AND num=?', repo, num)[0]
    if (!row) throw new GitError('Issue not found.', 404)
    inspecting = true
    try {
      res.json(await inspect(gh, JSON.parse(row.raw), db.profile(repo), local))
    } finally {
      inspecting = false
    }
  })
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Unknown action.' })
  })
  const errors: express.ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof z.ZodError || err instanceof SyntaxError)
      return res.status(400).json({ error: 'Invalid input. Check repositories and settings.' })
    if (err instanceof GitError)
      return res.status(err.code || 502).json({
        error: err.message + (err.retry ? ' Try again after ' + new Date(err.retry).toISOString() + '.' : ''),
      })
    console.warn('Request failed:', err.name)
    res.status(500).json({ error: 'Could not complete this request. Check the server and try again.' })
  }
  app.use(errors)
  return { app, scanner }
}
