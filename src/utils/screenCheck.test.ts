import test from 'node:test'
import assert from 'node:assert/strict'

import type { BoardNode, DataBindingRule, SendCommandAction } from '../core/types.ts'
import { findUnlistedTagIds, resolveVariableCatalog } from '../variables/variableCatalog.ts'
import { checkScreen } from './screenCheck.ts'

const listed = resolveVariableCatalog([
  { id: 'run', dataType: 'boolean' },
  { id: 'temp', name: '温度', dataType: 'number' },
])
const check = (nodes: BoardNode[], variables = listed) =>
  checkScreen(nodes, {
    findVariable: (tagId) => variables.find(({ id }) => id === tagId),
    getUnlistedTagIds: (tagIds) => findUnlistedTagIds(tagIds, variables),
  }).map(({ nodeId, place, message }) => `${nodeId}|${place}|${message}`)

const rect = (id: string, patch: Partial<BoardNode> = {}) =>
  ({ id, component: 'konva-rect', ...patch }) as BoardNode
const bound = (id: string, patch: Partial<DataBindingRule>) =>
  rect(id, {
    dataBinding: [
      { id: 'b', property: 'fill', enabled: true, valueType: 'color', mode: 'map', ...patch },
    ],
  })
const clicked = (id: string, steps: Array<Partial<SendCommandAction>>, enabled = true) =>
  rect(id, {
    events: [
      {
        id: 'e',
        trigger: 'click',
        enabled,
        steps: steps.map((step, index) => ({
          id: `s${index}`,
          type: 'send-command',
          enabled: true,
          tagId: 'run',
          toggle: true,
          ...step,
        })),
      },
    ],
  })

test('the screen check finds binding problems, including those in child nodes', () => {
  const formula = (id: string, expression: string) => bound(id, { mode: 'expression', expression })
  const problems = check([
    bound('ok', { tagId: 'temp' }),
    bound('param', { tagId: '${$dev}.temp' }),
    bound('empty', { tagId: '' }),
    rect('parent', { children: [bound('child', { tagId: 'tmep' })] }),
    formula('f1', "${temp} > 80 ? '#f00' : ${a.b}"),
    formula('f2', '${temp} +'),
    formula('f3', ''),
    bound('type', { tagId: 'temp', mode: 'direct' }),
  ])
  assert.deepEqual(problems.slice(0, 5), [
    'empty|数据 · 填充颜色|没有选择变量',
    'child|数据 · 填充颜色|变量列表中没有：tmep',
    'f1|数据 · 填充颜色|变量列表中没有：a.b',
    'f2|数据 · 填充颜色|公式有错误：公式不完整',
    'f3|数据 · 填充颜色|公式有错误：没有填写公式',
  ])
  assert.equal(problems.length, 6)
  assert.match(problems[5]!, /^type\|.*“温度”的值不是颜色/)
})

test('the screen check finds command problems', () => {
  assert.deepEqual(
    check([
      clicked('c', [{}, { tagId: '' }, { tagId: 'gone' }, { toggle: undefined, tagId: 'temp' }]),
    ]),
    [
      'c|事件 · 动作 2|请选择要写入的变量',
      'c|事件 · 动作 3|变量列表中没有：gone',
      'c|事件 · 动作 4|请填写要写入的值',
    ],
  )
})

test('the screen check skips disabled items and unknown catalogs', () => {
  assert.deepEqual(
    check([
      bound('a', { tagId: '', enabled: false }),
      clicked('b', [{ tagId: '' }], false),
      clicked('c', [{ tagId: '', enabled: false }]),
    ]),
    [],
  )
  // 没有读取到变量列表时，仍检查没有选择变量等问题。
  assert.deepEqual(check([bound('a', { tagId: 'gone' }), bound('b', { tagId: '' })], []), [
    'b|数据 · 填充颜色|没有选择变量',
  ])
})
