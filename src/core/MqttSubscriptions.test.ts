import test from 'node:test'
import assert from 'node:assert/strict'

import { createMqttGatewayTransport } from '../runtime/mqttGatewayTransport.ts'
import { createBoardDocument } from '../utils/boardDocuments.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode } from './types.ts'

class TestRuntime extends RuntimeEngine {
  getText(id: string, name: string): string {
    return (this.konvaNodeMap.get(id) as any).findOne(name).text()
  }
}

const createClient = (denied: string[]) => {
  const listeners = new Map<string, (...args: any[]) => void>()
  const topics = new Set<string>()
  return {
    topics,
    on: (name: string, listener: (...args: any[]) => void) => listeners.set(name, listener),
    emit: (name: string, ...args: unknown[]) => listeners.get(name)?.(...args),
    subscribe: (
      requested: string | string[],
      _options: unknown,
      callback: (...args: unknown[]) => void,
    ) => {
      const granted = [requested].flat().map((topic) => {
        if (denied.includes(topic)) return 0x80
        topics.add(topic)
        return 1
      })
      callback(granted.includes(0x80) ? new Error('Subscribe error') : null, [], { granted })
    },
    unsubscribe: (removed: string[]) => removed.forEach((topic) => topics.delete(topic)),
    end: () => {},
  }
}

const tagNode = (tagId: string): BoardNode => ({
  id: tagId,
  name: tagId,
  component: 'arc-tags',
  x: 0,
  y: 0,
  width: 160,
  height: 60,
  properties: { visible: true },
  dataBinding: [{ id: 'b', property: 'value', tagId, enabled: true, valueType: 'number' }],
})

test('each screen subscribes only to its own tags and marks rejected ones', async (t) => {
  const environment = installKonvaTestEnvironment()
  const clients: Array<ReturnType<typeof createClient>> = []
  const transport = createMqttGatewayTransport({
    url: 'wss://example.com/mqtt',
    snapshotTopic: 'site/{tagId}',
    connectImpl: () => {
      const client = createClient(['site/secret'])
      clients.push(client)
      return client
    },
  } as any)
  const runtime = new TestRuntime(environment.createContainer(), {}, { transport: transport as any })
  t.after(() => {
    runtime.destroy()
    environment.settleAnimationFrames()
    environment.restore()
  })
  const open = async (tagIds: string[]) => {
    runtime.disconnectRuntime()
    runtime.loadDocument(createBoardDocument({ nodes: tagIds.map(tagNode) }))
    await runtime.connectRuntime()
    const client = clients.at(-1)!
    client.emit('connect')
    await new Promise((resolve) => setImmediate(resolve))
    environment.settleAnimationFrames()
    return client
  }

  const first = await open(['a', 'secret'])
  assert.deepEqual([...first.topics], ['site/a'])
  assert.equal(runtime.getText('secret', '.label'), '--')
  assert.match(runtime.getText('secret', '.status'), /坏质量/)

  first.emit('message', 'site/a', Buffer.from('{"value":0}'), { retain: false })
  environment.settleAnimationFrames()
  assert.equal(runtime.getText('a', '.label'), '0')

  const second = await open(['b'])
  assert.deepEqual([...second.topics], ['site/b'])
  assert.deepEqual([...first.topics], [])
})
