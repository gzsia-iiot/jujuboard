import test from 'node:test'
import assert from 'node:assert/strict'

import type { BoardNode } from '../../../core/types.ts'
import { buildBatchUpdates } from './batchUpdates.ts'

const node = (id: string, patch: Partial<BoardNode> = {}): BoardNode => ({
  id,
  name: id,
  component: 'konva-rect',
  x: 0,
  y: 0,
  properties: { visible: true },
  ...patch,
})

test('batch edits are written to nodes that still use the default value', () => {
  assert.deepEqual(buildBatchUpdates([node('a'), node('b', { rotation: 5 })], 'rotation', 30), [
    { id: 'a', newProps: { rotation: 30 } },
    { id: 'b', newProps: { rotation: 30 } },
  ])
  assert.deepEqual(buildBatchUpdates([node('a')], 'properties.visible', false), [
    { id: 'a', newProps: { properties: { visible: false } } },
  ])
})

test('changing the position of a selection moves every node by the same distance', () => {
  const nodes = [node('a', { x: 100 }), node('b', { x: 250 })]
  const bounds = { x: 100, y: 0 }
  assert.deepEqual(buildBatchUpdates(nodes, 'x', 130, bounds), [
    { id: 'a', newProps: { x: 130 } },
    { id: 'b', newProps: { x: 280 } },
  ])
  // 预览后选区已经在新位置，提交时仍要得到各图元的坐标，否则无法撤销。
  assert.deepEqual(buildBatchUpdates(nodes, 'x', 100, bounds), [
    { id: 'a', newProps: { x: 100 } },
    { id: 'b', newProps: { x: 250 } },
  ])
  assert.deepEqual(buildBatchUpdates(nodes, 'x', 'abc', bounds), [])
})
