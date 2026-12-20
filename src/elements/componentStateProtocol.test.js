import test from 'node:test'
import assert from 'node:assert/strict'

import {
  COMPONENT_DISPLAY_STATES,
  createCommandFeedbackFromResult,
  isCommandFeedbackSending,
  resolveCommandableDisplay,
  resolveComponentDisplayState,
  resolveComponentStatusText,
} from './componentStateProtocol.ts'
import { resolveSnapshotVisualState } from './snapshotVisualState.ts'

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
      statusLabel: '离线',
      isOffline: true,
    },
    commandFeedback: {
      state: 'idle',
      message: '',
    },
  })

  assert.equal(display.displayState, COMPONENT_DISPLAY_STATES.OFFLINE)
  assert.equal(display.tone, 'offline')
  assert.equal(display.statusText, '离线')
})

test('isCommandFeedbackSending only returns true for sending state', () => {
  assert.equal(isCommandFeedbackSending({ state: 'sending' }), true)
  assert.equal(isCommandFeedbackSending({ state: 'success' }), false)
})

test('a successful command message does not hide abnormal data status', () => {
  assert.equal(
    resolveComponentStatusText({
      visualState: { isOffline: true, statusLabel: '离线' },
      commandFeedback: { state: 'success', message: '命令已发送' },
    }),
    '离线',
  )
})

test('awaiting readback is shown as progress but never hides abnormal data', () => {
  const commandFeedback = { state: 'awaiting', message: '已接受，等待回读' }
  const normal = resolveCommandableDisplay({ visualState: {}, commandFeedback })
  assert.equal(normal.tone, 'busy')
  assert.equal(normal.statusText, '已接受，等待回读')

  const offline = resolveCommandableDisplay({
    visualState: { isOffline: true, statusLabel: '离线' },
    commandFeedback,
  })
  assert.equal(offline.tone, 'offline')
  assert.equal(offline.statusText, '离线')
})

test('each data problem has its own tone and only failed commands are errors', () => {
  const getTone = (snapshot, commandFeedback) =>
    resolveCommandableDisplay({
      visualState: resolveSnapshotVisualState({ snapshot }),
      commandFeedback,
    }).tone
  const good = { connectionState: 'connected', quality: 'good', value: 1 }
  assert.equal(getTone(good), 'normal')
  assert.equal(getTone({ ...good, connectionState: 'disconnected', quality: 'bad' }), 'offline')
  assert.equal(getTone({ ...good, value: null }), 'offline')
  assert.equal(getTone({ ...good, quality: 'bad', value: null }), 'bad')
  assert.equal(getTone({ ...good, valueIssue: '无效值' }), 'bad')
  assert.equal(getTone({ ...good, quality: 'uncertain' }), 'uncertain')
  assert.equal(getTone(good, { state: 'error', message: '超时' }), 'error')
})
