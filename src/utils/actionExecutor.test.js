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
