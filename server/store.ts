import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  defaults,
  profile,
  totals,
  type Raw,
  type Settings,
  type Repo,
  type Profile,
  type Change,
  type Issue,
  type Mark,
} from '../shared/model.js'
import { analyze } from './analyze.js'
export const now = () => new Date().toISOString()
export function differences(prev: Raw, raw: Raw, p: Profile) {
  const events: string[] = []
  const a = analyze(prev, p),
    b = analyze(raw, p)
  if (prev.assignees.length && !raw.assignees.length) events.push('Unassigned')
  if (raw.body !== prev.body || raw.title !== prev.title) events.push('Requirements changed')
  if (raw.notes.some((n) => n.maintainer && !n.event && !prev.notes.some((x) => x.url === n.url)))
    events.push('Maintainer replied')
  if (b.evidence.some((e) => e.kind === 'Withdrew' && !a.evidence.some((x) => x.url === e.url)))
    events.push('Contributor withdrew')
  if (
    prev.pulls.some(
      (x) => x.state === 'open' && !raw.pulls.some((y) => x.url === y.url && y.state === 'open'),
    )
  )
    events.push('Competing PR closed')
  if (b.recommended && !a.recommended) events.push(a.status === 'Blocked' ? 'Unblocked' : 'New opportunity')
  if (a.status !== b.status && !events.length) events.push('Availability changed')
  return events
}
export class Store {
  db: DatabaseSync
  private snapshot?: { at: number; issues: Issue[] }
  constructor(dir: string) {
    if (dir !== ':memory:') mkdirSync(dir, { recursive: true })
    this.db = new DatabaseSync(dir === ':memory:' ? dir : join(dir, 'radar.sqlite'))
    this.db.exec(
      "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS repos(id TEXT PRIMARY KEY,enabled INTEGER DEFAULT 1,last TEXT DEFAULT '',state TEXT DEFAULT 'idle',error TEXT DEFAULT '',retry INTEGER DEFAULT 0,progress TEXT DEFAULT '',full INTEGER DEFAULT 1,profile TEXT); CREATE TABLE IF NOT EXISTS issues(repo TEXT REFERENCES repos(id) ON DELETE CASCADE,num INTEGER,raw TEXT,open INTEGER DEFAULT 1,saved INTEGER DEFAULT 0,stage TEXT DEFAULT 'none',PRIMARY KEY(repo,num)); CREATE TABLE IF NOT EXISTS feed(id INTEGER PRIMARY KEY AUTOINCREMENT,repo TEXT REFERENCES repos(id) ON DELETE CASCADE,num INTEGER,at TEXT,title TEXT,kind TEXT,detail TEXT); CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT); CREATE TABLE IF NOT EXISTS cache(path TEXT PRIMARY KEY,etag TEXT,body TEXT,at INTEGER); UPDATE repos SET state='queued' WHERE state='scanning';",
    )
  }
  all(sql: string, ...args: (string | number)[]) {
    return this.db.prepare(sql).all(...args) as any[]
  }
  run(sql: string, ...args: (string | number)[]) {
    const change = this.db.prepare(sql).run(...args)
    if (change.changes && !/INTO cache |UPDATE cache |SET progress=|FROM cache /i.test(sql))
      this.snapshot = undefined
    return change
  }
  get<T>(k: string, fallback: T): T {
    const row = this.all('SELECT v FROM kv WHERE k=?', k)[0]
    return row ? JSON.parse(row.v) : fallback
  }
  set(k: string, v: unknown) {
    this.run('INSERT OR REPLACE INTO kv VALUES (?,?)', k, JSON.stringify(v))
  }
  settings(): Settings {
    return this.get('settings', { weights: defaults, interval: 60, notify: false })
  }
  add(id: string, p = profile()) {
    this.run('INSERT OR IGNORE INTO repos(id,profile) VALUES(?,?)', id, JSON.stringify(p))
  }
  profile(id: string): Profile {
    return JSON.parse(this.all('SELECT profile FROM repos WHERE id=?', id)[0]?.profile || 'null') || profile()
  }
  saveProfile(id: string, p: Profile) {
    this.run('UPDATE repos SET profile=? WHERE id=?', JSON.stringify(p), id)
  }
  repos(): Repo[] {
    return this.all(
      "SELECT id,enabled,last,state,error,retry,progress,json_remove(profile,'$.paths','$.fixes') AS summary FROM repos",
    ).map(({ summary, ...row }) => ({ ...JSON.parse(summary), ...row, enabled: !!row.enabled }))
  }
  raws(repo: string): Raw[] {
    return this.all('SELECT raw FROM issues WHERE repo=? AND open=1', repo).map((x) => JSON.parse(x.raw))
  }
  emit(r: Raw, kind: string, detail: string, at = now()) {
    this.run(
      'INSERT INTO feed(repo,num,at,title,kind,detail) VALUES(?,?,?,?,?,?)',
      r.repo,
      r.num,
      at,
      r.title,
      kind,
      detail,
    )
  }
  put(r: Raw, p: Profile, silent = false) {
    const old = this.all('SELECT raw,open FROM issues WHERE repo=? AND num=?', r.repo, r.num)[0]
    if (old?.open && old.raw === JSON.stringify(r)) return
    if (!silent) {
      const prev: Raw | undefined = old?.open ? JSON.parse(old.raw) : undefined
      const events = prev ? differences(prev, r, p) : [old ? 'Reopened' : 'New issue']
      if (events.length) {
        const state = analyze(r, p).status
        for (const kind of events) this.emit(r, kind, prev ? analyze(prev, p).status + ' → ' + state : state)
      }
    }
    this.run(
      'INSERT INTO issues(repo,num,raw) VALUES(?,?,?) ON CONFLICT(repo,num) DO UPDATE SET raw=excluded.raw,open=1',
      r.repo,
      r.num,
      JSON.stringify(r),
    )
  }
  close(r: Raw) {
    this.run('UPDATE issues SET open=0 WHERE repo=? AND num=?', r.repo, r.num)
    this.emit(r, 'Closed', 'Issue closed on GitHub')
  }
  mark(repo: string, num: number, m: Mark) {
    return this.run('UPDATE issues SET stage=?,saved=? WHERE repo=? AND num=?', m.stage, +m.saved, repo, num)
      .changes
  }
  issues(): Issue[] {
    if (this.snapshot && Date.now() - this.snapshot.at < 60000) return this.snapshot.issues
    const w = this.settings().weights
    const issues = this.all('SELECT id,profile FROM repos WHERE enabled=1')
      .flatMap((row) => {
        const p = JSON.parse(row.profile)
        return this.all('SELECT * FROM issues WHERE repo=? AND open=1', row.id).map((i) =>
          analyze(JSON.parse(i.raw), p, w, { saved: !!i.saved, stage: i.stage }),
        )
      })
      .sort((a, b) => b.score - a.score || b.updated.localeCompare(a.updated))
    this.snapshot = { at: Date.now(), issues }
    return issues
  }
  closed() {
    return this.all(
      "SELECT repo,num,json_extract(raw,'$.title') AS title FROM issues WHERE open=0 AND saved=1 AND repo IN (SELECT id FROM repos WHERE enabled=1)",
    )
  }
  record() {
    const h = this.get<number[][]>('history', []),
      counts = totals(this.issues())
    counts[3] += this.closed().length
    h.push(counts)
    this.set('history', h.slice(-30))
  }
  feed(): Change[] {
    return this.all(
      'SELECT * FROM feed WHERE repo IN (SELECT id FROM repos WHERE enabled=1) ORDER BY id DESC LIMIT 500',
    )
  }
}
