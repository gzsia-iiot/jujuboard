import test from 'node:test'
import assert from 'node:assert/strict'

import { getNodeConfig } from '../views/editor/properties/config/definitions.js'
import { parseBoardDocument } from '../utils/boardDocuments.ts'
import { findDeviceLabel, findDevices, replaceDevice } from '../utils/deviceReplace.ts'
import { getBindableProps } from './components/registry.ts'
import { EditorEngine } from './EditorEngine.ts'
import { normalizeKonvaNodeTransform } from './Node.ts'
import { createTemplateNode } from './templates/createTemplate.ts'
import { parseDeviceTemplate } from './templates/deviceTemplate.ts'
import { detachDevice } from './templates/expandTemplates.ts'
import { setCachedTemplates } from './templates/templateCache.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

const template = parseDeviceTemplate({
  id: 'tpl',
  name: '水泵',
  width: 100,
  height: 50,
  params: [
    { name: '$dev', label: '设备名', type: 'device' },
    { name: '$name', label: '标题', type: 'text', defaultValue: '水泵' },
  ],
  nodes: [
    { id: 't', component: 'arc-text', text: '${$name}', width: 100, height: 20 },
    { id: 'f', component: 'arc-fan', y: 20, width: 30, height: 30, running: true },
    { id: 'i', component: 'arc-iframe', x: 50, y: 20, width: 50, height: 30 },
  ],
})
const device = (id: string, contextVars: Record<string, string> = {}) =>
  createTemplateNode(template, contextVars, id)

class TestEditor extends EditorEngine {
  getNode(id: string): any {
    return this.konvaNodeMap.get(id)
  }
  getTransformer(): any {
    return this.stage.findOne('Transformer')
  }
}

const setup = (t: test.TestContext, nodes: object[]) => {
  const environment = installKonvaTestEnvironment()
  setCachedTemplates([template])
  const editor = new TestEditor(environment.createContainer())
  t.after(() => {
    editor.destroy()
    setCachedTemplates([])
    environment.settleAnimationFrames()
    environment.restore()
  })
  editor.loadDocument(parseBoardDocument({ nodes }))
  const getIds = () => editor.exportDocument().nodes.map(({ id }) => id)
  return { editor, getIds }
}

test('a device is drawn as one shape with its own title', (t) => {
  const { editor } = setup(t, [device('1', { $dev: 'pump_01', $name: '1 号泵' })])
  const content = () => editor.getNode('1').findOne('.template-content')
  const getTitle = () => content().findOne('Text')?.text()
  assert.equal(content().getChildren().length, 3)
  assert.equal(content().listening(), false)
  assert.equal(getTitle(), '1 号泵')
  // 里面的图元不能单独选中，也不出现在画面中。
  assert.deepEqual(editor.exportDocument().nodes.length, 1)

  editor.updateNodeProps('1', { contextVars: { $dev: 'pump_02', $name: '2 号泵' } })
  assert.equal(content().getChildren().length, 3)
  assert.equal(getTitle(), '2 号泵')
  editor.undo()
  assert.equal(getTitle(), '1 号泵')
})

test('an unavailable template is drawn as a placeholder and kept', (t) => {
  const missing = { ...device('1', { $dev: 'pump_01' }), templateId: 'gone' }
  const { editor } = setup(t, [missing])
  assert.match(editor.getNode('1').findOne('.label').text(), /设备模板不可用：pump_01/)
  assert.equal(editor.exportDocument().nodes[0]!.templateId, 'gone')
})

test('devices keep their proportions and cannot be rotated', (t) => {
  const { editor } = setup(t, [device('1'), { id: 'r', component: 'konva-rect', width: 9, height: 9 }])
  const transformer = editor.getTransformer()
  const getOptions = () => [
    transformer.keepRatio(),
    transformer.rotateEnabled(),
    transformer.enabledAnchors().length,
  ]
  editor.selectNodes(['r'])
  const free = getOptions()
  editor.selectNodes(['1'])
  assert.deepEqual(getOptions(), [true, false, 4])
  editor.selectNodes(['1', 'r'])
  assert.deepEqual(getOptions(), [true, false, 4])
  editor.selectNodes(['r'])
  assert.deepEqual([getOptions(), free], [[false, true, 8], [false, true, 8]])

  const node = editor.getNode('1')
  node.setAttrs({ scaleX: 1.50004, scaleY: 1.50004, x: 3.3 })
  const props = normalizeKonvaNodeTransform(node, device('1'))
  assert.deepEqual([props.x, props.scaleX, props.scaleY], [3, 1.5, 1.5])
  const keys = getNodeConfig(device('1')).flatMap((group: any) =>
    group.items.map(({ key }: { key: string }) => key),
  )
  assert.ok(keys.includes('x') && !keys.includes('rotation'))
  assert.deepEqual(getBindableProps(device('1')), [])
})

test('the selection is replaced in one step and keeps its place in the order', (t) => {
  const shape = (id: string, patch = {}) => ({ id, component: 'konva-rect', ...patch })
  const { editor, getIds } = setup(t, ['a', 'b', 'c', 'd', 'e'].map((id) => shape(id)))
  editor.selectNodes(['b', 'd'])
  assert.equal(editor.replaceSelectedNodes(device('new')), true)
  assert.deepEqual(getIds(), ['a', 'c', 'new', 'e'])
  assert.deepEqual(editor.getSelectedNodeIds(), ['new'])
  editor.undo()
  assert.deepEqual(getIds(), ['a', 'b', 'c', 'd', 'e'])
  editor.redo()
  assert.deepEqual(getIds(), ['a', 'c', 'new', 'e'])

  editor.setNodesLocked(['a'], true)
  editor.selectNodes(['a'])
  assert.equal(editor.replaceSelectedNodes(device('other')), false)
})

test('detached devices become ordinary shapes in the same place and order', (t) => {
  const shape = (id: string) => ({ id, component: 'konva-rect' })
  const placed = { ...device('1', { $dev: 'pump_01', $name: '1 号泵' }), x: 10, scaleX: 2, scaleY: 2 }
  const { editor, getIds } = setup(t, [
    shape('a'),
    placed,
    { ...shape('b'), children: [{ ...device('2', { $dev: 'pump_02' }), x: 300 }] },
  ])
  const detach = () =>
    editor.expandNodes(
      new Map([
        ['2', detachDevice(device('2', { $dev: 'pump_02' }), template)],
        ['1', detachDevice(placed, template)],
      ]),
    )
  const before = getIds()
  assert.equal(detach(), true)
  const { nodes } = editor.exportDocument()
  assert.deepEqual(
    nodes.map(({ component }) => component),
    ['konva-rect', 'arc-text', 'arc-fan', 'arc-iframe', 'konva-rect'],
  )
  const [, title, fan, frame, group] = nodes
  assert.deepEqual([title!.text, title!.x, fan!.y, frame!.scaleX], ['1 号泵', 10, 40, 2])
  assert.ok(title!.groupId && title!.groupId === frame!.groupId)
  assert.equal(group!.children!.length, 3)
  assert.equal(editor.getSelectedNodeIds().length, 6)
  editor.undo()
  assert.deepEqual(getIds(), before)
  assert.equal(editor.exportDocument().nodes[2]!.children![0]!.id, '2')
  editor.redo()
  assert.equal(getIds().length, 5)

  editor.undo()
  editor.setNodesLocked(['1'], true)
  assert.equal(detach(), false)
})

test('several devices are generated from one that uses a template', (t) => {
  const { editor } = setup(t, [device('1', { $dev: 'pump_01', $name: '1 号泵' })])
  setCachedTemplates([
    {
      ...template,
      signals: [
        { name: 'run', label: '运行', dataType: 'boolean', unit: '', required: true },
        { name: 'high', label: '上限', dataType: 'number', unit: '', required: false },
      ],
    },
  ])
  const { nodes } = editor.exportDocument()
  assert.deepEqual(findDevices(nodes), [{ device: 'pump_01', signals: ['run'], count: 1 }])
  assert.equal(findDeviceLabel(nodes, 'pump_01'), '1 号泵')
  const copy = replaceDevice(
    nodes[0]!,
    { device: 'pump_01', label: '1 号泵' },
    { device: 'pump_02', label: '2 号泵' },
  )
  assert.deepEqual(copy.contextVars, { $dev: 'pump_02', $name: '2 号泵' })
  assert.deepEqual([copy.name, copy.templateId], ['2 号泵', 'tpl'])
})
