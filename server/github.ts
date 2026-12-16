import type { Store } from './store.js'
import type { Pull } from '../shared/model.js'
import { setTimeout as wait } from 'node:timers/promises'
export class GitError extends Error {
  constructor(
    message: string,
    public code = 0,
    public retry = 0,
  ) {
    super(message)
  }
}
export function source(s: string) {
  const match = s
    .trim()
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
    .match(
      /^(?:(?:https:\/\/)?(?:www\.)?github\.com\/)?([a-z0-9][a-z0-9-]{0,38})(?:\/([a-z0-9_.-]{1,100}))?$/i,
    )
  if (!match || ['.', '..'].includes(match[2]))
    throw new GitError('Enter a GitHub organization or owner/repository URL.', 400)
  return match.slice(1).filter(Boolean).join('/').toLowerCase()
}
export const isMaint = (item: any) => ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(item.author_association)
export const toPull = (x: any): Pull => ({
  num: x.number,
  url: x.html_url,
  by: x.user?.login || 'unknown',
  title: x.title,
  body: x.body || '',
  state: x.merged_at || x.pull_request?.merged_at ? 'merged' : x.state,
  at: x.updated_at,
})
export class Github {
  remaining: number | null = null
  reset = 0
  // Retain pages from an interrupted job across restarts and rate windows.
  resumeFrom = 0
  constructor(
    public store: Store,
    private token = process.env.GITHUB_TOKEN,
    private http = fetch,
  ) {}
  get authenticated() {
    return !!this.token
  }
  async request(path: string, query?: string): Promise<any> {
    if (!path.startsWith('/') || path.startsWith('//')) throw new Error('Invalid API path')
    const cache = !query && this.store.all('SELECT * FROM cache WHERE path=?', path)[0]
    if (cache && this.resumeFrom && cache.at >= this.resumeFrom) return JSON.parse(cache.body)
    if (this.remaining === 0 && this.reset > Date.now())
      throw new GitError('GitHub rate limit reached.', 429, this.reset)
    const headers: Record<string, string> = {
      'User-Agent': 'IssueRadar/1.0',
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    }
    if (this.token) headers.Authorization = 'Bearer ' + this.token
    if (cache?.etag) headers['If-None-Match'] = cache.etag
    if (query) headers['Content-Type'] = 'application/json'
    for (let n = 0; n < 3; n++) {
      let res: Response
      try {
        res = await this.http('https://api.github.com' + path, {
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(25000),
          ...(query ? { method: 'POST', body: JSON.stringify({ query }) } : {}),
        })
      } catch {
        if (n === 2) throw new GitError('Cannot connect to GitHub. Check network access.', 503)
        await wait(500 * 2 ** n)
        continue
      }
      if (res.headers.has('x-ratelimit-remaining') && !query) {
        this.remaining = Number(res.headers.get('x-ratelimit-remaining'))
        this.reset = Number(res.headers.get('x-ratelimit-reset')) * 1000 + 2000
      }
      if (res.status === 304 && cache) {
        this.store.run('UPDATE cache SET at=? WHERE path=?', Date.now(), path)
        return JSON.parse(cache.body)
      }
      if (res.status >= 500 && n < 2) {
        await wait(500 * 2 ** n)
        continue
      }
      const body = await res.text()
      if (
        res.status === 429 ||
        (res.status === 403 &&
          (this.remaining === 0 || res.headers.has('retry-after') || /rate limit/i.test(body)))
      ) {
        const retry = Math.max(
          Date.now() + 1000 * Number(res.headers.get('retry-after') || 60),
          this.remaining === 0 ? this.reset : 0,
        )
        this.remaining = 0
        this.reset = retry
        throw new GitError('GitHub rate limit reached.', 429, retry)
      }
      if (!res.ok)
        throw new GitError(
          res.status === 404
            ? 'GitHub resource not found or inaccessible.'
            : res.status === 401
              ? 'GitHub rejected the server token.'
              : 'GitHub returned HTTP ' + res.status + '.',
          res.status,
        )
      const value = JSON.parse(body)
      if (!query && !value.private && body.length < 16000000)
        this.store.run(
          'INSERT OR REPLACE INTO cache VALUES(?,?,?,?)',
          path,
          res.headers.get('etag') || '',
          body,
          Date.now(),
        )
      return value
    }
    throw new GitError('GitHub request failed.', 503)
  }
  async pages(path: string, limit = Infinity) {
    const rows: any[] = []
    for (let page = 1; page <= limit; page++) {
      const batch = await this.request(path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + page)
      if (!Array.isArray(batch)) throw new GitError('Unexpected GitHub response.')
      rows.push(...batch)
      if (batch.length < 100) break
    }
    return rows
  }
  async discover(sources: string[]) {
    const ids = new Set<string>()
    for (const s of new Set(sources.map(source))) {
      if (s.includes('/')) ids.add(s)
      else
        for (const repo of await this.pages('/orgs/' + s + '/repos?type=public&sort=full_name'))
          if (!repo.archived && !repo.disabled) ids.add(source(repo.full_name))
    }
    return [...ids].sort()
  }
  async graphql(repo: string, nums: number[]) {
    const result = new Map<number, Pull[]>()
    if (!this.authenticated || !nums.length) return result
    const [owner, name] = source(repo).split('/')
    const fields = nums.map(
      (n) =>
        'i' +
        Number(n) +
        ': issue(number:' +
        Number(n) +
        '){closedByPullRequestsReferences(first:30,includeClosedPrs:true){nodes{number title url state updatedAt author{login}}}}',
    )
    const data = await this.request(
      '/graphql',
      'query {repository(owner:"' + owner + '",name:"' + name + '"){' + fields.join(' ') + '}}',
    )
    if (data.errors?.length || !data.data?.repository)
      throw new GitError('GraphQL unavailable. REST evidence only.')
    for (const n of nums)
      result.set(
        n,
        (data.data.repository['i' + n]?.closedByPullRequestsReferences.nodes || []).map((x: any) => ({
          num: x.number,
          title: x.title,
          url: x.url,
          state: x.state.toLowerCase(),
          by: x.author?.login || 'unknown',
          at: x.updatedAt,
          closing: true,
        })),
      )
    return result
  }
}
