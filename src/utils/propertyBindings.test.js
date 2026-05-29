import test from 'node:test'
import assert from 'node:assert/strict'

import { normalizeDataBindings, resolveNodeBindings } from './propertyBindings.js'

test('normalizeDataBindings converts object binding to rule array', () => {
  const bindings = normalizeDataBindings({
    tagId: 'demo.temperature',
    fallbackValue: '--',
  })

  assert.deepEqual(bindings, [
    {
      id: 'binding-value',
      property: 'value',
      tagId: 'demo.temperature',
      fallbackValue: '--',
      enabled: true,
      valueType: 'text',
    },
  ])
})

test('normalizeDataBindings keeps placeholder array bindings without tagId', () => {
  const bindings = normalizeDataBindings([
    {
      id: 'binding-width',
      property: 'width',
      tagId: '',
      fallbackValue: '',
      enabled: true,
      valueType: 'number',
    },
  ])

  assert.deepEqual(bindings, [
    {
      id: 'binding-width',
      property: 'width',
      tagId: '',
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
          tagId: 'demo.width',
          fallbackValue: 200,
          enabled: true,
          valueType: 'number',
        },
        {
          id: 'binding-fill',
          property: 'fill',
          tagId: 'demo.fill',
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
  assert.deepEqual(resolvedNode.bindingSnapshots, {})
  assert.deepEqual(resolvedNode.dataBinding, [
    {
      id: 'binding-width',
      property: 'width',
      tagId: 'demo.width',
      fallbackValue: 200,
      enabled: true,
      valueType: 'number',
    },
    {
      id: 'binding-fill',
      property: 'fill',
      tagId: 'demo.fill',
      fallbackValue: '#ff0000',
      enabled: true,
      valueType: 'color',
    },
  ])
})

test('resolveNodeBindings keeps snapshot metadata available for components', () => {
  const resolvedNode = resolveNodeBindings(
    {
      component: 'arc-tags',
      text: '{value}',
      dataBinding: [
        {
          id: 'binding-value',
          property: 'value',
          tagId: 'demo.temperature',
          fallbackValue: '--',
          enabled: true,
          valueType: 'text',
        },
      ],
    },
    {
      'demo.temperature': {
        tagId: 'demo.temperature',
        value: 63.4,
        quality: 'bad',
        connectionState: 'connected',
        timestamp: '2026-05-29T08:00:00.000Z',
        sourceTimestamp: '2026-05-29T07:59:59.000Z',
        error: 'sensor fault',
        sequence: 42,
      },
    },
  )

  assert.equal(resolvedNode.bindingValues.value, '63.4')
  assert.deepEqual(resolvedNode.bindingSnapshots.value, {
    tagId: 'demo.temperature',
    value: 63.4,
    quality: 'bad',
    timestamp: '2026-05-29T08:00:00.000Z',
    sourceTimestamp: '2026-05-29T07:59:59.000Z',
    connectionState: 'connected',
    error: 'sensor fault',
    sequence: 42,
  })
})
