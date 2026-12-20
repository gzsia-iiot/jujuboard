import test from 'node:test'
import assert from 'node:assert/strict'
import type Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode } from './types.ts'

class TestEditor extends EditorEngine {
  getNode(id: string) {
    return this.konvaNodeMap.get(id) as Konva.Group
  }
}

const setup = (t: test.TestContext, component: string, patch: Partial<BoardNode> = {}) => {
  const environment = installKonvaTestEnvironment()
  const editor = new TestEditor(environment.createContainer(), {}, { bindKeyboard: false })
  t.after(() => {
    editor.destroy()
    environment.restore()
  })
  editor.loadDocument(createBoardDocument({
    nodes: [{
      id: 'a',
      name: 'a',
      component,
      x: 10,
      y: 20,
      width: 100,
      height: 40,
      properties: { visible: true },
      ...patch,
    }],
  }))
  const node = editor.getNode('a')
  return {
    editor,
    node,
    saved: () => editor.exportDocument().nodes[0]!,
    /** 与 Konva 选框相同：先改缩放比例，再依次触发事件。 */
    resize: (x: number, y: number) => {
      node.fire('transformstart')
      node.scale({ x, y })
      node.fire('transform')
      const live = [node.width(), node.height(), node.scaleX(), node.scaleY()]
      node.fire('transformend')
      return live
    },
  }
}

test('resizing changes the width and height instead of stretching the content', (t) => {
  for (const component of ['konva-rect', 'arc-text', 'arc-tags', 'arc-button', 'arc-image']) {
    const { editor, node, saved, resize } = setup(t, component, { fontSize: 16 })
    const before = saved()
    // 拖动过程中就要按真实宽高显示，不能松手后才变。
    assert.deepEqual(resize(2, 1.5), [200, 60, 1, 1], component)
    const { width, height, scaleX, scaleY } = saved()
    assert.deepEqual([width, height, scaleX, scaleY], [200, 60, 1, 1], component)
    if (component !== 'konva-rect' && component !== 'arc-image') {
      const label = node.findOne<Konva.Text>('.label')!
      // 变量图元的数值区域不包含两侧的内边距。
      const width = component === 'arc-tags' ? 200 - 12 * 2 : 200
      assert.deepEqual([label.width(), label.fontSize()], [width, 16], component)
    }
    editor.undo()
    assert.deepEqual(JSON.parse(JSON.stringify(saved())), before, component)
    assert.deepEqual([node.width(), node.height()], [100, 40], component)
  }
})

test('a second resize starts from the new size', (t) => {
  const { saved, resize } = setup(t, 'arc-button')
  resize(2, 1)
  resize(0.5, 2)
  assert.deepEqual([saved().width, saved().height], [100, 80])
})

test('circles and stars change their radius and can still become ellipses', (t) => {
  const circle = setup(t, 'konva-circle', { radius: 30 })
  circle.resize(2, 2)
  assert.deepEqual([circle.saved().radius, circle.saved().scaleX, circle.saved().scaleY], [60, 1, 1])
  circle.resize(1, 0.5)
  assert.deepEqual([circle.saved().radius, circle.saved().scaleY], [60, 0.5])
  circle.resize(2, 1)
  assert.deepEqual([circle.saved().radius, circle.saved().scaleY], [120, 0.5])
  circle.editor.undo()
  assert.deepEqual([circle.saved().radius, circle.saved().scaleY], [60, 0.5])

  const star = setup(t, 'konva-star', { innerRadius: 20, outerRadius: 50 })
  star.resize(1.5, 1.5)
  assert.deepEqual([star.saved().innerRadius, star.saved().outerRadius], [30, 75])
})

test('moving a node only changes its position', (t) => {
  const { editor, node, saved } = setup(t, 'konva-rect', { width: 33.5, rotation: 12.5 })
  const before = saved()
  node.fire('dragstart')
  node.position({ x: 50.4, y: 60 })
  node.fire('dragend')
  assert.deepEqual(saved(), { ...before, x: 50, y: 60 })
  editor.undo()
  assert.deepEqual(saved(), before)
})

test('the lamp of a status light can be enlarged and its text moves aside', (t) => {
  const { editor, node } = setup(t, 'arc-status-light', { width: 168, height: 60, radius: 14 })
  const layout = () => {
    const lamp = node.findOne<Konva.Circle>('.lamp')!
    const label = node.findOne<Konva.Text>('.label')!
    return { radius: lamp.radius(), lampEnd: lamp.x() + lamp.radius(), labelX: label.x() }
  }
  assert.deepEqual(layout(), { radius: 14, lampEnd: 34, labelX: 36 })
  editor.updateNodeProps('a', { radius: 40 })
  assert.deepEqual(layout(), { radius: 40, lampEnd: 86, labelX: 88 })
})
