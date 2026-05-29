import test from 'node:test'
import assert from 'node:assert/strict'

import { createMqttGatewayTransport } from './mqttGatewayTransport.js'

const flushMicrotasks = async () => {
  await new Promise((resolve) => queueMicrotask(resolve))
}

const createMockMqttClient = () => {
  const listeners = new Map()

  return {
    subscribeCalls: [],
    endCalls: [],
    on(eventName, listener) {
      const eventListeners = listeners.get(eventName) ?? []
      eventListeners.push(listener)
      listeners.set(eventName, eventListeners)
      return this
    },
    emit(eventName, ...args) {
      const eventListeners = listeners.get(eventName) ?? []
      eventListeners.forEach((listener) => listener(...args))
    },
    subscribe(topic, options, callback) {
      this.subscribeCalls.push({ topic, options })
      callback?.(null, [{ topic, qos: options?.qos ?? 0 }])
      return this
    },
    end(force, callback) {
      this.endCalls.push(force)
      callback?.()
      this.emit('end')
      this.emit('close')
      return this
    },
  }
}

test('createMqttGatewayTransport connects and subscribes to broker topics', async () => {
  const client = createMockMqttClient()
  const connectionStates = []
  const transport = createMqttGatewayTransport({
    url: 'wss://example.com/mqtt',
    snapshotTopic: 'runtime/snapshots',
    statusTopic: 'runtime/status',
    clientIdPrefix: 'preview',
    connectImpl: (url, options) => {
      assert.equal(url, 'wss://example.com/mqtt')
      assert.match(options.clientId, /^preview-/)
      return client
    },
  })

  transport.onConnectionStateChange((state) => {
    connectionStates.push(state)
  })

  const initialState = await transport.connect()

  assert.equal(initialState, 'connecting')
  client.emit('connect')
  await flushMicrotasks()

  assert.equal(transport.getConnectionState(), 'connected')
  assert.deepEqual(
    client.subscribeCalls.map(({ topic }) => topic),
    ['runtime/snapshots', 'runtime/status'],
  )
  assert.deepEqual(connectionStates, ['connecting', 'connected'])
})

test('createMqttGatewayTransport filters snapshot batches by subscribed tagIds', async () => {
  const client = createMockMqttClient()
  const receivedSnapshots = []
  const transport = createMqttGatewayTransport({
    url: 'wss://example.com/mqtt',
    snapshotTopic: 'runtime/snapshots',
    connectImpl: () => client,
  })

  transport.onSnapshots((snapshots) => {
    receivedSnapshots.push(...snapshots)
  })

  await transport.subscribe(['tag-1'])
  await transport.connect()
  client.emit('connect')
  await flushMicrotasks()

  client.emit(
    'message',
    'runtime/snapshots',
    Buffer.from(
      JSON.stringify({
        snapshots: [
          { tagId: 'tag-1', value: 12, quality: 'good' },
          { tagId: 'tag-2', value: 24, quality: 'good' },
          { value: 99 },
        ],
      }),
    ),
  )

  assert.deepEqual(
    receivedSnapshots.map((snapshot) => ({ tagId: snapshot.tagId, value: snapshot.value })),
    [{ tagId: 'tag-1', value: 12 }],
  )
})

test('createMqttGatewayTransport reports invalid mqtt payloads as errors', async () => {
  const client = createMockMqttClient()
  const errors = []
  const transport = createMqttGatewayTransport({
    url: 'wss://example.com/mqtt',
    snapshotTopic: 'runtime/snapshots',
    connectImpl: () => client,
  })

  transport.onError((error) => {
    errors.push(error)
  })

  await transport.connect()
  client.emit('message', 'runtime/snapshots', Buffer.from('{bad json'))

  assert.equal(errors.length, 1)
  assert.match(errors[0].message, /JSON|payload/i)
})

test('createMqttGatewayTransport unsubscribes local tagIds and disconnects cleanly', async () => {
  const client = createMockMqttClient()
  const transport = createMqttGatewayTransport({
    url: 'wss://example.com/mqtt',
    snapshotTopic: 'runtime/snapshots',
    connectImpl: () => client,
  })

  await transport.subscribe(['tag-1', 'tag-2'])
  transport.unsubscribe(['tag-1'])

  assert.deepEqual(transport.getSubscribedTagIds(), ['tag-2'])

  await transport.connect()
  const state = transport.disconnect()

  assert.equal(state, 'disconnected')
  assert.deepEqual(client.endCalls, [true])
  assert.equal(transport.getConnectionState(), 'disconnected')
})
