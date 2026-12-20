import test from 'node:test'
import assert from 'node:assert/strict'

import { BoardDocumentError, parseBoardDocument } from '../../utils/boardDocuments.ts'
import { RuntimeEngine } from '../RuntimeEngine.ts'
import { installKonvaTestEnvironment } from '../testing/konvaTestEnvironment.ts'
import type { CommandConfirmRequest } from '../types.ts'
import { parseDeviceTemplate } from './deviceTemplate.ts'
import type { DeviceTemplate } from './deviceTemplate.ts'
import { expandTemplates, getUsedTemplateIds } from './expandTemplates.ts'

const RAW_TEMPLATE = {
  id: 'tpl-pump',
  name: '水泵',
  width: 200,
  height: 240,
  params: [
    { name: '$dev', label: '设备名', type: 'device' },
    { name: '$name', label: '标题', type: 'text', defaultValue: '水泵' },
  ],
  signals: [{ name: 'temp', label: '温度', dataType: 'number', unit: '°C' }],
  nodes: [
    {
      id: 'temp',
      name: '温度',
      component: 'arc-text',
      x: 10,
      y: 20,
      scaleX: 2,
      scaleY: 2,
      text: '${$name}',
      dataBinding: [
        {
          id: 'b',
          property: 'fill',
          mode: 'expression',
          expression: "${$dev}.temp > 60 ? '#ff0000' : '#000000'",
          enabled: true,
        },
      ],
    },
    {
      id: 'start',
      name: '启动',
      component: 'arc-button',
      x: 10,
      y: 100,
      groupId: 'g',
      events: [
        {
          id: 'e',
          trigger: 'click',
          steps: [
            { id: 's', type: 'send-command', tagId: '${$dev}.start', value: true },
            { id: 'm', type: 'open-modal', targetNodeId: 'modal' },
          ],
        },
      ],
    },
    { id: 'modal', component: 'arc-modal-iframe', screenId: 'detail' },
    {
      id: 'pipe',
      component: 'arc-pipeline',
      points: [0, 0, 50, 0],
      startLink: { nodeId: 'start', portId: 'right' },
      endLink: { nodeId: 'elsewhere', portId: 'left' },
    },
  ],
}
const template = parseDeviceTemplate(RAW_TEMPLATE)

const device = (id: string, contextVars: Record<string, string>, patch: object = {}) => ({
  id,
  name: `${id} 号泵`,
  component: 'device-template',
  templateId: 'tpl-pump',
  contextVars,
  ...patch,
})
const expand = (nodes: object[], templates: DeviceTemplate[] = [template]) =>
  expandTemplates(
    parseBoardDocument({ nodes }),
    new Map(templates.map((item) => [item.id, item])),
  )

test('a template is checked and completed when it is read', () => {
  assert.deepEqual(template.signals, [
    { name: 'temp', label: '温度', dataType: 'number', unit: '°C', required: true },
  ])
  assert.deepEqual(parseDeviceTemplate(template), template)

  const invalid: Array<[object, RegExp]> = [
    [{ nodes: undefined }, /不是有效的设备模板/],
    [{ id: ' ' }, /缺少标识/],
    [{ width: 0 }, /宽度无效/],
    [{ version: 99 }, /版本/],
    [{ params: [{ name: '$a b', type: 'text' }] }, /参数名/],
    [{ params: [{ name: 'a', type: 'color' }] }, /类型无效/],
    [{ signals: [{ name: 'motor.temp', dataType: 'number' }] }, /信号名/],
    [{ signals: [RAW_TEMPLATE.signals[0], RAW_TEMPLATE.signals[0]] }, /重复/],
    [{ nodes: [device('a', {})] }, /不能再放设备模板/],
  ]
  for (const [patch, message] of invalid) {
    assert.throws(
      () => parseDeviceTemplate({ ...RAW_TEMPLATE, ...patch }),
      (error) => error instanceof BoardDocumentError && message.test(error.message),
    )
  }
})

test('devices are placed, scaled and given stable ids of their own', () => {
  const nodes = [
    device('1', { $dev: 'pump_01' }, { x: 100, y: 50, scaleX: 0.5, scaleY: 0.5 }),
    { id: 'box', component: 'konva-rect', children: [device('2', { $dev: 'pump_02' })] },
  ]
  const { document, problems } = expand(nodes)
  assert.deepEqual(problems, [])
  assert.deepEqual(expand(nodes).document, document)
  const [temp, start, modal, pipe, box] = document.nodes
  assert.deepEqual(
    [temp!.id, temp!.name, temp!.x, temp!.y, temp!.scaleX],
    ['1/temp', '1 号泵 / 温度', 105, 60, 1],
  )
  assert.equal(start!.groupId, '1/g')
  // 弹窗和连接指向同一台设备中的图元，模板之外的连接断开。
  const [, open] = start!.events![0]!.steps
  assert.equal(open!.type === 'open-modal' && open!.targetNodeId, modal!.id)
  assert.equal(pipe!.startLink!.nodeId, '1/start')
  assert.equal(pipe!.endLink, undefined)
  assert.equal(box!.children![0]!.id, '2/temp')
  assert.deepEqual(getUsedTemplateIds(parseBoardDocument({ nodes })), ['tpl-pump'])
  assert.equal(template.nodes[0]!.x, 10)
})

test('an unavailable template leaves a placeholder and the rest of the screen', () => {
  const nodes = [device('1', {}), { id: 'text', component: 'arc-text' }, device('2', {}, { templateId: '' })]
  const { document, problems } = expand(nodes, [])
  assert.deepEqual(document.nodes.map(({ id }) => id), ['1', 'text', '2'])
  assert.deepEqual(problems.map(({ nodeId, message }) => [nodeId, message]), [
    ['2', '没有选择设备模板'],
  ])
})

test('a hidden device is not shown', () => {
  const hidden = device('1', { $dev: 'pump_01' }, { properties: { visible: false } })
  assert.deepEqual(expand([hidden]).document.nodes, [])
})

class TestRuntimeEngine extends RuntimeEngine {
  getView(id: string) {
    return this.runtimeViews.get(id)!
  }
}

const run = (t: test.TestContext, nodes: object[], screenVars: Record<string, string> = {}) => {
  const environment = installKonvaTestEnvironment()
  const asked: CommandConfirmRequest[] = []
  const sent: unknown[] = []
  const runtime = new TestRuntimeEngine(
    environment.createContainer(800, 600),
    {
      confirmCommand: (request) => {
        asked.push(request)
        return true
      },
    },
    {
      commandGateway: {
        execute: async ({ payload }) => {
          sent.push(payload)
          return { ok: true }
        },
      },
    },
  )
  t.after(() => {
    runtime.destroy()
    environment.settleAnimationFrames()
    environment.restore()
  })
  const { document, problems } = expand(nodes)
  runtime.loadDocument(document, screenVars)
  const push = (values: Record<string, unknown>) => {
    runtime.pushTelemetry(values)
    environment.settleAnimationFrames()
  }
  return { runtime, push, asked, sent, problems }
}

test('each device shows its own data and commands only itself', async (t) => {
  const { runtime, push, asked, sent } = run(t, [
    device('1', { $dev: 'pump_01', $name: '一号' }),
    device('2', { $dev: 'pump_02' }),
  ])
  assert.equal(runtime.getView('1/temp').text, '一号')
  assert.equal(runtime.getView('2/temp').text, '水泵')
  push({ 'pump_01.temp': 20, 'pump_02.temp': 80 })
  assert.equal(runtime.getView('1/temp').fill, '#000000')
  assert.equal(runtime.getView('2/temp').fill, '#ff0000')

  await runtime.dispatchNodeTrigger('2/start', 'click')
  assert.equal(asked[0]!.nodeName, '2 号泵 / 启动')
  assert.deepEqual(sent, [{ tagId: 'pump_02.start', value: true }])
})

test('a device without a name never uses the one of the screen', async (t) => {
  const { runtime, push, sent, problems } = run(t, [device('5', { $dev: ' ' })], { $dev: 'pump_01' })
  assert.deepEqual(problems.map(({ message }) => message), ['没有填写设备名'])
  await runtime.dispatchNodeTrigger('5/start', 'click')
  assert.deepEqual(sent, [])
  push({ 'pump_01.temp': 80 })
  assert.notEqual(runtime.getView('5/temp').fill, '#ff0000')
  // 缺的是设备的参数，不是画面的参数。
  assert.deepEqual(runtime.getMissingVariables(), [])
})

test('parameters can use the parameters of the screen', async (t) => {
  const nodes = [device('1', { $dev: '${$line}_pump' })]
  const filled = run(t, nodes, { $line: 'a' })
  await filled.runtime.dispatchNodeTrigger('1/start', 'click')
  assert.deepEqual(filled.sent, [{ tagId: 'a_pump.start', value: true }])

  const missing = run(t, nodes, { $dev: 'pump_01' })
  await missing.runtime.dispatchNodeTrigger('1/start', 'click')
  assert.deepEqual(missing.sent, [])
  assert.deepEqual(missing.runtime.getMissingVariables(), ['$line'])
})

test('text parameters may be empty', () => {
  const untitled = { ...template, params: [{ ...template.params[1]!, defaultValue: '' }] }
  const { document, problems } = expand([device('1', {})], [parseDeviceTemplate(untitled)])
  assert.deepEqual(problems, [])
  assert.equal(document.nodes[0]!.contextVars!.$name, '')
})

test('one hundred devices with ten shapes each are expanded quickly', () => {
  const shapes = Array.from({ length: 10 }, (_, index) => ({ id: `n${index}`, component: 'konva-rect' }))
  const large = parseDeviceTemplate({ ...RAW_TEMPLATE, nodes: shapes })
  const devices = Array.from({ length: 100 }, (_, index) => device(`d${index}`, { $dev: `p${index}` }))
  const start = performance.now()
  assert.equal(expand(devices, [large]).document.nodes.length, 1000)
  assert.ok(performance.now() - start < 1000)
})
