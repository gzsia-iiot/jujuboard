import test from 'node:test'
import assert from 'node:assert/strict'

import { normalizeDataBindings } from './propertyBindings.js'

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

test('normalizeDataBindings drops invalid rules and repeated properties', () => {
  const rules = [
    null,
    { tagId: 'a' },
    { property: 'width', tagId: 'a' },
    { property: 'width', tagId: 'b' },
  ]
  assert.deepEqual(normalizeDataBindings(rules).map(({ tagId }) => tagId), ['a'])
  assert.deepEqual(normalizeDataBindings(undefined), [])
  assert.deepEqual(normalizeDataBindings({ tagId: 'a' }), [])
})
