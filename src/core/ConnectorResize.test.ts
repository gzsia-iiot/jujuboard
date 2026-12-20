import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode } from './types.ts'

const LINES = ['arc-line', 'arc-arrow', 'arc-pipeline']

const node = (id: string, component: string, patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component,
  x: 100,
  y: 100,
  width: 200,
  height: 1,
  points: [0, 0, 200, 0],
  properties: { visible: true },
  ...patch,
})

class TestEditor extends EditorEngine {
  getAnchors() {
    return this.stage.findOne<Konva.Transformer>('Transformer')!.enabledAnchors()
  }

  getPoints(id: string) {
    const item = this.konvaNodeMap.get(id)!
    const line = item instanceof Konva.Group ? item.findOne<Konva.Line>('.line')! : (item as Konva.Line)
    return line.points()
  }

  /** 与拖动控制点相同：选框改变大小，再结束操作。 */
  resize(change: { x?: number; y?: number; width?: number; height?: number }) {
    const transformer = this.stage.findOne<Konva.Transformer>('Transformer')!
    const items = transformer.nodes()
    items.forEach((item) => item.fire('transformstart'))
    const { x, y, width, height, rotation } = transformer._getNodeRect()
    transformer._fitNodesInto({ x, y, width, height, rotation, ...change }, {} as never)
    items.forEach((item) => item.fire('transformend'))
  }
}

const setup = (t: test.TestContext, nodes: BoardNode[]) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const editor = new TestEditor(environment.createContainer(), {}, { bindKeyboard: false })
  t.after(() => editor.destroy())
  editor.loadDocument(createBoardDocument({ nodes }))
  return {
    editor,
    size: (id: string) => {
      const { x, y, width, points } = editor.exportDocument().nodes.find((item) => item.id === id)!
      return { x, y, width, points }
    },
  }
}

test('a connector is edited by its points, while several nodes are still resized together', (t) => {
  const { editor, size } = setup(t, [
    ...LINES.map((component) => node(component, component)),
    node('bent', 'arc-pipeline', { height: 80, points: [0, 0, 100, 0, 200, 80] }),
    node('rect', 'konva-rect', { height: 80 }),
  ])
  for (const id of [...LINES, 'bent']) {
    editor.selectNodes([id])
    assert.deepEqual(editor.getAnchors(), [], id)
  }
  editor.selectNodes(['bent', 'rect'])
  assert.equal(editor.getAnchors().length, 8)
  editor.resize({ width: 400, height: 160 })
  assert.deepEqual(size('bent').points, [0, 0, 200, 0, 400, 160])
  editor.undo()
  assert.deepEqual(size('bent').points, [0, 0, 100, 0, 200, 80])
})

test('editing the width or height stretches the points', (t) => {
  const { editor } = setup(t, [
    ...LINES.map((component) => node(component, component)),
    node('bent', 'arc-line', { height: 80, points: [0, 0, 100, 0, 200, 80] }),
  ])
  for (const id of LINES) {
    editor.updateNodesWithHistory([{ id: id, props: { width: 320 } }])
    assert.deepEqual(editor.getPoints(id), [0, 0, 320, 0], id)
    editor.undo()
    assert.deepEqual(editor.getPoints(id), [0, 0, 200, 0], id)
  }
  editor.updateNodesWithHistory([{ id: 'bent', props: { height: 40 } }])
  assert.deepEqual(editor.getPoints('bent'), [0, 0, 100, 0, 200, 40])
})
