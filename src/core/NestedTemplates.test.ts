import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import type { RuntimeTransport, TagSnapshot } from './types.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

class TestEditor extends EditorEngine {
  getNode(id: string) {
    return this.konvaNodeMap.get(id)
  }
}

class TestRuntime extends RuntimeEngine {
  getView(id: string): any {
    return this.runtimeViews.get(id)
  }
}

const createNestedDocument = () => createBoardDocument({
  meta: { screenId: 'nested-template', title: '嵌套母版' },
  nodes: [
    {
      id: 'pump-template',
      name: '水泵母版',
      component: 'konva-rect',
      x: 0,
      y: 0,
      contextVars: { $dev: 'pump_01' },
      properties: { visible: true },
      children: [
        {
          id: 'pump-temperature',
          name: '温度',
          component: 'arc-tags',
          x: 20,
          y: 20,
          text: '{value}',
          properties: { visible: true },
          dataBinding: [{
            id: 'binding-temp',
            property: 'value',
            tagId: '${$dev}.temp',
            fallbackValue: '--',
            enabled: true,
            valueType: 'number',
          }],
        },
        {
          id: 'pump-pressure-group',
          name: '压力子组',
          component: 'konva-rect',
          x: 40,
          y: 40,
          contextVars: { $dev: 'pump_02' },
          properties: { visible: true },
          children: [
            {
              id: 'pump-pressure',
              name: '压力',
              component: 'arc-tags',
              x: 60,
              y: 60,
              text: '{value}',
              properties: { visible: true },
              dataBinding: [{
                id: 'binding-pressure',
                property: 'value',
                tagId: '${$dev}.pressure',
                fallbackValue: '--',
                enabled: true,
                valueType: 'number',
              }],
            },
          ],
        },
      ],
    },
  ],
})

const createEditor = (t: test.TestContext) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  let nextId = 0
  const editor = new TestEditor(environment.createContainer(), {}, {
    bindKeyboard: false,
    createId: () => `new-${++nextId}`,
  })
  t.after(() => editor.destroy())
  return editor
}

const createTransport = () => {
  let snapshotsListener: ((snapshots: TagSnapshot[]) => void) | null = null
  const subscribed = new Set<string>()
  const transport: RuntimeTransport = {
    connect: async () => {},
    disconnect: () => {},
    subscribe: async (tagIds) => tagIds.forEach((id) => subscribed.add(id)),
    unsubscribe: (tagIds) => tagIds.forEach((id) => subscribed.delete(id)),
    onSnapshots: (listener) => {
      snapshotsListener = listener
      return () => { snapshotsListener = null }
    },
    onConnectionStateChange: () => () => {},
    onError: () => () => {},
    getSubscribedTagIds: () => [...subscribed],
    getConnectionState: () => 'connected',
  }
  return {
    transport,
    subscribed,
    emit: (snapshots: TagSnapshot[]) => snapshotsListener?.(snapshots),
  }
}

test('nested documents round-trip without changing their hierarchy', (t) => {
  const editor = createEditor(t)
  const document = createNestedDocument()
  editor.loadDocument(document)

  assert.deepEqual(editor.exportDocument(), document)
  assert.ok(editor.getNode('pump-pressure'))
})

test('runtime compiles inherited and overridden context variables', async (t) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const { transport, subscribed, emit } = createTransport()
  const runtime = new TestRuntime(environment.createContainer(), {}, { transport })
  t.after(() => runtime.destroy())
  runtime.loadDocument(createNestedDocument())

  await runtime.connectRuntime()
  assert.deepEqual([...subscribed].sort(), ['pump_01.temp', 'pump_02.pressure'])
  const timestamp = '2026-12-08T00:00:00.000Z'
  emit([
    { tagId: 'pump_01.temp', value: 42, quality: 'good', timestamp, sourceTimestamp: timestamp, connectionState: 'connected', error: '', sequence: 1 },
    { tagId: 'pump_02.pressure', value: 8, quality: 'good', timestamp, sourceTimestamp: timestamp, connectionState: 'connected', error: '', sequence: 1 },
  ])
  environment.flushAnimationFrames()

  assert.equal(runtime.getView('pump-temperature').bindingValues.value, 42)
  assert.equal(runtime.getView('pump-pressure').bindingValues.value, 8)
})

test('nested copy remaps every id and undo restores the full subtree', (t) => {
  const editor = createEditor(t)
  const document = createNestedDocument()
  editor.loadDocument(document)
  editor.selectNodes(['pump-template'])
  editor.copySelection()
  editor.pasteSelection()

  const copy = editor.exportDocument().nodes.at(-1)!
  assert.equal(copy.id, 'new-1')
  assert.equal(copy.children?.[0].id, 'new-2')
  assert.equal(copy.children?.[1].children?.[0].id, 'new-4')
  assert.equal(copy.contextVars?.$dev, 'pump_01')
  assert.ok(editor.getNode('new-4'))

  editor.undo()
  assert.equal(editor.getNode('new-1'), undefined)
  assert.equal(editor.getNode('new-4'), undefined)
})

test('deleting and undoing a template restores all descendants', (t) => {
  const editor = createEditor(t)
  const document = createNestedDocument()
  editor.loadDocument(document)
  editor.selectNodes(['pump-template'])

  editor.removeSelectedNodes()
  assert.equal(editor.getNode('pump-pressure'), undefined)
  assert.deepEqual(editor.exportDocument().nodes, [])

  editor.undo()
  assert.deepEqual(editor.exportDocument(), document)
  assert.ok(editor.getNode('pump-temperature'))
  assert.ok(editor.getNode('pump-pressure'))
})

test('nested duplicate ids are rejected', (t) => {
  const editor = createEditor(t)
  const document = createNestedDocument()
  document.nodes[0].children?.push(structuredClone(document.nodes[0].children![0]))

  assert.throws(() => editor.loadDocument(document), /Duplicate node id/)
})
