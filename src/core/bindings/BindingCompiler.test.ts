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

test('text bindings format numbers before turning them into text', () => {
  const evaluate = (raw: unknown, patch: Partial<DataBindingRule> = {}) =>
    compileBinding('n', createRule({ property: 'value', valueType: 'text', ...patch })).evaluate(
      () => raw,
    )
  assert.equal(evaluate(72.0999985, { decimals: 1, format: '{val} °C' }), '72.1 °C')
  assert.equal(evaluate('72.0999985', { decimals: 1 }), '72.1')
  assert.equal(evaluate(5, { decimals: 2 }), '5.00')
  assert.equal(evaluate(-0.04, { decimals: 1 }), '0.0')
  assert.equal(evaluate('运行', { decimals: 1 }), '运行')
  assert.equal(evaluate(null, { decimals: 1 }), '--')
})

test('numbers without decimals only lose floating point noise', () => {
  const evaluate = (raw: unknown) =>
    compileBinding('n', createRule({ valueType: 'text' })).evaluate(() => raw)
  assert.equal(evaluate(1.1 * 3), '3.3')
  assert.equal(evaluate(72.0999985), '72.0999985')
  assert.equal(evaluate(Number.MAX_SAFE_INTEGER), '9007199254740991')
  assert.equal(evaluate('0012'), '0012')
})

test('fallbacks are shown as written, without decimals or units', () => {
  const evaluate = (raw: unknown, patch: Partial<DataBindingRule>) =>
    compileBinding('n', createRule({ decimals: 1, format: '{val} kW', ...patch })).evaluate(
      () => raw,
      '上一个结果',
    )
  for (const raw of [undefined, null, '']) {
    const message = String(raw)
    assert.equal(evaluate(raw, { valueType: 'text', fallbackValue: '未连接' }), '未连接', message)
    assert.equal(evaluate(raw, { valueType: 'text', fallbackValue: 0 }), 0, message)
    assert.equal(evaluate(raw, { valueType: 'number', fallbackValue: 5 }), 5, message)
  }
  assert.equal(evaluate('abc', { valueType: 'number', fallbackValue: 5 }), 5)
  assert.equal(evaluate(undefined, { valueType: 'text', fallbackValue: undefined }), '上一个结果')
  assert.equal(evaluate(0, { valueType: 'text', fallbackValue: '未连接' }), '0.0 kW')
})

test('expression results support decimals and format, fallbacks stay as written', () => {
  const compiled = compileBinding('n', createRule({
    mode: 'expression',
    valueType: 'text',
    expression: '${t} / 3',
    decimals: 2,
    format: '{val} kW',
    fallbackValue: '未连接',
  }))
  assert.equal(compiled.evaluate(() => 10), '3.33 kW')
  assert.equal(compiled.evaluate(() => undefined), '未连接')
})

test('decimals and format never turn switches and colors into other values', () => {
  const leftover = { decimals: 1, format: '{val} kW' }
  const light = createRule({ ...leftover, property: 'value', valueType: 'boolean' })
  assert.equal(compileBinding('n', light).evaluate(() => 1), true)
  const expression = { ...light, mode: 'expression' as const, expression: '${t} * 1' }
  assert.equal(compileBinding('n', expression).evaluate(() => 1), true)
  const width = createRule({ ...leftover, property: 'width' })
  assert.equal(compileBinding('n', width).evaluate(() => 12.345), 12.345)
  const color = createRule({ ...leftover, property: 'fill', valueType: 'color' })
  assert.equal(compileBinding('n', color).evaluate(() => '#ff0000'), '#ff0000')
})

test('numeric binding uses the fallback for null and keeps the literal before any data', () => {
  const compiled = compileBinding('node-1', createRule({ fallbackValue: 99 }))

  assert.equal(compiled.evaluate(() => null), 99)
  assert.equal(compiled.evaluate(() => ''), 99)
  assert.equal(compiled.evaluate(() => 0), 0)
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

test('map binding treats switch values alike for every property type', () => {
  const evaluate = (valueMap: Record<string, unknown>, raw: unknown, valueType = 'color') =>
    compileBinding('n', createRule({ mode: 'map', property: 'fill', valueType, valueMap }))
      .evaluate(() => raw)
  for (const valueType of ['color', 'text']) {
    for (const raw of [true, 1, 'on', 'TRUE', '1']) {
      assert.equal(evaluate({ 0: 'stop', 1: 'run' }, raw, valueType), 'run', String(raw))
      assert.equal(evaluate({ false: 'stop', true: 'run' }, raw, valueType), 'run', String(raw))
    }
    assert.equal(evaluate({ 0: 'stop', 1: 'run' }, false, valueType), 'stop')
  }
  // 原样匹配优先；其他数值和文字不能当作开关。
  assert.equal(evaluate({ 1: 'one', true: 'yes' }, true), 'yes')
  assert.equal(evaluate({ 0: 'stop', 1: 'run' }, 2), '--')
})

test('mapped outputs and fallbacks are converted to the property type', () => {
  const width = (patch: Partial<DataBindingRule>, raw: unknown) =>
    compileBinding('n', createRule({ property: 'width', fallbackValue: '', ...patch })).evaluate(
      () => raw,
      160,
    )
  const map = { mode: 'map' as const, valueMap: { 0: '200', 1: 'abc', 2: '' } }
  assert.equal(width(map, 0), 200)
  // 输出填错或没有数据时保持当前尺寸，不能变成 0。
  for (const raw of [1, 2, 9, null, undefined]) assert.equal(width(map, raw), 160, String(raw))
  assert.equal(width({ ...map, fallbackValue: '50' }, 9), 50)
  assert.equal(width({ ...map, fallbackValue: 'abc' }, 9), 160)
  assert.equal(width({ mode: 'range', ranges: [{ value: '80' }] }, 5), 80)
  assert.equal(width({ mode: 'expression', expression: '${t} * 2' }, 5), 10)
  assert.equal(width({ mode: 'expression', expression: '${t} * 2' }, undefined), 160)

  const enabled = createRule({
    mode: 'map', property: 'flowEnabled', valueType: 'boolean', valueMap: { 0: 'false', 1: 'true' },
  })
  assert.equal(compileBinding('n', enabled).evaluate(() => 0), false)
  assert.equal(compileBinding('n', enabled).evaluate(() => 1), true)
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

test('expressions with parameters can be parsed before the parameters are known', () => {
  const rule = createRule({ mode: 'expression', tagId: undefined, expression: '${$dev}.temp + ${a}' })
  const { deps, error } = compileBinding('node-1', rule)
  assert.equal(error, undefined)
  assert.deepEqual(deps, ['$dev.temp', 'a'])
  assert.deepEqual(compileBinding('node-1', rule, { $dev: 'p1' }).deps, ['p1.temp', 'a'])
})
