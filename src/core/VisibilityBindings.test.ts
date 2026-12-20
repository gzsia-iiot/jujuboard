import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { getBindableProps } from './components/registry.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type {
  BoardNode,
  DataBindingRule,
  DomWidgetSnapshot,
  RuntimeTransport,
  TagSnapshot,
} from './types.ts'

class TestRuntime extends RuntimeEngine {
  getNode(id: string): any {
    return this.konvaNodeMap.get(id)
  }
}

const rule = (patch: Partial<DataBindingRule> = {}): DataBindingRule => ({
  id: 'visible',
  property: 'properties.visible',
  tagId: 't',
  enabled: true,
  valueType: 'boolean',
  ...patch,
})

const node = (id: string, dataBinding: DataBindingRule[], patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component: 'konva-rect',
  x: 0,
  y: 0,
  width: 160,
  height: 60,
  properties: { visible: true },
  dataBinding,
  ...patch,
})

const setup = async (t: test.TestContext, nodes: BoardNode[], connect = true) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 1_000_000 })
  let pushSnapshots: (snapshots: TagSnapshot[]) => void = () => {}
  let setState: (state: string) => void = () => {}
  const transport: RuntimeTransport = {
    connect: async () => setState('connected'),
    disconnect: () => {},
    subscribe: async () => {},
    unsubscribe: () => {},
    onSnapshots: (listener) => {
      pushSnapshots = listener as typeof pushSnapshots
      return () => {}
    },
    onConnectionStateChange: (listener) => {
      setState = listener
      return () => {}
    },
    onError: () => () => {},
    onProblemChange: () => () => {},
    getSubscribedTagIds: () => [],
    getConnectionState: () => '',
  }
  const widgets = new Map<string, DomWidgetSnapshot>()
  const runtime = new TestRuntime(
    environment.createContainer(),
    { onDomWidgetChange: (widget) => widgets.set(widget.schema.id, widget) },
    connect ? { transport } : {},
  )
  t.after(() => {
    runtime.destroy()
    environment.settleAnimationFrames()
  })
  runtime.loadDocument(createBoardDocument({ nodes }))
  await runtime.connectRuntime()
  environment.settleAnimationFrames()
  return {
    runtime,
    widgets,
    isVisible: (id = 'a'): boolean => runtime.getNode(id).visible(),
    isMarked: (id = 'a') => Boolean(runtime.getNode(id).dash()?.length),
    push: (value: unknown, patch: Partial<TagSnapshot> = {}) => {
      pushSnapshots([{ tagId: 't', value, ...patch } as TagSnapshot])
      environment.settleAnimationFrames()
    },
    setState: (state: string) => {
      setState(state)
      environment.settleAnimationFrames()
    },
    wait: (ms: number) => {
      t.mock.timers.tick(ms)
      environment.settleAnimationFrames()
    },
  }
}

test('a node is shown or hidden by its tag', async (t) => {
  const { push, isVisible, isMarked } = await setup(t, [node('a', [rule()])])
  for (const [value, expected] of [[true, true], [0, false], ['on', true], ['off', false], [1, true]]) {
    push(value)
    assert.deepEqual([isVisible(), isMarked()], [expected, false], String(value))
  }
})

test('a binding overrides the visibility set in the editor', async (t) => {
  const { push, isVisible } = await setup(t, [
    node('a', [rule()], { properties: { visible: false } }),
  ])
  push(true)
  assert.equal(isVisible(), true)
})

test('maps, ranges and expressions decide visibility', async (t) => {
  const { push, isVisible } = await setup(t, [
    node('inverse', [rule({ mode: 'map', valueMap: { 0: true, 1: false } })]),
    node('range', [rule({ mode: 'range', ranges: [{ max: 1, value: false }, { min: 1, value: 'true' }] })]),
    node('formula', [rule({ mode: 'expression', tagId: '', expression: '${t} > 0' })]),
  ])
  const all = () => ['inverse', 'range', 'formula'].map(isVisible)
  push(1)
  assert.deepEqual(all(), [false, true, true])
  push(0)
  assert.deepEqual(all(), [true, false, false])
  // 映射写的是 0 和 1，Tag 上报 true 和 false 时同样匹配。
  push(true)
  assert.equal(isVisible('inverse'), false)
  push(false)
  assert.equal(isVisible('inverse'), true)
})

test('unusable data shows the node with a mark unless it is told to hide', async (t) => {
  const { push, isVisible, isMarked } = await setup(t, [
    node('a', [rule({ fallbackValue: '' })]),
    node('hide', [rule({ fallbackValue: false })]),
    node('formula', [rule({ mode: 'expression', tagId: '', expression: '${t} == 1' })]),
  ])
  const cases: Array<[unknown, Partial<TagSnapshot>]> = [
    [null, {}],
    [false, { quality: 'bad' }],
    [false, { connectionState: 'offline' }],
  ]
  for (const [value, patch] of cases) {
    push(false)
    assert.deepEqual([isVisible(), isMarked()], [false, false])
    push(value, patch)
    const message = JSON.stringify([value, patch])
    assert.deepEqual([isVisible(), isMarked()], [true, true], message)
    assert.deepEqual([isVisible('formula'), isMarked('formula')], [true, true], message)
    push(true)
    push(value, patch)
    assert.equal(isVisible('hide'), false, message)
  }
  push(false)
  push('故障')
  assert.deepEqual([isVisible(), isMarked()], [true, true])
})

test('nodes wait hidden for the first data, then appear when none arrives', async (t) => {
  const { wait, isVisible, isMarked } = await setup(t, [node('a', [rule()])])
  assert.equal(isVisible(), false)
  wait(4000)
  assert.equal(isVisible(), false)
  wait(3000)
  assert.deepEqual([isVisible(), isMarked()], [true, true])
})

test('without a data source the designed visibility is kept', async (t) => {
  const { isVisible, wait } = await setup(t, [
    node('a', [rule({ fallbackValue: false })]),
    node('off', [rule()], { properties: { visible: false } }),
  ], false)
  wait(10000)
  assert.deepEqual([isVisible('a'), isVisible('off')], [true, false])
})

test('unchanged values and a lost connection keep the last visibility', async (t) => {
  const { push, wait, setState, isVisible } = await setup(t, [node('a', [rule()])])
  push(false)
  wait(60000)
  assert.equal(isVisible(), false)
  setState('disconnected')
  assert.equal(isVisible(), false)
  setState('connected')
  push(true)
  assert.equal(isVisible(), true)
})

test('data components report why they are shown', async (t) => {
  const { push, runtime } = await setup(t, [
    node('a', [rule()], { component: 'arc-button', text: '启动' }),
  ])
  const status = () => runtime.getNode('a').findOne('.status').text()
  push(true)
  assert.equal(status(), '')
  push(null)
  assert.match(status(), /无数据/)
})

test('dom widgets are hidden as well', async (t) => {
  const { push, widgets } = await setup(t, [
    node('a', [rule()], { component: 'arc-iframe' }),
    node('b', [rule()], { component: 'arc-numeric-input' }),
  ])
  for (const visible of [true, false]) {
    push(visible)
    assert.deepEqual(['a', 'b'].map((id) => widgets.get(id)!.visible), [visible, visible])
  }
})

test('every component except modals can bind visibility', () => {
  const canBind = (component: string) =>
    getBindableProps({ component }).filter(({ key }) => key === 'properties.visible').length
  for (const component of ['konva-rect', 'arc-text', 'arc-button', 'arc-iframe', 'arc-time']) {
    assert.equal(canBind(component), 1, component)
  }
  assert.equal(canBind('arc-modal-iframe'), 0)
})
