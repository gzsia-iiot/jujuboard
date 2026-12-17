import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode } from './types.ts'

class TestRuntime extends RuntimeEngine {
  getNode(id: string) {
    return this.konvaNodeMap.get(id)
  }
}

test('runtime caches stable nodes and refreshes changed bindings after property updates', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const runtime = new TestRuntime(environment.createContainer())
  t.after(() => runtime.destroy())
  const nodes: BoardNode[] = Array.from({ length: 999 }, (_, index) => ({
    id: `static-${index}`,
    name: '静态文本',
    component: 'arc-text',
    x: 0,
    y: 0,
    properties: { visible: true },
  }))
  nodes.push(
    {
      id: 'bound',
      name: '动态文本',
      component: 'arc-text',
      x: 0,
      y: 0,
      properties: { visible: true },
      dataBinding: [{
        id: 'binding-width',
        property: 'width',
        tagId: 'width',
        enabled: true,
        valueType: 'number',
      }],
    },
    { id: 'time', name: '时间', component: 'arc-time', x: 0, y: 0, properties: { visible: true } },
    { id: 'pipeline', name: '管线', component: 'arc-pipeline', x: 0, y: 0, properties: { visible: true } },
    { id: 'image', name: '图片', component: 'arc-custom-image', x: 0, y: 0, properties: { visible: true } },
    { id: 'iframe', name: '网页', component: 'arc-iframe', x: 0, y: 0, properties: { visible: true } },
  )

  runtime.loadDocument(createBoardDocument({ nodes }))
  environment.flushAnimationFrames()
  runtime.pushTelemetry({ width: 100 })
  environment.flushAnimationFrames()
  runtime.pushTelemetry({ width: 100 })
  environment.flushAnimationFrames()

  assert.equal(runtime.getNode('static-0')?.isCached(), true)
  assert.equal(runtime.getNode('bound')?.isCached(), true)
  assert.equal(runtime.getNode('time')?.isCached(), false)
  assert.equal(runtime.getNode('pipeline')?.isCached(), false)
  assert.equal(runtime.getNode('image')?.isCached(), false)
  assert.equal(runtime.getNode('iframe')?.isCached(), false)

  runtime.updateNodeProperty('static-0', 'text', '更新后的文本')
  assert.equal(runtime.getNode('static-0')?.isCached(), true)
  assert.equal(runtime.getNode('static-0')?.getAttr('text'), '更新后的文本')
})
