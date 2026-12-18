import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  History,
  BarChart3,
  Bookmark,
  Check,
  ChevronDown,
  Compass,
  FolderGit2,
  Menu as Bars,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  X,
  ArrowUpRight,
  TriangleAlert,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import './layout.css'
import { key, link, type Dashboard, type Issue, type Mark, type Snapshot } from '../shared/model.js'
import { api, External, fmt } from './ui.js'
import { Explorer, Menu } from './explorer.js'
import { Landscape } from './landscape.js'
import { Detail } from './detail.js'
import { Add, Analytics, Feed, Preferences, Repositories, type Send } from './views.js'

const nav = [
  ['Issue explorer', Compass],
  ['Watchlist', Bookmark],
  ['Activity feed', Activity],
  ['Analytics', BarChart3],
  ['Repositories', FolderGit2],
  ['Settings', Settings],
] as const
const ownerRoute = /^\/admin\/?$/.test(window.location.pathname)
function App() {
  const [dashboard, setDashboard] = useState<Dashboard>(),
    [screen, go] = useState(0),
    [repo, setRepo] = useState(''),
    [dark, setDark] = useState(localStorage.theme === 'dark'),
    [open, setOpen] = useState(false),
    [add, setAdd] = useState(false),
    [selected, select] = useState(''),
    [gsoc, setGsoc] = useState(false),
    [toast, setToast] = useState(''),
    [err, error] = useState(''),
    [working, work] = useState(false)
  const cursor = useRef<number | undefined>(undefined),
    request = useRef(0)
  const data = dashboard?.data
  const owner = dashboard?.mode === 'owner' ? dashboard.data : undefined
  const detail = (i: Issue) => select(key(i))
  function navigate(n: number, r = '') {
    go(n)
    setRepo(r)
    setOpen(false)
    select('')
    window.scrollTo(0, 0)
  }
  async function load() {
    const id = ++request.current
    try {
      const next: Dashboard = ownerRoute
        ? { mode: 'owner', data: await api<Snapshot>('state') }
        : await api<Dashboard>('dashboard')
      if (id !== request.current) return
      if (next.mode === 'owner') {
        const s = next.data
        const latest = s.feed[0]?.id || 0
        if (
          s.settings.notify &&
          cursor.current !== undefined &&
          latest > cursor.current &&
          'Notification' in window &&
          Notification.permission === 'granted'
        )
          new Notification('IssueRadar · ' + s.feed[0].kind, { body: s.feed[0].title })
        cursor.current = latest
      }
      setDashboard(next)
      error('')
    } catch (e) {
      if (id === request.current) error((e as Error).message)
    }
  }
  useEffect(() => {
    load()
  }, [])
  const busy = !!owner?.repos.some((r) => ['queued', 'scanning'].includes(r.state))
  const guest = dashboard?.mode === 'public'
  useEffect(() => {
    const t = setInterval(
      () => {
        if (document.visibilityState === 'visible') load()
      },
      busy ? 2800 : guest ? 60000 : 25000,
    )
    return () => clearInterval(t)
  }, [busy, guest])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.theme = dark ? 'dark' : 'light'
  }, [dark])
  useEffect(() => {
    document.title = nav[screen][0] + ' · IssueRadar'
  }, [screen])
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(''), 3200)
      return () => clearTimeout(t)
    }
  }, [toast])
  const send: Send = async (path, body, message) => {
    try {
      await api(path, body)
      await load()
      if (message) setToast(message)
      return true
    } catch (e) {
      error((e as Error).message)
      return false
    }
  }
  async function added(ids: string[]) {
    await api('sources', { repos: ids })
    setAdd(false)
    navigate(0)
    await load()
    setToast('Live scan queued')
  }
  function mark(i: Issue, m: Partial<Mark>) {
    send(
      'mark',
      { repo: i.repo, num: i.num, stage: i.stage, saved: i.saved, ...m },
      m.stage ? 'Issue updated' : m.saved ? 'Added to watchlist' : 'Removed from watchlist',
    )
  }
  async function scan(full = false) {
    if (!data?.repos.some((x) => x.enabled)) {
      setAdd(true)
      return
    }
    work(true)
    await send('scan', { full }, (full ? 'Full' : 'Incremental') + ' scan queued')
    work(false)
  }
  if (!data)
    return (
      <div className="loading">
        <img src="/radar.svg" alt="" />
        {err || 'Loading IssueRadar…'}
        {err && (
          <button className="outline" onClick={() => load()}>
            Try again
          </button>
        )}
      </div>
    )
  const repos = data.repos.filter((x) => x.enabled),
    i = data.issues.find((x) => key(x) === selected),
    last = repos
      .map((x) => x.last)
      .sort()
      .at(-1),
    watch = owner ? owner.issues.filter((x) => x.saved).length + owner.closed.length : 0
  const problem = owner?.repos.find((r) => r.enabled && r.error),
    job =
      owner?.repos.find((r) => r.enabled && r.state === 'scanning') ||
      owner?.repos.find((r) => r.enabled && r.state === 'queued')
  const navButton = (n: number) => {
    const [text, Icon] = nav[n]
    return (
      <button
        key={n}
        title={text}
        aria-current={screen === n ? 'page' : undefined}
        className={'nav ' + (screen === n ? 'active' : '')}
        onClick={() => navigate(n)}
      >
        <Icon />
        <span className={n === 5 ? 'sr' : undefined}>{text}</span>
        {n === 1 && <span className="counter">{watch}</span>}
        {n === 2 &&
          !!owner?.feed.length &&
          Number(localStorage.lastReadEvent || localStorage.readfalse || 0) < owner.feed[0].id &&
          screen !== 2 && <span className="dot" />}
      </button>
    )
  }
  if (screen === 2 && owner) localStorage.lastReadEvent = owner.feed[0]?.id || 0
  return (
    <>
      {open && <div className="backdrop" onClick={() => setOpen(false)} />}
      <header className="mast">
        <div className="frame mastInner">
          {owner && (
            <button className="mobile icon" aria-label="Open navigation" onClick={() => setOpen(!open)}>
              {open ? <X /> : <Bars />}
            </button>
          )}
          <button className="logo" onClick={() => navigate(0)}>
            <img src="/radar.svg" alt="" />
            IssueRadar
          </button>
          {owner && <nav className={open ? 'open' : ''}>{[0, 1, 2, 3, 4].map(navButton)}</nav>}
          <div className="utilities">
            <button
              className="icon"
              aria-label="Dark mode"
              title={dark ? 'Light mode' : 'Dark mode'}
              aria-pressed={dark}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
              <span className="sr">Dark mode</span>
            </button>
            {owner && navButton(5)}
            {ownerRoute && (
              <a className="outline" href="/">
                Dashboard
              </a>
            )}
            {guest && (
              <a className="outline" href="/admin">
                Owner sign-in
              </a>
            )}
          </div>
        </div>
      </header>
      <main className="frame">
        <div className="content">
          <header className={screen === 0 ? 'top panorama' : 'top'}>
            {screen === 0 && (
              <div className="scene">
                <Landscape />
              </div>
            )}
            <div className="heading">
              <h1>{nav[screen][0]}</h1>
              {screen === 0 && (
                <p className="summary">
                  {repos.length ? (
                    <>
                      <b>{data.issues.length}</b> open {data.issues.length === 1 ? 'issue' : 'issues'} across{' '}
                      <b>{repos.length}</b> {repos.length === 1 ? 'repository' : 'repositories'}{' '}
                      <span className="summaryAvailable">
                        · <b>{data.issues.filter((r) => r.recommended).length}</b> available
                      </span>
                    </>
                  ) : guest ? (
                    'Browse open-source contribution opportunities.'
                  ) : (
                    'Track open issues in your GitHub repositories.'
                  )}
                </p>
              )}
            </div>
            <div className="topActions">
              {screen === 0 && last && (
                <span className="last" title={new Date(last).toLocaleString()}>
                  <History />
                  {busy ? 'Scanning…' : 'Last scan ' + fmt(last)}
                </span>
              )}
              {owner && screen !== 5 && (
                <>
                  {screen === 4 ? (
                    <button className="primary" onClick={() => setAdd(true)}>
                      <Plus />
                      Add repositories
                    </button>
                  ) : (
                    <div className="scan">
                      <button disabled={busy || working} onClick={() => scan()}>
                        <RefreshCw className={busy || working ? 'spin' : ''} />
                        {busy ? 'Scanning' : 'Scan now'}
                      </button>
                      <Menu label="Scan options" trigger={<ChevronDown />}>
                        <button disabled={busy} onClick={() => scan(true)}>
                          <RefreshCw />
                          Full scan
                        </button>
                        <button onClick={() => setAdd(true)}>
                          <Plus />
                          Add repositories
                        </button>
                        <button onClick={() => navigate(5)}>
                          <Settings />
                          Scan settings
                        </button>
                      </Menu>
                    </div>
                  )}
                </>
              )}
            </div>
          </header>
          {err && (
            <div className="warning">
              {err}
              <button onClick={() => error('')}>
                <X />
              </button>
            </div>
          )}
          {problem && screen !== 4 && (
            <button className="warning full" onClick={() => navigate(4)}>
              <TriangleAlert />
              {problem.id} · {problem.error}{' '}
              {problem.retry ? 'Retry at ' + new Date(problem.retry).toLocaleTimeString() : ''} · Review
              repositories
              <ArrowUpRight />
            </button>
          )}
          {job && (
            <div className="notice">
              <RefreshCw className="spin" />
              {job.id} · {job.progress || 'Scan queued'}
            </div>
          )}

          {(screen === 0 || screen === 1) && (
            <Explorer
              key={screen}
              {...{ data, repo, setRepo, detail, gsoc, setGsoc }}
              mark={owner ? mark : undefined}
              add={owner ? () => setAdd(true) : undefined}
              watch={screen === 1}
              manage={owner ? () => navigate(4) : undefined}
              feed={owner ? () => navigate(2) : undefined}
            />
          )}
          {screen === 1 && !!owner?.closed.length && (
            <section className="panel closed">
              <h2>Closed on GitHub</h2>
              {owner.closed.map((c) => (
                <div className="row event" key={key(c)}>
                  <External href={link(c.repo, c.num)}>
                    {c.repo} #{c.num} · {c.title}
                  </External>
                  <button
                    className="plain"
                    onClick={() =>
                      send(
                        'mark',
                        { repo: c.repo, num: c.num, saved: false, stage: 'none' },
                        'Removed from watchlist',
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </section>
          )}
          {owner && screen === 2 && <Feed data={owner} detail={detail} />}
          {owner && screen === 3 && <Analytics data={owner} />}
          {owner && screen === 4 && <Repositories data={owner} send={send} open={(r) => navigate(0, r)} />}
          {owner && screen === 5 && <Preferences data={owner} send={send} />}
        </div>
      </main>
      {i && (
        <Detail
          key={key(i)}
          i={i}
          data={data}
          owner={owner}
          close={() => select('')}
          mark={owner ? mark : undefined}
        />
      )}
      {owner && add && <Add close={() => setAdd(false)} added={added} />}
      {toast && (
        <div role="status" className="toast">
          <Check />
          {toast}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
