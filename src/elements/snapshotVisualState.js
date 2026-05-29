export const DEFAULT_STALE_MS = 15000

const OFFLINE_STATES = new Set(['disconnected', 'offline', 'error', 'disabled'])
const BAD_QUALITY_VALUES = new Set(['bad', 'error', 'not-connected'])
const UNCERTAIN_QUALITY_VALUES = new Set(['uncertain'])

export const normalizeSnapshotStatusValue = (value) => {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

export const formatSnapshotTimestamp = (value) => {
  const timestampMs = Date.parse(value)
  if (Number.isNaN(timestampMs)) {
    return ''
  }

  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(timestampMs)
}

export const resolveSnapshotVisualState = ({
  snapshot,
  transportState = '',
  staleMs = DEFAULT_STALE_MS,
  now = Date.now(),
} = {}) => {
  const connectionState =
    normalizeSnapshotStatusValue(snapshot?.connectionState) ||
    normalizeSnapshotStatusValue(transportState)
  const quality = normalizeSnapshotStatusValue(snapshot?.quality)
  const timestamp = typeof snapshot?.timestamp === 'string' ? snapshot.timestamp.trim() : ''
  const timestampMs = timestamp ? Date.parse(timestamp) : Number.NaN

  const isOffline = OFFLINE_STATES.has(connectionState)
  const isBadQuality = BAD_QUALITY_VALUES.has(quality)
  const isUncertainQuality = UNCERTAIN_QUALITY_VALUES.has(quality)
  const isStale =
    !isOffline && Number.isFinite(timestampMs) && now - timestampMs > Math.max(1, staleMs)

  let statusLabel = ''

  if (isOffline) {
    statusLabel = '离线'
  } else if (isBadQuality) {
    statusLabel = '坏质量'
  } else if (isUncertainQuality) {
    statusLabel = '质量不确定'
  } else if (isStale) {
    statusLabel = '陈旧值'
  }

  const timestampLabel = timestamp ? formatSnapshotTimestamp(timestamp) : ''

  return {
    connectionState,
    quality,
    timestamp,
    timestampMs,
    isOffline,
    isBadQuality,
    isUncertainQuality,
    isStale,
    statusLabel,
    timestampLabel,
    statusText: [statusLabel, timestampLabel].filter(Boolean).join(' · '),
  }
}
