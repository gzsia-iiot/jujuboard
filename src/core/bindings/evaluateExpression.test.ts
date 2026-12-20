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

test('missing values propagate as unknown instead of looking like a normal result', () => {
  const run = (expression: string, values: Record<string, unknown> = {}) =>
    compileExpression(expression).evaluate((tagId) => values[tagId])

  assert.equal(run('${a} > 80'), undefined)
  assert.equal(run('${a} + 5', { a: null }), undefined)
  assert.equal(run('!${a}'), undefined)
  assert.equal(run('${a} > 80 || ${b} > 80', { a: 10 }), undefined)
  assert.equal(run('${a} > 80 || ${b} > 80', { b: 90 }), true)
  assert.equal(run('${a} && ${b}', { b: false }), false)
  assert.equal(run('${a} && ${b}', { b: true }), undefined)
  assert.equal(run('${a} == null'), true)
  assert.equal(run('${a} !== null', { a: 0 }), true)
})

const run = (expression: string, values: Record<string, unknown> = {}) => {
  const { error, evaluate } = compileExpression(expression)
  assert.equal(error, undefined, expression)
  return evaluate((tagId) => values[tagId])
}

test('conditions choose a value and can be chained', () => {
  const level = "${t} > 80 ? '高' : ${t} < 20 ? '低' : '正常'"
  assert.deepEqual([90, 10, 50].map((t) => run(level, { t })), ['高', '低', '正常'])
  assert.equal(run('(${a} ? 1 : 2) + 1', { a: false }), 3)
  // 开关量的文字写法与其他地方一致。
  for (const a of ['off', '0', 'false', 0]) assert.equal(run('${a}?1:2', { a }), 2, String(a))
  for (const a of ['on', '1', true, 5]) assert.equal(run('${a}?1:2', { a }), 1, String(a))
  assert.equal(run('${a} ? 1 : 2'), undefined)
  assert.equal(run('${a} == null ? 1 : 2'), 1)
  // 只计算选中的一支。
  assert.equal(run('${a} ? 1 : ${missing}', { a: true }), 1)
  assert.deepEqual(compileExpression('${a} ? ${b} : ${c}').deps, ['a', 'b', 'c'])
})

test('functions round, compare and take absolute values', () => {
  assert.deepEqual(
    ['round(2.5)', 'round(-2.5)', 'round(1.005, 2)', 'round(72.0999985, 1)', 'round(3, 2)'].map((e) => run(e)),
    [3, -3, 1.01, 72.1, 3],
  )
  assert.equal(run('abs(${a} - ${b})', { a: 1, b: 5 }), 4)
  assert.equal(run('max(min(${a}, 100), 0)', { a: 120 }), 100)
  assert.equal(run('min(${a}, 3) * 2', { a: '2' }), 4)
  for (const a of [undefined, null]) assert.equal(run('max(${a}, 1)', { a }), undefined)
  for (const a of ['', '运行']) assert.equal(run('max(${a}, 1)', { a }), Number.NaN)
  assert.equal(run('round(1.5, 0.5)'), Number.NaN)
})

test('syntax errors are explained in Chinese', () => {
  const cases: Array<[string, RegExp]> = [
    [' ', /^没有填写公式$/],
    ['${a} +', /^公式不完整$/],
    ['(${a} + 1', /^缺少右括号$/],
    ['${a} 5', /^第 6 个字符“5”附近有错误$/],
    ['${a} = 5', /判断相等请使用 ==/],
    ['${a} ？ 1 : 2', /“？”是中文符号/],
    ['（1 + 2）', /“（”是中文符号/],
    ['${a} ? 1', /条件 \? 值1 : 值2/],
    ['${a} ? 运行 : 停止', /无法识别“运行”.*文字要加引号/],
    ['sqrt(4)', /无法识别“sqrt”.*round、abs、min、max/],
    ['constructor(1)', /无法识别“constructor”/],
    ['round 5', /“round”后面缺少括号/],
    ['max()', /“max”的括号中没有填写数值/],
    ['abs(1, 2)', /“abs”最多填写 1 个值/],
    ["'运行", /缺少结束的引号/],
    ['${a', /缺少右侧的 }/],
    ['${}', /没有填写变量/],
    ['1'.repeat(3000), /公式太长/],
  ]
  for (const [expression, expected] of cases) {
    assert.match(compileExpression(expression).error ?? '', expected, expression.slice(0, 20))
  }
})
