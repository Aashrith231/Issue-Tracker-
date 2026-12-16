import { useState } from 'react'
import { ArrowRight, Check, ChevronDown, FolderGit2, RefreshCw } from 'lucide-react'
import {
  defaults,
  link,
  names,
  type Snapshot,
  type Metric,
  type Issue,
  type Weights,
} from '../shared/model.js'
import { api, Brand, Dialog, External, fmt } from './ui.js'
import { Guidance } from './detail.js'
export type Send = (path: string, body: unknown, message?: string) => Promise<boolean>
export function Add({ close, added }: { close: () => void; added: (ids: string[]) => Promise<void> }) {
  const [text, setText] = useState(''),
    [ids, setIds] = useState<string[]>(),
    [chosen, select] = useState<string[]>([]),
    [err, error] = useState(''),
    [busy, set] = useState(false)
  async function submit() {
    set(true)
    error('')
    try {
      if (ids) {
        await added(chosen)
        return
      }
      const data = await api<{ repos: string[] }>('discover', false, {
        sources: text
          .trim()
          .split(/[\s,;]+/)
          .filter(Boolean),
      })
      if (!data.repos.length) throw Error('No active public repositories found.')
      setIds(data.repos)
      select(data.repos)
    } catch (e) {
      error((e as Error).message)
    } finally {
      set(false)
    }
  }
  return (
    <Dialog title="Add repositories" close={close}>
      <div className="pad">
        {ids ? (
          <>
            <div className="row">
              <b>
                {chosen.length} of {ids.length} selected
              </b>
              <button className="plain" onClick={() => select(ids.length === chosen.length ? [] : ids)}>
                {chosen.length === ids.length ? 'Clear selection' : 'Select all'}
              </button>
            </div>
            <div className="choices">
              {ids.map((id) => (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={chosen.includes(id)}
                    onChange={(e) =>
                      select(e.target.checked ? [...chosen, id] : chosen.filter((x) => x !== id))
                    }
                  />
                  <Brand repo={id} />
                  {id}
                </label>
              ))}
            </div>
          </>
        ) : (
          <>
            <p>
              Paste GitHub organization or public repository URLs, one per line. Choose which repositories to
              scan next.
            </p>
            <label>
              GitHub sources
              <textarea
                autoFocus
                rows={6}
                placeholder={'https://github.com/your-org\nhttps://github.com/owner/repository'}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            <p>Short names like owner/repository work too. Your first scan uses the live workspace.</p>
          </>
        )}
        {err && <div className="warning">{err}</div>}
      </div>
      <footer>
        <button
          className="plain"
          onClick={
            ids
              ? () => {
                  setIds(undefined)
                  error('')
                }
              : close
          }
        >
          {ids ? 'Back' : 'Cancel'}
        </button>
        <button
          disabled={busy || (!ids ? !text.trim() : !chosen.length)}
          onClick={submit}
          className="primary"
        >
          {busy ? 'Working…' : ids ? 'Add and scan' : 'Find repositories'}
          <ArrowRight />
        </button>
      </footer>
    </Dialog>
  )
}
export function Preferences({ data, send }: { data: Snapshot; send: Send }) {
  const [s, set] = useState(data.settings),
    sum = Object.values(s.weights).reduce((a, b) => a + b)
  async function save() {
    if (s.notify && (!('Notification' in window) || (await Notification.requestPermission()) !== 'granted')) {
      alert('Desktop notifications need browser permission.')
      return
    }
    await send('settings', s, 'Settings saved')
  }
  return (
    <div className="columns">
      <section className="panel">
        <div className="row">
          <h2>Opportunity ranking</h2>
          <button onClick={() => set({ ...s, weights: defaults })} className="plain">
            Reset weights
          </button>
        </div>
        <p>Weights are normalized to 100%. Difficulty stays separate.</p>
        {(Object.keys(names) as (keyof Weights)[]).map((k) => (
          <label key={k} className="weight">
            {names[k]}
            <input
              type="range"
              min="0"
              max="100"
              value={s.weights[k]}
              onChange={(e) => set({ ...s, weights: { ...s.weights, [k]: +e.target.value } })}
            />
            <b>{s.weights[k]}</b>
          </label>
        ))}
        <p>Combined weight · {sum}</p>
      </section>
      <section className="panel">
        <h2>Monitoring</h2>
        <p>
          {data.demo
            ? 'Sample settings apply only to the example workspace. Automatic scans run in the live workspace.'
            : 'The server scans included repositories even when this tab is closed.'}
        </p>
        <label>
          Scan interval
          <select value={s.interval} onChange={(e) => set({ ...s, interval: +e.target.value })}>
            {[0, 5, 15, 30, 60, 180, 360, 720, 1440].map((x) => (
              <option key={x} value={x}>
                {x === 0
                  ? 'Manual only'
                  : x < 60
                    ? 'Every ' + x + ' minutes'
                    : x === 60
                      ? 'Every hour'
                      : 'Every ' + x / 60 + ' hours'}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={s.notify}
            onChange={(e) => set({ ...s, notify: e.target.checked })}
          />
          Desktop notifications while this tab is open
        </label>
        <h3>Server connections</h3>
        <p>
          GitHub · {data.token ? 'Token configured' : 'Public access'}
          {data.rate !== null ? ' · ' + data.rate + ' requests left' : ''}
        </p>
        <p>
          Webhook · {data.webhook ? 'Configured' : 'Off'}
          <br />
          Local cloning · {data.clone ? 'Enabled' : 'Off'}
        </p>
        <p>Set GITHUB_TOKEN, WEBHOOK_URL and ALLOW_CLONE on the server. Credentials stay off this page.</p>
      </section>
      <div>
        <button className="primary" disabled={!sum} onClick={save}>
          <Check />
          Save settings
        </button>
      </div>
    </div>
  )
}
export function Repositories({
  data,
  send,
  open,
}: {
  data: Snapshot
  send: Send
  open: (id: string) => void
}) {
  const [expanded, set] = useState('')
  return (
    <>
      <p>
        Included repositories appear in the explorer and are monitored in the live workspace. Excluding one
        preserves its history and bookmarks.
      </p>
      {data.repos.map((r) => (
        <section className="panel repository" key={r.id}>
          <div className="row wrap">
            <button className="repoLink" onClick={() => open(r.id)} disabled={!r.enabled}>
              <Brand repo={r.id} size={25} />
              {r.id}
            </button>
            <div className="row">
              <button onClick={() => set(expanded === r.id ? '' : r.id)} className="outline">
                Details
                <ChevronDown />
              </button>
              <button
                aria-label={'Include ' + r.id}
                aria-pressed={r.enabled}
                onClick={() => send('repository', { id: r.id, enabled: !r.enabled })}
              >
                <span className={'toggle ' + (r.enabled ? 'on' : '')} />
              </button>
            </div>
          </div>
          <p>
            {r.language} ·{' '}
            {r.enabled ? data.issues.filter((i) => i.repo === r.id).length + ' open issues' : 'Excluded'} ·
            Last scan {fmt(r.last)} · {r.state} {r.progress}
          </p>
          {r.error && (
            <div className="warning">
              {r.error} {r.retry ? 'Retry at ' + new Date(r.retry).toLocaleString() : ''}
            </div>
          )}
          {expanded === r.id && (
            <>
              <div className="row wrap">
                <External href={link(r.id)}>GitHub repository</External>
                {r.enabled && (
                  <button
                    className="outline"
                    onClick={() =>
                      send(
                        'scan',
                        { id: r.id, full: true },
                        data.demo ? 'Sample ranking refreshed' : 'Full scan queued',
                      )
                    }
                  >
                    <RefreshCw />
                    Full scan
                  </button>
                )}
              </div>
              <Guidance r={r} />
              <h3>Recent commits</h3>
              {r.commits.map((c) => (
                <p key={c.url}>
                  <External href={c.url}>{c.title}</External>
                </p>
              ))}
            </>
          )}
        </section>
      ))}
      {!data.repos.length && (
        <div className="empty">
          <FolderGit2 />
          Add your first repository to begin.
        </div>
      )}
    </>
  )
}
function MetricCell({ m, unit }: { m: Metric; unit: string }) {
  return (
    <td>
      {m.value === null ? '—' : m.value + unit}
      <small>
        n={m.n} · {m.confidence}
      </small>
    </td>
  )
}
export function Analytics({ data }: { data: Snapshot }) {
  const statuses = [...new Set(data.issues.map((i) => i.status))],
    rs = data.repos.filter((r) => r.enabled)
  return (
    <>
      <div className="panel">
        <h2>Repository comparison</h2>
        <p>Median times and sampled rates. Each estimate includes its sample size and confidence.</p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  'Repository',
                  'Available',
                  'First reply',
                  'PR review',
                  'Merge',
                  'Newcomer merged',
                  'Unreviewed¹',
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rs.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span className="meta">
                      <Brand repo={r.id} />
                      {r.id}
                    </span>
                  </td>
                  <td>{data.issues.filter((i) => i.repo === r.id && i.recommended).length}</td>
                  {[r.response, r.review, r.merge, r.acceptance, r.ignored].map((m, j) => (
                    <MetricCell key={j} m={m} unit={j < 3 ? 'h' : '%'} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          ¹ Open PRs quiet for over 14 days with no visible maintainer review in the sample. A dash means
          insufficient evidence. First replies count only issues with a response.
        </p>
      </div>
      <div className="columns">
        {['Availability', 'Contribution activity'].map((t, k) => (
          <section key={t} className="panel">
            <h2>{t}</h2>
            {(k
              ? [
                  'New issue',
                  'New opportunity',
                  'Maintainer replied',
                  'Contributor withdrew',
                  'Unassigned',
                  'Closed',
                ]
              : statuses
            ).map((x) => {
              const n = k
                ? data.feed.filter((e) => e.kind === x).length
                : data.issues.filter((i) => i.status === x).length
              return (
                <div key={x} className="bar">
                  <span>{x}</span>
                  <progress max={Math.max(1, k ? data.feed.length : data.issues.length)} value={n} />
                  <b>{n}</b>
                </div>
              )
            })}
          </section>
        ))}
      </div>
    </>
  )
}
export function Feed({ data, detail }: { data: Snapshot; detail: (i: Issue) => void }) {
  const [only, set] = useState(false),
    [saved, setSaved] = useState(false)
  const rows = data.feed.filter(
    (e) =>
      (!only ||
        ['New opportunity', 'Unblocked'].includes(e.kind) ||
        (['Reopened', 'New issue'].includes(e.kind) && e.detail === 'Available')) &&
      (!saved ||
        data.issues.some((i) => i.repo === e.repo && i.num === e.num && i.saved) ||
        data.closed.some((i) => i.repo === e.repo && i.num === e.num)),
  )
  return (
    <>
      <div className="row wrap">
        <div className="tabs">
          {['All activity', 'New opportunities'].map((x, n) => (
            <button key={x} onClick={() => set(!!n)} className={only === !!n ? 'selected' : ''}>
              {x}
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={saved} onChange={() => setSaved(!saved)} />
          Watchlist only
        </label>
      </div>
      <section className="panel feed">
        {rows.map((e) => {
          const i = data.issues.find((x) => x.repo === e.repo && x.num === e.num)
          return (
            <div className="event" key={e.id}>
              <Brand repo={e.repo} size={26} />
              <div>
                <div className="meta">
                  {e.repo} #{e.num} · {fmt(e.at)}
                </div>
                <h3>
                  {i ? (
                    <button onClick={() => detail(i)}>{e.title}</button>
                  ) : (
                    <External href={link(e.repo, data.demo ? undefined : e.num)}>{e.title}</External>
                  )}
                </h3>
                <span>
                  {e.kind} · {e.detail}
                </span>
              </div>
            </div>
          )
        })}
        {!rows.length && <p>No matching events yet. New changes appear here after a scan.</p>}
      </section>
    </>
  )
}
