import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode, LayerItem } from './types.ts'

const COUNT = 20
const ids = Array.from({ length: COUNT }, (_, index) => `n${index}`)
const selected = ids.slice(5, 15)

class TestEditor extends EditorEngine {
  getNode(id: string): any {
    return this.konvaNodeMap.get(id)
  }

  getTransformer(): any {
    return this.stage.findOne('Transformer')
  }

  /** 画布中的实际层级，用来和文档顺序对照。 */
  getCanvasOrder() {
    return this.mainLayer.getChildren().map((node) => node.id())
  }
}

const node = (id: string, index: number, patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component: 'konva-rect',
  x: index * 10,
  y: index * 5,
  width: 8,
  height: 4,
  properties: { visible: true },
  ...patch,
})

// 撤销后可能留下值为 undefined 的字段，保存时会被忽略，按保存后的内容比较。
const toSaved = (nodes: BoardNode[]): BoardNode[] => JSON.parse(JSON.stringify(nodes))

const setup = (t: test.TestContext, patch: (index: number) => Partial<BoardNode> = () => ({})) => {
  const environment = installKonvaTestEnvironment()
  const calls = { nodes: 0, layers: 0, domWidgets: 0 }
  let nodes: BoardNode[] = []
  let layers: LayerItem[] = []
  let nextId = 0
  const editor = new TestEditor(
    environment.createContainer(),
    {
      onNodesChange: (value) => {
        calls.nodes += 1
        nodes = value
      },
      onLayerChange: (value) => {
        calls.layers += 1
        layers = value
      },
      onDomWidgetsChange: () => {
        calls.domWidgets += 1
      },
    },
    { createId: () => `copy-${nextId++}` },
  )
  t.after(() => {
    editor.destroy()
    environment.settleAnimationFrames()
    environment.restore()
  })
  editor.loadDocument(
    createBoardDocument({ nodes: ids.map((id, index) => node(id, index, patch(index))) }),
  )
  editor.selectNodes(selected)
  const getNodes = () => toSaved(editor.exportDocument().nodes)
  /** 执行一次操作，检查只通知一次，且通知内容、图层和画布都是最终状态。 */
  const runOnce = (label: string, operation: () => unknown, { hasLayers = false } = {}) => {
    Object.assign(calls, { nodes: 0, layers: 0, domWidgets: 0 })
    operation()
    assert.equal(calls.nodes, 1, label)
    assert.equal(calls.layers, hasLayers ? 1 : 0, label)
    assert.ok(calls.domWidgets <= 1, label)
    assert.deepEqual(toSaved(nodes), getNodes(), label)
    assert.deepEqual(editor.getCanvasOrder(), nodes.map(({ id }) => id), label)
    if (hasLayers) assert.deepEqual(layers.map(({ id }) => id), nodes.map(({ id }) => id), label)
  }
  return { editor, calls, runOnce, getNodes }
}

test('batch property changes, undo and redo notify once with the final state', (t) => {
  const { editor, runOnce, getNodes } = setup(t)
  const operations: Array<[string, () => unknown, boolean]> = [
    ['move', () => editor.updateNodesWithHistory(selected.map((id) => ({ id, props: { x: 1 } }))), false],
    ['align', () => editor.alignSelection('top'), false],
    ['group', () => editor.groupSelection(), true],
    ['lock', () => editor.toggleLockSelection(), true],
  ]
  for (const [label, operation, hasLayers] of operations) {
    const before = getNodes()
    runOnce(label, operation, { hasLayers })
    const after = getNodes()
    assert.notDeepEqual(after, before, label)
    runOnce(`undo ${label}`, () => editor.undo(), { hasLayers })
    assert.deepEqual(getNodes(), before, label)
    runOnce(`redo ${label}`, () => editor.redo(), { hasLayers })
    assert.deepEqual(getNodes(), after, label)
  }
})

test('deleting and duplicating many nodes notifies once and keeps the layer order', (t) => {
  const { editor, runOnce, getNodes } = setup(t)
  const before = getNodes()
  runOnce('delete', () => editor.removeSelectedNodes(), { hasLayers: true })
  assert.deepEqual(getNodes().map(({ id }) => id), ids.filter((id) => !selected.includes(id)))
  runOnce('undo delete', () => editor.undo(), { hasLayers: true })
  assert.deepEqual(getNodes(), before)

  editor.selectNodes(selected)
  runOnce('duplicate', () => editor.duplicateSelection(), { hasLayers: true })
  assert.equal(getNodes().length, COUNT + selected.length)
  assert.equal(editor.getSelectedNodeIds().length, selected.length)
  runOnce('undo duplicate', () => editor.undo(), { hasLayers: true })
  assert.deepEqual(getNodes(), before)
})

test('deleting many dom components updates the dom list once', (t) => {
  const { editor, calls } = setup(t, () => ({ component: 'arc-iframe' }))
  calls.domWidgets = 0
  editor.removeSelectedNodes()
  assert.equal(calls.domWidgets, 1)
  editor.undo()
  assert.equal(calls.domWidgets, 2)
})

test('the selection box is measured once per batch and follows the nodes', (t) => {
  const { editor } = setup(t)
  const transformer = editor.getTransformer()
  const measure = transformer.__getNodeRect
  let measured = 0
  transformer.__getNodeRect = function (...args: unknown[]) {
    measured += 1
    return measure.apply(this, args)
  }

  const startX = transformer.x()
  measured = 0
  editor.updateNodesWithHistory(
    selected.map((id, index) => ({ id, props: { x: 300 + index * 10 } })),
  )
  assert.equal(measured, 1)
  assert.equal(transformer.x(), 300)
  editor.undo()
  assert.equal(transformer.x(), startX)

  const lead = editor.getNode(selected[0]!)
  lead.fire('dragstart')
  lead.x(lead.x() + 100)
  measured = 0
  lead.fire('dragmove')
  assert.equal(measured, 1)
  assert.equal(transformer.x(), lead.x())
  lead.fire('dragend')
})

test('resizing many nodes is undone with one step', (t) => {
  const { editor, runOnce, getNodes } = setup(t, (index) =>
    index === 6 ? { component: 'arc-iframe' } : {},
  )
  editor.updateNodeProps('n0', { x: 77 })
  const before = getNodes()
  const nodes = selected.map((id) => editor.getNode(id))

  // 与 Konva 选框的触发顺序一致：先改完全部节点，再逐个触发结束事件。
  nodes.forEach((item) => item.fire('transformstart'))
  nodes.forEach((item) => {
    item.scale({ x: 2, y: 2 })
    item.x(item.x() * 2)
    item.fire('transform')
  })
  runOnce('resize', () => nodes.forEach((item) => item.fire('transformend')))
  const after = getNodes()
  selected.forEach((id, index) => {
    const item = after.find((value) => value.id === id)!
    assert.equal(item.x, (index + 5) * 20)
  })
  assert.equal(after[6]!.width, 20)

  runOnce('undo resize', () => editor.undo())
  assert.deepEqual(getNodes(), before)
  runOnce('redo resize', () => editor.redo())
  assert.deepEqual(getNodes(), after)
  editor.undo()
  editor.undo()
  assert.equal(getNodes()[0]!.x, 0)
})

test('undoing the first resize restores the original size and rotation', (t) => {
  const { editor, getNodes } = setup(t)
  const before = getNodes()
  const item = editor.getNode('n0')
  item.fire('transformstart')
  item.setAttrs({ scaleX: 3, scaleY: 2, rotation: 45 })
  item.fire('transformend')
  const { width, height, scaleX, scaleY } = getNodes()[0]!
  assert.deepEqual([width, height, scaleX, scaleY], [24, 8, 1, 1])

  editor.undo()
  assert.deepEqual(getNodes(), before)
  assert.deepEqual([item.width(), item.height(), item.rotation()], [8, 4, 0])
  editor.redo()
  assert.deepEqual([item.width(), item.height(), item.rotation()], [24, 8, 45])
})

test('a failed batch still reports the real state and later changes keep notifying', (t) => {
  const { editor, calls, runOnce } = setup(t)
  const broken = editor.getNode(selected[3]!)
  broken.draggable = () => {
    throw new Error('broken node')
  }
  calls.nodes = 0
  assert.throws(
    () => editor.updateNodesWithHistory(selected.map((id) => ({ id, props: { x: 1 } }))),
    /broken node/,
  )
  assert.equal(calls.nodes, 1)
  delete broken.draggable
  runOnce('after failure', () => editor.updateNodeProps('n0', { x: 99 }))
})
