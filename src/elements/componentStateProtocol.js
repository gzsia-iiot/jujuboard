const COMMAND_FEEDBACK_STATES = new Set(['idle', 'sending', 'success', 'error'])

export const COMPONENT_DISPLAY_STATES = Object.freeze({
  NORMAL: 'normal',
  OFFLINE: 'offline',
  ERROR: 'error',
  STALE: 'stale',
  COMMAND_SENDING: 'command-sending',
  COMMAND_SUCCESS: 'command-success',
  COMMAND_ERROR: 'command-error',
})

const normalizeString = (value, fallbackValue = '') => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

export const normalizeCommandFeedbackState = (value) => {
  const normalizedValue = normalizeString(value, 'idle')
  return COMMAND_FEEDBACK_STATES.has(normalizedValue) ? normalizedValue : 'idle'
}

export const createCommandFeedback = (feedback = {}) => {
  return {
    state: normalizeCommandFeedbackState(feedback.state),
    message: normalizeString(feedback.message),
    code: normalizeString(feedback.code),
    ackId: normalizeString(feedback.ackId),
    timestamp: normalizeString(feedback.timestamp),
  }
}

export const createCommandFeedbackFromResult = (
  result = {},
  { successMessage = '命令已发送', errorMessage = '命令发送失败' } = {},
) => {
  const ok = result?.ok === true

  return createCommandFeedback({
    state: ok ? 'success' : 'error',
    message: normalizeString(result?.message, ok ? successMessage : errorMessage),
    code: result?.code,
    ackId: result?.ackId,
    timestamp: result?.timestamp,
  })
}

export const isCommandFeedbackSending = (feedback = {}) => {
  return normalizeCommandFeedbackState(feedback?.state) === 'sending'
}

export const resolveComponentDisplayState = ({ visualState, commandFeedback } = {}) => {
  const commandState = normalizeCommandFeedbackState(commandFeedback?.state)

  if (commandState === 'sending') {
    return COMPONENT_DISPLAY_STATES.COMMAND_SENDING
  }

  if (commandState === 'error') {
    return COMPONENT_DISPLAY_STATES.COMMAND_ERROR
  }

  if (visualState?.isOffline) {
    return COMPONENT_DISPLAY_STATES.OFFLINE
  }

  if (visualState?.isBadQuality || visualState?.isUncertainQuality) {
    return COMPONENT_DISPLAY_STATES.ERROR
  }

  if (visualState?.isStale) {
    return COMPONENT_DISPLAY_STATES.STALE
  }

  if (commandState === 'success') {
    return COMPONENT_DISPLAY_STATES.COMMAND_SUCCESS
  }

  return COMPONENT_DISPLAY_STATES.NORMAL
}

export const resolveComponentTone = (displayState) => {
  if (displayState === COMPONENT_DISPLAY_STATES.OFFLINE) {
    return 'offline'
  }

  if (
    displayState === COMPONENT_DISPLAY_STATES.ERROR ||
    displayState === COMPONENT_DISPLAY_STATES.COMMAND_ERROR
  ) {
    return 'error'
  }

  if (displayState === COMPONENT_DISPLAY_STATES.STALE) {
    return 'warning'
  }

  if (displayState === COMPONENT_DISPLAY_STATES.COMMAND_SENDING) {
    return 'busy'
  }

  if (displayState === COMPONENT_DISPLAY_STATES.COMMAND_SUCCESS) {
    return 'success'
  }

  return 'normal'
}

export const resolveComponentStatusText = ({
  visualState,
  commandFeedback,
  fallbackText = '',
  sendingText = '执行中...',
  successText = '',
  errorText = '',
} = {}) => {
  const commandState = normalizeCommandFeedbackState(commandFeedback?.state)
  const commandMessage = normalizeString(commandFeedback?.message)

  if (commandState === 'sending') {
    return sendingText
  }

  if (commandState === 'error') {
    return commandMessage || errorText || visualState?.statusText || fallbackText
  }

  if (commandState === 'success') {
    return commandMessage || successText || visualState?.statusText || fallbackText
  }

  return visualState?.statusText || fallbackText
}

export const resolveCommandableDisplay = ({
  visualState,
  commandFeedback,
  statusTextOptions,
} = {}) => {
  const displayState = resolveComponentDisplayState({ visualState, commandFeedback })

  return {
    displayState,
    tone: resolveComponentTone(displayState),
    statusText: resolveComponentStatusText({
      visualState,
      commandFeedback,
      ...(statusTextOptions ?? {}),
    }),
  }
}
