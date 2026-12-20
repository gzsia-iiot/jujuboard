import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import type { EditorCallbacks } from './EditorEngine.ts'
import type { BoardNode } from './types.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

class TestEditor extends EditorEngine {
  getNode(id: string) {
    return this.konvaNodeMap.get(id)
  }

  getStage() {
    return this.stage
  }

  setPointer(point: { x: number; y: number }) {
    this.stage._pointerPositions = [point]
  }

  getMarqueeNode() {
    return this.stage.findOne('.editor-marquee')
  }
}

const createDocument = () =>
  createBoardDocument({
    canvasState: { width: 1600, height: 900 },
    nodes: [
      ['a', 0, 0],
      ['b', 200, 100],
      ['c', 400, 200],
    ].map(([id, x, y]) => ({
      id: String(id),
      name: String(id).toUpperCase(),
      component: 'konva-rect',
      x: Number(x),
      y: Number(y),
      width: 100,
      height: 60,
      properties: { visible: true },
    })),
  })

const createEditor = (t: test.TestContext, callbacks: EditorCallbacks = {}) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  let nextId = 0
  const editor = new TestEditor(environment.createContainer(), callbacks, {
    bindKeyboard: false,
    createId: () => `new-${++nextId}`,
  })
  t.after(() => editor.destroy())
  editor.loadDocument(createDocument())
  return editor
}

const keyEvent = (key: string, options: Record<string, unknown> = {}) =>
  ({
    key,
    code: key.length === 1 ? `Key${key.toUpperCase()}` : key,
    target: null,
    preventDefault: () => {},
    ...options,
  }) as KeyboardEvent

test('group selection expands by default and supports direct selection', (t) => {
  const editor = createEditor(t)
  editor.updateNodesWithHistory([
    { id: 'a', props: { groupId: 'group-1' } },
    { id: 'b', props: { groupId: 'group-1' } },
  ])

  editor.selectNodes(['a'])
  assert.deepEqual(editor.getSelectedNodeIds(), ['a', 'b'])
  editor.selectNodes(['a'], { direct: true })
  assert.deepEqual(editor.getSelectedNodeIds(), ['a'])

  editor.selectNodes(['a', 'b'])
  assert.equal(editor.ungroupSelection(), true)
  assert.equal(editor.exportDocument().nodes[0].groupId, undefined)
  assert.equal(editor.exportDocument().nodes[1].groupId, undefined)
})

test('locking, grouping and layer changes are undoable commands', (t) => {
  const editor = createEditor(t)
  editor.selectNodes(['a'])
  editor.toggleLockSelection()
  assert.equal(editor.exportDocument().nodes[0].locked, true)
  assert.equal(editor.getNode('a')?.draggable(), false)
  editor.undo()
  assert.equal(editor.exportDocument().nodes[0].locked ?? false, false)

  editor.selectNodes(['a', 'b'])
  editor.groupSelection()
  assert.equal(editor.exportDocument().nodes[0].groupId, editor.exportDocument().nodes[1].groupId)

  editor.changeSelectionLayer('top')
  assert.deepEqual(editor.exportDocument().nodes.map((node) => node.id), ['c', 'a', 'b'])
  editor.undo()
  assert.deepEqual(editor.exportDocument().nodes.map((node) => node.id), ['a', 'b', 'c'])
})

test('multi-node drag moves the whole selection and uses one history entry', (t) => {
  const editor = createEditor(t)
  editor.selectNodes(['a', 'b'])
  const lead = editor.getNode('a')!

  lead.fire('dragstart')
  lead.position({ x: 50, y: 30 })
  lead.fire('dragmove')
  assert.equal(lead.x(), 50)
  assert.equal(editor.getNode('b')?.x(), 250)
  lead.fire('dragend')

  assert.deepEqual(
    editor.exportDocument().nodes.map((node) => ({ x: node.x, y: node.y })),
    [
      { x: 50, y: 30 },
      { x: 250, y: 130 },
      { x: 400, y: 200 },
    ],
  )
  editor.undo()
  assert.deepEqual(
    editor.exportDocument().nodes.map((node) => ({ x: node.x, y: node.y })),
    [
      { x: 0, y: 0 },
      { x: 200, y: 100 },
      { x: 400, y: 200 },
    ],
  )
  editor.redo()
  assert.equal(editor.exportDocument().nodes[1].x, 250)
})

test('marquee selection emits its rectangle and selects contained unlocked nodes', (t) => {
  const editor = createEditor(t)
  const projections: unknown[] = []
  const withProjection = new TestEditor(environmentFor(t).createContainer(), {
    onMarqueeChange: (rect) => projections.push(rect),
  }, { bindKeyboard: false })
  t.after(() => withProjection.destroy())
  withProjection.loadDocument(createDocument())

  withProjection.startMarquee({ x: 0, y: 0 })
  withProjection.updateMarquee({ x: 150, y: 100 })
  const hitIds = withProjection.finishMarquee()

  assert.deepEqual(hitIds, ['a'])
  assert.deepEqual(withProjection.getSelectedNodeIds(), ['a'])
  assert.deepEqual(projections.at(-1), null)

  withProjection.selectNodes(['c'])
  withProjection.startMarquee({ x: 0, y: 0 })
  withProjection.updateMarquee({ x: 150, y: 100 })
  withProjection.finishMarquee(true)
  assert.deepEqual(withProjection.getSelectedNodeIds(), ['a', 'c'])
})

function environmentFor(t: test.TestContext) {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  return environment
}

test('single-node drag snaps to nearby element guides', (t) => {
  const editor = createEditor(t)
  const node = editor.getNode('a')!
  editor.selectNodes(['a'])

  node.fire('dragstart')
  node.position({ x: 196, y: 100 })
  node.fire('dragmove')
  node.fire('dragend')

  assert.equal(editor.exportDocument().nodes[0].x, 200)
  assert.equal(editor.exportDocument().nodes[0].y, 100)
})

test('copy, paste, duplicate and alignment preserve document ordering', (t) => {
  const editor = createEditor(t)
  editor.selectNodes(['a'])
  assert.equal(editor.copySelection(), true)
  assert.equal(editor.pasteSelection(), true)
  assert.equal(editor.exportDocument().nodes.at(-1)?.id, 'new-1')
  assert.equal(editor.exportDocument().nodes.at(-1)?.x, 24)
  editor.undo()
  assert.equal(editor.exportDocument().nodes.length, 3)

  editor.selectNodes(['a', 'b'])
  editor.duplicateSelection()
  assert.deepEqual(editor.exportDocument().nodes.slice(-2).map((node) => node.id), ['new-2', 'new-3'])
  assert.equal(editor.exportDocument().nodes.at(-2)?.x, 20)

  editor.selectNodes(['a', 'b', 'c'])
  editor.alignSelection('left')
  assert.deepEqual(editor.exportDocument().nodes.slice(0, 3).map((node) => node.x), [0, 0, 0])
  editor.undo()
  assert.deepEqual(editor.exportDocument().nodes.slice(0, 3).map((node) => node.x), [0, 200, 400])
})

test('distribution creates even gaps and can be undone once', (t) => {
  const editor = createEditor(t)
  editor.updateNodeProps('b', { x: 150 })
  editor.selectNodes(['a', 'b', 'c'])
  editor.distributeSelection('x')

  assert.deepEqual(editor.exportDocument().nodes.map((node) => node.x), [0, 200, 400])
  editor.undo()
  assert.deepEqual(editor.exportDocument().nodes.map((node) => node.x), [0, 150, 400])
})

test('keyboard shortcuts use editor commands and ignore editable targets', (t) => {
  const editor = createEditor(t)
  editor.selectNodes(['a'])

  editor.handleKeydown(keyEvent('c', { ctrlKey: true }))
  editor.handleKeydown(keyEvent('v', { ctrlKey: true }))
  assert.equal(editor.exportDocument().nodes.length, 4)

  editor.handleKeydown(
    keyEvent('z', { ctrlKey: true, target: { tagName: 'INPUT' } as unknown as EventTarget }),
  )
  assert.equal(editor.exportDocument().nodes.length, 4)
  editor.handleKeydown(keyEvent('z', { ctrlKey: true }))
  assert.equal(editor.exportDocument().nodes.length, 3)

  editor.selectNodes(['a'])
  editor.handleKeydown(keyEvent('Delete'))
  assert.equal(editor.exportDocument().nodes.length, 2)
})

test('keyboard shortcuts do not reach the canvas while a dialog is open', (t) => {
  let dialogOpen = true
  let saves = 0
  const editor = createEditor(t, {
    isShortcutBlocked: () => dialogOpen,
    onSave: () => saves++,
  })
  editor.updateNodeProps('a', { x: 30 })
  editor.selectNodes(['a'])
  editor.copySelection()
  const before = editor.exportDocument()

  for (const key of ['Delete', 'Backspace', 'Escape', 'ArrowUp']) {
    assert.equal(editor.handleKeydown(keyEvent(key)), false, key)
  }
  for (const key of ['d', 'v', 'z', 'l', 's']) {
    assert.equal(editor.handleKeydown(keyEvent(key, { ctrlKey: true })), false, key)
  }
  assert.deepEqual(editor.exportDocument(), before)
  assert.deepEqual(editor.getSelectedNodeIds(), ['a'])
  assert.equal(saves, 0)

  dialogOpen = false
  editor.handleKeydown(keyEvent('Delete'))
  assert.equal(editor.exportDocument().nodes.length, 2)
})

test('saving from an input first commits what is being typed', (t) => {
  const calls: string[] = []
  const editor = createEditor(t, { onSave: () => calls.push('save') })
  const target = {
    tagName: 'INPUT',
    blur: () => calls.push('commit'),
    focus: () => calls.push('focus'),
  } as unknown as EventTarget
  const save = (options: Record<string, unknown>) =>
    editor.handleKeydown(
      keyEvent('s', { ctrlKey: true, preventDefault: () => calls.push('prevent'), ...options }),
    )

  assert.equal(save({ target }), true)
  assert.deepEqual(calls, ['prevent', 'commit', 'save', 'focus'])

  calls.length = 0
  save({})
  assert.deepEqual(calls, ['prevent', 'save'])
})

test('locked nodes are kept when deleting a selection', (t) => {
  const notices: number[][] = []
  const editor = createEditor(t, {
    onLockedNodesKept: (kept, removed) => notices.push([kept, removed]),
  })
  const ids = () => editor.exportDocument().nodes.map(({ id }) => id)

  editor.selectNodes(['a'])
  editor.toggleLockSelection()
  editor.handleKeydown(keyEvent('Delete'))
  assert.deepEqual(ids(), ['a', 'b', 'c'])
  assert.deepEqual(notices, [[1, 0]])

  editor.selectNodes(['a', 'b'], { allowLocked: true })
  editor.removeSelectedNodes()
  assert.deepEqual(ids(), ['a', 'c'])
  assert.deepEqual(notices, [[1, 0], [1, 1]])
  editor.undo()
  assert.deepEqual(ids(), ['a', 'b', 'c'])

  editor.selectNodes(['a'], { allowLocked: true })
  editor.toggleLockSelection()
  editor.removeSelectedNodes()
  assert.deepEqual(ids(), ['b', 'c'])
  assert.equal(notices.length, 2)
})

test('a parent is kept while one of its children is locked', (t) => {
  const editor = createEditor(t)
  const document = createDocument()
  const [parent, child] = document.nodes
  document.nodes = [{ ...parent!, children: [{ ...child!, locked: true }] }]
  editor.loadDocument(document)

  editor.selectNodes(['a'])
  assert.equal(editor.removeSelectedNodes(), false)
  assert.equal(editor.exportDocument().nodes.length, 1)
})

test('locked nodes do not move when aligning but can still be copied and reordered', (t) => {
  const editor = createEditor(t)
  const positions = () => editor.exportDocument().nodes.map(({ id, x, y }) => [id, x, y])
  editor.updateNodeProps('b', { x: 150 })
  editor.selectAllNodes()
  editor.toggleLockSelection()
  const before = positions()

  assert.equal(editor.alignSelection('left'), false)
  assert.equal(editor.distributeSelection('x'), false)
  assert.deepEqual(positions(), before)

  editor.selectNodes(['a'], { allowLocked: true })
  assert.equal(editor.changeSelectionLayer('top'), true)
  assert.equal(editor.duplicateSelection(), true)
  assert.equal(editor.exportDocument().nodes.length, 4)
})

test('dropNode applies the document grid in canvas coordinates', (t) => {
  const editor = createEditor(t)
  const document = createDocument()
  document.settings.canvasState.snapToGrid = true
  editor.loadDocument(document)
  const node: BoardNode = {
    id: 'dropped',
    name: '拖放节点',
    component: 'konva-rect',
    x: 0,
    y: 0,
    properties: { visible: true },
  }

  editor.dropNode(node, { x: 47, y: 48 })

  assert.equal(editor.exportDocument().nodes.at(-1)?.x, 40)
  assert.equal(editor.exportDocument().nodes.at(-1)?.y, 40)
})


test('addNode applies global default fill and stroke to newly created shapes', (t) => {
  const editor = createEditor(t)
  const document = createDocument()
  document.settings.themeSettings.defaultFill = '#ff0000'
  document.settings.themeSettings.defaultStroke = '#00ff00'
  document.settings.themeSettings.defaultStrokeWidth = 3
  editor.loadDocument(document)

  editor.addNode({
    id: 'styled',
    name: '主题矩形',
    component: 'konva-rect',
    x: 0,
    y: 0,
    properties: { visible: true },
  })

  const node = editor.exportDocument().nodes.at(-1)!
  assert.equal(node.fill, '#ff0000')
  assert.equal(node.stroke, '#00ff00')
  assert.equal(node.strokeWidth, 3)
})


test('wheel pans both axes and ctrl or cmd zooms around the pointer', (t) => {
  const editor = createEditor(t)
  const stage = editor.getStage()
  editor.setPointer({ x: 100, y: 100 })

  stage.fire('wheel', {
    evt: { deltaX: 50, deltaY: 20, deltaMode: 0, preventDefault: () => {} },
  })
  assert.deepEqual(editor.getViewport(), { x: -50, y: -20, scale: 1 })

  editor.setPointer({ x: 100, y: 100 })
  stage.fire('wheel', {
    evt: { deltaX: 0, deltaY: -100, deltaMode: 0, ctrlKey: true, preventDefault: () => {} },
  })
  assert.equal(editor.getViewport().scale, 1.08)
})

test('shift wheel maps vertical scrolling to horizontal panning', (t) => {
  const editor = createEditor(t)
  editor.setPointer({ x: 0, y: 0 })

  editor.getStage().fire('wheel', {
    evt: { deltaX: 0, deltaY: 40, deltaMode: 0, shiftKey: true, preventDefault: () => {} },
  })

  assert.deepEqual(editor.getViewport(), { x: -40, y: 0, scale: 1 })
})

test('middle mouse and touch drag pan the whole canvas', (t) => {
  const editor = createEditor(t)
  const stage = editor.getStage()
  editor.setPointer({ x: 100, y: 100 })
  stage.fire('mousedown', {
    evt: { type: 'mousedown', button: 1, preventDefault: () => {} },
  })
  editor.setPointer({ x: 160, y: 130 })
  stage.fire('mousemove', { evt: { type: 'mousemove' } })
  stage.fire('mouseup', { evt: { type: 'mouseup' } })
  assert.deepEqual(editor.getViewport(), { x: 60, y: 30, scale: 1 })

  editor.setPointer({ x: 100, y: 100 })
  stage.fire('touchstart', { evt: { type: 'touchstart', touches: [{}] } })
  editor.setPointer({ x: 80, y: 100 })
  stage.fire('touchmove', { evt: { type: 'touchmove' } })
  stage.fire('touchend', { evt: { type: 'touchend' } })
  assert.deepEqual(editor.getViewport(), { x: 40, y: 30, scale: 1 })
})


test('marquee uses canvas coordinates after viewport pan and zoom', (t) => {
  const editor = createEditor(t)
  editor.setViewport(100, 50, 2)

  editor.startMarquee({ x: 80, y: 30 })
  editor.updateMarquee({ x: 800, y: 490 })

  const marquee = editor.getMarqueeNode()!
  assert.deepEqual(marquee.position(), { x: -10, y: -10 })
  assert.deepEqual(marquee.size(), { width: 360, height: 230 })
  assert.deepEqual(editor.finishMarquee(), ['a', 'b'])
  assert.deepEqual(editor.getSelectedNodeIds(), ['a', 'b'])
})


test('DOM drag uses the pre-gesture snapshot for undo and redo', (t) => {
  const editor = createEditor(t)
  editor.addNode({
    id: 'iframe-history',
    name: 'DOM 节点',
    component: 'arc-iframe',
    x: 100,
    y: 100,
    width: 200,
    height: 120,
    properties: { visible: true },
  })
  editor.selectNodes(['iframe-history'])
  const node = editor.getNode('iframe-history')!

  node.fire('dragstart')
  node.position({ x: 240, y: 180 })
  node.fire('dragmove')
  node.fire('dragend')
  assert.equal(editor.exportDocument().nodes.at(-1)?.x, 240)

  editor.undo()
  assert.equal(editor.exportDocument().nodes.at(-1)?.x, 100)
  assert.equal(editor.exportDocument().nodes.at(-1)?.y, 100)
  editor.redo()
  assert.equal(editor.exportDocument().nodes.at(-1)?.x, 240)
})

test('multi-node DOM drag restores every node with one undo', (t) => {
  const editor = createEditor(t)
  for (const [id, x] of [['iframe-a', 300], ['iframe-b', 600]] as const) {
    editor.addNode({
      id,
      name: id,
      component: 'arc-iframe',
      x,
      y: 300,
      width: 100,
      height: 80,
      properties: { visible: true },
    })
  }
  editor.selectNodes(['iframe-a', 'iframe-b'])
  const lead = editor.getNode('iframe-a')!
  lead.fire('dragstart')
  lead.position({ x: 350, y: 350 })
  lead.fire('dragmove')
  lead.fire('dragend')

  editor.undo()
  const nodes = editor.exportDocument().nodes.slice(-2)
  assert.deepEqual(nodes.map((node) => ({ x: node.x, y: node.y })), [
    { x: 300, y: 300 },
    { x: 600, y: 300 },
  ])
})

test('continuous preview commits one command from the original value', (t) => {
  const editor = createEditor(t)
  editor.previewNodeProps('a', { x: 40 })
  editor.previewNodeProps('a', { x: 80 })
  assert.equal(editor.exportDocument().nodes[0].x, 80)

  editor.commitNodeProps('a', { x: 80 })
  editor.undo()
  assert.equal(editor.exportDocument().nodes[0].x, 0)
  editor.redo()
  assert.equal(editor.exportDocument().nodes[0].x, 80)
})

test('committing other properties during a preview keeps their original values', (t) => {
  const editor = createEditor(t)
  const read = () => {
    const { dataBinding, events } = editor.exportDocument().nodes[0]!
    return { dataBinding, events }
  }
  const binding = (tagId: string) => [
    { id: 'v', property: 'fill', tagId, enabled: true, valueType: 'color' as const },
  ]
  const event = { id: 'e', trigger: 'click' as const, enabled: true, steps: [] }
  editor.updateNodeProps('a', { dataBinding: binding('t1'), events: [event] })
  const original = structuredClone(read())

  editor.previewNodeProps('a', { width: 333 })
  editor.commitNodeProps('a', { dataBinding: binding('t2') })
  editor.undo()
  assert.deepEqual(read(), original)

  editor.previewNodeProps('a', { width: 444 })
  editor.commitNodeProps('a', { events: [] })
  editor.undo()
  assert.deepEqual(read(), original)
})

test('a preview without changes does not affect later undo', (t) => {
  const editor = createEditor(t)
  const x = () => editor.exportDocument().nodes[0]!.x
  editor.updateNodeProps('a', { x: 40 })
  // 属性面板切换图元时会重复上报当前值。
  editor.previewNodeProps('a', { x: 40 })
  editor.undo()
  assert.equal(x(), 0)

  editor.previewNodeProps('a', { x: 90 })
  editor.commitNodeProps('a', { x: 90 })
  editor.undo()
  assert.equal(x(), 0)
})

test('batch preview commits and undoes all nodes atomically', (t) => {
  const editor = createEditor(t)
  editor.previewNodeProps('a', { x: 50 })
  editor.previewNodeProps('b', { x: 250 })
  editor.commitNodesWithHistory([
    { id: 'a', props: { x: 50 } },
    { id: 'b', props: { x: 250 } },
  ])

  editor.undo()
  assert.deepEqual(editor.exportDocument().nodes.slice(0, 2).map((node) => node.x), [0, 200])
})

test('no-op updates are skipped and a new command truncates redo', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const historyStates: Array<[boolean, boolean]> = []
  const editor = new TestEditor(environment.createContainer(), {
    onHistoryChange: (undo, redo) => historyStates.push([undo, redo]),
  }, { bindKeyboard: false })
  t.after(() => editor.destroy())
  editor.loadDocument(createDocument())

  editor.updateNodeProps('a', { x: 0 })
  assert.deepEqual(historyStates.at(-1), [false, false])
  editor.updateNodeProps('a', { x: 10 })
  editor.undo()
  assert.equal(editor.exportDocument().nodes[0].x, 0)
  editor.updateNodeProps('a', { x: 20 })
  editor.redo()
  assert.equal(editor.exportDocument().nodes[0].x, 20)
  assert.deepEqual(historyStates.at(-1), [true, false])
})

test('duplicate ids are rejected before documents or indexes are modified', (t) => {
  const editor = createEditor(t)
  const before = editor.exportDocument()
  const duplicate = { ...before.nodes[0], name: '重复 ID' }

  assert.throws(() => editor.addNode(duplicate), /Duplicate node id/)
  assert.deepEqual(editor.exportDocument(), before)

  const invalid = createDocument()
  invalid.nodes.push(structuredClone(invalid.nodes[0]))
  assert.throws(() => editor.loadDocument(invalid), /Duplicate node id/)
  assert.deepEqual(editor.exportDocument(), before)
})

test('panning from a node leaves the node and the selection alone', (t) => {
  const gestures = {
    middle: { button: 1 },
    ctrl: { button: 0, ctrlKey: true },
    space: { button: 0 },
  }
  for (const [name, mouse] of Object.entries(gestures)) {
    const editor = createEditor(t)
    const stage = editor.getStage()
    const node = editor.getNode('a')!
    const fire = (type: string, x: number) => {
      editor.setPointer({ x, y: 10 })
      stage.fire(type, { evt: { type, preventDefault: () => {}, ...mouse } })
    }
    const before = editor.exportDocument()
    editor.selectNodes(['b'])
    if (name === 'space') editor.handleKeydown(keyEvent(' ', { code: 'Space' }))

    fire('mousedown', 10)
    // 鼠标移动后 Konva 会开始拖动图元，松开时触发单击。
    node.fire('dragstart')
    fire('mousemove', 60)
    node.fire('dragend')
    fire('mouseup', 60)
    node.fire('click', { evt: mouse })

    assert.deepEqual(editor.getViewport(), { x: 50, y: 0, scale: 1 }, name)
    assert.deepEqual(editor.getSelectedNodeIds(), ['b'], name)
    assert.deepEqual(editor.exportDocument(), before, name)

    // 下一次普通单击不受影响。
    fire('mousedown', 60)
    fire('mouseup', 60)
    if (name === 'ctrl') {
      node.fire('click', { evt: mouse })
      assert.deepEqual(editor.getSelectedNodeIds(), ['a', 'b'], name)
    }
  }
})

test('panning from a resize handle does not resize or add history', (t) => {
  let canUndo = false
  const editor = createEditor(t, { onHistoryChange: (undo) => { canUndo = undo } })
  const stage = editor.getStage()
  const node = editor.getNode('a')!
  const before = editor.exportDocument()
  editor.selectNodes(['a'])

  node.x(0.4)
  node.fire('transformstart')
  editor.setPointer({ x: 100, y: 60 })
  stage.fire('mousedown', { evt: { type: 'mousedown', button: 1, preventDefault: () => {} } })
  node.fire('transformend')
  assert.deepEqual(editor.exportDocument(), before)
  assert.equal(canUndo, false)
})

test('the cursor shows when the canvas can be panned', (t) => {
  const editor = createEditor(t)
  const stage = editor.getStage()
  const cursor = () => stage.container().style.cursor
  editor.handleKeydown(keyEvent(' ', { code: 'Space' }))
  assert.equal(cursor(), 'grab')
  editor.setPointer({ x: 0, y: 0 })
  stage.fire('mousedown', { evt: { type: 'mousedown', button: 0, preventDefault: () => {} } })
  assert.equal(cursor(), 'grabbing')
  stage.fire('mouseup', { evt: { type: 'mouseup' } })
  assert.equal(cursor(), 'grab')
  editor.handleKeyup(keyEvent(' ', { code: 'Space' }))
  assert.equal(cursor(), '')
})

test('the context menu keeps a multiple selection it is opened on', (t) => {
  const menus: string[] = []
  const editor = createEditor(t, { onContextMenu: ({ nodeId }) => menus.push(nodeId) })
  const stage = editor.getStage()
  /** 与浏览器相同：松开右键时 Konva 先触发单击，再打开菜单。 */
  const rightClick = (id?: string) => {
    const target = id ? editor.getNode(id)! : stage
    target.fire('click', { evt: { button: 2 }, target }, true)
    stage.fire('contextmenu', {
      target,
      evt: { button: 2, clientX: 0, clientY: 0, preventDefault: () => {} },
    })
    return editor.getSelectedNodeIds()
  }

  editor.selectNodes(['a', 'b'])
  assert.deepEqual(rightClick('a'), ['a', 'b'])
  assert.deepEqual(rightClick('c'), ['c'])
  assert.deepEqual(rightClick(), [])

  editor.selectNodes(['a', 'b'])
  editor.groupSelection()
  editor.clearSelection()
  assert.deepEqual(rightClick('b'), ['a', 'b'])

  editor.setNodesLocked(['a'], true)
  editor.clearSelection()
  assert.deepEqual(rightClick('a'), ['a'])
  assert.deepEqual(menus, ['a', 'c', '', 'b', 'a'])
})
