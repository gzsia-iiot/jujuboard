import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { ActionResult, BoardNode, DataBindingRule, TagSnapshot } from './types.ts'

class TestRuntime extends RuntimeEngine {
  getNode(id: string): any {
    return this.konvaNodeMap.get(id)
  }

  getView(id: string): any {
    return this.runtimeViews.get(id)
  }
}

const START = Date.parse('2026-12-19T00:00:00.000Z')

const rule = (patch: Partial<DataBindingRule> = {}): DataBindingRule => ({
  id: 'binding',
  property: 'value',
  tagId: 't',
  enabled: true,
  valueType: 'number',
  ...patch,
})

const node = (id: string, component: string, patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component,
  x: 0,
  y: 0,
  width: 100,
  height: 60,
  properties: { visible: true },
  ...patch,
})

const snapshot = (tagId: string, value: unknown, patch: Partial<TagSnapshot> = {}): TagSnapshot => ({
  tagId,
  value,
  quality: 'good',
  timestamp: new Date().toISOString(),
  sourceTimestamp: '',
  connectionState: 'connected',
  error: '',
  sequence: null,
  ...patch,
})

const setup = (
  t: test.TestContext,
  nodes: BoardNode[],
  callbacks: ConstructorParameters<typeof RuntimeEngine>[1] = {},
  execute: () => Promise<ActionResult> = async () => ({ ok: true }),
) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: START })
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const commands: Array<{ topic: string; payload: Record<string, unknown> }> = []
  const runtime = new TestRuntime(environment.createContainer(), callbacks, {
    commandGateway: {
      execute: (command) => {
        commands.push(command)
        return execute()
      },
    },
  })
  t.after(() => runtime.destroy())
  runtime.loadDocument(createBoardDocument({ nodes }))
  environment.settleAnimationFrames()
  const push = (...snapshots: TagSnapshot[]) => {
    runtime.pushSnapshots(snapshots)
    environment.settleAnimationFrames()
  }
  return { runtime, environment, commands, push }
}

test('small screens never keep a stale Konva cache after repeated values', (t) => {
  const { runtime, push } = setup(t, [
    node('rect', 'konva-rect', { dataBinding: [rule({ property: 'fill', valueType: 'color' })] }),
  ])
  push(snapshot('t', '#00ff00', { sequence: 1 }))
  push(snapshot('t', '#00ff00', { sequence: 2 }))
  push(snapshot('t', '#ff0000', { sequence: 3 }))

  assert.equal(runtime.getNode('rect').fill(), '#ff0000')
  assert.equal(runtime.getNode('rect').isCached(), false)
})

test('accepted commands never change measured values of other nodes', async (t) => {
  const { runtime, environment, push } = setup(t, [
    node('input', 'arc-numeric-input', { dataBinding: [rule()] }),
    node('tag', 'arc-tags', { dataBinding: [rule()] }),
    node('action', 'konva-rect', {
      events: [{ id: 'event', trigger: 'click', enabled: true, steps: [{
        id: 'a',
        type: 'send-command',
        enabled: true,
        tagId: 't', value: 90,
      }] }],
    }),
  ])
  push(snapshot('t', 5))
  assert.equal((await runtime.commitNumericInput('input', 80))?.ok, true)
  assert.equal((await runtime.dispatchNodeTrigger('action', 'click'))[0].ok, true)
  environment.settleAnimationFrames()

  assert.equal(runtime.getView('tag').bindingValues.value, 5)
})

test('expressions use fallback for missing or bad inputs and show the worst quality', (t) => {
  const { runtime, push } = setup(t, [
    node('tag', 'arc-tags', {
      dataBinding: [rule({
        mode: 'expression',
        tagId: undefined,
        expression: '${a} > 80 || ${b} > 80',
        fallbackValue: '无数据',
      })],
    }),
  ])
  const value = () => runtime.getView('tag').bindingValues.value
  assert.equal(value(), '无数据')

  push(snapshot('a', 10), snapshot('b', 99, { quality: 'bad' }))
  assert.equal(value(), '无数据')
  assert.match(runtime.getNode('tag').findOne('.status').text(), /坏质量/)

  push(snapshot('b', 99))
  assert.equal(value(), true)
})

test('commands resolve template variables and refuse unresolved ones', async (t) => {
  const input = (id: string) => node(id, 'arc-numeric-input', {
    dataBinding: [rule({ tagId: '${$dev}.speed' })],
  })
  const { runtime, commands } = setup(t, [
    node('parent', 'konva-rect', { contextVars: { $dev: 'pump_01' }, children: [input('bound')] }),
    input('unbound'),
  ])
  await runtime.commitNumericInput('bound', 80)
  assert.deepEqual(commands[0].payload, { value: 80, tagId: 'pump_01.speed' })

  const result = await runtime.commitNumericInput('unbound', 80)
  assert.equal(result?.code, 'unresolved-variable')
  assert.equal(commands.length, 1)
})

test('opening a screen never sends commands while clicks still do', async (t) => {
  const stop = {
    id: 'stop',
    type: 'send-command' as const,
    enabled: true,
    tagId: 'pump.run',
    value: false,
  }
  const { runtime, commands } = setup(t, [
    node('a', 'konva-rect', {
      events: [{ id: 'event', trigger: 'click', enabled: true, steps: [stop] }],
    }),
  ])
  await runtime.connectRuntime()
  assert.equal(commands.length, 0)

  await runtime.dispatchNodeTrigger('a', 'click')
  assert.equal(commands.length, 1)

  runtime.setCommandBlockReason('来源不受信任')
  const [result] = await runtime.dispatchNodeTrigger('a', 'click')
  assert.equal(result.code, 'blocked')
  assert.equal(commands.length, 1)
})

test('commands wait for confirmation and are dropped when cancelled or the screen changes', async (t) => {
  let answer: (confirmed: boolean) => void = () => {}
  const { runtime, commands } = setup(
    t,
    [node('input', 'arc-numeric-input', { dataBinding: [rule()] })],
    { confirmCommand: () => new Promise<boolean>((resolve) => { answer = resolve }) },
  )

  const cancelled = runtime.commitNumericInput('input', 80)
  assert.equal(await runtime.commitNumericInput('input', 81), null)
  answer(false)
  assert.equal((await cancelled)?.code, 'cancelled')
  assert.equal(runtime.getView('input').commandFeedback.state, 'idle')

  const navigated = runtime.commitNumericInput('input', 80)
  runtime.loadDocument(createBoardDocument({ nodes: [] }))
  answer(true)
  assert.equal((await navigated)?.code, 'cancelled')
  assert.equal(commands.length, 0)
})

test('button keeps abnormal colors while active and does not toggle from an unknown state', async (t) => {
  const { runtime, commands, push } = setup(t, [
    node('button', 'arc-button', {
      activeFill: '#2563eb',
      events: [{ id: 'event', trigger: 'click', enabled: true, steps: [{
        id: 'a',
        type: 'send-command',
        enabled: true,
        tagId: 't',
        toggle: true,
      }] }],
      dataBinding: [rule({ valueType: 'boolean', fallbackValue: false })],
    }),
  ])
  const click = async () => {
    runtime.getNode('button').fire('click')
    await new Promise((resolve) => setImmediate(resolve))
  }
  const fill = () => runtime.getNode('button').findOne('.background').fill()

  await click()
  assert.equal(commands.length, 0)
  push(snapshot('t', true, { quality: 'bad' }))
  await click()
  assert.equal(commands.length, 0)

  push(snapshot('t', false))
  await click()
  assert.equal(commands.length, 1)
  assert.notEqual(fill(), '#2563eb')

  push(snapshot('t', true))
  assert.equal(fill(), '#2563eb')
  push(snapshot('t', true, { connectionState: 'disconnected' }))
  assert.equal(fill(), '#f8fafc')
})

test('command tags without any binding are subscribed and confirm the command', async (t) => {
  const subscribed: string[][] = []
  const readbacks: string[] = []
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: START })
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const runtime = new TestRuntime(
    environment.createContainer(),
    { onCommandReadback: ({ tagId, status }) => readbacks.push(`${tagId}:${status}`) },
    {
      commandGateway: { execute: async () => ({ ok: true }) },
      transport: {
        connect: async () => {},
        disconnect: () => {},
        subscribe: async (tagIds) => { subscribed.push(tagIds) },
        unsubscribe: () => {},
        onSnapshots: () => () => {},
        onConnectionStateChange: () => () => {},
        onError: () => () => {},
        onProblemChange: () => () => {},
        getSubscribedTagIds: () => [],
        getConnectionState: () => 'connected',
      },
    },
  )
  t.after(() => runtime.destroy())
  const action = (id: string, value: boolean) => ({
    id,
    type: 'send-command' as const,
    enabled: true,
    tagId: '${$dev}.run', value,
  })
  runtime.loadDocument(createBoardDocument({
    nodes: [
      node('tag', 'arc-tags', { dataBinding: [rule()] }),
      node('a', 'konva-rect', {
        contextVars: { $dev: 'pump' },
        events: [{ id: 'event', trigger: 'click', enabled: true, steps: [action('on', true)] }],
      }),
    ],
  }))
  await runtime.connectRuntime()
  assert.deepEqual(subscribed, [['t', 'pump.run']])

  await runtime.dispatchNodeTrigger('a', 'click')
  runtime.pushSnapshots([snapshot('pump.run', true)])
  assert.deepEqual(readbacks, ['pump.run:confirmed'])

  runtime.pushSnapshots([snapshot('pump.run', false)])
  await runtime.dispatchNodeTrigger('a', 'click')
  t.mock.timers.tick(10000)
  assert.deepEqual(readbacks, ['pump.run:confirmed', 'pump.run:timeout'])
})

test('waiting for the readback can be turned off for inputs and actions', async (t) => {
  const { runtime } = setup(t, [true, false].flatMap((waitReadback) => [
    node(`input-${waitReadback}`, 'arc-numeric-input', { waitReadback, dataBinding: [rule()] }),
    node(`shape-${waitReadback}`, 'konva-rect', {
      events: [{ id: 'event', trigger: 'click', enabled: true, steps: [{
        id: 'a', type: 'send-command', enabled: true, tagId: 't', value: 20, waitReadback,
      }] }],
    }),
  ]))
  for (const [wait, state] of [['true', 'awaiting'], ['false', 'success']]) {
    await runtime.commitNumericInput(`input-${wait}`, 8)
    await runtime.dispatchNodeTrigger(`shape-${wait}`, 'click')
    for (const id of [`input-${wait}`, `shape-${wait}`]) {
      assert.equal(runtime.getView(id).commandFeedback.state, state, id)
    }
  }
})
