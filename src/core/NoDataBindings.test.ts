import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode, DataBindingRule } from './types.ts'

class TestRuntime extends RuntimeEngine {
  getNode(id: string): any {
    return this.konvaNodeMap.get(id)
  }

  getView(id: string): any {
    return this.runtimeViews.get(id)
  }
}

const rule = (patch: Partial<DataBindingRule> = {}): DataBindingRule => ({
  id: `binding-${patch.property ?? 'value'}`,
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
  x: 30,
  y: 40,
  width: 160,
  height: 60,
  properties: { visible: true },
  ...patch,
})

const setup = (t: test.TestContext, nodes: BoardNode[]) => {
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  const commands: unknown[] = []
  const runtime = new TestRuntime(environment.createContainer(), {}, {
    commandGateway: {
      execute: async ({ payload }) => {
        commands.push(payload.value)
        return { ok: true }
      },
    },
  })
  t.after(() => runtime.destroy())
  runtime.loadDocument(createBoardDocument({ nodes }))
  environment.settleAnimationFrames()
  const push = (value: unknown) => {
    runtime.pushTelemetry({ t: value })
    environment.settleAnimationFrames()
  }
  const text = (id: string, name: string): string => runtime.getNode(id).findOne(name).text()
  return { runtime, push, commands, text }
}

test('null is shown as missing data while zero stays a real reading', (t) => {
  const { push, text } = setup(t, [
    node('blank', 'arc-tags', { dataBinding: [rule({ fallbackValue: '' })] }),
    node('none', 'arc-tags', { dataBinding: [rule()] }),
    node('custom', 'arc-tags', { dataBinding: [rule({ fallbackValue: 99 })] }),
  ])
  const labels = () => ['blank', 'none', 'custom'].map((id) => text(id, '.label'))

  push(0)
  assert.deepEqual(labels(), ['0', '0', '0'])
  assert.doesNotMatch(text('none', '.status'), /无数据/)

  push(5)
  for (const empty of [null, undefined, '']) {
    push(empty)
    assert.deepEqual(labels(), ['--', '--', '99'])
    assert.match(text('custom', '.status'), /无数据/)
  }

  push(0)
  assert.deepEqual(labels(), ['0', '0', '0'])
  assert.doesNotMatch(text('custom', '.status'), /无数据/)
})

test('null keeps the layout unless a fallback is configured', (t) => {
  const { runtime, push } = setup(t, [
    node('rect', 'konva-rect', {
      dataBinding: [
        rule({ property: 'x', fallbackValue: '' }),
        rule({ property: 'width', fallbackValue: 20 }),
        rule({ property: 'height', mode: 'range', ranges: [{ value: 80 }], fallbackValue: '' }),
      ],
    }),
  ])
  push(100)
  push(null)
  const { x, width, height } = runtime.getView('rect')
  assert.deepEqual({ x, width, height }, { x: 100, width: 20, height: 80 })
})

test('null clears a mapped state color instead of keeping the previous state', (t) => {
  const color = (patch: Partial<DataBindingRule>) =>
    rule({ property: 'fill', valueType: 'color', ...patch })
  const { runtime, push } = setup(t, [
    node('range', 'konva-rect', {
      dataBinding: [color({ mode: 'range', ranges: [{ value: '#00ff00' }] })],
    }),
    node('map', 'konva-rect', {
      dataBinding: [color({ mode: 'map', valueMap: { 1: '#00ff00' }, fallbackValue: '#cccccc' })],
    }),
  ])
  push(1)
  assert.equal(runtime.getNode('range').fill(), '#00ff00')
  push(null)
  assert.notEqual(runtime.getNode('range').fill(), '#00ff00')
  assert.equal(runtime.getNode('map').fill(), '#cccccc')
})

test('an empty string is still valid content for text bindings', (t) => {
  const { push, text } = setup(t, [
    node('text', 'arc-text', {
      dataBinding: [rule({ property: 'text', valueType: 'text', fallbackValue: '' })],
    }),
  ])
  push('报警')
  push('')
  assert.equal(text('text', '.label'), '')
  assert.equal(text('text', '.status'), '')
  push(null)
  assert.equal(text('text', '.label'), '--')
  assert.equal(text('text', '.status'), '无数据')
})

test('a toggle button refuses to send from null but accepts a real false', async (t) => {
  const button = (id: string, toggle: boolean) => node(id, 'arc-button', {
    events: [{ id: 'event', trigger: 'click', enabled: true, steps: [{
      id: 'a',
      type: 'send-command',
      enabled: true,
      tagId: 't', value: true,
      toggle,
    }] }],
    dataBinding: [rule({ valueType: 'boolean', fallbackValue: false })],
  })
  const { runtime, push, commands } = setup(t, [
    button('toggle', true),
    button('start', false),
  ])
  const click = async (id: string) => {
    runtime.getNode(id).fire('click')
    await new Promise((resolve) => setImmediate(resolve))
  }
  for (const empty of [null, '']) {
    push(empty)
    await click('toggle')
    assert.deepEqual(commands, [])
    assert.equal(runtime.getView('toggle').commandFeedback.code, 'unknown-state')
  }

  push(false)
  await click('toggle')
  assert.deepEqual(commands, [true])

  // 明确的目标值不依赖当前状态。
  push(null)
  await click('start')
  assert.deepEqual(commands, [true, true])
})
