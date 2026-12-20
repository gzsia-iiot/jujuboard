import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { registerComponent } from './components/registry.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

class TestRuntime extends RuntimeEngine {
  getView(id: string): any {
    return this.runtimeViews.get(id)
  }
}

test('range output deduplication skips renderer updates and still refreshes snapshots', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  let updateCount = 0
  const unregister = registerComponent({
    component: 'test-range',
    renderer: {
      create: (schema) => new Konva.Rect({
        id: schema.id,
        component: schema.component,
        width: 100,
        height: 60,
        fill: schema.fill,
      }),
      update: () => {
        updateCount += 1
      },
    },
  })
  t.after(unregister)
  const runtime = new TestRuntime(environment.createContainer())
  t.after(() => runtime.destroy())
  const document = createBoardDocument({
    nodes: [
      {
        id: 'status',
        name: '状态',
        component: 'test-range',
        x: 0,
        y: 0,
        properties: { visible: true },
        dataBinding: [{
          id: 'binding-fill',
          property: 'fill',
          tagId: 'temperature',
          mode: 'range',
          fallbackValue: '#64748b',
          enabled: true,
          valueType: 'color',
          ranges: [
            { max: 60, value: '#22c55e' },
            { min: 60, value: '#ef4444' },
          ],
        }],
      },
    ],
  })
  runtime.loadDocument(document)
  environment.settleAnimationFrames()
  updateCount = 0

  runtime.pushTelemetry({ temperature: 10 })
  environment.flushAnimationFrames()
  assert.equal(updateCount, 1)
  assert.equal(runtime.getView('status').fill, '#22c55e')

  runtime.pushTelemetry({ temperature: 20 })
  environment.flushAnimationFrames()
  assert.equal(updateCount, 1)
  assert.equal(runtime.getView('status').bindingSnapshots.fill.value, 20)

  runtime.pushTelemetry({ temperature: 80 })
  environment.flushAnimationFrames()
  assert.equal(updateCount, 2)
  assert.equal(runtime.getView('status').fill, '#ef4444')
})
