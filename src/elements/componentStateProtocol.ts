import type { SnapshotVisualState } from './snapshotVisualState.ts'

export type CommandFeedbackState = 'idle' | 'sending' | 'awaiting' | 'success' | 'error'

const COMMAND_FEEDBACK_STATES = new Set<unknown>([
  'idle',
  'sending',
  'awaiting',
  'success',
  'error',
])

export const COMPONENT_DISPLAY_STATES = Object.freeze({
  NORMAL: 'normal',
  OFFLINE: 'offline',
  NO_DATA: 'no-data',
  BAD: 'bad',
  UNCERTAIN: 'uncertain',
  COMMAND_SENDING: 'command-sending',
  COMMAND_AWAITING: 'command-awaiting',
  COMMAND_SUCCESS: 'command-success',
  COMMAND_ERROR: 'command-error',
} as const)

export type ComponentDisplayState =
  (typeof COMPONENT_DISPLAY_STATES)[keyof typeof COMPONENT_DISPLAY_STATES]

/** offline、bad 和 uncertain 表示数据不可信，error 只表示命令失败。 */
export type ComponentTone =
  | 'normal'
  | 'offline'
  | 'bad'
  | 'uncertain'
  | 'error'
  | 'busy'
  | 'success'

export interface CommandFeedback {
  state: CommandFeedbackState
  message: string
  code: string
  ackId: string
  timestamp: string
}

/** 未规范化的命令反馈或网关答复，字段可能缺失或类型不符。 */
export type RawCommandFeedback = { [Key in keyof CommandFeedback]?: unknown }
type RawCommandResult = Omit<RawCommandFeedback, 'state'> & { ok?: unknown }

interface DisplayStateInput {
  visualState?: Partial<SnapshotVisualState> | null
  commandFeedback?: RawCommandFeedback | null
}

interface StatusTextOptions {
  fallbackText?: string
  sendingText?: string
  successText?: string
  errorText?: string
}

const normalizeString = (value: unknown, fallbackValue = ''): string => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

export const normalizeCommandFeedbackState = (value: unknown): CommandFeedbackState => {
  const normalizedValue = normalizeString(value, 'idle')
  return COMMAND_FEEDBACK_STATES.has(normalizedValue)
    ? (normalizedValue as CommandFeedbackState)
    : 'idle'
}

export const createCommandFeedback = (feedback: RawCommandFeedback = {}): CommandFeedback => {
  return {
    state: normalizeCommandFeedbackState(feedback.state),
    message: normalizeString(feedback.message),
    code: normalizeString(feedback.code),
    ackId: normalizeString(feedback.ackId),
    timestamp: normalizeString(feedback.timestamp),
  }
}

export const createCommandFeedbackFromResult = (
  result: RawCommandResult | null = {},
  {
    successMessage = '命令已发送',
    errorMessage = '命令发送失败',
  }: { successMessage?: string; errorMessage?: string } = {},
): CommandFeedback => {
  const ok = result?.ok === true

  return createCommandFeedback({
    state: ok ? 'success' : 'error',
    message: normalizeString(result?.message, ok ? successMessage : errorMessage),
    code: result?.code,
    ackId: result?.ackId,
    timestamp: result?.timestamp,
  })
}

export const isCommandFeedbackSending = (feedback: RawCommandFeedback | null = {}): boolean => {
  return normalizeCommandFeedbackState(feedback?.state) === 'sending'
}

export const resolveComponentDisplayState = ({
  visualState,
  commandFeedback,
}: DisplayStateInput = {}): ComponentDisplayState => {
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

  if (visualState?.isBadQuality || visualState?.isInvalidValue) {
    return COMPONENT_DISPLAY_STATES.BAD
  }

  if (visualState?.isNoData) {
    return COMPONENT_DISPLAY_STATES.NO_DATA
  }

  if (visualState?.isUncertainQuality) {
    return COMPONENT_DISPLAY_STATES.UNCERTAIN
  }

  if (commandState === 'awaiting') {
    return COMPONENT_DISPLAY_STATES.COMMAND_AWAITING
  }

  if (commandState === 'success') {
    return COMPONENT_DISPLAY_STATES.COMMAND_SUCCESS
  }

  return COMPONENT_DISPLAY_STATES.NORMAL
}

export const resolveComponentTone = (displayState: ComponentDisplayState): ComponentTone => {
  if (
    displayState === COMPONENT_DISPLAY_STATES.OFFLINE ||
    displayState === COMPONENT_DISPLAY_STATES.NO_DATA
  ) {
    return 'offline'
  }

  if (displayState === COMPONENT_DISPLAY_STATES.BAD) {
    return 'bad'
  }

  if (displayState === COMPONENT_DISPLAY_STATES.UNCERTAIN) {
    return 'uncertain'
  }

  if (displayState === COMPONENT_DISPLAY_STATES.COMMAND_ERROR) {
    return 'error'
  }

  if (
    displayState === COMPONENT_DISPLAY_STATES.COMMAND_SENDING ||
    displayState === COMPONENT_DISPLAY_STATES.COMMAND_AWAITING
  ) {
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
}: DisplayStateInput & StatusTextOptions = {}): string => {
  const commandState = normalizeCommandFeedbackState(commandFeedback?.state)
  const commandMessage = normalizeString(commandFeedback?.message)

  if (commandState === 'sending') {
    return sendingText
  }

  if (commandState === 'error') {
    return commandMessage || errorText || visualState?.statusLabel || fallbackText
  }

  // 数据异常优先于命令进度，避免提示盖住离线等状态。
  if (['awaiting', 'success'].includes(commandState) && visualState?.statusLabel) {
    return visualState.statusLabel
  }

  if (commandState === 'awaiting' || commandState === 'success') {
    return commandMessage || successText || visualState?.statusLabel || fallbackText
  }

  return visualState?.statusLabel || fallbackText
}

export const resolveCommandableDisplay = ({
  visualState,
  commandFeedback,
  statusTextOptions,
}: DisplayStateInput & { statusTextOptions?: StatusTextOptions } = {}) => {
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
