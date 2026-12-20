import test from 'node:test'
import assert from 'node:assert/strict'

import { compileBinding } from '../bindings/BindingCompiler.ts'
import { parseBoardDocument } from '../../utils/boardDocuments.ts'
import type { BoardNode } from '../types.ts'
import { createTemplate, createTemplateNode } from './createTemplate.ts'
import { detachDevice, expandTemplates, getPreviewNodes } from './expandTemplates.ts'

const { nodes } = parseBoardDocument({
  nodes: [
    { id: 't', name: '1 号泵', component: 'arc-text', x: 100, y: 50, text: '1 号泵' },
    {
      id: 'v',
      name: '1 号泵温度',
      component: 'arc-tags',
      x: 100,
      y: 90,
      locked: false,
      dataBinding: [
        { id: 'a', property: 'value', mode: 'direct', tagId: 'pump_01.temp', enabled: true },
        {
          id: 'b',
          property: 'fill',
          mode: 'expression',
          expression: '${pump_01.temp} > ${pump_01.temp_high} + ${env.offset}',
          enabled: true,
        },
      ],
      children: [{ id: 'c', name: 'pump_01', component: 'konva-rect', x: 110, y: 95 }],
    },
    {
      id: 'f',
      name: '详情',
      component: 'arc-iframe',
      x: 100,
      y: 120,
      sourceKind: 'screen',
      screenId: 'pump_01-detail',
      events: [
        {
          id: 'e',
          trigger: 'click',
          steps: [
            { id: 's', type: 'send-command', tagId: 'pump_01.start', value: true },
            { id: 'n', type: 'navigate-screen', targetScreenId: 'x', params: { $dev: 'pump_01' } },
          ],
        },
      ],
    },
  ],
})

const create = (label = '1 号泵') =>
  createTemplate({
    id: 'tpl',
    name: '水泵',
    nodes,
    bounds: { x: 100, y: 50, width: 160.2, height: 120 },
    device: { device: 'pump_01', label },
    signals: [],
  })

const expandOne = (device: BoardNode) =>
  expandTemplates(parseBoardDocument({ nodes: [device] }), new Map([['tpl', create()]])).document.nodes

test('the device and its title become parameters', () => {
  const template = create()
  assert.deepEqual([template.width, template.height], [161, 120])
  assert.deepEqual(template.params.map(({ name }) => name), ['$dev', '$name'])
  const [text, value, frame] = template.nodes
  assert.deepEqual([text!.x, text!.y, text!.text], [0, 0, '${$name}'])
  assert.deepEqual([value!.name, value!.dataBinding![0]!.tagId], ['温度', '${$dev}.temp'])
  // 子图元的坐标也以画布为准。
  assert.deepEqual([value!.children![0]!.x, value!.children![0]!.name], [10, '矩形'])
  assert.equal(frame!.screenId, '${$dev}-detail')
  // 画面中的图元没有被改动。
  assert.equal(nodes[0]!.x, 100)
  assert.deepEqual(create('').params.map(({ name }) => name), ['$dev'])
})

test('a template used for another device behaves like a separately configured one', () => {
  const [, value, frame] = expandOne(
    createTemplateNode(create(), { $dev: 'pump_02', $name: '2 号泵' }, '1'),
  )
  const compile = (index: number) =>
    compileBinding('v', value!.dataBinding![index]!, { $dev: 'pump_02' })
  assert.deepEqual(compile(0).deps, ['pump_02.temp'])
  assert.deepEqual(compile(1).deps.sort(), ['env.offset', 'pump_02.temp', 'pump_02.temp_high'])
  assert.equal(compile(1).error, undefined)
  assert.equal(value!.name, '2 号泵 / 温度')
  assert.equal(frame!.screenId, 'pump_02-detail')
})

test('replacing the first device keeps the shapes where they were', () => {
  const device = { ...createTemplateNode(create(), { $dev: 'pump_01' }, '1'), x: 100, y: 50 }
  assert.deepEqual(
    expandOne(device).map(({ x, y }) => [x, y]),
    nodes.map(({ x, y }) => [x, y]),
  )
})

test('the preview shows values that are filled in and names of those that are not', () => {
  const preview = (vars: Record<string, string>) => {
    const [text, value] = getPreviewNodes(create(), vars)
    return [text!.text, value!.dataBinding![0]!.tagId]
  }
  assert.deepEqual(preview({ $dev: 'pump_02', $name: '2 号泵' }), ['2 号泵', 'pump_02.temp'])
  assert.deepEqual(preview({}), ['水泵', '设备名.temp'])
})

test('a detached device uses real values instead of parameters', () => {
  const detach = (contextVars: Record<string, string>) =>
    detachDevice(createTemplateNode(create(), contextVars, '1'), create())
  const result = detach({ $dev: 'pump_02', $name: '2 号泵' })
  assert.doesNotMatch(JSON.stringify(result), /\$dev\}|\$name\}|\$dev\./)
  const [text, value, frame] = result
  assert.deepEqual([text!.text, text!.contextVars], ['2 号泵', undefined])
  assert.deepEqual(
    value!.dataBinding!.map(({ tagId, expression }) => tagId || expression),
    ['pump_02.temp', '${pump_02.temp} > ${pump_02.temp_high} + ${env.offset}'],
  )
  const [command, navigate] = frame!.events![0]!.steps
  assert.equal(command!.type === 'send-command' && command!.tagId, 'pump_02.start')
  assert.deepEqual(navigate!.type === 'navigate-screen' && navigate!.params, { $dev: 'pump_02' })

  // 画面参数要到运行时才知道，仍作为变量保留。
  const [, linked] = detach({ $dev: '${$line}_pump' })
  assert.equal(linked!.dataBinding![0]!.tagId, '${$dev}.temp')
  assert.equal(linked!.contextVars!.$dev, '${$line}_pump')
  assert.throws(() => detach({}), /没有填写设备名/)
})
