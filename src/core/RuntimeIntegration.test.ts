import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import type {
  ActionResult,
  BoardNode,
  CommandGateway,
  RuntimeTransport,
  TagSnapshot,
} from './types.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'

class MockTransport implements RuntimeTransport {
  private snapshotListeners = new Set<(snapshots: TagSnapshot[]) => void>()
  private stateListeners = new Set<(state: string) => void>()
  private errorListeners = new Set<(error: Error) => void>()
  private subscribed = new Set<string>()
  private state = 'idle'
  connectCalls = 0
  disconnectCalls = 0

  async connect() {
    this.connectCalls += 1
    this.state = 'connected'
  }

  disconnect() {
    this.disconnectCalls += 1
    this.state = 'disconnected'
  }

  async subscribe(tagIds: string[]) {
    tagIds.forEach((tagId) => this.subscribed.add(tagId))
  }

  unsubscribe(tagIds: string[]) {
    tagIds.forEach((tagId) => this.subscribed.delete(tagId))
  }

  onSnapshots(listener: (snapshots: TagSnapshot[]) => void) {
    this.snapshotListeners.add(listener)
    return () => this.snapshotListeners.delete(listener)
  }

  onConnectionStateChange(listener: (state: string) => void) {
    this.stateListeners.add(listener)
    return () => this.stateListeners.delete(listener)
  }

  onError(listener: (error: Error) => void) {
    this.errorListeners.add(listener)
    return () => this.errorListeners.delete(listener)
  }

  onProblemChange() {
    return () => {}
  }

  getSubscribedTagIds() {
    return [...this.subscribed]
  }

  getConnectionState() {
    return this.state
  }

  emitSnapshots(snapshots: TagSnapshot[]) {
    this.snapshotListeners.forEach((listener) => listener(snapshots))
  }

  emitState(state: string) {
    this.state = state
    this.stateListeners.forEach((listener) => listener(state))
  }

  emitError(error: Error) {
    this.errorListeners.forEach((listener) => listener(error))
  }

  getListenerCount() {
    return this.snapshotListeners.size + this.stateListeners.size + this.errorListeners.size
  }
}

class TestRuntime extends RuntimeEngine {
  getNode(id: string) {
    return this.konvaNodeMap.get(id)
  }

  getView(id: string): any {
    return this.runtimeViews.get(id)
  }
}

const snapshot = (tagId: string, value: unknown, quality = 'good'): TagSnapshot => {
  const timestamp = '2026-12-07T00:00:00.000Z'
  return {
    tagId,
    value,
    quality,
    timestamp,
    sourceTimestamp: timestamp,
    connectionState: 'connected',
    error: '',
    sequence: 1,
  }
}

const binding = (property: string, tagId: string, valueType: 'text' | 'number' | 'boolean') => ({
  id: `binding-${property}`,
  property,
  tagId,
  fallbackValue: valueType === 'boolean' ? false : valueType === 'number' ? 0 : '--',
  enabled: true,
  valueType,
})

const createRuntime = (
  t: test.TestContext,
  nodes: BoardNode[],
  options: {
    transport?: RuntimeTransport
    commandGateway?: CommandGateway
    callbacks?: ConstructorParameters<typeof RuntimeEngine>[1]
  } = {},
) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const runtime = new TestRuntime(environment.createContainer(), options.callbacks ?? {}, {
    transport: options.transport,
    commandGateway: options.commandGateway,
  })
  t.after(() => runtime.destroy())
  runtime.loadDocument(createBoardDocument({
    meta: { screenId: 'runtime-integration', title: '运行态集成' },
    nodes,
  }))
  return { runtime, environment }
}

test('transport subscribes bound tags, receives snapshots and disconnects cleanly', async (t) => {
  const transport = new MockTransport()
  const errors: Error[] = []
  const { runtime, environment } = createRuntime(t, [
    {
      id: 'rect',
      name: '矩形',
      component: 'konva-rect',
      x: 0,
      y: 0,
      properties: { visible: true },
      dataBinding: [binding('width', 'temperature', 'number')],
    },
  ], { transport, callbacks: { onRuntimeError: (error) => errors.push(error) } })

  await runtime.connectRuntime()
  assert.equal(transport.connectCalls, 1)
  assert.deepEqual(transport.getSubscribedTagIds(), ['temperature'])

  transport.emitSnapshots([snapshot('temperature', '80')])
  environment.flushAnimationFrames()
  assert.equal(runtime.getNode('rect')?.width(), 80)
  assert.equal(runtime.getView('rect')?.bindingSnapshots.width.tagId, 'temperature')

  transport.emitError(new Error('transport failed'))
  assert.equal(errors[0].message, 'transport failed')
  runtime.destroy()
  assert.equal(transport.disconnectCalls, 1)
  assert.equal(transport.getSubscribedTagIds().length, 0)
  assert.equal(transport.getListenerCount(), 0)
})

test('click actions open modals and navigate', async (t) => {
  const opened: string[] = []
  const navigated: string[] = []
  const nodes: BoardNode[] = [
    {
      id: 'entry',
      name: '入口',
      component: 'konva-rect',
      x: 0,
      y: 0,
      properties: { visible: true },
      events: [{ id: 'event', trigger: 'click', enabled: true, steps: [
        { id: 'open', type: 'open-modal', enabled: true, targetNodeId: 'modal' },
        { id: 'go', type: 'navigate-screen', enabled: true, targetScreenId: 'detail' },
      ] }],
    },
    {
      id: 'modal',
      name: '弹窗',
      component: 'arc-modal-iframe',
      x: 0,
      y: 0,
      properties: { visible: true },
    },
  ]
  const { runtime } = createRuntime(t, nodes, {
    callbacks: {
      onOpenModal: (nodeId) => opened.push(nodeId),
      onNavigate: (screenId) => navigated.push(screenId),
    },
  })

  await runtime.connectRuntime()
  assert.deepEqual([opened, navigated], [[], []])
  const results = await runtime.dispatchNodeTrigger('entry', 'click')
  assert.deepEqual([opened, navigated], [['modal'], ['detail']])
  assert.equal(results.every((result) => result.ok), true)
})

test('button commands include screen context and wait for telemetry readback', async (t) => {
  const commands: Array<Record<string, unknown>> = []
  const commandResults: Array<Record<string, unknown>> = []
  const gateway: CommandGateway = {
    execute: async (command) => {
      commands.push(command)
      return { ok: true, message: 'accepted' }
    },
  }
  const { runtime, environment } = createRuntime(t, [
    {
      id: 'button',
      name: '按钮',
      component: 'arc-button',
      x: 0,
      y: 0,
      events: [{ id: 'event', trigger: 'click', enabled: true, steps: [{
        id: 'set',
        type: 'send-command',
        enabled: true,
        tagId: 'device.running', value: true,
      }] }],
      dataBinding: [binding('value', 'device.running', 'boolean')],
      properties: { visible: true },
    },
  ], { commandGateway: gateway, callbacks: { onCommandResult: (entry) => commandResults.push(entry) } })

  runtime.getNode('button')?.fire('click')
  await new Promise((resolve) => setImmediate(resolve))
  environment.flushAnimationFrames()

  assert.equal(commands.length, 1)
  assert.equal(commands[0].topic, 'tag.write')
  assert.deepEqual(commands[0].payload, { value: true, tagId: 'device.running' })
  assert.equal(commands[0].screenId, 'runtime-integration')
  assert.equal(commandResults[0].source, 'button')
  assert.equal(runtime.getView('button')?.commandFeedback.state, 'awaiting')
  assert.equal(runtime.getView('button')?.bindingValues.value, false)

  runtime.pushTelemetry({ 'device.running': true })
  environment.flushAnimationFrames()
  assert.equal(runtime.getView('button')?.bindingValues.value, true)
  assert.equal(runtime.getView('button')?.commandFeedback.state, 'success')
})

test('numeric input rejects out-of-range values and writes valid values without faking readback', async (t) => {
  const commands: Array<Record<string, unknown>> = []
  const gateway: CommandGateway = {
    execute: async (command) => {
      commands.push(command)
      return { ok: true }
    },
  }
  const { runtime, environment } = createRuntime(t, [
    {
      id: 'numeric',
      name: '数值输入',
      component: 'arc-numeric-input',
      x: 0,
      y: 0,
      min: 0,
      max: 10,
      precision: 1,
      dataBinding: [binding('value', 'device.setpoint', 'number')],
      properties: { visible: true },
    },
  ], { commandGateway: gateway })

  const invalid = await runtime.commitNumericInput('numeric', 'invalid')
  assert.equal(invalid?.ok, false)
  assert.equal(runtime.getView('numeric')?.commandFeedback.state, 'error')

  const blank = await runtime.commitNumericInput('numeric', '')
  assert.equal(blank?.ok, false)
  const outOfRange = await runtime.commitNumericInput('numeric', '15')
  assert.equal(outOfRange?.code, 'out-of-range')
  const fraction = await runtime.commitNumericInput('numeric', '5.25')
  assert.equal(fraction?.message, '最多允许 1 位小数，未下发')
  assert.equal(commands.length, 0)

  const result = await runtime.commitNumericInput('numeric', '8')
  environment.flushAnimationFrames()
  assert.equal(result?.ok, true)
  assert.deepEqual(commands[0].payload, { value: 8, tagId: 'device.setpoint' })
  assert.equal(runtime.getView('numeric')?.bindingValues.value, 0)
})

test('bad quality and transport state update component status visuals', (t) => {
  const transport = new MockTransport()
  const { runtime, environment } = createRuntime(t, [
    {
      id: 'tags',
      name: '变量',
      component: 'arc-tags',
      x: 0,
      y: 0,
      dataBinding: [binding('value', 'quality', 'text')],
      properties: { visible: true },
    },
  ], { transport })

  transport.emitSnapshots([snapshot('quality', '异常', 'bad')])
  environment.flushAnimationFrames()
  const group = runtime.getNode('tags') as any
  assert.match(group.findOne('.status').text(), /坏质量/)

  transport.emitState('disconnected')
  environment.flushAnimationFrames()
  assert.match(group.findOne('.status').text(), /离线/)
})


test('expression bindings subscribe every dependency and evaluate once per frame', async (t) => {
  const transport = new MockTransport()
  const { runtime, environment } = createRuntime(t, [
    {
      id: 'power',
      name: '功率',
      component: 'arc-text',
      x: 0,
      y: 0,
      properties: { visible: true },
      dataBinding: [{
        id: 'binding-expression',
        property: 'text',
        mode: 'expression',
        expression: '${voltage} * ${current} / 1000',
        fallbackValue: '--',
        enabled: true,
        valueType: 'number',
      }],
    },
  ], { transport })

  await runtime.connectRuntime()
  assert.deepEqual(transport.getSubscribedTagIds().sort(), ['current', 'voltage'])

  transport.emitSnapshots([snapshot('voltage', 220), snapshot('current', 10)])
  environment.flushAnimationFrames()
  assert.equal(runtime.getView('power').text, 2.2)

  transport.emitSnapshots([snapshot('voltage', 230)])
  environment.flushAnimationFrames()
  assert.equal(runtime.getView('power').text, 2.3)
})
