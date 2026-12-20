import type { TagSnapshot } from '../core/types.ts'

const TAG_QUALITIES = new Set(['good', 'uncertain', 'bad'])
const DEFAULT_CONNECTION_STATE = 'idle'

const normalizeString = (value: unknown, fallbackValue = ''): string => {
  return typeof value === 'string' ? value.trim() || fallbackValue : fallbackValue
}

const normalizeTimestamp = (value: unknown): string => {
  if (value instanceof Date) {
    return value.toISOString()
  }

  const normalizedValue = normalizeString(value)
  return normalizedValue
}

/**
 * 设备的质量码由后端转换。收到约定以外的内容说明后端漏了转换，
 * 按不确定处理：显示为正常会掩盖坏数据。
 */
const normalizeQuality = (value: unknown): string => {
  if (value === undefined || value === null || value === '') return 'good'
  const quality = normalizeString(value).toLowerCase()
  return TAG_QUALITIES.has(quality) ? quality : 'uncertain'
}

/** 数据源传来的快照，字段可能缺失或类型不符，使用前必须规范化。 */
export type RawTagSnapshot = { [Key in keyof TagSnapshot]?: unknown }

export const createTagSnapshot = (snapshot: RawTagSnapshot = {}): TagSnapshot | null => {
  const tagId = normalizeString(snapshot.tagId)

  if (!tagId) {
    return null
  }

  return {
    tagId,
    value: snapshot.value,
    quality: normalizeQuality(snapshot.quality),
    timestamp: normalizeTimestamp(snapshot.timestamp),
    sourceTimestamp: normalizeTimestamp(snapshot.sourceTimestamp),
    connectionState: normalizeString(snapshot.connectionState, DEFAULT_CONNECTION_STATE),
    error: normalizeString(snapshot.error),
    sequence: Number.isFinite(snapshot.sequence) ? (snapshot.sequence as number) : null,
  }
}

const findSnapshotList = (payload: unknown): unknown[] | null => {
  if (Array.isArray(payload)) return payload
  if (!payload || typeof payload !== 'object') return null
  const { snapshots, items, data } = payload as Record<string, unknown>
  return [snapshots, items, data].find((list) => Array.isArray(list)) ?? null
}

/** 解析快照数组，格式不正确时返回 null。空数组表示暂时没有数据，不算错误。 */
export const parseSnapshots = (payload: unknown): TagSnapshot[] | null => {
  const list = findSnapshotList(payload)
  if (!list) return null
  const snapshots = list
    .map((item) => (item && typeof item === 'object' ? createTagSnapshot(item) : null))
    .filter((snapshot) => snapshot !== null)
  return list.length && !snapshots.length ? null : snapshots
}
