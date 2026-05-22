import test from 'node:test'
import assert from 'node:assert/strict'
import { reactive } from 'vue'

import { cloneNodeSnapshot } from './cloneNodeSnapshot.js'

test('cloneNodeSnapshot clones reactive node records without keeping proxy identity', () => {
  const source = reactive({
    id: 'node-1',
    x: 120,
    y: 80,
    properties: {
      visible: true,
    },
  })

  const clone = cloneNodeSnapshot(source)

  assert.notEqual(clone, source)
  assert.deepEqual(clone, {
    id: 'node-1',
    x: 120,
    y: 80,
    properties: {
      visible: true,
    },
  })

  clone.properties.visible = false
  assert.equal(source.properties.visible, true)
})
