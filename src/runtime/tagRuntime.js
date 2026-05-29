const DEFAULT_TAG_QUALITY = 'good'
const DEFAULT_CONNECTION_STATE = 'idle'

const normalizeString = (value, fallbackValue = '') => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

const normalizeTimestamp = (value) => {
  if (value instanceof Date) {
    return value.toISOString()
  }

  const normalizedValue = normalizeString(value)
  return normalizedValue
}

export const createTagSnapshot = (snapshot = {}) => {
  const tagId = normalizeString(snapshot.tagId)

  if (!tagId) {
    return null
  }

  return {
    tagId,
    value: snapshot.value,
    quality: normalizeString(snapshot.quality, DEFAULT_TAG_QUALITY),
    timestamp: normalizeTimestamp(snapshot.timestamp),
    sourceTimestamp: normalizeTimestamp(snapshot.sourceTimestamp),
    connectionState: normalizeString(snapshot.connectionState, DEFAULT_CONNECTION_STATE),
    error: normalizeString(snapshot.error),
    sequence: Number.isFinite(snapshot.sequence) ? snapshot.sequence : null,
  }
}

export const createTagRuntime = () => {
  let connectionState = DEFAULT_CONNECTION_STATE
  let snapshots = {}

  const setConnectionState = (nextState) => {
    connectionState = normalizeString(nextState, DEFAULT_CONNECTION_STATE)
    return connectionState
  }

  const getConnectionState = () => connectionState

  const setSnapshot = (snapshot) => {
    const normalizedSnapshot = createTagSnapshot(snapshot)
    if (!normalizedSnapshot) {
      return null
    }

    snapshots = {
      ...snapshots,
      [normalizedSnapshot.tagId]: normalizedSnapshot,
    }

    return normalizedSnapshot
  }

  const setSnapshots = (nextSnapshots = []) => {
    const normalizedSnapshots = Array.isArray(nextSnapshots)
      ? nextSnapshots.map((snapshot) => setSnapshot(snapshot)).filter(Boolean)
      : []

    return normalizedSnapshots
  }

  const getSnapshot = (tagId) => {
    const normalizedTagId = normalizeString(tagId)
    if (!normalizedTagId) {
      return null
    }

    return snapshots[normalizedTagId] ?? null
  }

  const getAllSnapshots = () => ({ ...snapshots })

  const clearSnapshot = (tagId) => {
    const normalizedTagId = normalizeString(tagId)
    if (!normalizedTagId || !Object.prototype.hasOwnProperty.call(snapshots, normalizedTagId)) {
      return false
    }

    const nextSnapshots = { ...snapshots }
    delete nextSnapshots[normalizedTagId]
    snapshots = nextSnapshots
    return true
  }

  const clearAll = () => {
    snapshots = {}
    connectionState = DEFAULT_CONNECTION_STATE
  }

  return {
    setConnectionState,
    getConnectionState,
    setSnapshot,
    setSnapshots,
    getSnapshot,
    getAllSnapshots,
    clearSnapshot,
    clearAll,
  }
}
