import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { createNodeFromElement, getBuiltInElements } from './components/palette.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode } from './types.ts'

type Pair = [number, number]

const box = (id: string, x: number, y: number, patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component: 'konva-rect',
  x,
  y,
  width: 100,
  height: 60,
  properties: { visible: true },
  ...patch,
})

const pipe = (patch: Partial<BoardNode> = {}) =>
  box('p', 200, 130, {
    component: 'arc-pipeline',
    width: 200,
    height: 100,
    points: [0, 0, 100, 0, 100, 100, 200, 100],
    startLink: { nodeId: 'a', portId: 'right' },
    endLink: { nodeId: 'b', portId: 'left' },
    autoRoute: true,
    ...patch,
  })

class TestEditor extends EditorEngine {
  getKonva(id: string) {
    return this.konvaNodeMap.get(id)!
  }

  dragPoint(index: number, x: number, y: number) {
    const handles = () => this.stage.find<Konva.Circle>('.point-handle')
    const handle = handles()[index]!
    handle.fire('dragstart', { evt: {} })
    handle.position({ x, y })
    handle.fire('dragmove', { evt: {} })
    const visible = handles().filter((item) => item.visible()).length
    handle.fire('dragend', { evt: {} })
    return visible
  }
}

const setup = (t: test.TestContext, nodes: BoardNode[] = [box('a', 100, 100), box('b', 400, 200), pipe()]) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const editor = new TestEditor(environment.createContainer(), {}, { bindKeyboard: false })
  t.after(() => editor.destroy())
  editor.loadDocument(createBoardDocument({ nodes }))
  const get = (id: string) => editor.exportDocument().nodes.find((item) => item.id === id)!
  const path = () => {
    const { x, y, points } = get('p')
    return Array.from({ length: points!.length / 2 }, (_, index): Pair => [
      x + points![index * 2]!,
      y + points![index * 2 + 1]!,
    ])
  }
  return { editor, get, path }
}

const START: Pair[] = [[200, 130], [300, 130], [300, 230], [400, 230]]

test('new pipes and wires route themselves, plain lines do not', () => {
  const routed = getBuiltInElements()
    .filter((element) => createNodeFromElement(element, 'n').autoRoute)
    .map(({ component }) => component)
  assert.deepEqual([...new Set(routed)].sort(), ['arc-pipeline', 'arc-wire'])
})

test('moving a device recalculates the bends in the same undo step', (t) => {
  const { editor, get, path } = setup(t)
  editor.updateNodesWithHistory([{ id: 'b', props: { x: 500, y: 300 } }])
  assert.deepEqual(path(), [[200, 130], [350, 130], [350, 330], [500, 330]])
  editor.undo()
  assert.deepEqual(path(), START)

  // 高度相同时变成一条直线，之后还能再拐弯。
  editor.updateNodesWithHistory([{ id: 'b', props: { y: 100 } }])
  assert.deepEqual(path(), [[200, 130], [400, 130]])
  editor.updateNodesWithHistory([{ id: 'b', props: { y: 200 } }])
  assert.deepEqual(path(), START)

  // 修改外观和整体移动都不改变形状。
  editor.updateNodesWithHistory([{ id: 'a', props: { fill: '#ff0000' } }])
  editor.selectNodes(['a', 'b', 'p'])
  editor.nudgeSelection(10, 0)
  assert.deepEqual(path(), START.map(([x, y]) => [x + 10, y]))
  assert.equal(get('p').autoRoute, true)
})

test('dragging an end adds and removes bends and hides the old handles', (t) => {
  const { editor, get, path } = setup(t, [
    box('a', 100, 100),
    box('b', 400, 200),
    pipe({ points: [0, 0, 100, 0], width: 100, height: 1, endLink: undefined }),
  ])
  editor.selectNodes(['p'])
  editor.dragPoint(1, 395, 226)
  assert.deepEqual(path(), START)
  assert.deepEqual(get('p').endLink, { nodeId: 'b', portId: 'left' })
  assert.equal(editor.dragPoint(3, 350, 131), 2)
  assert.deepEqual(path(), [[200, 130], [350, 130]])
  assert.equal(get('p').autoRoute, true)
  editor.undo()
  assert.deepEqual(path(), START)
})

test('adjusting a bend by hand turns routing off until it is enabled again', (t) => {
  const { editor, get, path } = setup(t)
  editor.selectNodes(['p'])
  editor.dragPoint(1, 240, 130)
  assert.equal(get('p').autoRoute, false)
  editor.undo()
  assert.equal(get('p').autoRoute, true)

  editor.addConnectorPoint({ x: 250, y: 130 })
  assert.equal(get('p').autoRoute, false)
  editor.dragPoint(1, 250, 60)
  editor.updateNodesWithHistory([{ id: 'b', props: { x: 440 } }])
  assert.deepEqual(path()[1], [250, 60])

  editor.commitNodeProps('p', { autoRoute: true })
  assert.deepEqual(path(), [[200, 130], [320, 130], [320, 230], [440, 230]])
  editor.undo()
  assert.deepEqual(path()[1], [250, 60])
})

test('a dragged device settles level with the port it is connected to', (t) => {
  const { editor, get, path } = setup(t)
  const device = editor.getKonva('b')
  editor.selectNodes(['b'])
  device.fire('dragstart')
  device.position({ x: 433, y: 105 })
  device.fire('dragmove')
  device.fire('dragend')
  assert.equal(get('b').y, 100)
  assert.equal(path().length, 2)
})
