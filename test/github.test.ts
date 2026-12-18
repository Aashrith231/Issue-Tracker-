import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Github, GitError, source } from '../server/github.js'
import { Store } from '../server/store.js'
import { Scanner } from '../server/scan.js'

const json = (value: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(value), { status, headers })
const mem = () => new Store(':memory:')
const repo = 'example/project',
  base = '/repos/' + repo
const issue = {
  number: 1,
  state: 'open',
  body: 'Steps to reproduce: use router.ts.',
  title: 'Fix router crash',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: new Date().toISOString(),
  html_url: 'https://github.com/' + repo + '/issues/1',
  comments: 1,
  user: { login: 'reporter' },
  assignees: [],
  labels: [],
}
test('source normalization blocks URL, traversal and credential injection', () => {
  assert.equal(source('https://github.com/Team/Project.git/'), 'team/project')
  for (const s of [
    'https://evil.com/repo',
    'git@github.com:a/b',
    'https://github.com/a/b/pulls',
    'org/..',
    'org/.',
    'org/%2F',
    'org/a?bad',
    'https://user@github.com/x/y',
  ])
    assert.throws(() => source(s))
})
test('organization discovery follows pagination, omits archived sources and deduplicates', async () => {
  let calls = 0
  const gh = new Github(mem(), '', async (url) => {
    calls++
    return json(
      String(url).endsWith('page=1')
        ? Array.from({ length: 100 }, (_, i) => ({ full_name: 'example/p' + i, archived: i === 99 }))
        : [{ full_name: repo }],
    )
  })
  const ids = await gh.discover(['https://github.com/example', repo])
  assert.equal(calls, 2)
  assert.equal(ids.length, 100)
  assert.ok(ids.includes(repo))
})
test('conditional cache uses ETag and retries a transient GitHub failure', async () => {
  let count = 0
  const gh = new Github(mem(), '', async (_url, opts) => {
    count++
    if (count === 1) return json({}, 502)
    if (count === 2) return json({ id: 3 }, 200, { etag: 'cache-key' })
    assert.equal(new Headers(opts?.headers).get('if-none-match'), 'cache-key')
    return new Response(null, { status: 304 })
  })
  assert.deepEqual(await gh.request(base), await gh.request(base))
  assert.equal(count, 3)
})
test('rate limits pause follow-up requests without sleeping in the HTTP handler', async () => {
  let count = 0
  const reset = Math.floor(Date.now() / 1000) + 120
  const gh = new Github(mem(), '', async () => {
    count++
    return json({}, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) })
  })
  for (let i = 0; i < 2; i++)
    await assert.rejects(gh.request(base), (e: GitError) => e.code === 429 && e.retry >= reset * 1000)
  assert.equal(count, 1)
})
test('GraphQL read includes a server-only bearer credential and maps PR state', async () => {
  const gh = new Github(mem(), 'test-fixture-only', async (url, opts) => {
    assert.equal(url, 'https://api.github.com/graphql')
    assert.equal(new Headers(opts?.headers).get('authorization'), 'Bearer test-fixture-only')
    assert.match(String(opts?.body), /closedByPullRequestsReferences/)
    return json({
      data: {
        repository: {
          i1: {
            closedByPullRequestsReferences: {
              nodes: [
                {
                  number: 42,
                  title: 'fix',
                  url: 'https://github.com/example/project/pull/42',
                  state: 'MERGED',
                  author: { login: 'dev' },
                },
              ],
            },
          },
        },
      },
    })
  })
  const refs = await gh.graphql(repo, [1])
  assert.equal(refs.get(1)?.[0].state, 'merged')
  assert.equal(refs.get(1)?.[0].closing, true)
})
// A synthetic REST server covering the same paths as a public scan.
function fixture() {
  const requests: string[] = []
  const state = { phase: 0, limit: false, omit: false, prError: false, connected: false }
  const http: typeof fetch = async (input) => {
    const url = new URL(String(input)),
      path = url.pathname.slice(base.length)
    requests.push(path + url.search)
    if (path === '')
      return json({ language: 'TypeScript', default_branch: 'main', pushed_at: new Date().toISOString() })
    if (path === '/issues/1') return json(issue)
    if (path === '/issues' && state.omit) return json([])
    if (path === '/pulls' && state.prError) return json({}, 403)
    if (path === '/issues/1/timeline' && state.connected)
      return json([{ event: 'connected', created_at: issue.updated_at, id: 120 }])
    if (path === '/issues')
      return json(
        url.searchParams.get('state') === 'closed'
          ? []
          : [
              { ...issue, state: state.phase === 2 ? 'closed' : 'open' },
              { ...issue, number: 2, pull_request: {} },
            ],
      )
    if (path === '/issues/1/comments')
      return json([
        {
          user: { login: 'dev' },
          created_at: issue.updated_at,
          body: state.phase === 0 ? 'I am working on this.' : 'I am no longer working on this.',
          html_url: issue.html_url + '#issuecomment-1',
        },
      ])
    if (path === '/issues/1/timeline' && state.limit) return json({}, 429, { 'retry-after': '30' })
    if (path === '/issues/1/timeline' || path === '/pulls' || path === '/commits') return json([])
    if (path === '/git/trees/main')
      return json({
        tree: [
          { type: 'blob', path: 'src/router.ts', size: 36 },
          { type: 'blob', path: 'CONTRIBUTING.md', size: 60 },
        ],
      })
    if (path === '/contents/CONTRIBUTING.md')
      return json({
        content: Buffer.from('Do not submit AI-generated pull requests').toString('base64'),
        html_url: issue.html_url,
      })
    return json({}, 404)
  }
  return { requests, http, state }
}
test('missing items, failed PR coverage and unresolved timeline links cannot silently misclassify work', async () => {
  const db = mem(),
    f = fixture(),
    worker = new Scanner(db, new Github(db, '', f.http))
  db.add(repo)
  f.state.phase = 1
  worker.queue(true)
  await worker.tick()
  f.state.omit = true
  worker.queue(true)
  await worker.tick()
  assert.ok(f.requests.includes('/issues/1'))
  assert.equal(db.issues()[0].status, 'Available')
  f.state.prError = true
  worker.queue(false)
  await worker.tick()
  assert.equal(db.issues()[0].status, 'Unknown')
  f.state.prError = false
  f.state.connected = true
  worker.queue(true)
  await worker.tick()
  assert.deepEqual(db.issues()[0].missing, ['unverified timeline connection'])
})
test('full scan → incremental withdrawal → closure retains local state and avoids duplicates', async () => {
  const db = mem(),
    f = fixture(),
    worker = new Scanner(db, new Github(db, '', f.http))
  db.add(repo)
  worker.queue(true)
  await worker.tick()
  assert.equal(db.repos()[0].state, 'idle')
  assert.equal(db.issues().length, 1)
  assert.equal(db.issues()[0].status, 'In progress')
  assert.deepEqual(db.issues()[0].files, ['src/router.ts'])
  assert.equal(db.repos()[0].guides.length, 2)
  db.mark(repo, 1, { saved: true, stage: 'investigating' })
  f.state.phase = 1
  worker.queue(false)
  await worker.tick()
  assert.ok(f.requests.some((r) => r.includes('since=')))
  assert.equal(f.requests.filter((path) => path.startsWith('/git/trees/')).length, 1)
  assert.ok(db.issues()[0].saved)
  assert.equal(db.issues()[0].status, 'Available')
  assert.ok(db.feed().some((x) => x.kind === 'New opportunity'))
  const count = db.feed().length
  worker.queue(false)
  await worker.tick()
  assert.equal(db.feed().length, count)
  f.state.phase = 2
  worker.queue(false)
  await worker.tick()
  assert.equal(db.issues().length, 0)
  assert.equal(db.feed()[0].kind, 'Closed')
  assert.equal(db.closed()[0].num, 1)
  f.state.phase = 1
  worker.queue(false)
  await worker.tick()
  assert.equal(db.closed().length, 0)
  assert.ok(db.issues()[0].saved)
})
test('persistent worker resumes a rate-limited scan from cached pages after restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'radar-test-')),
    f = fixture()
  let db = new Store(dir)
  try {
    f.state.limit = true
    const worker = new Scanner(db, new Github(db, '', f.http))
    db.add(repo)
    worker.queue(true)
    await worker.tick()
    assert.equal(db.repos()[0].state, 'waiting')
    assert.ok(db.repos()[0].retry > Date.now())
    db.db.close()
    db = new Store(dir)
    f.state.limit = false
    db.run('UPDATE repos SET retry=0')
    await new Scanner(db, new Github(db, '', f.http)).tick()
    assert.equal(db.repos()[0].state, 'idle')
    assert.equal(f.requests.filter((x) => x.startsWith('/issues/1/comments')).length, 1)
    assert.equal(db.issues().length, 1)
  } finally {
    db.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
