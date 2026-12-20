import test from 'node:test'
import assert from 'node:assert/strict'

import { isSameJson } from './isSameJson.ts'

test('field order is ignored, values, types and array order are not', () => {
  assert.equal(isSameJson({ a: 1, b: [{ c: null }] }, { b: [{ c: null }], a: 1 }), true)
  for (const [left, right] of [
    [{ a: 1 }, { a: '1' }],
    [{ a: 1 }, { a: 1, b: 2 }],
    [{ a: undefined }, { b: undefined }],
    [[1, 2], [2, 1]],
    [[], {}],
    [{}, null],
  ]) {
    assert.equal(isSameJson(left, right), false)
  }
})
