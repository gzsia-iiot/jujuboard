import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createButtonCommandPayload,
  resolveButtonCommandValue,
  shouldSwallowButtonNodeClick,
} from './buttonCommand.js'

test('resolveButtonCommandValue toggles boolean-like values by default', () => {
  assert.equal(resolveButtonCommandValue({ currentValue: true }), false)
  assert.equal(resolveButtonCommandValue({ currentValue: 'true' }), false)
  assert.equal(resolveButtonCommandValue({ currentValue: 0 }), true)
})

test('resolveButtonCommandValue supports explicit set modes', () => {
  assert.equal(
    resolveButtonCommandValue({ currentValue: false, commandValueMode: 'set-true' }),
    true,
  )
  assert.equal(
    resolveButtonCommandValue({ currentValue: true, commandValueMode: 'set-false' }),
    false,
  )
})

test('createButtonCommandPayload uses configured key and preserves tagId', () => {
  assert.deepEqual(
    createButtonCommandPayload({
      currentValue: false,
      commandValueMode: 'toggle',
      commandValueKey: 'running',
      tagId: 'pump.start',
    }),
    {
      running: true,
      tagId: 'pump.start',
    },
  )
})

test('shouldSwallowButtonNodeClick defaults to swallowing node click actions for active direct commands', () => {
  assert.equal(shouldSwallowButtonNodeClick({ directCommandEnabled: true }), true)
  assert.equal(
    shouldSwallowButtonNodeClick({
      directCommandEnabled: true,
      swallowNodeClickAction: false,
    }),
    false,
  )
  assert.equal(shouldSwallowButtonNodeClick({ directCommandEnabled: false }), false)
})
