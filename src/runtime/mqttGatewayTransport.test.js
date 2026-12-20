import test from 'node:test'
import assert from 'node:assert/strict'

import { createMqttGatewayTransport } from './mqttGatewayTransport.ts'

const flushMicrotasks = async () => {
  await new Promise((resolve) => setImmediate(resolve))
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

const createTagBroker = ({ denied = [], failure = null } = {}) => {
  const client = createMockMqttClient()
  client.subscribed = []
  client.unsubscribed = []
  client.subscribe = (topics, options, callback) => {
    const list = [topics].flat()
    client.subscribed.push(list)
    if (failure) return callback(failure)
    const granted = list.map((topic) => (denied.includes(topic) ? 0x80 : options.qos))
    const error = granted.includes(0x80) ? new Error('Subscribe error') : null
    callback(error, [], { granted })
  }
  client.unsubscribe = (topics, callback) => {
    client.unsubscribed.push(...topics)
    callback?.(null)
  }
  client.publish = (topic, payload, packet) =>
    client.emit('message', topic, Buffer.from(JSON.stringify(payload)), packet)
  return client
}

const settle = () => new Promise((resolve) => setImmediate(resolve))

const createTagTransport = (clients, options = {}) => {
  const queue = [clients].flat()
  const connectOptions = []
  const transport = createMqttGatewayTransport({
    url: 'wss://example.com/mqtt',
    snapshotTopic: 'runtime/snapshots/{tagId}',
    connectImpl: (_url, mqttOptions) => {
      connectOptions.push(mqttOptions)
      return queue.shift()
    },
    ...options,
  })
  const snapshots = []
  const errors = []
  const states = []
  transport.onSnapshots((items) => snapshots.push(...items))
  transport.onError((error) => errors.push(error.message))
  transport.onConnectionStateChange((state) => states.push(state))
  return { transport, snapshots, errors, states, connectOptions }
}

test('per-tag topics subscribe only to the requested tags', async () => {
  const client = createTagBroker()
  const { transport } = createTagTransport(client, { statusTopic: 'runtime/status' })
  await transport.connect()
  await transport.subscribe(['pump.speed', 'area/1/temp', 'pump.speed', '', '$&'])
  assert.deepEqual(client.subscribed, [])

  client.emit('connect')
  await settle()
  assert.deepEqual(client.subscribed, [
    ['runtime/snapshots/pump.speed', 'runtime/snapshots/area/1/temp', 'runtime/snapshots/$&'],
    ['runtime/status'],
  ])
  assert.equal(transport.getConnectionState(), 'connected')

  await transport.subscribe(['pump.speed', 'late'])
  assert.deepEqual(client.subscribed.at(-1), ['runtime/snapshots/late'])
  transport.unsubscribe(['pump.speed', 'unknown'])
  assert.deepEqual(client.unsubscribed, ['runtime/snapshots/pump.speed'])
})

test('per-tag topics subscribe to nothing when the screen has no tags', async () => {
  const client = createTagBroker()
  const { transport } = createTagTransport(client)
  await transport.connect()
  client.emit('connect')
  await settle()
  assert.deepEqual(client.subscribed, [])
  assert.equal(transport.getConnectionState(), 'connected')
})

test('per-tag topics split large subscriptions into batches', async () => {
  const client = createTagBroker()
  const { transport } = createTagTransport(client)
  await transport.subscribe(Array.from({ length: 250 }, (_, index) => `t${index}`))
  await transport.connect()
  client.emit('connect')
  await settle()
  assert.deepEqual(client.subscribed.map((topics) => topics.length), [100, 100, 50])
})

test('per-tag messages take the tag id from the topic when it is omitted', async () => {
  const client = createTagBroker()
  const { transport, snapshots } = createTagTransport(client)
  await transport.subscribe(['a', 'b'])
  await transport.connect()
  client.emit('connect')
  await settle()

  client.publish('runtime/snapshots/a', { value: 1 })
  client.publish('runtime/snapshots/b', { tagId: 'b', value: 0 })
  client.publish('runtime/snapshots/b', [{ tagId: 'b', value: null }])
  client.publish('runtime/snapshots/other', { value: 9 })
  transport.unsubscribe(['a'])
  client.publish('runtime/snapshots/a', { value: 2 })
  assert.deepEqual(
    snapshots.map(({ tagId, value }) => [tagId, value]),
    [['a', 1], ['b', 0], ['b', null]],
  )
})

test('rejected and unsafe tags are marked bad while the others keep working', async () => {
  const client = createTagBroker({ denied: ['runtime/snapshots/secret'] })
  const { transport, snapshots, errors } = createTagTransport(client)
  await transport.subscribe(['a', 'secret', '#', 'area/+'])
  await transport.connect()
  client.emit('connect')
  await settle()

  assert.deepEqual(client.subscribed, [['runtime/snapshots/a', 'runtime/snapshots/secret']])
  assert.deepEqual(
    snapshots.map(({ tagId, quality }) => [tagId, quality]),
    [['#', 'bad'], ['area/+', 'bad'], ['secret', 'bad']],
  )
  assert.equal(errors.length, 2)
  assert.equal(transport.getConnectionState(), 'connected')
  client.publish('runtime/snapshots/a', { value: 1 })
  assert.equal(snapshots.at(-1).value, 1)
})

test('a subscription failure without a broker answer is a connection error', async () => {
  const client = createTagBroker({ failure: new Error('Connection closed') })
  const { transport, snapshots, errors } = createTagTransport(client)
  await transport.subscribe(['a'])
  await transport.connect()
  client.emit('connect')
  await settle()
  assert.equal(transport.getConnectionState(), 'error')
  assert.deepEqual(snapshots, [])
  assert.deepEqual(errors, ['Connection closed'])
})

test('reconnecting subscribes again without relying on mqtt.js', async () => {
  const client = createTagBroker()
  const { transport, connectOptions } = createTagTransport(client)
  await transport.subscribe(['a'])
  await transport.connect()
  client.emit('connect')
  await settle()
  client.emit('close')
  client.emit('reconnect')
  // 断线期间的变更在重连后生效，不能向已断开的连接发送。
  transport.unsubscribe(['a'])
  await transport.subscribe(['b'])
  assert.equal(client.subscribed.length, 1)
  assert.deepEqual(client.unsubscribed, [])

  client.emit('connect')
  await settle()
  assert.deepEqual(client.subscribed, [['runtime/snapshots/a'], ['runtime/snapshots/b']])
  assert.equal(connectOptions[0].resubscribe, false)
})

test('unsubscribe failures caused by disconnecting are not reported', async () => {
  const client = createTagBroker()
  const pending = []
  client.unsubscribe = (_topics, callback) => pending.push(callback)
  const { transport, errors } = createTagTransport(client)
  await transport.subscribe(['a', 'b'])
  await transport.connect()
  client.emit('connect')
  await settle()

  transport.unsubscribe(['a'])
  pending.shift()(new Error('refused'))
  assert.deepEqual(errors, ['refused'])
  transport.unsubscribe(['b'])
  transport.disconnect()
  pending.shift()(new Error('Connection closed'))
  assert.deepEqual(errors, ['refused'])
})

test('late events from a replaced connection are ignored', async () => {
  const [first, second] = [createTagBroker(), createTagBroker()]
  const { transport, snapshots, states } = createTagTransport([first, second])
  await transport.subscribe(['a'])
  await transport.connect()
  first.emit('connect')
  await settle()
  transport.disconnect()
  await transport.connect()
  second.emit('connect')
  await settle()
  states.length = 0

  first.emit('close')
  first.emit('connect')
  first.publish('runtime/snapshots/a', { value: 'old' })
  await settle()
  assert.deepEqual(states, [])
  assert.deepEqual(snapshots, [])
  assert.equal(transport.getConnectionState(), 'connected')
})

const connectTagTransport = async (tagIds, broker, options) => {
  const client = createTagBroker(broker)
  const context = createTagTransport(client, options)
  const problems = []
  context.transport.onProblemChange((problem) => problems.push(problem))
  await context.transport.subscribe(tagIds)
  await context.transport.connect()
  client.emit('connect')
  await settle()
  return { ...context, client, problems }
}

test('per-tag topics accept a bare value', async () => {
  const { client, snapshots, problems } = await connectTagTransport(['a'])
  for (const value of [72.5, 0, true, '运行', null]) client.publish('runtime/snapshots/a', value)
  assert.deepEqual(
    snapshots.map(({ tagId, value, quality }) => [tagId, value, quality]),
    [72.5, 0, true, '运行', null].map((value) => ['a', value, 'good']),
  )
  assert.deepEqual(problems, [])
})

test('an unreadable per-tag message marks only that tag until a valid one arrives', async () => {
  const { client, snapshots, problems, transport } = await connectTagTransport(['a', 'b'])
  const send = (id, text) => client.emit('message', `runtime/snapshots/${id}`, Buffer.from(text))
  send('a', '{"val":1}')
  send('b', '运行')
  assert.deepEqual(snapshots.map(({ tagId, quality }) => [tagId, quality]), [['a', 'bad'], ['b', 'bad']])
  assert.deepEqual(problems, [
    'MQTT 主题 runtime/snapshots/a 的消息格式不正确',
    'MQTT 主题 runtime/snapshots/a 的消息格式不正确（另有 1 个问题）',
  ])
  assert.equal(transport.getConnectionState(), 'connected')

  send('a', '1')
  assert.equal(problems.at(-1), 'MQTT 主题 runtime/snapshots/b 的消息格式不正确')
  send('b', '{"value":2}')
  assert.equal(problems.at(-1), '')
  // 空消息是清除保留消息，不是错误。
  send('a', '')
  assert.equal(problems.at(-1), '')
})

test('shared and status topics report unexpected formats', async () => {
  const { client, problems, transport } = await connectTagTransport(['a'], {}, {
    snapshotTopic: 'all',
    statusTopic: 'status',
  })
  client.publish('all', { msg: 'ok' })
  assert.equal(problems.at(-1), 'MQTT 主题 all 的消息格式不正确')
  // 其他画面的 Tag 属于正常内容。
  client.publish('all', [{ tagId: 'other', value: 1 }])
  assert.equal(problems.at(-1), '')
  client.publish('status', 'connected')
  assert.equal(problems.at(-1), 'MQTT 主题 status 的消息格式不正确')
  client.publish('status', { connectionState: 'connected' })
  assert.equal(problems.at(-1), '')

  client.publish('all', 1)
  transport.disconnect()
  assert.equal(problems.at(-1), '')
})

test('rejected subscriptions and connection failures are explained', async () => {
  const rejected = await connectTagTransport(['secret'], { denied: ['runtime/snapshots/secret'] })
  assert.equal(rejected.problems.at(-1), 'MQTT 服务拒绝订阅以下变量：secret')

  const client = createTagBroker()
  const { transport } = createTagTransport(client)
  const problems = []
  transport.onProblemChange((problem) => problems.push(problem))
  await transport.connect()
  client.emit('error', new Error('refused'))
  client.emit('connect')
  await settle()
  assert.deepEqual(problems, ['无法连接 MQTT 服务', ''])
})
