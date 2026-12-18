export const defaults = {
  availability: 30,
  competition: 25,
  clarity: 15,
  responsiveness: 15,
  impact: 10,
  relevance: 5,
}
export type Weights = typeof defaults
export const names: Record<keyof Weights, string> = {
  availability: 'Availability',
  competition: 'Low competition',
  clarity: 'Clarity & actionability',
  responsiveness: 'Maintainer response',
  impact: 'Contribution impact',
  relevance: 'Recent relevance',
}
export const states = [
  'Available',
  'Assigned',
  'Claimed',
  'In progress',
  'Open PR',
  'Possibly abandoned',
  'Blocked',
  'Needs clarification',
  'Resolved',
  'Stale',
  'Unknown',
] as const
export type Status = (typeof states)[number]
export type Confidence = 'Low' | 'Medium' | 'High'
export interface Note {
  by: string
  text: string
  at: string
  url: string
  maintainer?: boolean
  event?: string
}
export interface Pull {
  title: string
  num: number
  url: string
  state: 'open' | 'closed' | 'merged'
  by: string
  at: string
  body?: string
  closing?: boolean
}
export interface Raw {
  repo: string
  num: number
  title: string
  body: string
  labels: string[]
  by: string
  created: string
  updated: string
  assignees: string[]
  notes: Note[]
  pulls: Pull[]
  missing: string[]
  reactions: number
}
export interface Metric {
  value: number | null
  n: number
  confidence: Confidence
}
export interface Profile {
  language: string
  branch: string
  pushed: string
  archived: boolean
  guides: { url: string; line: string }[]
  paths: string[]
  commits: { title: string; url: string }[]
  fixes: Pull[]
  warnings: string[]
  response: Metric
  review: Metric
  merge: Metric
  acceptance: Metric
  ignored: Metric
}
export const emptyMetric: Metric = { value: null, n: 0, confidence: 'Low' }
export function profile(language = 'Unknown'): Profile {
  return {
    language,
    branch: 'main',
    pushed: '',
    archived: false,
    guides: [],
    paths: [],
    commits: [],
    fixes: [],
    warnings: [],
    response: emptyMetric,
    review: emptyMetric,
    merge: emptyMetric,
    acceptance: emptyMetric,
    ignored: emptyMetric,
  }
}
export interface Repo extends Omit<Profile, 'paths' | 'fixes'> {
  id: string
  enabled: boolean
  last: string
  state: string
  error: string
  retry: number
  progress: string
}
export interface Evidence extends Note {
  kind: string
}
export type Mark = { saved: boolean; stage: 'none' | 'investigating' | 'dismissed' }
export interface Issue extends Omit<Raw, 'notes'>, Mark {
  status: Status
  confidence: Confidence
  type: string
  difficulty: 'Easy' | 'Medium' | 'Hard'
  language: string
  competition: number
  interested: string[]
  active: string[]
  lastClaim: string
  approved: string[]
  attention: boolean
  comments: number
  reasons: Record<keyof Weights, string>
  values: Weights
  score: number
  evidence: Evidence[]
  summary: string
  files: string[]
  similar: Pull[]
  concepts: string[]
  gsoc: string[]
  substantial: boolean
  recommended: boolean
}
export interface Change {
  id: number
  at: string
  repo: string
  num: number
  title: string
  kind: string
  detail: string
}
export type Settings = { weights: Weights; interval: number; notify: boolean }
export type ClosedBookmark = Pick<Raw, 'repo' | 'num' | 'title'>
export interface Snapshot {
  repos: Repo[]
  issues: Issue[]
  closed: ClosedBookmark[]
  feed: Change[]
  settings: Settings
  token: boolean
  webhook: boolean
  clone: boolean
  history: number[][]
  rate: number | null
  reset: number
}
export type BrowseSnapshot = {
  repos: Pick<Repo, 'id' | 'enabled' | 'last' | 'branch' | 'guides' | 'warnings'>[]
  issues: Issue[]
}
export type Dashboard = { mode: 'public'; data: BrowseSnapshot } | { mode: 'owner'; data: Snapshot }
export interface Inspection {
  files: { path: string; symbols: string[]; url: string; source: string }[]
  frameworks: string[]
  warnings: string[]
}
export const day = 86400000
export const age = (at: string, now = Date.now()) => Math.max(0, (now - Date.parse(at)) / day)
export const link = (repo: string, num?: number) =>
  'https://github.com/' + repo + (num ? '/issues/' + num : '')
export const key = (i: { repo: string; num: number }) => i.repo + '#' + i.num
export function rank(v: Weights, w: Weights) {
  const keys = Object.keys(w) as (keyof Weights)[]
  return Math.round(
    keys.reduce((n, k) => n + v[k] * w[k], 0) /
      Math.max(
        1,
        keys.reduce((n, k) => n + w[k], 0),
      ),
  )
}
export function totals(issues: Issue[]) {
  return [
    issues.length,
    issues.filter((i) => i.status === 'Available').length,
    issues.filter((i) => i.recommended && i.score >= 80).length,
    issues.filter((i) => i.saved).length,
  ]
}
