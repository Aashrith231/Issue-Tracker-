import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  ArrowDownWideNarrow,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Ellipsis,
  EyeOff,
  FolderSearch,
  GraduationCap,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  X,
  Download,
  MessageSquare,
  FileCode2,
} from 'lucide-react'
import { age, key, link, states, type Issue, type Snapshot, type Mark } from '../shared/model.js'
import { Badges, Brand, Dialog, External, fmt, level, Score } from './ui.js'
export type SelectIssue = (i: Issue) => void
export type MarkIssue = (i: Issue, m: Partial<Mark>) => void
export function Menu({
  trigger,
  children,
  label,
  align = 'right',
}: {
  trigger: ReactNode
  children: ReactNode
  label: string
  align?: string
}) {
  const [open, set] = useState(false),
    box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const out = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) set(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') set(false)
    }
    document.addEventListener('pointerdown', out)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', out)
      document.removeEventListener('keydown', esc)
    }
  }, [])
  return (
    <div className="menu" ref={box} onClick={(e) => e.stopPropagation()}>
      <button
        aria-label={label}
        title={label}
        aria-expanded={open}
        className="trigger"
        onClick={() => set(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div className={'popup ' + align} onClick={() => set(false)}>
          {children}
        </div>
      )}
    </div>
  )
}
const types = ['Bug', 'Feature', 'Performance', 'Documentation', 'Refactor', 'Testing']
export const startFilters = {
  repo: '',
  language: '',
  difficulty: '',
  type: '',
  status: '',
  competition: '',
  days: '',
  value: '',
  score: '',
  scope: '',
}
type Filters = typeof startFilters
const captions: Record<keyof Filters, string> = {
  repo: 'Repository',
  language: 'Language',
  difficulty: 'Difficulty',
  type: 'Issue type',
  status: 'Availability',
  competition: 'Competition',
  days: 'Issue age',
  value: 'Minimum impact',
  score: 'Minimum score',
  scope: 'Contribution scope',
}
const distinct = (xs: string[]) => [...new Set(xs)].sort()
function FiltersModal({
  data,
  initial,
  close,
  save,
}: {
  data: Snapshot
  initial: Filters
  close: () => void
  save: (v: Filters) => void
}) {
  const [f, set] = useState(initial)
  const options: Record<keyof Filters, string[]> = {
    repo: data.repos.filter((x) => x.enabled).map((x) => x.id),
    language: distinct(data.issues.map((i) => i.language)),
    difficulty: ['Easy', 'Medium', 'Hard'],
    type: types,
    status: [...states],
    competition: ['Low', 'Medium', 'High'],
    days: ['1', '7', '30', '90', '365'],
    score: [],
    value: [],
    scope: ['Introductory', 'Substantial'],
  }
  return (
    <Dialog title="Filter issues" close={close}>
      <div className="pad fields">
        {(Object.keys(f) as (keyof Filters)[]).map((k) => (
          <label key={k}>
            {captions[k]}
            {options[k].length || !['score', 'value'].includes(k) ? (
              <select value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })}>
                <option value="">Any</option>
                {options[k].map((x) => (
                  <option key={x} value={x}>
                    {k === 'days' ? 'Last ' + x + (x === '1' ? ' day' : ' days') : x}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                value={f[k]}
                min={0}
                max={100}
                placeholder="0 – 100"
                onChange={(e) =>
                  set({
                    ...f,
                    [k]: e.target.value ? String(Math.min(100, Math.max(0, +e.target.value))) : '',
                  })
                }
              />
            )}
          </label>
        ))}
      </div>
      <footer>
        <button className="plain" onClick={() => set(startFilters)}>
          Reset all
        </button>
        <button className="primary" onClick={() => save(f)}>
          Apply filters
        </button>
      </footer>
    </Dialog>
  )
}
export function saveExport(rows: Issue[], json: boolean, demo: boolean) {
  const cell = (v: unknown) => {
    const s = String(v ?? '')
    return '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
  }
  const data = rows.map((i) => ({
    ...i,
    dataset: demo ? 'Example' : 'GitHub',
    url: demo ? '' : link(i.repo, i.num),
  }))
  const cols = [
    'dataset',
    'repo',
    'num',
    'title',
    'url',
    'score',
    'status',
    'confidence',
    'competition',
    'type',
    'difficulty',
    'language',
    'updated',
    'summary',
    'saved',
    'stage',
  ] as const
  const content = json
    ? JSON.stringify(data, null, 2)
    : [cols.join(','), ...data.map((i) => cols.map((k) => cell(i[k])).join(','))].join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([content], { type: json ? 'application/json' : 'text/csv;charset=utf-8' }),
  )
  a.download = 'issueradar-' + (demo ? 'sample-' : '') + 'issues.' + (json ? 'json' : 'csv')
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export function Actions({ i, mark }: { i: Issue; mark: MarkIssue }) {
  return (
    <div className="actions" onClick={(e) => e.stopPropagation()}>
      <button
        aria-label={i.saved ? 'Remove from watchlist' : 'Add to watchlist'}
        title={i.saved ? 'Remove from watchlist' : 'Add to watchlist'}
        className={'icon ' + (i.saved ? 'saved' : '')}
        onClick={() => mark(i, { saved: !i.saved })}
      >
        <Bookmark fill={i.saved ? 'currentColor' : 'none'} />
      </button>
      <Menu label="Issue actions" trigger={<Ellipsis />}>
        <button onClick={() => mark(i, { stage: i.stage === 'investigating' ? 'none' : 'investigating' })}>
          <FolderSearch />
          {i.stage === 'investigating' ? 'Stop investigating' : 'Investigate'}
        </button>
        <button onClick={() => mark(i, { stage: i.stage === 'dismissed' ? 'none' : 'dismissed' })}>
          {i.stage === 'dismissed' ? <Undo2 /> : <EyeOff />}
          {i.stage === 'dismissed' ? 'Restore issue' : 'Dismiss issue'}
        </button>
      </Menu>
    </div>
  )
}
function Card({
  i,
  detail,
  mark,
  demo,
  gsoc,
}: {
  i: Issue
  detail: SelectIssue
  mark: MarkIssue
  demo: boolean
  gsoc: boolean
}) {
  return (
    <article className="issue" onClick={() => detail(i)}>
      <div className="gauge">
        <Score value={i.score} />
        <small>SCORE</small>
      </div>
      <div className="issueBody">
        <div className="meta">
          <Brand repo={i.repo} size={18} />
          <span className="repoName">{i.repo}</span>
          <span>#{i.num}</span>
          <i />
          <span className="time">
            <Clock3 />
            {fmt(i.updated)}
          </span>
          {i.stage === 'investigating' && (
            <span className="invest">
              <FolderSearch />
              Investigating
            </span>
          )}
        </div>
        <h3>
          <button
            onClick={(e) => {
              e.stopPropagation()
              detail(i)
            }}
          >
            {i.title}
          </button>
          {!demo && (
            <External href={link(i.repo, i.num)} className="out">
              <span className="sr">View on GitHub</span>
            </External>
          )}
        </h3>
        <Badges i={i} />
        <div className="why">
          <Sparkles />
          {gsoc
            ? (i.substantial ? 'Substantial' : 'Introductory') + ' · ' + (i.gsoc.join(' · ') || i.summary)
            : i.summary}
        </div>
        <div className="extra">
          {i.files.length > 0 && (
            <span title={i.files.join('\n')}>
              <FileCode2 />
              {i.files[0].split('/').at(-1)}
              {i.files.length > 1 ? ' +' + (i.files.length - 1) : ''}
            </span>
          )}
          <span>
            <MessageSquare />
            {i.comments}
          </span>
        </div>
      </div>
      <Actions i={i} mark={mark} />
    </article>
  )
}
export function Explorer({
  data,
  watch,
  detail,
  mark,
  repo,
  setRepo,
  add,
  gsoc,
  setGsoc,
}: {
  data: Snapshot
  watch: boolean
  detail: SelectIssue
  mark: MarkIssue
  repo: string
  setRepo: (s: string) => void
  add: () => void
  gsoc: boolean
  setGsoc: (b: boolean) => void
}) {
  const [tab, setTab] = useState(0),
    [q, setQ] = useState(''),
    [filters, setFilters] = useState(startFilters),
    [modal, setModal] = useState(false),
    [sort, setSort] = useState('Highest score'),
    [grid, setGrid] = useState(false),
    [page, setPage] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !document.querySelector('dialog') &&
        !['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)
      ) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    document.addEventListener('keydown', fn)
    return () => document.removeEventListener('keydown', fn)
  }, [])
  const f = { ...filters, repo },
    active = (Object.keys(f) as (keyof Filters)[]).filter((k) => f[k])
  const filtered = data.issues.filter(
    (i) =>
      (!watch || i.saved) &&
      [i.title, i.repo, '#' + i.num, i.type, i.language, ...i.labels]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase().trim()) &&
      (!repo || repo === i.repo) &&
      (!f.language || f.language === i.language) &&
      (!f.difficulty || f.difficulty === i.difficulty) &&
      (!f.type || f.type === i.type) &&
      (!f.status || f.status === i.status) &&
      (!f.competition || f.competition === level(i.competition)) &&
      (!f.days || age(i.created) <= +f.days) &&
      i.score >= +f.score &&
      i.values.impact >= +f.value &&
      (!f.scope || i.substantial === (f.scope === 'Substantial')),
  )
  const groups = [
    filtered.filter((i) => i.recommended && i.stage !== 'dismissed'),
    filtered.filter((i) => i.stage !== 'dismissed'),
    filtered.filter((i) => i.stage === 'investigating'),
    filtered.filter((i) => i.stage === 'dismissed'),
  ]
  const rows = watch ? filtered : groups[tab]
  const boost = (i: Issue) => (gsoc ? (i.substantial ? 8 : 0) + i.gsoc.length * 5 : 0)
  rows.sort((a, b) =>
    sort === 'Last activity'
      ? b.updated.localeCompare(a.updated)
      : sort === 'Newest first'
        ? b.created.localeCompare(a.created)
        : sort === 'Lowest competition'
          ? a.competition - b.competition
          : b.score + boost(b) - a.score - boost(a),
  )
  const per = 12,
    last = Math.max(0, Math.ceil(rows.length / per) - 1),
    current = Math.min(page, last)
  function apply(v: Filters) {
    setFilters(v)
    setRepo(v.repo)
    setModal(false)
    setPage(0)
    if (v.status && v.status !== 'Available' && tab === 0) setTab(1)
  }
  return (
    <>
      <div className="tabBar">
        {watch ? (
          <h2>
            Saved issues <span className="counter">{rows.length}</span>
          </h2>
        ) : (
          <div className="tabs">
            {['Recommended', 'All issues', 'Investigating', 'Dismissed'].map((t, n) => (
              <button
                key={t}
                className={tab === n ? 'selected' : ''}
                onClick={() => {
                  setTab(n)
                  setPage(0)
                }}
              >
                {t}
                {(n < 2 || groups[n].length > 0) && <span className="counter">{groups[n].length}</span>}
              </button>
            ))}
          </div>
        )}
        <button className="gsoc" aria-pressed={gsoc} onClick={() => setGsoc(!gsoc)}>
          <GraduationCap />
          GSoC mode
          <span className={'toggle ' + (gsoc ? 'on' : '')} />
        </button>
      </div>
      {gsoc && (
        <div className="notice">
          <GraduationCap />
          GSoC mode favors substantial work, architecture and public project mentions when sorting by score.
          Scores stay unchanged.
        </div>
      )}
      <div className="toolbar">
        <div className="search">
          <Search />
          <input
            ref={input}
            type="search"
            placeholder="Search issues, repositories, labels..."
            aria-label="Search issues"
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(0)
            }}
          />
          {!q && <kbd>/</kbd>}
        </div>
        <button className={'outline ' + (active.length ? 'selected' : '')} onClick={() => setModal(true)}>
          <SlidersHorizontal />
          Filters{active.length > 0 && <span className="counter">{active.length}</span>}
        </button>
        <div className="sort">
          <ArrowDownWideNarrow />
          <select
            aria-label="Sort issues"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value)
              setPage(0)
            }}
          >
            {['Highest score', 'Last activity', 'Newest first', 'Lowest competition'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <ChevronDown />
        </div>
        <div className="views">
          <button aria-label="List view" aria-pressed={!grid} onClick={() => setGrid(false)}>
            <List />
          </button>
          <button aria-label="Grid view" aria-pressed={grid} onClick={() => setGrid(true)}>
            <LayoutGrid />
          </button>
        </div>
        <Menu label="Export results" trigger={<Download />}>
          <button onClick={() => saveExport(rows, false, data.demo)}>Export CSV</button>
          <button onClick={() => saveExport(rows, true, data.demo)}>Export JSON</button>
        </Menu>
      </div>
      {active.length > 0 && (
        <div className="chips">
          {active.map((k) => (
            <button className="tag purple" key={k} onClick={() => apply({ ...f, [k]: '' })}>
              {captions[k]} · {f[k]}
              <X />
            </button>
          ))}
          <button className="plain" onClick={() => apply(startFilters)}>
            Clear filters
          </button>
        </div>
      )}
      <div className={'issues ' + (grid ? 'grid' : '')}>
        {rows.slice(current * per, current * per + per).map((i) => (
          <Card i={i} mark={mark} detail={detail} gsoc={gsoc} demo={data.demo} key={key(i)} />
        ))}
      </div>
      {!rows.length && (
        <div className="empty">
          <FolderSearch />
          <h2>
            {!data.repos.length
              ? 'Connect a repository'
              : watch
                ? 'No matching bookmarks'
                : 'No matching issues'}
          </h2>
          <p>
            {!data.repos.length
              ? 'Add GitHub organizations or repositories to start your first scan.'
              : watch
                ? 'Save an issue using the bookmark on its card.'
                : 'Check your filters, scan status or the All issues tab.'}
          </p>
          {!data.repos.length ? (
            <button className="primary" onClick={add}>
              Add repositories
            </button>
          ) : (
            <button
              className="outline"
              onClick={() => {
                apply(startFilters)
                setQ('')
                setTab(1)
              }}
            >
              Reset view
            </button>
          )}
        </div>
      )}
      {last > 0 && (
        <div className="pager">
          <button
            disabled={!current}
            onClick={() => {
              setPage(current - 1)
              window.scrollTo(0, 0)
            }}
          >
            <ChevronLeft />
            Previous
          </button>
          Page {current + 1} of {last + 1}
          <button
            disabled={current >= last}
            onClick={() => {
              setPage(current + 1)
              window.scrollTo(0, 0)
            }}
          >
            Next
            <ChevronRight />
          </button>
        </div>
      )}
      {modal && <FiltersModal initial={f} data={data} close={() => setModal(false)} save={apply} />}
    </>
  )
}
