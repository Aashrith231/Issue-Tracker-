import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { Store } from '../server/store.js'
import { createApp } from '../server/app.js'

test('network listener refuses an unprotected deployment', () => {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    env: { ...process.env, HOST: '0.0.0.0', PORT: '0', APP_PASSWORD: '' },
    encoding: 'utf8',
    timeout: 10000,
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Set APP_PASSWORD/)
})

test('health is public and workspace access requires the configured password', async () => {
  const password = randomBytes(24).toString('hex')
  const previous = process.env.APP_PASSWORD
  process.env.APP_PASSWORD = password
  const db = new Store(':memory:')
  const { app } = createApp(db)
  if (previous === undefined) delete process.env.APP_PASSWORD
  else process.env.APP_PASSWORD = previous
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const url = 'http://127.0.0.1:' + address.port
    const login = (value: string) => ({
      Authorization: 'Basic ' + Buffer.from('issueradar:' + value).toString('base64'),
    })
    assert.equal((await fetch(url + '/api/health')).status, 200)
    for (const path of ['/', '/api/state', '/api/state?demo=1']) {
      const response = await fetch(url + path)
      assert.equal(response.status, 401)
      assert.match(response.headers.get('www-authenticate') || '', /^Basic /)
    }
    assert.equal((await fetch(url + '/api/scan', { method: 'POST', headers: login('wrong') })).status, 401)
    const response = await fetch(url + '/api/state', { headers: login(password) })
    assert.equal(response.status, 200)
    assert.ok(!(await response.text()).includes(password))
  } finally {
    server.close()
    db.db.close()
  }
})
