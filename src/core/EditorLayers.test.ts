import test from 'node:test'
import assert from 'node:assert/strict'
import type Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode, DomWidgetSnapshot, LayerItem } from './types.ts'

class TestEditor extends EditorEngine {
  getNode(id: string) {
    return this.konvaNodeMap.get(id) as Konva.Group
  }

  getTransformedIds() {
    return this.stage.findOne<Konva.Transformer>('Transformer')!.nodes().map((node) => node.id())
  }
}

const createNode = (id: string, patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component: 'konva-rect',
  x: 0,
  y: 0,
  width: 100,
  height: 40,
  properties: { visible: true },
  ...patch,
})

const setup = (t: test.TestContext, ...nodes: BoardNode[]) => {
  const environment = installKonvaTestEnvironment()
  let layers: LayerItem[] = []
  let widget: DomWidgetSnapshot | null = null
  const editor = new TestEditor(
    environment.createContainer(),
    {
      onLayerChange: (next) => {
        layers = next
      },
      onDomWidgetChange: (next) => {
        widget = next
      },
    },
    { bindKeyboard: false },
  )
  t.after(() => {
    editor.destroy()
    environment.restore()
  })
  editor.loadDocument(createBoardDocument({ nodes }))
  return {
    editor,
    getLayers: () => layers,
    getWidget: () => widget!,
    saved: () => editor.exportDocument().nodes,
    /** 与图层列表点击一行相同。 */
    select: (...ids: string[]) => editor.selectNodes(ids, { direct: true, allowLocked: true }),
  }
}

const hidden = { properties: { visible: false } }

test('layers describe the hierarchy and follow lock, visibility and group changes', (t) => {
  const { editor, getLayers } = setup(t, createNode('a', { children: [createNode('a1')] }), createNode('b'))
  const states = () =>
    getLayers().map(({ id, parentId, visible, locked, groupId }) => [id, parentId, visible, locked, Boolean(groupId)])
  assert.deepEqual(states(), [
    ['a', null, true, false, false],
    ['a1', 'a', true, false, false],
    ['b', null, true, false, false],
  ])

  editor.setNodesVisible(['a1'], false)
  editor.setNodesLocked(['b'], true)
  assert.deepEqual(states().slice(1), [
    ['a1', 'a', false, false, false],
    ['b', null, true, true, false],
  ])
  editor.undo()
  editor.undo()
  editor.selectNodes(['a', 'b'])
  editor.groupSelection()
  assert.deepEqual(states().map((state) => state[4]), [true, false, true])
})

test('a hidden node is shown translucent only while it is selected', (t) => {
  for (const component of ['konva-rect', 'arc-text', 'arc-button', 'arc-status-light']) {
    const { editor, saved, select } = setup(t, createNode('a', { component, opacity: 0.8, text: 'A', ...hidden }), createNode('b'))
    const node = editor.getNode('a')
    const before = saved()
    // 矩形没有子图形；其他图元的文字也要一起显示。
    const label = node.getChildren?.().find((child) => child.name() === 'label') ?? node
    const look = () => [node.visible(), node.opacity(), label.visible()]

    assert.deepEqual(look(), [false, 0.8, false], component)
    select('a')
    assert.deepEqual(look(), [true, 0.4, true], component)
    assert.deepEqual(saved(), before, component)
    select('b')
    assert.deepEqual(look(), [false, 0.8, false], component)
    assert.deepEqual(saved(), before, component)
  }
})

test('editing a translucent node keeps it translucent and hidden in the document', (t) => {
  const { editor, saved, select } = setup(t, createNode('a', { component: 'arc-button', ...hidden }))
  const node = editor.getNode('a')
  const label = () => node.findOne<Konva.Text>('.label')!
  select('a')

  editor.updateNodeProps('a', { x: 30, opacity: 1 })
  assert.deepEqual([node.visible(), node.opacity(), label().visible()], [true, 0.4, true])

  node.fire('transformstart')
  node.scale({ x: 2, y: 1 })
  node.fire('transform')
  assert.equal(label().visible(), true)
  node.fire('transformend')
  const { width, opacity, properties } = saved()[0]!
  assert.deepEqual([width, opacity, properties.visible], [200, 1, false])
  assert.equal(label().visible(), true)

  editor.setNodesVisible(['a'], true)
  assert.deepEqual([node.visible(), node.opacity()], [true, 1])
  editor.undo()
  assert.deepEqual([node.visible(), node.opacity()], [true, 0.4])
  editor.removeSelectedNodes()
  editor.undo()
  assert.equal(editor.getNode('a').visible(), false)
})

test('hidden web components are also shown translucent while selected', (t) => {
  const { editor, getWidget, select } = setup(t, createNode('a', { component: 'arc-numeric-input', ...hidden }))
  select('a')
  assert.deepEqual([getWidget().visible, getWidget().opacity], [true, 0.4])
  editor.clearSelection()
  assert.deepEqual([getWidget().visible, getWidget().opacity], [false, 1])
})

test('locked nodes can be selected from the list but not resized, moved or hidden', (t) => {
  const { editor, saved, select } = setup(t, createNode('a', { locked: true }), createNode('b', { x: 300 }))
  select('a', 'b')
  assert.deepEqual(editor.getSelectedNodeIds(), ['a', 'b'])
  assert.deepEqual(editor.getTransformedIds(), ['b'])

  const lead = editor.getNode('b')
  lead.fire('dragstart')
  lead.position({ x: 350, y: 60 })
  lead.fire('dragmove')
  lead.fire('dragend')
  assert.deepEqual(saved().map(({ x, y }) => [x, y]), [[0, 0], [350, 60]])

  assert.equal(editor.setNodesVisible(['a'], false), false)
  editor.setNodesLocked(['a', 'b'], true)
  assert.deepEqual(editor.getTransformedIds(), [])
  editor.undo()
  assert.deepEqual(editor.getTransformedIds(), ['b'])
})

test('a layer can be renamed and the change undone', (t) => {
  const { editor, getLayers, saved } = setup(t, createNode('a'), createNode('b', { locked: true }))
  const names = () => getLayers().map(({ name }) => name)
  assert.equal(editor.renameNode('a', '  进水泵 '), true)
  assert.deepEqual(names(), ['进水泵', 'b'])
  assert.equal(saved()[0]!.name, '进水泵')

  // 空名称、没有变化和锁定的图元都不产生历史记录。
  assert.equal(editor.renameNode('a', '   '), false)
  assert.equal(editor.renameNode('a', '进水泵'), false)
  assert.equal(editor.renameNode('b', '出水泵'), false)
  editor.undo()
  assert.deepEqual(names(), ['a', 'b'])
})

test('layers can be moved next to others in one undo step', (t) => {
  const { editor, getLayers, saved } = setup(
    t,
    createNode('a'),
    createNode('b', { children: [createNode('b1'), createNode('b2')] }),
    createNode('c', { locked: true }),
    createNode('d'),
  )
  const order = () => getLayers().map(({ id }) => id).join()
  assert.equal(editor.moveNodesInLayers(['a'], ['c'], 'above'), true)
  assert.equal(order(), 'b,b1,b2,c,a,d')
  assert.deepEqual(editor.getNode('a').zIndex(), 4)
  assert.equal(editor.moveNodesInLayers(['d', 'c'], ['b', 'a'], 'below'), true)
  assert.equal(order(), 'c,d,b,b1,b2,a')
  editor.undo()
  assert.equal(order(), 'b,b1,b2,c,a,d')
  editor.undo()
  assert.equal(order(), 'a,b,b1,b2,c,d')

  assert.equal(editor.moveNodesInLayers(['b2'], ['b1'], 'below'), true)
  assert.deepEqual(saved()[1]!.children!.map(({ id }) => id), ['b2', 'b1'])

  // 位置没有变化、不在同一层或目标就是自己时不处理。
  assert.equal(editor.moveNodesInLayers(['a'], ['b'], 'below'), false)
  assert.equal(editor.moveNodesInLayers(['a'], ['b1'], 'above'), false)
  assert.equal(editor.moveNodesInLayers(['a'], ['a'], 'above'), false)
})

test('moving a layer keeps the order of interleaved group members', (t) => {
  const { editor, getLayers } = setup(
    t,
    createNode('x'),
    createNode('g1', { groupId: 'g' }),
    createNode('b'),
    createNode('g2', { groupId: 'g' }),
  )
  editor.moveNodesInLayers(['x'], ['b'], 'above')
  assert.equal(getLayers().map(({ id }) => id).join(), 'g1,b,x,g2')
})
