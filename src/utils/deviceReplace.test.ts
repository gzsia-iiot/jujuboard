import test from 'node:test'
import assert from 'node:assert/strict'
import type { BoardNode } from '../core/types.ts'
import {
  deriveDeviceLabel,
  findDeviceLabel,
  findDevices,
  findSimilarDevices,
  getDeviceNameProblem,
  getUsedTagIds,
  replaceDevice,
  splitTagId,
} from './deviceReplace.ts'

const node = (patch: Partial<BoardNode>): BoardNode => ({
  id: 'n',
  name: 'n',
  component: 'konva-rect',
  x: 0,
  y: 0,
  properties: { visible: true },
  ...patch,
})
const rule = (patch: object) => ({
  id: 'r',
  property: 'fill',
  enabled: true,
  valueType: 'color',
  ...patch,
})
const from = { device: 'pump_1', label: '1 号泵' }
const to = { device: 'pump_2', label: '2 号泵' }

test('the part before the last dot is the device', () => {
  assert.deepEqual(splitTagId('area1.pump_01.temp'), { device: 'area1.pump_01', signal: 'temp' })
  for (const tagId of ['temp', '.temp', 'pump.', '${$dev}.temp']) assert.equal(splitTagId(tagId), null)
})

test('bindings, formulas and commands switch to the new device', () => {
  const next = replaceDevice(
    node({
      dataBinding: [
        rule({ tagId: 'pump_1.temp' }),
        rule({
          mode: 'expression',
          tagId: 'pump_1.old',
          expression: '${pump_1.temp} + ${pump_10.temp} * ${env.temp} + ${ pump_1.run }',
        }),
      ],
      events: [
        {
          id: 'e',
          trigger: 'click',
          enabled: true,
          steps: [
            {
              id: 'c',
              type: 'send-command',
              enabled: true,
              tagId: 'pump_1.start',
              value: true,
              extraPayload: { device: 'pump_1', list: ['pump_1.run', 'pump_10', 3] },
            },
            {
              id: 'g',
              type: 'navigate-screen',
              enabled: true,
              targetScreenId: 'pump_1-detail',
              params: { $dev: 'pump_1', $title: 'pump_10' },
            },
          ],
        },
      ],
      contextVars: { $dev: 'pump_1' },
      children: [node({ id: 'child', dataBinding: [rule({ tagId: 'pump_1.run' })] })],
    }),
    from,
    to,
  )
  assert.deepEqual(
    next.dataBinding!.map(({ tagId, expression }) => expression ?? tagId),
    ['pump_2.temp', '${pump_2.temp} + ${pump_10.temp} * ${env.temp} + ${pump_2.run}'],
  )
  assert.equal(next.dataBinding![1]!.tagId, 'pump_2.old')
  const [command, navigate] = next.events![0]!.steps as any[]
  assert.equal(command.tagId, 'pump_2.start')
  assert.equal(command.value, true)
  assert.deepEqual(command.extraPayload, { device: 'pump_2', list: ['pump_2.run', 'pump_10', 3] })
  assert.equal(navigate.targetScreenId, 'pump_2-detail')
  assert.deepEqual(navigate.params, { $dev: 'pump_2', $title: 'pump_10' })
  assert.deepEqual(next.contextVars, { $dev: 'pump_2' })
  assert.equal(next.children![0]!.dataBinding![0]!.tagId, 'pump_2.run')
})

test('devices with a similar or longer name are left alone', () => {
  const tagIds = ['pump_10.temp', 'area1.pump_1.temp', 'pump_1.motor.temp', 'pump_1']
  const next = replaceDevice(
    node({ dataBinding: tagIds.map((tagId) => rule({ tagId })) }),
    from,
    to,
  )
  assert.deepEqual(next.dataBinding!.map(({ tagId }) => tagId), tagIds)
})

test('texts use the new device name and label', () => {
  const next = replaceDevice(
    node({ name: 'pump_1 温度', text: '1 号泵 / 11 号泵 / pump_10', title: '1 号泵温度', url: '/pump_1.png' }),
    from,
    to,
  )
  assert.equal(next.name, 'pump_2 温度')
  assert.equal(next.text, '2 号泵 / 11 号泵 / pump_10')
  assert.equal(next.title, '2 号泵温度')
  assert.equal(next.url, '/pump_1.png')
  assert.equal(replaceDevice(node({ url: '/cam/pump_1', sourceKind: 'url' }), from, to).url, '/cam/pump_2')
  // 交换名称时只替换一次。
  const swapped = replaceDevice(node({ text: 'A B' }), { device: 'A', label: 'B' }, { device: 'B', label: 'C' })
  assert.equal(swapped.text, 'B C')
})

test('used devices are found, ignoring inactive formulas and parameters', () => {
  const nodes = [
    node({ dataBinding: [rule({ tagId: 'env.temp' }), rule({ tagId: 'pump_1.temp' })] }),
    node({
      dataBinding: [
        rule({ tagId: 'pump_1.run', expression: '${old.x}' }),
        rule({ tagId: '${$dev}.temp' }),
        rule({ tagId: '' }),
      ],
    }),
  ]
  assert.deepEqual(findDevices(nodes), [
    { device: 'pump_1', signals: ['temp', 'run'], count: 2 },
    { device: 'env', signals: ['temp'], count: 1 },
  ])
  assert.deepEqual(getUsedTagIds(nodes), ['env.temp', 'pump_1.temp', 'pump_1.run', '${$dev}.temp'])
})

test('similar devices have every signal and are sorted by number', () => {
  const tags = ['pump_10', 'pump_2', 'pump_1'].flatMap((id) => [`${id}.temp`, `${id}.run`])
  const usage = { device: 'pump_1', signals: ['temp', 'run'], count: 2 }
  assert.deepEqual(findSimilarDevices([...tags, 'fan_1.run', 'plain'], usage), ['pump_2', 'pump_10'])
})

test('labels follow the device number', () => {
  assert.equal(deriveDeviceLabel('1 号泵', 'pump_01', 'pump_12'), '12 号泵')
  assert.equal(deriveDeviceLabel('3 区 01 号泵', 'pump_01', 'pump_02'), '3 区 02 号泵')
  assert.equal(deriveDeviceLabel('循环泵', 'pump_01', 'pump_02'), '')
  assert.equal(deriveDeviceLabel('1 号泵', 'pump', 'pump_02'), '')
  const nodes = [node({ text: '{value} 1' }), node({ children: [node({ text: '1 号泵' })] })]
  assert.equal(findDeviceLabel(nodes, 'pump_01'), '1 号泵')
  assert.equal(findDeviceLabel(nodes, 'pump_02'), '')
  const find = (...labels: string[]) =>
    findDeviceLabel(labels.map((label) => node({ label })), 'pump_01')
  assert.equal(find('1 号泵温度'), '1 号泵温度')
  assert.equal(find('1 号泵温度', '循环水', '1 号泵压力'), '1 号泵')
  assert.equal(find('1 号泵', '1 号泵温度'), '1 号泵')
  assert.equal(find('1 号泵', '1#水箱', '设备 1'), '1 号泵')
})

test('invalid device names are explained', () => {
  assert.equal(getDeviceNameProblem('area1.pump_01'), '')
  for (const name of ['a b', 'a,b', 'a/b', 'a#', '${$dev}', '.a', 'a.']) {
    assert.match(getDeviceNameProblem(name), /不能/)
  }
})
