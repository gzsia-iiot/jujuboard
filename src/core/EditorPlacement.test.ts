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
  height: 60,
  strokeWidth: 1,
  stroke: '#000',
  properties: { visible: true },
  ...patch,
})

const setup = (t: test.TestContext, nodes: BoardNode[] = [], size = { width: 400, height: 300 }) => {
  const environment = installKonvaTestEnvironment()
  const editor = new EditorEngine(environment.createContainer(), {}, { bindKeyboard: false })
  t.after(() => {
    editor.destroy()
    environment.restore()
  })
  editor.loadDocument(createBoardDocument({ nodes, canvasState: size }))
  return {
    editor,
    positions: () => editor.exportDocument().nodes.map(({ x, y }) => [x, y]),
  }
}

test('dropped elements are kept inside the canvas and selected', (t) => {
  const { editor, positions } = setup(t)
  const drop = (id: string, x: number, y: number, patch: Partial<BoardNode> = {}) => {
    editor.dropNode(node(id, 0, 0, patch), { x, y })
    assert.deepEqual(editor.getSelectedNodeIds(), [id])
    return positions().at(-1)
  }
  assert.deepEqual(drop('inside', 50, 60), [50, 60])
  assert.deepEqual(drop('edge', 380, 290), [300, 240])
  assert.deepEqual(drop('outside', 900, -500), [300, 0])
  assert.deepEqual(drop('hidden', 900, 900, { component: 'arc-text', properties: { visible: false } }), [300, 240])
  assert.deepEqual(drop('large', 200, 200, { width: 1000, height: 60 }), [0, 200])
  // 圆形的坐标是圆心。
  assert.deepEqual(drop('circle', 0, 390, { component: 'konva-circle', radius: 30 }), [30, 270])
})

test('copies move towards the inside near the edge and never cover each other', (t) => {
  const { editor, positions } = setup(t, [node('a', 290, 235)])
  editor.selectNodes(['a'])
  for (let count = 0; count < 4; count++) editor.duplicateSelection()
  editor.selectNodes(['a'])
  editor.copySelection()
  for (let count = 0; count < 4; count++) editor.pasteSelection()

  const all = positions()
  assert.equal(new Set(all.map(String)).size, 9)
  for (const [x, y] of all) {
    assert.ok(x! >= 0 && x! <= 300 && y! >= 0 && y! <= 240, `${x},${y}`)
  }
})

test('several copies keep their relative positions', (t) => {
  const { editor, positions } = setup(t, [node('a', 100, 100), node('b', 300, 200)])
  editor.selectAllNodes()
  editor.duplicateSelection()
  const [a, b] = positions().slice(2)
  assert.deepEqual(a, [80, 120])
  assert.deepEqual([b![0]! - a![0]!, b![1]! - a![1]!], [200, 100])
})

test('children move together with a copied parent', (t) => {
  const { editor } = setup(t, [node('a', 290, 100, { children: [node('b', 300, 110, { width: 20, height: 20 })] })])
  editor.selectNodes(['a'])
  editor.duplicateSelection()
  const copy = editor.exportDocument().nodes[1]!
  assert.deepEqual([copy.x, copy.y, copy.children![0]!.x, copy.children![0]!.y], [270, 120, 280, 130])
})

test('cut nodes keep their place unless it is completely outside the canvas', (t) => {
  const { editor, positions } = setup(t, [node('a', 350, 100)])
  editor.selectNodes(['a'])
  editor.cutSelection()
  editor.pasteSelection()
  assert.deepEqual(positions(), [[350, 100]])

  editor.cutSelection()
  editor.loadDocument(createBoardDocument({ nodes: [], canvasState: { width: 200, height: 200 } }))
  editor.pasteSelection()
  assert.deepEqual(positions(), [[100, 100]])
})
