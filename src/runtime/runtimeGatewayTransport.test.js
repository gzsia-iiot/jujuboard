import test from 'node:test'
import assert from 'node:assert/strict'

import { createRuntimeGatewayTransport } from './runtimeGatewayTransport.ts'

test('createRuntimeGatewayTransport polls snapshots for subscribed tagIds', async () => {
  const receivedSnapshots = []
  const transport = createRuntimeGatewayTransport({
    url: 'https://example.com/runtime',
    fetchImpl: async (url) => {
      const requestUrl = new URL(url)
      assert.equal(requestUrl.searchParams.get('tagIds'), 'tag-1,tag-2')

      return {
        ok: true,
        json: async () => ({
          snapshots: [
            { tagId: 'tag-1', value: 12, quality: 'good' },
            { tagId: 'tag-2', value: 24, quality: 'good' },
          ],
        }),
      }
    },
  })

  transport.onSnapshots((snapshots) => {
    receivedSnapshots.push(...snapshots)
  })

  await transport.subscribe(['tag-1', 'tag-2'])
  await transport.connect()

  assert.equal(transport.getConnectionState(), 'connected')
  assert.deepEqual(
    receivedSnapshots.map((snapshot) => ({ tagId: snapshot.tagId, value: snapshot.value })),
    [
      { tagId: 'tag-1', value: 12 },
      { tagId: 'tag-2', value: 24 },
    ],
  )

  transport.disconnect()
})

test('createRuntimeGatewayTransport becomes disabled when url is missing', async () => {
  const transport = createRuntimeGatewayTransport()

  const state = await transport.connect()

  assert.equal(state, 'disabled')
  assert.equal(transport.getConnectionState(), 'disabled')
})

test('createRuntimeGatewayTransport splits large tag sets into chunked requests', async () => {
  const requestedChunks = []
  const receivedSnapshots = []
  const tagIds = Array.from({ length: 450 }, (_, index) => `tag-${index}`)

  const transport = createRuntimeGatewayTransport({
    url: 'https://example.com/runtime',
    fetchImpl: async (url) => {
      const requestTagIds = new URL(url).searchParams.get('tagIds').split(',')
      requestedChunks.push(requestTagIds.length)

      return {
        ok: true,
        json: async () => ({ snapshots: [{ tagId: requestTagIds[0], value: 1 }] }),
      }
    },
  })

  transport.onSnapshots((snapshots) => {
    receivedSnapshots.push(...snapshots)
  })

  await transport.subscribe(tagIds)
  await transport.connect()

  assert.deepEqual(requestedChunks, [200, 200, 50])
  assert.equal(receivedSnapshots.length, 3)

  transport.disconnect()
})

test('createRuntimeGatewayTransport skips overlapping polls', async () => {
  let fetchCalls = 0
  let releaseFetch
  const fetchBarrier = new Promise((resolve) => {
    releaseFetch = resolve
  })

  const transport = createRuntimeGatewayTransport({
    url: 'https://example.com/runtime',
    fetchImpl: async () => {
      fetchCalls += 1
      await fetchBarrier
      return { ok: true, json: async () => ({ snapshots: [] }) }
    },
  })

  await transport.subscribe(['tag-1'])

  const firstPoll = transport.pollOnce()
  const secondPoll = await transport.pollOnce()

  releaseFetch()
  await firstPoll

  assert.equal(fetchCalls, 1)
  assert.deepEqual(secondPoll, [])

  transport.disconnect()
})

test('createRuntimeGatewayTransport backs off exponentially after failures', async () => {
  const scheduledDelays = []
  const scheduledCallbacks = []

  globalThis.window = {
    setTimeout: (callback, ms) => {
      scheduledDelays.push(ms)
      scheduledCallbacks.push(callback)
      return scheduledCallbacks.length
    },
    clearTimeout: () => {},
  }

  try {
    const transport = createRuntimeGatewayTransport({
      url: 'https://example.com/runtime',
      pollIntervalMs: 1000,
      fetchImpl: async () => {
        throw new Error('network down')
      },
    })
    transport.onError(() => {})

    await transport.subscribe(['tag-1'])
    await transport.connect()

    // connect 内的首轮已失败一次，下一次调度间隔应翻倍。
    assert.deepEqual(scheduledDelays, [2000])

    await scheduledCallbacks[0]()
    assert.deepEqual(scheduledDelays, [2000, 4000])

    transport.disconnect()
  } finally {
    delete globalThis.window
  }
})

const okResponse = (tagIds) => ({
  ok: true,
  json: async () => tagIds.map((tagId) => ({ tagId, value: 1 })),
})

test('createRuntimeGatewayTransport reports unreachable backend and recovers', async () => {
  let failing = false
  const states = []
  const transport = createRuntimeGatewayTransport({
    url: 'https://example.com/runtime',
    fetchImpl: async () => {
      if (failing) throw new Error('network down')
      return okResponse(['tag-1'])
    },
  })
  transport.onConnectionStateChange((state) => states.push(state))
  await transport.subscribe(['tag-1'])
  await transport.connect()

  failing = true
  await transport.pollOnce()
  await transport.pollOnce()
  assert.equal(transport.getConnectionState(), 'disconnected')

  failing = false
  await transport.pollOnce()
  assert.deepEqual(states, ['connected', 'disconnected', 'connected'])
  transport.disconnect()
})

test('createRuntimeGatewayTransport marks disconnected before delivering partial results', async () => {
  const order = []
  const transport = createRuntimeGatewayTransport({
    url: 'https://example.com/runtime',
    fetchImpl: async (url) => {
      const tagIds = new URL(url).searchParams.get('tagIds').split(',')
      if (tagIds.includes('tag-200')) throw new Error('chunk failed')
      return okResponse(['tag-0'])
    },
  })
  transport.onConnectionStateChange((state) => order.push(state))
  transport.onSnapshots(() => order.push('snapshots'))
  await transport.subscribe(Array.from({ length: 201 }, (_, index) => `tag-${index}`))
  await transport.connect()

  assert.deepEqual(order, ['connected', 'disconnected', 'snapshots'])
  transport.disconnect()
})

test('createRuntimeGatewayTransport treats a hanging request as disconnected', async () => {
  const transport = createRuntimeGatewayTransport({
    url: 'https://example.com/runtime',
    requestTimeoutMs: 5,
    fetchImpl: () => new Promise(() => {}),
  })
  await transport.subscribe(['tag-1'])
  await transport.connect()

  assert.equal(transport.getConnectionState(), 'disconnected')
  transport.disconnect()
})

test('createRuntimeGatewayTransport drops results that arrive after disconnect', async () => {
  let release
  const received = []
  const transport = createRuntimeGatewayTransport({
    url: 'https://example.com/runtime',
    fetchImpl: () => new Promise((resolve) => {
      release = () => resolve(okResponse(['tag-1']))
    }),
  })
  transport.onSnapshots((snapshots) => received.push(...snapshots))
  await transport.subscribe(['tag-1'])
  const connecting = transport.connect()
  transport.disconnect()
  release()
  await connecting

  assert.equal(received.length, 0)
  assert.equal(transport.getConnectionState(), 'disconnected')
})

test('polling explains why no data arrives and clears the reason after recovery', async () => {
  const json = (body) => async () => ({ ok: true, json: async () => body })
  const html = async () => ({ ok: true, json: async () => JSON.parse('<html>') })
  const cases = [
    [json({ msg: 'ok' }), '快照接口返回的格式不正确'],
    [json(null), '快照接口返回的格式不正确'],
    [json([{ id: 'tag-1', value: 1 }, null]), '快照接口返回的格式不正确'],
    [html, '快照接口返回的格式不正确'],
    [async () => ({ ok: false, status: 500 }), '快照接口返回错误，状态码 500'],
    [async () => { throw new TypeError('Failed to fetch') }, '无法访问快照接口'],
    [() => new Promise(() => {}), '快照接口超过 0.02 秒没有响应'],
  ]
  let respond = json([])
  const problems = []
  const transport = createRuntimeGatewayTransport({
    url: 'https://example.com/runtime',
    requestTimeoutMs: 20,
    fetchImpl: (...args) => respond(...args),
  })
  transport.onProblemChange((problem) => problems.push(problem))
  await transport.subscribe(['tag-1'])
  await transport.connect()
  // 空数组只表示暂时没有数据。
  assert.deepEqual(problems, [])

  for (const [response, expected] of cases) {
    respond = response
    await transport.pollOnce()
    await transport.pollOnce()
    assert.deepEqual(problems.splice(0), [expected])
    assert.equal(transport.getConnectionState(), 'disconnected')

    respond = json([{ tagId: 'tag-1', value: 1 }])
    await transport.pollOnce()
    assert.deepEqual(problems.splice(0), [''])
    assert.equal(transport.getConnectionState(), 'connected')
  }
  transport.disconnect()
})
