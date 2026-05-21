import test from 'node:test'
import assert from 'node:assert/strict'

import { normalizeDataBindings, resolveNodeBindings } from './propertyBindings.js'

test('normalizeDataBindings converts legacy object binding to rule array', () => {
  const bindings = normalizeDataBindings({
    variableKey: 'demo.temperature',
    fallbackValue: '--',
  })

  assert.deepEqual(bindings, [
    {
      id: 'binding-value',
      property: 'value',
      variableId: 'demo.temperature',
      fallbackValue: '--',
      enabled: true,
      valueType: 'text',
    },
  ])
})

test('normalizeDataBindings keeps placeholder array bindings without variableId', () => {
  const bindings = normalizeDataBindings([
    {
      id: 'binding-width',
      property: 'width',
      variableId: '',
      fallbackValue: '',
      enabled: true,
      valueType: 'number',
    },
  ])

  assert.deepEqual(bindings, [
    {
      id: 'binding-width',
      property: 'width',
      variableId: '',
      fallbackValue: '',
      enabled: true,
      valueType: 'number',
    },
  ])
})

test('resolveNodeBindings applies array rules to matching properties', () => {
  const resolvedNode = resolveNodeBindings(
    {
      component: 'konva-rect',
      width: 120,
      fill: '#111111',
      dataBinding: [
        {
          id: 'binding-width',
          property: 'width',
          variableId: 'demo.width',
          fallbackValue: 200,
          enabled: true,
          valueType: 'number',
        },
        {
          id: 'binding-fill',
          property: 'fill',
          variableId: 'demo.fill',
          fallbackValue: '#ff0000',
          enabled: true,
          valueType: 'color',
        },
      ],
    },
    {
      'demo.width': '320',
      'demo.fill': '#00ff00',
    },
  )

  assert.equal(resolvedNode.width, 320)
  assert.equal(resolvedNode.fill, '#00ff00')
  assert.deepEqual(resolvedNode.dataBinding, [
    {
      id: 'binding-width',
      property: 'width',
      variableId: 'demo.width',
      fallbackValue: 200,
      enabled: true,
      valueType: 'number',
    },
    {
      id: 'binding-fill',
      property: 'fill',
      variableId: 'demo.fill',
      fallbackValue: '#ff0000',
      enabled: true,
      valueType: 'color',
    },
  ])
})
