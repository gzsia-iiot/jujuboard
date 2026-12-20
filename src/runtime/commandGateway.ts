import type { ActionResult, CommandGateway } from '../core/types.ts'

type GatewayCommand = Parameters<CommandGateway['execute']>[0]
/** 后端的答复，字段可能缺失或类型不符。 */
type RawGatewayResult = { [Key in 'ok' | 'code' | 'message' | 'ackId' | 'timestamp']?: unknown }

export interface CommandGatewayOptions {
  url?: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

const normalizeString = (value: unknown, fallbackValue = ''): string => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

const DEFAULT_COMMAND_TIMEOUT_MS = 10000

const createTimestamp = () => new Date().toISOString()

const normalizeGatewayResult = (
  result: RawGatewayResult = {},
  fallback: { code?: string; message?: string } = {},
): ActionResult => ({
  ok: result.ok === true,
  code: normalizeString(result.code, fallback.code || (result.ok === true ? 'ok' : 'error')),
  message: normalizeString(result.message, fallback.message || ''),
  ackId: normalizeString(result.ackId),
  timestamp: normalizeString(result.timestamp, createTimestamp()),
})

export const createCommandGateway = (options: CommandGatewayOptions = {}): CommandGateway => {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const defaultUrl = normalizeString(options.url)
  const timeoutMs = Number.isFinite(options.timeoutMs)
    ? Math.max(1, options.timeoutMs as number)
    : DEFAULT_COMMAND_TIMEOUT_MS

  const send = async (command: GatewayCommand, signal: AbortSignal) => {
    if (!defaultUrl) {
      return normalizeGatewayResult(
        { ok: false, code: 'unconfigured', message: '未配置命令网关' },
        { code: 'unconfigured' },
      )
    }

    if (typeof fetchImpl !== 'function') {
      return normalizeGatewayResult(
        { ok: false, code: 'unavailable', message: '当前浏览器不支持发送命令' },
        { code: 'unavailable' },
      )
    }

    const response = await fetchImpl(defaultUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
      signal,
    })

    let payload: RawGatewayResult = {}
    try {
      payload = await response.json()
    } catch {
      payload = {}
    }

    if (!response.ok) {
      return normalizeGatewayResult(
        {
          ok: false,
          code: normalizeString(payload.code, `http-${response.status}`),
          message: normalizeString(payload.message, `命令发送失败（HTTP ${response.status}）`),
          ackId: payload.ackId,
          timestamp: payload.timestamp,
        },
        { code: `http-${response.status}` },
      )
    }

    const ok = payload.ok !== false
    return normalizeGatewayResult(
      {
        ok,
        code: payload.code,
        message: payload.message,
        ackId: payload.ackId,
        timestamp: payload.timestamp,
      },
      ok
        ? { code: 'accepted', message: '命令已发送' }
        : { code: 'rejected', message: '命令被拒绝，后端没有说明原因' },
    )
  }

  const execute = async (command: GatewayCommand) => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<ActionResult>((resolve) => {
      timer = globalThis.setTimeout(() => {
        // 请求可能已到达后端，不能当作“未执行”，也不自动重发。
        resolve(
          normalizeGatewayResult({
            ok: false,
            code: 'timeout',
            message: '命令超时，执行结果未知，请核对现场状态',
          }),
        )
        controller.abort()
      }, timeoutMs)
    })
    try {
      return await Promise.race([send(command, controller.signal), timeout])
    } finally {
      globalThis.clearTimeout(timer)
    }
  }

  return {
    execute,
  }
}
