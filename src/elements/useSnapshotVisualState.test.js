import test from 'node:test'
import assert from 'node:assert/strict'

import {
  acquireSharedClock,
  releaseSharedClock,
  sharedClockNow,
} from './useSnapshotVisualState.js'

const installWindowMock = () => {
  const intervals = new Map()
  let nextId = 1

  const windowMock = {
    setInterval: (callback, ms) => {
      const id = nextId
      nextId += 1
      intervals.set(id, { callback, ms })
      return id
    },
    clearInterval: (id) => {
      intervals.delete(id)
    },
  }

  globalThis.window = windowMock
  return intervals
}

const uninstallWindowMock = () => {
  delete globalThis.window
}

test('shared clock reuses a single interval across consumers', () => {
  const intervals = installWindowMock()

  try {
    acquireSharedClock()
    acquireSharedClock()
    acquireSharedClock()

    assert.equal(intervals.size, 1)
    assert.equal([...intervals.values()][0].ms, 1000)

    releaseSharedClock()
    releaseSharedClock()
    assert.equal(intervals.size, 1)

    releaseSharedClock()
    assert.equal(intervals.size, 0)
  } finally {
    uninstallWindowMock()
  }
})

test('shared clock tick advances sharedClockNow', () => {
  const intervals = installWindowMock()

  try {
    acquireSharedClock()

    const before = sharedClockNow.value
    const { callback } = [...intervals.values()][0]
    callback()

    assert.ok(sharedClockNow.value >= before)

    releaseSharedClock()
  } finally {
    uninstallWindowMock()
  }
})
