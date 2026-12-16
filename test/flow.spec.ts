import { test, expect } from '@playwright/test'
import { type AddressInfo } from 'node:net'
import express from 'express'
import { Store } from '../server/store.js'
import { Github } from '../server/github.js'
import { createApp } from '../server/app.js'

// Full browser → API → database → worker test. Only GitHub is replaced.
test('fixture organization scan, new competing PR and isolated watchlist', async ({ page }) => {
  const db = new Store(':memory:'),
    demo = new Store(':memory:')
  let competing = false
  const repo = 'fixture/project',
    url = 'https://github.com/' + repo
  const http: typeof fetch = async (input) => {
    const u = new URL(String(input)),
      path = u.pathname.replace('/repos/' + repo, '')
    const now = new Date().toISOString()
    const json = (data: unknown) => Response.json(data)
    if (path === '/orgs/fixture/repos') return json([{ full_name: repo }, { full_name: 'fixture/exclude' }])
    if (path === '') return json({ language: 'TypeScript', default_branch: 'main', pushed_at: now })
    if (path === '/issues' && u.searchParams.get('state') !== 'closed')
      return json([
        {
          number: 9,
          title: 'Fixture router regression',
          body: 'Steps to reproduce: open router.ts.',
          user: { login: 'example' },
          state: 'open',
          comments: 1,
          assignees: [],
          created_at: now,
          updated_at: now,
          html_url: url + '/issues/9',
        },
      ])
    if (path === '/issues/9/comments')
      return json([
        {
          user: { login: 'sample' },
          body: 'Can I work on this?',
          created_at: now,
          html_url: url + '/issues/9#issuecomment-1',
        },
      ])
    if (path === '/pulls' && u.searchParams.get('state') === 'open' && competing)
      return json([
        { number: 12, title: 'Fixes #9', state: 'open', updated_at: now, html_url: url + '/pull/12' },
      ])
    if (path === '/git/trees/main')
      return json({ tree: [{ type: 'blob', size: 123, path: 'src/router.ts' }] })
    if (path === '/contents/src/router.ts')
      return json({
        type: 'file',
        content: Buffer.from('export function createRouter(){}').toString('base64'),
      })
    return json([])
  }
  const { app, scanner } = createApp(db, demo, new Github(db, '', http))
  app.use(express.static('dist/web'))
  const server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const interval = setInterval(() => scanner.tick(), 100)
  try {
    await page.goto('http://127.0.0.1:' + (server.address() as AddressInfo).port)
    await page.getByRole('button', { name: 'Scan now' }).click()
    await page.getByRole('textbox').fill('https://github.com/fixture')
    await page.getByText('Find repositories').click()
    await page.getByText('fixture/exclude').click()
    await page.getByText('Add and scan').click()
    const card = page.locator('article').first()
    await expect(card).toContainText('Fixture router regression', { timeout: 8000 })
    await expect(page.locator('.sourceList .source')).toHaveCount(1)
    await expect(card).toContainText('1 interested')
    await card.getByLabel('Add to watchlist').click()
    await expect(card.getByLabel('Remove from watchlist')).toBeVisible()
    await card.getByRole('heading').click()
    await expect(page.getByRole('link', { name: '@sample' })).toHaveAttribute(
      'href',
      url + '/issues/9#issuecomment-1',
    )
    await page.getByText('Investigation', { exact: true }).click()
    await page.getByText('Inspect source').click()
    await expect(page.getByRole('dialog')).toContainText('createRouter')
    await page.keyboard.press('Escape')
    competing = true
    await page.getByRole('button', { name: 'Scan now' }).click()
    await expect(page.locator('article')).toHaveCount(0, { timeout: 8000 })
    await page.locator('nav').getByText('Watchlist').click()
    await expect(card).toContainText('Open PR')
    await card.getByRole('heading').click()
    await expect(page.getByRole('link', { name: /Fixes #9/ })).toHaveAttribute('href', url + '/pull/12')
    expect(db.feed()[0].detail).toContain('Available → Open PR')
  } finally {
    clearInterval(interval)
    server.close()
    db.db.close()
    demo.db.close()
  }
})
