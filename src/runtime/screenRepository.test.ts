import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument, ScreenError } from '../utils/boardDocuments.ts'
import type { ScreenErrorReason } from '../utils/boardDocuments.ts'
import { createLocalScreenRepository, LOCAL_SCREENS_KEY } from './screenRepository.ts'

const screen = (screenId: string, title = screenId) =>
  createBoardDocument({ meta: { screenId, title } })

const setup = (t: test.TestContext, text?: string) => {
  const items = new Map<string, string>(text === undefined ? [] : [[LOCAL_SCREENS_KEY, text]])
  const storage = {
    quotaExceeded: false,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (storage.quotaExceeded) throw new Error('QuotaExceededError')
      items.set(key, value)
    },
    removeItem: (key: string) => items.delete(key),
  }
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: storage },
  })
  t.after(() => Reflect.deleteProperty(globalThis, 'window'))
  return { items, storage, repository: createLocalScreenRepository() }
}

const failsWith = (reason: ScreenErrorReason, message: RegExp) => (error: unknown) => {
  assert.ok(error instanceof ScreenError)
  assert.equal(error.reason, reason)
  assert.match(error.message, message)
  return true
}

test('a saved screen can be read back and is listed', async (t) => {
  const { repository } = setup(t)
  assert.deepEqual(await repository.list(), [])
  const { updatedAt } = await repository.create(screen('a', '总览'))
  assert.deepEqual(await repository.read('a'), {
    document: screen('a', '总览'),
    revision: 1,
    updatedAt,
  })
  assert.deepEqual(await repository.list(), [
    { screenId: 'a', title: '总览', nodeCount: 0, error: '', revision: 1, updatedAt },
  ])
})

test('a missing screen is distinguished from one that cannot be read', async (t) => {
  const { repository } = setup(t, JSON.stringify({ future: { version: 99, nodes: [] } }))
  await assert.rejects(repository.read('typo'), failsWith('missing', /未找到画面 typo/))
  await assert.rejects(repository.read('toString'), failsWith('missing', /未找到/))
  await assert.rejects(repository.read('future'), failsWith('unreadable', /版本/))
})

test('an unreadable screen does not affect the others and is kept by later saves', async (t) => {
  const future = { version: 99, meta: { title: '乙' }, nodes: [{ id: 'x' }] }
  const { repository, items } = setup(t, JSON.stringify({ a: screen('a'), b: future }))
  const [first, second] = await repository.list()
  assert.equal(first!.error, '')
  assert.equal(second!.title, '乙')
  assert.match(second!.error, /版本/)

  await repository.save(screen('a', '新'), 0)
  assert.deepEqual(JSON.parse(items.get(LOCAL_SCREENS_KEY)!).b, future)
})

test('failed saves are reported and keep the previous version', async (t) => {
  const { repository, storage } = setup(t)
  await repository.create(screen('a', '旧'))
  storage.quotaExceeded = true
  await assert.rejects(repository.save(screen('a', '新'), 1), failsWith('storage', /空间不足/))
  assert.equal((await repository.read('a')).document.meta.title, '旧')
})

test('storage refused by the browser is reported', async (t) => {
  const { repository, storage } = setup(t)
  storage.getItem = () => {
    throw new Error('SecurityError')
  }
  await assert.rejects(repository.list(), failsWith('storage', /禁止/))
})

test('corrupted data is never overwritten until it has been backed up', async (t) => {
  const { repository, items, storage } = setup(t, '{broken')
  const isCorrupted = failsWith('corrupted', /无法读取/)
  await assert.rejects(repository.list(), isCorrupted)
  await assert.rejects(repository.read('a'), isCorrupted)
  await assert.rejects(repository.save(screen('a'), 0), isCorrupted)
  assert.equal(items.get(LOCAL_SCREENS_KEY), '{broken')

  storage.quotaExceeded = true
  await assert.rejects(repository.setAsideCorrupted!(), failsWith('storage', /原始数据未改动/))
  assert.equal(items.get(LOCAL_SCREENS_KEY), '{broken')

  storage.quotaExceeded = false
  const backup = await repository.setAsideCorrupted!()
  assert.equal(items.get(backup), '{broken')
  assert.deepEqual(await repository.list(), [])
})

test('creating refuses an id in use', async (t) => {
  const { repository } = setup(t)
  await repository.create(screen('a', '旧'))
  await assert.rejects(repository.create(screen('a')), failsWith('exists', /已被其他画面使用/))
  assert.equal((await repository.read('a')).document.meta.title, '旧')
})

test('saving checks the version that was read', async (t) => {
  const { repository } = setup(t)
  await repository.create(screen('a'))
  assert.equal((await repository.save(screen('a', '甲'), 1)).revision, 2)
  await assert.rejects(repository.save(screen('a', '乙'), 1), failsWith('conflict', /已被修改/))
  assert.equal((await repository.read('a')).document.meta.title, '甲')
  await assert.rejects(repository.save(screen('b'), 1), failsWith('missing', /已被删除/))
})

test('the storage key decides the id so saving cannot replace another screen', async (t) => {
  const { repository } = setup(t, JSON.stringify({ copy: screen('a') }))
  assert.equal((await repository.read('copy')).document.meta.screenId, 'copy')
})

test('a reused id continues the numbering of the deleted screen', async (t) => {
  const { repository } = setup(t)
  await repository.create(screen('a'))
  await repository.save(screen('a', '旧'), 1)
  await repository.remove('a', 2)
  await assert.rejects(repository.read('a'), failsWith('missing', /未找到/))
  await assert.rejects(repository.save(screen('a'), 2), failsWith('missing', /已被删除/))
  assert.deepEqual(await repository.list(), [])
  // 已经删除时算成功。
  await repository.remove('a', 2)

  assert.equal((await repository.create(screen('a', '新'))).revision, 3)
  await assert.rejects(repository.save(screen('a', '旧'), 2), failsWith('conflict', /已被修改/))
})

test('an unreadable screen can be deleted and does not block deleting others', async (t) => {
  const { repository } = setup(t, JSON.stringify({ a: screen('a'), b: { version: 99, nodes: [] } }))
  await repository.remove('a', 0)
  await repository.remove('b', 0)
  assert.deepEqual(await repository.list(), [])
})
