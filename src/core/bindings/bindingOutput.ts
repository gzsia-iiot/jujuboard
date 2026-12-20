import { resolveSnapshotVisualState } from '../../elements/snapshotVisualState.ts'
import type { TagSnapshot } from '../types.ts'
import { VISIBLE_PROPERTY } from './BindingCompiler.ts'

export const isSameBindingValue = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => isSameBindingValue(value, right[index]))
    )
  }
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    const leftRecord = left as Record<string, unknown>
    const rightRecord = right as Record<string, unknown>
    const keys = new Set([...Object.keys(leftRecord), ...Object.keys(rightRecord)])
    return [...keys].every((key) => isSameBindingValue(leftRecord[key], rightRecord[key]))
  }
  return false
}

/** 数据异常的原因，正常时为空。 */
export const getBindingStatusLabel = (snapshot: TagSnapshot | null) => {
  return resolveSnapshotVisualState({ snapshot }).statusLabel
}

/** 多 Tag 绑定取状态最差的快照，避免只反映第一个 Tag 的质量。 */
export const selectBindingSnapshot = (
  snapshots: Array<TagSnapshot | null>,
): TagSnapshot | null => {
  let selected: TagSnapshot | null = null
  let selectedSeverity = -1
  for (const snapshot of snapshots) {
    if (!snapshot) continue
    if (snapshots.length === 1) return snapshot
    const state = resolveSnapshotVisualState({ snapshot })
    const severity = state.isOffline
      ? 4
      : state.isBadQuality
        ? 3
        : state.isNoData
          ? 2
          : state.isUncertainQuality
            ? 1
            : 0
    if (severity > selectedSeverity) {
      selected = snapshot
      selectedSeverity = severity
    }
  }
  return selected
}

/**
 * 数据组件显示的状态以变量值为准；可见性或颜色的数据更差时，
 * 说明图元是因数据异常而显示的，或者颜色没有反映实际状态。
 */
export const selectDisplaySnapshot = (
  snapshots: Record<string, TagSnapshot | null> | null | undefined,
): TagSnapshot | null => {
  const value = snapshots?.value ?? null
  const others = Object.entries(snapshots ?? {})
    .filter(([property, snapshot]) => {
      if (property === 'value' || !getBindingStatusLabel(snapshot)) return false
      // 颜色通常只设置越限的区间，其余数值使用原来的颜色，不是异常。
      return property === VISIBLE_PROPERTY || snapshot?.valueIssue !== '无匹配'
    })
    .map(([, snapshot]) => snapshot)
  return others.length ? selectBindingSnapshot([value, ...others]) : value
}

export type BindingOutput = {
  value: unknown
  statusLabel: string
}
