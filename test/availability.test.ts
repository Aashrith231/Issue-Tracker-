import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../server/analyze.js'
import { differences } from '../server/store.js'
import { guidance, metric, references } from '../server/scan.js'
import { symbols } from '../server/inspect.js'
import { defaults, profile, day, rank, type Note, type Raw, type Pull, type Status } from '../shared/model.js'

// Synthetic, labelled cases. Timestamps are relative to a frozen clock.
const now = Date.UTC(2026, 9, 10),
  at = (d: number) => new Date(now - d * day).toISOString()
const p = profile('TypeScript')
const note = (text: string, by = 'dev', days = 2, maintainer = false): Note => ({
  text,
  by,
  at: at(days),
  url: 'https://github.com/example/test/issues/1#' + by + days,
  maintainer,
})
const pr: Pull = {
  title: 'Fixes #1',
  state: 'open',
  by: 'contributor',
  at: at(1),
  url: 'https://github.com/example/test/pull/2',
  num: 2,
}
const base: Raw = {
  repo: 'example/test',
  num: 1,
  body: '',
  title: 'Fix the issue',
  labels: [],
  by: 'author',
  created: at(30),
  updated: at(1),
  assignees: [],
  notes: [],
  pulls: [],
  reactions: 0,
  missing: [],
}
const run = (raw: Partial<Raw>, prof = p) => analyze({ ...base, ...raw }, prof, defaults, undefined, now)
const cases: [string, Partial<Raw>, Status][] = [
  [
    'negative maintainer statement preserves a claim',
    { notes: [note("I'll take this."), note('This is not available to work on.', 'owner', 1, true)] },
    'Claimed',
  ],
  [
    'question does not release active work',
    { notes: [note("I'll take this."), note('Is this available again?', 'owner', 1, true)] },
    'Claimed',
  ],
  ['unassigned, no signals', {}, 'Available'],
  ['request is interest only', { notes: [note('Can I work on this?')] }, 'Available'],
  ['request for assignment', { notes: [note('Please assign this to me.')] }, 'Available'],
  ['availability question', { notes: [note('Is this issue still available?')] }, 'Available'],
  ['informal claim in body', { body: 'I will take this one.' }, 'Claimed'],
  ['claim in thread', { notes: [note("I'll work on this.")] }, 'Claimed'],
  ['progress', { notes: [note('I am working on this.')] }, 'In progress'],
  ['submitted fix', { notes: [note('I have submitted a fix.')] }, 'In progress'],
  [
    'withdrawal cancels own claim',
    { notes: [note('I am working on this.'), note('I am no longer working on this.', 'dev', 1)] },
    'Available',
  ],
  [
    'withdrawal leaves other developer active',
    { notes: [note("I'll take this."), note("I'll work on this.", 'two'), note('Unassign me', 'dev', 1)] },
    'Claimed',
  ],
  [
    'maintainer approval',
    { notes: [note('Can I work on this?'), note('@dev go ahead', 'owner', 1, true)] },
    'Claimed',
  ],
  ['old assignment', { created: at(400), updated: at(365), assignees: ['dev'] }, 'Assigned'],
  [
    'old informal claim has gone quiet',
    { created: at(150), updated: at(88), notes: [note("I'll take this.", 'dev', 90)] },
    'Possibly abandoned',
  ],
  [
    'unassigned event',
    { notes: [note("I'll take this."), { ...note('unassigned', 'dev', 1), event: 'unassigned' }] },
    'Available',
  ],
  ['open PR beats a claim', { pulls: [pr], notes: [note("I'll take this.")] }, 'Open PR'],
  ['merged closing PR', { pulls: [{ ...pr, state: 'merged', closing: true }] }, 'Resolved'],
  ['merged mention only', { pulls: [{ ...pr, state: 'merged' }] }, 'Available'],
  ['withdrawn PR', { pulls: [{ ...pr, state: 'closed' }] }, 'Available'],
  ['unavailable timeline', { missing: ['timeline'] }, 'Unknown'],
  ['dependency in description', { body: 'Blocked by #42' }, 'Blocked'],
  ['native dependency', { notes: [{ ...note('Upstream fix'), event: 'Blocked by dependency' }] }, 'Blocked'],
  [
    'maintainer clarification',
    { notes: [note('Can you clarify?', 'owner', 1, true)] },
    'Needs clarification',
  ],
  ['stale issue', { created: at(500), updated: at(200) }, 'Stale'],
  ['old but recently confirmed', { created: at(1700), updated: at(1) }, 'Available'],
  ['quoted claim is ignored', { notes: [note('> I am working on this.\nIs there an update?')] }, 'Available'],
]
for (const [name, raw, expected] of cases)
  test(name, () => {
    const i = run(raw)
    assert.equal(i.status, expected)
    assert.equal(i.recommended, expected === 'Available')
    assert.ok(i.score >= 0 && i.score <= 100)
  })
test('competition counts contributors once and separates interest from claims', () => {
  const i = run({
    notes: [note('Can I work on this?'), note('Can I work on this?'), note('Please assign me.', 'two')],
  })
  assert.equal(i.interested.length, 2)
  assert.equal(i.active.length, 0)
  assert.equal(i.competition, 24)
  assert.ok(run({ pulls: [pr, { ...pr, num: 3, url: pr.url + '3' }] }).competition > i.competition)
})
test('old repo, active repo and missing data have conservative distinct outcomes', () => {
  assert.equal(run({}, { ...p, pushed: at(400) }).status, 'Stale')
  assert.equal(run({}, { ...p, archived: true }).recommended, false)
  assert.ok(run({}, { ...p, response: metric([1, 2, 3, 1, 5]) }).score > run({}).score)
  assert.equal(run({ missing: ['comments'] }).confidence, 'Low')
})
test('clear unlabeled issue outranks sparse issue without a difficulty penalty', () => {
  const full = {
    body: 'Steps to reproduce: open router.ts and pass a null route. Expected behavior: return an empty list without throwing an error.',
  }
  assert.ok(run(full).score > run({}).score)
  assert.equal(run({ ...full, labels: ['hard'] }).score, run({ ...full, labels: ['easy'] }).score)
  assert.equal(
    rank(
      { ...defaults, availability: 87 },
      { availability: 12, competition: 0, clarity: 0, responsiveness: 0, impact: 0, relevance: 0 },
    ),
    87,
  )
})
test('activity diffs distinguish changes, released work and closed PRs', () => {
  const prev = { ...base, body: 'Blocked by #3', assignees: ['a'], pulls: [pr] }
  const changes = differences(
    prev,
    { ...base, notes: [note('I am no longer working on this.'), note('Confirmed', 'owner', 0, true)] },
    p,
  )
  for (const kind of [
    'Competing PR closed',
    'Requirements changed',
    'Maintainer replied',
    'Unassigned',
    'New opportunity',
    'Contributor withdrew',
  ])
    assert.ok(changes.includes(kind), kind)
  assert.ok(differences({ ...base, labels: ['blocked'] }, base, p).includes('Unblocked'))
})
test('PR links are scoped to repository, exact issue and closing intent', () => {
  assert.ok(references(pr, 'example/test', 1)?.closing)
  assert.equal(references(pr, 'example/test', 11), undefined)
  assert.equal(references({ ...pr, title: 'fixes other/test#1' }, 'example/test', 1), undefined)
  assert.ok(
    references({ ...pr, title: 'closes https://github.com/example/test/issues/1' }, 'example/test', 1)
      ?.closing,
  )
})
test('statistical samples, policy extraction and declarations', () => {
  assert.deepEqual(metric([]), { n: 0, value: null, confidence: 'Low' })
  assert.equal(metric([30, 1, 2, 6]).value, 4)
  assert.equal(metric([1, 0, 0, 1], true).value, 50)
  assert.equal(
    guidance(
      'Welcome\nDo not submit AI-generated changes.\nClaim before working.',
      'https://github.com/example/test',
    ).length,
    2,
  )
  assert.deepEqual(symbols('class Router {}\nfunction route(){}', 'Router'), ['Router', 'route'])
})
