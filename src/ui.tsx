import { useEffect, useRef, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Check,
  CircleDashed,
  CloudOff,
  GitPullRequest,
  Signal,
  Users,
  UserRoundCheck,
  X,
  Lock,
  Clock3,
  MessageCircleQuestion,
  Activity,
  CircleCheck,
  BarChart3,
} from 'lucide-react'
import { age, type Issue, type Status } from '../shared/model.js'
export const fmt = (at: string) => {
  if (!at) return 'Never'
  const d = age(at)
  return d >= 365
    ? Math.floor(d / 365) + 'y ago'
    : d >= 1
      ? Math.floor(d) + 'd ago'
      : d >= 1 / 24
        ? Math.floor(d * 24) + 'h ago'
        : d >= 1 / 1440
          ? Math.floor(d * 1440) + 'm ago'
          : 'Just now'
}
export const level = (v: number) => (v < 25 ? 'Low' : v < 55 ? 'Medium' : 'High')
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
export function Brand({ repo, size = 20 }: { repo: string; size?: number }) {
  const [owner, name] = repo.split('/')
  const style = { width: size, height: size, flexShrink: 0 }
  if (owner === 'facebook')
    return (
      <svg style={style} viewBox="-12 -12 24 24" fill="none" stroke="#09bce5" strokeWidth="1.3">
        {[0, 60, 120].map((a) => (
          <ellipse key={a} rx="10.9" ry="4.3" transform={'rotate(' + a + ')'} />
        ))}
        <circle r="2.1" fill="#09bce5" stroke="none" />
      </svg>
    )
  if (name === 'next.js')
    return (
      <svg style={style} viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="12" fill="#101114" />
        <path d="M7.2 17V7.4L18 21M16.5 7v8" stroke="white" strokeWidth="1.8" fill="none" />
      </svg>
    )
  if (name === 'vscode')
    return (
      <svg style={style} viewBox="0 0 24 24">
        <path fill="#0877bb" d="M17 1 2 15.5 0 18l3.5 3L22 7Z" />
        <path fill="#189bea" d="M17 23 0 6l3.5-3L22 17Z" />
        <path fill="#23aaf3" d="m17 1 6 2.5v17L17 23Z" />
      </svg>
    )
  if (name === 'tailwindcss')
    return (
      <svg style={style} viewBox="0 0 24 24">
        <path
          fill="#13b9d9"
          d="M12 4.8q-4.8 0-6 4.8c1.2-1.6 2.6-2.2 4.2-1.8C12.3 8.3 13.2 12 18 12q4.8 0 6-4.8C22.8 8.8 21.4 9.4 19.8 9 17.7 8.5 16.8 4.8 12 4.8ZM6 12q-4.8 0-6 4.8c1.2-1.6 2.6-2.2 4.2-1.8C6.3 15.5 7.2 19.2 12 19.2q4.8 0 6-4.8c-1.2 1.6-2.6 2.2-4.2 1.8C11.7 15.7 10.8 12 6 12Z"
        />
      </svg>
    )
  if (name === 'vite')
    return (
      <svg style={style} viewBox="0 0 24 24">
        <path fill="#9658fd" d="M0 3 12 5 24 3 12 24Z" />
        <path fill="#49c8ff" d="M0 3 12 5 10 20Z" />
        <path fill="#ffcf14" d="M11 1 19 0 15 8 18 7 9 21 11 12 7 13Z" />
      </svg>
    )
  if (name === 'fastapi')
    return (
      <svg style={style} viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="12" fill="#049b89" />
        <path d="M14 2 5 14h6l-1 8 9-12h-6Z" fill="white" />
      </svg>
    )
  return (
    <span className="avatar" style={style}>
      {owner.charAt(0).toUpperCase()}
    </span>
  )
}
export function Score({ value }: { value: number }) {
  return (
    <div
      className={'score ' + (value >= 85 ? 'green' : value >= 70 ? 'blue' : 'amber')}
      aria-label={'Opportunity score ' + value}
    >
      <svg viewBox="0 0 64 64">
        <circle cx="32" cy="32" r="28" />
        <circle
          cx="32"
          cy="32"
          r="28"
          stroke="currentColor"
          strokeDasharray={value * 1.7593 + ' 176'}
          strokeLinecap="round"
          transform="rotate(-90 32 32)"
        />
      </svg>
      <b>{value}</b>
    </div>
  )
}
export function Badges({ i }: { i: Issue }) {
  const icons: Record<Status, typeof Check> = {
    Available: CircleCheck,
    'Open PR': GitPullRequest,
    Assigned: UserRoundCheck,
    Blocked: Lock,
    'In progress': Activity,
    Claimed: Users,
    Stale: Clock3,
    Unknown: CloudOff,
    'Needs clarification': MessageCircleQuestion,
    'Possibly abandoned': CircleDashed,
    Resolved: Check,
  }
  const Icon = icons[i.status],
    competition = level(i.competition)
  return (
    <div className="badges">
      <span className={'tag ' + (i.recommended ? 'green' : 'amber')}>
        <Icon />
        {i.status}
      </span>
      <span className={'tag ' + (competition === 'Low' ? 'blue' : 'amber')}>
        <Users />
        {competition} competition
      </span>
      <span
        className={'tag ' + (i.difficulty === 'Easy' ? 'teal' : i.difficulty === 'Medium' ? 'amber' : 'rose')}
      >
        <Signal />
        {i.difficulty}
      </span>
    </div>
  )
}
export function External({
  href,
  children,
  className = '',
}: {
  href: string
  children?: ReactNode
  className?: string
}) {
  if (!/^https:\/\/github\.com\//i.test(href)) return <>{children}</>
  return (
    <a
      className={className}
      target="_blank"
      rel="noreferrer"
      href={href}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
      <ArrowUpRight size={15} />
    </a>
  )
}
export function Dialog({
  title,
  close,
  children,
  drawer = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  drawer?: boolean
}) {
  const el = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = el.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={el}
      className={drawer ? 'drawer' : ''}
      onCancel={close}
      onClick={(e) => {
        if (e.target === el.current) close()
      }}
      aria-label={title}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}
export function Spark({ values, index }: { values: number[]; index: number }) {
  if (values.length < 2) return <BarChart3 className="muted" />
  const max = Math.max(...values),
    min = Math.min(...values)
  const points = values.map((v, n) => [
    (n * 110) / (values.length - 1),
    32 - ((v - min) * 26) / Math.max(max - min, 1),
  ])
  let path = 'M' + points[0].join(' ')
  points.slice(1).forEach(([x, y], j) => {
    const [px, py] = points[j],
      dx = (x - px) * 0.45
    path += ' C' + (px + dx) + ' ' + py + ' ' + (x - dx) + ' ' + y + ' ' + x + ' ' + y
  })
  const id = 'spark-' + index
  return (
    <svg
      className="spark"
      viewBox="0 0 112 42"
      preserveAspectRatio="none"
      role="img"
      aria-label={'Recent snapshots: ' + values.join(', ')}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".23" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + ' L110 42 L0 42Z'} fill={'url(#' + id + ')'} />
      <path
        d={path}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
export async function api<T>(path: string, demo: boolean, data?: unknown): Promise<T> {
  const res = await fetch(
    '/api/' + path + '?demo=' + Number(demo),
    data
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
      : {},
  )
  if (!res.ok) throw new Error((await res.json()).error || 'Request failed')
  return res.json()
}
