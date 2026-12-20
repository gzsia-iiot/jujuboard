import test from 'node:test'
import assert from 'node:assert/strict'

import { formatTime } from './formatTime.ts'

test('only times of other days include the date', () => {
  const now = new Date(2026, 11, 20, 18, 0)
  assert.equal(formatTime(new Date(2026, 11, 20, 9, 5).toISOString(), now), '09:05')
  assert.equal(formatTime(new Date(2026, 11, 19, 14, 30).toISOString(), now), '12 月 19 日 14:30')
  assert.equal(formatTime('', now), '')
})
