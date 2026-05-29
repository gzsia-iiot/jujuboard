import test from 'node:test'
import assert from 'node:assert/strict'

import { resolveSnapshotVisualState } from './snapshotVisualState.js'

test('resolveSnapshotVisualState marks offline snapshots first', () => {
  const state = resolveSnapshotVisualState({
    snapshot: {
      connectionState: 'disconnected',
      quality: 'good',
      timestamp: '2026-05-29T10:00:00.000Z',
    },
    now: Date.parse('2026-05-29T10:00:10.000Z'),
  })

  assert.equal(state.isOffline, true)
  assert.equal(state.statusLabel, '离线')
})

test('resolveSnapshotVisualState marks stale snapshots when timestamp exceeds threshold', () => {
  const state = resolveSnapshotVisualState({
    snapshot: {
      connectionState: 'connected',
      quality: 'good',
      timestamp: '2026-05-29T10:00:00.000Z',
    },
    staleMs: 5000,
    now: Date.parse('2026-05-29T10:00:08.000Z'),
  })

  assert.equal(state.isStale, true)
  assert.equal(state.statusLabel, '陈旧值')
})

test('resolveSnapshotVisualState keeps bad quality visible even when connected', () => {
  const state = resolveSnapshotVisualState({
    snapshot: {
      connectionState: 'connected',
      quality: 'bad',
      timestamp: '2026-05-29T10:00:00.000Z',
    },
    staleMs: 5000,
    now: Date.parse('2026-05-29T10:00:03.000Z'),
  })

  assert.equal(state.isBadQuality, true)
  assert.equal(state.statusLabel, '坏质量')
})
