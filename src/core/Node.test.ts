import test from 'node:test'
import assert from 'node:assert/strict'
import Konva from 'konva'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { registerComponent } from './components/registry.ts'
import {
  createKonvaNode,
  destroyKonvaNode,
  normalizeKonvaNodeTransform,
  updateKonvaNode,
} from './Node.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

test('NodeRenderer registry shares create, update, transform and destroy behavior', (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const calls: string[] = []
  const unregister = registerComponent({
    component: 'custom-test',
    renderer: {
      create: (schema) => {
        calls.push(`create:${schema.id}`)
        return new Konva.Rect({
          id: schema.id,
          component: schema.component,
          x: schema.x,
          y: schema.y,
          width: schema.width,
          height: schema.height,
        })
      },
      update: (node, props) => {
        calls.push(`update:${String(props.text)}`)
        node.setAttr('customText', props.text)
      },
      normalizeTransform: (node) => ({
        x: node.x(),
        y: node.y(),
        width: node.width() * node.scaleX(),
        scaleX: 1,
      }),
      destroy: () => calls.push('destroy'),
    },
  })
  t.after(unregister)
  const document = createBoardDocument({
    nodes: [
      {
        id: 'custom-1',
        name: '自定义',
        component: 'custom-test',
        x: 10,
        y: 20,
        width: 100,
        height: 50,
        properties: { visible: true },
      },
    ],
  })
  const schema = document.nodes[0]
  const node = createKonvaNode(schema)

  updateKonvaNode(node, { text: '更新', properties: { visible: false } })
  assert.equal(node.visible(), false)
  assert.equal(node.getAttr('customText'), '更新')

  node.position({ x: 30, y: 40 })
  node.scale({ x: 2, y: 2 })
  assert.deepEqual(normalizeKonvaNodeTransform(node, schema), {
    x: 30,
    y: 40,
    width: 200,
    scaleX: 1,
  })

  destroyKonvaNode(node)
  assert.deepEqual(calls, ['create:custom-1', 'update:更新', 'destroy'])
})
