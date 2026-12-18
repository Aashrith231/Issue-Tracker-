import { IssueTitle } from './ui.js'
import { useState } from 'react'
import {
  AlertTriangle,
  BookOpen,
  Code2,
  FileCode2,
  GitPullRequest,
  MessageSquareText,
  Radio,
  Search,
} from 'lucide-react'
import {
  link,
  names,
  type BrowseSnapshot,
  type Inspection,
  type Issue,
  type Snapshot,
  type Weights,
} from '../shared/model.js'
import { Badges, Brand, Dialog, External, fmt, Score, api } from './ui.js'
import { Actions, type MarkIssue } from './explorer.js'
export function Guidance({ r }: { r: Pick<BrowseSnapshot['repos'][number], 'guides' | 'warnings'> }) {
  return (
    <>
      <h3>Contribution guidelines</h3>
      {!r.guides.length ? (
        <p>No guidelines retrieved. Check the repository before contributing.</p>
      ) : (
        r.guides.map((g, n) => (
          <div className="guide" key={n}>
            {/AI\b|LLM|copilot|do not|must|assign|claim|permission/i.test(g.line) ? (
              <AlertTriangle />
            ) : (
              <BookOpen />
            )}
            <External href={g.url}>{g.line}</External>
          </div>
        ))
      )}
      {r.warnings.map((s, n) => (
        <p key={n} className="warn">
          {s}
        </p>
      ))}
    </>
  )
}
export function Detail({
  i,
  data,
  owner,
  close,
  mark,
}: {
  i: Issue
  data: BrowseSnapshot
  owner?: Pick<Snapshot, 'settings' | 'clone'>
  close: () => void
  mark?: MarkIssue
}) {
  const [tab, setTab] = useState(0),
    [result, set] = useState<Inspection>(),
    [busy, setBusy] = useState(false),
    [err, error] = useState('')
  const r = data.repos.find((r) => r.id === i.repo)!,
    weights = owner?.settings.weights,
    total = weights ? Object.values(weights).reduce((a, b) => a + b) : 0
  async function inspect(local: boolean) {
    setBusy(true)
    error('')
    try {
      set(await api<Inspection>('inspect', { repo: i.repo, num: i.num, local }))
    } catch (e) {
      error(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog drawer title="Issue details" close={close}>
      <div className="pad">
        <div className="detailTitle">
          <Score value={i.score} />
          <div>
            <div className="meta">
              <Brand repo={i.repo} />
              {i.repo} #{i.num}
            </div>
            <h2>
              <IssueTitle title={i.title} />
            </h2>
          </div>
          {mark && <Actions i={i} mark={mark} />}
        </div>
        <Badges i={i} />
        <div className="row wrap">
          <span>
            {i.type} · {i.language} · Updated {fmt(i.updated)}
          </span>
          <External href={link(i.repo, i.num)}>View on GitHub</External>
        </div>
        <div className="tabs">
          {['Evidence', 'Score', 'Investigation', 'Guidelines'].map((s, n) => (
            <button key={s} className={n === tab ? 'selected' : ''} onClick={() => setTab(n)}>
              {s}
            </button>
          ))}
        </div>
        {tab === 0 && (
          <>
            <div className="notice">
              <Radio />
              {i.summary}
            </div>
            <p>
              {i.confidence} confidence · {i.reasons.competition} {i.attention && 'High public attention.'}
            </p>
            {i.missing.length > 0 && <div className="warning">Missing data · {i.missing.join(', ')}</div>}
            <div className="metrics">
              {[
                ['Interest', i.interested.length],
                ['Active claims', i.active.length],
                ['Competition', i.competition + '/100'],
                ['Last claim', i.lastClaim ? fmt(i.lastClaim) : 'None'],
              ].map(([k, v]) => (
                <div key={k}>
                  {k}
                  <b>{v}</b>
                </div>
              ))}
            </div>
            {i.assignees.length > 0 && <p>Assigned to {i.assignees.join(', ')}</p>}
            {i.approved.length > 0 && <p>Maintainer approval for {i.approved.join(', ')}</p>}
            <h3>Public signals</h3>
            {i.pulls.map((pr) => (
              <div className="signal" key={pr.url}>
                <GitPullRequest />
                <div>
                  <External href={pr.url}>
                    {pr.title} #{pr.num}
                  </External>
                  <p>
                    {pr.state} · {pr.by} · {fmt(pr.at)}
                  </p>
                </div>
              </div>
            ))}
            {i.evidence.map((e, n) => (
              <div className="signal" key={n}>
                <MessageSquareText />
                <div>
                  <div>
                    <b>{e.kind}</b> · <External href={e.url}>@{e.by}</External> · {fmt(e.at)}
                  </div>
                  <p>{e.text}</p>
                </div>
              </div>
            ))}
            {!i.evidence.length && !i.pulls.length && (
              <p>No claim or linked implementation detected in the available evidence.</p>
            )}
            <h3>Issue description</h3>
            <div className="prose">{i.body || 'No description supplied.'}</div>
            <p>Only public activity is visible. Verify the latest discussion before starting.</p>
          </>
        )}
        {tab === 1 && (
          <>
            <p>
              The weighted score measures opportunity on a 100-point scale. It does not predict acceptance.
              Difficulty is separate.
            </p>
            {(Object.keys(names) as (keyof Weights)[]).map((k) => (
              <div className="factor" key={k}>
                <div className="row">
                  <b>{names[k]}</b>
                  <span>
                    {i.values[k]}/100{weights && ' × ' + Math.round((100 * weights[k]) / total) + '%'}
                  </span>
                </div>
                <progress value={i.values[k]} max={100} />
                <p>{i.reasons[k]}</p>
              </div>
            ))}
          </>
        )}
        {tab === 2 && (
          <>
            <h3>Investigation roadmap</h3>
            <ol>
              <li>Review the guidelines and confirm the issue is reproducible on {r.branch}.</li>
              <li>
                {i.body.match(/(?:steps? to reproduce|reproduction)[^\n]{0,400}/i)?.[0] ||
                  'Build a minimal example from the description. Ask for missing inputs and expected behavior.'}
              </li>
              <li>Trace the relevant code paths, then look for a focused test that demonstrates the gap.</li>
              <li>Check related merged changes and confirm scope with maintainers.</li>
            </ol>
            <p>
              Inferred scope · {i.difficulty} · {i.concepts.join(', ')}
            </p>
            <p>
              {i.substantial ? 'Substantial' : 'Introductory'} contribution ·{' '}
              {i.gsoc.join(' · ') || 'No specific GSoC signals found.'}
            </p>
            <h3>Possible files and tests</h3>
            <p>Path matches are inferred. Source inspection verifies declarations, not their relevance.</p>
            {i.files.map((f) => (
              <div className="guide" key={f}>
                <FileCode2 />
                <External
                  href={
                    link(i.repo) +
                    '/blob/' +
                    encodeURIComponent(r.branch) +
                    '/' +
                    f.split('/').map(encodeURIComponent).join('/')
                  }
                >
                  {f}
                </External>
              </div>
            ))}
            {!i.files.length && <p>No matching paths found.</p>}
            {owner && (
              <div className="row wrap">
                <button disabled={busy} className="outline" onClick={() => inspect(false)}>
                  <Search />
                  {busy ? 'Inspecting…' : 'Inspect source'}
                </button>
                {owner.clone && (
                  <button className="outline" disabled={busy} onClick={() => inspect(true)}>
                    <Code2 />
                    Inspect shallow clone
                  </button>
                )}
              </div>
            )}
            {err && <p className="warn">{err}</p>}
            {result && (
              <>
                {result.files.map((f) => (
                  <div className="factor" key={f.path}>
                    <External href={f.url}>{f.path}</External>
                    <p>
                      {f.source} · {f.symbols.join(', ') || 'No declarations recognized'}
                    </p>
                  </div>
                ))}
                <p>Manifest matches · {result.frameworks.join(', ') || 'None'}</p>
                {result.warnings.map((x) => (
                  <p key={x}>{x}</p>
                ))}
              </>
            )}
            <h3>Similar merged changes</h3>
            {i.similar.map((pr) => (
              <p key={pr.url}>
                <External href={pr.url}>{pr.title}</External>
              </p>
            ))}
            {!i.similar.length && <p>No title matches in the sampled pull requests.</p>}
          </>
        )}
        {tab === 3 && <Guidance r={r} />}
      </div>
    </Dialog>
  )
}
