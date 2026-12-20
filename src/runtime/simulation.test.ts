import test from 'node:test'
import assert from 'node:assert/strict'

import type { TagSnapshot } from '../core/types.ts'
import { mockVariables, resolveVariableCatalog } from '../variables/variableCatalog.ts'
import { createSimulation } from './simulation.ts'
import type { SimulationOptions } from './simulation.ts'

const flush = async () => {
  for (let index = 0; index < 10; index += 1) await Promise.resolve()
}

const createStorage = () => {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  }
}

const setup = (options: Partial<SimulationOptions> = {}) => {
  const simulation = createSimulation({ loadVariables: async () => mockVariables, ...options })
  const batches: TagSnapshot[][] = []
  simulation.transport.onSnapshots((snapshots) => batches.push(snapshots))
  return {
    ...simulation,
    batches,
    latest: (tagId: string) =>
      batches.flat().filter((snapshot) => snapshot.tagId === tagId).at(-1)?.value,
  }
}

test('simulation pushes only subscribed tags every second until disconnected', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  const { transport, batches } = setup()
  await transport.connect()
  await transport.subscribe(['process.temperature', 'device.running'])

  assert.deepEqual(batches[0]!.map(({ tagId }) => tagId), ['process.temperature', 'device.running'])
  assert.equal(batches[0]![0]!.quality, 'good')
  assert.equal(batches[0]![0]!.timestamp, new Date(1_000_000).toISOString())
  t.mock.timers.tick(1000)
  assert.equal(batches.length, 2)
  assert.notEqual(batches[1]![0]!.value, batches[0]![0]!.value)

  transport.disconnect()
  t.mock.timers.tick(5000)
  assert.equal(batches.length, 2)
  assert.equal(transport.getConnectionState(), 'disconnected')
})

test('written values arrive after the acknowledgement and stay', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  const storage = createStorage()
  const main = setup({ storage })
  const frame = setup({ storage })
  for (const { transport } of [main, frame]) {
    await transport.connect()
    await transport.subscribe(['process.flow'])
  }

  let acknowledged = false
  const result = main.commandGateway
    .execute({ topic: 'tag.write', payload: { tagId: 'process.flow', value: 0 } })
    .then((value) => {
      acknowledged = true
      return value
    })
  t.mock.timers.tick(200)
  await flush()
  assert.equal(acknowledged, true)
  assert.equal((await result).ok, true)
  assert.notEqual(main.latest('process.flow'), 0)

  t.mock.timers.tick(300)
  assert.equal(main.latest('process.flow'), 0)
  // 同一标签页中的弹窗和 Iframe 在下一次更新时一致。
  t.mock.timers.tick(20_000)
  assert.equal(main.latest('process.flow'), 0)
  assert.equal(frame.latest('process.flow'), 0)
})

test('unlisted tags are reported and simulated as numbers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  const { transport, getUnlistedTagIds, latest } = setup()
  await transport.connect()
  await transport.subscribe(['device.load', 'pump_99.temp'])
  assert.deepEqual(getUnlistedTagIds(), ['pump_99.temp'])
  assert.equal(typeof latest('pump_99.temp'), 'number')
})

test('remote variables share the same list and get default rules', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  const remote = resolveVariableCatalog([
    { id: 'r.on', dataType: 'boolean' },
    { id: 'r.text', dataType: 'text' },
  ])
  const { transport, getUnlistedTagIds, latest } = setup({ loadVariables: async () => remote })
  await transport.connect()
  await transport.subscribe(['r.on', 'r.text', 'device.load'])
  assert.equal(typeof latest('r.on'), 'boolean')
  assert.equal(typeof latest('r.text'), 'string')
  assert.deepEqual(getUnlistedTagIds(), ['device.load'])
})

test('a silent or failing variable list does not block the preview', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  const silent = setup({ loadVariables: () => new Promise(() => {}) })
  const connecting = silent.transport.connect()
  t.mock.timers.tick(5000)
  assert.equal(await connecting, 'connected')

  const failing = setup({ loadVariables: () => Promise.reject(new Error('down')) })
  assert.equal(await failing.transport.connect(), 'connected')
})

test('disconnecting while the list loads does not start updates', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  const { transport, batches } = setup()
  const connecting = transport.connect()
  transport.disconnect()
  await connecting
  await transport.subscribe(['device.load'])
  t.mock.timers.tick(3000)
  assert.equal(transport.getConnectionState(), 'disconnected')
  assert.equal(batches.length, 0)
})

test('unusable storage falls back to values kept in the page', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  const fail = () => {
    throw new Error('blocked')
  }
  const { transport, commandGateway, latest } = setup({
    storage: { getItem: fail, setItem: fail },
  })
  await transport.connect()
  await transport.subscribe(['device.mode'])
  void commandGateway.execute({ topic: 'tag.write', payload: { tagId: 'device.mode', value: '手动' } })
  t.mock.timers.tick(2000)
  assert.equal(latest('device.mode'), '手动')
})

test('simulated disconnection stops data in every frame and recovers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  const storage = createStorage()
  const main = setup({ storage })
  const frame = setup({ storage })
  const states: string[] = []
  main.transport.onConnectionStateChange((state) => states.push(state))
  for (const { transport } of [main, frame]) {
    await transport.connect()
    await transport.subscribe(['device.load'])
  }

  main.setFault('offline')
  assert.equal(main.transport.getConnectionState(), 'disconnected')
  const count = main.batches.length
  t.mock.timers.tick(5000)
  assert.equal(main.batches.length, count)
  assert.equal(frame.transport.getConnectionState(), 'disconnected')
  assert.deepEqual(states, ['connected', 'disconnected'])

  // 断线期间打开的画面同样是断线状态。
  const opened = setup({ storage })
  await opened.transport.connect()
  await opened.transport.subscribe(['device.load'])
  assert.equal(opened.transport.getConnectionState(), 'disconnected')
  assert.equal(opened.batches.length, 0)

  main.setFault('none')
  assert.equal(main.batches.length, count + 1)
  t.mock.timers.tick(1000)
  for (const { transport, latest } of [main, frame, opened]) {
    assert.equal(transport.getConnectionState(), 'connected')
    assert.equal(typeof latest('device.load'), 'number')
  }
})

test('simulated bad quality marks every tag and keeps written values', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  const { transport, commandGateway, batches, setFault, getFault } = setup({
    storage: createStorage(),
  })
  await transport.connect()
  await transport.subscribe(['device.load', 'process.flow'])
  void commandGateway.execute({ topic: 'tag.write', payload: { tagId: 'process.flow', value: 5 } })
  t.mock.timers.tick(500)

  setFault('bad-quality')
  assert.equal(getFault(), 'bad-quality')
  assert.deepEqual(batches.at(-1)!.map(({ quality }) => quality), ['bad', 'bad'])
  assert.equal(transport.getConnectionState(), 'connected')
  setFault('none')
  assert.deepEqual(batches.at(-1)!.map(({ quality }) => quality), ['good', 'good'])
  assert.equal(batches.at(-1)![1]!.value, 5)
})

test('changing the fault after leaving does not restart updates', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  const { transport, setFault } = setup()
  await transport.connect()
  transport.disconnect()
  setFault('bad-quality')
  assert.equal(transport.getConnectionState(), 'disconnected')
})

test('reconnecting while disconnected reports the state again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  const { transport, setFault } = setup()
  setFault('offline')
  // 预览页每次加载画面都先断开再连接。
  transport.disconnect()
  const states: string[] = []
  transport.onConnectionStateChange((state) => states.push(state))
  await transport.connect()
  assert.deepEqual(states, ['disconnected'])
})
