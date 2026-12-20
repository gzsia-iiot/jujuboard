import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { BaseCanvas } from './BaseCanvas.ts'
import { createNodeFromElement, getBuiltInElements } from './components/palette.ts'
import { EditorEngine } from './EditorEngine.ts'
import { normalizeKonvaNodeTransform } from './Node.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import type { BoardNode } from './types.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

const builtInEditorElements = getBuiltInElements()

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
        ...createNodeFromElement(element, element.id),
        x: index * 10,
        y: index * 20,
      })),
      {
        id: 'image-extra',
        name: '图片',
        component: 'arc-image',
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

  assert.equal(canvas.getNodeCount(), builtInEditorElements.length + 1)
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
  assert.ok(canvas.getNode('image-extra') instanceof Konva.Image)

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
        label: '温度',
        unit: '°C',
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
    // 编辑器中没有实时值，变量图元的数值位置显示的内容不同。
    const name = id === 'tags-1' ? '.caption' : '.label'
    assert.ok(editorNode.findOne<Konva.Text>(name)?.text())
    assert.equal(
      editorNode.findOne<Konva.Text>(name)?.text(),
      runtimeNode.findOne<Konva.Text>(name)?.text(),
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
      label: '状态',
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
  assert.equal(tags.findOne<Konva.Text>('.label')?.text(), '开')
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

test('data components show the abnormal reason but never the sample time', (t) => {
  const environment = installKonvaTestEnvironment()
  const runtime = new TestRuntime(environment.createContainer())
  t.after(() => {
    runtime.destroy()
    environment.restore()
  })
  runtime.loadDocument(
    createBoardDocument({
      nodes: ['arc-tags', 'arc-status-light'].map((component) => ({
        id: component,
        name: component,
        component,
        x: 0,
        y: 0,
        width: 150,
        height: 40,
        properties: { visible: true },
        dataBinding: [{ id: 'r', property: 'value', tagId: 't', mode: 'direct', enabled: true }],
      })),
    }),
  )
  const push = (quality: string) => {
    const timestamp = new Date().toISOString()
    runtime.pushSnapshots([
      {
        tagId: 't',
        value: 1,
        quality,
        timestamp,
        sourceTimestamp: timestamp,
        connectionState: 'connected',
        error: '',
        sequence: null,
      },
    ])
    environment.flushAnimationFrames()
  }
  const text = (id: string, name: string) =>
    (runtime.getNode(id) as Konva.Group).findOne<Konva.Text>(name)!

  for (const [quality, status] of [['good', ''], ['bad', '坏质量'], ['0', '质量不确定'], ['good', '']] as const) {
    push(quality)
    assert.equal(text('arc-tags', '.status').text(), status)
    assert.equal(text('arc-status-light', '.status').text(), status)
  }
  // 有没有异常，数值都占满整个高度并居中。
  assert.equal(text('arc-tags', '.label').height(), 40)
})

test('a steady value stays fresh when it is redrawn later', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  const environment = installKonvaTestEnvironment()
  const runtime = new TestRuntime(environment.createContainer())
  t.after(() => {
    runtime.destroy()
    environment.restore()
  })
  runtime.loadDocument(
    createBoardDocument({
      nodes: [
        {
          id: 'tag',
          name: '变量',
          component: 'arc-tags',
          x: 0,
          y: 0,
          properties: { visible: true },
          dataBinding: [
            { id: 'r', property: 'value', tagId: 't', mode: 'direct', enabled: true },
            { id: 'o', property: 'opacity', tagId: 'o', mode: 'direct', enabled: true },
          ],
        },
      ],
    }),
  )
  const snapshot = (tagId: string, value: number) => ({
    tagId,
    value,
    quality: 'good',
    timestamp: new Date().toISOString(),
    sourceTimestamp: '',
    connectionState: 'connected',
    error: '',
    sequence: null,
  })
  // 值一直不变，不会重绘，但采样时间要继续更新。
  for (let second = 0; second < 20; second += 1) {
    runtime.pushSnapshots([snapshot('t', 1), snapshot('o', 1)])
    environment.flushAnimationFrames()
    t.mock.timers.tick(1000)
  }
  runtime.pushSnapshots([snapshot('o', 0.5)])
  environment.flushAnimationFrames()
  const group = runtime.getNode('tag') as Konva.Group
  assert.equal(group.findOne<Konva.Text>('.status')!.text(), '')
})

test('runtime clips nodes to the canvas while the editor shows them', (t) => {
  const environment = installKonvaTestEnvironment()
  const clipOf = (canvas: TestRuntime | TestEditor) => canvas.getNode('a')!.getLayer()!.clip()
  const runtime = new TestRuntime(environment.createContainer())
  const editor = new TestEditor(environment.createContainer(), {}, { bindKeyboard: false })
  t.after(() => {
    runtime.destroy()
    editor.destroy()
    environment.restore()
  })
  const load = (width: number, height: number) => {
    const node = { id: 'a', name: 'a', component: 'konva-rect', x: -50, y: 0, properties: {} }
    const document = createBoardDocument({ nodes: [node], canvasState: { width, height } })
    runtime.loadDocument(document)
    editor.loadDocument(document)
  }

  load(800, 400)
  assert.deepEqual(clipOf(runtime), { x: 0, y: 0, width: 800, height: 400 })
  assert.equal(clipOf(editor).width, undefined)
  // 跳转到尺寸不同的画面后按新画面裁剪。
  load(300, 600)
  assert.deepEqual(clipOf(runtime), { x: 0, y: 0, width: 300, height: 600 })
})

test('variable background stays the same when data is offline or bad', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const canvas = new TestCanvas(environment.createContainer())
  t.after(() => canvas.destroy())

  const snapshot = { tagId: 't', value: 1, quality: 'good', connectionState: 'connected' }
  const states = {
    good: snapshot,
    bad: { ...snapshot, quality: 'bad' },
    offline: { ...snapshot, connectionState: 'disconnected' },
    missing: null,
  }
  const strokes = new Map<string, unknown>()
  for (const [backgroundFill, expected] of [
    ['#0f172a', '#0f172a'],
    [undefined, '#ffffff'],
  ]) {
    canvas.loadDocument(
      createBoardDocument({
        nodes: Object.entries(states).map(([id, value]) => ({
          id,
          name: id,
          component: 'arc-tags',
          x: 0,
          y: 0,
          backgroundFill,
          stroke: '#123456',
          bindingSnapshots: { value },
          properties: { visible: true },
        })),
      }),
    )
    for (const id of Object.keys(states)) {
      const background = (canvas.getNode(id) as Konva.Group).findOne<Konva.Rect>('.background')!
      assert.equal(background.fill(), expected, id)
      strokes.set(id, background.stroke())
    }
  }
  // 边框仍然标明异常。
  assert.equal(strokes.get('good'), '#123456')
  assert.notEqual(strokes.get('bad'), '#123456')
  assert.notEqual(strokes.get('offline'), '#123456')
})
