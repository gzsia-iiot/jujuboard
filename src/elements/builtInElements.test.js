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

test('status light, button, and numeric input expose snapshot-compatible value bindings', () => {
  assert.deepEqual(getBindablePropsForComponent('arc-status-light'), [
    {
      key: 'value',
      label: '状态值',
      valueType: 'boolean',
    },
  ])

  assert.deepEqual(getBindablePropsForComponent('arc-button'), [
    {
      key: 'value',
      label: '状态值',
      valueType: 'boolean',
    },
  ])

  assert.deepEqual(getBindablePropsForComponent('arc-numeric-input'), [
    {
      key: 'value',
      label: '数值',
      valueType: 'number',
    },
  ])
})
