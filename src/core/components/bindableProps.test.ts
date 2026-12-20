import test from 'node:test'
import assert from 'node:assert/strict'
import { getComponentDefinition } from './registry.ts'

const getBindablePropsForComponent = (component: string) =>
  getComponentDefinition(component)?.bindableProps ?? []

test('arc-tags exposes its value and colors for variable binding', () => {
  assert.deepEqual(getBindablePropsForComponent('arc-tags'), [
    {
      key: 'value',
      label: '变量值',
      valueType: 'text',
      fallbackValue: '--',
    },
    { key: 'fill', label: '文字颜色', valueType: 'color' },
    { key: 'backgroundFill', label: '背景颜色', valueType: 'color' },
  ])
})

test('status light, button, and numeric input expose snapshot-compatible value bindings', () => {
  assert.deepEqual(getBindablePropsForComponent('arc-status-light'), [
    {
      key: 'value',
      label: '状态值',
      valueType: 'boolean',
      fallbackValue: false,
    },
  ])

  assert.deepEqual(getBindablePropsForComponent('arc-button'), [
    {
      key: 'value',
      label: '状态值',
      valueType: 'boolean',
      fallbackValue: false,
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
