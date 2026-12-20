import test from 'node:test'
import assert from 'node:assert/strict'

import type { BoardNode, DataBindingRule } from '../core/types.ts'
import { resolveVariableCatalog } from '../variables/variableCatalog.ts'
import { getBindableProps } from '../core/components/registry.ts'
import { changeBindingTag, changeNodeBindingTag, getBindingTypeHint, getValueKind } from './bindingEditing.ts'

const variables = resolveVariableCatalog([
  { id: 'temp', name: '温度', dataType: 'number', unit: '°C', decimals: 1 },
  { id: 'power', dataType: 'number', unit: 'kW' },
  { id: 'count', dataType: 'number' },
  { id: 'run', name: '运行', dataType: 'boolean', unit: '无' },
  { id: 'unknown' },
])
const find = (tagId: string) => variables.find(({ id }) => id === tagId)

const rule = (patch: Partial<DataBindingRule> = {}): DataBindingRule => ({
  id: 'r', property: 'text', enabled: true, valueType: 'text', mode: 'direct', tagId: '', ...patch,
})
const select = (current: DataBindingRule, tagId: string) => changeBindingTag(current, tagId, find)
const settings = ({ tagId, format, decimals }: DataBindingRule) => [tagId, format, decimals]

test('selecting a variable fills in its unit and decimals', () => {
  assert.deepEqual(settings(select(rule(), 'temp')), ['temp', '{val} °C', 1])
  assert.deepEqual(settings(select(rule(), 'power')), ['power', '{val} kW', undefined])
  assert.deepEqual(settings(select(rule(), 'run')), ['run', undefined, undefined])
})

test('automatic settings follow the variable while user settings are kept', () => {
  const temp = select(rule(), 'temp')
  assert.deepEqual(settings(select(temp, 'power')), ['power', '{val} kW', undefined])
  assert.deepEqual(settings(select(temp, 'count')), ['count', undefined, undefined])
  assert.deepEqual(settings(select(select(temp, ''), 'power')), ['power', '{val} kW', undefined])
  // 手动输入列表中没有的变量时无法判断单位。
  assert.deepEqual(settings(select(temp, '${$dev}.temp')), ['${$dev}.temp', '{val} °C', 1])

  const custom = { ...temp, format: '温度 {val}', decimals: 3 }
  assert.deepEqual(settings(select(custom, 'power')), ['power', '温度 {val}', 3])
})

test('units are not added where text is not displayed', () => {
  for (const patch of [
    { property: 'imageUrl' },
    { valueType: 'number' },
    { property: 'fill', valueType: 'color' },
    { mode: 'map' as const },
  ]) {
    assert.deepEqual(settings(select(rule(patch), 'temp')), ['temp', undefined, undefined])
  }
})

test('unsuitable variable types are explained for direct bindings only', () => {
  const hint = (valueType: string, tagId: string, mode: DataBindingRule['mode'] = 'direct') =>
    getBindingTypeHint(rule({ valueType, mode, tagId }), find(tagId))
  assert.match(hint('boolean', 'temp'), /“温度”是数值变量.*区间映射/)
  assert.match(hint('color', 'temp'), /区间映射/)
  assert.match(hint('color', 'run'), /枚举映射/)
  assert.match(hint('number', 'run'), /“运行”是开关变量.*枚举映射/)
  for (const [valueType, tagId] of [['boolean', 'run'], ['number', 'temp'], ['text', 'temp'], ['color', 'unknown'], ['color', 'missing']]) {
    assert.equal(hint(valueType!, tagId!), '', `${valueType} ${tagId}`)
  }
  assert.equal(hint('color', 'temp', 'range'), '')
})

test('a variable element gets its name, unit and decimals from the variable', () => {
  let node = { component: 'arc-tags' } as BoardNode
  let binding = rule({ property: 'value' })
  const pick = (tagId: string) => {
    const patch = changeNodeBindingTag(node, [binding], 'r', tagId, find)
    node = { ...node, ...patch }
    binding = node.dataBinding![0]
    return [node.label, node.unit, node.decimals]
  }
  assert.deepEqual(pick('temp'), ['温度', '°C', 1])
  assert.deepEqual([binding.tagId, binding.format, binding.decimals], ['temp', undefined, undefined])
  // 目录中没有名称时不把编号显示在画面上。
  assert.deepEqual(pick('power'), ['', 'kW', undefined])
  assert.deepEqual(pick('run'), ['运行', '', undefined])
  assert.deepEqual(pick('temp'), ['温度', '°C', 1])
  // 列表中没有的变量，保留现有设置。
  assert.deepEqual(pick('${$dev}.temp'), ['温度', '°C', 1])

  // 用户填写的和特意清空的内容不改动。
  pick('temp')
  node = { ...node, label: '出口温度', unit: '', decimals: 3 }
  node = { ...node, ...changeNodeBindingTag(node, [{ ...binding, tagId: 'temp' }], 'r', 'power', find) }
  assert.deepEqual([node.label, node.unit, node.decimals], ['出口温度', '', 3])
})

test('other elements keep the unit in the format of the rule', () => {
  const patch = changeNodeBindingTag(
    { component: 'arc-text' } as BoardNode, [rule()], 'r', 'temp', find,
  )
  assert.deepEqual(Object.keys(patch), ['dataBinding'])
  assert.deepEqual(settings(patch.dataBinding![0]), ['temp', '{val} °C', 1])
})

test('colors and images have their own value editors', () => {
  const kinds = (component: string) =>
    getBindableProps({ component }).map(({ key, valueType }) => [
      key,
      getValueKind(rule({ property: key, valueType })),
    ])
  const find = (component: string, kind: string) =>
    kinds(component).filter(([, value]) => value === kind).map(([key]) => key)
  assert.deepEqual(find('arc-custom-image', 'image'), ['imageUrl'])
  assert.deepEqual(find('arc-image', 'image'), ['url'])
  assert.deepEqual(find('konva-rect', 'color'), ['fill', 'stroke'])
  assert.deepEqual(find('arc-tags', 'color'), ['fill', 'backgroundFill'])
  assert.deepEqual(find('arc-tags', 'image'), [])
})
