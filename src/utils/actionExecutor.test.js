import test from 'node:test'
import assert from 'node:assert/strict'
import { createActionExecutor } from './actionExecutor.js'

test('open-modal action opens the target modal node in runtime state', async () => {
  const openedNodeIds = []
  const executor = createActionExecutor({
    openModal: (nodeId) => {
      openedNodeIds.push(nodeId)
    },
    navigateToScreen: () => {},
    commandGateway: {
      execute: async () => ({ ok: true }),
    },
  })

  const result = await executor.execute({
    id: 'action-open-modal',
    type: 'open-modal',
    targetNodeId: 'modal-node-1',
  })

  assert.equal(result.ok, true)
  assert.deepEqual(openedNodeIds, ['modal-node-1'])
})

test('navigate-screen action delegates screen navigation', async () => {
  const navigatedScreens = []
  const executor = createActionExecutor({
    openModal: () => {},
    navigateToScreen: (screenId) => {
      navigatedScreens.push(screenId)
    },
    commandGateway: {
      execute: async () => ({ ok: true }),
    },
  })

  const result = await executor.execute({
    id: 'action-navigate',
    type: 'navigate-screen',
    targetScreenId: 'screen-detail-01',
  })

  assert.equal(result.ok, true)
  assert.deepEqual(navigatedScreens, ['screen-detail-01'])
})

test('send-command action delegates to command gateway and returns the gateway result', async () => {
  const payloads = []
  const executor = createActionExecutor({
    openModal: () => {},
    navigateToScreen: () => {},
    commandGateway: {
      execute: async (payload) => {
        payloads.push(payload)
        return { ok: true, message: 'command accepted' }
      },
    },
  })

  const result = await executor.execute({
    id: 'action-send-command',
    type: 'send-command',
    commandTopic: 'valve.close',
    commandPayload: { valveId: 'V-101', state: 'close' },
  })

  assert.deepEqual(payloads, [
    {
      topic: 'valve.close',
      payload: { valveId: 'V-101', state: 'close' },
    },
  ])
  assert.deepEqual(result, { ok: true, message: 'command accepted' })
})

test('control-pipeline action updates the target pipeline flowEnabled property', async () => {
  const mutations = []
  const executor = createActionExecutor({
    openModal: () => {},
    navigateToScreen: () => {},
    updateNodeProperty: (nodeId, property, value) => {
      mutations.push({ nodeId, property, value })
      return { ok: true }
    },
    commandGateway: {
      execute: async () => ({ ok: true }),
    },
  })

  const startResult = await executor.execute({
    id: 'action-start-flow',
    type: 'control-pipeline',
    targetNodeId: 'pipeline-1',
    flowEnabled: true,
  })

  assert.equal(startResult.ok, true)
  assert.deepEqual(mutations, [{ nodeId: 'pipeline-1', property: 'flowEnabled', value: true }])

  const stopResult = await executor.execute({
    id: 'action-stop-flow',
    type: 'control-pipeline',
    targetNodeId: 'pipeline-1',
    flowEnabled: false,
  })

  assert.equal(stopResult.ok, true)
  assert.deepEqual(mutations[mutations.length - 1], {
    nodeId: 'pipeline-1',
    property: 'flowEnabled',
    value: false,
  })
})

test('control-pipeline action fails when target node id is missing', async () => {
  const executor = createActionExecutor({
    openModal: () => {},
    navigateToScreen: () => {},
    updateNodeProperty: () => ({ ok: true }),
    commandGateway: {
      execute: async () => ({ ok: true }),
    },
  })

  const result = await executor.execute({
    id: 'action-missing-target',
    type: 'control-pipeline',
  })

  assert.equal(result.ok, false)
  assert.match(result.message, /missing target pipeline node id/)
})

test('executeMany runs actions in order and keeps successful results', async () => {
  const calls = []
  const executor = createActionExecutor({
    openModal: (nodeId) => calls.push(`modal:${nodeId}`),
    navigateToScreen: (screenId) => calls.push(`screen:${screenId}`),
    commandGateway: {
      execute: async (payload) => {
        calls.push(`command:${payload.topic}`)
        return { ok: true }
      },
    },
  })

  const results = await executor.executeMany([
    { id: 'a', type: 'open-modal', targetNodeId: 'modal-a' },
    { id: 'b', type: 'navigate-screen', targetScreenId: 'screen-b' },
    { id: 'c', type: 'send-command', commandTopic: 'pump.start', commandPayload: {} },
  ])

  assert.deepEqual(calls, ['modal:modal-a', 'screen:screen-b', 'command:pump.start'])
  assert.equal(results.length, 3)
  assert.ok(results.every((item) => item.ok))
})
