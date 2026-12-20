import test from 'node:test'
import assert from 'node:assert/strict'

import { resolveSnapshotVisualState } from './snapshotVisualState.ts'

test('resolveSnapshotVisualState marks offline snapshots first', () => {
  const state = resolveSnapshotVisualState({
    snapshot: {
      connectionState: 'disconnected',
      quality: 'good',
      timestamp: '2026-05-29T10:00:00.000Z',
    },
  })

  assert.equal(state.isOffline, true)
  assert.equal(state.statusLabel, '离线')
})

test('resolveSnapshotVisualState keeps bad quality visible even when connected', () => {
  const state = resolveSnapshotVisualState({
    snapshot: {
      connectionState: 'connected',
      quality: 'bad',
      timestamp: '2026-05-29T10:00:00.000Z',
    },
  })

  assert.equal(state.isBadQuality, true)
  assert.equal(state.statusLabel, '坏质量')
})

test('resolveSnapshotVisualState treats reconnecting as offline', () => {
  assert.equal(
    resolveSnapshotVisualState({ snapshot: { connectionState: 'connecting' } }).isOffline,
    true,
  )
})

test('resolveSnapshotVisualState does not judge data by its age', () => {
  const snapshot = {
    connectionState: 'connected',
    quality: 'good',
    value: 1,
    timestamp: '2000-01-01T00:00:00.000Z',
  }
  assert.equal(resolveSnapshotVisualState({ snapshot }).statusLabel, '')
})
