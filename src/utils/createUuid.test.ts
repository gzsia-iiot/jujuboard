import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createUuid } from './createUuid.ts'

test('ids are valid and unique without crypto.randomUUID', (t) => {
  // 用 http 加 IP 地址访问时，浏览器不提供 randomUUID。
  const original = crypto.randomUUID
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: undefined })
  t.after(() => Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: original }))

  const ids = Array.from({ length: 1000 }, createUuid)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) {
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  }
})

test('no source file calls crypto.randomUUID directly', () => {
  const root = new URL('../', import.meta.url)
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
    (file) => /\.(ts|js|vue)$/.test(file) && !/\.test\./.test(file),
  )
  assert.ok(files.length > 50)
  const callers = files.filter((file) =>
    readFileSync(new URL(file.replaceAll('\\', '/'), root), 'utf8').includes('randomUUID('),
  )
  assert.deepEqual(callers, [])
})
