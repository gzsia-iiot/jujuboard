import { createTagSnapshot } from './tagRuntime.js'

const DEFAULT_INTERVAL_MS = 3000
// 单批 tagIds 上限：超出后拆成多个并行请求，避免 query string 超长被服务器拒绝。
const MAX_TAG_IDS_PER_REQUEST = 200
const MAX_BACKOFF_MS = 30000

const normalizeString = (value, fallbackValue = '') => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

const normalizeSnapshotPayload = (payload) => {
  if (Array.isArray(payload)) {
    return payload
  }

  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.snapshots)) return payload.snapshots
    if (Array.isArray(payload.items)) return payload.items
    if (Array.isArray(payload.data)) return payload.data
  }

  return []
}

const createRequestUrl = (url, tagIds) => {
  const baseUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? new URL(url, window.location.origin)
      : new URL(url)

  if (tagIds.length) {
    baseUrl.searchParams.set('tagIds', tagIds.join(','))
  }

  return baseUrl.toString()
}

export const createRuntimeGatewayTransport = (options = {}) => {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const defaultUrl = normalizeString(options.url)
  const pollIntervalMs = Number.isFinite(options.pollIntervalMs)
    ? Math.max(250, options.pollIntervalMs)
    : DEFAULT_INTERVAL_MS

  const snapshotListeners = new Set()
  const errorListeners = new Set()
  const stateListeners = new Set()
  const subscribedTagIds = new Set()

  let connectionState = defaultUrl ? 'idle' : 'disabled'
  let pollTimer = null
  let pollInFlight = false
  let consecutiveFailures = 0

  const emitConnectionState = () => {
    stateListeners.forEach((listener) => listener(connectionState))
  }

  const setConnectionState = (nextState) => {
    connectionState = normalizeString(nextState, connectionState || 'idle')
    emitConnectionState()
    return connectionState
  }

  const emitSnapshots = (snapshots) => {
    snapshotListeners.forEach((listener) => listener(snapshots))
  }

  const emitError = (error) => {
    errorListeners.forEach((listener) => listener(error))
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
    if (typeof window === 'undefined' || connectionState !== 'connected') return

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

  const fetchSnapshotChunk = async (tagIds) => {
    const response = await fetchImpl(createRequestUrl(defaultUrl, tagIds))
    if (!response?.ok) {
      throw new Error(`runtime snapshot request failed: ${response?.status ?? 'unknown'}`)
    }

    const payload = await response.json()
    return normalizeSnapshotPayload(payload).map((snapshot) => createTagSnapshot(snapshot)).filter(Boolean)
  }

  const pollOnce = async () => {
    if (!defaultUrl || typeof fetchImpl !== 'function' || !subscribedTagIds.size) {
      return []
    }

    // 上一轮还没结束就直接跳过，请求慢于轮询间隔时不会堆积。
    if (pollInFlight) {
      return []
    }

    pollInFlight = true

    try {
      const tagIds = Array.from(subscribedTagIds)
      const chunks = []
      for (let index = 0; index < tagIds.length; index += MAX_TAG_IDS_PER_REQUEST) {
        chunks.push(tagIds.slice(index, index + MAX_TAG_IDS_PER_REQUEST))
      }

      const results = await Promise.allSettled(chunks.map((chunk) => fetchSnapshotChunk(chunk)))
      const snapshots = results
        .filter((result) => result.status === 'fulfilled')
        .flatMap((result) => result.value)
      const failedResult = results.find((result) => result.status === 'rejected')

      if (failedResult) {
        consecutiveFailures += 1
        const reason = failedResult.reason
        emitError(reason instanceof Error ? reason : new Error('runtime snapshot request failed'))
      } else {
        consecutiveFailures = 0
      }

      if (snapshots.length) {
        emitSnapshots(snapshots)
      }

      return snapshots
    } catch (error) {
      consecutiveFailures += 1
      emitError(error instanceof Error ? error : new Error('runtime snapshot request failed'))
      return []
    } finally {
      pollInFlight = false
    }
  }

  const connect = async () => {
    if (!defaultUrl) {
      return setConnectionState('disabled')
    }

    setConnectionState('connected')
    stopPolling()

    if (subscribedTagIds.size) {
      await pollOnce()
    }

    scheduleNextPoll()

    return connectionState
  }

  const disconnect = () => {
    stopPolling()
    consecutiveFailures = 0
    return setConnectionState(defaultUrl ? 'disconnected' : 'disabled')
  }

  const subscribe = async (tagIds = []) => {
    tagIds.filter(Boolean).forEach((tagId) => {
      subscribedTagIds.add(normalizeString(tagId))
    })

    if (connectionState === 'connected') {
      await pollOnce()
    }

    return Array.from(subscribedTagIds)
  }

  const unsubscribe = (tagIds = []) => {
    tagIds.filter(Boolean).forEach((tagId) => {
      subscribedTagIds.delete(normalizeString(tagId))
    })

    return Array.from(subscribedTagIds)
  }

  const onSnapshots = (listener) => {
    if (typeof listener === 'function') {
      snapshotListeners.add(listener)
    }

    return () => snapshotListeners.delete(listener)
  }

  const onError = (listener) => {
    if (typeof listener === 'function') {
      errorListeners.add(listener)
    }

    return () => errorListeners.delete(listener)
  }

  const onConnectionStateChange = (listener) => {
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
    onConnectionStateChange,
    getConnectionState: () => connectionState,
    getSubscribedTagIds: () => Array.from(subscribedTagIds),
  }
}
