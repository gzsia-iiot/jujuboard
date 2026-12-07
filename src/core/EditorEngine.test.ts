import test from 'node:test'
import assert from 'node:assert/strict'

import { EditorEngine } from './EditorEngine.ts'
import type { CanvasSchema, NodeSchema } from './types.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

const createSchema = (): CanvasSchema => ({
  width: 1600,
  height: 900,
  backgroundColor: '#f8fafc',
  nodes: [
    {
      id: 'rect-1',
      name: '矩形 A',
      type: 'rect',
      x: 10,
      y: 20,
      width: 100,
      height: 60,
      fill: '#111111',
    },
    {
      id: 'text-1',
      name: '标题',
      type: 'text',
      x: 200,
      y: 40,
      text: '原始文本',
      fontSize: 20,
    },
  ],
})

const createEditor = (t: test.TestContext) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const editor = new EditorEngine(environment.createContainer())
  t.after(() => editor.destroy())
  return editor
}

test('EditorEngine export preserves design size, background and independent node data', (t) => {
  const editor = createEditor(t)
  const schema = createSchema()
  editor.loadSchema(schema)
  editor.setViewport(300, 200, 2)
  schema.nodes[0].fill = '#ffffff'

  const exported = editor.exportSchema()
  assert.equal(exported.width, 1600)
  assert.equal(exported.height, 900)
  assert.equal(exported.backgroundColor, '#f8fafc')
  assert.equal(exported.nodes[0].fill, '#111111')

  exported.nodes[0].fill = '#000000'
  assert.equal(editor.exportSchema().nodes[0].fill, '#111111')
})

test('EditorEngine add, undo and redo update nodes and history callbacks', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const historyStates: Array<[boolean, boolean]> = []
  const editor = new EditorEngine(environment.createContainer(), {
    onHistoryChange: (canUndo, canRedo) => historyStates.push([canUndo, canRedo]),
  })
  t.after(() => editor.destroy())
  editor.loadSchema(createSchema())
  const circle: NodeSchema = {
    id: 'circle-1',
    name: '圆形',
    type: 'circle',
    x: 50,
    y: 60,
    radius: 30,
  }

  editor.addNode(circle)
  assert.deepEqual(editor.exportSchema().nodes.map((node) => node.id), [
    'rect-1',
    'text-1',
    'circle-1',
  ])
  editor.undo()
  assert.deepEqual(editor.exportSchema().nodes.map((node) => node.id), ['rect-1', 'text-1'])
  editor.redo()
  assert.equal(editor.exportSchema().nodes.at(-1)?.id, 'circle-1')
  assert.deepEqual(historyStates.at(-1), [true, false])
})

test('EditorEngine property updates and multi-node removal are atomic history commands', (t) => {
  const editor = createEditor(t)
  editor.loadSchema(createSchema())

  editor.updateNodeProps('rect-1', { x: 80, fill: '#ff0000' })
  assert.equal(editor.exportSchema().nodes[0].x, 80)
  assert.equal(editor.exportSchema().nodes[0].fill, '#ff0000')
  editor.undo()
  assert.equal(editor.exportSchema().nodes[0].x, 10)
  assert.equal(editor.exportSchema().nodes[0].fill, '#111111')
  editor.redo()
  assert.equal(editor.exportSchema().nodes[0].x, 80)

  editor.selectNodes(['rect-1', 'text-1'])
  editor.removeSelectedNodes()
  assert.deepEqual(editor.exportSchema().nodes, [])
  editor.undo()
  assert.deepEqual(editor.exportSchema().nodes.map((node) => node.id), ['rect-1', 'text-1'])
  editor.redo()
  assert.deepEqual(editor.exportSchema().nodes, [])
})

test('EditorEngine selection returns isolated schema data', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const selections: Array<{ ids: Set<string>; schema: NodeSchema | null }> = []
  const editor = new EditorEngine(environment.createContainer(), {
    onSelectionChange: (ids, schema) => {
      selections.push({ ids, schema })
    },
  })
  t.after(() => editor.destroy())
  editor.loadSchema(createSchema())

  editor.selectNodes(['rect-1'])
  assert.deepEqual([...selections.at(-1)!.ids], ['rect-1'])
  const activeSchema = selections.at(-1)!.schema
  assert.ok(activeSchema)
  assert.equal(activeSchema.name, '矩形 A')
  activeSchema.name = '外部修改'
  assert.equal(editor.exportSchema().nodes[0].name, '矩形 A')

  editor.clearSelection()
  assert.equal(selections.at(-1)!.ids.size, 0)
  assert.equal(selections.at(-1)!.schema, null)
})
