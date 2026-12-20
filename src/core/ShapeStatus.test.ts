import test from 'node:test'
import assert from 'node:assert/strict'

import { ABNORMAL_COLORS } from '../elements/statusColors.ts'
import { createBoardDocument } from '../utils/boardDocuments.ts'
import { EditorEngine } from './EditorEngine.ts'
import { RuntimeEngine } from './RuntimeEngine.ts'
import { getComponentDefinition } from './components/registry.ts'
import { installKonvaTestEnvironment } from './testing/konvaTestEnvironment.ts'
import type { BoardNode, DataBindingRule, TagSnapshot } from './types.ts'

class TestRuntime extends RuntimeEngine {
  getNode(id: string): any {
    return this.konvaNodeMap.get(id)
  }
}

const stateColor = (property = 'fill'): DataBindingRule => ({
  id: `b-${property}`,
  property,
  tagId: 't',
  enabled: true,
  valueType: 'color',
  mode: 'map',
  valueMap: { 0: '#888888', 1: '#00ff00' },
  fallbackValue: '#cccccc',
})

const node = (id: string, component: string, patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component,
  x: 0,
  y: 0,
  width: 100,
  height: 60,
  stroke: '#123456',
  strokeWidth: 2,
  properties: { visible: true },
  dataBinding: [stateColor()],
  ...patch,
})

const setup = (t: test.TestContext, nodes: BoardNode[]) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 1_000_000 })
  const environment = installKonvaTestEnvironment()
  let emitState = (_state: string) => {}
  const transport = {
    connect: async () => 'connected',
    disconnect: () => {},
    subscribe: async () => [],
    unsubscribe: () => {},
    onSnapshots: () => () => {},
    onConnectionStateChange: (listener: (state: string) => void) => {
      emitState = listener
      return () => {}
    },
    onError: () => () => {},
    onProblemChange: () => () => {},
    getSubscribedTagIds: () => [],
    getConnectionState: () => 'connected',
  }
  const runtime = new TestRuntime(environment.createContainer(), {}, { transport })
  t.after(() => {
    runtime.destroy()
    environment.settleAnimationFrames()
    environment.restore()
  })
  runtime.loadDocument(createBoardDocument({ nodes }))
  environment.settleAnimationFrames()
  return {
    runtime,
    push: (value: unknown, patch: Partial<TagSnapshot> = {}) => {
      runtime.pushSnapshots([
        {
          tagId: 't',
          value,
          quality: 'good',
          connectionState: 'connected',
          timestamp: new Date().toISOString(),
          ...patch,
        } as TagSnapshot,
      ])
      environment.settleAnimationFrames()
    },
    wait: (ms: number) => {
      t.mock.timers.tick(ms)
      environment.settleAnimationFrames()
    },
    setConnection: (state: string) => {
      emitState(state)
      environment.settleAnimationFrames()
    },
  }
}

const outline = (shape: any) => ({
  stroke: shape.stroke(),
  strokeWidth: shape.strokeWidth(),
  dashed: (shape.dash() ?? []).length > 0,
})
const NORMAL = { stroke: '#123456', strokeWidth: 2, dashed: false }

test('filled shapes keep the last state color and get a dashed outline', (t) => {
  const ids = ['konva-rect', 'konva-circle', 'konva-star']
  const { runtime, push, setConnection } = setup(t, ids.map((id) => node(id, id)))
  for (const id of ids) {
    const shape = runtime.getNode(id)
    push(1)
    assert.deepEqual(outline(shape), NORMAL, id)

    setConnection('disconnected')
    assert.equal(shape.fill(), '#00ff00')
    assert.equal(outline(shape).dashed, true)
    assert.notEqual(outline(shape).stroke, '#123456')
    const offlineStroke = outline(shape).stroke

    setConnection('connected')
    push(1)
    assert.deepEqual(outline(shape), NORMAL, id)

    push(1, { quality: 'bad' })
    assert.equal(shape.fill(), '#cccccc')
    assert.equal(outline(shape).dashed, true)
    assert.notEqual(outline(shape).stroke, offlineStroke)

    push(null)
    assert.equal(outline(shape).dashed, true)
    push(0)
    assert.equal(shape.fill(), '#888888')
    assert.deepEqual(outline(shape), NORMAL, id)
  }
})

test('every component shows the same color for the same problem', (t) => {
  const value = (property: string): Partial<BoardNode> => ({
    dataBinding: [{ ...stateColor(property), mode: 'direct', valueType: 'boolean' }],
  })
  const dark = { backgroundFill: '#0f172a', fill: '#ffffff' }
  const { runtime, push } = setup(t, [
    node('shape', 'konva-rect'),
    node('pipe', 'arc-pipeline', value('flowEnabled')),
    node('wire', 'arc-wire', value('energized')),
    node('fan', 'arc-fan', value('running')),
    node('light', 'arc-status-light', value('value')),
    node('button', 'arc-button', { ...value('value'), ...dark }),
    node('tag', 'arc-tags', { ...value('value'), ...dark }),
    node('lightTag', 'arc-tags', value('value')),
    node('text', 'arc-text', { ...value('text'), ...dark }),
  ])
  const part = (id: string, name: string) => runtime.getNode(id).findOne(name)
  const expectTone = ({ mark, onDark, onLight }: (typeof ABNORMAL_COLORS)['bad']) => {
    assert.deepEqual(
      {
        shape: runtime.getNode('shape').stroke(),
        pipe: part('pipe', '.flow-line').stroke(),
        wire: part('wire', '.line').stroke(),
        fan: part('fan', '.moving-part').fill(),
        light: part('light', '.lamp').fill(),
        button: part('button', '.background').stroke(),
        tag: part('tag', '.background').stroke(),
      },
      { shape: mark, pipe: mark, wire: mark, fan: mark, light: mark, button: mark, tag: mark },
    )
    for (const id of ['button', 'tag', 'text']) assert.equal(part(id, '.status').fill(), onDark, id)
    assert.equal(part('lightTag', '.label').fill(), onLight)
    for (const id of ['button', 'tag']) assert.equal(part(id, '.background').fill(), '#0f172a', id)
  }
  push(1, { quality: 'bad' })
  expectTone(ABNORMAL_COLORS.bad)
  push(1, { quality: 'uncertain' })
  expectTone(ABNORMAL_COLORS.uncertain)
  push(null)
  expectTone(ABNORMAL_COLORS.offline)
  push(1, { connectionState: 'disconnected' })
  expectTone(ABNORMAL_COLORS.offline)
})

test('unmatched values show the design color and a mark', (t) => {
  const patch = { fill: '#336699' }
  const { runtime, push } = setup(t, [
    node('map', 'konva-rect', {
      ...patch,
      dataBinding: [{ ...stateColor(), fallbackValue: '' }],
    }),
    node('range', 'konva-rect', {
      ...patch,
      dataBinding: [
        { ...stateColor(), mode: 'range', ranges: [{ max: 2, value: '#00ff00' }], fallbackValue: '' },
      ],
    }),
    node('fallback', 'konva-rect', patch),
  ])
  const state = (id: string) => {
    const shape = runtime.getNode(id)
    return [shape.fill(), outline(shape).dashed]
  }
  // 还没有数据时也不能变成空颜色。
  assert.deepEqual(state('map'), ['#336699', false])
  push(true)
  assert.deepEqual(state('map'), ['#00ff00', false])
  push(9)
  assert.deepEqual(state('map'), ['#336699', true])
  assert.deepEqual(state('range'), ['#336699', true])
  assert.deepEqual(state('fallback'), ['#cccccc', false])
  push(0)
  assert.deepEqual(state('map'), ['#888888', false])
  push(null)
  assert.deepEqual(state('map'), ['#336699', true])
})

test('a mapped size is a number and a wrong output is marked', (t) => {
  const { runtime, push } = setup(t, [
    node('rect', 'konva-rect', {
      dataBinding: [{
        ...stateColor('width'),
        valueType: 'number',
        valueMap: { 0: '200', 1: 'abc' },
        fallbackValue: '',
      }],
    }),
  ])
  const shape = runtime.getNode('rect')
  push(0)
  assert.equal(shape.width(), 200)
  assert.deepEqual(outline(shape), NORMAL)
  push(1)
  assert.equal(shape.width(), 200)
  assert.equal(outline(shape).dashed, true)
})

test('a value that does not change stays normal', (t) => {
  const { runtime, push, wait } = setup(t, [node('rect', 'konva-rect')])
  push(1)
  wait(3_600_000)
  assert.deepEqual(outline(runtime.getNode('rect')), NORMAL)
})

test('a bound stroke is hidden by the mark and returns with the latest value', (t) => {
  const { runtime, push } = setup(t, [
    node('rect', 'konva-rect', { dataBinding: [stateColor('stroke')] }),
  ])
  const shape = runtime.getNode('rect')
  push(1)
  push(1, { quality: 'bad' })
  assert.notEqual(shape.stroke(), '#00ff00')
  push(0)
  assert.deepEqual(outline(shape), { ...NORMAL, stroke: '#888888' })
})

test('shapes without an outline return to having none', (t) => {
  const { runtime, push } = setup(t, [
    node('rect', 'konva-rect', { stroke: undefined, strokeWidth: undefined }),
  ])
  push(1, { quality: 'bad' })
  push(1)
  assert.deepEqual(outline(runtime.getNode('rect')), {
    stroke: 'transparent',
    strokeWidth: 0,
    dashed: false,
  })
})

test('lines keep their state color and become dashed', (t) => {
  const ids = ['arc-line', 'arc-arrow']
  const { runtime, push, setConnection } = setup(
    t,
    ids.map((id) => node(id, id, { strokeWidth: 8, dataBinding: [stateColor('stroke')] })),
  )
  for (const id of ids) {
    const root = runtime.getNode(id)
    const line = root.findOne?.('.line') ?? root
    push(1)
    assert.equal(outline(line).dashed, false)
    setConnection('disconnected')
    assert.deepEqual(outline(line), { stroke: '#00ff00', strokeWidth: 8, dashed: true }, id)
    assert.ok(line.dash()[1] > line.strokeWidth())
    setConnection('connected')
    push(0)
    assert.deepEqual(outline(line), { stroke: '#888888', strokeWidth: 8, dashed: false }, id)
  }
})

test('pipelines recolor the flow without changing the pipe color', (t) => {
  const { runtime, push } = setup(t, [
    node('pipe', 'arc-pipeline', {
      flowColor: '#38bdf8',
      dataBinding: [{ ...stateColor('flowEnabled'), mode: 'direct', valueType: 'boolean' }],
    }),
  ])
  const colors = () =>
    ['.line', '.flow-line'].map((name) => runtime.getNode('pipe').findOne(name).stroke())
  push(1)
  assert.deepEqual(colors(), ['#123456', '#38bdf8'])
  push(1, { quality: 'bad' })
  assert.equal(colors()[0], '#123456')
  assert.notEqual(colors()[1], '#38bdf8')
  push(1)
  assert.deepEqual(colors(), ['#123456', '#38bdf8'])
})

test('editing shapes is not affected by the runtime mark', (t) => {
  const environment = installKonvaTestEnvironment()
  class TestEditor extends EditorEngine {
    getNode(id: string): any {
      return this.konvaNodeMap.get(id)
    }
  }
  const editor = new TestEditor(environment.createContainer())
  t.after(() => {
    editor.destroy()
    environment.settleAnimationFrames()
    environment.restore()
  })
  editor.loadDocument(createBoardDocument({ nodes: [node('rect', 'konva-rect')] }))
  editor.updateNodeProps('rect', { stroke: '#abcdef', strokeWidth: 5 })
  assert.deepEqual(outline(editor.getNode('rect')), {
    stroke: '#abcdef',
    strokeWidth: 5,
    dashed: false,
  })
})

test('tags that never reported are marked after the first data had time to arrive', (t) => {
  const { runtime, push, wait, setConnection } = setup(t, [
    node('rect', 'konva-rect', { fill: '#00ff00' }),
    node('line', 'arc-line', { dataBinding: [stateColor('stroke')] }),
    node('light', 'arc-status-light', {
      dataBinding: [{ ...stateColor('value'), mode: 'direct', valueType: 'boolean' }],
    }),
  ])
  const isMarked = () => outline(runtime.getNode('rect')).dashed
  const getLightStatus = () => runtime.getNode('light').findOne('.status').text()

  setConnection('connected')
  wait(4_000)
  assert.equal(isMarked(), false)
  wait(2_000)
  assert.equal(isMarked(), true)
  assert.equal(outline(runtime.getNode('line').findOne('.line')).dashed, true)
  assert.equal(getLightStatus(), '无数据')

  setConnection('disconnected')
  assert.equal(getLightStatus(), '离线')
  setConnection('connected')
  push(1)
  assert.equal(isMarked(), false)
  assert.doesNotMatch(getLightStatus(), /无数据|离线/)
})

test('previewing without a data source does not mark any shape', (t) => {
  const { runtime, wait, setConnection } = setup(t, [node('rect', 'konva-rect')])
  wait(60_000)
  assert.deepEqual(outline(runtime.getNode('rect')), NORMAL)
  setConnection('disabled')
  wait(60_000)
  assert.deepEqual(outline(runtime.getNode('rect')), NORMAL)
})

test('opening another screen restarts the wait for first data', (t) => {
  const { runtime, wait, setConnection } = setup(t, [node('rect', 'konva-rect')])
  setConnection('connected')
  wait(10_000)
  assert.equal(outline(runtime.getNode('rect')).dashed, true)
  runtime.loadDocument(createBoardDocument({ nodes: [node('next', 'konva-rect')] }))
  wait(2_000)
  assert.deepEqual(outline(runtime.getNode('next')), NORMAL)
  wait(5_000)
  assert.equal(outline(runtime.getNode('next')).dashed, true)
})

test('one missing tag marks an expression that also uses a reporting tag', (t) => {
  const { runtime, push, wait, setConnection } = setup(t, [
    node('rect', 'konva-rect', {
      dataBinding: [
        { ...stateColor(), mode: 'expression', expression: "${t} + ${typo} > 0 ? '#00ff00' : '#888888'" },
      ],
    }),
  ])
  setConnection('connected')
  push(1)
  wait(6_000)
  assert.equal(outline(runtime.getNode('rect')).dashed, true)
})

test('bindings without a tag and new pipelines are not marked', (t) => {
  const pipeline = getComponentDefinition('arc-pipeline')!.elements![0]!
  assert.equal(pipeline.props.dataBinding, undefined)
  const { runtime, wait, setConnection } = setup(t, [
    node('rect', 'konva-rect', { dataBinding: [{ ...stateColor(), tagId: '' }] }),
    node('pipe', 'arc-pipeline', { flowColor: '#38bdf8', dataBinding: undefined }),
  ])
  setConnection('connected')
  wait(60_000)
  assert.deepEqual(outline(runtime.getNode('rect')), NORMAL)
  assert.equal(runtime.getNode('pipe').findOne('.flow-line').stroke(), '#38bdf8')
})
