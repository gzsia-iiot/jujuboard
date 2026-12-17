import test from 'node:test'
import assert from 'node:assert/strict'

import { compileExpression } from './evaluateExpression.ts'

test('expression evaluates arithmetic with multiple tag dependencies', () => {
  const compiled = compileExpression('${pump_01.voltage} * ${pump_01.current} / 1000')
  const values: Record<string, number> = { 'pump_01.voltage': 220, 'pump_01.current': 10 }

  assert.deepEqual(compiled.deps, ['pump_01.voltage', 'pump_01.current'])
  assert.equal(compiled.evaluate((tagId) => values[tagId]), 2.2)
})

test('expression supports parentheses, comparisons and logical operators', () => {
  const compiled = compileExpression('!(${a} >= 10) || (${b} === true && ${c} < 0)')

  assert.equal(compiled.evaluate((tagId) => ({ a: 5, b: true, c: -1 })[tagId]), true)
  assert.equal(compiled.evaluate((tagId) => ({ a: 20, b: true, c: 1 })[tagId]), false)
})

test('expression short-circuits logical branches', () => {
  const compiled = compileExpression('${a} && ${missing} > 0')

  const result = compiled.evaluate((tagId) => {
    if (tagId === 'missing') throw new Error('must not evaluate right branch')
    return false
  })
  assert.equal(result, false)
})

test('invalid expressions and NaN return undefined instead of executing code', () => {
  const invalid = compileExpression('${a}; window.alert(1)')
  const arithmetic = compileExpression('${a} / ${b}')

  assert.ok(invalid.error)
  assert.equal(invalid.evaluate(() => 1), undefined)
  assert.equal(arithmetic.evaluate((tagId) => ({ a: 0, b: 0 })[tagId]), Number.NaN)
})
