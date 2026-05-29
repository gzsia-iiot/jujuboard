import { createTagSnapshot } from './tagRuntime.js'

const DEFAULT_INTERVAL_MS = 3000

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
      window.clearInterval(pollTimer)
      pollTimer = null
    }
  }

  const pollOnce = async () => {
    if (!defaultUrl || typeof fetchImpl !== 'function' || !subscribedTagIds.size) {
      return []
    }

    try {
      const response = await fetchImpl(createRequestUrl(defaultUrl, Array.from(subscribedTagIds)))
      if (!response?.ok) {
        throw new Error(`runtime snapshot request failed: ${response?.status ?? 'unknown'}`)
      }

      const payload = await response.json()
      const snapshots = normalizeSnapshotPayload(payload).map((snapshot) =>
        createTagSnapshot(snapshot),
      )
      const normalizedSnapshots = snapshots.filter(Boolean)
      emitSnapshots(normalizedSnapshots)
      return normalizedSnapshots
    } catch (error) {
      emitError(error instanceof Error ? error : new Error('runtime snapshot request failed'))
      return []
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

    if (typeof window !== 'undefined') {
      pollTimer = window.setInterval(() => {
        pollOnce()
      }, pollIntervalMs)
    }

    return connectionState
  }

  const disconnect = () => {
    stopPolling()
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
