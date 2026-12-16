import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bookmark,
  Check,
  ChevronDown,
  CircleCheck,
  Compass,
  FlaskConical,
  FolderGit2,
  Layers,
  Menu as Bars,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  X,
  Zap,
  Radio,
  ArrowUpRight,
  TriangleAlert,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import './layout.css'
import { key, link, totals, type Issue, type Mark, type Snapshot } from '../shared/model.js'
import { api, Brand, External, fmt, Spark } from './ui.js'
import { Explorer, Menu } from './explorer.js'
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
const stats = [
  ['Issues scanned', Layers, 'purple'],
  ['Available', CircleCheck, 'green'],
  ['High potential', Zap, 'amber'],
  ['Watchlist', Bookmark, 'blue'],
] as const
function Stats({ data }: { data: Snapshot }) {
  const counts = totals(data.issues)
  counts[3] += data.closed.length
  return (
    <div className="stats">
      {stats.map(([title, Icon, color], n) => (
        <section
          className={'stat ' + color}
          key={title}
          title={
            n === 2
              ? 'Available issues scoring at least 80'
              : 'Current ' + title.toLowerCase() + ' · trend across saved snapshots'
          }
        >
          <div>
            <span className="statIcon">
              <Icon />
            </span>
            {title}
          </div>
          <strong>{counts[n]}</strong>
          <Spark index={n} values={[...data.history.slice(-15), counts].map((a) => a[n])} />
        </section>
      ))}
    </div>
  )
}
function App() {
  const [data, setData] = useState<Snapshot>(),
    [demo, setDemo] = useState(localStorage.workspace !== 'live'),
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
  function changeWorkspace(isDemo: boolean) {
    localStorage.workspace = isDemo ? 'sample' : 'live'
    setDemo(isDemo)
    setData(undefined)
    cursor.current = undefined
    navigate(0)
  }
  async function load(sample = demo) {
    const id = ++request.current
    try {
      const s = await api<Snapshot>('state', sample)
      if (id !== request.current) return
      const latest = s.feed[0]?.id || 0
      if (
        !sample &&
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
  }, [demo])
  const busy = !!data?.repos.some((r) => ['queued', 'scanning'].includes(r.state))
  useEffect(() => {
    const t = setInterval(() => load(), busy ? 2800 : 25000)
    return () => clearInterval(t)
  }, [demo, busy])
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
      await api(path, demo, body)
      await load()
      if (message) setToast(message)
      return true
    } catch (e) {
      error((e as Error).message)
      return false
    }
  }
  async function added(ids: string[]) {
    await api('sources', false, { repos: ids })
    setAdd(false)
    changeWorkspace(false)
    await load(false)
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
    if ((demo && !full) || !data?.repos.some((x) => x.enabled)) {
      setAdd(true)
      return
    }
    work(true)
    await send(
      'scan',
      { full },
      demo
        ? 'Sample issues re-ranked. Add repositories to scan GitHub.'
        : (full ? 'Full' : 'Incremental') + ' scan queued',
    )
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
        className={'nav ' + (screen === n && !repo ? 'active' : '')}
        onClick={() => navigate(n)}
      >
        <Icon />
        {text}
        {n === 1 && <span className="counter">{watch}</span>}
        {n === 2 &&
          data.feed.length > 0 &&
          Number(localStorage['read' + demo] || 0) < data.feed[0].id &&
          screen !== 2 && <span className="dot" />}
      </button>
    )
  }
  if (screen === 2) localStorage['read' + demo] = data.feed[0]?.id || 0
  return (
    <>
      {open && <div className="backdrop" onClick={() => setOpen(false)} />}
      <aside className={open ? 'open' : ''}>
        <button className="logo" onClick={() => navigate(0)}>
          <img src="/radar.svg" alt="" />
          IssueRadar
        </button>
        <nav>{[0, 1, 2, 3, 4].map(navButton)}</nav>
        <div className="sources">
          <div className="sideHeading">
            Repositories
            <button
              aria-label="Add repositories"
              title="Add repositories"
              className="icon"
              onClick={() => setAdd(true)}
            >
              <Plus />
            </button>
          </div>
          <div className="sourceList">
            {repos.map((r) => (
              <button
                key={r.id}
                className={'nav source ' + (repo === r.id ? 'active' : '')}
                onClick={() => navigate(0, repo === r.id ? '' : r.id)}
              >
                <Brand repo={r.id} size={18} />
                <span title={r.id}>{r.id.split('/')[1]}</span>
                <small>{data.issues.filter((i) => i.repo === r.id).length}</small>
              </button>
            ))}
            {!repos.length && (
              <button className="plain" onClick={() => setAdd(true)}>
                Add a repository
              </button>
            )}
          </div>
        </div>
        <div className="sideBottom">
          <button className="nav" onClick={() => setDark(!dark)}>
            {dark ? <Sun /> : <Moon />}Dark mode
            <span className={'toggle ' + (dark ? 'on' : '')} />
          </button>
          {navButton(5)}
          <button className="workspace" onClick={() => changeWorkspace(!demo)}>
            <div className="wsIcon">{demo ? <FlaskConical /> : <Radio />}</div>
            <span>
              {demo ? 'Demo workspace' : 'Live workspace'}
              <small>{demo ? 'Switch to live data' : 'View sample data'}</small>
            </span>
            <ArrowRight />
          </button>
        </div>
      </aside>
      <main>
        <div className="content">
          <header className="top">
            <div className="heading">
              <button className="mobile icon" aria-label="Open navigation" onClick={() => setOpen(true)}>
                <Bars />
              </button>
              <h1>{nav[screen][0]}</h1>
              {demo && (
                <button
                  className="sample"
                  title="Switch to live workspace"
                  onClick={() => changeWorkspace(false)}
                >
                  Demo data
                </button>
              )}
            </div>
            <div className="topActions">
              {screen !== 5 && (
                <>
                  <span className="last">
                    {busy ? 'Scanning…' : last ? 'Last scan ' + fmt(last) : 'No scans yet'}
                  </span>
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
          {screen === 0 && <Stats data={data} />}
          {(screen === 0 || screen === 1) && (
            <Explorer
              key={screen}
              {...{ data, repo, setRepo, detail, mark, gsoc, setGsoc }}
              add={() => setAdd(true)}
              watch={screen === 1}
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
