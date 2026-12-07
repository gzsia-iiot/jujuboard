import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { BaseCanvas } from './BaseCanvas.ts'
import type { CanvasSchema, NodeSchema } from './types.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

class TestCanvas extends BaseCanvas {
  protected onNodeCreated() {}

  getNode(id: string) {
    return this.konvaNodeMap.get(id)
  }

  getLayerNodes() {
    return this.mainLayer.getChildren()
  }

  stagePosition() {
    return { x: this.stage.x(), y: this.stage.y(), scale: this.stage.scaleX() }
  }
}

const createSchema = (): CanvasSchema => ({
  width: 1920,
  height: 1080,
  backgroundColor: '#101820',
  nodes: [
    { id: 'rect-1', name: '矩形', type: 'rect', x: 20, y: 30, width: 200, height: 100 },
    {
      id: 'iframe-1',
      name: '网页',
      type: 'dom-iframe',
      x: 300,
      y: 40,
      width: 480,
      height: 300,
      domProps: { url: 'https://example.com' },
    },
  ],
})

test('BaseCanvas loads independent schema copies and creates transparent DOM proxies', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const canvas = new TestCanvas(environment.createContainer())
  t.after(() => canvas.destroy())
  const schema = createSchema()

  canvas.loadSchema(schema)
  schema.nodes[0].x = 999
  schema.nodes[0].name = '外部修改'

  assert.equal(canvas.getNode('rect-1')?.x(), 20)
  assert.equal(canvas.getNode('rect-1')?.name(), '矩形')
  assert.equal(canvas.getLayerNodes().length, 2)
  assert.ok(canvas.getNode('iframe-1') instanceof Konva.Rect)
  assert.equal(canvas.getNode('iframe-1')?.fill(), 'rgba(255, 255, 255, 0.01)')
})

test('BaseCanvas setViewport emits a snapshot and preserves stage transforms', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const viewports: unknown[] = []
  const canvas = new TestCanvas(environment.createContainer(), {
    onViewportChange: (viewport) => viewports.push(viewport),
  })
  t.after(() => canvas.destroy())

  canvas.loadSchema(createSchema())
  canvas.setViewport(120, -40, 1.5)

  assert.deepEqual(viewports.at(-1), { x: 120, y: -40, scale: 1.5 })
  assert.deepEqual(canvas.stagePosition(), { x: 120, y: -40, scale: 1.5 })
})

test('BaseCanvas reload and destroy clear all scene indexes', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const canvas = new TestCanvas(environment.createContainer())
  canvas.loadSchema(createSchema())
  canvas.loadSchema({ ...createSchema(), nodes: [createSchema().nodes[0]] })

  assert.equal(canvas.getNode('iframe-1'), undefined)
  assert.equal(canvas.getLayerNodes().length, 1)
  canvas.destroy()
  assert.equal(canvas.getNode('rect-1'), undefined)
})
