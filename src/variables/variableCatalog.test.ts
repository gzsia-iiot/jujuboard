import test from 'node:test'
import assert from 'node:assert/strict'

import {
  filterVariables,
  groupVariables,
  mockVariables,
  resolveVariableCatalog,
} from './variableCatalog.ts'

test('mock variable catalog contains 20 unique common variables', () => {
  assert.equal(mockVariables.length, 20)
  assert.equal(new Set(mockVariables.map((item) => item.id)).size, 20)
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
  assert.equal(filterVariables(mockVariables, '').length, 20)
})

test('variable catalog groups items without changing their order', () => {
  const groups = groupVariables(mockVariables)

  assert.deepEqual(groups.map((group) => group.category), [
    '设备状态',
    '生产数据',
    '工艺参数',
    '环境与能耗',
  ])
  assert.ok(groups.every((group) => group.items.length === 5))
  assert.equal(groups.flatMap((group) => group.items).length, 20)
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
