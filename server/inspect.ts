import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { link, type Inspection, type Raw, type Profile } from '../shared/model.js'
import { relevant, words } from './analyze.js'
import { Github, source } from './github.js'
const exec = promisify(execFile)
export function symbols(text: string, title: string) {
  const terms = words(title)
  const matches = [
    ...text.matchAll(
      /(?:^|\s)(?:def|fn|func|function|class|interface|const|type|struct|enum|trait)\s+([A-Za-z_$][\w$]*)/gm,
    ),
  ]
  return [...new Set(matches.map((x) => x[1]))]
    .sort(
      (a, b) =>
        Number(terms.some((t) => b.toLowerCase().includes(t))) -
        Number(terms.some((t) => a.toLowerCase().includes(t))),
    )
    .slice(0, 10)
}
export async function inspect(gh: Github, r: Raw, p: Profile, local: boolean) {
  const repo = source(r.repo),
    report: Inspection = { files: [], frameworks: [], warnings: [] }
  const temp = local ? await mkdtemp(join(tmpdir(), 'issueradar-')) : ''
  const git = async (args: string[]) =>
    (
      await exec('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'protocol.file.allow=never', ...args], {
        cwd: temp,
        windowsHide: true,
        timeout: 90000,
        maxBuffer: 8000000,
        env: {
          ...process.env,
          GITHUB_TOKEN: '',
          APP_PASSWORD: '',
          WEBHOOK_URL: '',
          GIT_TERMINAL_PROMPT: '0',
          GIT_CONFIG_NOSYSTEM: '1',
          GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
        },
      })
    ).stdout
  try {
    let paths = p.paths
    if (local) {
      await git([
        'clone',
        '--bare',
        '--depth=1',
        '--single-branch',
        '--no-tags',
        '--',
        link(repo) + '.git',
        'repo.git',
      ])
      paths = (await git(['--git-dir=repo.git', 'ls-tree', '-r', '--name-only', '-z', 'HEAD'])).split('\0')
    }
    const read = async (path: string) => {
      if (local) return git(['--git-dir=repo.git', 'show', 'HEAD:' + path])
      const file = await gh.request(
        '/repos/' + repo + '/contents/' + path.split('/').map(encodeURIComponent).join('/'),
      )
      if (!file.content || file.type !== 'file') throw Error()
      return Buffer.from(file.content, 'base64').toString()
    }
    const candidates = relevant(
      paths.filter((x) => /\.(?:[jt]sx?|vue|svelte|go|java|cs|cpp|c|rb|rs|py|php|md|mdx|css)$/i.test(x)),
      (x) => x,
      r.title,
      r.body,
      local ? 12 : 4,
    )
    for (const path of candidates) {
      try {
        const text = await read(path)
        report.files.push({
          path,
          symbols: symbols(text, r.title),
          url:
            link(repo) +
            '/blob/' +
            encodeURIComponent(p.branch) +
            '/' +
            path.split('/').map(encodeURIComponent).join('/'),
          source: local ? 'Local clone' : 'GitHub contents',
        })
      } catch {
        report.warnings.push('Could not verify ' + path)
      }
    }
    for (const manifest of ['package.json', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod']
      .filter((x) => paths.includes(x))
      .slice(0, 2)) {
      try {
        const text = await read(manifest)
        report.frameworks.push(
          ...[
            'React',
            'Vue',
            'Angular',
            'Svelte',
            'Next',
            'Astro',
            'Vite',
            'Jest',
            'Vitest',
            'FastAPI',
            'Django',
            'Flask',
            'Pytest',
            'Tokio',
            'Axum',
            'Gin',
          ].filter((x) => new RegExp('\\b' + x + '\\b', 'i').test(text)),
        )
      } catch {
        report.warnings.push('Could not read ' + manifest)
      }
    }
    return report
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true })
  }
}
