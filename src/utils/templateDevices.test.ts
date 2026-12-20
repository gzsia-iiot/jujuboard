import test from 'node:test'
import assert from 'node:assert/strict'

import { parseBoardDocument } from './boardDocuments.ts'
import {
  findTemplateDevices,
  getCatalogDeviceName,
  getParamsProblem,
  getScreenDevices,
} from './templateDevices.ts'

const signal = (name: string, label: string, required: boolean) => ({
  ...{ name, label, required, dataType: 'number' as const, unit: '' },
})

test('only devices with the required signals are offered', () => {
  const signals = [signal('temp', '温度', true), signal('high', '温度上限', false)]
  assert.deepEqual(
    findTemplateDevices({ signals }, [
      'pump_10.temp',
      'pump_2.temp',
      'pump_2.high',
      'pump_3.high',
      'fan_1.run',
      'plain',
    ]),
    [
      { device: 'pump_2', missing: [] },
      { device: 'pump_10', missing: ['温度上限'] },
    ],
  )
})

test('the name of a device is the common start of its variable names', () => {
  const variables = [
    { id: 'pump_01.temp', name: '1 号泵温度' },
    { id: 'pump_01.run', name: '1 号泵运行' },
    { id: 'pump_02.temp', name: '2 号泵温度' },
  ]
  assert.equal(getCatalogDeviceName('pump_01', variables), '1 号泵')
  // 只有一个变量时分不出哪部分是设备。
  assert.equal(getCatalogDeviceName('pump_02', variables), '')
})

test('devices that use a template count as devices of the screen', () => {
  const { nodes } = parseBoardDocument({
    nodes: [
      { id: 'a', component: 'device-template', contextVars: { $dev: 'pump_02' } },
      {
        id: 'b',
        component: 'arc-text',
        dataBinding: [{ id: 'r', property: 'text', tagId: 'pump_01.temp', enabled: true }],
      },
    ],
  })
  assert.deepEqual([...getScreenDevices(nodes, ['$dev'])], ['pump_01', 'pump_02'])
})

test('parameters are checked before a device is added', () => {
  const params = [
    { name: '$dev', label: '设备名', type: 'device' as const },
    { name: '$name', label: '标题', type: 'text' as const, defaultValue: '水泵' },
  ]
  assert.equal(getParamsProblem({ params }, { $dev: ' ' }), '请填写设备名')
  assert.match(getParamsProblem({ params }, { $dev: '1 号' }), /不能包含空格/)
  assert.equal(getParamsProblem({ params }, { $dev: 'pump_01' }), '')
  assert.equal(getParamsProblem({ params }, { $dev: '${$line}_pump' }), '')
})
