import test from 'node:test'
import assert from 'node:assert/strict'

import { createBoardDocument } from '../utils/boardDocuments.ts'
import { getComponentDefinition } from './components/registry.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode, DataBindingRule, TagSnapshot } from './types.ts'

class TestRuntime extends RuntimeEngine {
  getNode(id: string): any {
    return this.konvaNodeMap.get(id)
  }

  getView(id: string): any {
    return this.runtimeViews.get(id)
  }
}

class MockImage {
  static created: MockImage[] = []
  src = ''
  onload: (() => void) | null = null
  onerror: (() => void) | null = null

  constructor() {
    MockImage.created.push(this)
  }
}

const rule = (property: string, patch: Partial<DataBindingRule> = {}): DataBindingRule => ({
  id: property,
  property,
  tagId: 't',
  enabled: true,
  valueType: 'text',
  ...patch,
})

const node = (component: string, patch: Partial<BoardNode> = {}): BoardNode => ({
  id: component,
  name: component,
  component,
  x: 30,
  y: 40,
  width: 160,
  height: 60,
  properties: { visible: true },
  ...patch,
})

const setup = (t: test.TestContext, nodes: BoardNode[]) => {
  t.mock.timers.enable({
    apis: ['Date', 'setInterval'],
    now: Date.parse('2026-12-19T00:00:00.000Z'),
  })
  const environment = installKonvaTestEnvironment()
  t.after(environment.restore)
  MockImage.created = []
  ;(globalThis as any).Image = MockImage
  t.after(() => Reflect.deleteProperty(globalThis, 'Image'))
  const runtime = new TestRuntime(environment.createContainer())
  t.after(() => runtime.destroy())
  runtime.loadDocument(createBoardDocument({ nodes }))
  environment.settleAnimationFrames()
  const push = (value: unknown, patch: Partial<TagSnapshot> = {}) => {
    runtime.pushSnapshots([{
      tagId: 't',
      value,
      quality: 'good',
      timestamp: new Date().toISOString(),
      sourceTimestamp: '',
      connectionState: 'connected',
      error: '',
      sequence: null,
      ...patch,
    }])
    environment.settleAnimationFrames()
  }
  return { runtime, environment, push }
}

test('text and image components expose their content as the first bindable property', () => {
  const first = (component: string) => getComponentDefinition(component)?.bindableProps?.[0]?.key
  assert.equal(first('arc-text'), 'text')
  assert.equal(first('arc-image'), 'url')
  assert.equal(first('arc-custom-image'), 'imageUrl')
})

test('bound text shows strings, numbers and booleans from every binding mode', (t) => {
  const { runtime, push } = setup(t, [
    node('arc-text', {
      children: [
        node('arc-text', { id: 'direct', dataBinding: [rule('text', { format: '{val} kW' })] }),
        node('arc-text', {
          id: 'map',
          dataBinding: [rule('text', { mode: 'map', valueMap: { 5: 500 }, fallbackValue: '未知' })],
        }),
        node('arc-text', {
          id: 'expression',
          dataBinding: [rule('text', { mode: 'expression', expression: '${t} * 2' })],
        }),
        node('arc-text', {
          id: 'boolean',
          dataBinding: [rule('text', { mode: 'expression', expression: '${t} > 3' })],
        }),
      ],
    }),
  ])
  const label = (id: string) => runtime.getNode(id).findOne('.label').text()
  push(5)
  assert.deepEqual(
    ['direct', 'map', 'expression', 'boolean'].map(label),
    ['5 kW', '500', '10', 'true'],
  )
  push(0)
  assert.deepEqual(
    ['direct', 'map', 'expression', 'boolean'].map(label),
    ['0 kW', '未知', '0', 'false'],
  )
})

test('missing values never repeat the format and blank fallbacks keep the design layout', (t) => {
  const { runtime, push } = setup(t, [
    node('arc-text', {
      text: '设计文本',
      dataBinding: [
        rule('text', { format: '{val} kW' }),
        rule('x', { valueType: 'number', fallbackValue: '' }),
        rule('width', { valueType: 'number', fallbackValue: '' }),
      ],
    }),
  ])
  const view = () => runtime.getView('arc-text')
  assert.equal(view().text, '设计文本')
  assert.equal(view().x, 30)
  assert.equal(view().width, 160)

  push(5)
  push(null)
  push('')
  push(null, { sequence: 2 })
  assert.equal(view().text, '--')
  assert.equal(view().x, 5)
})

test('bound text marks offline and bad data and recovers', (t) => {
  const { runtime, push } = setup(t, [
    node('arc-text', { fill: '#101010', dataBinding: [rule('text')] }),
  ])
  const fill = () => runtime.getNode('arc-text').findOne('.label').fill()
  const status = () => runtime.getNode('arc-text').findOne('.status').text()
  push('运行')
  assert.equal(fill(), '#101010')
  assert.equal(status(), '')

  push('运行', { quality: 'bad' })
  assert.equal(status(), '坏质量')
  assert.notEqual(fill(), '#101010')
  push('运行', { connectionState: 'disconnected' })
  assert.equal(status(), '离线')
  push('运行')
  assert.equal(status(), '')
  assert.equal(fill(), '#101010')
})

test('text without a matching state says so instead of going blank', (t) => {
  const { runtime, push } = setup(t, [
    node('arc-text', {
      text: '设计文本',
      dataBinding: [rule('text', { mode: 'map', valueMap: { 0: '停止', 1: '运行' } })],
    }),
  ])
  const read = (name: string) => runtime.getNode('arc-text').findOne(name).text()
  push(true)
  assert.deepEqual([read('.label'), read('.status')], ['运行', ''])
  push(2)
  assert.deepEqual([read('.label'), read('.status')], ['--', '无匹配'])
})

test('bound images switch by state and never keep the picture of another state', (t) => {
  const { runtime, push } = setup(t, [
    node('arc-image', {
      url: '/design.png',
      dataBinding: [rule('url', {
        mode: 'map',
        valueMap: { 0: '/stop.png', 1: '/run.png' },
        fallbackValue: '',
      })],
    }),
  ])
  const image = () => runtime.getNode('arc-image').image()
  const request = (src: string) => MockImage.created.filter((item) => item.src.startsWith(src)).at(-1)!
  push(1)
  const run = request('/run.png')
  run.onload?.()
  assert.equal(image(), run)

  push(0)
  const stop = request('/stop.png')
  stop.onerror?.()
  assert.notEqual(image(), run)
  const placeholder = request('data:image/svg+xml')
  placeholder.onload?.()
  assert.equal(image(), placeholder)

  // 较早请求的结果晚到时不能覆盖当前状态。
  push(1)
  const late = request('/run.png')
  push(9)
  late.onload?.()
  assert.notEqual(image(), late)
})

test('bound images are outlined while their data is not reliable', (t) => {
  const { runtime, push } = setup(t, [
    node('arc-custom-image', { dataBinding: [rule('imageUrl')] }),
    node('arc-image', { url: '/static.png' }),
  ])
  const stroke = (id: string) => Boolean(runtime.getNode(id).stroke())
  push('/run.png')
  assert.equal(stroke('arc-custom-image'), false)
  push('/run.png', { quality: 'bad' })
  assert.equal(stroke('arc-custom-image'), true)
  push('/run.png')
  assert.equal(stroke('arc-custom-image'), false)
  assert.equal(stroke('arc-image'), false)
})
