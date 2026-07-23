import test from 'node:test'
import assert from 'node:assert/strict'

import { createRuntimeGatewayTransport } from './runtimeGatewayTransport.js'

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
