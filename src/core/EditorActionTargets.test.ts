import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode } from './types.ts'

const node = (id: string, targets: string[] = [], patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component: targets.length ? 'konva-rect' : 'arc-modal-iframe',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  properties: { visible: true },
  events: [{
    id: 'event',
    trigger: 'click',
    enabled: true,
    steps: targets.map((targetNodeId, index) => ({
      id: `a${index}`,
      type: 'open-modal',
      enabled: true,
      targetNodeId,
    })),
  }],
  ...patch,
})

const setup = (t: test.TestContext, nodes: BoardNode[]) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const notices: string[][] = []
  let nextId = 0
  const editor = new EditorEngine(
    environment.createContainer(),
    { onActionTargetsRemoved: (names) => notices.push(names) },
    { createId: () => `copy-${nextId++}`, bindKeyboard: false },
  )
  t.after(() => {
    editor.destroy()
    environment.settleAnimationFrames()
  })
  editor.loadDocument(createBoardDocument({ nodes }))
  const getTargets = () =>
    editor
      .exportDocument()
      .nodes.flatMap((item) => [item, ...(item.children ?? [])])
      .map(({ id, events = [] }) => [
        id,
        events.flatMap(({ steps }) => steps).map((action) =>
          action.type === 'open-modal' ? action.targetNodeId : action.type,
        ),
      ])
  return { editor, notices, getTargets }
}

test('copied buttons open the copied modal and keep other targets', (t) => {
  const { editor, getTargets } = setup(t, [
    node('box', ['inner', 'other', '${$modal}'], { children: [node('inner')] }),
    node('other'),
  ])
  const original = getTargets()
  editor.selectNodes(['box'])
  editor.duplicateSelection()
  assert.deepEqual(getTargets(), [
    ...original,
    ['copy-0', ['copy-1', 'other', '${$modal}']],
    ['copy-1', []],
  ])

  // 每次粘贴都指向各自的副本。
  editor.selectNodes(['box'])
  editor.copySelection()
  editor.pasteSelection()
  assert.deepEqual(getTargets().slice(-2), [
    ['copy-2', ['copy-3', 'other', '${$modal}']],
    ['copy-3', []],
  ])
})

test('removing a modal that is still used reports the nodes using it', (t) => {
  const { editor, notices } = setup(t, [node('a', ['m']), node('b', ['m']), node('m'), node('free')])
  editor.selectNodes(['free'])
  editor.removeSelectedNodes()
  assert.deepEqual(notices, [])

  editor.selectNodes(['a', 'm'])
  editor.removeSelectedNodes()
  editor.undo()
  editor.redo()
  assert.deepEqual(notices, [['b'], [], ['b']])
})
