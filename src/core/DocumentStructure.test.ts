import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardDocument, BoardNode } from './types.ts'

class TestEditor extends EditorEngine {
  getNode(id: string) {
    return this.konvaNodeMap.get(id)
  }

  getCanvasOrder() {
    return [...this.konvaNodeMap.values()]
      .sort((left, right) => left.zIndex() - right.zIndex())
      .map((node) => node.id())
  }
}

const node = (id: string, children?: BoardNode[]): BoardNode => ({
  id,
  name: id,
  component: 'konva-rect',
  x: 0,
  y: 0,
  width: 100,
  height: 60,
  properties: { visible: true },
  ...(children ? { children } : {}),
})

const flatten = (nodes: BoardNode[]): string[] =>
  nodes.flatMap((item) => [item.id, ...flatten(item.children ?? [])])

const createEditor = (t: test.TestContext, nodes: BoardNode[]) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  let nextId = 0
  const editor = new TestEditor(environment.createContainer(), {}, {
    bindKeyboard: false,
    createId: () => `new-${++nextId}`,
  })
  t.after(() => editor.destroy())
  editor.loadDocument(createBoardDocument({ nodes }))
  return editor
}

// 画布上看到的顺序必须等于导出文档重新加载后的顺序。
const assertOrder = (editor: TestEditor, expected: string[]) => {
  assert.deepEqual(flatten(editor.exportDocument().nodes), expected)
  assert.deepEqual(editor.getCanvasOrder(), expected)
}

test('layer order of newly added nodes survives export', (t) => {
  const editor = createEditor(t, [node('a'), node('b')])
  editor.addNode(node('c'))
  editor.selectNodes(['c'])
  editor.changeSelectionLayer('bottom')
  assertOrder(editor, ['c', 'a', 'b'])

  editor.undo()
  assertOrder(editor, ['a', 'b', 'c'])
  editor.redo()
  assertOrder(editor, ['c', 'a', 'b'])
})

test('moving a parent keeps its children directly above it', (t) => {
  const editor = createEditor(t, [node('p', [node('p1'), node('p2')]), node('b')])
  editor.selectNodes(['p'])
  editor.changeSelectionLayer('top')
  assertOrder(editor, ['b', 'p', 'p1', 'p2'])

  editor.selectNodes(['p1'])
  editor.changeSelectionLayer('top')
  assertOrder(editor, ['b', 'p', 'p2', 'p1'])
  editor.undo()
  editor.undo()
  assertOrder(editor, ['p', 'p1', 'p2', 'b'])
})

test('undoing a deletion restores the original layers', (t) => {
  const editor = createEditor(t, [node('a'), node('b'), node('c'), node('d')])
  editor.selectNodes(['a', 'c'])
  editor.removeSelectedNodes()
  assertOrder(editor, ['b', 'd'])
  editor.undo()
  assertOrder(editor, ['a', 'b', 'c', 'd'])
})

test('undoing a child deletion restores it under its parent', (t) => {
  const editor = createEditor(t, [node('p', [node('p1'), node('p2')]), node('b')])
  const original = editor.exportDocument()
  editor.selectNodes(['p1'])
  editor.removeSelectedNodes()
  assertOrder(editor, ['p', 'p2', 'b'])
  editor.undo()
  assert.deepEqual(editor.exportDocument(), original)
  assertOrder(editor, ['p', 'p1', 'p2', 'b'])
})

test('child edits survive export, parent deletion and parent drag undo', (t) => {
  const editor = createEditor(t, [])
  editor.addNode(node('p', [node('child')]))
  const childX = () => editor.exportDocument().nodes[0].children?.[0].x

  editor.updateNodeProps('child', { x: 50 })
  assert.equal(childX(), 50)

  editor.selectNodes(['p'])
  editor.removeSelectedNodes()
  editor.undo()
  assert.equal(childX(), 50)

  const parent = editor.getNode('p')!
  parent.fire('transformstart')
  parent.position({ x: 30, y: 30 })
  parent.fire('transformend')
  editor.undo()
  editor.updateNodeProps('child', { x: 70 })
  assert.equal(childX(), 70)
})

test('copying or deleting a parent together with its children handles each node once', (t) => {
  const editor = createEditor(t, [node('p', [node('p1')])])
  editor.selectAllNodes()
  editor.duplicateSelection()
  assertOrder(editor, ['p', 'p1', 'new-1', 'new-2'])

  editor.selectAllNodes()
  editor.removeSelectedNodes()
  assertOrder(editor, [])
  editor.undo()
  assertOrder(editor, ['p', 'p1', 'new-1', 'new-2'])
})

test('invalid documents are rejected before the current screen changes', (t) => {
  const editor = createEditor(t, [node('a')])
  editor.updateNodeProps('a', { x: 10 })
  const invalid = [
    { ...createBoardDocument(), nodes: [node('x'), { id: 'y' }] },
    { ...createBoardDocument(), nodes: [node('x'), node('p', [node('x')])] },
    { ...createBoardDocument(), version: 99 },
  ] as BoardDocument[]
  for (const document of invalid) assert.throws(() => editor.loadDocument(document))

  assertOrder(editor, ['a'])
  editor.undo()
  assert.equal(editor.exportDocument().nodes[0].x, 0)
})

test('runtime keeps bindings when a replacement document is invalid', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const runtime = new RuntimeEngine(environment.createContainer())
  t.after(() => runtime.destroy())
  runtime.loadDocument(createBoardDocument({ nodes: [node('a')] }))

  assert.throws(() => runtime.loadDocument({ ...createBoardDocument(), version: 99 }))
  assert.equal(runtime.updateNodeProperty('a', 'fill', '#fff'), true)
})

test('nodes without properties load with safe defaults', (t) => {
  const { properties: _properties, ...legacy } = node('a')
  const editor = createEditor(t, [legacy as BoardNode])
  assert.deepEqual(editor.exportDocument().nodes[0].properties, { visible: true })
})
