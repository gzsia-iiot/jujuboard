import test from 'node:test'
import assert from 'node:assert/strict'
import { getBindablePropsForComponent } from './builtInElements.js'

test('arc-tags only exposes value for variable binding', () => {
  assert.deepEqual(getBindablePropsForComponent('arc-tags'), [
    {
      key: 'value',
      label: '变量值',
      valueType: 'text',
    },
  ])
})
