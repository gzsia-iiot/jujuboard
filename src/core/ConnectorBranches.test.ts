import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { createKonvaNode } from './Node.ts'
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

const pipe = (id: string, path: Pair[], patch: Partial<BoardNode> = {}): BoardNode => {
  const x = Math.min(...path.map(([value]) => value))
  const y = Math.min(...path.map(([, value]) => value))
  return box(id, x, y, {
    component: 'arc-pipeline',
    width: Math.max(1, ...path.map(([value]) => value - x)),
    height: Math.max(1, ...path.map(([, value]) => value - y)),
    points: path.flatMap(([left, top]) => [left - x, top - y]),
    strokeWidth: 16,
    autoRoute: true,
    ...patch,
  })
}

class TestEditor extends EditorEngine {
  getKonva(id: string) {
    return this.konvaNodeMap.get(id)!
  }

  dragPoint(index: number, x: number, y: number) {
    const handle = this.stage.find<Konva.Circle>('.point-handle')[index]!
    handle.fire('dragstart', { evt: {} })
    handle.position({ x, y })
    handle.fire('dragmove', { evt: {} })
    handle.fire('dragend', { evt: {} })
  }
}

const setup = (t: test.TestContext, nodes: BoardNode[]) => {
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
  const path = (id: string) => {
    const { x, y, points } = get(id)
    return Array.from({ length: points!.length / 2 }, (_, index): Pair => [
      Math.round(x + points![index * 2]!),
      Math.round(y + points![index * 2 + 1]!),
    ])
  }
  return { editor, get, path }
}

const MAIN: Pair[] = [[100, 200], [500, 200]]
const onMain = (position: number) => ({ nodeId: 'main', portId: 'path', position })

test('a pipe end can join another pipe of the same kind', (t) => {
  const { editor, get, path } = setup(t, [
    pipe('main', MAIN),
    pipe('branch', [[300, 400], [400, 400]]),
    pipe('wire', [[300, 450], [400, 450]], { component: 'arc-wire' }),
  ])
  editor.selectNodes(['branch'])
  editor.dragPoint(1, 303, 209)
  // 与另一端对齐后垂直接到管壁，不盖住主管。
  assert.deepEqual(get('branch').endLink, onMain(0.5))
  assert.deepEqual(path('branch'), [[300, 400], [300, 207]])

  // 靠近末端时接到末端，沿原方向延伸。
  editor.dragPoint(1, 495, 203)
  assert.deepEqual(get('branch').endLink, onMain(1))
  assert.deepEqual(path('branch').pop(), [500, 200])

  // 主管不能反过来接到自己的支管上，电线不能接到管道上。
  editor.selectNodes(['main'])
  editor.dragPoint(0, 301, 399)
  assert.equal(get('main').startLink, undefined)
  editor.selectNodes(['wire'])
  editor.dragPoint(0, 200, 250)
  editor.dragPoint(0, 301, 399)
  assert.equal(get('wire').startLink, undefined)
})

test('branches follow the main pipe in one undo step, level by level', (t) => {
  const { editor, get, path } = setup(t, [
    box('a', 0, 170),
    // 顺序与依赖关系相反，也要得到正确的结果。
    pipe('twig', [[307, 300], [380, 300]], {
      startLink: { nodeId: 'branch', portId: 'path', position: 0.5 },
    }),
    pipe('branch', [[300, 207], [300, 393]], { startLink: onMain(0.5) }),
    pipe('main', MAIN, { startLink: { nodeId: 'a', portId: 'right' } }),
  ])
  const before = ['main', 'branch', 'twig'].map(path)
  editor.updateNodesWithHistory([{ id: 'a', props: { y: 140 } }])
  // 主管变成直角弯，支管仍然接在主管上。
  assert.deepEqual(path('main')[0], [100, 170])
  assert.notDeepEqual(path('branch'), before[1])
  assert.ok(get('branch').startLink && get('twig').startLink)
  editor.undo()
  assert.deepEqual(['main', 'branch', 'twig'].map(path), before)

  editor.selectNodes(['main'])
  editor.nudgeSelection(0, 30)
  assert.deepEqual(path('branch'), [[300, 237], [300, 393]])
  assert.deepEqual(path('twig')[0], [307, 315])
  editor.undo()
  assert.deepEqual(['main', 'branch', 'twig'].map(path), before)
})

test('branches follow while the main pipe is dragged and return with it', (t) => {
  const { editor } = setup(t, [
    pipe('main', MAIN),
    pipe('branch', [[300, 207], [300, 393]], { startLink: onMain(0.5) }),
  ])
  const main = editor.getKonva('main')
  const branch = editor.getKonva('branch')
  editor.selectNodes(['main'])
  main.fire('dragstart')
  main.position({ x: 100, y: 240 })
  main.fire('dragmove')
  assert.equal(Math.round(branch.y()), Math.round(main.y()) + 7)
  main.position({ x: 100, y: 200 })
  main.fire('dragmove')
  main.fire('dragend')
  assert.equal(Math.round(branch.y()), Math.round(main.y()) + 7)
})

test('a branch switches sides instead of disconnecting, and detaches when moved away', (t) => {
  const { editor, get, path } = setup(t, [
    pipe('main', MAIN),
    pipe('branch', [[300, 207], [300, 393]], { startLink: onMain(0.5) }),
  ])
  editor.selectNodes(['branch'])
  editor.dragPoint(1, 300, 60)
  assert.deepEqual(path('branch'), [[300, 193], [300, 60]])
  assert.deepEqual(get('branch').startLink, onMain(0.5))
  editor.nudgeSelection(60, 0)
  assert.equal(get('branch').startLink, undefined)
  editor.undo()

  editor.selectNodes(['main'])
  editor.removeSelectedNodes()
  assert.equal(get('branch').startLink, undefined)
  editor.undo()
  assert.deepEqual(get('branch').startLink, onMain(0.5))

  editor.selectNodes(['main', 'branch'])
  editor.duplicateSelection()
  const copies = editor.exportDocument().nodes.filter(({ id }) => id.startsWith('new-'))
  const copiedBranch = copies.find(({ startLink }) => startLink)!
  const copiedMain = copies.find(({ startLink }) => !startLink)!
  assert.deepEqual(copiedBranch.startLink, { ...onMain(0.5), nodeId: copiedMain.id })
})

test('pipes linked to each other in an imported screen do not loop', (t) => {
  const { editor, path } = setup(t, [
    pipe('main', MAIN, { startLink: { nodeId: 'branch', portId: 'path', position: 0.5 } }),
    pipe('branch', [[300, 207], [300, 393]], { startLink: onMain(0.5) }),
    pipe('broken', [[0, 0], [50, 0]], { startLink: { nodeId: 'main', portId: 'path', position: 9 } }),
  ])
  editor.updateNodesWithHistory([{ id: 'branch', props: { x: 320 } }])
  editor.undo()
  assert.deepEqual(path('main'), MAIN)
})

test('a wire joined to another wire always shows its junction dot', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const dots = (patch: Partial<BoardNode>) => {
    const group = createKonvaNode(pipe('w', MAIN, { component: 'arc-wire', ...patch })) as Konva.Group
    return ['.start-dot', '.end-dot'].map((name) => group.findOne(name)!.visible())
  }
  assert.deepEqual(dots({ endLink: onMain(0.5) }), [false, true])
  assert.deepEqual(dots({ endLink: { nodeId: 'a', portId: 'left' } }), [false, false])
})
