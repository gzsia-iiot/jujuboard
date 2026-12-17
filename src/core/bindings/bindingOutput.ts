import { resolveSnapshotVisualState } from '../../elements/snapshotVisualState.js'
import type { TagSnapshot } from '../types.ts'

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

export const getBindingStatusText = (snapshot: TagSnapshot | null) => {
  return resolveSnapshotVisualState({ snapshot } as any).statusText as string
}

export type BindingOutput = {
  value: unknown
  statusText: string
}
