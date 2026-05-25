import test from 'node:test'
import assert from 'node:assert/strict'

import { RestoreNodesCommand, UpdateNodesCommand } from './NodeCommands.js'

const createNodeManager = (initialNodes = []) => {
  const nodes = [...initialNodes]

  return {
    nodes,
    restoreNode(nodeData, index = nodes.length) {
      const safeIndex = Math.max(0, Math.min(index, nodes.length))
      nodes.splice(safeIndex, 0, nodeData)
      return nodeData
    },
    removeNode(nodeId) {
      const index = nodes.findIndex((node) => node.id === nodeId)
      return index > -1 ? nodes.splice(index, 1)[0] : null
    },
    getNode(nodeId) {
      return nodes.find((node) => node.id === nodeId) ?? null
    },
    updateNode(nodeId, newProps) {
      const node = nodes.find((item) => item.id === nodeId)
      if (!node) return null

      Object.assign(node, newProps)
      return node
    },
  }
}

test('RestoreNodesCommand restores all nodes and can undo in one step', () => {
  const nodeManager = createNodeManager([])
  const command = new RestoreNodesCommand(nodeManager, [
    { id: 'node-1', x: 10, y: 20 },
    { id: 'node-2', x: 30, y: 40 },
  ])

  command.execute()

  assert.deepEqual(
    nodeManager.nodes.map((node) => node.id),
    ['node-1', 'node-2'],
  )

  command.undo()

  assert.equal(nodeManager.nodes.length, 0)
})

test('UpdateNodesCommand updates multiple nodes and restores previous values on undo', () => {
  const nodeManager = createNodeManager([
    { id: 'node-1', locked: false, groupId: undefined },
    { id: 'node-2', locked: false, groupId: undefined },
  ])

  const command = new UpdateNodesCommand(nodeManager, [
    { id: 'node-1', newProps: { locked: true, groupId: 'group-1' } },
    { id: 'node-2', newProps: { locked: true, groupId: 'group-1' } },
  ])

  command.execute()

  assert.deepEqual(nodeManager.nodes, [
    { id: 'node-1', locked: true, groupId: 'group-1' },
    { id: 'node-2', locked: true, groupId: 'group-1' },
  ])

  command.undo()

  assert.deepEqual(nodeManager.nodes, [
    { id: 'node-1', locked: false, groupId: undefined },
    { id: 'node-2', locked: false, groupId: undefined },
  ])
})

test('UpdateNodesCommand restores nested property objects after batch visibility changes', () => {
  const nodeManager = createNodeManager([
    { id: 'node-1', properties: { visible: true, locked: false } },
    { id: 'node-2', properties: { visible: true, locked: false } },
  ])

  const command = new UpdateNodesCommand(nodeManager, [
    { id: 'node-1', newProps: { properties: { visible: false } } },
    { id: 'node-2', newProps: { properties: { visible: false } } },
  ])

  command.execute()

  assert.deepEqual(nodeManager.nodes, [
    { id: 'node-1', properties: { visible: false } },
    { id: 'node-2', properties: { visible: false } },
  ])

  command.undo()

  assert.deepEqual(nodeManager.nodes, [
    { id: 'node-1', properties: { visible: true, locked: false } },
    { id: 'node-2', properties: { visible: true, locked: false } },
  ])
})
