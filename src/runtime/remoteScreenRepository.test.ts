import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument, ScreenError } from '../utils/boardDocuments.ts'
import type { ScreenErrorReason } from '../utils/boardDocuments.ts'
import { createRemoteScreenRepository } from './remoteScreenRepository.ts'
import { ScreenInUseError } from './screenRepository.ts'
import { createMockScreenServer } from './testing/mockScreenServer.ts'

const SCREENS_URL = 'http://localhost/api/screens/'
const screen = (screenId: string, title = screenId) =>
  createBoardDocument({ meta: { screenId, title } })

const connect = (fetchImpl: typeof fetch) =>
  createRemoteScreenRepository({ url: SCREENS_URL, fetchImpl })
const respond = (status: number, body: string) => connect(async () => new Response(body, { status }))

const failsWith = (reason: ScreenErrorReason, message: RegExp) => (error: unknown) => {
  assert.ok(error instanceof ScreenError)
  assert.equal(error.reason, reason)
  assert.match(error.message, message)
  return true
}

test('screens are created, listed, read and saved', async () => {
  const repository = connect(createMockScreenServer().handle)
  assert.deepEqual(await repository.list(), [])
  // 标识中的斜杠等字符不能改变请求的地址。
  const id = '泵房/1?x=1'
  const { updatedAt } = await repository.create(screen(id, '泵房'))
  assert.deepEqual(await repository.list(), [
    { screenId: id, title: '泵房', nodeCount: 0, error: '', revision: 1, updatedAt },
  ])
  assert.deepEqual((await repository.read(id)).document, screen(id, '泵房'))
  assert.equal((await repository.save(screen(id, '新'), 1)).revision, 2)
  assert.equal((await repository.read(id)).document.meta.title, '新')
})

test('existing ids, newer versions and deleted screens are told apart', async () => {
  const repository = connect(createMockScreenServer().handle)
  await repository.create(screen('a'))
  await assert.rejects(repository.create(screen('a')), failsWith('exists', /已被其他画面使用/))
  await repository.save(screen('a'), 1)
  await assert.rejects(repository.save(screen('a'), 1), failsWith('conflict', /已被修改/))
  await assert.rejects(repository.remove('a', 1), failsWith('conflict', /已被修改/))
  await assert.rejects(repository.read('b'), failsWith('missing', /未找到画面 b/))
  await assert.rejects(repository.save(screen('b'), 1), failsWith('missing', /已被删除/))
})

test('a screen in use is deleted only when forced', async () => {
  const repository = connect(createMockScreenServer().handle)
  await repository.create(screen('a'))
  const main = screen('main', '总览')
  main.nodes = [
    {
      ...{ id: 'f', name: 'f', component: 'arc-iframe', x: 0, y: 0 },
      properties: { visible: true },
      events: [
        {
          id: 'e',
          trigger: 'click',
          enabled: true,
          steps: [{ id: 's', type: 'navigate-screen', enabled: true, targetScreenId: 'a' }],
        },
      ],
    },
  ]
  await repository.create(main)
  await assert.rejects(repository.remove('a', 1), (error) => {
    assert.ok(error instanceof ScreenInUseError)
    assert.deepEqual(error.usedBy, [{ screenId: 'main', title: '总览' }])
    return true
  })
  await repository.remove('a', 1, { force: true })
  assert.deepEqual((await repository.list()).map((item) => item.screenId), ['main'])
  // 已经删除时算成功。
  await repository.remove('a', 1)
})

test('failures that may recover are distinguished from refusals', async () => {
  const offline = connect(() => Promise.reject(new TypeError('Failed to fetch')))
  await assert.rejects(offline.read('a'), failsWith('unavailable', /无法访问服务器/))
  for (const status of [408, 429, 500, 503]) {
    await assert.rejects(respond(status, '<html>').read('a'), failsWith('unavailable', /HTTP/))
  }
  await assert.rejects(
    respond(403, '{"message":"没有权限"}').save(screen('a'), 1),
    failsWith('rejected', /^没有权限$/),
  )
  await assert.rejects(respond(413, '').save(screen('a'), 1), failsWith('rejected', /画面过大/))
})

test('a server that does not answer is reported after the time limit', async () => {
  const repository = createRemoteScreenRepository({
    url: SCREENS_URL,
    timeoutMs: 10,
    fetchImpl: (_url, init) =>
      new Promise((_, reject) => {
        // AbortSignal.timeout 的计时器不会让进程保持运行。
        const keepAlive = setTimeout(() => {}, 1000)
        init!.signal!.addEventListener('abort', () => {
          clearTimeout(keepAlive)
          reject(init!.signal!.reason)
        })
      }),
  })
  await assert.rejects(repository.list(), failsWith('unavailable', /没有响应/))
})

test('answers that are not from the screen api are never treated as empty or saved', async () => {
  const page = respond(200, '<!doctype html>')
  await assert.rejects(page.list(), failsWith('rejected', /检查接口地址/))
  await assert.rejects(respond(200, '{}').list(), failsWith('rejected', /无法识别/))
  await assert.rejects(respond(404, '').list(), failsWith('rejected', /没有找到画面接口/))
  // Response 只能读取一次，每次重新创建。
  await assert.rejects(
    respond(200, '<!doctype html>').save(screen('a'), 1),
    failsWith('rejected', /检查接口地址/),
  )
  await assert.rejects(
    respond(200, '{"document":{"nodes":[]}}').read('a'),
    failsWith('rejected', /无法识别/),
  )
  await assert.rejects(
    respond(200, '{"revision":1,"document":{"version":99,"nodes":[]}}').read('a'),
    failsWith('unreadable', /版本/),
  )
})

test('ids that would point to another address are refused', async () => {
  const requested: string[] = []
  const repository = connect(async (url) => {
    requested.push(String(url))
    return new Response(null, { status: 204 })
  })
  await assert.rejects(repository.remove('..', 1), failsWith('rejected', /无效/))
  await assert.rejects(repository.create(screen('.')), failsWith('rejected', /无效/))
  assert.deepEqual(requested, [])
})
