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
import { key, link, type Issue, type Mark, type Snapshot } from '../shared/model.js'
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
function App() {
  const [data, setData] = useState<Snapshot>(),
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
      const s = await api<Snapshot>('state')
      if (id !== request.current) return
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
      setData(s)
      error('')
    } catch (e) {
      if (id === request.current) error((e as Error).message)
    }
  }
  useEffect(() => {
    load()
  }, [])
  const busy = !!data?.repos.some((r) => ['queued', 'scanning'].includes(r.state))
  useEffect(() => {
    const t = setInterval(() => load(), busy ? 2800 : 25000)
    return () => clearInterval(t)
  }, [busy])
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
    watch = data.issues.filter((x) => x.saved).length + data.closed.length
  const problem = repos.find((r) => r.error),
    job = repos.find((r) => r.state === 'scanning') || repos.find((r) => r.state === 'queued')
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
          data.feed.length > 0 &&
          Number(localStorage.lastReadEvent || localStorage.readfalse || 0) < data.feed[0].id &&
          screen !== 2 && <span className="dot" />}
      </button>
    )
  }
  if (screen === 2) localStorage.lastReadEvent = data.feed[0]?.id || 0
  return (
    <>
      {open && <div className="backdrop" onClick={() => setOpen(false)} />}
      <header className="mast">
        <div className="frame mastInner">
          <button className="mobile icon" aria-label="Open navigation" onClick={() => setOpen(!open)}>
            {open ? <X /> : <Bars />}
          </button>
          <button className="logo" onClick={() => navigate(0)}>
            <img src="/radar.svg" alt="" />
            IssueRadar
          </button>
          <nav className={open ? 'open' : ''}>{[0, 1, 2, 3, 4].map(navButton)}</nav>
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
            {navButton(5)}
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
                  ) : (
                    'Track open issues in your GitHub repositories.'
                  )}
                </p>
              )}
            </div>
            <div className="topActions">
              {screen !== 5 && (
                <>
                  {screen === 0 && last && (
                    <span className="last" title={new Date(last).toLocaleString()}>
                      <History />
                      {busy ? 'Scanning…' : 'Last scan ' + fmt(last)}
                    </span>
                  )}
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
              {...{ data, repo, setRepo, detail, mark, gsoc, setGsoc }}
              add={() => setAdd(true)}
              watch={screen === 1}
              manage={() => navigate(4)}
              feed={() => navigate(2)}
            />
          )}
          {screen === 1 && data.closed.length > 0 && (
            <section className="panel closed">
              <h2>Closed on GitHub</h2>
              {data.closed.map((c) => (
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
          {screen === 2 && <Feed {...{ data, detail }} />}
          {screen === 3 && <Analytics data={data} />}
          {screen === 4 && <Repositories data={data} send={send} open={(r) => navigate(0, r)} />}
          {screen === 5 && <Preferences data={data} send={send} />}
        </div>
      </main>
      {i && <Detail key={key(i)} i={i} data={data} close={() => select('')} mark={mark} />}
      {add && <Add close={() => setAdd(false)} added={added} />}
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
