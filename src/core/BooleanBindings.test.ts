import test from 'node:test'
import assert from 'node:assert/strict'

import { ABNORMAL_COLORS } from '../elements/statusColors.ts'
import { createBoardDocument } from '../utils/boardDocuments.ts'
import { parseBooleanValue } from '../utils/booleanValue.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode, DataBindingRule } from './types.ts'

const TRUE_VALUES = [true, 1, '1', 'true', 'TRUE', 'on', ' On ']
const FALSE_VALUES = [false, 0, '0', 'false', 'off', 'OFF']
const INVALID_VALUES = [2, -1, '运行', 'yes']

class TestRuntime extends RuntimeEngine {
  getNode(id: string): any {
    return this.konvaNodeMap.get(id)
  }

  getView(id: string): any {
    return this.runtimeViews.get(id)
  }
}

const node = (
  id: string,
  component: string,
  binding: Partial<DataBindingRule> = {},
  patch: Partial<BoardNode> = {},
): BoardNode => ({
  id,
  name: id,
  component,
  x: 0,
  y: 0,
  width: 160,
  height: 60,
  properties: { visible: true },
  dataBinding: [{
    id: 'b',
    property: 'value',
    tagId: 't',
    enabled: true,
    valueType: 'boolean',
    fallbackValue: false,
    ...binding,
  }],
  ...patch,
})

const setup = (t: test.TestContext, nodes: BoardNode[]) => {
  const environment = installKonvaTestEnvironment()
  const commands: unknown[] = []
  const runtime = new TestRuntime(environment.createContainer(), {}, {
    commandGateway: {
      execute: async ({ payload }) => {
        commands.push(payload.value)
        return { ok: true }
      },
    },
  })
  t.after(() => {
    runtime.destroy()
    // Konva 的帧队列是全局的，留下未执行的帧会让后面测试的动画不再运行。
    environment.settleAnimationFrames()
    environment.restore()
  })
  runtime.loadDocument(createBoardDocument({ nodes }))
  environment.settleAnimationFrames()
  return {
    runtime,
    commands,
    advance: environment.flushAnimationFrames,
    push: (value: unknown) => {
      runtime.pushTelemetry({ t: value })
      environment.settleAnimationFrames()
    },
    click: async (id: string) => {
      runtime.getNode(id).fire('click')
      await new Promise((resolve) => setImmediate(resolve))
    },
  }
}

test('parseBooleanValue recognizes common switch values only', () => {
  TRUE_VALUES.forEach((value) => assert.equal(parseBooleanValue(value), true, String(value)))
  FALSE_VALUES.forEach((value) => assert.equal(parseBooleanValue(value), false, String(value)))
  for (const value of [...INVALID_VALUES, null, undefined, '', Number.NaN, {}]) {
    assert.equal(parseBooleanValue(value), null, String(value))
  }
})

test('status lights follow numeric and text switch values', (t) => {
  const { runtime, push } = setup(t, [
    node('light', 'arc-status-light', {}, {
      activeFill: '#00ff00',
      inactiveFill: '#888888',
    }),
  ])
  const lamp = () => runtime.getNode('light').findOne('.lamp').fill()
  const status = () => runtime.getNode('light').findOne('.status').text()
  for (const value of TRUE_VALUES) {
    push(value)
    assert.equal(lamp(), '#00ff00', String(value))
  }
  for (const value of FALSE_VALUES) {
    push(value)
    assert.equal(lamp(), '#888888', String(value))
  }
  for (const value of INVALID_VALUES) {
    push(value)
    assert.equal(lamp(), ABNORMAL_COLORS.bad.mark, String(value))
    assert.match(status(), /无效值/)
  }
  push(null)
  assert.match(status(), /无数据/)
  push(1)
  assert.equal(lamp(), '#00ff00')
})

const command = (toggle: boolean): BoardNode['events'] => [{
  id: 'event',
  trigger: 'click',
  enabled: true,
  steps: [{
    id: 'a',
    type: 'send-command',
    enabled: true,
    tagId: 't', value: true,
    toggle,
  }],
}]

test('toggling a running device reported as 1 sends false', async (t) => {
  for (const [value, expected] of [[1, false], ['on', false], [0, true], ['off', true]]) {
    const { push, click, commands } = setup(t, [
      node('button', 'arc-button', {}, { events: command(true) }),
    ])
    push(value)
    await click('button')
    assert.deepEqual(commands, [expected], String(value))
  }
})

test('toggle is refused when the current value is not a switch value', async (t) => {
  const { runtime, push, click, commands } = setup(t, [
    node('boolean', 'arc-button', {}, { events: command(true) }),
    node('number', 'arc-button', { valueType: 'number' }, { events: command(true) }),
    node('start', 'arc-button', {}, { events: command(false) }),
  ])
  for (const value of [2, 7]) {
    push(value)
    for (const id of ['boolean', 'number']) {
      await click(id)
      assert.equal(runtime.getView(id).commandFeedback.code, 'unknown-state')
    }
  }
  assert.deepEqual(commands, [])
  await click('start')
  assert.deepEqual(commands, [true])
})

test('pipeline flow follows switch values from direct and expression bindings', async (t) => {
  const flow = (id: string, binding: Partial<DataBindingRule>) =>
    node(id, 'arc-pipeline', { property: 'flowEnabled', ...binding }, { points: [0, 0, 100, 0] })
  const { runtime, push, advance } = setup(t, [
    flow('direct', {}),
    flow('expression', { mode: 'expression', expression: '${t} * 1' }),
  ])
  // 停止流动时线条仍然可见，只是虚线不再移动。
  const flowing = async () => {
    const offsets = () =>
      ['direct', 'expression'].map((id) => runtime.getNode(id).findOne('.flow-line').dashOffset())
    const before = offsets()
    for (let count = 0; count < 3; count += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5))
      advance()
    }
    return offsets().map((offset, index) => offset !== before[index])
  }
  push(1)
  assert.deepEqual(await flowing(), [true, true])
  push(0)
  assert.deepEqual(await flowing(), [false, false])
  push(1)
  assert.deepEqual(await flowing(), [true, true])
})
