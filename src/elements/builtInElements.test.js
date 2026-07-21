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

test('pipeline exposes flow state and speed bindings', () => {
  const props = getBindablePropsForComponent('arc-pipeline')

  assert.ok(props.some((item) => item.key === 'flowEnabled' && item.valueType === 'boolean'))
  assert.ok(props.some((item) => item.key === 'flowSpeed' && item.valueType === 'number'))
})

test('custom image exposes image url binding', () => {
  const props = getBindablePropsForComponent('arc-custom-image')

  assert.ok(props.some((item) => item.key === 'imageUrl' && item.valueType === 'text'))
  assert.ok(props.some((item) => item.key === 'width' && item.valueType === 'number'))
})
