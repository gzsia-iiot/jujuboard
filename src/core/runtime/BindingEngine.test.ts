import test from 'node:test'
import assert from 'node:assert/strict'

import type { BoardNode, DataBindingRule } from '../types.ts'
import { BindingEngine } from './BindingEngine.ts'
import { TagStore } from './TagStore.ts'

const rule = (property: string, tagId: string, valueType = 'number') =>
  ({ id: property, property, tagId, enabled: true, valueType }) as DataBindingRule

const setup = (dataBinding: DataBindingRule[], patch: Partial<BoardNode> = {}) => {
  const schema: BoardNode = {
    id: 'n',
    name: 'n',
    component: 'arc-tags',
    x: 0,
    y: 0,
    properties: { visible: true },
    dataBinding,
    ...patch,
  }
  const tags = new TagStore()
  const bindings = new BindingEngine(tags, (id) => (id === 'n' ? schema : undefined))
  bindings.load([{ schema, contextVars: { $dev: 'pump' } }])
  bindings.flush()
  const apply = (...snapshots: Parameters<TagStore['apply']>[0]) => {
    bindings.markTags(tags.apply(snapshots))
    return bindings.flush()
  }
  return { tags, bindings, apply }
}

test('rules of one node are merged and unrelated tags produce no update', () => {
  const { bindings, apply } = setup([rule('value', '${$dev}.speed'), rule('width', 'w')])
  assert.deepEqual(bindings.getTagIds(), ['pump.speed', 'w'])
  assert.deepEqual(apply({ tagId: 'other', value: 1 }), [])

  const updates = apply({ tagId: 'pump.speed', value: 5 }, { tagId: 'w', value: 120 })
  assert.equal(updates.length, 1)
  assert.deepEqual(updates[0].props.bindingValues, { value: 5 })
  assert.equal(updates[0].props.width, 120)
  assert.deepEqual(Object.keys(updates[0].props.bindingSnapshots as object), ['value', 'width'])
})

test('a new sample with the same value only refreshes the snapshot', () => {
  const { apply } = setup([rule('width', 'w')])
  const timestamp = new Date().toISOString()
  assert.equal(apply({ tagId: 'w', value: 120, timestamp, sequence: 1 })[0].outputChanged, true)

  const [repeated] = apply({ tagId: 'w', value: 120, timestamp, sequence: 2 })
  assert.equal(repeated.outputChanged, false)
  assert.equal('width' in repeated.props, false)
  assert.deepEqual(apply({ tagId: 'w', value: 120, timestamp, sequence: 2 }), [])
})

test('tags without data are only marked after the first data wait', () => {
  const { tags, bindings } = setup([rule('value', 't')])
  tags.setConnectionState('connected')
  bindings.markAll()
  assert.equal(bindings.flush()[0].outputChanged, false)
  bindings.endFirstDataWait()
  assert.equal(bindings.flush()[0].outputChanged, true)
})

test('a restored connection does not clear tags the source reported as offline', () => {
  const { tags } = setup([])
  tags.setConnectionState('connected')
  tags.apply([{ tagId: 'plc', value: 1, connectionState: 'offline' }, { tagId: 'ok', value: 1 }])
  for (const state of ['connected', 'disconnected', 'connected']) tags.setConnectionState(state)
  assert.deepEqual([tags.isReliable('plc'), tags.isReliable('ok')], [false, true])
  assert.equal(tags.isOffline('plc'), true)

  tags.apply([{ tagId: 'plc', value: 1 }])
  tags.setConnectionState('connected')
  assert.equal(tags.isReliable('plc'), true)
})

test('connection changes make existing tag values unreliable until a new sample arrives', () => {
  const { tags } = setup([])
  const sample = { tagId: 't', value: 1, timestamp: new Date().toISOString() }
  tags.apply([{ ...sample, connectionState: 'connected' }])
  assert.equal(tags.isReliable('t'), true)
  tags.setConnectionState('disconnected')
  assert.equal(tags.isReliable('t'), false)
  assert.equal(tags.getSnapshot('t')?.value, 1)
  assert.equal(tags.isReliable('missing'), false)
})
