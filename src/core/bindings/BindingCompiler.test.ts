import test from 'node:test'
import assert from 'node:assert/strict'

import { compileBinding, resolveBindingVariables } from './BindingCompiler.ts'
import type { DataBindingRule } from '../types.ts'

const createRule = (patch: Partial<DataBindingRule> = {}): DataBindingRule => ({
  id: 'binding-test',
  property: 'text',
  tagId: 'temperature',
  fallbackValue: '--',
  enabled: true,
  valueType: 'number',
  ...patch,
})

test('direct binding formats decimals and replaces every format placeholder', () => {
  const compiled = compileBinding('node-1', createRule({ decimals: 2, format: '{val} kW ({val})' }))

  assert.equal(compiled.evaluate(() => 12.345), '12.35 kW (12.35)')
  assert.deepEqual(compiled.deps, ['temperature'])
})

test('direct binding keeps existing numeric null conversion semantics', () => {
  const compiled = compileBinding('node-1', createRule({ fallbackValue: 99 }))

  assert.equal(compiled.evaluate(() => null), 0)
  const withoutFallback = compileBinding('node-1', createRule({ fallbackValue: undefined }))
  assert.equal(withoutFallback.evaluate(() => undefined, 42), 42)
})

test('map binding handles zero, false and unmatched values', () => {
  const compiled = compileBinding('node-1', createRule({
    mode: 'map',
    valueType: 'text',
    valueMap: { '0': '#64748b', '1': '#22c55e', false: '#ef4444' },
  }))

  assert.equal(compiled.evaluate(() => 0), '#64748b')
  assert.equal(compiled.evaluate(() => false), '#ef4444')
  assert.equal(compiled.evaluate(() => 9), '--')
})

test('range binding uses inclusive min, exclusive max and open ranges', () => {
  const compiled = compileBinding('node-1', createRule({
    mode: 'range',
    ranges: [
      { max: 60, value: 'green' },
      { min: 60, max: 80, value: 'yellow' },
      { min: 80, value: 'red' },
      { min: 100, max: 90, value: 'invalid' },
    ],
  }))

  assert.equal(compiled.evaluate(() => 59.9), 'green')
  assert.equal(compiled.evaluate(() => 60), 'yellow')
  assert.equal(compiled.evaluate(() => 79.9), 'yellow')
  assert.equal(compiled.evaluate(() => 80), 'red')
  assert.equal(compiled.evaluate(() => 100), 'red')
  assert.equal(compiled.evaluate(() => 'invalid'), '--')
})

test('context variables resolve relative tag ids and dependencies', () => {
  const compiled = compileBinding(
    'node-1',
    createRule({ tagId: '${$dev}.temp' }),
    { $dev: 'pump_01' },
  )
  const getValue = (tagId: string) => tagId === 'pump_01.temp' ? 42 : undefined

  assert.deepEqual(compiled.deps, ['pump_01.temp'])
  assert.equal(compiled.evaluate(getValue), 42)
  assert.equal(resolveBindingVariables('${$dev}.temp', { $dev: 'pump_02' }), 'pump_02.temp')
  assert.equal(resolveBindingVariables('${$dev}.temp'), '${$dev}.temp')
})


test('expression binding compiles dependencies and returns fallback for invalid output', () => {
  const compiled = compileBinding('node-1', createRule({
    mode: 'expression',
    tagId: undefined,
    expression: '${a} / ${b}',
    fallbackValue: 'invalid',
  }))
  const invalid = compileBinding('node-1', createRule({
    mode: 'expression',
    tagId: undefined,
    expression: 'window.alert(1)',
    fallbackValue: 'invalid',
  }))

  assert.deepEqual(compiled.deps, ['a', 'b'])
  assert.equal(compiled.evaluate((tagId) => ({ a: 8, b: 2 })[tagId]), 4)
  assert.equal(compiled.evaluate((tagId) => ({ a: 0, b: 0 })[tagId]), 'invalid')
  assert.ok(invalid.error)
  assert.equal(invalid.evaluate(() => 1), 'invalid')
})

test('expression binding resolves context variables before parsing', () => {
  const compiled = compileBinding(
    'node-1',
    createRule({
      mode: 'expression',
      tagId: undefined,
      expression: '${$dev}.voltage * ${$dev}.current',
    }),
    { $dev: 'pump_01' },
  )

  assert.deepEqual(compiled.deps, ['pump_01.voltage', 'pump_01.current'])
  assert.equal(
    compiled.evaluate((tagId) => ({ 'pump_01.voltage': 220, 'pump_01.current': 2 })[tagId]),
    440,
  )

  const inline = compileBinding(
    'node-1',
    createRule({
      mode: 'expression',
      tagId: undefined,
      expression: '${$dev.voltage} * ${$dev.current}',
    }),
    { $dev: 'pump_01' },
  )
  assert.deepEqual(inline.deps, ['pump_01.voltage', 'pump_01.current'])
})
