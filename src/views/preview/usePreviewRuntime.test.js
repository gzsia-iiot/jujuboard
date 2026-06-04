import test from 'node:test'
import assert from 'node:assert/strict'
import { createPreviewRuntime } from './usePreviewRuntime.js'

test('dispatchNodeTrigger opens target modal nodes for click events', async () => {
  const runtime = createPreviewRuntime()
  const node = {
    events: [
      {
        id: 'event-click-open',
        trigger: 'click',
        enabled: true,
        actionIds: ['action-open-modal'],
      },
    ],
    actions: [
      {
        id: 'action-open-modal',
        type: 'open-modal',
        enabled: true,
        targetNodeId: 'modal-node-1',
      },
    ],
  }

  const results = await runtime.dispatchNodeTrigger(node, 'click')

  assert.equal(results.length, 1)
  assert.equal(results[0].ok, true)
  assert.deepEqual(runtime.session.openModalNodeIds, ['modal-node-1'])
})

test('dispatchNodeTrigger delegates navigation actions', async () => {
  const navigatedScreens = []
  const runtime = createPreviewRuntime({
    navigateToScreen: (screenId) => {
      navigatedScreens.push(screenId)
    },
  })
  const node = {
    events: [
      {
        id: 'event-click-nav',
        trigger: 'click',
        enabled: true,
        actionIds: ['action-nav'],
      },
    ],
    actions: [
      {
        id: 'action-nav',
        type: 'navigate-screen',
        enabled: true,
        targetScreenId: 'screen-pump-detail',
      },
    ],
  }

  await runtime.dispatchNodeTrigger(node, 'click')

  assert.deepEqual(navigatedScreens, ['screen-pump-detail'])
})

test('dispatchNodeTrigger sends command actions through the gateway', async () => {
  const payloads = []
  const runtime = createPreviewRuntime({
    commandGateway: {
      execute: async (payload) => {
        payloads.push(payload)
        return { ok: true, message: 'sent' }
      },
    },
  })
  const node = {
    events: [
      {
        id: 'event-click-send',
        trigger: 'click',
        enabled: true,
        actionIds: ['action-send'],
      },
    ],
    actions: [
      {
        id: 'action-send',
        type: 'send-command',
        enabled: true,
        commandTopic: 'valve.close',
        commandPayload: { valveId: 'V-01' },
      },
    ],
  }

  const results = await runtime.dispatchNodeTrigger(node, 'click')

  assert.deepEqual(payloads, [{ topic: 'valve.close', payload: { valveId: 'V-01' } }])
  assert.deepEqual(results, [{ ok: true, message: 'sent' }])
})

test('reportCommandResult keeps recent command history entries', () => {
  const runtime = createPreviewRuntime()

  runtime.reportCommandResult({
    source: 'arc-button',
    topic: 'pump.start',
    tagId: 'pump.running',
    value: true,
    result: { ok: true, message: 'accepted' },
    timestamp: '2026-06-04T10:00:00.000Z',
  })

  assert.equal(runtime.session.commandResults.length, 1)
  assert.deepEqual(runtime.session.commandResults[0], {
    source: 'arc-button',
    topic: 'pump.start',
    tagId: 'pump.running',
    value: true,
    result: { ok: true, message: 'accepted' },
    timestamp: '2026-06-04T10:00:00.000Z',
  })
})
