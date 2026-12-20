import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode } from './types.ts'

const node = (id: string, x: number, y: number, patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component: 'konva-rect',
  x,
  y,
  width: 100,
  height: 50,
  properties: { visible: true },
  ...patch,
})

const setup = (t: test.TestContext, ...nodes: BoardNode[]) => {
  const environment = installKonvaTestEnvironment()
  const editor = new EditorEngine(environment.createContainer(), {}, { bindKeyboard: false })
  t.after(() => {
    editor.destroy()
    environment.restore()
  })
  editor.loadDocument(
    createBoardDocument({ nodes, canvasState: { width: 400, height: 300, snapToGrid: true } }),
  )
  return {
    editor,
    positions: () => editor.exportDocument().nodes.map(({ x, y }) => [x, y]),
    press: (key: string, shiftKey = false) =>
      editor.handleKeydown({ key, shiftKey, preventDefault: () => {} } as KeyboardEvent),
  }
}

test('arrow keys move the selection by one pixel, or ten with shift', (t) => {
  const { editor, positions, press } = setup(t, node('a', 20, 20), node('b', 200, 100))
  editor.selectNodes(['a'])
  press('ArrowRight')
  press('ArrowDown', true)
  assert.deepEqual(positions(), [[21, 30], [200, 100]])
  press('ArrowLeft', true)
  press('ArrowUp')
  assert.deepEqual(positions(), [[11, 29], [200, 100]])
  assert.deepEqual(editor.getViewport(), { x: 0, y: 0, scale: 1 })

  editor.selectAllNodes()
  press('ArrowRight')
  assert.deepEqual(positions(), [[12, 29], [201, 100]])
})

test('arrow keys pan the canvas when nothing is selected', (t) => {
  const { editor, positions, press } = setup(t, node('a', 20, 20))
  press('ArrowRight')
  press('ArrowUp')
  assert.deepEqual(editor.getViewport(), { x: -20, y: 20, scale: 1 })
  assert.deepEqual(positions(), [[20, 20]])
})

test('nudges stop at the canvas edge and keep the spacing of a selection', (t) => {
  const { editor, positions, press } = setup(t, node('a', 3, 20), node('b', 290, 100))
  editor.selectAllNodes()
  press('ArrowLeft', true)
  assert.deepEqual(positions(), [[0, 20], [287, 100]])
  assert.equal(editor.nudgeSelection(-1, 0), false)
  press('ArrowRight', true)
  press('ArrowRight', true)
  assert.deepEqual(positions(), [[13, 20], [300, 100]])
})

test('a node outside the canvas can be moved back', (t) => {
  const { editor, positions, press } = setup(t, node('a', -80, 20))
  editor.selectNodes(['a'])
  press('ArrowLeft')
  assert.deepEqual(positions(), [[-80, 20]])
  press('ArrowRight', true)
  assert.deepEqual(positions(), [[-70, 20]])
})

test('locked nodes are not nudged', (t) => {
  const { editor, positions, press } = setup(t, node('a', 20, 20, { locked: true }), node('b', 200, 100))
  editor.selectNodes(['a', 'b'], { direct: true, allowLocked: true })
  press('ArrowRight')
  assert.deepEqual(positions(), [[20, 20], [201, 100]])
  editor.selectNodes(['a'], { direct: true, allowLocked: true })
  press('ArrowRight')
  assert.deepEqual(positions(), [[20, 20], [201, 100]])
  assert.deepEqual(editor.getViewport(), { x: 0, y: 0, scale: 1 })
})

test('continuous nudges are undone together', (t) => {
  const { editor, positions } = setup(t, node('a', 20, 20), node('b', 200, 100))
  const x = () => positions().map((position) => position[0])
  editor.selectNodes(['a'])
  for (let step = 0; step < 5; step++) editor.nudgeSelection(1, 0, step * 900)
  editor.nudgeSelection(1, 0, 10_000)
  assert.deepEqual(x(), [26, 200])
  editor.undo()
  assert.deepEqual(x(), [25, 200])
  editor.undo()
  assert.deepEqual(x(), [20, 200])
  editor.redo()
  assert.deepEqual(x(), [25, 200])

  // 撤销、其他操作或换了图元之后，重新开始一步。
  editor.nudgeSelection(1, 0, 3700)
  editor.undo()
  assert.deepEqual(x(), [25, 200])
  editor.nudgeSelection(1, 0, 20_000)
  editor.updateNodeProps('a', { fill: '#fff' })
  editor.nudgeSelection(1, 0, 20_100)
  editor.undo()
  assert.deepEqual(x(), [26, 200])
  editor.selectNodes(['b'])
  editor.nudgeSelection(1, 0, 20_200)
  editor.undo()
  assert.deepEqual(x(), [26, 200])
})
