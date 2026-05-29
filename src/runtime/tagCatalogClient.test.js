import test from 'node:test'
import assert from 'node:assert/strict'

import { createTagCatalogClient } from './tagCatalogClient.js'

test('fetchTags normalizes tag catalog payload from backend response', async () => {
  const client = createTagCatalogClient({
    url: '/api/tags',
    fetchImpl: async (url) => {
      assert.equal(url, '/api/tags')

      return {
        ok: true,
        json: async () => ({
          tags: [{ id: 'tag-1', name: '液位', dataType: 'float' }],
        }),
      }
    },
  })

  const tags = await client.fetchTags()

  assert.deepEqual(tags, [
    {
      id: 'tag-1',
      name: '液位',
      path: '',
      dataType: 'float',
      unit: '',
      access: 'read',
      description: '',
      sourceId: '',
      address: '',
    },
  ])
})

test('fetchTags throws when backend request fails', async () => {
  const client = createTagCatalogClient({
    url: '/api/tags',
    fetchImpl: async () => ({
      ok: false,
      status: 500,
      json: async () => ({}),
    }),
  })

  await assert.rejects(() => client.fetchTags(), /tag catalog request failed: 500/)
})
