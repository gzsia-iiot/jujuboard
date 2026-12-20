import type { RawTagSnapshot } from '../runtime/tagSnapshot.ts'

// connecting 也算离线：断线重连期间画面上仍是旧值，不能显示成正常。
const OFFLINE_STATES = new Set(['disconnected', 'offline', 'error', 'disabled', 'connecting'])

export const normalizeSnapshotStatusValue = (value: unknown): string => {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

export const isBadSnapshotQuality = (snapshot?: RawTagSnapshot | null): boolean => {
  return normalizeSnapshotStatusValue(snapshot?.quality) === 'bad'
}

export interface SnapshotVisualStateInput {
  snapshot?: RawTagSnapshot | null
  transportState?: unknown
}

export type SnapshotVisualState = ReturnType<typeof resolveSnapshotVisualState>

export const resolveSnapshotVisualState = ({
  snapshot,
  transportState = '',
}: SnapshotVisualStateInput = {}) => {
  const connectionState =
    normalizeSnapshotStatusValue(snapshot?.connectionState) ||
    normalizeSnapshotStatusValue(transportState)
  const quality = normalizeSnapshotStatusValue(snapshot?.quality)

  const isOffline = OFFLINE_STATES.has(connectionState)
  const isBadQuality = quality === 'bad'
  // 收到了值，但无法识别或没有匹配的结果。
  const isInvalidValue = Boolean(snapshot?.valueIssue)
  // 没有可用的值：设备状态未知，不能当作 0 或 false。
  const isNoData =
    isInvalidValue || (Boolean(snapshot) && 'value' in snapshot! && snapshot.value == null)
  const isUncertainQuality = quality === 'uncertain'

  let statusLabel = ''

  if (isOffline) {
    statusLabel = '离线'
  } else if (isBadQuality) {
    statusLabel = '坏质量'
  } else if (isNoData) {
    statusLabel = snapshot?.valueIssue ? String(snapshot.valueIssue) : '无数据'
  } else if (isUncertainQuality) {
    statusLabel = '质量不确定'
  }

  return {
    connectionState,
    quality,
    isOffline,
    isBadQuality,
    isNoData,
    isInvalidValue,
    isUncertainQuality,
    statusLabel,
  }
}
