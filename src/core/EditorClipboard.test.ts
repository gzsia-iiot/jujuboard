import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode } from './types.ts'

const node = (id: string, patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id.toUpperCase(),
  component: 'konva-rect',
  x: 10,
  y: 20,
  width: 50,
  height: 50,
  properties: { visible: true },
  ...patch,
})

const setup = (t: test.TestContext, ...nodes: BoardNode[]) => {
  const environment = installKonvaTestEnvironment()
  const notices: string[][] = []
  const locked: unknown[][] = []
  let hasClipboard: boolean | undefined
  let nextId = 0
  const editor = new EditorEngine(
    environment.createContainer(),
    {
      onActionTargetsRemoved: (names) => notices.push(names),
      onLockedNodesKept: (...args) => locked.push(args),
      onClipboardChange: (hasContent) => {
        hasClipboard = hasContent
      },
    },
    { bindKeyboard: false, createId: () => `new-${++nextId}` },
  )
  t.after(() => {
    editor.destroy()
    environment.restore()
  })
  editor.loadDocument(createBoardDocument({ nodes }))
  return {
    editor,
    notices,
    locked,
    hasClipboard: () => hasClipboard,
    list: () => editor.exportDocument().nodes.map(({ id, name, x, y }) => [id, name, x, y]),
    press: (key: string) =>
      editor.handleKeydown({ key, ctrlKey: true, preventDefault: () => {} } as KeyboardEvent),
  }
}

test('cut nodes return to their place once and are offset afterwards', (t) => {
  const { editor, list, press } = setup(t, node('a'), node('b'))
  editor.selectNodes(['a'])
  press('x')
  assert.deepEqual(list(), [['b', 'B', 10, 20]])
  press('v')
  assert.deepEqual(list(), [['b', 'B', 10, 20], ['a', 'A', 10, 20]])
  assert.deepEqual(editor.getSelectedNodeIds(), ['a'])
  press('v')
  assert.deepEqual(list()[2], ['new-1', 'A Copy', 34, 44])

  for (let step = 0; step < 3; step++) editor.undo()
  assert.deepEqual(list(), [['a', 'A', 10, 20], ['b', 'B', 10, 20]])
})

test('pasting after the cut was undone creates a normal copy', (t) => {
  const { editor, list, press } = setup(t, node('a'))
  editor.selectNodes(['a'])
  press('x')
  editor.undo()
  press('v')
  assert.deepEqual(list(), [['a', 'A', 10, 20], ['new-1', 'A Copy', 34, 44]])
})

test('cut nodes can be pasted into another document and keep their group', (t) => {
  const { editor, list, press } = setup(t, node('a'), node('b'))
  editor.selectAllNodes()
  editor.groupSelection()
  press('x')
  editor.loadDocument(createBoardDocument({ nodes: [node('c')] }))
  press('v')
  assert.deepEqual(list().map(([id]) => id), ['c', 'a', 'b'])
  editor.selectNodes(['a'])
  assert.deepEqual(editor.getSelectedNodeIds(), ['a', 'b'])
})

test('actions still point at a modal that was cut and pasted', (t) => {
  const opener = node('opener', {
    component: 'arc-button',
    events: [
      { id: 'e', trigger: 'click', enabled: true, steps: [{ id: 's', type: 'open-modal', enabled: true, targetNodeId: 'modal' }] },
    ],
  })
  const { editor, notices, press } = setup(t, opener, node('modal'))
  editor.selectNodes(['modal'])
  press('x')
  assert.deepEqual(notices.at(-1), ['OPENER'])
  press('v')
  assert.deepEqual(notices.at(-1), [])
  assert.ok(editor.exportDocument().nodes.some(({ id }) => id === 'modal'))
})

test('locked nodes are not cut and do not replace the clipboard', (t) => {
  const { editor, list, locked, press } = setup(t, node('a', { locked: true }), node('b'), node('c'))
  editor.selectNodes(['b'])
  press('c')
  editor.selectNodes(['a'], { allowLocked: true })
  press('x')
  assert.equal(list().length, 3)
  assert.deepEqual(locked, [[1, 0, 'cut']])
  press('v')
  assert.equal(list()[3]![1], 'B Copy')

  editor.selectNodes(['a', 'c'], { allowLocked: true })
  press('x')
  press('v')
  assert.deepEqual(locked[1], [1, 1, 'cut'])
  assert.deepEqual(list().map(([id]) => id), ['a', 'b', 'new-1', 'c'])
})

test('the clipboard state follows keyboard shortcuts and survives duplicating', (t) => {
  const { editor, list, hasClipboard, press } = setup(t, node('a'), node('b'))
  assert.equal(hasClipboard(), false)
  editor.selectNodes(['a'])
  press('x')
  assert.equal(hasClipboard(), true)
  press('c')
  assert.equal(hasClipboard(), true)

  editor.selectNodes(['b'])
  press('d')
  press('v')
  assert.deepEqual(list().map(([, name]) => name), ['B', 'B Copy', 'A'])
})
