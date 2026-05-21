import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createDefaultNodeAction,
  createDefaultNodeEvent,
  getNodeActionsByIds,
  getNodeEventsForTrigger,
  normalizeNodeActions,
  normalizeNodeEvents,
} from './runtimeEvents.js'

test('createDefaultNodeAction creates an enabled open-modal draft action', () => {
  assert.deepEqual(createDefaultNodeAction('action-open-modal-1'), {
    id: 'action-open-modal-1',
    type: 'open-modal',
    enabled: true,
    targetNodeId: '',
  })
})

test('createDefaultNodeEvent creates an enabled click draft event without bound actions', () => {
  assert.deepEqual(createDefaultNodeEvent('event-click-1'), {
    id: 'event-click-1',
    trigger: 'click',
    enabled: true,
    actionIds: [],
  })
})

test('normalizeNodeEvents keeps enabled events with normalized trigger and action ids', () => {
  const events = normalizeNodeEvents([
    {
      id: ' event-click ',
      trigger: ' click ',
      enabled: true,
      actionIds: [' action-open ', '', null],
    },
    {
      id: 'event-disabled',
      trigger: 'click',
      enabled: false,
      actionIds: ['action-disabled'],
    },
    {
      id: '',
      trigger: 'click',
      actionIds: ['missing-id'],
    },
  ])

  assert.deepEqual(events, [
    {
      id: 'event-click',
      trigger: 'click',
      enabled: true,
      actionIds: ['action-open'],
    },
    {
      id: 'event-disabled',
      trigger: 'click',
      enabled: false,
      actionIds: ['action-disabled'],
    },
  ])
})

test('getNodeEventsForTrigger returns only enabled events for the requested trigger', () => {
  const node = {
    events: [
      { id: 'event-click-a', trigger: 'click', enabled: true, actionIds: ['action-a'] },
      { id: 'event-click-b', trigger: 'click', enabled: false, actionIds: ['action-b'] },
      {
        id: 'event-screen-enter',
        trigger: 'screen-enter',
        enabled: true,
        actionIds: ['action-c'],
      },
    ],
  }

  assert.deepEqual(
    getNodeEventsForTrigger(node, 'click').map((item) => item.id),
    ['event-click-a'],
  )
})

test('getNodeActionsByIds resolves enabled actions in requested order', () => {
  const actions = normalizeNodeActions([
    { id: 'action-open', type: 'open-modal', enabled: true, targetNodeId: 'modal-1' },
    { id: 'action-disabled', type: 'navigate-screen', enabled: false, targetScreenId: 'screen-b' },
    { id: 'action-send', type: 'send-command', enabled: true, commandTopic: 'valve.close' },
  ])

  assert.deepEqual(
    getNodeActionsByIds(actions, ['action-send', 'action-disabled', 'missing']).map(
      (item) => item.id,
    ),
    ['action-send'],
  )
})
