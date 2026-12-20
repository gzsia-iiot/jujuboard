import test from 'node:test'
import assert from 'node:assert/strict'

import { createTagSnapshot } from './tagSnapshot.ts'

test('createTagSnapshot fills missing fields and rejects entries without a tag id', () => {
  assert.deepEqual(createTagSnapshot({ tagId: ' tag-1 ', value: 42, sequence: 7 }), {
    tagId: 'tag-1',
    value: 42,
    quality: 'good',
    timestamp: '',
    sourceTimestamp: '',
    connectionState: 'idle',
    error: '',
    sequence: 7,
  })
  assert.equal(createTagSnapshot({ value: 1 }), null)
})

test('createTagSnapshot never treats an unknown quality as good', () => {
  const getQuality = (quality) => createTagSnapshot({ tagId: 't', value: 1, quality }).quality
  for (const quality of [undefined, null, '', 'good', ' GOOD ']) {
    assert.equal(getQuality(quality), 'good', String(quality))
  }
  assert.equal(getQuality('Bad'), 'bad')
  for (const quality of ['uncertain', 0, 192, false, '0', 'stale', 'not-connected', {}]) {
    assert.equal(getQuality(quality), 'uncertain', String(quality))
  }
})
