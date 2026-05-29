import test from 'node:test'
import assert from 'node:assert/strict'

import { createTagRuntime } from './tagRuntime.js'

test('createTagRuntime stores normalized snapshots by tagId', () => {
  const runtime = createTagRuntime()

  runtime.setConnectionState('connected')
  runtime.setSnapshot({
    tagId: 'tag-1',
    value: 42,
    quality: 'good',
    timestamp: '2026-05-28T11:30:00.000Z',
    sourceTimestamp: '2026-05-28T11:29:59.000Z',
    sequence: 7,
  })

  assert.equal(runtime.getConnectionState(), 'connected')
  assert.deepEqual(runtime.getSnapshot('tag-1'), {
    tagId: 'tag-1',
    value: 42,
    quality: 'good',
    timestamp: '2026-05-28T11:30:00.000Z',
    sourceTimestamp: '2026-05-28T11:29:59.000Z',
    connectionState: 'idle',
    error: '',
    sequence: 7,
  })
})

test('createTagRuntime clears snapshots and resets connection state', () => {
  const runtime = createTagRuntime()

  runtime.setConnectionState('connected')
  runtime.setSnapshots([
    { tagId: 'tag-1', value: 1 },
    { tagId: 'tag-2', value: 2 },
  ])

  assert.deepEqual(Object.keys(runtime.getAllSnapshots()).sort(), ['tag-1', 'tag-2'])

  runtime.clearSnapshot('tag-1')
  assert.equal(runtime.getSnapshot('tag-1'), null)

  runtime.clearAll()
  assert.equal(runtime.getConnectionState(), 'idle')
  assert.deepEqual(runtime.getAllSnapshots(), {})
})
