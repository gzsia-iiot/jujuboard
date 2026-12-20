import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { createNodeFromElement, getBuiltInElements } from './components/palette.ts'
import { moveEndPoint } from './connectorLinks.ts'
import { createKonvaNode, getNodePorts } from './Node.ts'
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

/** 从 a 的右侧水平出来，拐弯后接到 b 的左侧。 */
const pipe = (patch: Partial<BoardNode> = {}): BoardNode =>
  box('p', 200, 130, {
    component: 'arc-pipeline',
    width: 200,
    height: 100,
    points: [0, 0, 100, 0, 100, 100, 200, 100],
    startLink: { nodeId: 'a', portId: 'right' },
    endLink: { nodeId: 'b', portId: 'left' },
    ...patch,
  })

class TestEditor extends EditorEngine {
  getKonva(id: string) {
    return this.konvaNodeMap.get(id)!
  }

  getMarkers() {
    return this.stage.find<Konva.Circle>('.port-marker')
  }

  getHandles() {
    return this.stage.find<Konva.Circle>('.point-handle')
  }

  dragPoint(index: number, x: number, y: number, check = () => {}) {
    const handle = this.getHandles()[index]!
    handle.fire('dragstart', { evt: {} })
    handle.position({ x, y })
    handle.fire('dragmove', { evt: {} })
    check()
    handle.fire('dragend', { evt: {} })
  }
}

const setup = (t: test.TestContext, nodes: BoardNode[] = [box('a', 100, 100), box('b', 400, 200), pipe()]) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  let nextId = 0
  const editor = new TestEditor(environment.createContainer(), {}, {
    bindKeyboard: false,
    createId: () => `new-${nextId++}`,
  })
  t.after(() => editor.destroy())
  editor.loadDocument(createBoardDocument({ nodes }))
  const get = (id: string) => editor.exportDocument().nodes.find((item) => item.id === id)!
  /** 画布坐标中的各个点。 */
  const path = (id = 'p') => {
    const { x, y, points } = get(id)
    return Array.from({ length: points!.length / 2 }, (_, index): Pair => [
      x + points![index * 2]!,
      y + points![index * 2 + 1]!,
    ])
  }
  return { editor, get, path }
}

const START: Pair[] = [[200, 130], [300, 130], [300, 230], [400, 230]]

test('an end snaps to a nearby port and can be pulled off again', (t) => {
  const { editor, get, path } = setup(t, [
    box('a', 100, 100),
    box('hidden', 320, 60, { properties: { visible: false } }),
    pipe({ x: 300, y: 300, width: 200, height: 1, points: [0, 0, 200, 0], startLink: undefined, endLink: undefined }),
  ])
  editor.selectNodes(['p'])
  editor.dragPoint(0, 209, 124, () => {
    const radii = editor.getMarkers().map((marker) => marker.radius())
    assert.equal(radii.length, 4)
    assert.equal(radii.filter((radius) => radius === 10).length, 1)
  })
  assert.equal(editor.getMarkers().length, 0)
  assert.deepEqual(get('p').startLink, { nodeId: 'a', portId: 'right' })
  assert.deepEqual(path(), [[200, 130], [500, 300]])
  assert.equal(editor.getHandles()[0]!.fill(), '#22c55e')
  assert.equal(editor.getHandles()[1]!.fill(), '#ffffff')

  // 隐藏的图元不能连接。
  editor.dragPoint(1, 322, 92)
  assert.equal(get('p').endLink, undefined)

  editor.dragPoint(0, 260, 160)
  assert.equal(get('p').startLink, undefined)
  editor.undo()
  assert.deepEqual(get('p').startLink, { nodeId: 'a', portId: 'right' })
})

test('a linked pipe follows its device in one undo step and stays straight', (t) => {
  const { editor, get, path } = setup(t)
  assert.deepEqual(path(), START)
  editor.updateNodesWithHistory([{ id: 'a', props: { x: 80, y: 60 } }])
  assert.deepEqual(path(), [[180, 90], [300, 90], [300, 230], [400, 230]])
  assert.deepEqual(get('p').endLink, { nodeId: 'b', portId: 'left' })

  // 改变大小和旋转同样会移动接口。
  editor.updateNodesWithHistory([{ id: 'b', props: { height: 100 } }])
  assert.deepEqual(path()[3], [400, 250])
  editor.undo()
  editor.undo()
  assert.deepEqual(path(), START)
  editor.redo()
  assert.deepEqual(path()[0], [180, 90])
})

test('linked pipes follow while a device is being dragged', (t) => {
  const { editor, path } = setup(t)
  const device = editor.getKonva('a')
  const line = () => {
    const group = editor.getKonva('p') as Konva.Group
    const points = group.findOne<Konva.Line>('.line')!.points()
    return [group.x() + points[0]!, group.y() + points[1]!]
  }
  editor.selectNodes(['a'])
  device.fire('dragstart')
  for (const position of [{ x: 60, y: 50 }, { x: 20, y: 300 }]) {
    device.position(position)
    device.fire('dragmove')
    assert.deepEqual(line(), [device.x() + 100, device.y() + 30])
  }
  // 松开之前不写入画面数据。
  assert.deepEqual(path(), START)
  device.fire('dragend')
  assert.deepEqual(path()[0], line())
  editor.undo()
  assert.deepEqual(path(), START)
  assert.deepEqual(line(), [200, 130])
})

test('moving only the pipe disconnects it, moving everything keeps it connected', (t) => {
  const { editor, get, path } = setup(t)
  editor.selectNodes(['a', 'b', 'p'])
  editor.nudgeSelection(0, 10, 0)
  editor.nudgeSelection(0, 10, 100)
  assert.deepEqual(path(), START.map(([x, y]) => [x, y + 20]))
  assert.ok(get('p').startLink && get('p').endLink)
  editor.undo()

  // 连续微调设备合并为一步，线条也一起撤销。
  editor.selectNodes(['a'])
  editor.nudgeSelection(0, 10, 5000)
  editor.nudgeSelection(0, 10, 5100)
  assert.deepEqual(path()[0], [200, 150])
  editor.undo()
  assert.deepEqual(path(), START)

  editor.selectNodes(['p'])
  editor.nudgeSelection(0, 10, 9000)
  assert.equal(get('p').startLink, undefined)
  assert.equal(get('p').endLink, undefined)
  editor.updateNodesWithHistory([{ id: 'a', props: { x: 0 } }])
  assert.deepEqual(path()[0], [200, 140])
  editor.undo()
  editor.undo()
  assert.deepEqual(get('p').startLink, { nodeId: 'a', portId: 'right' })
})

test('deleting and copying keep links consistent', (t) => {
  const { editor, get, path } = setup(t)
  editor.selectNodes(['a'])
  editor.removeSelectedNodes()
  assert.equal(get('p').startLink, undefined)
  assert.deepEqual(get('p').endLink, { nodeId: 'b', portId: 'left' })
  editor.undo()
  assert.deepEqual(get('p').startLink, { nodeId: 'a', portId: 'right' })

  // 一起复制的设备换成副本，没有一起复制的不再相连。
  editor.selectNodes(['a', 'p'])
  editor.duplicateSelection()
  const copies = editor.exportDocument().nodes.filter(({ id }) => id.startsWith('new-'))
  const copiedPipe = copies.find(({ component }) => component === 'arc-pipeline')!
  const copiedBox = copies.find(({ component }) => component === 'konva-rect')!
  assert.deepEqual(copiedPipe.startLink, { nodeId: copiedBox.id, portId: 'right' })
  assert.equal(copiedPipe.endLink, undefined)
  editor.undo()

  editor.selectNodes(['p'])
  editor.cutSelection()
  editor.pasteSelection()
  assert.deepEqual(get('p').startLink, { nodeId: 'a', portId: 'right' })
  editor.updateNodesWithHistory([{ id: 'a', props: { y: 80 } }])
  assert.deepEqual(path()[0], [200, 110])
})

test('broken links in an imported screen are ignored', (t) => {
  const { editor, path } = setup(t, [
    box('a', 100, 100),
    pipe({ startLink: { nodeId: 'missing', portId: 'left' }, endLink: 'bad' as never }),
  ])
  editor.updateNodesWithHistory([{ id: 'a', props: { x: 0 } }])
  editor.updateNodesWithHistory([{ id: 'p', props: { y: 200 } }])
  assert.deepEqual(path()[0], [200, 200])
})

test('devices offer ports that follow their drawn size', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const ports = (id: string, patch: Partial<BoardNode> = {}) => {
    const element = getBuiltInElements().find((item) => item.id === id)!
    const node = createKonvaNode({ ...createNodeFromElement(element, id), ...patch })
    return Object.fromEntries((getNodePorts(node) ?? []).map((port) => [port.id, [port.x, port.y]]))
  }
  assert.deepEqual(ports('equipment-valve', { width: 200, height: 180 }).left, [16, 122])
  // 图形等比缩放后居中，接口跟着图形走。
  assert.deepEqual(ports('equipment-valve', { width: 200, height: 360 }).left, [16, 212])
  for (const id of ['equipment-fan', 'equipment-pump', 'equipment-mixer', 'image-custom']) {
    assert.ok(Object.keys(ports(id)).length >= 3, id)
  }
  assert.deepEqual(ports('shape-circle', { radius: 30 }).right, [30, 0])
  assert.deepEqual(ports('connector-line'), {})
})

test('moving an end keeps the neighbouring segment horizontal or vertical', () => {
  const at = (...points: Pair[]) => points.map(([x, y]) => ({ x, y }))
  const corner = at([0, 0], [100, 0], [100, 50])
  assert.deepEqual(moveEndPoint(corner, true, { x: -10, y: 20 }), at([-10, 20], [100, 20], [100, 50]))
  assert.deepEqual(moveEndPoint(corner, false, { x: 130, y: 80 }), at([0, 0], [130, 0], [130, 80]))
  assert.deepEqual(moveEndPoint(at([0, 0], [50, 0]), true, { x: 0, y: 20 }), at([0, 20], [50, 0]))
  const straight = at([0, 0], [50, 0], [100, 0])
  assert.deepEqual(moveEndPoint(straight, true, { x: 0, y: 20 }), at([0, 20], [50, 0], [100, 0]))
})
