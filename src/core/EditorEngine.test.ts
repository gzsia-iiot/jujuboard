import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import type { BoardNode } from './types.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

class TestEditorEngine extends EditorEngine {
  getNode(id: string) {
    return this.konvaNodeMap.get(id)
  }
}

const createDocument = () =>
  createBoardDocument({
    meta: { screenId: 'editor-test', title: '编辑器测试' },
    canvasState: { width: 1600, height: 900 },
    themeSettings: { canvasBackground: '#f8fafc' },
    nodes: [
      {
        id: 'rect-1',
        name: '矩形 A',
        component: 'konva-rect',
        x: 10,
        y: 20,
        width: 100,
        height: 60,
        fill: '#111111',
        properties: { visible: true },
      },
      {
        id: 'text-1',
        name: '标题',
        component: 'arc-text',
        x: 200,
        y: 40,
        text: '原始文本',
        fontSize: 20,
        properties: { visible: true },
      },
    ],
  })

const createEditor = (t: test.TestContext) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const editor = new TestEditorEngine(environment.createContainer())
  t.after(() => editor.destroy())
  return editor
}

test('EditorEngine export preserves design settings and independent node data', (t) => {
  const editor = createEditor(t)
  const document = createDocument()
  editor.loadDocument(document)
  editor.setViewport(300, 200, 2)
  document.nodes[0].fill = '#ffffff'

  const exported = editor.exportDocument()
  assert.equal(exported.settings.canvasState.width, 1600)
  assert.equal(exported.settings.canvasState.height, 900)
  assert.equal(exported.settings.themeSettings.canvasBackground, '#f8fafc')
  assert.deepEqual(exported.meta, { screenId: 'editor-test', title: '编辑器测试' })
  assert.equal(exported.nodes[0].fill, '#111111')

  exported.nodes[0].fill = '#000000'
  assert.equal(editor.exportDocument().nodes[0].fill, '#111111')
})

test('EditorEngine round-trips a real BoardDocument without losing fields', (t) => {
  const editor = createEditor(t)
  const fixtureUrl = new URL('./fixtures/board-document-v1.json', import.meta.url)
  const document = JSON.parse(readFileSync(fixtureUrl, 'utf8'))

  editor.loadDocument(document)

  assert.deepEqual(editor.exportDocument(), document)
})

test('EditorEngine add, undo and redo update nodes and history callbacks', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const historyStates: Array<[boolean, boolean]> = []
  const editor = new TestEditorEngine(environment.createContainer(), {
    onHistoryChange: (canUndo, canRedo) => historyStates.push([canUndo, canRedo]),
  })
  t.after(() => editor.destroy())
  editor.loadDocument(createDocument())
  const circle: BoardNode = {
    id: 'circle-1',
    name: '圆形',
    component: 'konva-circle',
    x: 50,
    y: 60,
    radius: 30,
    properties: { visible: true },
  }

  editor.addNode(circle)
  assert.deepEqual(editor.exportDocument().nodes.map((node) => node.id), [
    'rect-1',
    'text-1',
    'circle-1',
  ])
  editor.undo()
  assert.deepEqual(editor.exportDocument().nodes.map((node) => node.id), ['rect-1', 'text-1'])
  editor.redo()
  assert.equal(editor.exportDocument().nodes.at(-1)?.id, 'circle-1')
  assert.deepEqual(historyStates.at(-1), [true, false])
})

test('EditorEngine property updates and multi-node removal are atomic history commands', (t) => {
  const editor = createEditor(t)
  editor.loadDocument(createDocument())

  editor.updateNodeProps('rect-1', { x: 80, fill: '#ff0000' })
  assert.equal(editor.exportDocument().nodes[0].x, 80)
  assert.equal(editor.exportDocument().nodes[0].fill, '#ff0000')
  editor.undo()
  assert.equal(editor.exportDocument().nodes[0].x, 10)
  assert.equal(editor.exportDocument().nodes[0].fill, '#111111')
  editor.redo()
  assert.equal(editor.exportDocument().nodes[0].x, 80)

  editor.selectNodes(['rect-1', 'text-1'])
  editor.removeSelectedNodes()
  assert.deepEqual(editor.exportDocument().nodes, [])
  editor.undo()
  assert.deepEqual(editor.exportDocument().nodes.map((node) => node.id), ['rect-1', 'text-1'])
  editor.redo()
  assert.deepEqual(editor.exportDocument().nodes, [])
})

test('EditorEngine applies nested visibility to both document and Konva node', (t) => {
  const editor = createEditor(t)
  editor.loadDocument(createDocument())

  editor.updateNodeProps('rect-1', { properties: { visible: false } })
  assert.equal(editor.exportDocument().nodes[0].properties.visible, false)
  assert.equal(editor.getNode('rect-1')?.visible(), false)

  editor.undo()
  assert.equal(editor.exportDocument().nodes[0].properties.visible, true)
  assert.equal(editor.getNode('rect-1')?.visible(), true)
})

test('EditorEngine selection returns isolated node data', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const selections: Array<{ ids: Set<string>; schema: BoardNode | null }> = []
  const editor = new TestEditorEngine(environment.createContainer(), {
    onSelectionChange: (ids, schema) => {
      selections.push({ ids, schema })
    },
  })
  t.after(() => editor.destroy())
  editor.loadDocument(createDocument())

  editor.selectNodes(['rect-1'])
  assert.deepEqual([...selections.at(-1)!.ids], ['rect-1'])
  const activeNode = selections.at(-1)!.schema
  assert.ok(activeNode)
  assert.equal(activeNode.name, '矩形 A')
  activeNode.name = '外部修改'
  assert.equal(editor.exportDocument().nodes[0].name, '矩形 A')

  editor.clearSelection()
  assert.equal(selections.at(-1)!.ids.size, 0)
  assert.equal(selections.at(-1)!.schema, null)
})


test('EditorEngine emits only the dragged DOM widget and disables DOM interaction', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  let structuralUpdates = 0
  const snapshots: Array<{ id: string; interactive: boolean; x: number }> = []
  const editor = new TestEditorEngine(environment.createContainer(), {
    onDomWidgetsChange: () => structuralUpdates++,
    onDomWidgetChange: (widget) => {
      snapshots.push({
        id: widget.schema.id,
        interactive: widget.interactive,
        x: widget.transform.x,
      })
    },
  })
  t.after(() => editor.destroy())
  const document = createDocument()
  document.nodes.push({
    id: 'iframe-1',
    name: '详情',
    component: 'arc-iframe',
    x: 400,
    y: 100,
    width: 480,
    height: 300,
    properties: { visible: true },
  })
  editor.loadDocument(document)
  const initialStructuralUpdates = structuralUpdates

  editor.getNode('iframe-1')?.fire('dragmove')

  assert.equal(structuralUpdates, initialStructuralUpdates)
  assert.deepEqual(snapshots.at(-1), { id: 'iframe-1', interactive: false, x: 400 })
})
