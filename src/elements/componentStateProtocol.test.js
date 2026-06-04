import test from 'node:test'
import assert from 'node:assert/strict'

import {
  COMPONENT_DISPLAY_STATES,
  createCommandFeedbackFromResult,
  isCommandFeedbackSending,
  resolveCommandableDisplay,
  resolveComponentDisplayState,
} from './componentStateProtocol.js'

test('resolveComponentDisplayState prioritizes command sending state', () => {
  const displayState = resolveComponentDisplayState({
    visualState: {
      isOffline: true,
    },
    commandFeedback: {
      state: 'sending',
    },
  })

  assert.equal(displayState, COMPONENT_DISPLAY_STATES.COMMAND_SENDING)
})

test('createCommandFeedbackFromResult normalizes gateway result payload', () => {
  const feedback = createCommandFeedbackFromResult({
    ok: false,
    message: 'command rejected',
    code: 'http-400',
    ackId: 'ack-1',
    timestamp: '2026-06-04T08:00:00.000Z',
  })

  assert.deepEqual(feedback, {
    state: 'error',
    message: 'command rejected',
    code: 'http-400',
    ackId: 'ack-1',
    timestamp: '2026-06-04T08:00:00.000Z',
  })
})

test('resolveCommandableDisplay provides tone and status text from protocol', () => {
  const display = resolveCommandableDisplay({
    visualState: {
      statusText: '离线 · 15:32:00',
      isOffline: true,
    },
    commandFeedback: {
      state: 'idle',
      message: '',
    },
  })

  assert.equal(display.displayState, COMPONENT_DISPLAY_STATES.OFFLINE)
  assert.equal(display.tone, 'offline')
  assert.equal(display.statusText, '离线 · 15:32:00')
})

test('isCommandFeedbackSending only returns true for sending state', () => {
  assert.equal(isCommandFeedbackSending({ state: 'sending' }), true)
  assert.equal(isCommandFeedbackSending({ state: 'success' }), false)
})
