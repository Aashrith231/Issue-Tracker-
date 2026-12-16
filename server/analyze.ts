import {
  age,
  defaults,
  link,
  rank,
  type Raw,
  type Profile,
  type Issue,
  type Note,
  type Weights,
  type Evidence,
  type Mark,
  type Status,
} from '../shared/model.js'

const clamp = (n: number) => Math.min(100, Math.max(0, n))
const release =
  /\b(?:no longer (?:have (?:the )?time|(?:able to |going to )?(?:work|working))|not working on|can(?:not|'t) (?:continue|work)|won't (?:work|continue|be (?:able to|working))|unassign me|giving (?:it |this )?up|stepping (?:away|back)|dropping this|someone else can (?:take|work)|abandoning)\b/i
const request =
  /(?:\b(?:can|could|may|should) i (?:please )?(?:take|try|pick|work|fix|handle|tackle)|assign (?:this |it )?to me|assign me|interested in (?:this|working)|(?:still )?(?:available|up for grabs)\s*\?|(?:i'd|i would) (?:like|love) to (?:work|take|try))/i
const claim =
  /\b(?:i(?:'ll| will| am going to| plan to) (?:take|work|tackle|pick|handle|fix)|i(?:'m| am) (?:taking|claiming)|i claim|taking this (?:one|on))\b|^\/assign\s*$/im
const progress =
  /\b(?:i(?:'m| am|'ve| have)? (?:currently |already |started )?(?:working on|started work|implemented|almost done|pushed|submitted|opened (?:a |my )?(?:pr|pull request)|have a fix)|my (?:pr|implementation) is|i(?: have|'ve) been working)\b/i
const approval =
  /(?:go ahead|please (?:proceed|take (?:it|this)|work on)|assigned (?:it |this )?to|you can (?:take|work)|feel free to (?:work|take))/i
const stop = new Set(
  'the this with from when and are for add should can bug fix issue feature have does not new use after support into allow using that error tests file test expected behavior steps reproduce documentation'.split(
    ' ',
  ),
)
export function words(s: string) {
  return [
    ...new Set(
      s
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((x) => x.length > 2 && !stop.has(x)),
    ),
  ].slice(0, 36)
}
// Build a bounded inverted index once per repository, not once per issue.
const indexes = new WeakMap<string[], Map<string, string[]>>()
function candidates(paths: string[], title: string, body: string) {
  if (paths.length < 1000) return paths
  let index = indexes.get(paths)
  if (!index) {
    index = new Map()
    for (const path of paths) {
      for (const word of words(path)) {
        const bucket = index.get(word) || []
        if (bucket.length < 250) bucket.push(path)
        index.set(word, bucket)
      }
    }
    indexes.set(paths, index)
  }
  return [...new Set(words(title + ' ' + body.slice(0, 2000)).flatMap((w) => index!.get(w) || []))]
}
export function relevant<T>(items: T[], text: (item: T) => string, title: string, body: string, limit = 6) {
  const terms = words(title),
    extra = words(body.slice(0, 3000)),
    bodyLower = body.toLowerCase()
  return items
    .map((item) => {
      const path = text(item).toLowerCase(),
        base = path.split('/').at(-1)!
      const score =
        (base.length > 5 && bodyLower.includes(base) ? 18 : 0) +
        terms.reduce((s, t) => s + (base.includes(t) ? 4 : path.includes(t) ? 2 : 0), 0) +
        extra.reduce((s, t) => s + (base.includes(t) ? 1 : 0), 0)
      return { item, score }
    })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item)
}
export function analyze(
  raw: Raw,
  p: Profile,
  w = defaults,
  mark: Mark = { saved: false, stage: 'none' },
  now = Date.now(),
): Issue {
  const { notes, ...r } = raw,
    url = link(r.repo, r.num),
    body = r.body,
    labels = r.labels.join(' '),
    topic = r.title + ' ' + labels
  const people = new Set<string>(),
    active = new Map<string, 'claim' | 'progress'>(),
    approved = new Set<string>(),
    evidence: Evidence[] = []
  let blocked = /\bblocked\b|on hold/i.test(labels),
    clarify = /needs? (?:info|clarification|discussion|repro)|awaiting feedback/i.test(labels),
    resolved = false,
    lastClaim = '',
    released = false
  const source: Note = { text: body, by: r.by, at: r.created, url }
  for (const note of [source, ...notes].sort((a, b) => a.at.localeCompare(b.at))) {
    const by = note.by,
      t = note.text
        .replace(/^>.*$/gm, '')
        .replace(/\x60{3}[\s\S]*?\x60{3}/g, '')
        .replaceAll('’', "'")
    const add = (kind: string) => evidence.push({ ...note, kind, text: note.text.slice(0, 600) })
    if (note.event) {
      add(note.event)
      if (note.event === 'unassigned') {
        active.delete(by)
        approved.delete(by)
      }
      continue
    }
    if (/\[bot\]$/i.test(by)) continue
    if (release.test(t) && !/\b(?:is|are|why|what|how)\b[^\n?]*not working on/i.test(t)) {
      active.delete(by)
      approved.delete(by)
      people.delete(by)
      released = true
      add('Withdrew')
    } else if (progress.test(t)) {
      active.set(by, 'progress')
      people.add(by)
      lastClaim = note.at
      add('Progress reported')
    } else if (claim.test(t)) {
      active.set(by, 'claim')
      people.add(by)
      lastClaim = note.at
      add('Claimed')
    } else if (request.test(t)) {
      people.add(by)
      add('Interest only')
    }
    if (note.maintainer) {
      const target = t.match(/@([\w-]+)/)?.[1] ?? (people.size === 1 ? [...people][0] : undefined)
      if (
        approval.test(t) &&
        target &&
        target !== by &&
        !/\b(?:don['’]t|do not|please wait|not yet)\b/i.test(t)
      ) {
        approved.add(target)
        if (!active.has(target)) active.set(target, 'claim')
        lastClaim = note.at
        add('Maintainer approval')
      }
      if (
        /(?:\bavailable (?:again|to work on)|open for anyone|back up for grabs)/i.test(t) &&
        !/\?|\b(?:not|never|isn't|isnt|no longer)\b/i.test(t)
      ) {
        active.clear()
        approved.clear()
        released = true
        add('Reopened to contributors')
      }
      if (
        /(?:fixed (?:in|by|on)|already (?:fixed|resolved)|this (?:is|was) (?:fixed|resolved)|resolved (?:by|in))/i.test(
          t,
        )
      ) {
        resolved = true
        add('Reported resolved')
      }
      if (/still (?:reproducible|broken)|not (?:fixed|resolved)|regressed/i.test(t)) resolved = false
      if (/can you (?:please )?(?:clarify|provide|share)|need (?:more info|a repro)/i.test(t)) {
        clarify = true
        add('Clarification requested')
      }
      if (/ready (?:to|for)|requirements (?:are )?clear|confirmed (?:this|the bug)/i.test(t)) clarify = false
    }
    if (
      /(?:\bblocked by\b|depends on #|waiting (?:on|for) #|requires #)/i.test(t) &&
      !/not blocked/i.test(t)
    ) {
      blocked = true
      add('Dependency')
    }
    if (
      /(?:unblocked|no longer blocked|not blocked|blocker (?:removed|resolved))/i.test(t) &&
      (note.maintainer || by === r.by)
    ) {
      blocked = false
      add('Unblocked')
    }
    if (note.maintainer && !evidence.some((e) => e.at === note.at)) add('Maintainer comment')
  }
  if (notes.some((n) => n.event === 'Blocked by dependency')) blocked = true
  const open = r.pulls.filter((x) => x.state === 'open'),
    merged = r.pulls.some((x) => x.state === 'merged' && x.closing)
  const days = age(r.updated, now),
    inactive = p.archived || (!!p.pushed && age(p.pushed, now) > 365)
  const comments = notes.filter((n) => !n.event),
    engaged = comments.some((n) => n.maintainer)
  const attention = people.size >= 5 || comments.length >= 20 || r.reactions >= 25
  const comp = clamp(
    people.size * 12 +
      active.size * 23 +
      open.length * 48 +
      (approved.size ? 18 : 0) +
      (attention ? 14 : 0) +
      (r.missing.length ? 25 : 0) +
      (r.assignees.length ? 25 : 0),
  )
  const status: Status =
    resolved || merged
      ? 'Resolved'
      : open.length
        ? 'Open PR'
        : r.assignees.length
          ? 'Assigned'
          : blocked
            ? 'Blocked'
            : active.size
              ? lastClaim && age(lastClaim, now) > 60 && days > 45 && !approved.size
                ? 'Possibly abandoned'
                : [...active.values()].includes('progress')
                  ? 'In progress'
                  : 'Claimed'
              : clarify
                ? 'Needs clarification'
                : r.missing.length
                  ? 'Unknown'
                  : inactive || days > 180
                    ? 'Stale'
                    : 'Available'
  const type = /\b(?:docs?|documentation|readme|typo)\b/i.test(topic)
    ? 'Documentation'
    : /performance|slow|memory|\bperf\b/i.test(topic)
      ? 'Performance'
      : /refactor|cleanup|tech debt/i.test(topic)
        ? 'Refactor'
        : /\btests?\b|coverage/i.test(topic)
          ? 'Testing'
          : /bug|fix|fail|crash|regression|incorrect|break|wrong|doesn.t|not |error|broken/i.test(topic)
            ? 'Bug'
            : 'Feature'
  const difficulty =
    /complex|hard|advanced|architecture|migration|redesign|rewrite|breaking change|performance/i.test(topic)
      ? 'Hard'
      : /good first|beginner|easy|small|typo|documentation|docs\b/i.test(topic)
        ? 'Easy'
        : 'Medium'
  const flags = [
    body.trim().length >= 100,
    /steps? to reproduce|reproduction|repro(?:duce)?\s*[:\n]|minimal example|how to reproduce|failing test/i.test(
      body,
    ),
    /acceptance criteria|expected (?:result|behavio[u]?r|output)|should (?:return|support|be|allow|include|render|work)|\[ \]|definition of done/i.test(
      body,
    ),
    /https?:\/\/\S+|\x60[^\x60]+\x60|\.([jt]sx?|py|md|rs|go|java)\b/i.test(body),
    engaged,
  ]
  const clarity = clamp(
    (body.trim().length >= 30 ? 15 : 0) +
      flags.reduce((sum, y, i) => sum + (y ? [18, 22, 22, 13, 10][i] : 0), 0),
  )
  const urgency =
    /critical|priority.?(?:high|p[01])|regression|security|accessibility|data loss|crash|blocker/i.test(topic)
  const impact = clamp(35 + (urgency ? 35 : 0) + Math.min(20, r.reactions * 3) + (engaged ? 10 : 0))
  const response = p.response
  const responsiveness =
    response.value === null
      ? 35
      : Math.round(35 + (Math.max(10, 100 - response.value / 2) - 35) * Math.min(1, response.n / 5))
  const availability = {
    Available: 100,
    'Possibly abandoned': 42,
    'Needs clarification': 40,
    Stale: 26,
    Unknown: 20,
    Blocked: 12,
    Assigned: 5,
    Claimed: 8,
    'In progress': 3,
    'Open PR': 0,
    Resolved: 0,
  }[status]
  const values: Weights = {
    availability,
    competition: 100 - comp,
    clarity,
    responsiveness,
    impact,
    relevance: inactive ? 5 : Math.round(clamp(100 - days * 1.15)),
  }
  const score = rank(values, w)
  const reasons = {
    availability:
      status === 'Available'
        ? 'No current assignee, active claim or linked open PR found.'
        : status === 'Assigned'
          ? 'Assigned to ' + r.assignees.join(', ') + '. Inactivity alone does not release the assignment.'
          : status === 'Unknown'
            ? 'Incomplete coverage: ' + r.missing.join(', ')
            : status === 'Stale'
              ? 'Repository archived or inactive, or no issue activity for over 180 days.'
              : status === 'Possibly abandoned'
                ? 'An informal claim has gone quiet. Confirm before starting.'
                : status + ' · See the public signals below.',
    competition:
      people.size +
      ' interested, ' +
      active.size +
      ' active, ' +
      open.length +
      ' open PRs' +
      (attention ? ', high attention' : '') +
      (r.missing.length ? ', incomplete coverage' : '') +
      '.',
    clarity:
      flags
        .map((f, i) =>
          f
            ? [
                'Detailed description',
                'Reproduction steps',
                'Acceptance criteria',
                'Code or links',
                'Maintainer input',
              ][i]
            : '',
        )
        .filter(Boolean)
        .join(' · ') || 'Sparse description, few actionable details.',
    responsiveness:
      response.value === null
        ? 'No response sample. Conservative baseline applied.'
        : 'Median first reply in ' +
          response.value +
          'h across ' +
          response.n +
          ' issues · ' +
          response.confidence.toLowerCase() +
          ' confidence.',
    impact:
      (urgency ? 'High-impact terms or priority label' : 'No priority signal') +
      ' · ' +
      r.reactions +
      ' reactions' +
      (engaged ? ' · maintainer engaged' : '') +
      '.',
    relevance: inactive
      ? 'Archived or no pushes for over a year.'
      : 'Issue updated ' + Math.floor(days) + ' days ago.',
  }
  const summary =
    status === 'Open PR'
      ? open.length +
        ' linked open ' +
        (open.length === 1 ? 'pull request' : 'pull requests') +
        '. Review the implementation before starting.'
      : status === 'Claimed' || status === 'In progress'
        ? '@' +
          [...active.keys()].join(', @') +
          (status === 'Claimed' ? ' claimed this issue.' : ' reported progress.') +
          (approved.size ? ' Maintainer approval found.' : '')
        : status !== 'Available'
          ? reasons.availability
          : released
            ? 'A contributor stepped back. No other active claim or open PR found.'
            : people.size
              ? people.size + ' interested, no confirmed claims or open PRs.'
              : flags[1] && engaged && urgency
                ? 'High-impact report with reproduction steps and maintainer feedback.'
                : flags[1] && engaged
                  ? 'Clear reproduction steps, maintainer engagement, and no active claims.'
                  : flags[2]
                    ? 'Clear acceptance criteria and no competing pull requests.'
                    : engaged
                      ? 'Maintainer engagement and no active claims or open PRs.'
                      : clarity < 30
                        ? 'No active claims detected. Confirm the scope before starting.'
                        : reasons.availability
  const files = relevant(candidates(p.paths, r.title, body), (x) => x, r.title, body)
  const similar = relevant(p.fixes, (x) => x.title, r.title, body, 3)
  const gsoc = [
    /gsoc|summer of code|project idea/i.test(topic + ' ' + body) ? 'Public project idea or GSoC mention' : '',
    difficulty !== 'Easy' &&
    /core|architecture|engine|compiler|api|parser|runtime|router|database|server/i.test(
      topic + ' ' + files.join(' '),
    )
      ? 'Core architecture'
      : '',
    difficulty !== 'Easy' && clarity >= 60 ? 'Substantial, well-defined scope' : '',
    engaged ? 'Maintainer involvement' : '',
  ].filter(Boolean)
  const concepts = [
    p.language,
    ...[
      'accessibility',
      'routing',
      'rendering',
      'caching',
      'parsing',
      'authentication',
      'async',
      'database',
      'compiler',
      'testing',
      'performance',
      'CSS',
      'API',
      'Markdown',
    ].filter((s) => (topic + ' ' + body).toLowerCase().includes(s.toLowerCase())),
  ]
  return {
    ...r,
    ...mark,
    status,
    confidence:
      r.missing.length || ['Possibly abandoned', 'Stale', 'Needs clarification', 'Unknown'].includes(status)
        ? 'Low'
        : open.length || r.assignees.length || approved.size
          ? 'High'
          : 'Medium',
    evidence: evidence.reverse(),
    competition: comp,
    interested: [...people],
    active: [...active.keys()],
    approved: [...approved],
    attention,
    lastClaim,
    comments: comments.length,
    values,
    reasons,
    score,
    type,
    difficulty,
    language: p.language,
    summary,
    files,
    similar,
    concepts,
    gsoc,
    substantial: difficulty !== 'Easy',
    recommended: status === 'Available' && !p.archived,
  }
}
