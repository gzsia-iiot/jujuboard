import test from 'node:test'
import assert from 'node:assert/strict'

import { compileBinding } from '../core/bindings/BindingCompiler.ts'
import { findSimilarDevices } from '../utils/deviceReplace.ts'
import {
  filterVariables,
  findUnlistedTagIds,
  getCatalogStatus,
  groupVariables,
  mockVariables,
  resolveVariableCatalog,
} from './variableCatalog.ts'

test('mock variable catalog contains unique common variables and five pumps', () => {
  assert.equal(mockVariables.length, 45)
  assert.equal(new Set(mockVariables.map((item) => item.id)).size, 45)
  assert.ok(mockVariables.every((item) => item.name && item.path && item.description))
  assert.ok(mockVariables.some((item) => item.id === 'device.running'))
  assert.ok(mockVariables.some((item) => item.id === 'energy.power'))
})

test('variable catalog searches names, ids, units and descriptions', () => {
  assert.deepEqual(filterVariables(mockVariables, 'device.run').map((item) => item.id), [
    'device.running',
  ])
  assert.ok(filterVariables(mockVariables, '温度').some((item) => item.id === 'process.temperature'))
  assert.ok(filterVariables(mockVariables, 'kW').some((item) => item.id === 'energy.power'))
  assert.equal(filterVariables(mockVariables, '').length, 45)
})

test('variable catalog groups items without changing their order', () => {
  const groups = groupVariables(mockVariables)

  assert.deepEqual(groups.map((group) => group.category), [
    '设备状态',
    '生产数据',
    '工艺参数',
    '环境与能耗',
    '水泵',
  ])
  assert.deepEqual(groups.map((group) => group.items.length), [5, 5, 5, 5, 25])
})


test('variable catalog provider falls back to mock data and normalizes remote tags', () => {
  assert.equal(resolveVariableCatalog([]), mockVariables)

  const remote = resolveVariableCatalog([
    {
      id: 'pump_01.temp',
      name: '一号泵温度',
      path: 'pump_01.temp',
      dataType: 'number',
      unit: '°C',
      access: 'readwrite',
      description: '一号泵实时温度',
    },
  ])
  assert.equal(remote.length, 1)
  assert.equal(remote[0].category, 'pump_01')
  assert.equal(remote[0].dataType, 'number')
  assert.equal(remote[0].access, 'readwrite')
  assert.equal(remote[0].address, 'pump_01.temp')
})

test('every mock variable simulates values matching its definition', () => {
  const types = { boolean: 'boolean', number: 'number', text: 'string' }
  for (const { id, dataType, unit, simulation } of mockVariables) {
    const values = Array.from({ length: 600 }, (_, index) => simulation(1_766_000_000 + index))
    assert.ok(values.every((value) => typeof value === types[dataType]), id)
    if (dataType === 'boolean') assert.equal(new Set(values).size, 2, id)
    if (dataType !== 'number') continue
    assert.ok(values.every((value) => Number.isFinite(value) && Number(value) >= 0), id)
    if (unit.startsWith('%')) assert.ok(values.every((value) => Number(value) <= 100), id)
  }
})

test('related mock variables never contradict each other', () => {
  const at = (id: string, seconds: number) =>
    Number(mockVariables.find((item) => item.id === id)!.simulation(seconds))
  for (let seconds = 0; seconds < 7200; seconds += 60) {
    const count = at('production.count', seconds)
    const qualified = at('production.qualified', seconds)
    assert.equal(qualified + at('production.defective', seconds), count)
    assert.ok(Math.abs(at('production.rate', seconds) - (qualified / count) * 100) <= 0.051)
    assert.ok(count <= at('production.target', seconds))
  }
})

test('mock pumps share the same signals and can be copied from one to another', () => {
  const tagIds = mockVariables.map(({ id }) => id)
  const signals = ['run', 'fault', 'speed', 'temp', 'pressure']
  assert.deepEqual(findSimilarDevices(tagIds, { device: 'pump_01', signals, count: 5 }), [
    'pump_02',
    'pump_03',
    'pump_04',
    'pump_05',
  ])
})

test('a stopped mock pump has no speed or pressure and faults only when stopped', () => {
  const rule = (id: string) => mockVariables.find((item) => item.id === id)!.simulation
  for (const pump of ['pump_01', 'pump_05']) {
    for (let seconds = 0; seconds < 240; seconds += 1) {
      const running = rule(`${pump}.run`)(seconds) === true
      assert.equal(Number(rule(`${pump}.speed`)(seconds)) > 0, running)
      assert.equal(Number(rule(`${pump}.pressure`)(seconds)) > 0, running)
      if (running) assert.equal(rule(`${pump}.fault`)(seconds), false)
    }
  }
  const states = [1, 2, 3, 4, 5].map((number) => rule(`pump_0${number}.run`)(0))
  assert.equal(new Set(states).size, 2)
})

test('remote variables are simulated by type and unit', () => {
  const [temperature, level, on, text] = resolveVariableCatalog([
    { id: 't', dataType: 'number', unit: '°C' },
    { id: 'l', dataType: 'number', unit: '没见过' },
    { id: 'b', dataType: 'boolean' },
    { id: 's' },
  ])
  const range = (item: typeof temperature) => {
    const values = Array.from({ length: 60 }, (_, index) => Number(item!.simulation(index)))
    return [Math.min(...values), Math.max(...values)].map(Math.round)
  }
  assert.deepEqual(range(temperature), [20, 80])
  assert.deepEqual(range(level), [0, 100])
  assert.equal(typeof on!.simulation(0), 'boolean')
  assert.equal(typeof text!.simulation(0), 'string')
})

test('example variables are offered only when no list address is configured', () => {
  const state = { isConfigured: false, hasRemoteTags: false, isLoading: false, loadError: '' }
  const examples = getCatalogStatus(state)
  assert.deepEqual([examples.showExamples, examples.canRetry], [true, false])
  assert.match(examples.notice, /示例变量，不是现场变量/)

  const configured = { ...state, isConfigured: true }
  const hidden = (notice: string, canRetry: boolean) => ({ notice, showExamples: false, canRetry })
  assert.deepEqual(getCatalogStatus(configured), hidden('Tag 列表为空', true))
  assert.deepEqual(
    getCatalogStatus({ ...configured, loadError: 'Tag 列表加载失败' }),
    hidden('Tag 列表加载失败', true),
  )
  assert.deepEqual(
    getCatalogStatus({ ...configured, isLoading: true }),
    hidden('Tag 列表正在加载', false),
  )
  assert.deepEqual(getCatalogStatus({ ...configured, hasRemoteTags: true }), hidden('', false))
})

test('unlisted tags are found only when the site list is available', () => {
  const listed = [{ id: 'a' }, { id: 'b' }]
  assert.deepEqual(findUnlistedTagIds(['a', 'typo', 'typo', '', 'b'], listed), ['typo'])
  assert.deepEqual(findUnlistedTagIds(['typo'], []), [])

  // 画面参数在打开画面时才有值，直接填写和写在公式中都不检查。
  const { deps } = compileBinding('n', {
    id: 'r',
    property: 'value',
    enabled: true,
    valueType: 'text',
    mode: 'expression',
    expression: '${$dev}.temp + ${$dev.flow} + ${a} + ${typo}',
  })
  assert.equal(deps.length, 4)
  assert.deepEqual(findUnlistedTagIds([...deps, '${$dev}.temp', 'x.${$dev}'], listed), ['typo'])
})
