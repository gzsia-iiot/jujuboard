import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { replaceDevice } from '../utils/deviceReplace.ts'
import { EditorEngine } from './EditorEngine.ts'
import { getGridOffsets } from './editorGeometry.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode } from './types.ts'

const node = (id: string, patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component: 'konva-rect',
  x: 10,
  y: 20,
  width: 50,
  height: 50,
  properties: { visible: true },
  ...patch,
})

const setup = (t: test.TestContext, nodes: BoardNode[]) => {
  const environment = installKonvaTestEnvironment()
  let nextId = 0
  const editor = new EditorEngine(environment.createContainer(), {}, {
    bindKeyboard: false,
    createId: () => `new-${++nextId}`,
  })
  t.after(() => {
    editor.destroy()
    environment.restore()
  })
  editor.loadDocument(createBoardDocument({ nodes }))
  return editor
}

test('copies are laid out in rows starting from the original', () => {
  const bounds = { x: 10, y: 20, width: 50, height: 30 }
  assert.deepEqual(getGridOffsets(bounds, 4, 3, 10), [
    { x: 60, y: 0 },
    { x: 120, y: 0 },
    { x: 0, y: 40 },
    { x: 60, y: 40 },
  ])
  assert.deepEqual(getGridOffsets(bounds, 1, 1, 10), [{ x: 0, y: 40 }])
})

test('one device is copied to several devices in a single history step', (t) => {
  const binding = { id: 'b', property: 'fill', tagId: 'pump_1.run', enabled: true, valueType: 'color' }
  const document = [
    node('body', { groupId: 'g', dataBinding: [binding] }),
    node('popup', { groupId: 'g', component: 'arc-modal-iframe', x: 100 }),
    node('open', {
      groupId: 'g',
      name: 'pump_1 详情',
      events: [
        {
          id: 'e',
          trigger: 'click',
          enabled: true,
          steps: [{ id: 's', type: 'open-modal', enabled: true, targetNodeId: 'popup', params: { $dev: 'pump_1' } }],
        },
      ],
    }),
    node('pipe', { groupId: 'g', component: 'arc-pipeline', points: [0, 0, 50, 0], startLink: { nodeId: 'body', portId: 'right' } }),
  ]
  const editor = setup(t, document)
  editor.selectNodes(['body'])
  const before = editor.exportDocument()
  const source = editor.getCopySource()!
  assert.equal(source.nodes.length, 4)

  const from = { device: 'pump_1', label: '' }
  const offsets = getGridOffsets(source.bounds, 2, 3, 40)
  assert.equal(
    editor.copySelectionWith(
      ['pump_2', 'pump_3'].map((device, index) => ({
        offset: offsets[index]!,
        transform: (item) => replaceDevice(item, from, { device, label: '' }),
      })),
    ),
    true,
  )

  const copies = editor.exportDocument().nodes.slice(4)
  assert.equal(copies.length, 8)
  const groups = [copies.slice(0, 4), copies.slice(4)]
  groups.forEach(([body, popup, open, pipe], index) => {
    const device = `pump_${index + 2}`
    assert.equal(body!.dataBinding![0]!.tagId, `${device}.run`)
    assert.equal(body!.name, 'body')
    assert.equal(body!.x, 10 + offsets[index]!.x)
    assert.equal(open!.name, `${device} 详情`)
    const [step] = open!.events![0]!.steps as any[]
    assert.equal(step.targetNodeId, popup!.id)
    assert.deepEqual(step.params, { $dev: device })
    assert.equal(pipe!.startLink!.nodeId, body!.id)
    assert.equal(new Set([body, popup, open, pipe].map((item) => item!.groupId)).size, 1)
  })
  assert.equal(new Set([...groups.map(([body]) => body!.groupId), 'g']).size, 3)

  editor.undo()
  assert.deepEqual(editor.exportDocument(), before)
  editor.redo()
  assert.equal(editor.exportDocument().nodes.length, 12)
})

test('nothing is copied without a selection or a target', (t) => {
  const editor = setup(t, [node('a')])
  assert.equal(editor.getCopySource(), null)
  editor.selectNodes(['a'])
  assert.equal(editor.copySelectionWith([]), false)
})
