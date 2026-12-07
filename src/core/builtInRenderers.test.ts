import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { builtInEditorElements } from '../elements/builtInElements.js'
import { createBoardDocument } from '../utils/boardDocuments.ts'
import { BaseCanvas } from './BaseCanvas.ts'
import { EditorEngine } from './EditorEngine.ts'
import { normalizeKonvaNodeTransform } from './Node.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import type { BoardNode } from './types.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

class TestCanvas extends BaseCanvas {
  protected onNodeCreated() {}

  getNode(id: string) {
    return this.konvaNodeMap.get(id)
  }

  getNodeCount() {
    return this.konvaNodeMap.size
  }
}

class TestEditor extends EditorEngine {
  getNode(id: string) {
    return this.konvaNodeMap.get(id)
  }
}

class TestRuntime extends RuntimeEngine {
  getNode(id: string) {
    return this.konvaNodeMap.get(id)
  }
}

const createCatalogDocument = () =>
  createBoardDocument({
    meta: { screenId: 'renderer-catalog', title: '渲染器目录' },
    nodes: [
      ...builtInEditorElements.map((element, index) => ({
        ...element,
        id: element.id,
        x: index * 10,
        y: index * 20,
        properties: { visible: true },
      })),
      {
        id: 'polyline-extra',
        name: '折线',
        component: 'arc-polyline',
        x: 0,
        y: 0,
        properties: { visible: true },
      },
      {
        id: 'image-extra',
        name: '图片',
        component: 'arc-image',
        x: 0,
        y: 0,
        properties: { visible: true },
      },
      {
        id: 'svg-extra',
        name: 'SVG',
        component: 'arc-svg',
        x: 0,
        y: 0,
        properties: { visible: true },
      },
    ],
  })

test('all built-in catalog components mount through the shared renderer registry', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const canvas = new TestCanvas(environment.createContainer())
  canvas.loadDocument(createCatalogDocument())

  assert.equal(canvas.getNodeCount(), builtInEditorElements.length + 3)
  assert.ok(canvas.getNode('shape-rect') instanceof Konva.Rect)
  assert.ok(canvas.getNode('shape-circle') instanceof Konva.Circle)
  assert.ok(canvas.getNode('shape-star') instanceof Konva.Star)
  assert.ok(canvas.getNode('text') instanceof Konva.Group)
  assert.ok(canvas.getNode('connector-arrow') instanceof Konva.Arrow)
  assert.ok(canvas.getNode('image-custom') instanceof Konva.Image)
  assert.ok(canvas.getNode('controller-numeric-input') instanceof Konva.Rect)
  assert.ok(canvas.getNode('controller-iframe') instanceof Konva.Rect)
  assert.ok(canvas.getNode('controller-modal-iframe') instanceof Konva.Rect)

  const line = canvas.getNode('connector-line') as Konva.Group
  assert.deepEqual(line.findOne<Konva.Line>('.line')?.points(), [0, 0, 220, 0])
  assert.ok(canvas.getNode('polyline-extra') instanceof Konva.Line)
  assert.ok(canvas.getNode('image-extra') instanceof Konva.Image)
  assert.ok(canvas.getNode('svg-extra') instanceof Konva.Image)

  const tags = canvas.getNode('controller-tags') as Konva.Group
  assert.equal(tags.findOne<Konva.Text>('.label')?.text(), '--')
  const time = canvas.getNode('datetime') as Konva.Group
  assert.ok(time.findOne<Konva.Text>('.label')?.text())
  const pipeline = canvas.getNode('connector-pipeline') as Konva.Group
  assert.equal(pipeline.findOne<Konva.Line>('.flow-line')?.visible(), true)

  canvas.destroy()
  environment.flushAnimationFrames()
  assert.equal(environment.getPendingFrameCount(), 0)
})

test('editor and runtime mount identical component implementations', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const document = createBoardDocument({
    nodes: [
      {
        id: 'text-1',
        name: '文本',
        component: 'arc-text',
        x: 0,
        y: 0,
        width: 200,
        height: 60,
        text: '相同渲染',
        properties: { visible: true },
      },
      {
        id: 'tags-1',
        name: '变量',
        component: 'arc-tags',
        x: 0,
        y: 80,
        text: '值：{value}',
        properties: { visible: true },
      },
    ],
  })
  const editor = new TestEditor(environment.createContainer())
  const runtime = new TestCanvas(environment.createContainer())
  editor.loadDocument(document)
  runtime.loadDocument(document)

  for (const id of ['text-1', 'tags-1']) {
    const editorNode = editor.getNode(id) as Konva.Group
    const runtimeNode = runtime.getNode(id) as Konva.Group
    assert.equal(editorNode.className, runtimeNode.className)
    assert.equal(
      editorNode.findOne<Konva.Text>('.label')?.text(),
      runtimeNode.findOne<Konva.Text>('.label')?.text(),
    )
  }

  editor.destroy()
  runtime.destroy()
})

test('runtime value bindings update tags, status light and button visuals', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const binding = (id: string, valueType: 'text' | 'boolean') => ({
    id,
    property: 'value',
    tagId: 'status',
    fallbackValue: valueType === 'boolean' ? false : '--',
    enabled: true,
    valueType,
  })
  const nodes: BoardNode[] = [
    {
      id: 'tags-1',
      name: '变量',
      component: 'arc-tags',
      x: 0,
      y: 0,
      text: '状态：{value}',
      dataBinding: [binding('binding-tags', 'text')],
      properties: { visible: true },
    },
    {
      id: 'light-1',
      name: '状态灯',
      component: 'arc-status-light',
      x: 0,
      y: 50,
      activeFill: '#22c55e',
      dataBinding: [binding('binding-light', 'boolean')],
      properties: { visible: true },
    },
    {
      id: 'button-1',
      name: '按钮',
      component: 'arc-button',
      x: 0,
      y: 100,
      activeFill: '#2563eb',
      dataBinding: [binding('binding-button', 'boolean')],
      properties: { visible: true },
    },
  ]
  const runtime = new TestRuntime(environment.createContainer())
  runtime.loadDocument(createBoardDocument({ nodes }))

  runtime.pushTelemetry({ status: true })
  environment.flushAnimationFrames()

  const tags = runtime.getNode('tags-1') as Konva.Group
  assert.equal(tags.findOne<Konva.Text>('.label')?.text(), '状态：true')
  const light = runtime.getNode('light-1') as Konva.Group
  assert.equal(light.findOne<Konva.Circle>('.lamp')?.fill(), '#22c55e')
  const button = runtime.getNode('button-1') as Konva.Group
  assert.equal(button.findOne<Konva.Rect>('.background')?.fill(), '#2563eb')
  runtime.destroy()
})

test('connector renderer normalizes scaled points back into document geometry', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const canvas = new TestCanvas(environment.createContainer())
  const document = createBoardDocument({
    nodes: [
      {
        id: 'line-1',
        name: '直线',
        component: 'arc-line',
        x: 10,
        y: 20,
        width: 100,
        height: 1,
        points: [0, 0, 100, 0],
        properties: { visible: true },
      },
    ],
  })
  canvas.loadDocument(document)
  const node = canvas.getNode('line-1')!
  node.scale({ x: 2, y: 2 })

  assert.deepEqual(normalizeKonvaNodeTransform(node, document.nodes[0]), {
    x: 10,
    y: 20,
    width: 200,
    height: 1,
    points: [0, 0, 200, 0],
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
  })
  canvas.destroy()
})
