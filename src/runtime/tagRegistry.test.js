import test from 'node:test'
import assert from 'node:assert/strict'

import { createTagRegistry, normalizeTagDefinitions } from './tagRegistry.js'

test('normalizeTagDefinitions keeps unique tags and normalizes defaults', () => {
  const tags = normalizeTagDefinitions({
    items: [
      { id: 'tag-1', name: '液位', dataType: 'float', access: 'readwrite' },
      { id: 'tag-1', name: 'duplicate' },
      { tagId: 'tag-2' },
    ],
  })

  assert.deepEqual(tags, [
    {
      id: 'tag-1',
      name: '液位',
      path: '',
      dataType: 'float',
      unit: '',
      access: 'readwrite',
      description: '',
      sourceId: '',
      address: '',
    },
    {
      id: 'tag-2',
      name: 'tag-2',
      path: '',
      dataType: 'text',
      unit: '',
      access: 'read',
      description: '',
      sourceId: '',
      address: '',
    },
  ])
})

test('createTagRegistry replaces and looks up tags by tagId', () => {
  const registry = createTagRegistry([{ id: 'tag-1', name: '液位' }])

  assert.equal(registry.has('tag-1'), true)
  assert.deepEqual(registry.getTagIds(), ['tag-1'])

  registry.replaceAll([{ id: 'tag-2', name: '压力' }])

  assert.equal(registry.has('tag-1'), false)
  assert.deepEqual(registry.getById('tag-2'), {
    id: 'tag-2',
    name: '压力',
    path: '',
    dataType: 'text',
    unit: '',
    access: 'read',
    description: '',
    sourceId: '',
    address: '',
  })
})
