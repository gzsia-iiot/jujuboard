import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { alignToNeighbors, insertPointNear } from './pointHandles.ts'
import { ConnectorLine, getBendRadius } from './renderers/connectors.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode } from './types.ts'

const LINES = ['arc-line', 'arc-arrow', 'arc-pipeline', 'arc-wire']

const line = (id: string, patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component: 'arc-pipeline',
  x: 100,
  y: 100,
  width: 200,
  height: 1,
  points: [0, 0, 200, 0],
  properties: { visible: true },
  ...patch,
})

class TestEditor extends EditorEngine {
  getHandles() {
    return this.stage.find<Konva.Circle>('.point-handle')
  }

  getStage() {
    return this.stage
  }

  getNode(id: string) {
    return this.konvaNodeMap.get(id)!
  }

  /** 依次经过各个位置后松开。 */
  dragPoint(index: number, positions: Konva.Vector2d[], shiftKey = false) {
    const handle = this.getHandles()[index]!
    handle.fire('dragstart', { evt: {} })
    for (const position of positions) {
      handle.position(position)
      handle.fire('dragmove', { evt: { shiftKey } })
    }
    handle.fire('dragend', { evt: {} })
  }
}

const setup = (t: test.TestContext, nodes: BoardNode[], canvasState = {}) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const editor = new TestEditor(environment.createContainer(), {}, { bindKeyboard: false })
  t.after(() => editor.destroy())
  editor.loadDocument(createBoardDocument({ nodes, canvasState }))
  const shape = (id: string) => {
    const { x, y, width, height, points } = editor
      .exportDocument()
      .nodes.find((item) => item.id === id)!
    return { x, y, width, height, points }
  }
  const handles = () => editor.getHandles().map((handle) => [handle.x(), handle.y()])
  return { editor, shape, handles }
}

test('bends can be added, moved and removed on every connector', (t) => {
  const { editor, shape, handles } = setup(
    t,
    LINES.map((component) => line(component, { component })),
  )
  for (const id of LINES) {
    const initial = shape(id)
    editor.selectNodes([id])
    assert.deepEqual(handles(), [[100, 100], [300, 100]], id)

    // 双击的位置可以稍微偏离线条，添加后形状不变。
    assert.equal(editor.addConnectorPoint({ x: 200, y: 106 }), true)
    assert.deepEqual(shape(id), { ...initial, points: [0, 0, 100, 0, 200, 0] }, id)

    // 向上拖出原来的范围时，其他点留在原处。
    editor.dragPoint(1, [{ x: 180, y: 80 }, { x: 160, y: 40 }])
    assert.deepEqual(shape(id), {
      x: 100, y: 40, width: 200, height: 60, points: [0, 60, 60, 0, 200, 60],
    }, id)
    assert.deepEqual(handles(), [[100, 100], [160, 40], [300, 100]], id)

    // 一次拖动只产生一步撤销。
    editor.undo()
    assert.deepEqual(shape(id).points, [0, 0, 100, 0, 200, 0], id)
    assert.deepEqual(handles()[1], [200, 100])
    editor.redo()

    assert.equal(editor.removeConnectorPoint(0), false)
    assert.equal(editor.removeConnectorPoint(1), true)
    assert.deepEqual(shape(id), { ...initial, points: [0, 0, 200, 0] }, id)
    assert.equal(editor.removeConnectorPoint(1), false)
  }
})

test('points snap to their neighbours, the grid and the canvas', (t) => {
  const { editor, handles } = setup(t, [line('a')], { width: 800, height: 400 })
  editor.selectNodes(['a'])
  editor.dragPoint(1, [{ x: 350, y: 105 }])
  assert.deepEqual(handles()[1], [350, 100])
  // 按住 Shift 时对齐较近的方向。
  editor.dragPoint(1, [{ x: 400, y: 160 }], true)
  assert.deepEqual(handles()[1], [400, 100])
  editor.dragPoint(1, [{ x: 160, y: 300 }], true)
  assert.deepEqual(handles()[1], [100, 300])
  editor.dragPoint(1, [{ x: 900, y: -50 }])
  assert.deepEqual(handles()[1], [800, 0])

  const grid = setup(t, [line('a')], { snapToGrid: true })
  grid.editor.selectNodes(['a'])
  grid.editor.dragPoint(1, [{ x: 333, y: 187 }])
  assert.deepEqual(grid.handles()[1], [340, 180])
})

test('a rotated connector keeps its other points in place', (t) => {
  const { editor, handles, shape } = setup(t, [
    line('a', { x: 400, rotation: 90, height: 50, points: [0, 0, 100, 50, 200, 0] }),
  ])
  editor.selectNodes(['a'])
  const before = handles()
  editor.dragPoint(1, [{ x: 450, y: 220 }])
  const after = handles()
  assert.deepEqual(after[1]!.map(Math.round), [450, 220])
  for (const index of [0, 2]) {
    after[index]!.forEach((value, axis) => assert.ok(Math.abs(value - before[index]![axis]!) < 0.02))
  }
  editor.undo()
  assert.deepEqual(shape('a').points, [0, 0, 100, 50, 200, 0])
})

test('handles follow the selection, zoom and node', (t) => {
  const { editor, handles, shape } = setup(t, [
    line('a'),
    line('locked', { locked: true }),
    line('rect', { component: 'konva-rect', height: 50 }),
  ])
  editor.selectNodes(['locked'], { direct: true, allowLocked: true })
  assert.equal(handles().length, 0)
  editor.selectNodes(['rect'])
  assert.equal(handles().length, 0)
  assert.equal(editor.addConnectorPoint({ x: 150, y: 100 }), false)
  editor.selectNodes(['a', 'rect'])
  assert.equal(handles().length, 0)

  editor.selectNodes(['a'])
  editor.setViewport(0, 0, 2)
  assert.equal(editor.getHandles()[0]!.scaleX(), 0.5)
  editor.updateNodeProps('a', { x: 150 })
  assert.deepEqual(handles(), [[150, 100], [350, 100]])
  editor.setNodesLocked(['a'], true)
  assert.equal(handles().length, 0)
  editor.setNodesLocked(['a'], false)
  assert.equal(handles().length, 2)

  // 拖回原处不产生撤销记录，拖动中删除图元也不会出错。
  const initial = shape('a')
  editor.dragPoint(1, [{ x: 400, y: 200 }, { x: 350, y: 100 }])
  assert.deepEqual(shape('a'), initial)
  const handle = editor.getHandles()[1]!
  handle.fire('dragstart', { evt: {} })
  editor.removeSelectedNodes()
  handle.fire('dragend', { evt: {} })
  assert.equal(handles().length, 0)
  editor.undo()
  assert.deepEqual(shape('a'), initial)
})

test('double click adds a bend only when the line is already selected alone', (t) => {
  const { editor, shape } = setup(t, [line('a', { groupId: 'g' }), line('b', { groupId: 'g', y: 200 })])
  const stage = editor.getStage()
  stage.getPointerPosition = () => editor.canvasToStage({ x: 180, y: 100 })
  const doubleClick = () => editor.getNode('a').fire('dblclick', { evt: { button: 0 } })
  editor.selectNodes(['a'])
  doubleClick()
  assert.deepEqual(editor.getSelectedNodeIds(), ['a'])
  assert.deepEqual(shape('a').points, [0, 0, 200, 0])
  doubleClick()
  assert.deepEqual(shape('a').points, [0, 0, 80, 0, 200, 0])
  editor.getHandles()[1]!.fire('dblclick', { evt: { button: 0 } })
  assert.deepEqual(shape('a').points, [0, 0, 200, 0])
})

test('point geometry handles corners and close points', () => {
  const neighbors = [{ x: 0, y: 0 }, { x: 100, y: 80 }]
  assert.deepEqual(alignToNeighbors({ x: 97, y: 4 }, neighbors, 8, false), { x: 100, y: 0 })
  // 不会与相邻的点重合。
  assert.deepEqual(alignToNeighbors({ x: 3, y: 5 }, neighbors, 8, false), { x: 0, y: 5 })
  assert.deepEqual(alignToNeighbors({ x: 50, y: 40 }, neighbors, 8, false), { x: 50, y: 40 })

  assert.equal(insertPointNear(neighbors, { x: 3, y: 2 }, 8), null)
  const corner = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]
  assert.deepEqual(insertPointNear(corner, { x: 96, y: 60 }, 8)![2], { x: 100, y: 60 })
})

test('bends are drawn as arcs that fit between their neighbours', () => {
  const corner = [0, 0, 100, 0, 100, 60]
  assert.equal(Math.round(getBendRadius(corner, 1, 20)), 20)
  // 较短的一段为 60。后面还有拐角时只能用一半。
  assert.equal(Math.round(getBendRadius(corner, 1, 200)), 60)
  assert.equal(Math.round(getBendRadius([...corner, 200, 60], 1, 200)), 30)
  assert.equal(getBendRadius([0, 0, 100, 0, 100, 0], 1, 20), 0)
  assert.ok(getBendRadius([0, 0, 100, 0, 0, 0], 1, 20) < 0.01)
  assert.equal(getBendRadius([0, 0, 50, 0, 100, 0], 1, 20), 20)

  const arcs: number[][] = []
  const record = (line: ConnectorLine) => {
    arcs.length = 0
    line._sceneFunc({
      beginPath() {}, moveTo() {}, lineTo() {}, strokeShape() {},
      arcTo: (...args: number[]) => arcs.push(args.map(Math.round)),
    } as unknown as Konva.Context)
  }
  record(new ConnectorLine({ points: corner, cornerRadius: 20 }))
  assert.deepEqual(arcs, [[100, 0, 100, 60, 20]])
  record(new ConnectorLine({ points: corner }))
  assert.deepEqual(arcs, [])
})

test('a wide pipe is shaded in its own color and all layers follow the bends', (t) => {
  const { editor } = setup(t, [line('a', { stroke: '#16a34a', strokeWidth: 16, cornerRadius: 20 })])
  const layers = () => (editor.getNode('a') as Konva.Group).getChildren() as ConnectorLine[]
  const visible = () => layers().filter((layer) => layer.visible()).map((layer) => layer.name())
  assert.deepEqual(visible(), ['line', 'edge', 'body', 'shine', 'flow-line'])
  editor.updateNodeProps('a', { stroke: '#dc2626' })
  assert.equal(layers()[2]!.stroke(), '#dc2626')

  editor.selectNodes(['a'])
  editor.addConnectorPoint({ x: 200, y: 100 })
  editor.dragPoint(1, [{ x: 200, y: 180 }])
  for (const layer of layers()) {
    assert.deepEqual(layer.points(), [0, 0, 100, 80, 200, 0], layer.name())
    assert.equal(layer.cornerRadius(), 20, layer.name())
  }
  editor.updateNodeProps('a', { strokeWidth: 4 })
  assert.deepEqual(visible(), ['line', 'flow-line'])
})

test('line width scales with the canvas while thin lines stay easy to click', (t) => {
  const { editor } = setup(
    t,
    LINES.map((component) => line(component, { component, strokeWidth: 4 })),
  )
  const wide = setup(t, [line('a', { strokeWidth: 60 })])
  const getShapes = (target: TestEditor, id: string) => {
    const node = target.getNode(id)
    return (node instanceof Konva.Group ? node.getChildren() : [node]) as Konva.Line[]
  }
  for (const id of LINES) {
    for (const shape of getShapes(editor, id)) assert.equal(shape.strokeScaleEnabled(), true, id)
  }
  for (const scale of [0.25, 1, 2]) {
    editor.setViewport(0, 0, scale)
    for (const id of LINES.filter((component) => component !== 'arc-arrow')) {
      const width = Number(getShapes(editor, id)[0]!.hitStrokeWidth())
      assert.ok(width * editor.getViewport().scale >= 24, `${id} ${scale}`)
    }
    wide.editor.setViewport(0, 0, scale)
    assert.ok(Number(getShapes(wide.editor, 'a')[0]!.hitStrokeWidth()) >= 60)
  }
})
