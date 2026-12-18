import { link, profile, type Raw, type Metric, type Note } from '../shared/model.js'
import { Store } from '../server/store.js'

// Fictional examples. Never send these rows to GitHub or the live database.
const sources = [
  [
    'vercel/next.js',
    'TypeScript',
    'packages/next/src/client/router.ts',
    'test/hydration.test.ts',
    'packages/next/src/server/route-params.ts',
  ],
  [
    'microsoft/vscode',
    'TypeScript',
    'src/vs/editor/cursor.ts',
    'src/vs/editor/format.ts',
    'src/test/format.test.ts',
  ],
  [
    'tailwindlabs/tailwindcss',
    'CSS',
    'packages/tailwindcss/src/utilities.ts',
    'src/utilities.test.ts',
    'docs/classes.md',
  ],
  [
    'facebook/react',
    'JavaScript',
    'packages/react/src/ReactHooks.js',
    'packages/react-dom/src/events.js',
    'src/hooks.test.js',
  ],
  [
    'vitejs/vite',
    'TypeScript',
    'packages/vite/src/node/server.ts',
    'packages/vite/src/node/plugins/css.ts',
    'playground/hmr/tests/hmr.spec.ts',
  ],
  ['fastapi/fastapi', 'Python', 'fastapi/routing.py', 'fastapi/params.py', 'tests/test_routing.py'],
]
const examples: [number, number, string, string, number, number, string?][] = [
  [0, 78214, 'Fix hydration mismatch with dynamic route parameters', 'bug,priority: high', 2, 8],
  [1, 245631, 'Preserve cursor position after format on save', 'bug,editor', 4, 5],
  [2, 17149, 'Improve error messages for invalid utility classes', 'enhancement,good first issue', 6, 5],
  [3, 32498, 'Add a warning for invalid useEffect cleanup functions', 'enhancement,hooks', 8, 3],
  [4, 19576, 'Fix CSS modules not updating during HMR', 'bug,regression', 10, 6, 'request'],
  [5, 13278, 'Document custom validation for query parameters', 'documentation', 16, 3],
  [0, 78209, 'Avoid duplicate requests during router prefetch', 'performance', 25, 5, 'sparse'],
  [4, 19428, 'Add regression tests for server middleware', 'testing', 33, 3, 'request'],
  [3, 32114, 'Clarify the behavior of nested suspense boundaries', 'documentation', 41, 2, 'sparse'],
  [1, 244890, 'Improve keyboard navigation in the terminal', 'accessibility', 54, 4, 'request'],
  [5, 12817, 'Refactor dependency injection for nested routes', 'refactor,architecture', 72, 4, 'sparse'],
  [2, 16836, 'Support container queries in arbitrary variants', 'enhancement', 96, 1, 'withdraw'],
  [5, 12761, 'Improve response model performance for large payloads', 'performance', 144, 1, 'sparse'],
  [0, 77325, 'Handle missing locale in server redirects', 'bug', 201, 2, 'request'],
  [3, 31280, 'Expose additional debug information in development', 'feature', 520, 0, 'sparse'],
  [4, 18965, 'Implement environment API for custom runtimes', 'feature', 24, 7, 'active'],
  [0, 75901, 'Fix stale image cache after revalidation', 'bug', 46, 5, 'assigned'],
  [2, 16243, 'Support nested theme variables', 'feature', 80, 8, 'pr'],
  [3, 31986, 'Fix stale refs when switching tabs', 'bug', 28, 5, 'claimed'],
  [1, 238734, 'Add lightbulb actions for inline suggestions', 'enhancement', 91, 2, 'blocked'],
  [4, 18206, 'Handle asset imports in web workers', 'bug', 3250, 1, 'claimed'],
  [5, 12671, 'Add websocket disconnect test coverage', 'testing', 142, 1, 'needs'],
  [2, 15441, 'Update examples for dynamic colors', 'documentation', 5200, 0, 'sparse'],
  [0, 75099, 'Fix broken documentation links', 'documentation', 182, 1, 'resolved'],
]
export function seed(db: Store) {
  if (db.repos().length) return
  const at = (h: number) => new Date(Date.now() - 3600000 * h).toISOString()
  const metric = (value: number, n: number): Metric => ({
    value,
    n,
    confidence: n >= 20 ? 'High' : n >= 5 ? 'Medium' : 'Low',
  })
  for (const [i, [id, language, ...paths]] of sources.entries()) {
    const p = profile(language)
    Object.assign(p, {
      pushed: at(1 + i),
      paths,
      response: metric([5, 12, 9, 20, 18, 32][i], 16 + i),
      review: metric(18 + i * 7, 5),
      merge: metric(55 + i * 9, 24),
      acceptance: metric(60 + i * 5, 20),
      ignored: metric(20, 5),
      guides: [
        { url: link(id), line: 'Example policy · Discuss large changes before opening a pull request.' },
      ],
    })
    db.add(id, p)
    db.run('UPDATE repos SET last=? WHERE id=?', at(0.05), id)
  }
  examples.forEach(([i, num, title, tags, h, reactions, mode], idx) => {
    const [repo, , file] = sources[i],
      url = link(repo),
      p = db.profile(repo)
    const note = (text: string, by = 'sample-contributor', maintainer = false): Note => ({
      text,
      by,
      at: at(h),
      url,
      maintainer,
    })
    const texts: Record<string, string> = {
      active: 'I am working on this and have pushed a first draft.',
      request: 'Can I work on this?',
      claimed: 'I will take this.',
      blocked: 'Blocked by #218.',
      needs: 'Can you provide a minimal example?',
      resolved: 'Already fixed in the latest release.',
      withdraw: 'I am no longer working on this.',
    }
    const notes =
      mode === 'sparse'
        ? []
        : [
            note(
              'Confirmed the scope. A focused change with a regression test would help.',
              'sample-maintainer',
              true,
            ),
          ]
    if (mode && texts[mode])
      notes.push(
        note(
          texts[mode],
          mode === 'needs' || mode === 'resolved' ? 'sample-maintainer' : 'sample-contributor',
          mode === 'needs' || mode === 'resolved',
        ),
      )
    const descriptions = [
      'Steps to reproduce: Open a dynamic route, change the route parameter and reload. The initial HTML disagrees with the client. Expected behavior: The first client render should match the server.',
      'Steps to reproduce: Place the cursor in a nested block, enable format on save and save the file. The cursor jumps to the end. Expected behavior: Retain the logical position.',
      'Passing an unknown utility to @apply currently gives a generic message. Acceptance criteria: Include the invalid class name and a suggestion when a close match exists.',
      'When a cleanup returns an unsupported value, it is difficult to locate the offending effect. Acceptance criteria: Point to the component in development mode.',
    ]
    const body =
      mode === 'sparse'
        ? title + '. More details needed.'
        : (descriptions[idx] ||
            title +
              '. Acceptance criteria: Cover the reported case with a focused test and preserve the documented behavior.') +
          '\nRelated file: ' +
          file
    const raw: Raw = {
      repo,
      num,
      title,
      labels: tags.split(','),
      body,
      by: 'sample-author',
      notes,
      reactions,
      created: at(h + 96 + idx * 18),
      updated: at(h),
      assignees: mode === 'assigned' ? ['sample-dev'] : [],
      missing: [],
      pulls:
        mode === 'pr'
          ? [{ title: 'Example implementation', num: 16279, state: 'open', at: at(h), url, by: 'sample-dev' }]
          : [],
    }
    db.put(raw, p, true)
    if ([1, 4, 6, 9, 11].includes(idx))
      db.mark(repo, num, { saved: true, stage: [6, 11].includes(idx) ? 'investigating' : 'none' })
    if (idx < 12)
      db.emit(
        raw,
        ['New issue', 'New opportunity', 'Maintainer replied', 'Unassigned'][idx % 4],
        'Available',
        at(12 - idx),
      )
  })
  db.set('history', [
    [9, 5, 2, 1],
    [11, 7, 3, 1],
    [10, 6, 3, 2],
    [14, 6, 5, 2],
    [13, 8, 4, 1],
    [15, 9, 5, 2],
    [18, 9, 4, 3],
    [16, 8, 4, 2],
    [16, 10, 6, 3],
    [20, 12, 5, 4],
    [19, 11, 6, 3],
    [20, 10, 5, 3],
    [21, 13, 7, 4],
    [23, 12, 6, 4],
    [21, 14, 7, 4],
  ])
  db.record()
}
