import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { RuntimeEngine } from './RuntimeEngine.ts'
import type { CanvasSchema, NodeAction, NodeSchema } from './types.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

class TestRuntimeEngine extends RuntimeEngine {
  getNode(id: string) {
    return this.konvaNodeMap.get(id)
  }
}

const createSchema = (): CanvasSchema => ({
  width: 800,
  height: 450,
  backgroundColor: '#000000',
  nodes: [
    {
      id: 'rect-1',
      name: '温度矩形',
      type: 'rect',
      x: 0,
      y: 0,
      bindings: [{ pointId: 'temperature', prop: 'width', ruleType: 'raw' }],
    },
    {
      id: 'text-1',
      name: '温度文本',
      type: 'text',
      x: 0,
      y: 100,
      bindings: [
        {
          pointId: 'temperature',
          prop: 'text',
          ruleType: 'template',
          template: '温度 {val} °C',
        },
      ],
    },
    {
      id: 'circle-1',
      name: '温度状态',
      type: 'circle',
      x: 0,
      y: 200,
      bindings: [
        {
          pointId: 'temperature',
          prop: 'fill',
          ruleType: 'threshold',
          thresholds: [
            { min: 100, value: '#ff0000' },
            { min: 0, value: '#00ff00' },
          ],
        },
      ],
    },
    {
      id: 'dom-1',
      name: '趋势图',
      type: 'dom-echarts',
      x: 300,
      y: 0,
      bindings: [{ pointId: 'temperature', prop: 'value', ruleType: 'raw' }],
    },
  ],
})

test('RuntimeEngine compiles inverted bindings and flushes Konva and DOM targets together', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const domUpdates: Array<Map<string, Record<string, unknown>>> = []
  const runtime = new TestRuntimeEngine(environment.createContainer(400, 225), {
    onDomTelemetry: (updates) => domUpdates.push(updates),
  })
  t.after(() => runtime.destroy())
  runtime.loadSchema(createSchema())
  environment.flushAnimationFrames()

  runtime.pushTelemetry({ temperature: 42, unbound: 'ignored' })
  runtime.pushTelemetry({ temperature: 42 })
  assert.equal(environment.getPendingFrameCount(), 1)
  environment.flushAnimationFrames()

  assert.equal(runtime.getNode('rect-1')?.width(), 42)
  assert.equal(runtime.getNode('text-1')?.getAttr('text'), '温度 42 °C')
  assert.equal(runtime.getNode('circle-1')?.fill(), '#00ff00')
  assert.deepEqual(domUpdates, [new Map([['dom-1', { value: 42 }]])])
})

test('RuntimeEngine applies threshold rules to later telemetry batches', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const runtime = new TestRuntimeEngine(environment.createContainer())
  t.after(() => runtime.destroy())
  runtime.loadSchema(createSchema())

  runtime.pushTelemetry({ temperature: 120 })
  environment.flushAnimationFrames()

  assert.equal(runtime.getNode('circle-1')?.fill(), '#ff0000')
  assert.equal(runtime.getNode('text-1')?.getAttr('text'), '温度 120 °C')
})

test('RuntimeEngine fits the design canvas into its container', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const viewports: unknown[] = []
  const runtime = new TestRuntimeEngine(environment.createContainer(400, 225), {
    onViewportChange: (viewport) => viewports.push(viewport),
  })
  t.after(() => runtime.destroy())

  runtime.loadSchema(createSchema())

  assert.deepEqual(viewports.at(-1), { x: 0, y: 0, scale: 0.5 })
  runtime.fitToContainer(800, 450)
  assert.deepEqual(viewports.at(-1), { x: 0, y: 0, scale: 0.5 })
})

test('RuntimeEngine emits configured actions and cancels pending work on destroy', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const action: NodeAction = { type: 'navigate', payload: { screenId: 'detail' } }
  const triggered: Array<{ action: NodeAction; schema: NodeSchema }> = []
  const runtime = new TestRuntimeEngine(environment.createContainer(), {
    onActionTrigger: (nextAction, schema) => triggered.push({ action: nextAction, schema }),
  })
  const schema = createSchema()
  schema.nodes[0].events = { onClick: action }
  runtime.loadSchema(schema)

  runtime.getNode('rect-1')?.fire('click')
  assert.equal(triggered.length, 1)
  assert.deepEqual(triggered[0].action, action)
  assert.equal(triggered[0].schema.id, 'rect-1')
  assert.ok(runtime.getNode('dom-1') instanceof Konva.Rect)

  runtime.pushTelemetry({ temperature: 1 })
  runtime.destroy()
  assert.equal(environment.getPendingFrameCount(), 0)
})
