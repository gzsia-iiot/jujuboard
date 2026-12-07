import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import type { BoardNode, NodeAction } from './types.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

class TestRuntimeEngine extends RuntimeEngine {
  getNode(id: string) {
    return this.konvaNodeMap.get(id)
  }
}

const createDocument = () =>
  createBoardDocument({
    meta: { screenId: 'runtime-test', title: '运行态测试' },
    canvasState: { width: 800, height: 450 },
    themeSettings: { canvasBackground: '#000000' },
    nodes: [
      {
        id: 'rect-1',
        name: '温度矩形',
        component: 'konva-rect',
        x: 0,
        y: 0,
        properties: { visible: true },
        dataBinding: [
          {
            id: 'binding-width',
            property: 'width',
            tagId: 'temperature',
            fallbackValue: 120,
            enabled: true,
            valueType: 'number',
          },
        ],
      },
      {
        id: 'text-1',
        name: '温度文本',
        component: 'arc-text',
        x: 0,
        y: 100,
        properties: { visible: true },
        dataBinding: [
          {
            id: 'binding-text',
            property: 'text',
            tagId: 'temperature',
            fallbackValue: '--',
            enabled: true,
            valueType: 'text',
          },
        ],
      },
      {
        id: 'circle-1',
        name: '运行状态',
        component: 'konva-circle',
        x: 0,
        y: 200,
        properties: { visible: true },
        dataBinding: [
          {
            id: 'binding-running',
            property: 'flowEnabled',
            tagId: 'running',
            fallbackValue: false,
            enabled: true,
            valueType: 'boolean',
          },
        ],
      },
      {
        id: 'dom-1',
        name: '趋势图',
        component: 'dom-echarts',
        x: 300,
        y: 0,
        properties: { visible: true },
        dataBinding: [
          {
            id: 'binding-dom-value',
            property: 'value',
            tagId: 'temperature',
            fallbackValue: 0,
            enabled: true,
            valueType: 'number',
          },
        ],
      },
    ],
  })

test('RuntimeEngine compiles canonical dataBinding and flushes Konva and DOM targets', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const domUpdates: Array<Map<string, Record<string, unknown>>> = []
  const runtime = new TestRuntimeEngine(environment.createContainer(400, 225), {
    onDomTelemetry: (updates) => domUpdates.push(updates),
  })
  t.after(() => runtime.destroy())
  runtime.loadDocument(createDocument())
  environment.settleAnimationFrames()
  domUpdates.length = 0

  runtime.pushTelemetry({ temperature: '42', running: 'true', unbound: 'ignored' })
  runtime.pushTelemetry({ temperature: '42', running: 'true' })
  assert.equal(environment.getPendingFrameCount(), 1)
  environment.flushAnimationFrames()

  assert.equal(runtime.getNode('rect-1')?.width(), 42)
  assert.equal(runtime.getNode('text-1')?.getAttr('text'), '42')
  assert.equal(runtime.getNode('circle-1')?.getAttr('flowEnabled'), true)
  const domUpdate = domUpdates.at(-1)?.get('dom-1') as any
  assert.equal(domUpdate?.bindingValues.value, 42)
  assert.equal(domUpdate?.bindingSnapshots.value.tagId, 'temperature')
})

test('RuntimeEngine applies canonical numeric, text and boolean conversion', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const runtime = new TestRuntimeEngine(environment.createContainer())
  t.after(() => runtime.destroy())
  runtime.loadDocument(createDocument())

  runtime.pushTelemetry({ temperature: null, running: 'false' })
  environment.flushAnimationFrames()

  assert.equal(runtime.getNode('rect-1')?.width(), 0)
  assert.equal(runtime.getNode('text-1')?.getAttr('text'), '--')
  assert.equal(runtime.getNode('circle-1')?.getAttr('flowEnabled'), false)
})

test('RuntimeEngine fits the design canvas into its container', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const viewports: unknown[] = []
  const container = environment.createContainer(400, 225)
  const runtime = new TestRuntimeEngine(container, {
    onViewportChange: (viewport) => viewports.push(viewport),
  })
  t.after(() => runtime.destroy())

  runtime.loadDocument(createDocument())

  assert.deepEqual(viewports.at(-1), { x: 0, y: 0, scale: 0.5 })
  runtime.fitToContainer(800, 450)
  assert.deepEqual(viewports.at(-1), { x: 0, y: 0, scale: 0.5 })

  environment.resizeContainer(container, 800, 450)
  assert.deepEqual(viewports.at(-1), { x: 0, y: 0, scale: 1 })
})

test('RuntimeEngine resolves canonical events and cancels pending work on destroy', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const action: NodeAction = {
    id: 'action-navigate',
    type: 'navigate-screen',
    enabled: true,
    targetScreenId: 'detail',
  }
  const triggered: Array<{ action: NodeAction; schema: BoardNode }> = []
  const runtime = new TestRuntimeEngine(environment.createContainer(), {
    onActionTrigger: (nextAction, schema) => triggered.push({ action: nextAction, schema }),
  })
  const document = createDocument()
  document.nodes[0].events = [
    { id: 'event-click', trigger: 'click', enabled: true, actionIds: ['action-navigate'] },
  ]
  document.nodes[0].actions = [action]
  runtime.loadDocument(document)

  runtime.getNode('rect-1')?.fire('click')
  assert.equal(triggered.length, 1)
  assert.deepEqual(triggered[0].action, action)
  assert.equal(triggered[0].schema.id, 'rect-1')
  assert.ok(runtime.getNode('dom-1') instanceof Konva.Rect)

  runtime.pushTelemetry({ temperature: 1 })
  runtime.destroy()
  assert.equal(environment.getPendingFrameCount(), 0)
})
