import { resolveSnapshotVisualState } from '../../elements/snapshotVisualState.ts'
import {
  createCommandFeedback,
  createCommandFeedbackFromResult,
} from '../../elements/componentStateProtocol.ts'
import type { CommandFeedback, RawCommandFeedback } from '../../elements/componentStateProtocol.ts'
import { parseBooleanValue } from '../../utils/booleanValue.ts'
import { isUnresolvedVariable, resolveBindingVariables } from '../bindings/BindingCompiler.ts'
import type {
  ActionResult,
  CommandConfirmRequest,
  CommandGateway,
  CommandReadback,
} from '../types.ts'
import { adjustValue } from './nodeCommands.ts'
import type { NodeCommand } from './nodeCommands.ts'
import type { TagStore } from './TagStore.ts'

export const READBACK_TIMEOUT_MS = 10000
/** 后端不区分主题，所有命令都是写入 Tag。 */
export const COMMAND_TOPIC = 'tag.write'
export const SUCCESS_FEEDBACK_MS = 5000

const resolvePayloadVariables = (value: unknown, contextVars: Record<string, string>): unknown => {
  if (typeof value === 'string') return resolveBindingVariables(value, contextVars)
  if (Array.isArray(value)) return value.map((item) => resolvePayloadVariables(item, contextVars))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, resolvePayloadVariables(item, contextVars)]),
    )
  }
  return value
}

export interface CommandContext {
  nodeId: string
  nodeName: string
  contextVars: Record<string, string>
  waitReadback: boolean
}

export interface CommandServiceOptions {
  tags: TagStore
  gateway: CommandGateway | null
  getScreenId: () => string
  confirm?: (request: CommandConfirmRequest) => boolean | Promise<boolean>
  onFeedback: (nodeId: string, feedback: CommandFeedback) => void
  onResult?: (command: NodeCommand, result: ActionResult) => void
  onReadback?: (readback: CommandReadback) => void
}

interface PendingReadback {
  key: string
  session: number
  command: NodeCommand
  context: CommandContext
  /** 网关已答复，可以给出结论。 */
  answered: boolean
  /** 等待网关答复期间已出现目标值，用于不漏掉很快复位的信号。 */
  matched: boolean
  timer: ReturnType<typeof setTimeout> | null
}

export const isReadbackMatch = (actual: unknown, expected: unknown) => {
  if (actual === null || actual === undefined || actual === '') return false
  if (typeof expected === 'boolean') return parseBooleanValue(actual) === expected
  if (typeof expected === 'number') {
    // 设备常用单精度浮点，80.1 会回读成 80.0999985。
    const precision = Math.max(1e-6, Math.abs(expected) * 1e-6)
    return Math.abs(Number(actual) - expected) <= precision
  }
  return String(actual) === String(expected)
}

const isWritable = (value: unknown) =>
  value !== '' && ['boolean', 'number', 'string'].includes(typeof value)

/**
 * 命令生命周期：确认 → 下发 → 等待回读 → 已确认或超时。
 * 网关接受不代表设备已执行，只有数据源回读到目标值才算成功。
 */
export class CommandService {
  private readonly options: CommandServiceOptions
  private pending = new Set<string>()
  /** 同一图元可以连续写多个 Tag，每个 Tag 各自跟踪；离开画面后仍继续，直到有结论。 */
  private readbacks = new Map<string, PendingReadback>()
  /** 图元上的状态文字只反映最后一条命令。 */
  private latestReadbacks = new Map<string, PendingReadback>()
  private feedbackTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private blockReason = ''
  private session = 0

  constructor(options: CommandServiceOptions) {
    this.options = options
  }

  get isConfigured() {
    return this.options.gateway !== null
  }

  /** 正在确认或下发。等待回读期间不算，操作员必须能立即发出下一条命令。 */
  isPending(nodeId: string) {
    return this.pending.has(nodeId)
  }

  setBlockReason(reason: string) {
    this.blockReason = reason
  }

  /** 命令未下发时提示原因。已超时的旧命令不再跟踪，避免迟到的回读盖住新提示。 */
  reject(nodeId: string, error: ActionResult) {
    this.dropExpired(nodeId)
    this.setFeedback(nodeId, { state: 'error', message: error.message, code: error.code })
  }

  private report(command: NodeCommand, result: ActionResult) {
    this.options.onResult?.(command, result)
  }

  async execute(input: NodeCommand, context: CommandContext): Promise<ActionResult> {
    const { nodeId } = context
    let command = this.resolveVariables(input, context.contextVars)
    if (!command.tagId || !this.options.gateway) {
      const result = {
        ok: false,
        code: 'unconfigured',
        message: command.tagId ? '未配置命令网关' : '未选择要写入的变量',
      }
      this.report(command, result)
      return result
    }
    if (this.pending.has(nodeId)) {
      return { ok: false, code: 'pending', message: '上一条命令尚未完成' }
    }
    const blocked = this.getBlock(command)
    if (blocked) {
      this.reject(nodeId, blocked)
      this.report(command, blocked)
      return blocked
    }
    let current: unknown
    if (command.toggle || command.adjust) {
      current = this.getUsableValue(command.tagId)
      const derived = this.deriveValue(command, current)
      if ('error' in derived) {
        const result = { ok: false, code: derived.code, message: derived.error }
        this.reject(nodeId, result)
        this.report(command, result)
        return result
      }
      const { value } = derived
      command = { ...command, value }
    } else if (!isWritable(command.value)) {
      const result = { ok: false, code: 'invalid-value', message: '未填写要写入的值' }
      this.reject(nodeId, result)
      this.report(command, result)
      return result
    }

    const session = this.session
    this.pending.add(nodeId)
    this.setFeedback(nodeId, { state: 'sending' })
    const refused = this.options.confirm
      ? await this.confirm(command, current, context, session, this.options.confirm)
      : null
    const readback = refused ? null : this.trackReadback(command, context)
    const result = refused ?? (await this.send(command))

    if (session === this.session) {
      this.pending.delete(nodeId)
      if (refused) this.applyRefusal(nodeId, refused)
      else this.applyResult(nodeId, result, readback)
    }
    if (readback) this.settleReadback(readback, result)
    if (result.code !== 'cancelled') this.report(command, result)
    return result
  }

  /** 快照或连接状态变化后调用。 */
  checkReadbacks() {
    for (const readback of [...this.readbacks.values()]) {
      if (!this.isReadbackSatisfied(readback)) continue
      if (readback.answered) this.confirmReadback(readback)
      else readback.matched = true
    }
  }

  /** 还没有结论的命令所写的 Tag。切换画面后也要订阅，否则等不到回读。 */
  getTrackedTagIds() {
    return [...new Set([...this.readbacks.values()].map(({ command }) => command.tagId))]
  }

  /** 切换画面时调用：未确认的命令和图元上的反馈作废，已下发命令的回读继续跟踪。 */
  leaveScreen() {
    this.dropExpired()
    this.session += 1
    this.pending.clear()
    this.latestReadbacks.clear()
    this.feedbackTimers.forEach((timer) => clearTimeout(timer))
    this.feedbackTimers.clear()
  }

  /** 销毁时调用，全部作废。 */
  reset() {
    this.leaveScreen()
    for (const readback of [...this.readbacks.values()]) this.dropReadback(readback)
  }

  /** 返回 null 表示可以下发。 */
  private async confirm(
    command: NodeCommand,
    current: unknown,
    { nodeId, nodeName }: CommandContext,
    session: number,
    ask: NonNullable<CommandServiceOptions['confirm']>,
  ): Promise<ActionResult | null> {
    const { tagId, value } = command
    try {
      const confirmed = await ask({
        nodeId,
        nodeName,
        tagId,
        value,
        ...(current === undefined ? {} : { current }),
      })
      // 确认期间画面已切换时不再下发，避免命令落到已离开的画面。
      if (!confirmed || session !== this.session) {
        return { ok: false, code: 'cancelled', message: '已取消' }
      }
      // 确认期间可能已断线。
      return this.getBlock(command)
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : '命令确认失败' }
    }
  }

  private async send(command: NodeCommand): Promise<ActionResult> {
    const { tagId, value, extraPayload } = command
    try {
      return await this.options.gateway!.execute({
        topic: COMMAND_TOPIC,
        payload: { ...extraPayload, tagId, value },
        screenId: this.options.getScreenId(),
        timestamp: new Date().toISOString(),
      })
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : '命令发送失败' }
    }
  }

  /** 新命令没有下发，上一条命令仍可能在等待回读。 */
  private applyRefusal(nodeId: string, result: ActionResult) {
    if (result.code !== 'cancelled') this.reject(nodeId, result)
    else if (this.latestReadbacks.get(nodeId)?.timer) this.setAwaitingFeedback(nodeId)
    else this.setFeedback(nodeId, { state: 'idle' })
  }

  private applyResult(nodeId: string, result: ActionResult, readback: PendingReadback | null) {
    if (result.ok && readback) this.setAwaitingFeedback(nodeId)
    else this.setFeedback(nodeId, createCommandFeedbackFromResult(result))
  }

  /** 网关答复后开始判断回读，此时画面可能已经切换。 */
  private settleReadback(readback: PendingReadback, result: ActionResult) {
    // 已作废或被同一 Tag 的新命令取代。
    if (this.readbacks.get(readback.key) !== readback) return
    // 网关超时代表结果未知，设备可能已经执行，同样要看回读。
    if (!result.ok && result.code !== 'timeout') {
      this.dropReadback(readback)
      return
    }
    readback.answered = true
    if (readback.matched || this.isReadbackSatisfied(readback)) {
      this.confirmReadback(readback)
      return
    }
    readback.timer = setTimeout(() => this.expireReadback(readback), READBACK_TIMEOUT_MS)
  }

  private trackReadback(command: NodeCommand, context: CommandContext): PendingReadback | null {
    const { nodeId, waitReadback } = context
    const key = JSON.stringify([this.session, nodeId, command.tagId])
    const previous = this.readbacks.get(key)
    if (previous) this.dropReadback(previous)
    this.dropExpired(nodeId)
    this.latestReadbacks.delete(nodeId)
    if (!waitReadback) return null

    const readback: PendingReadback = {
      key,
      session: this.session,
      command,
      context,
      answered: false,
      matched: false,
      timer: null,
    }
    this.readbacks.set(key, readback)
    this.latestReadbacks.set(nodeId, readback)
    return readback
  }

  private dropReadback(readback: PendingReadback) {
    const { key, timer, context } = readback
    if (timer) clearTimeout(timer)
    this.readbacks.delete(key)
    if (this.latestReadbacks.get(context.nodeId) === readback) {
      this.latestReadbacks.delete(context.nodeId)
    }
  }

  /** 丢弃已报过超时的回读，不指定图元时丢弃全部。 */
  private dropExpired(nodeId?: string) {
    for (const readback of [...this.readbacks.values()]) {
      if (!readback.answered || readback.timer) continue
      if (nodeId === undefined || readback.context.nodeId === nodeId) this.dropReadback(readback)
    }
  }

  /** 已离开的画面、较早的命令，或新命令正在确认时，都不能改动图元上的状态。 */
  private isShown(readback: PendingReadback) {
    const { nodeId } = readback.context
    return (
      readback.session === this.session &&
      this.latestReadbacks.get(nodeId) === readback &&
      !this.pending.has(nodeId)
    )
  }

  private isReadbackSatisfied({ command }: PendingReadback) {
    if (!this.options.tags.isReliable(command.tagId)) return false
    const actual = this.options.tags.getSnapshot(command.tagId)?.value
    return isReadbackMatch(actual, command.value)
  }

  private confirmReadback(readback: PendingReadback) {
    const { command, context: { nodeId } } = readback
    const shown = this.isShown(readback)
    this.dropReadback(readback)
    if (shown) this.setFeedback(nodeId, { state: 'success', message: '已回读确认' })
    this.reportReadback(command, nodeId, 'confirmed')
  }

  private expireReadback(readback: PendingReadback) {
    const { command, context: { nodeId } } = readback
    readback.timer = null
    if (this.isShown(readback)) {
      const current = this.options.tags.isReliable(command.tagId)
        ? `当前值 ${String(this.options.tags.getSnapshot(command.tagId)?.value)}`
        : '当前值不可用'
      this.setFeedback(nodeId, {
        state: 'error',
        code: 'readback-timeout',
        message: `回读超时，${current}，请核对现场状态`,
      })
    }
    // 本画面最后一条命令继续跟踪：回读只是迟到时，错误提示应当随之解除。
    const isLatest =
      readback.session === this.session && this.latestReadbacks.get(nodeId) === readback
    if (!isLatest) this.dropReadback(readback)
    this.reportReadback(command, nodeId, 'timeout')
  }

  private reportReadback(
    { tagId, value }: NodeCommand,
    nodeId: string,
    status: CommandReadback['status'],
  ) {
    this.options.onReadback?.({
      nodeId,
      tagId,
      expected: value,
      actual: this.options.tags.getSnapshot(tagId)?.value,
      status,
    })
  }

  private setAwaitingFeedback(nodeId: string) {
    this.setFeedback(nodeId, { state: 'awaiting', message: '已接受，等待回读' })
  }

  private setFeedback(nodeId: string, input: RawCommandFeedback) {
    clearTimeout(this.feedbackTimers.get(nodeId))
    this.feedbackTimers.delete(nodeId)
    const feedback = createCommandFeedback(input)
    if (feedback.state === 'success') {
      // 成功提示只说明当时的结果，不能一直留到数值再次变化之后。
      this.feedbackTimers.set(
        nodeId,
        setTimeout(() => this.setFeedback(nodeId, { state: 'idle' }), SUCCESS_FEEDBACK_MS),
      )
    }
    this.options.onFeedback(nodeId, feedback)
  }

  private resolveVariables(
    command: NodeCommand,
    contextVars: Record<string, string>,
  ): NodeCommand {
    return {
      ...command,
      tagId: resolveBindingVariables(command.tagId, contextVars),
      value: resolvePayloadVariables(command.value, contextVars),
      extraPayload: resolvePayloadVariables(
        command.extraPayload,
        contextVars,
      ) as NodeCommand['extraPayload'],
    }
  }

  /** 没有数据或质量差时返回 undefined，不能猜测。 */
  private getUsableValue(tagId: string): unknown {
    const snapshot = this.options.tags.getSnapshot(tagId)
    if (!snapshot) return undefined
    const { isBadQuality, isNoData } = resolveSnapshotVisualState({ snapshot })
    return isBadQuality || isNoData ? undefined : snapshot.value
  }

  /** 按当前值计算切换或增减后要下发的值。 */
  private deriveValue(
    { toggle, adjust, tagId }: NodeCommand,
    current: unknown,
  ): { value: unknown } | { error: string; code: string } {
    const snapshot = this.options.tags.getSnapshot(tagId)
    if (current !== undefined && resolveSnapshotVisualState({ snapshot }).isUncertainQuality) {
      const action = toggle ? '切换' : '增减'
      return { error: `当前值的质量不确定，无法${action}`, code: 'uncertain-value' }
    }
    if (toggle) {
      const state = parseBooleanValue(current)
      return state === null
        ? { error: '当前状态未知，无法切换', code: 'unknown-state' }
        : { value: !state }
    }
    // 还没有回读时当前值仍是旧值，连续点击会按同一个值重复计算。
    if (this.isAwaitingTag(tagId)) {
      return { error: '上一次设定还没有回读，请稍后再试', code: 'pending' }
    }
    const result = adjustValue(current, adjust!)
    return 'error' in result ? { ...result, code: 'invalid-value' } : result
  }

  /** 任一图元写入该 Tag 的命令还没有结论。已报过超时的不算，否则无法再次操作。 */
  private isAwaitingTag(tagId: string) {
    return [...this.readbacks.values()].some(
      ({ command, answered, timer }) => command.tagId === tagId && (!answered || timer !== null),
    )
  }

  private getBlock(command: NodeCommand): ActionResult | null {
    if (this.blockReason) return { ok: false, code: 'blocked', message: this.blockReason }
    const { tagId, value, extraPayload } = command
    if (isUnresolvedVariable(JSON.stringify([tagId, value, extraPayload]))) {
      return { ok: false, code: 'unresolved-variable', message: '模板变量未配置，命令未下发' }
    }
    if (this.options.tags.isOffline(command.tagId)) {
      return { ok: false, code: 'offline', message: '数据连接已断开，命令未下发' }
    }
    return null
  }
}
