import { age, day, type Raw, type Pull, type Metric, type Note } from '../shared/model.js'
import { GitError, Github, isMaint, toPull, source } from './github.js'
import { Store, now } from './store.js'

export function metric(nums: number[], percent = false): Metric {
  const n = nums.length,
    sorted = nums.slice().sort((a, b) => a - b)
  const avg = percent
    ? (nums.reduce((a, b) => a + b, 0) * 100) / n
    : (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2
  return {
    n,
    value: n ? Math.round(avg * 10) / 10 : null,
    confidence: n >= 20 ? 'High' : n >= 5 ? 'Medium' : 'Low',
  }
}
const hours = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 3600000
const compact = ({ body, ...rest }: Pull) => rest
export function references(pr: Pull, repo: string, num: number) {
  const text = pr.title + '\n' + (pr.body || '')
  const matches = [
    ...text.matchAll(
      /(?:^|[\s(,:])(?:(?:https:\/\/github\.com\/)?([\w.-]+\/[\w.-]+)(?:\/issues\/|#)|#)(\d+)\b/gi,
    ),
  ]
  const found = matches.filter((m) => +m[2] === num && (!m[1] || m[1].toLowerCase() === repo))
  if (found.length)
    return {
      ...compact(pr),
      closing: found.some((m) =>
        /\b(?:fix(?:es|ed)?|clos(?:e[sd]?|ing)|resolv(?:e[sd]?|ing))\s*:?\s*$/i.test(text.slice(0, m.index)),
      ),
    }
}
function combine(pulls: Pull[]) {
  const byUrl = new Map<string, Pull>()
  for (const p of pulls) {
    const prev = byUrl.get(p.url)
    byUrl.set(p.url, { ...compact(p), closing: p.closing || prev?.closing })
  }
  return [...byUrl.values()]
}
export function guidance(text: string, url: string) {
  const lines = text.split(/\r?\n/)
  return lines
    .flatMap((s, i) =>
      /\b(?:AI|LLM|GPT|Copilot|generative|automated contributions?|claim|assigned?|permission|before (?:starting|working|submitting)|must|not accept|do not|CLA|DCO)\b/i.test(
        s,
      )
        ? [{ url: url + '#L' + (i + 1), line: s.trim().slice(0, 500) }]
        : [],
    )
    .slice(0, 30)
}
export class Scanner {
  running = false
  constructor(
    public db: Store,
    public gh: Github,
  ) {}
  queue(full: boolean, id?: string) {
    this.db.run(
      "UPDATE repos SET state='queued',full=max(full,?),error='',retry=0 WHERE enabled=1 AND state!='scanning'" +
        (id ? ' AND id=?' : ''),
      +full,
      ...(id ? [id] : []),
    )
  }
  async tick() {
    if (this.running) return
    this.running = true
    try {
      const interval = this.db.settings().interval
      if (interval)
        this.db.run(
          "UPDATE repos SET state='queued' WHERE enabled=1 AND state='idle' AND last<>'' AND last<?",
          new Date(Date.now() - interval * 60000).toISOString(),
        )
      this.db.run("UPDATE repos SET state='queued' WHERE state='waiting' AND retry<=?", Date.now())
      const job = this.db.all(
        "SELECT id,full,last FROM repos WHERE enabled=1 AND state='queued' ORDER BY last LIMIT 1",
      )[0]
      if (!job) return
      this.db.run(
        "UPDATE repos SET state='scanning',error='',progress='Reading repository' WHERE id=?",
        job.id,
      )
      const before = this.db.feed()[0]?.id || 0
      try {
        await this.scan(job.id, job.full ? '' : job.last)
        this.db.record()
        this.db.run('DELETE FROM cache WHERE at<?', Date.now() - 7 * day)
        this.db.run('DELETE FROM feed WHERE id < (SELECT max(id)-10000 FROM feed)')
      } catch (e) {
        const retry = e instanceof GitError ? e.retry || (e.code >= 500 ? Date.now() + 300000 : 0) : 0
        const error = e instanceof Error ? e.message : 'Scan failed'
        this.db.run(
          'UPDATE repos SET state=?,error=?,retry=? WHERE id=? AND enabled=1',
          retry ? 'waiting' : 'error',
          error,
          retry,
          job.id,
        )
      }
      const changes = this.db.feed().filter((e) => e.id > before && e.repo === job.id)
      if (process.env.WEBHOOK_URL && changes.length) {
        try {
          const u = new URL(process.env.WEBHOOK_URL)
          if (u.protocol !== 'https:') throw Error()
          const response = await fetch(u, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ repository: job.id, count: changes.length, events: changes.slice(0, 50) }),
            redirect: 'error',
            signal: AbortSignal.timeout(10000),
          })
          if (!response.ok) throw Error()
        } catch {
          console.warn('Webhook delivery failed for ' + job.id)
        }
      }
    } finally {
      this.running = false
      this.gh.resumeFrom = 0
    }
  }
  async scan(id: string, since: string) {
    const base = '/repos/' + source(id),
      p = this.db.profile(id),
      gh = this.gh
    const checkpoint = this.db.get('checkpoint:' + id, { start: '', since: '' })
    const resume = checkpoint.start && checkpoint.since === since && age(checkpoint.start) < 7
    const start = resume ? checkpoint.start : now()
    gh.resumeFrom = resume ? Date.parse(start) : 0
    this.db.set('checkpoint:' + id, { start, since })
    const update = (msg: string) => {
      if (!this.db.run('UPDATE repos SET progress=? WHERE id=? AND enabled=1', msg, id).changes)
        throw Error('Scan paused')
    }
    const profileTime = this.db.get('profile-time:' + id, 0)
    const refresh = !since || Date.now() - profileTime >= day
    const meta = await gh.request(base)
    if (meta.private) throw new GitError('Only public repositories are supported.', 400)
    Object.assign(p, {
      language: meta.language || 'Unknown',
      branch: meta.default_branch,
      archived: meta.archived,
      pushed: meta.pushed_at,
      warnings: refresh
        ? []
        : p.warnings.filter((w) => !w.startsWith('Open pull request') && !w.startsWith('GraphQL')),
    })
    this.db.saveProfile(id, p)
    update('Collecting issues and pull requests')
    const after = since
      ? '&since=' + encodeURIComponent(new Date(Date.parse(since) - 60000).toISOString())
      : ''
    const all = await gh.pages(
      base + '/issues?state=' + (since ? 'all' : 'open') + '&sort=updated&direction=desc' + after,
    )
    const items = all.filter((x) => !x.pull_request && x.state === 'open')
    const previous = new Map(this.db.raws(id).map((r) => [r.num, r]))
    const seen = new Set(items.map((i) => i.number)),
      closed = new Set(all.filter((x) => x.state === 'closed').map((x) => x.number))
    let prs: Pull[] = [],
      prMissing = false
    try {
      prs = (await gh.pages(base + '/pulls?state=open')).map(toPull)
    } catch (e) {
      if (e instanceof GitError && e.retry) throw e
      prMissing = true
      p.warnings.push('Open pull request list unavailable.')
    }
    const stale = new Set<number>(),
      byIssue = new Map<number, Pull[]>()
    for (const pr of prs) {
      const numbers = new Set(
        [...((pr.body || '') + ' ' + pr.title).matchAll(/(?:#|\/issues\/)(\d+)\b/g)].map((m) => +m[1]),
      )
      for (const num of numbers) {
        const ref = references(pr, id, num)
        if (ref) byIssue.set(num, [...(byIssue.get(num) || []), ref])
      }
    }
    for (const r of previous.values()) {
      if (closed.has(r.num)) {
        this.db.close(r)
        continue
      }
      // Pages can shift while a full scan is paused. Verify absent items before closing them.
      if (!since && !seen.has(r.num)) stale.add(r.num)
      if (prMissing && !seen.has(r.num) && !r.missing.includes('pull requests')) {
        this.db.put({ ...r, missing: [...r.missing, 'pull requests'] }, p)
      }
      if (
        !seen.has(r.num) &&
        (r.missing.length ||
          r.pulls.some((x) => x.state === 'open') ||
          byIssue.has(r.num) ||
          r.notes.some((n) => n.event === 'Blocked by dependency'))
      )
        stale.add(r.num)
    }
    for (const num of stale) {
      const x = await gh.request(base + '/issues/' + num)
      if (x.state === 'open') items.push(x)
      else this.db.close(previous.get(num)!)
    }
    let graph = new Map<number, Pull[]>(),
      graphOK = gh.authenticated
    for (const [idx, x] of items.entries()) {
      update('Analyzing issue ' + (idx + 1) + ' of ' + items.length)
      if (graphOK && idx % 20 === 0) {
        try {
          graph = await gh.graphql(
            id,
            items.slice(idx, idx + 20).map((i) => i.number),
          )
        } catch {
          graphOK = false
          p.warnings.push('GraphQL unavailable. Using REST timeline references.')
        }
      }
      const missing: string[] = prMissing ? ['pull requests'] : []
      const read = async (path: string) => {
        try {
          return await gh.pages(base + '/issues/' + x.number + '/' + path)
        } catch (e) {
          if (e instanceof GitError && e.retry) throw e
          missing.push(path)
          return []
        }
      }
      if (!Array.isArray(x.assignees)) missing.push('assignments')
      const comments = x.comments === 0 ? [] : await read('comments')
      if (comments.length < x.comments && !missing.includes('comments')) missing.push('comments')
      const timeline = await read('timeline')
      const notes: Note[] = comments.map((c) => ({
        by: c.user?.login || 'unknown',
        text: c.body || '',
        url: c.html_url,
        at: c.created_at,
        maintainer: isMaint(c),
      }))
      if (x.issue_dependencies_summary?.blocked_by > 0) {
        const blockers = await read('dependencies/blocked_by')
        for (const blocker of blockers.filter((x) => x.state === 'open'))
          notes.push({
            event: 'Blocked by dependency',
            text: blocker.title,
            by: blocker.user?.login || 'unknown',
            at: blocker.updated_at,
            url: blocker.html_url,
          })
      }
      const pulls: Pull[] = []
      let unresolvedLinks = 0
      for (const event of timeline) {
        const ref = event.source?.issue
        if (event.event === 'connected' && !ref) unresolvedLinks++
        if (event.event === 'disconnected') unresolvedLinks = Math.max(0, unresolvedLinks - 1)
        if (ref?.pull_request) {
          const pr = toPull(ref)
          pulls.push({ ...pr, closing: references(pr, id, x.number)?.closing })
        }
        if (
          ['assigned', 'unassigned', 'reopened', 'renamed', 'connected', 'disconnected'].includes(event.event)
        )
          notes.push({
            by: event.assignee?.login || event.actor?.login || 'unknown',
            at: event.created_at,
            text: event.event + ' by ' + (event.actor?.login || 'unknown'),
            event: event.event,
            url: x.html_url + '#event-' + event.id,
          })
      }
      pulls.push(...(byIssue.get(x.number) || []), ...(graph.get(x.number) || []))
      if (unresolvedLinks && !graph.has(x.number)) missing.push('unverified timeline connection')
      const raw: Raw = {
        repo: id,
        num: x.number,
        title: x.title,
        body: x.body || '',
        by: x.user?.login || 'unknown',
        created: x.created_at,
        updated: x.updated_at,
        assignees: (x.assignees || []).map((a: any) => a.login),
        labels: (x.labels || []).map((a: any) => (typeof a === 'string' ? a : a.name)),
        notes,
        pulls: combine(pulls),
        missing,
        reactions: x.reactions?.total_count || 0,
      }
      update('Analyzing issue ' + (idx + 1) + ' of ' + items.length)
      this.db.put(raw, p)
    }
    if (refresh) {
      await this.refreshProfile(id, base, p, prs, update)
      this.db.set('profile-time:' + id, Date.now())
    }
    update('Saving results')
    this.db.saveProfile(id, p)
    this.db.set('checkpoint:' + id, { start: '', since: '' })
    this.db.run(
      "UPDATE repos SET last=?,full=0,state='idle',retry=0,error='',progress='' WHERE id=?",
      start,
      id,
    )
  }
  private async refreshProfile(
    id: string,
    base: string,
    p: ReturnType<Store['profile']>,
    prs: Pull[],
    update: (msg: string) => void,
  ) {
    const gh = this.gh
    const responses = this.db.raws(id).flatMap((raw) => {
      const first = raw.notes.find((n) => n.maintainer && !n.event && n.by !== raw.by)
      return first ? [hours(raw.created, first.at)] : []
    })
    p.response = metric(responses)
    this.db.saveProfile(id, p)
    update('Checking activity and contribution policies')
    const optional = async (label: string, fn: () => Promise<void>) => {
      try {
        await fn()
      } catch (e) {
        if (e instanceof GitError && e.retry) throw e
        p.warnings.push(label + ' unavailable.')
      }
    }
    await optional('Historical issue replies', async () => {
      const recent = await gh.request(base + '/issues?state=closed&sort=updated&direction=desc&per_page=50')
      for (const issue of recent.filter((x: any) => !x.pull_request && x.comments > 0).slice(0, 5)) {
        const replies = await gh.request(base + '/issues/' + issue.number + '/comments?per_page=100')
        const first = replies.find((x: any) => isMaint(x) && x.user?.login !== issue.user?.login)
        if (first) responses.push(hours(issue.created_at, first.created_at))
      }
      p.response = metric(responses)
    })
    await optional('Recent commits', async () => {
      p.commits = (await gh.request(base + '/commits?per_page=10')).map((c: any) => ({
        title: c.commit.message.split('\n')[0],
        url: c.html_url,
      }))
    })
    await optional('File tree', async () => {
      const tree = await gh.request(base + '/git/trees/' + encodeURIComponent(p.branch) + '?recursive=1')
      if (tree.truncated) p.warnings.push('GitHub truncated the file tree.')
      p.paths = tree.tree
        .filter(
          (f: any) =>
            f.type === 'blob' && f.size < 500000 && !/(^|\/)(vendor|dist|node_modules|build)\//.test(f.path),
        )
        .map((f: any) => f.path)
    })
    const paths = p.paths
      .filter((path) =>
        /^(?:\.github\/|docs\/)?(?:contributing|contribution[-_]guide|ai[-_]policy|pull_request_template|readme)(?:\.[a-z]+)?$/i.test(
          path,
        ),
      )
      .sort((a, b) => Number(/readme/i.test(a)) - Number(/readme/i.test(b)))
      .slice(0, 5)
    p.guides = []
    if (!paths.length) paths.push('CONTRIBUTING.md')
    for (const path of paths)
      await optional(path, async () => {
        const file = await gh.request(base + '/contents/' + encodeURI(path))
        if (!file.content) throw Error()
        const rules = guidance(Buffer.from(file.content, 'base64').toString(), file.html_url)
        p.guides.push({ url: file.html_url, line: path }, ...rules)
      })
    update('Sampling maintainer reviews')
    await optional('PR history', async () => {
      const recent = await gh.request(base + '/pulls?state=closed&sort=updated&direction=desc&per_page=50')
      const merged = recent.filter((x: any) => x.merged_at)
      p.fixes = merged.map((x: any) => compact(toPull(x)))
      p.merge = metric(merged.map((x: any) => hours(x.created_at, x.merged_at)))
      p.acceptance = metric(
        recent
          .filter((x: any) => ['FIRST_TIMER', 'FIRST_TIME_CONTRIBUTOR'].includes(x.author_association))
          .map((x: any) => +!!x.merged_at),
      )
      const reviews: number[] = [],
        ignored: number[] = []
      for (const pr of [
        ...prs.filter((x) => age(x.at) > 14).slice(0, 5),
        ...recent.slice(0, 5).map(toPull),
      ]) {
        const entries = await gh.pages(base + '/pulls/' + pr.num + '/reviews')
        const first = entries.find((x) => isMaint(x) && x.user?.login !== pr.by && x.submitted_at)
        const original = recent.find((x: any) => x.number === pr.num)
        if (first && original) reviews.push(hours(original.created_at, first.submitted_at))
        if (!original) ignored.push(+!first)
      }
      p.review = metric(reviews)
      p.ignored = metric(ignored)
    })
  }
}
