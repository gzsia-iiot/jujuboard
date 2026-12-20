import type { RuntimeTransport, TagSnapshot } from '../core/types.ts'
import { parseSnapshots } from './tagSnapshot.ts'

const DEFAULT_INTERVAL_MS = 3000
// 单批 tagIds 上限：超出后拆成多个并行请求，避免 query string 超长被服务器拒绝。
const MAX_TAG_IDS_PER_REQUEST = 200
const MAX_BACKOFF_MS = 30000
const DEFAULT_REQUEST_TIMEOUT_MS = 10000

const normalizeString = (value: unknown, fallbackValue = ''): string => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

/** 可以直接显示给操作员的失败原因。 */
class SnapshotRequestError extends Error {}

export interface RuntimeGatewayTransportOptions {
  url?: string
  fetchImpl?: typeof fetch
  pollIntervalMs?: number
  requestTimeoutMs?: number
}

/** 在 RuntimeTransport 之外支持立即轮询一次。 */
export interface PollingTransport extends RuntimeTransport {
  pollOnce: () => Promise<TagSnapshot[]>
}

const createRequestUrl = (url: string, tagIds: string[]) => {
  const baseUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? new URL(url, window.location.origin)
      : new URL(url)

  if (tagIds.length) {
    baseUrl.searchParams.set('tagIds', tagIds.join(','))
  }

  return baseUrl.toString()
}

export const createRuntimeGatewayTransport = (
  options: RuntimeGatewayTransportOptions = {},
): PollingTransport => {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const defaultUrl = normalizeString(options.url)
  const pollIntervalMs = Number.isFinite(options.pollIntervalMs)
    ? Math.max(250, options.pollIntervalMs as number)
    : DEFAULT_INTERVAL_MS
  const requestTimeoutMs = Number.isFinite(options.requestTimeoutMs)
    ? Math.max(1, options.requestTimeoutMs as number)
    : DEFAULT_REQUEST_TIMEOUT_MS

  const snapshotListeners = new Set<(snapshots: TagSnapshot[]) => void>()
  const errorListeners = new Set<(error: Error) => void>()
  const stateListeners = new Set<(state: string) => void>()
  const problemListeners = new Set<(problem: string) => void>()
  const subscribedTagIds = new Set<string>()

  let connectionState = defaultUrl ? 'idle' : 'disabled'
  // active 表示轮询是否开启，connectionState 表示后端是否可达，两者不能混用：
  // 后端不可达时仍要继续轮询，才能自动恢复。
  let active = false
  let session = 0
  let pollTimer: number | null = null
  let pollInFlight = false
  let consecutiveFailures = 0
  let problem = ''

  const emitConnectionState = () => {
    stateListeners.forEach((listener) => listener(connectionState))
  }

  const setConnectionState = (nextState: unknown) => {
    connectionState = normalizeString(nextState, connectionState || 'idle')
    emitConnectionState()
    return connectionState
  }

  const emitSnapshots = (snapshots: TagSnapshot[]) => {
    snapshotListeners.forEach((listener) => listener(snapshots))
  }

  const emitError = (error: Error) => {
    errorListeners.forEach((listener) => listener(error))
  }

  const setProblem = (nextProblem: string) => {
    if (problem === nextProblem) return
    problem = nextProblem
    problemListeners.forEach((listener) => listener(problem))
  }

  const reportFailure = (reason: unknown) => {
    consecutiveFailures += 1
    setProblem(reason instanceof SnapshotRequestError ? reason.message : '无法访问快照接口')
    emitError(reason instanceof Error ? reason : new Error('runtime snapshot request failed'))
  }

  const stopPolling = () => {
    if (pollTimer) {
      window.clearTimeout(pollTimer)
      pollTimer = null
    }
  }

  // 连续失败按 2^n 退避，封顶 MAX_BACKOFF_MS，避免匀速锤挂掉的后端。
  const getPollDelay = () => {
    if (!consecutiveFailures) return pollIntervalMs
    return Math.min(MAX_BACKOFF_MS, pollIntervalMs * 2 ** consecutiveFailures)
  }

  const scheduleNextPoll = () => {
    if (typeof window === 'undefined' || !active) return

    stopPolling()
    pollTimer = window.setTimeout(async () => {
      pollTimer = null

      // 后台标签页跳过本轮但不计失败，回前台后下一轮自然恢复。
      if (typeof document !== 'undefined' && document.hidden) {
        scheduleNextPoll()
        return
      }

      await pollOnce()
      scheduleNextPoll()
    }, getPollDelay())
  }

  const requestSnapshotChunk = async (tagIds: string[], signal: AbortSignal) => {
    const response = await fetchImpl(createRequestUrl(defaultUrl, tagIds), { signal })
    if (!response?.ok) {
      throw new SnapshotRequestError(`快照接口返回错误，状态码 ${response?.status ?? '未知'}`)
    }

    const payload = await response.json().catch((error: unknown) => {
      // 内容不是 JSON，例如代理返回了网页。
      if (error instanceof SyntaxError) return null
      throw error
    })
    const snapshots = parseSnapshots(payload)
    if (!snapshots) throw new SnapshotRequestError('快照接口返回的格式不正确')
    return snapshots
  }

  const fetchSnapshotChunk = async (tagIds: string[]) => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = globalThis.setTimeout(() => {
        reject(new SnapshotRequestError(`快照接口超过 ${requestTimeoutMs / 1000} 秒没有响应`))
        controller.abort()
      }, requestTimeoutMs)
    })
    try {
      return await Promise.race([requestSnapshotChunk(tagIds, controller.signal), timeout])
    } finally {
      globalThis.clearTimeout(timer)
    }
  }

  const updateReachability = (reachable: boolean) => {
    const nextState = reachable ? 'connected' : 'disconnected'
    if (active && connectionState !== nextState) setConnectionState(nextState)
  }

  const pollOnce = async (): Promise<TagSnapshot[]> => {
    if (!defaultUrl || typeof fetchImpl !== 'function' || !subscribedTagIds.size) {
      return []
    }

    // 上一轮还没结束就直接跳过，请求慢于轮询间隔时不会堆积。
    if (pollInFlight) {
      return []
    }

    pollInFlight = true
    const pollSession = session

    try {
      const tagIds = Array.from(subscribedTagIds)
      const chunks: string[][] = []
      for (let index = 0; index < tagIds.length; index += MAX_TAG_IDS_PER_REQUEST) {
        chunks.push(tagIds.slice(index, index + MAX_TAG_IDS_PER_REQUEST))
      }

      const results = await Promise.allSettled(chunks.map((chunk) => fetchSnapshotChunk(chunk)))
      // 等待期间已断开或重连，丢弃上一会话的结果。
      if (pollSession !== session) return []

      const snapshots = results
        .filter((result) => result.status === 'fulfilled')
        .flatMap((result) => result.value)
      const failedResult = results.find((result) => result.status === 'rejected')

      if (failedResult) {
        reportFailure(failedResult.reason)
      } else {
        consecutiveFailures = 0
        setProblem('')
      }

      // 先更新连接状态再推送：部分批次失败时，失败批次保持离线，成功批次恢复正常。
      updateReachability(!failedResult)

      if (snapshots.length) {
        emitSnapshots(snapshots)
      }

      return snapshots
    } catch (error) {
      if (pollSession !== session) return []
      reportFailure(error)
      updateReachability(false)
      return []
    } finally {
      if (pollSession === session) pollInFlight = false
    }
  }

  const connect = async () => {
    if (!defaultUrl) {
      return setConnectionState('disabled')
    }

    active = true
    setConnectionState('connected')
    stopPolling()

    if (subscribedTagIds.size) {
      await pollOnce()
    }

    scheduleNextPoll()

    return connectionState
  }

  const disconnect = () => {
    active = false
    session += 1
    pollInFlight = false
    stopPolling()
    consecutiveFailures = 0
    setProblem('')
    return setConnectionState(defaultUrl ? 'disconnected' : 'disabled')
  }

  const subscribe = async (tagIds: string[] = []) => {
    tagIds.filter(Boolean).forEach((tagId) => {
      subscribedTagIds.add(normalizeString(tagId))
    })

    if (active) {
      await pollOnce()
    }

    return Array.from(subscribedTagIds)
  }

  const unsubscribe = (tagIds: string[] = []) => {
    tagIds.filter(Boolean).forEach((tagId) => {
      subscribedTagIds.delete(normalizeString(tagId))
    })

    return Array.from(subscribedTagIds)
  }

  const onSnapshots: RuntimeTransport['onSnapshots'] = (listener) => {
    if (typeof listener === 'function') {
      snapshotListeners.add(listener)
    }

    return () => snapshotListeners.delete(listener)
  }

  const onError: RuntimeTransport['onError'] = (listener) => {
    if (typeof listener === 'function') {
      errorListeners.add(listener)
    }

    return () => errorListeners.delete(listener)
  }

  const onProblemChange: RuntimeTransport['onProblemChange'] = (listener) => {
    problemListeners.add(listener)
    return () => problemListeners.delete(listener)
  }

  const onConnectionStateChange: RuntimeTransport['onConnectionStateChange'] = (listener) => {
    if (typeof listener === 'function') {
      stateListeners.add(listener)
    }

    return () => stateListeners.delete(listener)
  }

  return {
    connect,
    disconnect,
    subscribe,
    unsubscribe,
    pollOnce,
    onSnapshots,
    onError,
    onProblemChange,
    onConnectionStateChange,
    getConnectionState: () => connectionState,
    getSubscribedTagIds: () => Array.from(subscribedTagIds),
  }
}
