import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { BaseCanvas } from './BaseCanvas.ts'
import type { DomWidgetSnapshot } from './types.ts'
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

  stageSize() {
    return this.stage.size()
  }

  syncNode(id: string) {
    this.emitDomWidget(id)
  }

  getBackgroundImageNode() {
    return this.bgLayer.findOne<Konva.Rect>('.canvas-background-image')
  }

  onStageDraw(callback: () => void) {
    const batchDraw = this.stage.batchDraw.bind(this.stage)
    this.stage.batchDraw = () => {
      callback()
      return batchDraw()
    }
  }
}

const createDocument = () =>
  createBoardDocument({
    meta: { screenId: 'canvas-test', title: '画布测试' },
    canvasState: { width: 1920, height: 1080 },
    themeSettings: { canvasBackground: '#101820' },
    nodes: [
      {
        id: 'rect-1',
        name: '矩形',
        component: 'konva-rect',
        x: 20,
        y: 30,
        width: 200,
        height: 100,
        properties: { visible: true },
      },
      {
        id: 'iframe-1',
        name: '网页',
        component: 'arc-iframe',
        x: 300,
        y: 40,
        width: 480,
        height: 300,
        url: 'https://example.com',
        properties: { visible: true },
      },
    ],
  })

test('BaseCanvas loads independent document copies and creates transparent DOM proxies', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const canvas = new TestCanvas(environment.createContainer())
  t.after(() => canvas.destroy())
  const document = createDocument()

  canvas.loadDocument(document)
  document.nodes[0].x = 999
  document.nodes[0].name = '外部修改'

  assert.equal(canvas.getNode('rect-1')?.x(), 20)
  assert.equal(canvas.getNode('rect-1')?.name(), '矩形')
  assert.equal(canvas.getLayerNodes().length, 2)
  assert.ok(canvas.getNode('iframe-1') instanceof Konva.Rect)
  assert.equal(canvas.getNode('iframe-1')?.getAttr('fill'), 'rgba(255, 255, 255, 0.01)')
})

test('BaseCanvas setViewport emits a snapshot and preserves stage transforms', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const viewports: unknown[] = []
  const canvas = new TestCanvas(environment.createContainer(), {
    onViewportChange: (viewport) => viewports.push(viewport),
  })
  t.after(() => canvas.destroy())

  canvas.loadDocument(createDocument())
  canvas.setViewport(120, -40, 1.5)

  assert.deepEqual(viewports.at(-1), { x: 120, y: -40, scale: 1.5 })
  assert.deepEqual(canvas.stagePosition(), { x: 120, y: -40, scale: 1.5 })
})

test('BaseCanvas reload and destroy clear all scene indexes', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const canvas = new TestCanvas(environment.createContainer())
  canvas.loadDocument(createDocument())
  canvas.loadDocument({ ...createDocument(), nodes: [createDocument().nodes[0]] })

  assert.equal(canvas.getNode('iframe-1'), undefined)
  assert.equal(canvas.getLayerNodes().length, 1)
  canvas.destroy()
  assert.equal(canvas.getNode('rect-1'), undefined)
})


test('BaseCanvas clamps zoom and converts coordinates around an anchor', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const canvas = new TestCanvas(environment.createContainer(), {}, { minScale: 0.5, maxScale: 2 })
  t.after(() => canvas.destroy())
  canvas.setViewport(100, 50, 1.5)
  const anchor = { x: 160, y: 130 }
  const canvasPoint = canvas.stageToCanvas(anchor)

  canvas.zoomAtPoint(3, anchor)

  assert.equal(canvas.getViewport().scale, 2)
  assert.deepEqual(canvas.stageToCanvas(anchor), canvasPoint)
  assert.deepEqual(canvas.canvasToStage(canvasPoint), anchor)
})

test('BaseCanvas coalesces draw requests and cancels them on destroy', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const canvas = new TestCanvas(environment.createContainer())
  let drawCount = 0
  canvas.onStageDraw(() => drawCount++)

  canvas.requestDraw()
  canvas.requestDraw()
  assert.equal(environment.getPendingFrameCount(), 1)
  environment.flushAnimationFrames()
  assert.equal(drawCount, 1)

  canvas.requestDraw()
  canvas.destroy()
  assert.equal(environment.getPendingFrameCount(), 0)
})

test('BaseCanvas observes container size and disconnects on destroy', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const container = environment.createContainer(300, 200)
  const canvas = new TestCanvas(container)

  assert.equal(environment.getResizeObserverCount(), 1)
  environment.resizeContainer(container, 640, 480)
  assert.deepEqual(canvas.stageSize(), { width: 640, height: 480 })

  canvas.destroy()
  assert.equal(environment.getResizeObserverCount(), 0)
})

test('BaseCanvas emits absolute DOM transforms, visibility and interaction state', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const snapshots: DomWidgetSnapshot[] = []
  const removed: string[] = []
  const canvas = new TestCanvas(environment.createContainer(), {
    onDomWidgetChange: (widget) => snapshots.push(widget),
    onDomWidgetRemove: (id) => removed.push(id),
  })
  t.after(() => canvas.destroy())
  canvas.loadDocument(createDocument())

  canvas.setViewport(40, 50, 2)
  const transformed = snapshots.at(-1)!
  assert.equal(transformed.schema.id, 'iframe-1')
  assert.deepEqual(transformed.transform, { x: 640, y: 130, scaleX: 2, scaleY: 2, rotation: 0 })
  assert.equal(transformed.visible, true)
  assert.equal(transformed.interactive, true)

  const node = canvas.getNode('iframe-1')!
  node.rotation(45)
  node.visible(false)
  node.opacity(0.5)
  canvas.syncNode('iframe-1')
  const updated = snapshots.at(-1)!
  assert.equal(updated.transform.rotation, 45)
  assert.equal(updated.visible, false)
  assert.equal(updated.opacity, 0.5)
  assert.equal(updated.schema.x, 300)

  canvas.destroy()
  assert.deepEqual(removed, ['iframe-1'])
})


test('BaseCanvas loads background images and applies all fill modes', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const previousImage = Object.getOwnPropertyDescriptor(globalThis, 'Image')
  class MockImage {
    naturalWidth = 400
    naturalHeight = 200
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    set src(_value: string) {
      this.onload?.()
    }
  }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: MockImage })
  t.after(() => {
    if (previousImage) Object.defineProperty(globalThis, 'Image', previousImage)
    else Reflect.deleteProperty(globalThis, 'Image')
  })
  const canvas = new TestCanvas(environment.createContainer())
  t.after(() => canvas.destroy())
  const document = createDocument()
  document.settings.themeSettings.canvasBackgroundImage = 'data:image/svg+xml;base64,AAAA'

  canvas.loadDocument(document)
  const node = canvas.getBackgroundImageNode()!
  assert.equal(node.visible(), true)
  assert.deepEqual(node.fillPatternScale(), { x: 5.4, y: 5.4 })
  assert.equal(node.fillPatternX(), -120)

  canvas.updateDocumentSettings({ themeSettings: { canvasBackgroundImageFit: 'contain' } })
  assert.deepEqual(node.fillPatternScale(), { x: 4.8, y: 4.8 })
  assert.equal(node.fillPatternY(), 60)

  canvas.updateDocumentSettings({ themeSettings: { canvasBackgroundImageFit: 'repeat' } })
  assert.equal(node.fillPatternRepeat(), 'repeat')
  assert.deepEqual(node.fillPatternScale(), { x: 1, y: 1 })

  canvas.updateDocumentSettings({ themeSettings: { canvasBackgroundImageFit: 'none' } })
  assert.equal(node.fillPatternRepeat(), 'no-repeat')

  canvas.updateDocumentSettings({ themeSettings: { canvasBackgroundImage: '' } })
  assert.equal(node.visible(), false)
})
