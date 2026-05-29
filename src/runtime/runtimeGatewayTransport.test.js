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
