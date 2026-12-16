// Explicit opt-in. Uses a throwaway store and never touches the user's sources.
import { Store } from '../server/store.js'
import { Github, source } from '../server/github.js'
import { Scanner } from '../server/scan.js'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
const id = source(process.argv[2] || 'pallets/itsdangerous')
if (!id.includes('/')) throw Error('Expected owner/repository')
const db = new Store(':memory:')
const gh = new Github(db),
  worker = new Scanner(db, gh)
db.add(id)
worker.queue(true)
await worker.tick()
if (db.repos()[0].state === 'waiting' && process.argv.includes('--wait-for-reset')) {
  const ms = db.repos()[0].retry - Date.now() + 1000
  console.log('Retry scheduled at', new Date(Date.now() + ms).toISOString())
  await wait(Math.max(ms, 0))
  await worker.tick()
}
const report = () => {
  const r = db.repos()[0],
    issues = db.issues()
  console.log({
    repository: id,
    state: r.state,
    language: r.language,
    last: r.last,
    error: r.error,
    progress: r.progress,
    warnings: r.warnings,
    remaining: gh.remaining,
    commits: r.commits.length,
    policies: r.guides.length,
    issues: issues.length,
    firstReply: r.response,
    review: r.review,
    merge: r.merge,
  })
  console.table(
    issues.slice(0, 10).map(({ num, status, score, confidence, comments, pulls }) => ({
      num,
      status,
      score,
      confidence,
      comments,
      links: pulls.length,
    })),
  )
  assert.equal(r.state, 'idle')
  assert.ok(r.last)
  assert.equal(new Set(issues.map((i) => i.num)).size, issues.length)
}
report()
if ((gh.remaining ?? 0) > 22) {
  worker.queue(false)
  await worker.tick()
  report()
}
db.db.close()
